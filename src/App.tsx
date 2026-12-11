import { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  BookOpen,
  Clapperboard,
  Coins,
  CreditCard,
  Download,
  Film,
  FolderKanban,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  Menu,
  Mic,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { AccountView } from "./components/AccountView.tsx";
import { AdminView } from "./components/AdminView.tsx";
import { AudioStudioView } from "./components/AudioStudioView.tsx";
import { AuthView } from "./components/AuthView.tsx";
import { BillingView } from "./components/BillingView.tsx";
import { CharactersView } from "./components/CharactersView.tsx";
import { DashboardView, type NavTab } from "./components/DashboardView.tsx";
import { ExportSettingsView } from "./components/ExportSettingsView.tsx";
import { ImageGenerationView } from "./components/ImageGenerationView.tsx";
import { OfflineIndicator, PWAInstallButton } from "./components/PWAControls.tsx";
import { ProjectsView } from "./components/ProjectsView.tsx";
import { StoryboardView } from "./components/StoryboardView.tsx";
import { StoryEditorView } from "./components/StoryEditorView.tsx";
import { VideoEditorView } from "./components/VideoEditorView.tsx";
import type { BillingCycle, PlanId } from "./config/billingConfig.ts";
import { api, setAuthTokenGetter, type ProviderHealthPayload } from "./lib/api.ts";
import {
  applyCreditTopup,
  applyPlanChange,
  createInitialBillingState,
  loadBillingState,
  recordProductionUsage,
  saveBillingState,
  type UserBillingState,
} from "./lib/billingStore.ts";
import {
  auth,
  isVerifiedAdminAccount,
  loadOrCreateUserProfile,
  logoutUser,
  resendVerification,
  sanitizeHttpUrl,
  saveUserProfile,
} from "./lib/firebase.ts";
import { TRANSLATIONS, type UiLang } from "./lib/i18n.ts";
import type {
  AccountProfile,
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
  { id: "billing", icon: CreditCard },
  { id: "account", icon: UserCircle2 },
];

export default function App() {
  const [lang, setLang] = useState<UiLang>(() => {
    try {
      return localStorage.getItem("openmanga_ui_lang") === "en" ? "en" : "ru";
    } catch {
      return "ru";
    }
  });
  const [authLoading, setAuthLoading] = useState(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [accountProfile, setAccountProfile] = useState<AccountProfile | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);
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
  const [billing, setBilling] = useState<UserBillingState>(() => createInitialBillingState());
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  if (fatalError) {
    throw fatalError;
  }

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
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setAuthTokenGetter(null);
        setAuthUser(null);
        setAccountProfile(null);
        setProjects([]);
        setSettings(null);
        setHealth(null);
        setJobs([]);
        setLogs([]);
        setActiveProjectId("");
        setSelectedSceneId("");
        setAuthLoading(false);
        setLoading(false);
        return;
      }

      setAuthLoading(false);
      setLoading(true);
      setAuthUser(fbUser);
      setBilling(loadBillingState(fbUser.uid));
      setAuthTokenGetter(() => fbUser.getIdToken());

      try {
        await refreshAll();
        const serverProfile = await api.getAccountProfile();
        const isAuthoritativeAdmin = serverProfile.role === "admin" || isVerifiedAdminAccount(fbUser);
        if (fbUser.emailVerified) {
          const fsProfile = await loadOrCreateUserProfile(fbUser, lang);
          setAccountProfile({
            ...serverProfile,
            ...fsProfile,
            role: isAuthoritativeAdmin ? "admin" : fsProfile.role,
          });
        } else {
          setAccountProfile(serverProfile);
        }
      } catch (err) {
        const errObj = err instanceof Error ? err : new Error(String(err));
        if (errObj.message.includes('"operationType"')) {
          setFatalError(errObj);
        } else {
          setToast({ kind: "error", text: errObj.message });
        }
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;

  function navigateTo(nextTab: NavTab) {
    setTab(nextTab);
    setMobileNavOpen(false);
  }

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

  function notify(kind: "ok" | "error", text: string) {
    setToast({ kind, text });
  }

  function replaceProjectInState(updated: ProjectData) {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === updated.id);
      return exists ? prev.map((p) => (p.id === updated.id ? updated : p)) : [updated, ...prev];
    });
  }

  const isAdmin = Boolean(
    authUser &&
      accountProfile?.role === "admin" &&
      isVerifiedAdminAccount(authUser),
  );

  async function syncTelemetry() {
    try {
      const jobsPromise = api.getJobs();
      const logsPromise = isAdmin ? api.getLogs() : Promise.resolve([]);
      const [jRes, lRes] = await Promise.allSettled([jobsPromise, logsPromise]);
      if (jRes.status === "fulfilled") setJobs(jRes.value);
      if (lRes.status === "fulfilled") setLogs(lRes.value);
    } catch {
      // Telemetry refresh is best-effort and must never surface an unhandled rejection
    }
  }

  async function safeRefreshAll(preferredProjectId?: string) {
    try {
      await refreshAll(preferredProjectId);
    } catch {
      // Ignore fallback refresh errors so the primary error toast remains intact
    }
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
      if (authUser) {
        setBilling((prev) =>
          recordProductionUsage(authUser.uid, prev, {
            creditAction: "story",
            creditLabel: `Story & Characters (${created.scenes.length} ${t.common.scenes})`,
            tokenOperation: "story",
            projectTitle: created.title,
          }),
        );
      }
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
      if (authUser) {
        setBilling((prev) =>
          recordProductionUsage(authUser.uid, prev, {
            creditAction: "chapter",
            creditLabel: "Chapter Rewrite",
            tokenOperation: "chapter",
            projectTitle: updated.title,
          }),
        );
      }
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
      if (authUser) {
        setBilling((prev) =>
          recordProductionUsage(authUser.uid, prev, {
            creditAction: null,
            creditLabel: "Scene Visual Polish",
            tokenOperation: "polish",
            projectTitle: updated.title,
          }),
        );
      }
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
      if (authUser) {
        setBilling((prev) =>
          recordProductionUsage(authUser.uid, prev, {
            creditAction: "image",
            creditCount: opts.count,
            creditLabel: `Scene Illustration (${opts.count}x)`,
            projectTitle: updated.title,
          }),
        );
      }
      await syncTelemetry();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
      await safeRefreshAll(activeProject.id);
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
      if (authUser) {
        setBilling((prev) =>
          recordProductionUsage(authUser.uid, prev, {
            creditAction: "audio",
            creditLabel: "Scene Narration TTS",
            projectTitle: updated.title,
          }),
        );
      }
      await syncTelemetry();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
      await safeRefreshAll(activeProject.id);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateAllAudio(onlyMissing = true) {
    if (!activeProject) return;
    setBusyAction("audio-all");
    try {
      const missingCount = Math.max(
        1,
        activeProject.scenes.filter((s) => (onlyMissing ? !s.audioUrl && s.audioStatus !== "approved" : s.audioStatus !== "approved")).length,
      );
      const updated = await api.generateAllAudio(activeProject.id, onlyMissing);
      replaceProjectInState(updated);
      notify("ok", t.toasts.audioAllGenerated);
      if (authUser) {
        setBilling((prev) =>
          recordProductionUsage(authUser.uid, prev, {
            creditAction: "audio",
            creditCount: missingCount,
            creditLabel: `Batch Narration (${missingCount})`,
            projectTitle: updated.title,
          }),
        );
      }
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
      if (authUser) {
        setBilling((prev) =>
          recordProductionUsage(authUser.uid, prev, {
            creditAction: "video",
            creditLabel: `FFmpeg Render (${updated.videoSettings.resolution}p)`,
            projectTitle: updated.title,
          }),
        );
      }
      await syncTelemetry();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
      await syncTelemetry();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveAccountProfile(
    updates: Pick<
      AccountProfile,
      "displayName" | "photoURL" | "bio" | "studioName" | "preferredLanguage" | "defaultNarrationLanguage" | "defaultVoiceId"
    >,
  ) {
    if (!authUser) return;
    setBusyAction("save-profile");
    try {
      const serverSaved = await api.saveAccountProfile(updates);
      const isAuthoritativeAdmin = serverSaved.role === "admin" || isVerifiedAdminAccount(authUser);
      if (authUser.emailVerified) {
        const fsSaved = await saveUserProfile(authUser, updates);
        setAccountProfile({
          ...serverSaved,
          ...fsSaved,
          role: isAuthoritativeAdmin ? "admin" : fsSaved.role,
        });
      } else {
        setAccountProfile(serverSaved);
      }
      notify("ok", t.toasts.profileSaved);
    } catch (err) {
      const errObj = err instanceof Error ? err : new Error(String(err));
      if (errObj.message.includes('"operationType"')) {
        setFatalError(errObj);
      } else {
        notify("error", errObj.message);
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleResendVerification() {
    if (!authUser) return;
    setBusyAction("verify-resend");
    try {
      await resendVerification(authUser);
      notify("ok", t.toasts.verificationSent);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCheckVerification() {
    if (!authUser) return;
    setBusyAction("verify-check");
    try {
      await authUser.reload();
        const refreshed = auth.currentUser;
        if (refreshed?.emailVerified) {
          setAuthTokenGetter(() => refreshed.getIdToken(true));
          const serverProfile = await api.getAccountProfile();
          const fsProfile = await saveUserProfile(refreshed, {
            displayName: accountProfile?.displayName || refreshed.displayName || "Author",
            photoURL: accountProfile?.photoURL || refreshed.photoURL || "",
            bio: accountProfile?.bio || "",
            studioName: accountProfile?.studioName || "",
            preferredLanguage: accountProfile?.preferredLanguage || lang,
            defaultNarrationLanguage: accountProfile?.defaultNarrationLanguage || lang,
            defaultVoiceId: accountProfile?.defaultVoiceId || "Charon",
          });
          const isAuthoritativeAdmin = serverProfile.role === "admin" || isVerifiedAdminAccount(refreshed);
          setAccountProfile({
            ...serverProfile,
            ...fsProfile,
            role: isAuthoritativeAdmin ? "admin" : fsProfile.role,
          });
          setAuthUser(refreshed);
          notify("ok", t.account.verifiedLabel);
        } else {
        notify("error", t.account.unverifiedLabel);
      }
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSignOut() {
    setBusyAction("signout");
    try {
      await logoutUser();
      setTab("dashboard");
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }

  const currentNavLabel = t.nav[tab];

  if (authLoading) {
    return (
      <div className="min-h-[100dvh] bg-[#04070A] text-[#A9E4F7] flex items-center justify-center text-sm px-4">
        {t.common.loadingWorkspace}
      </div>
    );
  }

  if (!authUser) {
    return (
      <>
        <AuthView lang={lang} onChangeLang={changeLang} />
        <OfflineIndicator lang={lang} />
      </>
    );
  }

  if (loading || !settings) {
    return (
      <div className="min-h-[100dvh] bg-[#04070A] text-[#A9E4F7] flex items-center justify-center text-sm px-4">
        {t.common.loadingWorkspace}
      </div>
    );
  }

  const MOBILE_BOTTOM_TABS: { id: NavTab; icon: React.ComponentType<{ className?: string }>; shortLabel: string }[] = [
    { id: "dashboard", icon: LayoutDashboard, shortLabel: lang === "ru" ? "Дашборд" : "Home" },
    { id: "projects", icon: FolderKanban, shortLabel: lang === "ru" ? "Проекты" : "Projects" },
    { id: "storyboard", icon: Clapperboard, shortLabel: lang === "ru" ? "Сцены" : "Scenes" },
    { id: "account", icon: UserCircle2, shortLabel: lang === "ru" ? "Кабинет" : "Account" },
  ];

  const isDrawerOnlyTab = !MOBILE_BOTTOM_TABS.some((b) => b.id === tab) && tab !== "admin";

  return (
    <div className="min-h-[100dvh] bg-[#04070A] text-[#E6F8FF] flex">
      {/* Desktop Left Studio Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 border-r border-[#0B2A3D] bg-[#060A0F] flex-col justify-between sticky top-0 h-screen overflow-y-auto">
        <div className="p-4 space-y-6">
          <div className="px-2 pt-1">
            <div className="text-base font-bold tracking-tight text-[#E6F8FF] whitespace-nowrap">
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
                  onClick={() => navigateTo(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? "bg-[#0B2A3D] text-[#E6F8FF] border border-[#1E7EA0]/60"
                      : "text-slate-400 hover:text-[#A9E4F7] hover:bg-[#0B2A3D]/40 border border-transparent"
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? "text-[#4DB6D6]" : ""}`} />
                  <span>{t.nav[item.id]}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#0B2A3D] space-y-3 text-xs">
          {/* Quick Credits Pill-Free Readout */}
          <button
            type="button"
            onClick={() => navigateTo("billing")}
            className="w-full px-2.5 py-2 rounded-lg bg-[#080F16] border border-[#0B2A3D] hover:border-[#1E7EA0]/70 flex items-center justify-between gap-2 transition-colors"
          >
            <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-[#4DB6D6]" />
              <span>{t.billing.creditsWidgetTitle}</span>
            </span>
            <span className="font-mono font-semibold text-[#A9E4F7] tabular-nums">
              {billing.creditsBalance.toLocaleString()}
            </span>
          </button>

          <PWAInstallButton lang={lang} variant="sidebar" />

          <div>
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mb-1.5">
              <Globe className="w-3.5 h-3.5" />
              <span>{t.interfaceLanguage}</span>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#05090E] border border-[#0B2A3D]">
              <button
                type="button"
                onClick={() => changeLang("ru")}
                className={`py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  lang === "ru" ? "bg-[#4DB6D6] text-[#04070A]" : "text-slate-400 hover:text-[#A9E4F7]"
                }`}
              >
                Русский
              </button>
              <button
                type="button"
                onClick={() => changeLang("en")}
                className={`py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  lang === "en" ? "bg-[#4DB6D6] text-[#04070A]" : "text-slate-400 hover:text-[#A9E4F7]"
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-[#0B2A3D] space-y-2.5">
            <button
              type="button"
              onClick={() => navigateTo("account")}
              className="w-full flex items-center gap-2.5 text-left rounded-lg p-1.5 -mx-1.5 hover:bg-[#0B2A3D]/50 transition-colors"
            >
              {sanitizeHttpUrl(accountProfile?.photoURL || authUser.photoURL || "") ? (
                <img
                  src={sanitizeHttpUrl(accountProfile?.photoURL || authUser.photoURL || "")}
                  alt={accountProfile?.displayName || "Avatar"}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-md object-cover border border-[#104E6F] shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-md bg-[#0B2A3D] border border-[#1E7EA0]/60 flex items-center justify-center text-[11px] font-bold text-[#A9E4F7] shrink-0">
                  {(accountProfile?.displayName || authUser.email || "U").slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-[#E6F8FF]">
                  {accountProfile?.displayName || authUser.displayName || authUser.email}
                </div>
                <div className="truncate text-[11px] text-slate-500">
                  {t.nav.account}
                </div>
              </div>
            </button>

            <div className="pt-2 border-t border-[#0B2A3D]/80 text-slate-500 space-y-0.5">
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
        </div>
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={t.pwa.allSections}
            className="relative z-10 w-72 max-w-[85vw] h-full bg-[#060A0F] border-r border-[#0B2A3D] flex flex-col justify-between overflow-y-auto pt-safe pb-safe shadow-[16px_0_48px_rgba(4,7,10,0.92)]"
          >
            <div className="p-4 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#0B2A3D]">
                <div className="text-base font-bold tracking-tight text-[#E6F8FF]">{t.brand}</div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label={t.pwa.closeMenu}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-[#E6F8FF] hover:bg-[#0B2A3D]/60 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="space-y-1">
                {NAV_DEF.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        active
                          ? "bg-[#0B2A3D] text-[#E6F8FF] border border-[#1E7EA0]/60"
                          : "text-slate-300 hover:text-[#A9E4F7] hover:bg-[#0B2A3D]/40 border border-transparent"
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? "text-[#4DB6D6]" : ""}`} />
                      <span>{t.nav[item.id]}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="p-4 border-t border-[#0B2A3D] space-y-3 text-xs">
              <button
                type="button"
                onClick={() => navigateTo("billing")}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#080F16] border border-[#0B2A3D] flex items-center justify-between gap-2"
              >
                <span className="text-xs text-slate-300 flex items-center gap-2">
                  <Coins className="w-4 h-4 text-[#4DB6D6]" />
                  <span>{t.billing.creditsWidgetTitle}</span>
                </span>
                <span className="font-mono font-semibold text-[#A9E4F7] tabular-nums">
                  {billing.creditsBalance.toLocaleString()}
                </span>
              </button>

              <PWAInstallButton lang={lang} variant="sidebar" />

              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#05090E] border border-[#0B2A3D]">
                <button
                  type="button"
                  onClick={() => changeLang("ru")}
                  className={`min-h-[38px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    lang === "ru" ? "bg-[#4DB6D6] text-[#04070A]" : "text-slate-400 hover:text-[#A9E4F7]"
                  }`}
                >
                  Русский
                </button>
                <button
                  type="button"
                  onClick={() => changeLang("en")}
                  className={`min-h-[38px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    lang === "en" ? "bg-[#4DB6D6] text-[#04070A]" : "text-slate-400 hover:text-[#A9E4F7]"
                  }`}
                >
                  English
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Sticky Top Bar */}
        <header className="min-h-14 pt-safe border-b border-[#0B2A3D] px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-8 bg-[#04070A]/95 sticky top-0 z-20 backdrop-blur">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label={t.pwa.menuBtn}
              className="lg:hidden min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center rounded-lg text-slate-300 hover:text-[#E6F8FF] hover:bg-[#0B2A3D]/60 transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Compact Mobile Title */}
            <div className="md:hidden min-w-0">
              <div className="text-sm font-semibold text-[#E6F8FF] truncate">{currentNavLabel}</div>
              {activeProject && (
                <div className="text-[11px] text-slate-400 truncate max-w-[165px]">
                  {activeProject.title}
                </div>
              )}
            </div>

            {/* Desktop Breadcrumb */}
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 min-w-0">
              <span className="text-[#A9E4F7] font-medium whitespace-nowrap">{t.topbar.projectsCrumb}</span>
              <span aria-hidden="true">/</span>
              <span className="truncate max-w-xs">{activeProject?.title ?? t.topbar.workspaceFallback}</span>
              <span aria-hidden="true">/</span>
              <span className="text-[#E6F8FF] font-medium whitespace-nowrap">{currentNavLabel}</span>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-2">
            <button
              type="button"
              disabled={Boolean(busyAction) || !activeProject}
              onClick={handleRenderVideo}
              className="min-h-[38px] px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] disabled:opacity-50 whitespace-nowrap transition-colors shadow-[0_0_16px_rgba(77,182,214,0.16)]"
            >
              {busyAction === "render-video" ? t.topbar.renderingMp4 : t.topbar.exportVideo}
            </button>
          </div>
        </header>

        {/* Feedback Toast Banner */}
        {toast && (
          <div
            className={`mx-4 sm:mx-6 mt-3 sm:mt-4 px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-4 ${
              toast.kind === "error"
                ? "bg-rose-950/50 border-rose-800/80 text-rose-200"
                : "bg-[#0B2A3D]/60 border-[#1E7EA0]/80 text-[#E6F8FF]"
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded hover:opacity-75 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <main className="p-4 sm:p-6 pb-24 lg:pb-8 max-w-[1400px] w-full mx-auto flex-1">
          {tab === "dashboard" && (
            <DashboardView
              lang={lang}
              project={activeProject}
              health={health}
              jobs={jobs}
              logs={logs}
              billing={billing}
              busyAction={busyAction}
              onNavigate={setTab}
              onRefreshHealth={async () => {
                try {
                  setHealth(await api.getHealth());
                  notify("ok", t.toasts.healthRefreshed);
                } catch (err) {
                  notify("error", err instanceof Error ? err.message : String(err));
                }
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
                try {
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
                } catch (err) {
                  notify("error", err instanceof Error ? err.message : String(err));
                }
              }}
              onDuplicate={async (id) => {
                try {
                  const copy = await api.duplicateProject(id);
                  replaceProjectInState(copy);
                  setActiveProjectId(copy.id);
                  notify(
                    "ok",
                    lang === "ru"
                      ? `Проект дублирован как «${copy.title}».`
                      : `Duplicated project as "${copy.title}".`,
                  );
                } catch (err) {
                  notify("error", err instanceof Error ? err.message : String(err));
                }
              }}
              onDelete={async (id) => {
                try {
                  await api.deleteProject(id);
                  await refreshAll();
                  notify("ok", t.toasts.deleted);
                } catch (err) {
                  notify("error", err instanceof Error ? err.message : String(err));
                }
              }}
              onImportJson={async (proj) => {
                try {
                  const created = await api.createProject(proj);
                  replaceProjectInState(created);
                  setActiveProjectId(created.id);
                  notify(
                    "ok",
                    lang === "ru"
                      ? `Импортирован проект «${created.title}».`
                      : `Imported "${created.title}".`,
                  );
                } catch (err) {
                  notify("error", err instanceof Error ? err.message : String(err));
                }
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
                try {
                  const saved = await api.saveSettings(next);
                  setSettings(saved);
                  setHealth(await api.getHealth());
                  notify("ok", t.toasts.settingsSaved);
                } catch (err) {
                  notify("error", err instanceof Error ? err.message : String(err));
                }
              }}
              onRenderVideo={handleRenderVideo}
            />
          )}

          {tab === "billing" && (
            <BillingView
              lang={lang}
              billing={billing}
              onSelectPlan={(planId: PlanId, cycle: BillingCycle) => {
                setBilling((prev) => applyPlanChange(authUser.uid, prev, planId, cycle));
                notify("ok", t.billing.planChangedSuccess);
              }}
              onBuyCredits={(credits: number, label: string) => {
                setBilling((prev) => applyCreditTopup(authUser.uid, prev, credits, label));
                notify("ok", t.billing.topupSuccess);
              }}
              onToggleAutoRenew={() => {
                setBilling((prev) =>
                  saveBillingState(authUser.uid, { ...prev, autoRenew: !prev.autoRenew }),
                );
              }}
            />
          )}

          {tab === "account" && accountProfile && (
            <AccountView
              lang={lang}
              user={authUser}
              profile={accountProfile}
              projects={projects}
              billing={billing}
              busyAction={busyAction}
              onChangeLang={changeLang}
              onSaveProfile={handleSaveAccountProfile}
              onResendVerification={handleResendVerification}
              onCheckVerification={handleCheckVerification}
              onSignOut={handleSignOut}
              onNavigate={(nextTab) => {
                if (nextTab === "admin" && !isAdmin) return;
                setTab(nextTab);
              }}
            />
          )}

          {tab === "admin" && accountProfile && (
            <AdminView
              lang={lang}
              user={authUser}
              profile={accountProfile}
              onBackToAccount={() => setTab("account")}
              onOpenProject={async (projectId) => {
                setActiveProjectId(projectId);
                const found = projects.find((p) => p.id === projectId);
                if (found) {
                  setSelectedSceneId(found.scenes[0]?.id ?? "");
                } else {
                  await refreshAll(projectId);
                }
                setTab("dashboard");
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Thumb-Zone Bottom Navigation Bar */}
      <nav
        aria-label={t.pwa.allSections}
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#0B2A3D] bg-[#060A0F]/95 backdrop-blur-md pb-safe px-safe"
      >
        <div className="grid grid-cols-5 h-14">
          {MOBILE_BOTTOM_TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active ? "text-[#4DB6D6]" : "text-slate-400 hover:text-[#A9E4F7]"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full px-1">{item.shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
              isDrawerOnlyTab || mobileNavOpen ? "text-[#4DB6D6]" : "text-slate-400 hover:text-[#A9E4F7]"
            }`}
          >
            <Menu className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full px-1">{t.pwa.moreTab}</span>
          </button>
        </div>
      </nav>

      <OfflineIndicator lang={lang} />
    </div>
  );
}
