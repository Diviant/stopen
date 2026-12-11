import { useState } from "react";
import { Download, Film, Save } from "lucide-react";
import { TRANSLATIONS, type UiLang } from "../lib/i18n.ts";
import type { ImageProviderKind, ProjectData, ProviderSettings, TtsProviderKind, VideoAspect } from "../shared/types.ts";
import { formatBytes, formatDurationMs } from "./StatusText.tsx";

interface ExportSettingsViewProps {
  lang: UiLang;
  project: ProjectData;
  settings: ProviderSettings;
  busyAction: string | null;
  onSaveProject: (next: ProjectData) => Promise<void>;
  onSaveSettings: (next: ProviderSettings) => Promise<void>;
  onRenderVideo: () => Promise<void>;
}

export function ExportSettingsView({
  lang,
  project,
  settings,
  busyAction,
  onSaveProject,
  onSaveSettings,
  onRenderVideo,
}: ExportSettingsViewProps) {
  const t = TRANSLATIONS[lang];
  const ex = t.export;
  const [provDraft, setProvDraft] = useState<ProviderSettings>(settings);
  const vs = project.videoSettings;

  return (
    <div className="space-y-6 sm:space-y-8">
      <section className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#E6F8FF]">{ex.title}</h2>
            <p className="text-xs text-slate-400">{ex.desc}</p>
          </div>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={onRenderVideo}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] shadow-[0_0_16px_rgba(77,182,214,0.14)] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Film className="w-4 h-4" />
            <span>{busyAction === "render-video" ? ex.renderingBtn : ex.renderBtn}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">{ex.targetFormat}</label>
            <select
              value={vs.aspect}
              onChange={(e) =>
                onSaveProject({ ...project, videoSettings: { ...vs, aspect: e.target.value as VideoAspect } })
              }
              className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
            >
              <option value="16:9">{t.projects.format169}</option>
              <option value="9:16">{t.projects.format916}</option>
              <option value="1:1">{t.projects.format11}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">{ex.resolution}</label>
            <select
              value={vs.resolution}
              onChange={(e) =>
                onSaveProject({ ...project, videoSettings: { ...vs, resolution: Number(e.target.value) as 720 | 1080 } })
              }
              className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
            >
              <option value={720}>{lang === "ru" ? "720p (Быстрый рендер)" : "720p (Fast Render)"}</option>
              <option value={1080}>1080p Full HD</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">{ex.fps}</label>
            <select
              value={vs.fps}
              onChange={(e) =>
                onSaveProject({ ...project, videoSettings: { ...vs, fps: Number(e.target.value) as 24 | 30 } })
              }
              className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
            >
              <option value={24}>{lang === "ru" ? "24 к/с (Кино)" : "24 fps (Cinematic)"}</option>
              <option value={30}>{lang === "ru" ? "30 к/с (Плавное движение)" : "30 fps (Smooth Pan)"}</option>
            </select>
          </div>

          <div className="space-y-2 pt-1 lg:pt-5">
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={vs.normalizeAudio}
                onChange={(e) =>
                  onSaveProject({ ...project, videoSettings: { ...vs, normalizeAudio: e.target.checked } })
                }
                className="accent-[#4DB6D6]"
              />
              <span>{ex.loudnorm}</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={vs.burnSubtitles}
                onChange={(e) =>
                  onSaveProject({ ...project, videoSettings: { ...vs, burnSubtitles: e.target.checked } })
                }
                className="accent-[#4DB6D6]"
              />
              <span>{ex.burnSubs}</span>
            </label>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-semibold text-[#E6F8FF]">
          {ex.renderedExports} (<span className="tabular-nums">{project.exports.length}</span>)
        </h3>
        {project.exports.length === 0 ? (
          <div className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-8 text-center text-xs text-slate-400">
            {ex.noExports}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {project.exports.map((exp) => (
              <div key={exp.id} className="bg-[#080F16] border border-[#0B2A3D] rounded-xl overflow-hidden">
                <video controls src={exp.mp4Url} className="w-full aspect-video bg-[#030608]" />
                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono tabular-nums">
                    <span>
                      {exp.aspect} · {exp.resolution}p · {formatDurationMs(exp.durationMs)}
                    </span>
                    <span>
                      {formatBytes(exp.fileSizeBytes)} · {exp.cacheHits}/{exp.totalScenes} {ex.cachedScenes}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={exp.mp4Url}
                      download={`${project.id}_${exp.aspect.replace(":", "x")}.mp4`}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{ex.downloadMp4}</span>
                    </a>
                    <a
                      href={exp.srtUrl}
                      download={`${project.id}.srt`}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#104E6F]/70 hover:bg-[#0B2A3D]/60 text-[#E6F8FF] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-[#4DB6D6]" />
                      <span>{ex.downloadSrt}</span>
                    </a>
                    <a
                      href={exp.metadataUrl}
                      download={`${project.id}_youtube.txt`}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#104E6F]/70 hover:bg-[#0B2A3D]/60 text-[#E6F8FF] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-[#4DB6D6]" />
                      <span>{ex.downloadChapters}</span>
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-[#E6F8FF]">{ex.providersTitle}</h3>
            <p className="text-xs text-slate-400">{ex.providersDesc}</p>
          </div>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => onSaveSettings(provDraft)}
            className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#0B2A3D]/70 border border-[#104E6F]/60 hover:bg-[#104E6F]/70 text-[#E6F8FF] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Save className="w-4 h-4 text-[#4DB6D6]" />
            <span>{ex.saveProviders}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
          <div className="space-y-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">{ex.defaultImgProvider}</label>
              <select
                value={provDraft.activeImageProvider}
                onChange={(e) =>
                  setProvDraft({ ...provDraft, activeImageProvider: e.target.value as ImageProviderKind })
                }
                className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
              >
                <option value="comfyui">ComfyUI REST API</option>
                <option value="a1111">Stable Diffusion WebUI (Automatic1111 / Forge)</option>
                <option value="huggingface">
                  {lang === "ru" ? "HuggingFace Inference (нужен HF_TOKEN)" : "HuggingFace Inference (requires HF_TOKEN env)"}
                </option>
                <option value="openai-compat">
                  {lang === "ru" ? "OpenAI-совместимый сервер изображений" : "OpenAI-Compatible Image Server"}
                </option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">
                {lang === "ru" ? "Адрес сервера ComfyUI" : "ComfyUI Server URL"}
              </label>
              <input
                type="text"
                value={provDraft.comfyuiUrl}
                onChange={(e) => setProvDraft({ ...provDraft, comfyuiUrl: e.target.value })}
                className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 font-mono text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">
                {lang === "ru" ? "Чекпоинт / модель ComfyUI" : "ComfyUI Checkpoint Name"}
              </label>
              <input
                type="text"
                value={provDraft.comfyuiCheckpoint}
                onChange={(e) => setProvDraft({ ...provDraft, comfyuiCheckpoint: e.target.value })}
                className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 font-mono text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">
                {lang === "ru" ? "Адрес Automatic1111 / Forge" : "Automatic1111 / Forge URL"}
              </label>
              <input
                type="text"
                value={provDraft.a1111Url}
                onChange={(e) => setProvDraft({ ...provDraft, a1111Url: e.target.value })}
                className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 font-mono text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">{ex.defaultTtsProvider}</label>
              <select
                value={provDraft.activeTtsProvider}
                onChange={(e) =>
                  setProvDraft({ ...provDraft, activeTtsProvider: e.target.value as TtsProviderKind })
                }
                className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
              >
                <option value="gemini">
                  {lang === "ru"
                    ? "Gemini 3.8 Flash Lite TTS (встроенный Русский и EN)"
                    : "Gemini 3.8 Flash Lite TTS (Built-in Russian & EN)"}
                </option>
                <option value="piper">
                  {lang === "ru"
                    ? "Piper TTS HTTP (локальные русские голоса)"
                    : "Piper TTS HTTP (Local Russian Voices)"}
                </option>
                <option value="kokoro">
                  {lang === "ru" ? "Kokoro-82M HTTP (локальный EN/EU)" : "Kokoro-82M HTTP (Local EN/EU)"}
                </option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">
                {lang === "ru" ? "Адрес и голос Piper TTS" : "Piper TTS URL & Voice"}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={provDraft.piperUrl}
                  onChange={(e) => setProvDraft({ ...provDraft, piperUrl: e.target.value })}
                  className="rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 font-mono text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                />
                <input
                  type="text"
                  value={provDraft.piperVoice}
                  onChange={(e) => setProvDraft({ ...provDraft, piperVoice: e.target.value })}
                  className="rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 font-mono text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">
                {lang === "ru" ? "Адрес Kokoro-82M (сервис OpenManga)" : "Kokoro-82M URL (OpenManga service)"}
              </label>
              <input
                type="text"
                value={provDraft.kokoroUrl}
                onChange={(e) => setProvDraft({ ...provDraft, kokoroUrl: e.target.value })}
                className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 font-mono text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-300 mb-1">
                {lang === "ru" ? "OpenAI-совместимый URL генератора картинок" : "OpenAI-Compatible Image Endpoint"}
              </label>
              <input
                type="text"
                value={provDraft.openaiCompatUrl}
                onChange={(e) => setProvDraft({ ...provDraft, openaiCompatUrl: e.target.value })}
                placeholder="http://127.0.0.1:8080/v1"
                className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 font-mono text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
