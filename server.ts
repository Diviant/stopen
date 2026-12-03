import "dotenv/config";
import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import express from "express";
import multer from "multer";
import { z } from "zod";
import { compileScenePrompt } from "./src/shared/promptCompiler.ts";
import type { ImageProviderKind, ImageVariation, ProjectData, TtsProviderKind } from "./src/shared/types.ts";
import {
  generateFullStoryWithGemini,
  polishSceneVisualsWithGemini,
  regenerateChapterWithGemini,
} from "./server/providers/gemini.ts";
import { checkImageProvidersHealth, generateSceneImage } from "./server/providers/image.ts";
import { checkTtsProvidersHealth, synthesizeNarrationAudio } from "./server/providers/tts.ts";
import { processNarrationWav, renderProjectVideo } from "./server/services/ffmpeg.ts";
import { retryTrackedJob, runTrackedJob } from "./server/services/jobs.ts";
import { readApiLogs } from "./server/services/logger.ts";
import {
  ASSETS_DIR,
  deleteProject,
  ensureDataStore,
  EXPORTS_DIR,
  getProject,
  getProviderSettings,
  listJobs,
  listProjects,
  resolveSafeInside,
  ROOT_DIR,
  saveProject,
  saveProviderSettings,
} from "./server/store.ts";

const app = express();
app.use(express.json({ limit: "20mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

// Serve stored assets, rendered MP4/SRT exports, and starter illustrations
app.use("/data/assets", express.static(ASSETS_DIR));
app.use("/data/exports", express.static(EXPORTS_DIR));
app.use("/src/assets/images", express.static(resolve(ROOT_DIR, "src", "assets", "images")));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, geminiConfigured: Boolean(process.env.GEMINI_API_KEY) });
});

app.get("/api/bootstrap", async (_req, res) => {
  try {
    const [projects, settings, jobs, logs] = await Promise.all([
      listProjects(),
      getProviderSettings(),
      listJobs(),
      readApiLogs(80),
    ]);
    const [imageHealth, ttsHealth] = await Promise.all([
      checkImageProvidersHealth(settings),
      checkTtsProvidersHealth(settings),
    ]);
    res.json({
      projects,
      settings,
      jobs,
      logs,
      health: {
        geminiText: Boolean(process.env.GEMINI_API_KEY),
        image: imageHealth,
        tts: ttsHealth,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/providers/health", async (_req, res) => {
  try {
    const settings = await getProviderSettings();
    const [image, tts] = await Promise.all([checkImageProvidersHealth(settings), checkTtsProvidersHealth(settings)]);
    res.json({ geminiText: Boolean(process.env.GEMINI_API_KEY), image, tts });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/settings", async (_req, res) => {
  res.json(await getProviderSettings());
});

app.put("/api/settings", async (req, res) => {
  try {
    const saved = await saveProviderSettings(req.body ?? {});
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/jobs", async (_req, res) => {
  res.json(await listJobs());
});

app.post("/api/jobs/:jobId/retry", async (req, res) => {
  try {
    const job = await retryTrackedJob(req.params.jobId);
    res.json(job);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/logs", async (_req, res) => {
  res.json(await readApiLogs(100));
});

// --- Projects CRUD ---

app.get("/api/projects", async (_req, res) => {
  res.json(await listProjects());
});

app.get("/api/projects/:id", async (req, res) => {
  const project = await getProject(req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  res.json(project);
});

app.post("/api/projects", async (req, res) => {
  try {
    const body = req.body as Partial<ProjectData>;
    const now = new Date().toISOString();
    const id = body.id?.trim() || `proj-${Date.now()}`;
    const project: ProjectData = {
      id,
      title: body.title?.trim() || "Untitled Story Project",
      premise: body.premise?.trim() || "",
      genre: body.genre || "Post-apocalyptic",
      storytellingStyle: body.storytellingStyle || "Atmospheric & Immersive",
      stylePresetKey: body.stylePresetKey || "graphic-novel-noir",
      customStyleNotes: body.customStyleNotes || "",
      targetDurationMinutes: body.targetDurationMinutes || 3,
      narrationLanguage: body.narrationLanguage || "ru",
      defaultVoiceId: body.defaultVoiceId || "Charon",
      defaultVoiceSpeed: body.defaultVoiceSpeed || 1.0,
      chapters: body.chapters || [],
      characters: body.characters || [],
      scenes: body.scenes || [],
      videoSettings: body.videoSettings || {
        aspect: "16:9",
        resolution: 720,
        fps: 24,
        minHoldMs: 3200,
        defaultZoomPercent: 8,
        burnSubtitles: true,
        subtitlePosition: "bottom",
        normalizeAudio: true,
        includeIntro: true,
        introTitle: body.title?.trim() || "Untitled Story",
        introSubtitle: body.genre || "Story",
        introDurationSec: 2.5,
        includeOutro: true,
        outroTitle: "Fin",
        outroSubtitle: "OpenManga Studio",
        outroDurationSec: 2.5,
        musicVolume: 0.18,
        musicDucking: true,
      },
      exports: body.exports || [],
      createdAt: body.createdAt || now,
      updatedAt: now,
    };
    const saved = await saveProject(project);
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.put("/api/projects/:id", async (req, res) => {
  try {
    const existing = await getProject(req.params.id);
    if (!existing) return res.status(404).json({ error: "Project not found" });
    const merged: ProjectData = {
      ...existing,
      ...(req.body as Partial<ProjectData>),
      id: existing.id,
      createdAt: existing.createdAt,
    };
    const saved = await saveProject(merged);
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.delete("/api/projects/:id", async (req, res) => {
  const ok = await deleteProject(req.params.id);
  if (!ok) return res.status(404).json({ error: "Project not found" });
  res.json({ ok: true });
});

app.post("/api/projects/:id/duplicate", async (req, res) => {
  const existing = await getProject(req.params.id);
  if (!existing) return res.status(404).json({ error: "Project not found" });
  const now = new Date().toISOString();
  const copy: ProjectData = {
    ...structuredClone(existing),
    id: `proj-${Date.now()}`,
    title: `${existing.title} (Copy)`,
    exports: [],
    createdAt: now,
    updatedAt: now,
  };
  const saved = await saveProject(copy);
  res.status(201).json(saved);
});

// --- AI Story & Chapter Generation ---

const GenerateStoryInput = z.object({
  titleOrIdea: z.string().min(3).max(2000),
  genre: z.string().min(1),
  storytellingStyle: z.string().min(1),
  stylePresetKey: z.string().default("graphic-novel-noir"),
  customStyleNotes: z.string().default(""),
  targetDurationMinutes: z.number().min(1).max(20).default(3),
  narrationLanguage: z.enum(["ru", "en"]).default("ru"),
  defaultVoiceId: z.string().default("Charon"),
  aspect: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
});

app.post("/api/projects/generate", async (req, res) => {
  try {
    const input = GenerateStoryInput.parse(req.body);
    const projectId = `proj-${Date.now()}`;
    let createdProject: ProjectData | null = null;

    await runTrackedJob(
      {
        projectId,
        kind: "story",
        label: `Generate story: ${input.titleOrIdea.slice(0, 40)}`,
        dedupeKey: `story:${input.titleOrIdea.slice(0, 80)}`,
      },
      async () => {
        const bundle = await generateFullStoryWithGemini({
          titleOrIdea: input.titleOrIdea,
          genre: input.genre,
          storytellingStyle: input.storytellingStyle,
          targetDurationMinutes: input.targetDurationMinutes,
          narrationLanguage: input.narrationLanguage,
        });
        const now = new Date().toISOString();
        const project: ProjectData = {
          id: projectId,
          title: bundle.title,
          premise: bundle.premise,
          genre: input.genre,
          storytellingStyle: input.storytellingStyle,
          stylePresetKey: input.stylePresetKey,
          customStyleNotes: input.customStyleNotes,
          targetDurationMinutes: input.targetDurationMinutes,
          narrationLanguage: input.narrationLanguage,
          defaultVoiceId: input.defaultVoiceId,
          defaultVoiceSpeed: 1.0,
          chapters: bundle.chapters,
          characters: bundle.characters,
          scenes: bundle.scenes,
          videoSettings: {
            aspect: input.aspect,
            resolution: 720,
            fps: 24,
            minHoldMs: 3200,
            defaultZoomPercent: 8,
            burnSubtitles: true,
            subtitlePosition: "bottom",
            normalizeAudio: true,
            includeIntro: true,
            introTitle: bundle.title,
            introSubtitle: `${input.genre} · ${input.storytellingStyle}`,
            introDurationSec: 2.5,
            includeOutro: true,
            outroTitle: input.narrationLanguage === "ru" ? "Конец истории" : "The End",
            outroSubtitle: "OpenManga Studio",
            outroDurationSec: 2.5,
            musicVolume: 0.18,
            musicDucking: true,
          },
          exports: [],
          createdAt: now,
          updatedAt: now,
        };
        createdProject = await saveProject(project);
      },
    );

    res.status(201).json(createdProject);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/projects/:id/chapters/:chapterId/regenerate", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const direction = String(req.body?.direction ?? "");

    let updatedProject = project;
    await runTrackedJob(
      {
        projectId: project.id,
        kind: "chapter",
        label: `Regenerate chapter ${req.params.chapterId}`,
        dedupeKey: `chapter:${project.id}:${req.params.chapterId}`,
      },
      async () => {
        const result = await regenerateChapterWithGemini(project, req.params.chapterId, direction);
        const nextChapters = project.chapters.map((c) =>
          c.id === req.params.chapterId
            ? { ...c, title: result.title, summary: result.summary, prose: result.prose }
            : c,
        );
        const nextScenes = project.scenes.map((sc) => {
          if (sc.chapterId !== req.params.chapterId) return sc;
          const match = result.updatedScenes.find((u) => u.sceneId === sc.id);
          if (!match) return sc;
          // Preserve approved images and approved audio if untouched, mark audio draft if narration text changed
          const narrationChanged = match.narrationText !== sc.narrationText;
          return {
            ...sc,
            title: match.title,
            mainAction: match.mainAction,
            location: match.location,
            mood: match.mood || sc.mood,
            narrationText: match.narrationText,
            storyText: match.narrationText,
            audioStatus: narrationChanged && sc.audioStatus !== "approved" ? ("draft" as const) : sc.audioStatus,
          };
        });
        updatedProject = await saveProject({ ...project, chapters: nextChapters, scenes: nextScenes });
      },
    );

    res.json(updatedProject);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/projects/:id/scenes/:sceneId/polish", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) return res.status(404).json({ error: "Scene not found" });

    const refined = await polishSceneVisualsWithGemini(project, scene);
    const nextScenes = project.scenes.map((s) =>
      s.id === scene.id
        ? {
            ...s,
            mainAction: refined.mainAction,
            composition: refined.composition,
            lighting: refined.lighting,
            requiredObjects: refined.requiredObjects,
            forbiddenElements: refined.forbiddenElements,
          }
        : s,
    );
    const saved = await saveProject({ ...project, scenes: nextScenes });
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// --- Image Generation & Approval ---

app.post("/api/projects/:id/scenes/:sceneId/generate-image", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) return res.status(404).json({ error: "Scene not found" });

    const forceOverwrite = Boolean(req.body?.forceOverwrite);
    const count = Math.max(1, Math.min(3, Number(req.body?.count ?? 1)));
    const providerOverride = req.body?.provider as ImageProviderKind | undefined;

    if (scene.imageStatus === "approved" && !forceOverwrite) {
      return res.status(409).json({
        error: "This scene has an approved illustration. Confirm replacement (forceOverwrite) to add new variations.",
      });
    }

    const compiled = compileScenePrompt(project, scene);
    const prompt = scene.promptOverride?.trim() || compiled.fullPrompt;
    const negativePrompt = scene.negativePromptOverride?.trim() || compiled.negativePrompt;
    const settings = await getProviderSettings();

    let updatedProject = project;
    await runTrackedJob(
      {
        projectId: project.id,
        sceneId: scene.id,
        kind: "image",
        label: `Generate ${count} image(s) for Scene ${scene.order}`,
        dedupeKey: `img:${project.id}:${scene.id}`,
      },
      async () => {
        const newVariations: ImageVariation[] = [];
        for (let i = 0; i < count; i++) {
          const img = await generateSceneImage(
            settings,
            {
              prompt,
              negativePrompt,
              aspect: project.videoSettings.aspect,
              referenceImageUrls: compiled.referenceImagePaths,
            },
            providerOverride,
          );
          const ext = img.mime.includes("png") ? ".png" : ".jpg";
          const filename = `scene_${project.id}_${scene.id}_${Date.now()}_${i}${ext}`;
          const targetPath = resolveSafeInside(ASSETS_DIR, filename);
          await writeFile(targetPath, img.bytes);
          newVariations.push({
            id: `var-${crypto.randomUUID().slice(0, 8)}`,
            url: `/data/assets/${filename}`,
            prompt,
            negativePrompt,
            provider: img.provider,
            model: img.model,
            seed: img.seed,
            createdAt: new Date().toISOString(),
            status: "generated",
          });
        }

        const nextScenes = project.scenes.map((s) => {
          if (s.id !== scene.id) return s;
          return {
            ...s,
            variations: [...newVariations, ...s.variations],
            imageStatus: s.approvedVariationId ? ("approved" as const) : ("generated" as const),
            imageError: undefined,
          };
        });
        updatedProject = await saveProject({ ...project, scenes: nextScenes });
      },
    );

    res.json(updatedProject);
  } catch (err) {
    // Persist failed image status cleanly
    const existing = await getProject(req.params.id);
    if (existing) {
      const msg = err instanceof Error ? err.message : String(err);
      await saveProject({
        ...existing,
        scenes: existing.scenes.map((s) =>
          s.id === req.params.sceneId && s.imageStatus !== "approved"
            ? { ...s, imageStatus: "failed", imageError: msg }
            : s,
        ),
      });
    }
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/projects/:id/scenes/:sceneId/approve-image", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const variationId = String(req.body?.variationId ?? "");
    const nextScenes = project.scenes.map((s) => {
      if (s.id !== req.params.sceneId) return s;
      const found = s.variations.find((v) => v.id === variationId);
      if (!found) throw new Error("Variation not found");
      return {
        ...s,
        approvedVariationId: variationId,
        imageStatus: "approved" as const,
        imageError: undefined,
        variations: s.variations.map((v) => ({
          ...v,
          status: v.id === variationId ? ("approved" as const) : v.status === "approved" ? ("generated" as const) : v.status,
        })),
      };
    });
    const saved = await saveProject({ ...project, scenes: nextScenes });
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// --- Audio / Russian Narration Synthesis (Independent from Images) ---

app.post("/api/projects/:id/scenes/:sceneId/generate-audio", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) return res.status(404).json({ error: "Scene not found" });

    const forceOverwrite = Boolean(req.body?.forceOverwrite);
    if (scene.audioStatus === "approved" && !forceOverwrite) {
      return res.status(409).json({
        error: "Scene narration is approved. Confirm overwrite to regenerate audio.",
      });
    }

    const voiceId = String(req.body?.voiceId ?? scene.audioVoice ?? project.defaultVoiceId ?? "Charon");
    const speed = Number(req.body?.speed ?? scene.audioSpeed ?? project.defaultVoiceSpeed ?? 1.0);
    const providerOverride = req.body?.provider as TtsProviderKind | undefined;
    const settings = await getProviderSettings();

    let updatedProject = project;
    await runTrackedJob(
      {
        projectId: project.id,
        sceneId: scene.id,
        kind: "audio",
        label: `Synthesize narration for Scene ${scene.order}`,
        dedupeKey: `audio:${project.id}:${scene.id}`,
      },
      async () => {
        const raw = await synthesizeNarrationAudio(
          settings,
          {
            text: scene.narrationText,
            voiceId,
            language: project.narrationLanguage,
            mood: scene.mood,
          },
          providerOverride,
        );
        const processed = await processNarrationWav(raw.wavBuffer, speed);
        const filename = `audio_${project.id}_${scene.id}_${Date.now()}.wav`;
        const targetPath = resolveSafeInside(ASSETS_DIR, filename);
        await writeFile(targetPath, processed.wavBuffer);

        const nextScenes = project.scenes.map((s) =>
          s.id === scene.id
            ? {
                ...s,
                audioUrl: `/data/assets/${filename}`,
                audioDurationMs: processed.durationMs,
                audioVoice: voiceId,
                audioSpeed: speed,
                audioProvider: raw.provider,
                audioStatus: "generated" as const,
                audioError: undefined,
              }
            : s,
        );
        updatedProject = await saveProject({ ...project, scenes: nextScenes });
      },
    );

    res.json(updatedProject);
  } catch (err) {
    const existing = await getProject(req.params.id);
    if (existing) {
      const msg = err instanceof Error ? err.message : String(err);
      await saveProject({
        ...existing,
        scenes: existing.scenes.map((s) =>
          s.id === req.params.sceneId && s.audioStatus !== "approved"
            ? { ...s, audioStatus: "failed", audioError: msg }
            : s,
        ),
      });
    }
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/projects/:id/generate-all-audio", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const onlyMissing = req.body?.onlyMissing !== false;
    const settings = await getProviderSettings();

    let current = project;
    await runTrackedJob(
      {
        projectId: project.id,
        kind: "audio",
        label: `Synthesize all scenes (${project.narrationLanguage.toUpperCase()})`,
        dedupeKey: `audio-all:${project.id}`,
      },
      async () => {
        const ordered = [...current.scenes].sort((a, b) => a.order - b.order);
        for (const sc of ordered) {
          if (sc.audioStatus === "approved") continue;
          if (onlyMissing && sc.audioUrl && sc.audioStatus === "generated") continue;
          if (!sc.narrationText.trim()) continue;

          const voiceId = sc.audioVoice ?? current.defaultVoiceId ?? "Charon";
          const speed = sc.audioSpeed ?? current.defaultVoiceSpeed ?? 1.0;
          const raw = await synthesizeNarrationAudio(settings, {
            text: sc.narrationText,
            voiceId,
            language: current.narrationLanguage,
            mood: sc.mood,
          });
          const processed = await processNarrationWav(raw.wavBuffer, speed);
          const filename = `audio_${current.id}_${sc.id}_${Date.now()}.wav`;
          await writeFile(resolveSafeInside(ASSETS_DIR, filename), processed.wavBuffer);

          current = await saveProject({
            ...current,
            scenes: current.scenes.map((item) =>
              item.id === sc.id
                ? {
                    ...item,
                    audioUrl: `/data/assets/${filename}`,
                    audioDurationMs: processed.durationMs,
                    audioVoice: voiceId,
                    audioSpeed: speed,
                    audioProvider: raw.provider,
                    audioStatus: "generated",
                    audioError: undefined,
                  }
                : item,
            ),
          });
        }
      },
    );

    res.json(current);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// --- File Upload (Character References, Scene Illustrations, Music, SFX) ---

app.post("/api/upload", upload.single("file"), async (req, res) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ error: "No file uploaded" });
    const allowedExt = new Set([".png", ".jpg", ".jpeg", ".webp", ".wav", ".mp3", ".ogg", ".m4a"]);
    const ext = extname(file.originalname).toLowerCase() || (file.mimetype.includes("audio") ? ".mp3" : ".png");
    if (!allowedExt.has(ext)) {
      return res.status(400).json({ error: `Unsupported file type: ${ext}` });
    }
    const filename = `upload_${Date.now()}_${crypto.randomUUID().slice(0, 6)}${ext}`;
    const targetPath = resolveSafeInside(ASSETS_DIR, filename);
    await writeFile(targetPath, file.buffer);
    res.json({ url: `/data/assets/${filename}`, originalName: file.originalname, bytes: file.size });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// --- FFmpeg Video Rendering & Export ---

app.post("/api/projects/:id/render-video", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });

    let updatedProject = project;
    await runTrackedJob(
      {
        projectId: project.id,
        kind: "video",
        label: `Render ${project.videoSettings.aspect} MP4 (${project.videoSettings.resolution}p)`,
        dedupeKey: `video:${project.id}`,
      },
      async () => {
        const exported = await renderProjectVideo(project);
        updatedProject = await saveProject({
          ...project,
          exports: [exported, ...project.exports].slice(0, 15),
        });
      },
    );

    res.json(updatedProject);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

async function startServer() {
  await ensureDataStore();
  await mkdir(join(ROOT_DIR, "data"), { recursive: true });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = resolve(ROOT_DIR, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(join(distDir, "index.html"));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, "0.0.0.0", () => {
    console.log(`OpenManga Studio running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
