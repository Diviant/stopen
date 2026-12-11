import { useState } from "react";
import { Check, Download, Lock, RefreshCw, ShieldAlert, Volume2 } from "lucide-react";
import { TRANSLATIONS, type UiLang } from "../lib/i18n.ts";
import { GEMINI_TTS_VOICES } from "../shared/promptCompiler.ts";
import type { ProjectData, ProviderSettings, SceneItem, TtsProviderKind } from "../shared/types.ts";
import { formatDurationMs, StatusText } from "./StatusText.tsx";

interface AudioStudioViewProps {
  lang: UiLang;
  project: ProjectData;
  settings: ProviderSettings;
  busyAction: string | null;
  onSaveProject: (next: ProjectData) => Promise<void>;
  onGenerateSceneAudio: (
    sceneId: string,
    opts: { voiceId: string; speed: number; forceOverwrite: boolean; provider: TtsProviderKind },
  ) => Promise<void>;
  onGenerateAllAudio: (onlyMissing: boolean) => Promise<void>;
}

export function AudioStudioView({
  lang,
  project,
  settings,
  busyAction,
  onSaveProject,
  onGenerateSceneAudio,
  onGenerateAllAudio,
}: AudioStudioViewProps) {
  const t = TRANSLATIONS[lang];
  const au = t.audio;
  const [provider, setProvider] = useState<TtsProviderKind>(settings.activeTtsProvider);
  const [overwriteMap, setOverwriteMap] = useState<Record<string, boolean>>({});

  const ordered = [...project.scenes].sort((a, b) => a.order - b.order);
  const totalDurationMs = ordered.reduce((sum, s) => sum + (s.audioDurationMs ?? 0), 0);
  const voicedCount = ordered.filter((s) => Boolean(s.audioUrl)).length;

  function patchScene(sceneId: string, patch: Partial<SceneItem>) {
    onSaveProject({
      ...project,
      scenes: project.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)),
    });
  }

  function approveAudio(scene: SceneItem) {
    if (!scene.audioUrl) return;
    patchScene(scene.id, {
      audioStatus: scene.audioStatus === "approved" ? "generated" : "approved",
    });
  }

  return (
    <div className="space-y-6">
      <section className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>{project.narrationLanguage === "ru" ? au.ruEngine : au.enEngine}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {voicedCount}/{ordered.length} {au.segmentsReady}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {au.totalSpeech} {formatDurationMs(totalDurationMs)}
              </span>
            </div>
            <h2 className="text-lg font-semibold text-[#E6F8FF] mt-0.5">{au.title}</h2>
            <p className="text-xs text-slate-400 mt-0.5">{au.desc}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => onGenerateAllAudio(true)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] shadow-[0_0_16px_rgba(77,182,214,0.14)] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <Volume2 className="w-4 h-4" />
              <span>{busyAction === "audio-all" ? au.synthAllBusy : au.synthMissing}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#0B2A3D]/80">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">{au.ttsProvider}</label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as TtsProviderKind)}
              className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
            >
              <option value="gemini">
                {lang === "ru"
                  ? "Gemini 3.8 Flash Lite TTS (Русский и EN)"
                  : "Gemini 3.8 Flash Lite TTS (Russian & EN)"}
              </option>
              <option value="piper">
                {lang === "ru"
                  ? "Piper TTS (Локальный оффлайн-русский)"
                  : "Piper TTS (Local Self-Hosted Russian)"}
              </option>
              <option value="kokoro">
                {lang === "ru" ? "Kokoro-82M (Локальный EN/EU)" : "Kokoro-82M (Local EN/EU)"}
              </option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">{au.defaultVoice}</label>
            <select
              value={project.defaultVoiceId}
              onChange={(e) => onSaveProject({ ...project, defaultVoiceId: e.target.value })}
              className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
            >
              {GEMINI_TTS_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {au.defaultSpeed} (<span className="tabular-nums">{project.defaultVoiceSpeed.toFixed(2)}x</span>)
            </label>
            <input
              type="range"
              min={0.75}
              max={1.35}
              step={0.05}
              value={project.defaultVoiceSpeed}
              onChange={(e) => onSaveProject({ ...project, defaultVoiceSpeed: Number(e.target.value) })}
              className="w-full accent-[#4DB6D6] mt-2"
            />
          </div>
        </div>
      </section>

      <div className="space-y-4">
        {ordered.map((scene) => {
          const voice = scene.audioVoice ?? project.defaultVoiceId;
          const speed = scene.audioSpeed ?? project.defaultVoiceSpeed;
          const isApproved = scene.audioStatus === "approved";
          const canOverwrite = Boolean(overwriteMap[scene.id]);
          const isBusy = busyAction === `audio:${scene.id}`;

          return (
            <div key={scene.id} className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-xs font-mono text-[#4DB6D6] shrink-0">#{scene.order}</span>
                  <h3 className="text-sm font-semibold text-[#E6F8FF] truncate">{scene.title}</h3>
                  <StatusText lang={lang} status={scene.audioStatus} />
                  {scene.audioDurationMs ? (
                    <span className="text-xs font-mono text-slate-400 tabular-nums">
                      {formatDurationMs(scene.audioDurationMs)}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {scene.audioUrl && (
                    <>
                      <a
                        href={scene.audioUrl}
                        download={`scene_${scene.order}.wav`}
                        className="p-2 rounded-lg border border-[#104E6F]/70 hover:bg-[#0B2A3D]/60 text-slate-300 hover:text-[#A9E4F7] transition-colors"
                        title={t.common.download}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => approveAudio(scene)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          isApproved
                            ? "bg-[#104E6F]/45 text-[#A9E4F7] border border-[#4DB6D6]/55"
                            : "bg-[#0B2A3D]/55 hover:bg-[#104E6F]/65 text-[#E6F8FF]"
                        }`}
                      >
                        {isApproved ? <Lock className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                        <span>{isApproved ? au.approvedAudio : au.approveAudio}</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    disabled={Boolean(busyAction) || !scene.narrationText.trim() || (isApproved && !canOverwrite)}
                    onClick={() =>
                      onGenerateSceneAudio(scene.id, {
                        voiceId: voice,
                        speed,
                        forceOverwrite: canOverwrite,
                        provider,
                      })
                    }
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0B2A3D]/70 border border-[#104E6F]/60 hover:bg-[#104E6F]/70 text-[#E6F8FF] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? "animate-spin text-[#4DB6D6]" : "text-[#4DB6D6]"}`} />
                    <span>{isBusy ? au.synthesizing : scene.audioUrl ? au.regenVoice : au.synthVoice}</span>
                  </button>
                </div>
              </div>

              {isApproved && (
                <div className="flex items-center justify-between text-xs text-[#A9E4F7] bg-[#0B2A3D]/50 border border-[#1E7EA0]/80 rounded-lg px-3 py-2">
                  <span>{au.approvedProtect}</span>
                  <label className="inline-flex items-center gap-2 text-[#E6F8FF] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={canOverwrite}
                      onChange={(e) => setOverwriteMap({ ...overwriteMap, [scene.id]: e.target.checked })}
                      className="accent-[#4DB6D6]"
                    />
                    <span>{au.unlockOverwrite}</span>
                  </label>
                </div>
              )}

              {scene.audioError && (
                <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-800/70 text-xs text-rose-200 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{scene.audioError}</span>
                </div>
              )}

              <textarea
                rows={3}
                value={scene.narrationText}
                onChange={(e) =>
                  patchScene(scene.id, {
                    narrationText: e.target.value,
                    audioStatus: scene.audioStatus === "approved" ? "approved" : "draft",
                  })
                }
                className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3.5 py-2.5 text-sm text-[#E6F8FF] leading-relaxed focus:outline-none focus:border-[#4DB6D6]"
              />

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                <div className="md:col-span-4">
                  <label className="block text-[11px] text-slate-400 mb-1">{au.segmentVoice}</label>
                  <select
                    value={voice}
                    onChange={(e) => patchScene(scene.id, { audioVoice: e.target.value })}
                    className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-2.5 py-1.5 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                  >
                    {GEMINI_TTS_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    {au.speed} (<span className="tabular-nums">{speed.toFixed(2)}x</span>)
                  </label>
                  <input
                    type="range"
                    min={0.75}
                    max={1.35}
                    step={0.05}
                    value={speed}
                    onChange={(e) => patchScene(scene.id, { audioSpeed: Number(e.target.value) })}
                    className="w-full accent-[#4DB6D6]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">{au.pauseAfter}</label>
                  <input
                    type="number"
                    min={0}
                    max={3000}
                    step={50}
                    value={scene.pauseAfterMs}
                    onChange={(e) => patchScene(scene.id, { pauseAfterMs: Number(e.target.value) })}
                    className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-2.5 py-1.5 text-xs font-mono text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                  />
                </div>

                <div className="md:col-span-4">
                  {scene.audioUrl ? (
                    <audio controls src={scene.audioUrl} className="w-full h-10" />
                  ) : (
                    <div className="text-xs text-slate-500 italic py-2">{au.noAudioYet}</div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
