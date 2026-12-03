import { useEffect, useState } from "react";
import {
  BookOpen,
  Clapperboard,
  Download,
  Film,
  FolderKanban,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  Mic,
  Users,
  X,
} from "lucide-react";
import { AudioStudioView } from "./components/AudioStudioView.tsx";
import { CharactersView } from "./components/CharactersView.tsx";
import { DashboardView, type NavTab } from "./components/DashboardView.tsx";
import { ExportSettingsView } from "./components/ExportSettingsView.tsx";
import { ImageGenerationView } from "./components/ImageGenerationView.tsx";
import { ProjectsView } from "./components/ProjectsView.tsx";
import { StoryboardView } from "./components/StoryboardView.tsx";
import { StoryEditorView } from "./components/StoryEditorView.tsx";
import { VideoEditorView } from "./components/VideoEditorView.tsx";
import { api, type ProviderHealthPayload } from "./lib/api.ts";
import { TRANSLATIONS, type UiLang } from "./lib/i18n.ts";
import type {
  ApiLogRecord,
  ImageProviderKind,
  JobRecord,
  NarrationLanguage,
  ProjectData,
  ProviderSettings,
  TtsProviderKind,
  VideoAspect,
} from "./shared/types.ts";

const NAV_DEF: { id: NavTab; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "dashboard", icon: LayoutDashboard },
  { id: "projects", icon: FolderKanban },
  { id: "story", icon: BookOpen },
  { id: "characters", icon: Users },
  { id: "storyboard", icon: Clapperboard },
  { id: "images", icon: ImageIcon },
  { id: "audio", icon: Mic },
  { id: "video", icon: Film },
  { id: "export", icon: Download },
];

export default function App() {
  const [lang, setLang] = useState<UiLang>(() => {
    try {
      return localStorage.getItem("openmanga_ui_lang") === "en" ? "en" : "ru";
    } catch {
      return "ru";
    }
  });
  const [tab, setTab] = useState<NavTab>("dashboard");
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<ProjectData[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>("");
  const [selectedSceneId, setSelectedSceneId] = useState<string>("");
  const [settings, setSettings] = useState<ProviderSettings | null>(null);
  const [health, setHealth] = useState<ProviderHealthPayload | null>(null);
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [logs, setLogs] = useState<ApiLogRecord[]>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const t = TRANSLATIONS[lang];

  function changeLang(next: UiLang) {
    setLang(next);
    try {
      localStorage.setItem("openmanga_ui_lang", next);
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }

  async function refreshAll(preferredProjectId?: string) {
    const data = await api.bootstrap();
    setProjects(data.projects);
    setSettings(data.settings);
    setJobs(data.jobs);
    setLogs(data.logs);
    setHealth(data.health);
    const nextProj =
      data.projects.find((p) => p.id === (preferredProjectId || activeProjectId)) ?? data.projects[0];
    if (nextProj) {
      setActiveProjectId(nextProj.id);
      if (!nextProj.scenes.some((s) => s.id === selectedSceneId)) {
        setSelectedSceneId(nextProj.scenes[0]?.id ?? "");
      }
    }
  }

  useEffect(() => {
    refreshAll()
      .catch((err) => setToast({ kind: "error", text: err instanceof Error ? err.message : String(err) }))
      .finally(() => setLoading(false));
  }, []);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;

  function notify(kind: "ok" | "error", text: string) {
    setToast({ kind, text });
  }

  function replaceProjectInState(updated: ProjectData) {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === updated.id);
      return exists ? prev.map((p) => (p.id === updated.id ? updated : p)) : [updated, ...prev];
    });
  }

  async function syncTelemetry() {
    const [j, l] = await Promise.all([api.getJobs(), api.getLogs()]);
    setJobs(j);
    setLogs(l);
  }

  async function handleSaveProject(next: ProjectData) {
    setBusyAction("save-project");
    try {
      const saved = await api.saveProject(next);
      replaceProjectInState(saved);
      notify("ok", t.toasts.saved);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateStory(payload: {
    titleOrIdea: string;
    genre: string;
    storytellingStyle: string;
    stylePresetKey: string;
    customStyleNotes: string;
    targetDurationMinutes: number;
    narrationLanguage: NarrationLanguage;
    defaultVoiceId: string;
    aspect: VideoAspect;
  }) {
    setBusyAction("generate-story");
    try {
      const created = await api.generateStory(payload);
      replaceProjectInState(created);
      setActiveProjectId(created.id);
      setSelectedSceneId(created.scenes[0]?.id ?? "");
      setTab("storyboard");
      notify(
        "ok",
        lang === "ru"
          ? `Создана история «${created.title}» (${created.scenes.length} ${t.common.scenes}).`
          : `Generated "${created.title}" with ${created.scenes.length} scenes.`,
      );
      await syncTelemetry();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
      await syncTelemetry();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRegenerateChapter(chapterId: string, direction: string) {
    if (!activeProject) return;
    setBusyAction(`regen-chapter:${chapterId}`);
    try {
      const updated = await api.regenerateChapter(activeProject.id, chapterId, direction);
      replaceProjectInState(updated);
      notify("ok", t.toasts.chapterRegen);
      await syncTelemetry();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
      await syncTelemetry();
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePolishScene(sceneId: string) {
    if (!activeProject) return;
    setBusyAction(`polish:${sceneId}`);
    try {
      const updated = await api.polishScene(activeProject.id, sceneId);
      replaceProjectInState(updated);
      notify("ok", t.toasts.scenePolished);
      await syncTelemetry();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateImage(
    sceneId: string,
    opts: { count: number; forceOverwrite: boolean; provider: ImageProviderKind },
  ) {
    if (!activeProject) return;
    setBusyAction(`img:${sceneId}`);
    try {
      const updated = await api.generateSceneImage(activeProject.id, sceneId, opts);
      replaceProjectInState(updated);
      notify("ok", t.toasts.imageGenerated);
      await syncTelemetry();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
      await refreshAll(activeProject.id);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleApproveVariation(sceneId: string, variationId: string) {
    if (!activeProject) return;
    setBusyAction(`approve:${sceneId}`);
    try {
      const updated = await api.approveSceneImage(activeProject.id, sceneId, variationId);
      replaceProjectInState(updated);
      notify("ok", t.toasts.imageApproved);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateSceneAudio(
    sceneId: string,
    opts: { voiceId: string; speed: number; forceOverwrite: boolean; provider: TtsProviderKind },
  ) {
    if (!activeProject) return;
    setBusyAction(`audio:${sceneId}`);
    try {
      const updated = await api.generateSceneAudio(activeProject.id, sceneId, opts);
      replaceProjectInState(updated);
      notify("ok", t.toasts.audioGenerated);
      await syncTelemetry();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
      await refreshAll(activeProject.id);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateAllAudio(onlyMissing = true) {
    if (!activeProject) return;
    setBusyAction("audio-all");
    try {
      const updated = await api.generateAllAudio(activeProject.id, onlyMissing);
      replaceProjectInState(updated);
      notify("ok", t.toasts.audioAllGenerated);
      await syncTelemetry();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
      await syncTelemetry();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRenderVideo() {
    if (!activeProject) return;
    setBusyAction("render-video");
    try {
      const updated = await api.renderVideo(activeProject.id);
      replaceProjectInState(updated);
      setTab("export");
      notify("ok", t.toasts.videoRendered);
      await syncTelemetry();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
      await syncTelemetry();
    } finally {
      setBusyAction(null);
    }
  }

  const currentNavLabel = t.nav[tab];

  if (loading || !settings) {
    return (
      <div className="min-h-screen bg-[#0B0D11] text-slate-300 flex items-center justify-center text-sm">
        {t.common.loadingWorkspace}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0D11] text-[#E6E9EF] flex">
      {/* Left Studio Sidebar */}
      <aside className="w-60 shrink-0 border-r border-slate-800/80 bg-[#0E1117] flex flex-col justify-between sticky top-0 h-screen">
        <div className="p-4 space-y-6">
          <div className="px-2 pt-1">
            <div className="text-base font-bold tracking-tight text-slate-100 whitespace-nowrap">
              {t.brand}
            </div>
          </div>

          <nav className="space-y-1">
            {NAV_DEF.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? "bg-amber-500/15 text-amber-300"
                      : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/50"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{t.nav[item.id]}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800/80 space-y-3 text-xs">
          <div>
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mb-1.5">
              <Globe className="w-3.5 h-3.5" />
              <span>{t.interfaceLanguage}</span>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0D11] border border-slate-800">
              <button
                type="button"
                onClick={() => changeLang("ru")}
                className={`py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  lang === "ru" ? "bg-amber-500 text-slate-950" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Русский
              </button>
              <button
                type="button"
                onClick={() => changeLang("en")}
                className={`py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  lang === "en" ? "bg-amber-500 text-slate-950" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800/70 text-slate-500 space-y-0.5">
            <div className="truncate font-medium text-slate-300">
              {activeProject ? activeProject.title : lang === "ru" ? "Нет проекта" : "No Project"}
            </div>
            <div className="tabular-nums">
              {activeProject
                ? `${activeProject.scenes.length} ${t.common.scenes} · ${activeProject.narrationLanguage.toUpperCase()}`
                : ""}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb Left — 1 Primary Action Right */}
        <header className="h-14 border-b border-slate-800/80 px-6 flex items-center justify-between gap-8 bg-[#0B0D11]/95 sticky top-0 z-20 backdrop-blur">
          <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
            <span className="text-slate-200 font-medium whitespace-nowrap">{t.topbar.projectsCrumb}</span>
            <span aria-hidden="true">/</span>
            <span className="truncate max-w-xs">{activeProject?.title ?? t.topbar.workspaceFallback}</span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-100 font-medium whitespace-nowrap">{currentNavLabel}</span>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              disabled={Boolean(busyAction) || !activeProject}
              onClick={handleRenderVideo}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              {busyAction === "render-video" ? t.topbar.renderingMp4 : t.topbar.exportVideo}
            </button>
          </div>
        </header>

        {/* Feedback Toast Banner */}
        {toast && (
          <div
            className={`mx-6 mt-4 px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-4 ${
              toast.kind === "error"
                ? "bg-rose-950/50 border-rose-800/80 text-rose-200"
                : "bg-emerald-950/40 border-emerald-800/70 text-emerald-200"
            }`}
          >
            <span>{toast.text}</span>
            <button type="button" onClick={() => setToast(null)} className="p-0.5 hover:opacity-75">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <main className="p-6 max-w-[1400px] w-full mx-auto flex-1">
          {tab === "dashboard" && (
            <DashboardView
              lang={lang}
              project={activeProject}
              health={health}
              jobs={jobs}
              logs={logs}
              busyAction={busyAction}
              onNavigate={setTab}
              onRefreshHealth={async () => {
                setHealth(await api.getHealth());
                notify("ok", t.toasts.healthRefreshed);
              }}
              onSynthesizeAllAudio={() => handleGenerateAllAudio(true)}
              onRenderVideo={handleRenderVideo}
              onRetryJob={async (jobId) => {
                try {
                  await api.retryJob(jobId);
                  await refreshAll(activeProject?.id);
                  notify("ok", t.toasts.jobRetried);
                } catch (err) {
                  notify("error", err instanceof Error ? err.message : String(err));
                }
              }}
            />
          )}

          {tab === "projects" && (
            <ProjectsView
              lang={lang}
              projects={projects}
              activeProjectId={activeProject?.id ?? ""}
              busyAction={busyAction}
              onSelectProject={(id) => {
                setActiveProjectId(id);
                const p = projects.find((x) => x.id === id);
                setSelectedSceneId(p?.scenes[0]?.id ?? "");
                setTab("dashboard");
              }}
              onGenerateStory={handleGenerateStory}
              onCreateBlank={async (title, genre, narLang) => {
                const created = await api.createProject({ title, genre, narrationLanguage: narLang });
                replaceProjectInState(created);
                setActiveProjectId(created.id);
                setTab("story");
                notify(
                  "ok",
                  lang === "ru"
                    ? `Создан пустой проект «${created.title}».`
                    : `Created blank project "${created.title}".`,
                );
              }}
              onDuplicate={async (id) => {
                const copy = await api.duplicateProject(id);
                replaceProjectInState(copy);
                setActiveProjectId(copy.id);
                notify(
                  "ok",
                  lang === "ru"
                    ? `Проект дублирован как «${copy.title}».`
                    : `Duplicated project as "${copy.title}".`,
                );
              }}
              onDelete={async (id) => {
                await api.deleteProject(id);
                await refreshAll();
                notify("ok", t.toasts.deleted);
              }}
              onImportJson={async (proj) => {
                const created = await api.createProject(proj);
                replaceProjectInState(created);
                setActiveProjectId(created.id);
                notify(
                  "ok",
                  lang === "ru"
                    ? `Импортирован проект «${created.title}».`
                    : `Imported "${created.title}".`,
                );
              }}
            />
          )}

          {tab === "story" && activeProject && (
            <StoryEditorView
              key={activeProject.id}
              lang={lang}
              project={activeProject}
              busyAction={busyAction}
              onSaveProject={handleSaveProject}
              onRegenerateChapter={handleRegenerateChapter}
            />
          )}

          {tab === "characters" && activeProject && (
            <CharactersView
              key={activeProject.id}
              lang={lang}
              project={activeProject}
              busyAction={busyAction}
              onSaveProject={handleSaveProject}
              onUploadFile={api.uploadFile}
            />
          )}

          {tab === "storyboard" && activeProject && (
            <StoryboardView
              lang={lang}
              project={activeProject}
              busyAction={busyAction}
              onSaveProject={handleSaveProject}
              onPolishScene={handlePolishScene}
              onOpenSceneImages={(sceneId) => {
                setSelectedSceneId(sceneId);
                setTab("images");
              }}
              onOpenSceneAudio={(sceneId) => {
                setSelectedSceneId(sceneId);
                setTab("audio");
              }}
            />
          )}

          {tab === "images" && activeProject && (
            <ImageGenerationView
              lang={lang}
              project={activeProject}
              settings={settings}
              selectedSceneId={selectedSceneId || activeProject.scenes[0]?.id || ""}
              busyAction={busyAction}
              onSelectScene={setSelectedSceneId}
              onSaveProject={handleSaveProject}
              onGenerateImage={handleGenerateImage}
              onApproveVariation={handleApproveVariation}
              onUploadFile={api.uploadFile}
            />
          )}

          {tab === "audio" && activeProject && (
            <AudioStudioView
              lang={lang}
              project={activeProject}
              settings={settings}
              busyAction={busyAction}
              onSaveProject={handleSaveProject}
              onGenerateSceneAudio={handleGenerateSceneAudio}
              onGenerateAllAudio={handleGenerateAllAudio}
            />
          )}

          {tab === "video" && activeProject && (
            <VideoEditorView
              lang={lang}
              project={activeProject}
              busyAction={busyAction}
              onSaveProject={handleSaveProject}
              onUploadFile={api.uploadFile}
              onRenderVideo={handleRenderVideo}
            />
          )}

          {tab === "export" && activeProject && (
            <ExportSettingsView
              lang={lang}
              project={activeProject}
              settings={settings}
              busyAction={busyAction}
              onSaveProject={handleSaveProject}
              onSaveSettings={async (next) => {
                const saved = await api.saveSettings(next);
                setSettings(saved);
                setHealth(await api.getHealth());
                notify("ok", t.toasts.settingsSaved);
              }}
              onRenderVideo={handleRenderVideo}
            />
          )}
        </main>
      </div>
    </div>
  );
}
