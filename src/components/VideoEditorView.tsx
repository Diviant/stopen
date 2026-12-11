import { useEffect, useMemo, useRef, useState } from "react";
import { Film, Music, Pause, Play, RotateCcw, Upload } from "lucide-react";
import {
  translateMotion,
  translateTransition,
  TRANSLATIONS,
  type UiLang,
} from "../lib/i18n.ts";
import { motionAt, resolveSceneMotions } from "../shared/promptCompiler.ts";
import type { KenBurnsMotion, ProjectData, SceneItem, TransitionKind } from "../shared/types.ts";
import { formatDurationMs } from "./StatusText.tsx";

interface VideoEditorViewProps {
  lang: UiLang;
  project: ProjectData;
  busyAction: string | null;
  onSaveProject: (next: ProjectData) => Promise<void>;
  onUploadFile: (file: File) => Promise<{ url: string; originalName: string }>;
  onRenderVideo: () => Promise<void>;
}

const MOTIONS: KenBurnsMotion[] = [
  "auto",
  "push-in",
  "pull-out",
  "pan-left",
  "pan-right",
  "pan-up",
  "pan-down",
  "static",
];

const TRANSITIONS: TransitionKind[] = ["crossfade", "fade-black", "cut"];

export function VideoEditorView({
  lang,
  project,
  busyAction,
  onSaveProject,
  onUploadFile,
  onRenderVideo,
}: VideoEditorViewProps) {
  const t = TRANSLATIONS[lang];
  const v = t.video;
  const ordered = useMemo(() => [...project.scenes].sort((a, b) => a.order - b.order), [project.scenes]);
  const resolvedMotions = useMemo(() => resolveSceneMotions(ordered), [ordered]);
  const vs = project.videoSettings;

  const timeline = useMemo(() => {
    const items: {
      kind: "intro" | "scene" | "outro";
      title: string;
      subtitle: string;
      imageUrl?: string;
      audioUrl?: string;
      motion: Exclude<KenBurnsMotion, "auto">;
      zoomPercent: number;
      startMs: number;
      endMs: number;
      sceneIndex?: number;
    }[] = [];

    let cursor = 0;
    if (vs.includeIntro) {
      const dur = Math.round(vs.introDurationSec * 1000);
      items.push({
        kind: "intro",
        title: vs.introTitle || project.title,
        subtitle: vs.introSubtitle || project.genre,
        motion: "static",
        zoomPercent: 0,
        startMs: cursor,
        endMs: cursor + dur,
      });
      cursor += dur;
    }

    ordered.forEach((sc, idx) => {
      const hold = Math.max(vs.minHoldMs, (sc.audioDurationMs ?? 0) + (sc.pauseAfterMs || 250));
      const img = sc.variations.find((vr) => vr.id === sc.approvedVariationId)?.url ?? sc.variations[0]?.url;
      items.push({
        kind: "scene",
        title: sc.title,
        subtitle: sc.narrationText,
        imageUrl: img,
        audioUrl: sc.audioUrl,
        motion: resolvedMotions[idx] ?? "push-in",
        zoomPercent: sc.zoomPercent ?? vs.defaultZoomPercent,
        startMs: cursor,
        endMs: cursor + hold,
        sceneIndex: idx,
      });
      cursor += hold;
    });

    if (vs.includeOutro) {
      const dur = Math.round(vs.outroDurationSec * 1000);
      items.push({
        kind: "outro",
        title: vs.outroTitle || project.title,
        subtitle: vs.outroSubtitle || "Forge Studio",
        motion: "static",
        zoomPercent: 0,
        startMs: cursor,
        endMs: cursor + dur,
      });
      cursor += dur;
    }

    return { items, totalMs: cursor };
  }, [ordered, project.genre, project.title, resolvedMotions, vs]);

  const [playing, setPlaying] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastPlayedUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!playing) {
      audioRef.current?.pause();
      return;
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setPlayheadMs((prev) => {
        const next = prev + dt;
        if (next >= timeline.totalMs) {
          setPlaying(false);
          return 0;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, timeline.totalMs]);

  const currentItem =
    timeline.items.find((it) => playheadMs >= it.startMs && playheadMs < it.endMs) ?? timeline.items[0] ?? null;

  useEffect(() => {
    if (!playing || !currentItem?.audioUrl) {
      if (!playing) lastPlayedUrlRef.current = null;
      return;
    }
    if (lastPlayedUrlRef.current !== currentItem.audioUrl) {
      lastPlayedUrlRef.current = currentItem.audioUrl;
      if (audioRef.current) {
        audioRef.current.src = currentItem.audioUrl;
        audioRef.current.currentTime = Math.max(0, (playheadMs - currentItem.startMs) / 1000);
        audioRef.current.play().catch(() => {});
      }
    }
  }, [currentItem, playheadMs, playing]);

  const itemProgress = currentItem
    ? Math.max(0, Math.min(1, (playheadMs - currentItem.startMs) / Math.max(1, currentItem.endMs - currentItem.startMs)))
    : 0;
  const transformState = currentItem
    ? motionAt(currentItem.motion, currentItem.zoomPercent / 100, itemProgress)
    : { z: 1, x: 0.5, y: 0.5 };

  const previewTranslateX = (0.5 - transformState.x) * (transformState.z - 1) * 100;
  const previewTranslateY = (0.5 - transformState.y) * (transformState.z - 1) * 100;

  function patchScene(sceneId: string, patch: Partial<SceneItem>) {
    onSaveProject({
      ...project,
      scenes: project.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)),
    });
  }

  async function handleUploadMusic(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const up = await onUploadFile(file);
    await onSaveProject({
      ...project,
      videoSettings: { ...vs, musicUrl: up.url, musicLabel: up.originalName },
    });
    e.target.value = "";
  }

  async function handleUploadSfx(sceneId: string, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const up = await onUploadFile(file);
    patchScene(sceneId, { sfxUrl: up.url, sfxLabel: up.originalName });
    e.target.value = "";
  }

  const aspectClass =
    vs.aspect === "9:16"
      ? "aspect-[9/16] max-h-[460px] mx-auto"
      : vs.aspect === "1:1"
        ? "aspect-square max-h-[420px] mx-auto"
        : "aspect-video w-full";

  return (
    <div className="space-y-6">
      <audio ref={audioRef} className="hidden" />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 lg:gap-6">
        <section className="xl:col-span-7 bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#E6F8FF]">{v.previewTitle}</h2>
              <p className="text-xs text-slate-400">
                {lang === "ru"
                  ? `Живое превью движения и тайминга FFmpeg (${vs.aspect} · ${vs.resolution}p · ${vs.fps} к/с)`
                  : `Real-time browser preview matching FFmpeg motion & timing (${vs.aspect} · ${vs.resolution}p · ${vs.fps} fps)`}
              </p>
            </div>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={onRenderVideo}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] shadow-[0_0_16px_rgba(77,182,214,0.14)] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <Film className="w-4 h-4" />
              <span>{busyAction === "render-video" ? v.renderingBtn : v.assembleBtn}</span>
            </button>
          </div>

          <div className={`bg-[#030608] border border-[#0B2A3D] rounded-xl overflow-hidden relative ${aspectClass}`}>
            {currentItem?.kind === "scene" ? (
              currentItem.imageUrl ? (
                <img
                  src={currentItem.imageUrl}
                  alt={currentItem.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover will-change-transform"
                  style={{
                    transform: `scale(${transformState.z.toFixed(4)}) translate(${previewTranslateX.toFixed(2)}%, ${previewTranslateY.toFixed(2)}%)`,
                  }}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                  {v.missingIllust}
                </div>
              )
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#05090E]">
                <div className="text-xl sm:text-2xl font-bold text-[#E6F8FF]">{currentItem?.title}</div>
                <div className="text-sm text-slate-400 mt-2">{currentItem?.subtitle}</div>
              </div>
            )}

            {vs.burnSubtitles && currentItem?.kind === "scene" && currentItem.subtitle && (
              <div
                className={`absolute inset-x-6 flex justify-center pointer-events-none ${
                  vs.subtitlePosition === "center" ? "inset-y-0 items-center" : "bottom-5"
                }`}
              >
                <div className="px-3.5 py-1.5 rounded bg-black/75 text-white text-xs sm:text-sm font-semibold text-center max-w-xl shadow">
                  {currentItem.subtitle}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 sm:gap-3 pt-1">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-[#0B2A3D]/65 hover:bg-[#104E6F]/70 text-[#E6F8FF] transition-colors shrink-0"
              title={playing ? (lang === "ru" ? "Пауза" : "Pause preview") : lang === "ru" ? "Воспроизвести" : "Play preview"}
            >
              {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setPlayheadMs(0);
              }}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-[#104E6F]/70 hover:bg-[#0B2A3D]/60 text-slate-300 hover:text-[#E6F8FF] transition-colors shrink-0"
              title={lang === "ru" ? "В начало" : "Restart preview"}
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <input
              type="range"
              min={0}
              max={Math.max(1, timeline.totalMs)}
              value={playheadMs}
              onChange={(e) => {
                setPlaying(false);
                setPlayheadMs(Number(e.target.value));
              }}
              className="flex-1 min-w-[120px] accent-[#4DB6D6]"
            />
            <span className="text-xs font-mono text-slate-400 whitespace-nowrap tabular-nums">
              {formatDurationMs(playheadMs)} / {formatDurationMs(timeline.totalMs)}
            </span>
          </div>
        </section>

        <section className="xl:col-span-5 bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-5 space-y-5">
          <h3 className="text-sm font-semibold text-[#E6F8FF]">{v.cardsMusicTitle}</h3>

          <div className="space-y-3 pb-4 border-b border-[#0B2A3D]/80">
            <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer min-h-[36px]">
              <span>{v.includeIntro}</span>
              <input
                type="checkbox"
                checked={vs.includeIntro}
                onChange={(e) =>
                  onSaveProject({ ...project, videoSettings: { ...vs, includeIntro: e.target.checked } })
                }
                className="accent-[#4DB6D6]"
              />
            </label>
            {vs.includeIntro && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={vs.introTitle}
                  onChange={(e) =>
                    onSaveProject({ ...project, videoSettings: { ...vs, introTitle: e.target.value } })
                  }
                  placeholder={lang === "ru" ? "Заголовок заставки" : "Intro title"}
                  className="rounded-lg bg-[#05090E] border border-[#0B2A3D] px-2.5 py-1.5 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                />
                <input
                  type="text"
                  value={vs.introSubtitle}
                  onChange={(e) =>
                    onSaveProject({ ...project, videoSettings: { ...vs, introSubtitle: e.target.value } })
                  }
                  placeholder={lang === "ru" ? "Подзаголовок" : "Intro subtitle"}
                  className="rounded-lg bg-[#05090E] border border-[#0B2A3D] px-2.5 py-1.5 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                />
              </div>
            )}

            <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer pt-1">
              <span>{v.includeOutro}</span>
              <input
                type="checkbox"
                checked={vs.includeOutro}
                onChange={(e) =>
                  onSaveProject({ ...project, videoSettings: { ...vs, includeOutro: e.target.checked } })
                }
                className="accent-[#4DB6D6]"
              />
            </label>
            {vs.includeOutro && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={vs.outroTitle}
                  onChange={(e) =>
                    onSaveProject({ ...project, videoSettings: { ...vs, outroTitle: e.target.value } })
                  }
                  placeholder={lang === "ru" ? "Заголовок финала" : "Outro title"}
                  className="rounded-lg bg-[#05090E] border border-[#0B2A3D] px-2.5 py-1.5 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                />
                <input
                  type="text"
                  value={vs.outroSubtitle}
                  onChange={(e) =>
                    onSaveProject({ ...project, videoSettings: { ...vs, outroSubtitle: e.target.value } })
                  }
                  placeholder={lang === "ru" ? "Подзаголовок финала" : "Outro subtitle"}
                  className="rounded-lg bg-[#05090E] border border-[#0B2A3D] px-2.5 py-1.5 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                />
              </div>
            )}
          </div>

          <div className="space-y-3 pb-4 border-b border-[#0B2A3D]/80">
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                <Music className="w-3.5 h-3.5 text-[#4DB6D6]" />
                <span>{v.musicBed}</span>
              </div>
              <label className="cursor-pointer px-2.5 py-1 text-xs rounded border border-[#104E6F]/70 hover:bg-[#0B2A3D]/60 text-[#E6F8FF] inline-flex items-center gap-1 whitespace-nowrap transition-colors">
                <Upload className="w-3 h-3 text-[#4DB6D6]" />
                <span>{v.uploadAudio}</span>
                <input type="file" accept="audio/*" className="hidden" onChange={handleUploadMusic} />
              </label>
            </div>
            <div className="text-xs text-slate-400 truncate">{vs.musicLabel || v.noMusic}</div>
            <div className="grid grid-cols-2 gap-3 items-center">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {v.musicVolume} (<span className="tabular-nums">{Math.round(vs.musicVolume * 100)}%</span>)
                </label>
                <input
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.02}
                  value={vs.musicVolume}
                  onChange={(e) =>
                    onSaveProject({
                      ...project,
                      videoSettings: { ...vs, musicVolume: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-[#4DB6D6]"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer pt-4">
                <input
                  type="checkbox"
                  checked={vs.musicDucking}
                  onChange={(e) =>
                    onSaveProject({
                      ...project,
                      videoSettings: { ...vs, musicDucking: e.target.checked },
                    })
                  }
                  className="accent-[#4DB6D6]"
                />
                <span>{v.autoDuck}</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="flex items-center gap-2 text-slate-200 cursor-pointer min-h-[36px]">
              <input
                type="checkbox"
                checked={vs.burnSubtitles}
                onChange={(e) =>
                  onSaveProject({ ...project, videoSettings: { ...vs, burnSubtitles: e.target.checked } })
                }
                className="accent-[#4DB6D6]"
              />
              <span>{v.burnSubs}</span>
            </label>
            <select
              value={vs.subtitlePosition}
              onChange={(e) =>
                onSaveProject({
                  ...project,
                  videoSettings: { ...vs, subtitlePosition: e.target.value as "bottom" | "center" },
                })
              }
              className="rounded-lg bg-[#05090E] border border-[#0B2A3D] px-2.5 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
            >
              <option value="bottom">{v.subsBottom}</option>
              <option value="center">{v.subsCenter}</option>
            </select>
          </div>
        </section>
      </div>

      <section className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#E6F8FF]">{v.tableTitle}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-slate-500 border-b border-[#0B2A3D]">
              <tr>
                <th className="py-2 pr-3 font-medium">{v.colScene}</th>
                <th className="py-2 pr-3 font-medium">{v.colMotion}</th>
                <th className="py-2 pr-3 font-medium">{v.colZoom}</th>
                <th className="py-2 pr-3 font-medium">{v.colTransition}</th>
                <th className="py-2 pr-3 font-medium">{v.colHold}</th>
                <th className="py-2 font-medium">{v.colSfx}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0B2A3D]/80">
              {ordered.map((sc, idx) => {
                const hold = Math.max(vs.minHoldMs, (sc.audioDurationMs ?? 0) + (sc.pauseAfterMs || 250));
                return (
                  <tr key={sc.id}>
                    <td className="py-3 pr-3 font-medium text-[#E6F8FF] whitespace-nowrap">
                      {sc.order}. {sc.title}
                    </td>
                    <td className="py-3 pr-3">
                      <select
                        value={sc.kenBurnsMotion}
                        onChange={(e) => patchScene(sc.id, { kenBurnsMotion: e.target.value as KenBurnsMotion })}
                        className="rounded bg-[#05090E] border border-[#0B2A3D] px-2 py-1 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                      >
                        {MOTIONS.map((m) => (
                          <option key={m} value={m}>
                            {m === "auto"
                              ? `${translateMotion("auto", lang)} (${translateMotion(resolvedMotions[idx], lang)})`
                              : translateMotion(m, lang)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 pr-3">
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={sc.zoomPercent}
                        onChange={(e) => patchScene(sc.id, { zoomPercent: Number(e.target.value) })}
                        className="w-16 rounded bg-[#05090E] border border-[#0B2A3D] px-2 py-1 text-xs font-mono text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                      />
                    </td>
                    <td className="py-3 pr-3">
                      <select
                        value={sc.transition}
                        onChange={(e) => patchScene(sc.id, { transition: e.target.value as TransitionKind })}
                        className="rounded bg-[#05090E] border border-[#0B2A3D] px-2 py-1 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                      >
                        {TRANSITIONS.map((tr) => (
                          <option key={tr} value={tr}>
                            {translateTransition(tr, lang)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 pr-3 font-mono text-slate-400 whitespace-nowrap tabular-nums">
                      {formatDurationMs(hold)}
                    </td>
                    <td className="py-3">
                      <div className="flex items-center gap-2">
                        <label className="cursor-pointer px-2.5 py-1 rounded border border-[#104E6F]/70 hover:bg-[#0B2A3D]/60 text-slate-300 hover:text-[#E6F8FF] whitespace-nowrap transition-colors">
                          <span>{sc.sfxLabel ? sc.sfxLabel.slice(0, 18) : v.attachSfx}</span>
                          <input
                            type="file"
                            accept="audio/*"
                            className="hidden"
                            onChange={(e) => handleUploadSfx(sc.id, e)}
                          />
                        </label>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
