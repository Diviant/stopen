import { useState } from "react";
import { Copy, Download, FolderOpen, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import {
  translateGenre,
  translatePresetName,
  translateStoryStyle,
  TRANSLATIONS,
  type UiLang,
} from "../lib/i18n.ts";
import {
  GEMINI_TTS_VOICES,
  STORYTELLING_STYLES,
  STYLE_PRESETS,
  SUPPORTED_GENRES,
} from "../shared/promptCompiler.ts";
import type { NarrationLanguage, ProjectData, VideoAspect } from "../shared/types.ts";

interface ProjectsViewProps {
  lang: UiLang;
  projects: ProjectData[];
  activeProjectId: string;
  busyAction: string | null;
  onSelectProject: (id: string) => void;
  onGenerateStory: (payload: {
    titleOrIdea: string;
    genre: string;
    storytellingStyle: string;
    stylePresetKey: string;
    customStyleNotes: string;
    targetDurationMinutes: number;
    narrationLanguage: NarrationLanguage;
    defaultVoiceId: string;
    aspect: VideoAspect;
  }) => Promise<void>;
  onCreateBlank: (title: string, genre: string, lang: NarrationLanguage) => Promise<void>;
  onDuplicate: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onImportJson: (project: ProjectData) => Promise<void>;
}

export function ProjectsView({
  lang,
  projects,
  activeProjectId,
  busyAction,
  onSelectProject,
  onGenerateStory,
  onCreateBlank,
  onDuplicate,
  onDelete,
  onImportJson,
}: ProjectsViewProps) {
  const t = TRANSLATIONS[lang];
  const p = t.projects;

  const [genreFilter, setGenreFilter] = useState<string>("all");
  const [idea, setIdea] = useState("");
  const [genre, setGenre] = useState<string>("Post-apocalyptic");
  const [customGenre, setCustomGenre] = useState("");
  const [storyStyle, setStoryStyle] = useState<string>(STORYTELLING_STYLES[0]);
  const [stylePresetKey, setStylePresetKey] = useState<string>(STYLE_PRESETS[0].key);
  const [customStyleNotes, setCustomStyleNotes] = useState("");
  const [duration, setDuration] = useState<number>(3);
  const [language, setLanguage] = useState<NarrationLanguage>("ru");
  const [voiceId, setVoiceId] = useState<string>("Charon");
  const [aspect, setAspect] = useState<VideoAspect>("16:9");
  const [blankTitle, setBlankTitle] = useState("");

  const filtered =
    genreFilter === "all" ? projects : projects.filter((item) => item.genre.toLowerCase() === genreFilter.toLowerCase());

  async function handleGenerateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!idea.trim()) return;
    await onGenerateStory({
      titleOrIdea: idea.trim(),
      genre: genre === "__custom__" ? customGenre.trim() || "Adventure" : genre,
      storytellingStyle: storyStyle,
      stylePresetKey,
      customStyleNotes,
      targetDurationMinutes: duration,
      narrationLanguage: language,
      defaultVoiceId: voiceId,
      aspect,
    });
    setIdea("");
  }

  function handleExportJson(proj: ProjectData) {
    const blob = new Blob([JSON.stringify(proj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${proj.id}.openmanga.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as ProjectData;
        if (parsed.title && Array.isArray(parsed.scenes)) {
          await onImportJson({
            ...parsed,
            id: `proj-imp-${Date.now()}`,
          });
        }
      } catch {
        // handled upstream
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  return (
    <div className="space-y-8">
      <section className="bg-[#12161F] border border-slate-800/80 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">{p.createTitle}</h2>
            <p className="text-xs text-slate-400">{p.createDesc}</p>
          </div>
          <label className="cursor-pointer px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 inline-flex items-center gap-2 whitespace-nowrap self-start">
            <Upload className="w-3.5 h-3.5" />
            <span>{p.importJson}</span>
            <input type="file" accept=".json" className="hidden" onChange={handleImportFile} />
          </label>
        </div>

        <form onSubmit={handleGenerateSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">{p.ideaLabel}</label>
            <textarea
              rows={3}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder={p.ideaPlaceholder}
              className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-amber-500"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">{p.genreLabel}</label>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
              >
                {SUPPORTED_GENRES.map((g) => (
                  <option key={g} value={g}>
                    {translateGenre(g, lang)}
                  </option>
                ))}
                <option value="__custom__">{p.customGenreOption}</option>
              </select>
              {genre === "__custom__" && (
                <input
                  type="text"
                  value={customGenre}
                  onChange={(e) => setCustomGenre(e.target.value)}
                  placeholder={p.customGenrePlaceholder}
                  className="mt-2 w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-1.5 text-xs text-slate-100"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">{p.styleLabel}</label>
              <select
                value={storyStyle}
                onChange={(e) => setStoryStyle(e.target.value)}
                className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
              >
                {STORYTELLING_STYLES.map((st) => (
                  <option key={st} value={st}>
                    {translateStoryStyle(st, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">{p.visualLockLabel}</label>
              <select
                value={stylePresetKey}
                onChange={(e) => setStylePresetKey(e.target.value)}
                className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
              >
                {STYLE_PRESETS.map((sp) => (
                  <option key={sp.key} value={sp.key}>
                    {translatePresetName(sp.key, sp.name, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">{p.narrationLangLabel}</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as NarrationLanguage)}
                className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
              >
                <option value="ru">{p.langRu}</option>
                <option value="en">{p.langEn}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {p.durationLabel} ({duration} {p.minUnit})
              </label>
              <input
                type="range"
                min={1}
                max={10}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="w-full accent-amber-500 mt-1.5"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">{p.defaultVoiceLabel}</label>
              <select
                value={voiceId}
                onChange={(e) => setVoiceId(e.target.value)}
                className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
              >
                {GEMINI_TTS_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">{p.videoFormatLabel}</label>
              <select
                value={aspect}
                onChange={(e) => setAspect(e.target.value as VideoAspect)}
                className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
              >
                <option value="16:9">{p.format169}</option>
                <option value="9:16">{p.format916}</option>
                <option value="1:1">{p.format11}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">{p.customNotesLabel}</label>
              <input
                type="text"
                value={customStyleNotes}
                onChange={(e) => setCustomStyleNotes(e.target.value)}
                placeholder={p.customNotesPlaceholder}
                className="w-full rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={blankTitle}
                onChange={(e) => setBlankTitle(e.target.value)}
                placeholder={p.blankPlaceholder}
                className="rounded-lg bg-[#0B0D11] border border-slate-800 px-3 py-2 text-xs text-slate-100 w-60"
              />
              <button
                type="button"
                disabled={!blankTitle.trim() || Boolean(busyAction)}
                onClick={async () => {
                  await onCreateBlank(blankTitle.trim(), genre === "__custom__" ? "Adventure" : genre, language);
                  setBlankTitle("");
                }}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{p.createBlank}</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={!idea.trim() || Boolean(busyAction)}
              className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              <span>{busyAction === "generate-story" ? p.generatingStoryBtn : p.generateStoryBtn}</span>
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-200">
            {p.libraryTitle} ({filtered.length})
          </h3>
          <div className="flex items-center gap-1 p-1 bg-[#12161F] border border-slate-800 rounded-lg overflow-x-auto max-w-full">
            {["all", "Post-apocalyptic", "Survival", "Horror", "Mysteries", "Science fiction", "Fantasy"].map(
              (f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setGenreFilter(f)}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    genreFilter === f ? "bg-slate-800 text-slate-100" : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {f === "all" ? p.allGenres : translateGenre(f, lang)}
                </button>
              ),
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((proj) => {
            const isActive = proj.id === activeProjectId;
            const thumb = proj.scenes.find((s) => s.variations[0]?.url)?.variations[0]?.url;
            return (
              <div
                key={proj.id}
                className={`bg-[#12161F] border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isActive ? "border-amber-500/70" : "border-slate-800/80"
                }`}
              >
                <div className="flex gap-4">
                  <div className="w-28 h-20 rounded-lg overflow-hidden bg-slate-900 border border-slate-800 shrink-0 flex items-center justify-center">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={proj.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-600">{t.common.noArt}</span>
                    )}
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span>{translateGenre(proj.genre, lang)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{proj.narrationLanguage.toUpperCase()}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {proj.scenes.length} {t.common.scenes}
                      </span>
                    </div>
                    <h4 className="text-base font-semibold text-slate-100 truncate">{proj.title}</h4>
                    <p className="text-xs text-slate-400 line-clamp-2">{proj.premise || p.noPremise}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-800/70">
                  <button
                    type="button"
                    onClick={() => onSelectProject(proj.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap ${
                      isActive
                        ? "bg-amber-500/15 text-amber-300 border border-amber-500/40"
                        : "bg-slate-800 hover:bg-slate-700 text-slate-100"
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{isActive ? p.activeWorkspace : p.openProject}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleExportJson(proj)}
                      className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                      title={t.common.download}
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicate(proj.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                      title={t.common.duplicate}
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    {projects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDelete(proj.id)}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                        title={t.common.delete}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
