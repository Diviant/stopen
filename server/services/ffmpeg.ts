import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  frameSizeFor,
  motionPath,
  resolveSceneMotions,
  splitSubtitleCues,
  toAss,
  toSrt,
  type ResolvedMotion,
  type SubtitleCue,
} from "../../src/shared/promptCompiler.ts";
import type { ProjectData, RenderedExport, SceneItem } from "../../src/shared/types.ts";
import { CACHE_DIR, EXPORTS_DIR, resolveMediaUrlToFile } from "../store.ts";
import { logApiCall } from "./logger.ts";

const FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";
const FONT_REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";

function runProcess(cmd: string, args: string[], timeoutMs = 180_000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { shell: false });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${cmd} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on("data", (d) => {
      stdout += String(d);
    });
    child.stderr.on("data", (d) => {
      stderr += String(d);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${cmd} exited with code ${code}: ${stderr.slice(-500)}`));
      }
    });
  });
}

export async function probeDurationMs(filePath: string): Promise<number> {
  const { stdout } = await runProcess("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    filePath,
  ]);
  const sec = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(sec) || sec <= 0) return 0;
  return Math.round(sec * 1000);
}

/**
 * Processes raw synthesized WAV bytes: applies optional speed (atempo), trims leading/trailing silence,
 * normalizes to 24kHz mono PCM 16-bit WAV, and measures exact duration with ffprobe.
 */
export async function processNarrationWav(
  rawWav: Buffer,
  speed = 1.0,
): Promise<{ wavBuffer: Buffer; durationMs: number }> {
  const dir = await mkdtemp(join(tmpdir(), "om-audio-"));
  try {
    const inPath = join(dir, "in.wav");
    const outPath = join(dir, "out.wav");
    await writeFile(inPath, rawWav);

    const safeSpeed = Math.max(0.5, Math.min(2.0, speed || 1.0));
    const filters: string[] = [];
    if (Math.abs(safeSpeed - 1.0) > 0.02) {
      filters.push(`atempo=${safeSpeed.toFixed(2)}`);
    }
    filters.push("silenceremove=start_periods=1:start_threshold=-46dB:start_silence=0.04");
    filters.push("areverse,silenceremove=start_periods=1:start_threshold=-46dB:start_silence=0.06,areverse");

    await runProcess("ffmpeg", [
      "-y",
      "-i",
      inPath,
      "-af",
      filters.join(","),
      "-ar",
      "24000",
      "-ac",
      "1",
      "-c:a",
      "pcm_s16le",
      outPath,
    ]);

    let wavBuffer = await readFile(outPath);
    let durationMs = await probeDurationMs(outPath);
    if (durationMs < 200) {
      // Fallback if aggressive silence trim removed very quiet speech
      await runProcess("ffmpeg", ["-y", "-i", inPath, "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", outPath]);
      wavBuffer = await readFile(outPath);
      durationMs = await probeDurationMs(outPath);
    }
    return { wavBuffer, durationMs };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function zoompanExpr(motion: ResolvedMotion, zoomFraction: number, frames: number, w: number, h: number, fps: number): string {
  const n = Math.max(1, frames);
  const path = motionPath(motion, zoomFraction);
  const lerp = ([a, b]: [number, number]) =>
    a === b ? a.toFixed(4) : `(${a.toFixed(4)}${b > a ? "+" : "-"}${Math.abs(b - a).toFixed(4)}*on/${n})`;

  return `zoompan=z='${lerp(path.z)}':x='(iw-iw/zoom)*${lerp(path.x)}':y='(ih-ih/zoom)*${lerp(path.y)}':d=${n}:s=${w}x${h}:fps=${fps}`;
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

function sha256Buffer(buf: Buffer | string): string {
  return createHash("sha256").update(buf).digest("hex");
}

function getSceneActiveImageUrl(scene: SceneItem): string | null {
  if (scene.approvedVariationId) {
    const approved = scene.variations.find((v) => v.id === scene.approvedVariationId);
    if (approved) return approved.url;
  }
  return scene.variations[0]?.url ?? null;
}

async function renderSceneClipCached(params: {
  imagePath: string;
  frameW: number;
  frameH: number;
  fps: number;
  frames: number;
  motion: ResolvedMotion;
  zoomPercent: number;
  fadeIn: boolean;
  fadeOut: boolean;
}): Promise<{ clipPath: string; cacheHit: boolean }> {
  const imgBytes = await readFile(params.imagePath);
  const imgHash = sha256Buffer(imgBytes);
  const key = sha256Buffer(
    JSON.stringify({
      v: 2,
      imgHash,
      frameW: params.frameW,
      frameH: params.frameH,
      fps: params.fps,
      frames: params.frames,
      motion: params.motion,
      zoomPercent: params.zoomPercent,
      fadeIn: params.fadeIn,
      fadeOut: params.fadeOut,
    }),
  );

  await mkdir(CACHE_DIR, { recursive: true });
  const clipPath = join(CACHE_DIR, `clip_${key}.mp4`);
  if (await fileExists(clipPath)) {
    return { clipPath, cacheHit: true };
  }

  const superW = params.frameW * 2;
  const superH = params.frameH * 2;
  const fadeFrames = Math.min(Math.round(params.fps * 0.45), Math.floor(params.frames / 3));
  const fadeFilter = [
    params.fadeIn && fadeFrames > 0 ? `fade=t=in:s=0:n=${fadeFrames}` : "",
    params.fadeOut && fadeFrames > 0 ? `fade=t=out:s=${params.frames - fadeFrames}:n=${fadeFrames}` : "",
  ]
    .filter(Boolean)
    .join(",");

  const vfParts = [
    `scale=${superW}:${superH}:force_original_aspect_ratio=increase`,
    `crop=${superW}:${superH}`,
    "setsar=1",
    zoompanExpr(params.motion, params.zoomPercent / 100, params.frames, params.frameW, params.frameH, params.fps),
    fadeFilter,
    "format=yuv420p",
  ].filter(Boolean);

  await runProcess("ffmpeg", [
    "-y",
    "-i",
    params.imagePath,
    "-vf",
    vfParts.join(","),
    "-t",
    (params.frames / params.fps).toFixed(4),
    "-r",
    String(params.fps),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    "-an",
    clipPath,
  ]);

  return { clipPath, cacheHit: false };
}

async function renderTitleCardCached(params: {
  title: string;
  subtitle: string;
  frameW: number;
  frameH: number;
  fps: number;
  frames: number;
  workDir: string;
  tag: string;
}): Promise<{ clipPath: string; cacheHit: boolean }> {
  const key = sha256Buffer(
    JSON.stringify({
      v: 2,
      title: params.title,
      subtitle: params.subtitle,
      frameW: params.frameW,
      frameH: params.frameH,
      fps: params.fps,
      frames: params.frames,
    }),
  );
  await mkdir(CACHE_DIR, { recursive: true });
  const clipPath = join(CACHE_DIR, `card_${key}.mp4`);
  if (await fileExists(clipPath)) {
    return { clipPath, cacheHit: true };
  }

  const titleFile = join(params.workDir, `${params.tag}_title.txt`);
  const subFile = join(params.workDir, `${params.tag}_sub.txt`);
  await writeFile(titleFile, params.title.trim() || "OpenManga Studio", "utf8");
  await writeFile(subFile, params.subtitle.trim() || " ", "utf8");

  const titleSize = Math.round(Math.min(params.frameW, params.frameH) * 0.056);
  const subSize = Math.round(Math.min(params.frameW, params.frameH) * 0.028);
  const fadeFrames = Math.min(Math.round(params.fps * 0.5), Math.floor(params.frames / 3));

  const vf = [
    `drawtext=fontfile=${FONT_BOLD}:textfile=${titleFile}:fontcolor=0xF3F4F6:fontsize=${titleSize}:x=(w-text_w)/2:y=(h-text_h)/2-${Math.round(subSize * 0.9)}`,
    `drawtext=fontfile=${FONT_REG}:textfile=${subFile}:fontcolor=0x9CA3AF:fontsize=${subSize}:x=(w-text_w)/2:y=(h/2)+${Math.round(titleSize * 0.6)}`,
    fadeFrames > 0 ? `fade=t=in:s=0:n=${fadeFrames},fade=t=out:s=${params.frames - fadeFrames}:n=${fadeFrames}` : "",
    "format=yuv420p",
  ]
    .filter(Boolean)
    .join(",");

  await runProcess("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    `color=c=0x0B0D11:s=${params.frameW}x${params.frameH}:r=${params.fps}:d=${(params.frames / params.fps).toFixed(4)}`,
    "-vf",
    vf,
    "-r",
    String(params.fps),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    "-an",
    clipPath,
  ]);

  return { clipPath, cacheHit: false };
}

function formatChapterTimestamp(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export async function renderProjectVideo(project: ProjectData): Promise<RenderedExport> {
  const started = performance.now();
  const vs = project.videoSettings;
  const { frameW, frameH } = frameSizeFor(vs.resolution, vs.aspect);
  const fps = vs.fps;

  if (project.scenes.length === 0) {
    throw new Error("Project has no scenes to render.");
  }

  // Validate all scenes have an image
  const orderedScenes = [...project.scenes].sort((a, b) => a.order - b.order);
  for (const sc of orderedScenes) {
    if (!getSceneActiveImageUrl(sc)) {
      throw new Error(`Scene ${sc.order} ("${sc.title}") has no generated or uploaded illustration yet.`);
    }
  }

  const workDir = await mkdtemp(join(tmpdir(), "om-render-"));
  await mkdir(EXPORTS_DIR, { recursive: true });

  try {
    const motions = resolveSceneMotions(orderedScenes);
    const clipEntries: { path: string; durationMs: number }[] = [];
    const subtitleCues: SubtitleCue[] = [];
    const sfxInputs: { path: string; startMs: number; durationMs: number; volume: number }[] = [];
    const chapterMarkers: { title: string; startMs: number }[] = [];
    let cacheHits = 0;

    // Build continuous silence/narration timeline WAV at 24kHz mono
    const audioConcatInputs: string[] = [];
    let timelineMs = 0;

    async function appendSilenceWav(durationMs: number, tag: string) {
      if (durationMs <= 0) return;
      const silPath = join(workDir, `sil_${tag}.wav`);
      await runProcess("ffmpeg", [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=24000:cl=mono",
        "-t",
        (durationMs / 1000).toFixed(4),
        "-c:a",
        "pcm_s16le",
        silPath,
      ]);
      audioConcatInputs.push(silPath);
    }

    // 1. Optional Intro card
    if (vs.includeIntro) {
      const frames = Math.max(fps, Math.round(vs.introDurationSec * fps));
      const durMs = Math.round((frames * 1000) / fps);
      const card = await renderTitleCardCached({
        title: vs.introTitle || project.title,
        subtitle: vs.introSubtitle || project.genre,
        frameW,
        frameH,
        fps,
        frames,
        workDir,
        tag: "intro",
      });
      if (card.cacheHit) cacheHits++;
      clipEntries.push({ path: card.clipPath, durationMs: durMs });
      await appendSilenceWav(durMs, "intro");
      timelineMs += durMs;
    }

    // 2. Scene clips + synchronized audio + subtitles
    const seenChapters = new Set<string>();
    for (let idx = 0; idx < orderedScenes.length; idx++) {
      const scene = orderedScenes[idx];
      const ch = project.chapters.find((c) => c.id === scene.chapterId);
      if (ch && !seenChapters.has(ch.id)) {
        seenChapters.add(ch.id);
        chapterMarkers.push({ title: ch.title, startMs: timelineMs });
      } else if (!ch && idx === 0) {
        chapterMarkers.push({ title: scene.title, startMs: timelineMs });
      }

      let speechDurMs = 0;
      let sceneAudioFile: string | null = null;
      if (scene.audioUrl) {
        try {
          sceneAudioFile = resolveMediaUrlToFile(scene.audioUrl);
          speechDurMs = await probeDurationMs(sceneAudioFile);
        } catch {
          sceneAudioFile = null;
        }
      }

      const pauseMs = Math.max(120, scene.pauseAfterMs || 250);
      const rawHoldMs = Math.max(vs.minHoldMs, speechDurMs > 0 ? speechDurMs + pauseMs : vs.minHoldMs);
      const frames = Math.max(fps, Math.round((rawHoldMs / 1000) * fps));
      const exactHoldMs = Math.round((frames * 1000) / fps);

      const imageUrl = getSceneActiveImageUrl(scene)!;
      const imagePath = resolveMediaUrlToFile(imageUrl);
      const prevTransition = idx > 0 ? orderedScenes[idx - 1].transition : scene.transition;
      const fadeIn = scene.transition === "fade-black" || prevTransition === "fade-black" || idx === 0;
      const fadeOut = scene.transition === "fade-black" || idx === orderedScenes.length - 1;

      const clip = await renderSceneClipCached({
        imagePath,
        frameW,
        frameH,
        fps,
        frames,
        motion: motions[idx],
        zoomPercent: scene.zoomPercent ?? vs.defaultZoomPercent,
        fadeIn,
        fadeOut,
      });
      if (clip.cacheHit) cacheHits++;
      clipEntries.push({ path: clip.clipPath, durationMs: exactHoldMs });

      // Audio track for this scene slot
      if (sceneAudioFile && speechDurMs > 0) {
        const normSeg = join(workDir, `seg_${idx}.wav`);
        await runProcess("ffmpeg", [
          "-y",
          "-i",
          sceneAudioFile,
          "-ar",
          "24000",
          "-ac",
          "1",
          "-c:a",
          "pcm_s16le",
          normSeg,
        ]);
        audioConcatInputs.push(normSeg);
        const padAfter = Math.max(0, exactHoldMs - speechDurMs);
        if (padAfter > 10) await appendSilenceWav(padAfter, `pad_${idx}`);
        subtitleCues.push(...splitSubtitleCues(scene.narrationText, timelineMs, timelineMs + speechDurMs));
      } else {
        await appendSilenceWav(exactHoldMs, `mute_${idx}`);
        subtitleCues.push(...splitSubtitleCues(scene.narrationText, timelineMs, timelineMs + exactHoldMs - 150));
      }

      if (scene.sfxUrl) {
        try {
          const sfxPath = resolveMediaUrlToFile(scene.sfxUrl);
          sfxInputs.push({
            path: sfxPath,
            startMs: timelineMs,
            durationMs: exactHoldMs,
            volume: scene.sfxVolume ?? 0.35,
          });
        } catch {
          // Skip invalid SFX path
        }
      }

      timelineMs += exactHoldMs;
    }

    // 3. Optional Outro card
    if (vs.includeOutro) {
      const frames = Math.max(fps, Math.round(vs.outroDurationSec * fps));
      const durMs = Math.round((frames * 1000) / fps);
      const card = await renderTitleCardCached({
        title: vs.outroTitle || project.title,
        subtitle: vs.outroSubtitle || "OpenManga Studio",
        frameW,
        frameH,
        fps,
        frames,
        workDir,
        tag: "outro",
      });
      if (card.cacheHit) cacheHits++;
      clipEntries.push({ path: card.clipPath, durationMs: durMs });
      await appendSilenceWav(durMs, "outro");
      timelineMs += durMs;
    }

    // 4. Concatenate video clips
    const vConcatList = join(workDir, "video_concat.txt");
    await writeFile(
      vConcatList,
      clipEntries.map((c) => `file '${c.path.replace(/'/g, "'\\''")}'`).join("\n"),
      "utf8",
    );
    const rawVideoPath = join(workDir, "video_raw.mp4");
    await runProcess("ffmpeg", [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      vConcatList,
      "-c",
      "copy",
      rawVideoPath,
    ]);

    // 5. Concatenate narration WAV track
    const aConcatList = join(workDir, "audio_concat.txt");
    await writeFile(
      aConcatList,
      audioConcatInputs.map((a) => `file '${a.replace(/'/g, "'\\''")}'`).join("\n"),
      "utf8",
    );
    const narrationTrackPath = join(workDir, "narration_full.wav");
    await runProcess("ffmpeg", [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      aConcatList,
      "-c:a",
      "pcm_s16le",
      narrationTrackPath,
    ]);

    // 6. Mix narration + optional SFX + optional background music with sidechain ducking + loudnorm
    const exportId = `exp_${Date.now()}_${createHash("md5").update(project.id).digest("hex").slice(0, 6)}`;
    const mp4Path = join(EXPORTS_DIR, `${exportId}.mp4`);
    const srtPath = join(EXPORTS_DIR, `${exportId}.srt`);
    const assPath = join(workDir, `${exportId}.ass`);
    const metaPath = join(EXPORTS_DIR, `${exportId}_youtube.txt`);

    await writeFile(srtPath, toSrt(subtitleCues), "utf8");
    await writeFile(assPath, toAss(subtitleCues, frameW, frameH, vs.subtitlePosition), "utf8");

    const youtubeDoc = [
      `TITLE: ${project.title}`,
      `GENRE: ${project.genre} | STYLE: ${project.storytellingStyle}`,
      "",
      "DESCRIPTION:",
      project.premise,
      "",
      "CHAPTERS:",
      ...chapterMarkers.map((m) => `${formatChapterTimestamp(m.startMs)} ${m.title}`),
      "",
    ].join("\n");
    await writeFile(metaPath, youtubeDoc, "utf8");

    const finalInputs: string[] = ["-i", rawVideoPath, "-i", narrationTrackPath];
    const filterParts: string[] = [];
    const mixLabels: string[] = [];

    let nextIdx = 2;
    let musicPath: string | null = null;
    if (vs.musicUrl && vs.musicVolume > 0) {
      try {
        musicPath = resolveMediaUrlToFile(vs.musicUrl);
      } catch {
        musicPath = null;
      }
    }

    sfxInputs.forEach((sfx, idx) => {
      finalInputs.push("-i", sfx.path);
      const delay = Math.max(0, Math.round(sfx.startMs));
      filterParts.push(
        `[${nextIdx}:a]atrim=0:${(sfx.durationMs / 1000).toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,volume=${sfx.volume.toFixed(3)},adelay=${delay}|${delay}[sfx${idx}]`,
      );
      mixLabels.push(`[sfx${idx}]`);
      nextIdx++;
    });

    let narrationLabel = "[1:a]";
    filterParts.push("[1:a]aresample=48000[narbase]");
    narrationLabel = "[narbase]";

    if (musicPath) {
      finalInputs.push("-stream_loop", "-1", "-i", musicPath);
      const mIdx = nextIdx++;
      if (vs.musicDucking) {
        filterParts.push("[narbase]asplit=2[narmain][narkey]");
        filterParts.push(
          `[${mIdx}:a]aresample=48000,volume=${vs.musicVolume.toFixed(3)}[musraw];[musraw][narkey]sidechaincompress=threshold=0.02:ratio=8:attack=20:release=350[musduck]`,
        );
        narrationLabel = "[narmain]";
        mixLabels.push("[musduck]");
      } else {
        filterParts.push(`[${mIdx}:a]aresample=48000,volume=${vs.musicVolume.toFixed(3)}[musflat]`);
        mixLabels.push("[musflat]");
      }
    }

    let finalAudioMap = "[aout]";
    if (mixLabels.length > 0) {
      filterParts.push(`${narrationLabel}${mixLabels.join("")}amix=inputs=${mixLabels.length + 1}:duration=first:normalize=0[amixed]`);
      filterParts.push(
        vs.normalizeAudio
          ? "[amixed]loudnorm=I=-16:TP=-1.5:LRA=11[aout]"
          : "[amixed]anull[aout]",
      );
    } else {
      filterParts.push(
        vs.normalizeAudio
          ? "[narbase]loudnorm=I=-16:TP=-1.5:LRA=11[aout]"
          : "[narbase]anull[aout]",
      );
    }

    const ffmpegFinalArgs = ["-y", ...finalInputs];
    const escapedAss = assPath.replace(/\\/g, "/").replace(/:/g, "\\:");

    if (vs.burnSubtitles && subtitleCues.length > 0) {
      filterParts.push(`[0:v]ass=${escapedAss}[vout]`);
      ffmpegFinalArgs.push(
        "-filter_complex",
        filterParts.join(";"),
        "-map",
        "[vout]",
        "-map",
        finalAudioMap,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "19",
      );
    } else {
      ffmpegFinalArgs.push("-filter_complex", filterParts.join(";"), "-map", "0:v", "-map", finalAudioMap, "-c:v", "copy");
    }

    ffmpegFinalArgs.push("-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", mp4Path);

    await runProcess("ffmpeg", ffmpegFinalArgs, 300_000);
    const info = await stat(mp4Path);
    const actualDurationMs = (await probeDurationMs(mp4Path)) || timelineMs;

    await logApiCall({
      provider: "ffmpeg",
      operation: "render_video",
      model: `${frameW}x${frameH}@${fps}fps`,
      status: "ok",
      latencyMs: performance.now() - started,
      detail: `Rendered ${orderedScenes.length} scenes (${cacheHits} cache hits), ${info.size} bytes`,
    });

    return {
      id: exportId,
      aspect: vs.aspect,
      resolution: vs.resolution,
      mp4Url: `/data/exports/${exportId}.mp4`,
      srtUrl: `/data/exports/${exportId}.srt`,
      metadataUrl: `/data/exports/${exportId}_youtube.txt`,
      durationMs: actualDurationMs,
      fileSizeBytes: info.size,
      cacheHits,
      totalScenes: orderedScenes.length,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logApiCall({
      provider: "ffmpeg",
      operation: "render_video",
      model: `${frameW}x${frameH}`,
      status: "error",
      latencyMs: performance.now() - started,
      detail: msg,
    });
    throw err;
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}
