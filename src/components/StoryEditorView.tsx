import { useState } from "react";
import { RefreshCw, Save } from "lucide-react";
import {
  translateGenre,
  translatePresetName,
  translateStoryStyle,
  TRANSLATIONS,
  type UiLang,
} from "../lib/i18n.ts";
import { STORYTELLING_STYLES, STYLE_PRESETS, SUPPORTED_GENRES } from "../shared/promptCompiler.ts";
import type { NarrationLanguage, ProjectData } from "../shared/types.ts";

interface StoryEditorViewProps {
  lang: UiLang;
  project: ProjectData;
  busyAction: string | null;
  onSaveProject: (next: ProjectData) => Promise<void>;
  onRegenerateChapter: (chapterId: string, direction: string) => Promise<void>;
}

export function StoryEditorView({
  lang,
  project,
  busyAction,
  onSaveProject,
  onRegenerateChapter,
}: StoryEditorViewProps) {
  const t = TRANSLATIONS[lang];
  const s = t.story;

  const [draft, setDraft] = useState<ProjectData>(project);
  const [chapterDirections, setChapterDirections] = useState<Record<string, string>>({});

  if (draft.id !== project.id) {
    setDraft(project);
  }

  function updateChapter(chapterId: string, field: "title" | "summary" | "prose", value: string) {
    setDraft((prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) => (c.id === chapterId ? { ...c, [field]: value } : c)),
    }));
  }

  function addChapter() {
    const order = draft.chapters.length + 1;
    setDraft((prev) => ({
      ...prev,
      chapters: [
        ...prev.chapters,
        {
          id: `chap-${Date.now()}`,
          order,
          title: lang === "ru" ? `Глава ${order}` : `Chapter ${order}`,
          summary: "",
          prose: "",
        },
      ],
    }));
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <section className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#E6F8FF]">{s.headerTitle}</h2>
            <p className="text-xs text-slate-400">{s.headerDesc}</p>
          </div>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => onSaveProject(draft)}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] shadow-[0_0_16px_rgba(77,182,214,0.14)] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>{busyAction === "save-project" ? t.common.saving : s.saveChanges}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">{s.storyTitle}</label>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-sm text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">{s.genre}</label>
              <select
                value={SUPPORTED_GENRES.includes(draft.genre as (typeof SUPPORTED_GENRES)[number]) ? draft.genre : "__custom__"}
                onChange={(e) =>
                  setDraft({ ...draft, genre: e.target.value === "__custom__" ? draft.genre : e.target.value })
                }
                className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
              >
                {SUPPORTED_GENRES.map((g) => (
                  <option key={g} value={g}>
                    {translateGenre(g, lang)}
                  </option>
                ))}
                <option value="__custom__">{draft.genre}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">{s.narrationLanguage}</label>
              <select
                value={draft.narrationLanguage}
                onChange={(e) => setDraft({ ...draft, narrationLanguage: e.target.value as NarrationLanguage })}
                className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
              >
                <option value="ru">{t.projects.langRu}</option>
                <option value="en">{t.projects.langEn}</option>
              </select>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">{s.premise}</label>
          <textarea
            rows={2}
            value={draft.premise}
            onChange={(e) => setDraft({ ...draft, premise: e.target.value })}
            className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-sm text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">{s.storytellingStyle}</label>
            <select
              value={draft.storytellingStyle}
              onChange={(e) => setDraft({ ...draft, storytellingStyle: e.target.value })}
              className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
            >
              {STORYTELLING_STYLES.map((st) => (
                <option key={st} value={st}>
                  {translateStoryStyle(st, lang)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">{s.visualStyleLock}</label>
            <select
              value={draft.stylePresetKey}
              onChange={(e) => setDraft({ ...draft, stylePresetKey: e.target.value })}
              className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
            >
              {STYLE_PRESETS.map((p) => (
                <option key={p.key} value={p.key}>
                  {translatePresetName(p.key, p.name, lang)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">{s.customArtNotes}</label>
            <input
              type="text"
              value={draft.customStyleNotes}
              onChange={(e) => setDraft({ ...draft, customStyleNotes: e.target.value })}
              className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
            />
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#E6F8FF]">
            {s.chaptersSection} (<span className="tabular-nums">{draft.chapters.length}</span>)
          </h3>
          <button
            type="button"
            onClick={addChapter}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#104E6F]/70 hover:bg-[#0B2A3D]/60 text-[#E6F8FF] transition-colors"
          >
            {s.addChapter}
          </button>
        </div>

        <div className="space-y-5">
          {draft.chapters.map((ch) => {
            const chapterScenes = project.scenes.filter((sc) => sc.chapterId === ch.id);
            const regenBusy = busyAction === `regen-chapter:${ch.id}`;
            return (
              <div key={ch.id} className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <span className="text-xs font-mono text-[#4DB6D6] shrink-0">0{ch.order}.</span>
                    <input
                      type="text"
                      value={ch.title}
                      onChange={(e) => updateChapter(ch.id, "title", e.target.value)}
                      className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-1.5 text-sm font-semibold text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                    />
                  </div>
                  <span className="text-xs text-slate-400 tabular-nums shrink-0">
                    {chapterScenes.length} {s.linkedScenes}
                  </span>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">{s.chapterSummary}</label>
                  <input
                    type="text"
                    value={ch.summary}
                    onChange={(e) => updateChapter(ch.id, "summary", e.target.value)}
                    className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-[#4DB6D6]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">{s.chapterProse}</label>
                  <textarea
                    rows={5}
                    value={ch.prose}
                    onChange={(e) => updateChapter(ch.id, "prose", e.target.value)}
                    className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3.5 py-2.5 text-sm text-slate-200 leading-relaxed focus:outline-none focus:border-[#4DB6D6]"
                  />
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2 border-t border-[#0B2A3D]/80">
                  <input
                    type="text"
                    value={chapterDirections[ch.id] ?? ""}
                    onChange={(e) => setChapterDirections({ ...chapterDirections, [ch.id]: e.target.value })}
                    placeholder={s.regenDirectionPlaceholder}
                    className="flex-1 rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-[#4DB6D6]"
                  />
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={async () => {
                      await onSaveProject(draft);
                      await onRegenerateChapter(ch.id, chapterDirections[ch.id] ?? "");
                    }}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#104E6F]/70 hover:bg-[#0B2A3D]/60 text-[#E6F8FF] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${regenBusy ? "animate-spin text-[#4DB6D6]" : "text-[#4DB6D6]"}`} />
                    <span>{regenBusy ? s.regenChapterBusy : s.regenChapterBtn}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
