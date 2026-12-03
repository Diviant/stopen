import { useState } from "react";
import { Image as ImageIcon, LayoutGrid, List, Plus, Save, Sparkles, Trash2, Volume2 } from "lucide-react";
import {
  translateCameraAngle,
  translateShotType,
  TRANSLATIONS,
  type UiLang,
} from "../lib/i18n.ts";
import type { CameraAngle, ProjectData, SceneItem, ShotType } from "../shared/types.ts";
import { formatDurationMs, StatusText } from "./StatusText.tsx";

interface StoryboardViewProps {
  lang: UiLang;
  project: ProjectData;
  busyAction: string | null;
  onSaveProject: (next: ProjectData) => Promise<void>;
  onPolishScene: (sceneId: string) => Promise<void>;
  onOpenSceneImages: (sceneId: string) => void;
  onOpenSceneAudio: (sceneId: string) => void;
}

const SHOT_TYPES: ShotType[] = [
  "extreme-wide",
  "wide",
  "medium-wide",
  "medium",
  "medium-close",
  "close",
  "extreme-close",
  "insert",
];

const CAMERA_ANGLES: CameraAngle[] = [
  "eye-level",
  "low-angle",
  "high-angle",
  "dutch-tilt",
  "overhead",
  "over-shoulder",
  "pov",
];

export function StoryboardView({
  lang,
  project,
  busyAction,
  onSaveProject,
  onPolishScene,
  onOpenSceneImages,
  onOpenSceneAudio,
}: StoryboardViewProps) {
  const t = TRANSLATIONS[lang];
  const sb = t.storyboard;
  const [viewMode, setViewMode] = useState<"cards" | "timeline">("cards");
  const [editingSceneId, setEditingSceneId] = useState<string>(project.scenes[0]?.id ?? "");

  const orderedScenes = [...project.scenes].sort((a, b) => a.order - b.order);
  const activeScene = orderedScenes.find((s) => s.id === editingSceneId) ?? orderedScenes[0] ?? null;

  function patchScene(sceneId: string, patch: Partial<SceneItem>) {
    const next = {
      ...project,
      scenes: project.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)),
    };
    onSaveProject(next);
  }

  function toggleCharacterInScene(scene: SceneItem, charId: string) {
    const exists = scene.presentCharacterIds.includes(charId);
    const nextIds = exists
      ? scene.presentCharacterIds.filter((id) => id !== charId)
      : [...scene.presentCharacterIds, charId];
    patchScene(scene.id, { presentCharacterIds: nextIds });
  }

  function addScene() {
    const order = project.scenes.length + 1;
    const newScene: SceneItem = {
      id: `scene-${Date.now()}`,
      order,
      chapterId: project.chapters[0]?.id ?? "chap-1",
      title: lang === "ru" ? `Сцена ${order}` : `Scene ${order}`,
      location: lang === "ru" ? "Локация не указана" : "Unspecified location",
      locationDetails: "",
      presentCharacterIds: [],
      mainAction:
        lang === "ru"
          ? "Опишите точное визуальное действие в кадре."
          : "Describe the exact visual action in this scene.",
      requiredObjects: [],
      forbiddenElements: [],
      cameraAngle: "eye-level",
      shotType: "medium",
      composition: "",
      lighting: "",
      mood: "",
      storyText: "",
      narrationText: "",
      pauseAfterMs: 300,
      kenBurnsMotion: "auto",
      zoomPercent: 8,
      transition: "crossfade",
      sfxVolume: 0.35,
      variations: [],
      imageStatus: "draft",
      audioStatus: "draft",
    };
    onSaveProject({ ...project, scenes: [...project.scenes, newScene] });
    setEditingSceneId(newScene.id);
  }

  function deleteScene(sceneId: string) {
    const remaining = project.scenes
      .filter((s) => s.id !== sceneId)
      .sort((a, b) => a.order - b.order)
      .map((s, idx) => ({ ...s, order: idx + 1 }));
    onSaveProject({ ...project, scenes: remaining });
    if (editingSceneId === sceneId) setEditingSceneId(remaining[0]?.id ?? "");
  }

  const activeImageUrl = (sc: SceneItem) => {
    if (sc.approvedVariationId) {
      return sc.variations.find((v) => v.id === sc.approvedVariationId)?.url ?? sc.variations[0]?.url;
    }
    return sc.variations[0]?.url;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">{sb.title}</h2>
          <p className="text-xs text-slate-400">{sb.desc}</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#12161F] border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`px-3 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap ${
                viewMode === "cards" ? "bg-slate-800 text-slate-100" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{sb.cards}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("timeline")}
              className={`px-3 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap ${
                viewMode === "timeline" ? "bg-slate-800 text-slate-100" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>{sb.timeline}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={addScene}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{sb.addScene}</span>
          </button>
        </div>
      </div>

      {viewMode === "cards" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {orderedScenes.map((scene) => {
            const img = activeImageUrl(scene);
            const selected = activeScene?.id === scene.id;
            const presentNames = project.characters
              .filter((c) => scene.presentCharacterIds.includes(c.id))
              .map((c) => c.name);

            return (
              <div
                key={scene.id}
                onClick={() => setEditingSceneId(scene.id)}
                className={`cursor-pointer bg-[#12161F] border rounded-xl overflow-hidden flex flex-col justify-between transition-colors ${
                  selected ? "border-amber-500/80" : "border-slate-800/80 hover:border-slate-700"
                }`}
              >
                <div>
                  <div className="aspect-video bg-slate-950 relative overflow-hidden border-b border-slate-800/70 flex items-center justify-center">
                    {img ? (
                      <img
                        src={img}
                        alt={scene.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center p-4 text-xs text-slate-600">
                        <ImageIcon className="w-6 h-6 mx-auto mb-1 opacity-50" />
                        <span>{t.common.noArt}</span>
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />
                    <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[11px] text-slate-200 font-mono">
                      <span>{lang === "ru" ? `Сцена ${scene.order}` : `Scene ${scene.order}`}</span>
                      <span className="truncate max-w-[120px]">{translateShotType(scene.shotType, lang)}</span>
                    </div>
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-100 truncate">{scene.title}</h3>
                    </div>
                    <p className="text-xs text-slate-400 truncate">{scene.location}</p>
                    <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                      {scene.narrationText || scene.mainAction}
                    </p>
                    <div className="text-[11px] text-slate-500 truncate">
                      {presentNames.length > 0 ? presentNames.join(", ") : sb.emptySceneChars}
                    </div>
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-slate-800/70 flex items-center justify-between gap-2">
                  <StatusText
                    lang={lang}
                    status={scene.imageStatus}
                    label={`${lang === "ru" ? "Кадр" : "Img"}: ${t.status[scene.imageStatus === "queued" ? "generating" : scene.imageStatus]}`}
                  />
                  <div className="flex items-center gap-2">
                    <StatusText
                      lang={lang}
                      status={scene.audioStatus}
                      label={
                        scene.audioDurationMs
                          ? formatDurationMs(scene.audioDurationMs)
                          : lang === "ru"
                            ? "Звук"
                            : "Audio"
                      }
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-[#12161F] border border-slate-800/80 rounded-xl p-4 overflow-x-auto">
          <div className="flex items-stretch gap-3 min-w-max">
            {orderedScenes.map((scene) => {
              const img = activeImageUrl(scene);
              const selected = activeScene?.id === scene.id;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => setEditingSceneId(scene.id)}
                  className={`w-64 text-left rounded-xl border p-3 space-y-2 transition-colors shrink-0 ${
                    selected ? "bg-[#171D28] border-amber-500/80" : "bg-[#0B0D11] border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                    <span>
                      #{scene.order} · {scene.kenBurnsMotion}
                    </span>
                    <span>{formatDurationMs(scene.audioDurationMs || project.videoSettings.minHoldMs)}</span>
                  </div>
                  <div className="aspect-video rounded-lg overflow-hidden bg-slate-900 border border-slate-800">
                    {img ? (
                      <img src={img} alt={scene.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-slate-600">
                        {t.common.noArt}
                      </div>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-slate-100 truncate">{scene.title}</div>
                  <div className="text-[11px] text-slate-400 line-clamp-2">{scene.narrationText}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {activeScene && (
        <SceneInspectorForm
          key={activeScene.id}
          lang={lang}
          project={project}
          scene={activeScene}
          busyAction={busyAction}
          onSaveScene={(updated) =>
            onSaveProject({
              ...project,
              scenes: project.scenes.map((s) => (s.id === updated.id ? updated : s)),
            })
          }
          onDeleteScene={() => deleteScene(activeScene.id)}
          onPolishScene={() => onPolishScene(activeScene.id)}
          onToggleChar={(charId) => toggleCharacterInScene(activeScene, charId)}
          onOpenImages={() => onOpenSceneImages(activeScene.id)}
          onOpenAudio={() => onOpenSceneAudio(activeScene.id)}
        />
      )}
    </div>
  );
}

function SceneInspectorForm({
  lang,
  project,
  scene,
  busyAction,
  onSaveScene,
  onDeleteScene,
  onPolishScene,
  onToggleChar,
  onOpenImages,
  onOpenAudio,
}: {
  lang: UiLang;
  project: ProjectData;
  scene: SceneItem;
  busyAction: string | null;
  onSaveScene: (scene: SceneItem) => void;
  onDeleteScene: () => void;
  onPolishScene: () => void;
  onToggleChar: (charId: string) => void;
  onOpenImages: () => void;
  onOpenAudio: () => void;
}) {
  const t = TRANSLATIONS[lang];
  const sb = t.storyboard;
  const [draft, setDraft] = useState<SceneItem>(scene);

  return (
    <section className="bg-[#12161F] border border-slate-800/80 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/70">
        <div>
          <div className="text-xs font-mono text-amber-400">
            {lang === "ru" ? `Сцена ${draft.order}` : `Scene ${draft.order}`} · ID {draft.id}
          </div>
          <h3 className="text-lg font-semibold text-slate-100 mt-0.5">{draft.title}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPolishScene}
            disabled={Boolean(busyAction)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>{busyAction === `polish:${draft.id}` ? sb.polishing : sb.aiPolish}</span>
          </button>
          <button
            type="button"
            onClick={onOpenImages}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>{sb.openImages}</span>
          </button>
          <button
            type="button"
            onClick={onOpenAudio}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{sb.openAudio}</span>
          </button>
          <button
            type="button"
            onClick={() => onSaveScene(draft)}
            disabled={Boolean(busyAction)}
            className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{sb.saveScene}</span>
          </button>
          {project.scenes.length > 1 && (
            <button
              type="button"
              onClick={onDeleteScene}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800"
              title={t.common.delete}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-medium text-slate-300">{sb.charsPresentLabel}</div>
        <div className="flex flex-wrap gap-2">
          {project.characters.map((c) => {
            const checked = scene.presentCharacterIds.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onToggleChar(c.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  checked
                    ? "bg-amber-500/15 border-amber-500/60 text-amber-200"
                    : "bg-[#0B0D11] border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                {checked ? "✓ " : ""}
                {c.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">{sb.sceneTitle}</label>
          <input
            type="text"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">{sb.location}</label>
          <input
            type="text"
            value={draft.location}
            onChange={(e) => setDraft({ ...draft, location: e.target.value })}
            className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">{sb.mood}</label>
          <input
            type="text"
            value={draft.mood}
            onChange={(e) => setDraft({ ...draft, mood: e.target.value })}
            className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">{sb.locationDetails}</label>
          <textarea
            rows={2}
            value={draft.locationDetails}
            onChange={(e) => setDraft({ ...draft, locationDetails: e.target.value })}
            className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">{sb.mainAction}</label>
          <textarea
            rows={2}
            value={draft.mainAction}
            onChange={(e) => setDraft({ ...draft, mainAction: e.target.value })}
            className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">{sb.shotType}</label>
          <select
            value={draft.shotType}
            onChange={(e) => setDraft({ ...draft, shotType: e.target.value as ShotType })}
            className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
          >
            {SHOT_TYPES.map((st) => (
              <option key={st} value={st}>
                {translateShotType(st, lang)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">{sb.cameraAngle}</label>
          <select
            value={draft.cameraAngle}
            onChange={(e) => setDraft({ ...draft, cameraAngle: e.target.value as CameraAngle })}
            className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
          >
            {CAMERA_ANGLES.map((ang) => (
              <option key={ang} value={ang}>
                {translateCameraAngle(ang, lang)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">{sb.composition}</label>
          <input
            type="text"
            value={draft.composition}
            onChange={(e) => setDraft({ ...draft, composition: e.target.value })}
            className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">{sb.lighting}</label>
          <input
            type="text"
            value={draft.lighting}
            onChange={(e) => setDraft({ ...draft, lighting: e.target.value })}
            className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">{sb.requiredObjects}</label>
          <input
            type="text"
            value={draft.requiredObjects.join(", ")}
            onChange={(e) =>
              setDraft({
                ...draft,
                requiredObjects: e.target.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
            className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">{sb.forbiddenObjects}</label>
          <input
            type="text"
            value={draft.forbiddenElements.join(", ")}
            onChange={(e) =>
              setDraft({
                ...draft,
                forbiddenElements: e.target.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
            className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-300 mb-1">
          {sb.narrationText} ({project.narrationLanguage === "ru" ? t.projects.langRu : t.projects.langEn})
        </label>
        <textarea
          rows={3}
          value={draft.narrationText}
          onChange={(e) => setDraft({ ...draft, narrationText: e.target.value })}
          className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 leading-relaxed"
        />
      </div>
    </section>
  );
}
