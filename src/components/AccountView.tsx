import { useEffect, useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import {
  CheckCircle2,
  Coins,
  Cpu,
  CreditCard,
  Download,
  Film,
  LogOut,
  MailWarning,
  RefreshCw,
  Save,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";
import { getPlanConfig } from "../config/billingConfig.ts";
import type { UserBillingState } from "../lib/billingStore.ts";
import { isVerifiedAdminAccount, sanitizeHttpUrl } from "../lib/firebase.ts";
import { TRANSLATIONS, type UiLang } from "../lib/i18n.ts";
import { GEMINI_TTS_VOICES } from "../shared/promptCompiler.ts";
import type { AccountProfile, NarrationLanguage, ProjectData } from "../shared/types.ts";
import { formatCompactNumber } from "./BillingView.tsx";
import type { NavTab } from "./DashboardView.tsx";
import { PWAInstallButton } from "./PWAControls.tsx";

interface AccountViewProps {
  lang: UiLang;
  user: User;
  profile: AccountProfile;
  projects: ProjectData[];
  billing: UserBillingState;
  busyAction: string | null;
  onChangeLang: (next: UiLang) => void;
  onSaveProfile: (
    updates: Pick<
      AccountProfile,
      "displayName" | "photoURL" | "bio" | "studioName" | "preferredLanguage" | "defaultNarrationLanguage" | "defaultVoiceId"
    >,
  ) => Promise<void>;
  onResendVerification: () => Promise<void>;
  onCheckVerification: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNavigate: (tab: NavTab) => void;
}

export function AccountView({
  lang,
  user,
  profile,
  projects,
  billing,
  busyAction,
  onChangeLang,
  onSaveProfile,
  onResendVerification,
  onCheckVerification,
  onSignOut,
  onNavigate,
}: AccountViewProps) {
  const t = TRANSLATIONS[lang];
  const ac = t.account;
  const b = t.billing;

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [studioName, setStudioName] = useState(profile.studioName);
  const [photoURL, setPhotoURL] = useState(profile.photoURL);
  const [bio, setBio] = useState(profile.bio);
  const [preferredLanguage, setPreferredLanguage] = useState<UiLang>(profile.preferredLanguage);
  const [defaultNarrationLanguage, setDefaultNarrationLanguage] = useState<NarrationLanguage>(
    profile.defaultNarrationLanguage,
  );
  const [defaultVoiceId, setDefaultVoiceId] = useState(profile.defaultVoiceId);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setStudioName(profile.studioName);
    setPhotoURL(profile.photoURL);
    setBio(profile.bio);
    setPreferredLanguage(profile.preferredLanguage);
    setDefaultNarrationLanguage(profile.defaultNarrationLanguage);
    setDefaultVoiceId(profile.defaultVoiceId);
  }, [profile]);

  const totalScenes = projects.reduce((sum, p) => sum + p.scenes.length, 0);
  const voicedScenes = projects.reduce((sum, p) => sum + p.scenes.filter((s) => Boolean(s.audioUrl)).length, 0);
  const allExports = projects
    .flatMap((p) => p.exports.map((exp) => ({ projectTitle: p.title, projectId: p.id, ...exp })))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8);
  const totalExports = projects.reduce((sum, p) => sum + p.exports.length, 0);

  const activePlan = getPlanConfig(billing.planId);
  const safeAvatar = sanitizeHttpUrl(photoURL || profile.photoURL);
  const initials = (displayName || profile.email || "U").trim().slice(0, 2).toUpperCase();
  const isVerifiedAdmin = profile.role === "admin" && isVerifiedAdminAccount(user);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (photoURL.trim() && !sanitizeHttpUrl(photoURL)) {
      setFormError(ac.invalidPhotoUrl);
      return;
    }
    await onSaveProfile({
      displayName,
      studioName,
      photoURL,
      bio,
      preferredLanguage,
      defaultNarrationLanguage,
      defaultVoiceId,
    });
    if (preferredLanguage !== lang) {
      onChangeLang(preferredLanguage);
    }
  }

  return (
    <div className="space-y-6">
      {/* Author Header Card */}
      <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4 sm:gap-6">
        <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
          {safeAvatar ? (
            <img
              src={safeAvatar}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-[#104E6F] shrink-0"
            />
          ) : (
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-[#0B2A3D] border border-[#1E7EA0]/60 flex items-center justify-center text-[#A9E4F7] font-bold text-lg shrink-0">
              {initials || <UserIcon className="w-6 h-6" />}
            </div>
          )}

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h1 className="text-base sm:text-lg font-bold text-[#E6F8FF] truncate">{profile.displayName}</h1>
              {profile.studioName && (
                <span className="text-xs text-[#4DB6D6] font-medium truncate">· {profile.studioName}</span>
              )}
            </div>
            <div className="text-xs text-slate-400 truncate">{profile.email || user.email}</div>
            <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-[11px] pt-0.5">
              <span className={`inline-flex items-center gap-1.5 ${user.emailVerified ? "text-[#A9E4F7]" : "text-[#4DB6D6]"}`}>
                {user.emailVerified ? <CheckCircle2 className="w-3.5 h-3.5 text-[#4DB6D6]" /> : <MailWarning className="w-3.5 h-3.5" />}
                {user.emailVerified ? ac.verifiedLabel : ac.unverifiedLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-[#4DB6D6]" />
                {profile.role === "admin" ? ac.roleAdmin : ac.roleUser}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={onSignOut}
          className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg border border-[#104E6F]/70 bg-[#05090E] hover:bg-[#0B2A3D] text-[#E6F8FF] text-xs font-medium flex items-center justify-center gap-2 whitespace-nowrap transition-colors disabled:opacity-50"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{ac.signOut}</span>
        </button>
      </section>

      {/* Exclusive Admin Panel Entry — visible ONLY in verified admin Personal Cabinet */}
      {isVerifiedAdmin && (
        <section className="rounded-xl border border-[#1E7EA0]/80 bg-gradient-to-r from-[#080F16] via-[#0B2A3D]/60 to-[#080F16] p-5 flex flex-wrap items-center justify-between gap-4 shadow-[0_0_24px_rgba(30,126,160,0.12)]">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-bold text-[#A9E4F7]">
              <ShieldCheck className="w-4 h-4 text-[#4DB6D6]" />
              <span>{ac.adminCardTitle}</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{ac.adminCardDesc}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("admin")}
            className="px-4 py-2 rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition-colors shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{ac.openAdminPanel}</span>
          </button>
        </section>
      )}

      {/* Email Verification Prompt for Email/Password unverified accounts */}
      {!user.emailVerified && (
        <section className="rounded-xl border border-[#1E7EA0] bg-[#0B2A3D]/40 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-xs font-bold text-[#A9E4F7]">{ac.verifyTitle}</h2>
            <p className="text-xs text-slate-300 leading-relaxed">{ac.verifyDesc}</p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={onResendVerification}
              className="px-3.5 py-2 rounded-lg border border-[#104E6F] bg-[#080F16] hover:bg-[#0B2A3D] text-xs font-medium text-[#E6F8FF] whitespace-nowrap disabled:opacity-50"
            >
              {ac.resendEmail}
            </button>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={onCheckVerification}
              className="px-3.5 py-2 rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{ac.checkVerified}</span>
            </button>
          </div>
        </section>
      )}

      {/* Personal KPI Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: ac.statsProjects, value: projects.length },
          { label: ac.statsScenes, value: totalScenes },
          { label: ac.statsVoiced, value: voicedScenes },
          { label: ac.statsExports, value: totalExports },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-4 space-y-1">
            <div className="text-[11px] text-slate-400">{stat.label}</div>
            <div className="text-2xl font-bold text-[#E6F8FF] font-mono tabular-nums">{stat.value}</div>
          </div>
        ))}
      </section>

      {/* Subscription, Credits & Separate AI Tokens Strip */}
      <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 sm:gap-5">
        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-4 sm:gap-8 w-full sm:w-auto">
          <div className="space-y-1">
            <div className="text-[11px] text-[#4DB6D6] flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" />
              <span>{b.planWidgetTitle}</span>
            </div>
            <div className="text-sm font-bold text-[#E6F8FF]">{activePlan.name[lang]}</div>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] text-[#4DB6D6] flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5" />
              <span>{b.creditsWidgetTitle}</span>
            </div>
            <div className="text-sm font-bold text-[#A9E4F7] font-mono tabular-nums">
              {billing.creditsBalance.toLocaleString()}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] text-[#4DB6D6] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5" />
              <span>{b.tokensWidgetTitle}</span>
            </div>
            <div className="text-sm font-bold text-[#E6F8FF] font-mono tabular-nums">
              {formatCompactNumber(billing.tokensUsed, lang)} / {formatCompactNumber(billing.tokensLimit, lang)}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("billing")}
          className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-lg bg-[#0B2A3D] hover:bg-[#104E6F] border border-[#1E7EA0]/60 text-[#E6F8FF] text-xs font-semibold whitespace-nowrap transition-colors"
        >
          {b.widgetManageLink}
        </button>
      </section>

      {/* Cross-Platform App Install Card */}
      <PWAInstallButton lang={lang} variant="card" />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Profile Settings Form */}
        <section className="xl:col-span-2 rounded-xl border border-[#0B2A3D] bg-[#080F16] p-4 sm:p-6 space-y-5">
          <div>
            <h2 className="text-sm font-bold text-[#E6F8FF]">{ac.profileSection}</h2>
            <p className="text-xs text-slate-400 mt-0.5">{ac.subtitle}</p>
          </div>

          {formError && (
            <div className="px-3.5 py-2 rounded-lg border border-rose-800/80 bg-rose-950/50 text-rose-200 text-xs">
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-300">{ac.displayName}</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-300">{ac.studioName}</label>
                <input
                  type="text"
                  maxLength={100}
                  value={studioName}
                  onChange={(e) => setStudioName(e.target.value)}
                  placeholder={ac.studioPlaceholder}
                  className="w-full px-3 py-2 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-slate-300">{ac.photoUrl}</label>
              <input
                type="url"
                maxLength={500}
                value={photoURL}
                onChange={(e) => setPhotoURL(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-slate-300">{ac.bio}</label>
              <textarea
                rows={3}
                maxLength={500}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder={ac.bioPlaceholder}
                className="w-full px-3 py-2 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6] resize-y"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-300">{ac.preferredLang}</label>
                <select
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value === "en" ? "en" : "ru")}
                  className="w-full px-3 py-2 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF]"
                >
                  <option value="ru">Русский</option>
                  <option value="en">English</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-300">{ac.defaultNarrationLang}</label>
                <select
                  value={defaultNarrationLanguage}
                  onChange={(e) => setDefaultNarrationLanguage(e.target.value === "en" ? "en" : "ru")}
                  className="w-full px-3 py-2 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF]"
                >
                  <option value="ru">Русский (RU)</option>
                  <option value="en">English (EN)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-300">{ac.defaultVoice}</label>
                <select
                  value={defaultVoiceId}
                  onChange={(e) => setDefaultVoiceId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF]"
                >
                  {GEMINI_TTS_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={Boolean(busyAction)}
                className="px-4 py-2 rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] text-xs font-semibold flex items-center gap-2 whitespace-nowrap disabled:opacity-50 transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{ac.saveProfile}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Recent MP4 Exports Card */}
        <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#E6F8FF] flex items-center gap-2">
                <Film className="w-4 h-4 text-[#4DB6D6]" />
                <span>{ac.recentExports}</span>
              </h2>
            </div>

            {allExports.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">{ac.noExports}</p>
            ) : (
              <div className="space-y-2.5">
                {allExports.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-lg bg-[#05090E] border border-[#0B2A3D] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#E6F8FF] truncate">{item.projectTitle}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {item.resolution}p · {item.aspect} · {(item.durationMs / 1000).toFixed(1)}s
                      </div>
                    </div>
                    <a
                      href={item.mp4Url}
                      download
                      className="px-2.5 py-1.5 rounded-md bg-[#0B2A3D] hover:bg-[#104E6F] text-[#E6F8FF] text-[11px] font-medium flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                    >
                      <Download className="w-3 h-3" />
                      <span>MP4</span>
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate("projects")}
            className="w-full py-2 rounded-lg border border-[#0B2A3D] hover:border-[#1E7EA0] text-xs font-medium text-slate-300 hover:text-[#E6F8FF] transition-colors"
          >
            {ac.openInProjects}
          </button>
        </section>
      </div>
    </div>
  );
}
