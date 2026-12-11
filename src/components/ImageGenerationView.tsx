import { useState } from "react";
import { Check, Lock, RefreshCw, ShieldAlert, Upload } from "lucide-react";
import { TRANSLATIONS, type UiLang } from "../lib/i18n.ts";
import { compileScenePrompt } from "../shared/promptCompiler.ts";
import type { ImageProviderKind, ImageVariation, ProjectData, ProviderSettings } from "../shared/types.ts";
import { StatusText } from "./StatusText.tsx";

interface ImageGenerationViewProps {
  lang: UiLang;
  project: ProjectData;
  settings: ProviderSettings;
  selectedSceneId: string;
  busyAction: string | null;
  onSelectScene: (sceneId: string) => void;
  onSaveProject: (next: ProjectData) => Promise<void>;
  onGenerateImage: (
    sceneId: string,
    opts: { count: number; forceOverwrite: boolean; provider: ImageProviderKind },
  ) => Promise<void>;
  onApproveVariation: (sceneId: string, variationId: string) => Promise<void>;
  onUploadFile: (file: File) => Promise<{ url: string }>;
}

export function ImageGenerationView({
  lang,
  project,
  settings,
  selectedSceneId,
  busyAction,
  onSelectScene,
  onSaveProject,
  onGenerateImage,
  onApproveVariation,
  onUploadFile,
}: ImageGenerationViewProps) {
  const t = TRANSLATIONS[lang];
  const im = t.images;
  const ordered = [...project.scenes].sort((a, b) => a.order - b.order);
  const scene = ordered.find((s) => s.id === selectedSceneId) ?? ordered[0] ?? null;

  const [provider, setProvider] = useState<ImageProviderKind>(settings.activeImageProvider);
  const [count, setCount] = useState<number>(1);
  const [confirmReplace, setConfirmReplace] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);

  if (!scene) {
    return (
      <p className="text-sm text-slate-400">
        {lang === "ru" ? "Сначала добавьте сцены в разделе «Раскадровка»." : "Add scenes in Storyboard first."}
      </p>
    );
  }

  const compiled = compileScenePrompt(project, scene);
  const promptValue = scene.promptOverride ?? compiled.fullPrompt;
  const negValue = scene.negativePromptOverride ?? compiled.negativePrompt;
  const isApproved = scene.imageStatus === "approved";

  async function handleUploadCustomArt(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !scene) return;
    setUploading(true);
    try {
      const uploaded = await onUploadFile(file);
      const newVar: ImageVariation = {
        id: `var-up-${Date.now()}`,
        url: uploaded.url,
        prompt: promptValue,
        negativePrompt: negValue,
        provider: "manual-upload",
        model: file.name,
        createdAt: new Date().toISOString(),
        status: "generated",
      };
      await onSaveProject({
        ...project,
        scenes: project.scenes.map((s) =>
          s.id === scene.id
            ? {
                ...s,
                variations: [newVar, ...s.variations],
                imageStatus: s.approvedVariationId ? "approved" : "generated",
              }
            : s,
        ),
      });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6">
      <aside className="lg:col-span-3 space-y-2">
        <div className="text-xs font-semibold text-slate-300 px-1 pb-1">
          {im.scenesList} (<span className="tabular-nums">{ordered.length}</span>)
        </div>
        <div className="flex lg:flex-col gap-2.5 lg:gap-2 overflow-x-auto lg:overflow-x-visible pb-2 lg:pb-0">
          {ordered.map((sc) => {
            const thumb =
              sc.variations.find((v) => v.id === sc.approvedVariationId)?.url ?? sc.variations[0]?.url;
            const active = sc.id === scene.id;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => {
                  onSelectScene(sc.id);
                  setConfirmReplace(false);
                }}
                className={`min-w-[210px] lg:min-w-0 lg:w-full shrink-0 text-left p-2.5 rounded-xl border transition-colors flex items-center gap-3 ${
                  active ? "bg-[#0B2A3D]/55 border-[#4DB6D6]/75" : "bg-[#080F16] border-[#0B2A3D] hover:border-[#104E6F]"
                }`}
              >
                <div className="w-16 h-10 rounded bg-[#05090E] border border-[#0B2A3D] overflow-hidden shrink-0 flex items-center justify-center">
                  {thumb ? (
                    <img src={thumb} alt={sc.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[10px] text-slate-600">{t.common.noArt}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#E6F8FF] truncate">
                    {sc.order}. {sc.title}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <StatusText lang={lang} status={sc.imageStatus} />
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {sc.variations.length} {lang === "ru" ? "вар." : "v"}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      <section className="lg:col-span-9 space-y-6">
        <div className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#0B2A3D]/80">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="font-mono text-[#4DB6D6]">
                  {lang === "ru" ? `Сцена ${scene.order}` : `Scene ${scene.order}`}
                </span>
                <span aria-hidden="true">·</span>
                <StatusText lang={lang} status={scene.imageStatus} />
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {compiled.includedCharacterIds.length} {im.lockedChars}
                </span>
              </div>
              <h2 className="text-lg font-semibold text-[#E6F8FF] mt-0.5">{scene.title}</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as ImageProviderKind)}
                className="flex-1 sm:flex-initial rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
              >
                <option value="comfyui">
                  {lang === "ru" ? "ComfyUI (Локальный / сервер)" : "ComfyUI (Local/Self-Hosted)"}
                </option>
                <option value="a1111">Stable Diffusion WebUI (A1111)</option>
                <option value="huggingface">HuggingFace Inference</option>
                <option value="openai-compat">
                  {lang === "ru" ? "OpenAI-совместимый сервер" : "OpenAI-Compatible Server"}
                </option>
              </select>

              <select
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="rounded-lg bg-[#05090E] border border-[#0B2A3D] px-2.5 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
              >
                <option value={1}>1 {im.variationLabel}</option>
                <option value={2}>2 {im.variationsCount}</option>
                <option value={3}>3 {im.variationsCount}</option>
              </select>

              <label className="cursor-pointer min-h-[40px] sm:min-h-[36px] px-3 py-2 text-xs font-medium rounded-lg border border-[#104E6F]/70 hover:bg-[#0B2A3D]/60 text-[#E6F8FF] inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors">
                <Upload className="w-3.5 h-3.5 text-[#4DB6D6]" />
                <span>{uploading ? t.common.uploading : im.uploadArt}</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleUploadCustomArt} />
              </label>

              <button
                type="button"
                disabled={Boolean(busyAction) || (isApproved && !confirmReplace)}
                onClick={() => onGenerateImage(scene.id, { count, forceOverwrite: confirmReplace, provider })}
                className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-[36px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] shadow-[0_0_16px_rgba(77,182,214,0.14)] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyAction === `img:${scene.id}` ? "animate-spin" : ""}`} />
                <span>{busyAction === `img:${scene.id}` ? im.generatingBtn : im.generateBtn}</span>
              </button>
            </div>
          </div>

          {scene.imageError && (
            <div className="p-3.5 rounded-lg bg-rose-950/40 border border-rose-800/70 text-xs text-rose-200 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">{im.providerError}</div>
                <div className="text-rose-300/90 mt-0.5">{scene.imageError}</div>
              </div>
            </div>
          )}

          {isApproved && (
            <div className="p-3.5 rounded-lg bg-[#0B2A3D]/50 border border-[#1E7EA0]/80 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-[#A9E4F7]">
                <Lock className="w-4 h-4 shrink-0 text-[#4DB6D6]" />
                <span>{im.approvedLockNote}</span>
              </div>
              <label className="inline-flex items-center gap-2 text-[#E6F8FF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmReplace}
                  onChange={(e) => setConfirmReplace(e.target.checked)}
                  className="accent-[#4DB6D6]"
                />
                <span>{im.allowReplace}</span>
              </label>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-300">
              {im.activeRefs} (<span className="tabular-nums">{compiled.referenceImagePaths.length}</span>)
            </div>
            {compiled.referenceImagePaths.length === 0 ? (
              <p className="text-xs text-slate-500">{im.noRefsAttached}</p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {compiled.referenceImagePaths.map((refUrl) => (
                  <div
                    key={refUrl}
                    className="w-16 h-20 rounded-lg overflow-hidden border border-[#104E6F] bg-[#05090E]"
                  >
                    <img
                      src={refUrl}
                      alt={lang === "ru" ? "Референс персонажа" : "Character reference"}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-300">{im.compiledPromptLabel}</label>
                {scene.promptOverride && (
                  <button
                    type="button"
                    onClick={() =>
                      onSaveProject({
                        ...project,
                        scenes: project.scenes.map((s) =>
                          s.id === scene.id ? { ...s, promptOverride: undefined } : s,
                        ),
                      })
                    }
                    className="text-[11px] text-[#4DB6D6] hover:text-[#A9E4F7] hover:underline"
                  >
                    {im.resetAutoPrompt}
                  </button>
                )}
              </div>
              <textarea
                rows={11}
                value={promptValue}
                onChange={(e) =>
                  onSaveProject({
                    ...project,
                    scenes: project.scenes.map((s) =>
                      s.id === scene.id ? { ...s, promptOverride: e.target.value } : s,
                    ),
                  })
                }
                className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] p-3 text-xs font-mono text-slate-200 leading-relaxed focus:outline-none focus:border-[#4DB6D6]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">{im.negativePromptLabel}</label>
              <textarea
                rows={5}
                value={negValue}
                onChange={(e) =>
                  onSaveProject({
                    ...project,
                    scenes: project.scenes.map((s) =>
                      s.id === scene.id ? { ...s, negativePromptOverride: e.target.value } : s,
                    ),
                  })
                }
                className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] p-3 text-xs font-mono text-slate-300 leading-relaxed focus:outline-none focus:border-[#4DB6D6]"
              />

              <div className="mt-3 p-3.5 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-slate-400 space-y-1.5">
                <div className="font-semibold text-[#A9E4F7]">{im.safeguardsTitle}</div>
                <div>{im.safeguard1}</div>
                <div>{im.safeguard2}</div>
                <div>{im.safeguard3}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
            <h3 className="text-sm font-semibold text-[#E6F8FF]">
              {im.variationsTitle} (<span className="tabular-nums">{scene.variations.length}</span>)
            </h3>
            <span className="text-xs text-slate-500">{im.variationsHint}</span>
          </div>

          {scene.variations.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-[#0B2A3D] rounded-xl">
              {im.noVariations}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {scene.variations.map((v) => {
                const approved = scene.approvedVariationId === v.id;
                return (
                  <div
                    key={v.id}
                    className={`rounded-xl border overflow-hidden bg-[#05090E] ${
                      approved ? "border-[#4DB6D6]" : "border-[#0B2A3D]"
                    }`}
                  >
                    <div className="aspect-video bg-[#030608] overflow-hidden">
                      <img
                        src={v.url}
                        alt={`${scene.order}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0 text-xs">
                        <div className="font-medium text-[#E6F8FF] truncate">
                          {v.provider} · {v.model}
                        </div>
                        <div className="text-slate-500 font-mono text-[11px] tabular-nums">
                          {v.seed ? `seed ${v.seed} · ` : ""}
                          {new Date(v.createdAt).toLocaleTimeString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onApproveVariation(scene.id, v.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          approved
                            ? "bg-[#104E6F]/45 text-[#A9E4F7] border border-[#4DB6D6]/55"
                            : "bg-[#0B2A3D]/55 hover:bg-[#104E6F]/65 text-[#E6F8FF]"
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{approved ? im.approvedBtn : im.approveLock}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
