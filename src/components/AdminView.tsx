import { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Database,
  ExternalLink,
  FolderKanban,
  HardDrive,
  KeyRound,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Users,
  XCircle,
} from "lucide-react";
import { BILLING_CONFIG } from "../config/billingConfig.ts";
import { api } from "../lib/api.ts";
import { isVerifiedAdminAccount } from "../lib/firebase.ts";
import { translateGenre, TRANSLATIONS, type UiLang } from "../lib/i18n.ts";
import type { AccountProfile, AdminEndpointSpec, AdminOverviewPayload } from "../shared/types.ts";

interface AdminViewProps {
  lang: UiLang;
  user: User;
  profile: AccountProfile;
  onBackToAccount: () => void;
  onOpenProject: (projectId: string) => void;
}

type AdminSectionTab = "apis" | "project" | "users";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function AdminView({ lang, user, profile, onBackToAccount, onOpenProject }: AdminViewProps) {
  const t = TRANSLATIONS[lang];
  const ad = t.admin;

  const isAuthorizedAdmin = profile.role === "admin" && isVerifiedAdminAccount(user);

  const [section, setSection] = useState<AdminSectionTab>("apis");
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [apiSearch, setApiSearch] = useState("");
  const [accessFilter, setAccessFilter] = useState<"all" | AdminEndpointSpec["access"]>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | AdminEndpointSpec["category"]>("all");
  const [projectSearch, setProjectSearch] = useState("");

  const [probingPath, setProbingPath] = useState<string | null>(null);
  const [probeResult, setProbeResult] = useState<{
    path: string;
    ok: boolean;
    latencyMs: number;
    payload: string;
  } | null>(null);

  async function loadOverview() {
    if (!isAuthorizedAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAdminOverview();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOverview();
  }, [isAuthorizedAdmin, user.uid]);

  async function handleProbeEndpoint(path: string) {
    setProbingPath(path);
    const t0 = performance.now();
    try {
      const res = await api.probeEndpoint(path);
      setProbeResult({
        path,
        ok: true,
        latencyMs: res.latencyMs,
        payload: JSON.stringify(res.data, null, 2).slice(0, 8000),
      });
    } catch (err) {
      setProbeResult({
        path,
        ok: false,
        latencyMs: Math.round(performance.now() - t0),
        payload: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setProbingPath(null);
    }
  }

  const filteredEndpoints = useMemo(() => {
    if (!overview) return [];
    const q = apiSearch.trim().toLowerCase();
    return overview.apiCatalog.filter((ep) => {
      if (accessFilter !== "all" && ep.access !== accessFilter) return false;
      if (categoryFilter !== "all" && ep.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        ep.path.toLowerCase().includes(q) ||
        ep.method.toLowerCase().includes(q) ||
        ep.description[lang].toLowerCase().includes(q)
      );
    });
  }, [overview, apiSearch, accessFilter, categoryFilter, lang]);

  const filteredProjects = useMemo(() => {
    if (!overview) return [];
    const q = projectSearch.trim().toLowerCase();
    if (!q) return overview.projects;
    return overview.projects.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.genre.toLowerCase().includes(q) ||
        p.ownerEmail.toLowerCase().includes(q),
    );
  }, [overview, projectSearch]);

  if (!isAuthorizedAdmin) {
    return (
      <div className="rounded-xl border border-rose-800/70 bg-[#080F16] p-8 max-w-xl mx-auto my-8 space-y-4 text-center">
        <div className="w-12 h-12 rounded-xl bg-rose-950/60 border border-rose-800/80 flex items-center justify-center mx-auto text-rose-300">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-[#E6F8FF]">{ad.accessDeniedTitle}</h1>
        <p className="text-xs text-slate-400 leading-relaxed">{ad.accessDeniedDesc}</p>
        <button
          type="button"
          onClick={onBackToAccount}
          className="px-4 py-2 rounded-lg bg-[#0B2A3D] hover:bg-[#104E6F] border border-[#1E7EA0]/70 text-xs font-semibold text-[#E6F8FF] inline-flex items-center gap-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{ad.backToCabinet}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Admin Top Header */}
      <section className="rounded-xl border border-[#1E7EA0]/70 bg-[#080F16] p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#4DB6D6]" />
            <h1 className="text-lg font-bold text-[#E6F8FF]">{ad.title}</h1>
            <span className="px-2 py-0.5 rounded bg-[#0B2A3D] border border-[#1E7EA0]/70 text-[11px] font-mono text-[#A9E4F7]">
              {user.email}
            </span>
          </div>
          <p className="text-xs text-slate-400">{ad.subtitle}</p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToAccount}
            className="px-3.5 py-2 rounded-lg border border-[#104E6F]/70 bg-[#05090E] hover:bg-[#0B2A3D] text-xs font-medium text-[#E6F8FF] inline-flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#4DB6D6]" />
            <span>{ad.backToCabinet}</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadOverview()}
            className="px-3.5 py-2 rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{loading ? ad.refreshing : ad.refreshBtn}</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="px-4 py-3 rounded-xl border border-rose-800/80 bg-rose-950/50 text-rose-200 text-xs">
          {error}
        </div>
      )}

      {overview && (
        <>
          {/* KPI Summary Grid */}
          <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
            {[
              { label: ad.kpiEndpoints, value: overview.apiCatalog.length, icon: Terminal },
              { label: ad.kpiProjects, value: overview.totals.projects, icon: FolderKanban },
              {
                label: ad.kpiScenes,
                value: `${overview.totals.scenes} / ${overview.totals.approvedImages}`,
                icon: Activity,
              },
              { label: ad.kpiExports, value: overview.totals.exports, icon: Cpu },
              { label: ad.kpiStorage, value: formatBytes(overview.storage.totalBytes), icon: HardDrive },
              { label: ad.kpiUsers, value: overview.totals.users, icon: Users },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-4 space-y-1.5"
                >
                  <div className="text-[11px] text-[#4DB6D6] flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{card.label}</span>
                  </div>
                  <div className="text-xl font-bold text-[#E6F8FF] font-mono tabular-nums">{card.value}</div>
                </div>
              );
            })}
          </section>

          {/* Admin Sub-tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[#0B2A3D] pb-3">
            {(
              [
                { id: "apis", label: ad.tabApis },
                { id: "project", label: ad.tabProject },
                { id: "users", label: ad.tabUsersJobs },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border ${
                  section === item.id
                    ? "bg-[#0B2A3D] border-[#4DB6D6]/70 text-[#E6F8FF]"
                    : "bg-[#05090E] border-[#0B2A3D] text-slate-400 hover:text-[#A9E4F7]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* SECTION 1: ALL APIS & INTEGRATIONS */}
          {section === "apis" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* External AI & Local Providers */}
                <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-[#E6F8FF] flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-[#4DB6D6]" />
                      <span>{ad.providersSectionTitle}</span>
                    </h2>
                    <span className="text-[11px] font-mono text-[#A9E4F7]">
                      {overview.providersHealth.activeImageProvider} · {overview.providersHealth.activeTtsProvider}
                    </span>
                  </div>

                  <div className="divide-y divide-[#0B2A3D]/80 text-xs">
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="font-medium text-[#E6F8FF]">Google Gemini API (@google/genai)</div>
                        <div className="text-[11px] text-slate-500">Story, Chapters, Polish, Gemini TTS</div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          overview.providersHealth.geminiText ? "text-[#A9E4F7]" : "text-rose-400"
                        }`}
                      >
                        {overview.providersHealth.geminiText ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#4DB6D6]" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        {overview.providersHealth.geminiText ? ad.activeBadge : t.status.missingKey}
                      </span>
                    </div>

                    {[...overview.providersHealth.image, ...overview.providersHealth.tts].map((prov) => (
                      <div key={prov.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium text-[#E6F8FF] truncate">{prov.name}</div>
                          <div className="text-[11px] text-slate-500 truncate">{prov.detail}</div>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 font-medium shrink-0 ${
                            prov.ok ? "text-[#A9E4F7]" : "text-slate-500"
                          }`}
                        >
                          {prov.ok ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#4DB6D6]" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          {prov.ok ? ad.activeBadge : ad.offlineBadge}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Environment Flags & Secrets Safety */}
                <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-5 space-y-4">
                  <h2 className="text-sm font-bold text-[#E6F8FF] flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#4DB6D6]" />
                    <span>{ad.envSectionTitle}</span>
                  </h2>
                  <div className="divide-y divide-[#0B2A3D]/80 text-xs">
                    {overview.envFlags.map((flag) => (
                      <div key={flag.key} className="py-2 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-mono text-[#E6F8FF] text-[11px]">{flag.key}</div>
                          <div className="text-[11px] text-slate-500 truncate">{flag.displayValue}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-medium shrink-0 border ${
                            flag.configured
                              ? "bg-[#0B2A3D]/70 border-[#1E7EA0]/60 text-[#A9E4F7]"
                              : "bg-[#05090E] border-[#0B2A3D] text-slate-500"
                          }`}
                        >
                          {flag.configured ? ad.configuredBadge : ad.missingBadge}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              {/* Complete REST API Endpoints Catalog */}
              <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-bold text-[#E6F8FF] flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-[#4DB6D6]" />
                      <span>
                        {ad.endpointsSectionTitle} ({filteredEndpoints.length}/{overview.apiCatalog.length})
                      </span>
                    </h2>
                    <p className="text-[11px] text-slate-400 mt-0.5">{ad.endpointsHint}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <div className="relative w-full sm:w-60">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={apiSearch}
                        onChange={(e) => setApiSearch(e.target.value)}
                        placeholder={ad.searchPlaceholder}
                        className="pl-8 pr-3 py-1.5 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF] w-full focus:outline-none focus:border-[#4DB6D6]"
                      />
                    </div>
                    <select
                      value={accessFilter}
                      onChange={(e) => setAccessFilter(e.target.value as typeof accessFilter)}
                      className="flex-1 sm:flex-initial px-2.5 py-1.5 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF]"
                    >
                      <option value="all">{ad.colAccess}: {ad.filterAll}</option>
                      <option value="public">public</option>
                      <option value="auth">auth</option>
                      <option value="admin">admin</option>
                    </select>
                    <select
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value as typeof categoryFilter)}
                      className="flex-1 sm:flex-initial px-2.5 py-1.5 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF]"
                    >
                      <option value="all">{ad.colCategory}: {ad.filterAll}</option>
                      <option value="system">system</option>
                      <option value="account">account</option>
                      <option value="projects">projects</option>
                      <option value="ai">ai</option>
                      <option value="media">media</option>
                      <option value="jobs">jobs</option>
                      <option value="admin">admin</option>
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-500 border-b border-[#0B2A3D]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">{ad.colMethod}</th>
                        <th className="py-2 pr-4 font-medium">{ad.colPath}</th>
                        <th className="py-2 pr-3 font-medium">{ad.colAccess}</th>
                        <th className="py-2 pr-3 font-medium">{ad.colCategory}</th>
                        <th className="py-2 pr-4 font-medium">{ad.colDesc}</th>
                        <th className="py-2 text-right font-medium">{ad.colAction}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#0B2A3D]/60">
                      {filteredEndpoints.map((ep) => {
                        const canTestGet = ep.method === "GET" && !ep.path.includes(":");
                        return (
                          <tr key={`${ep.method}:${ep.path}`} className="hover:bg-[#0B2A3D]/25">
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold border ${
                                  ep.method === "GET"
                                    ? "bg-[#0B2A3D]/80 border-[#1E7EA0]/60 text-[#A9E4F7]"
                                    : ep.method === "DELETE"
                                      ? "bg-rose-950/50 border-rose-800/70 text-rose-300"
                                      : "bg-[#05090E] border-[#104E6F]/80 text-[#4DB6D6]"
                                }`}
                              >
                                {ep.method}
                              </span>
                            </td>
                            <td className="py-2.5 pr-4 font-mono text-[#E6F8FF] whitespace-nowrap">{ep.path}</td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                                  ep.access === "admin"
                                    ? "bg-[#104E6F]/40 border-[#4DB6D6]/70 text-[#E6F8FF]"
                                    : ep.access === "public"
                                      ? "bg-[#05090E] border-slate-700 text-slate-300"
                                      : "bg-[#05090E] border-[#0B2A3D] text-[#A9E4F7]"
                                }`}
                              >
                                {ep.access}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-slate-400 font-mono text-[11px] whitespace-nowrap">
                              {ep.category}
                            </td>
                            <td className="py-2.5 pr-4 text-slate-300">{ep.description[lang]}</td>
                            <td className="py-2.5 text-right whitespace-nowrap">
                              {canTestGet ? (
                                <button
                                  type="button"
                                  disabled={Boolean(probingPath)}
                                  onClick={() => void handleProbeEndpoint(ep.path)}
                                  className="px-2.5 py-1 rounded bg-[#0B2A3D] hover:bg-[#104E6F] border border-[#1E7EA0]/60 text-[11px] font-medium text-[#E6F8FF] inline-flex items-center gap-1 disabled:opacity-50"
                                >
                                  <Play className="w-3 h-3 text-[#4DB6D6]" />
                                  <span>{probingPath === ep.path ? "..." : ad.testEndpointBtn}</span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-600 font-mono">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {probeResult && (
                  <div className="rounded-lg border border-[#1E7EA0]/70 bg-[#05090E] p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 font-mono">
                        <span className={probeResult.ok ? "text-[#4DB6D6]" : "text-rose-400"}>
                          {probeResult.ok ? "200 OK" : "ERROR"}
                        </span>
                        <span className="text-[#E6F8FF]">{probeResult.path}</span>
                      </div>
                      <span className="font-mono text-slate-400 tabular-nums">{probeResult.latencyMs} ms</span>
                    </div>
                    <pre className="text-[11px] font-mono text-[#A9E4F7] overflow-x-auto max-h-64 whitespace-pre-wrap">
                      {probeResult.payload}
                    </pre>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* SECTION 2: PROJECT & SYSTEM INFO */}
          {section === "project" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-5 space-y-3">
                  <h2 className="text-xs font-bold text-[#A9E4F7] flex items-center gap-2">
                    <FolderKanban className="w-4 h-4 text-[#4DB6D6]" />
                    <span>{ad.projectInfoTitle}</span>
                  </h2>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Studio</span>
                      <span className="text-[#E6F8FF] font-medium">{overview.studio.name}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Channels / Presets</span>
                      <span className="text-[#A9E4F7] text-right">{overview.studio.channelPresets.join(", ")}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Genres / Styles</span>
                      <span className="font-mono text-[#E6F8FF] tabular-nums">
                        {overview.studio.supportedGenresCount} / {overview.studio.stylePresetsCount}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">TTS Voices</span>
                      <span className="font-mono text-[#E6F8FF] tabular-nums">{overview.studio.ttsVoicesCount}</span>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-5 space-y-3">
                  <h2 className="text-xs font-bold text-[#A9E4F7] flex items-center gap-2">
                    <Server className="w-4 h-4 text-[#4DB6D6]" />
                    <span>{ad.runtimeTitle}</span>
                  </h2>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Node / OS</span>
                      <span className="font-mono text-[#E6F8FF]">
                        {overview.runtime.nodeVersion} · {overview.runtime.platform}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Port / Env</span>
                      <span className="font-mono text-[#E6F8FF]">
                        :{overview.runtime.port} · {overview.runtime.environment}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Uptime</span>
                      <span className="font-mono text-[#A9E4F7] tabular-nums">
                        {formatUptime(overview.runtime.uptimeSec)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">FFmpeg</span>
                      <span className={overview.runtime.ffmpegOk ? "text-[#4DB6D6] font-medium" : "text-rose-400"}>
                        {overview.runtime.ffmpegOk ? "Ready" : "Unavailable"}
                      </span>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-5 space-y-3">
                  <h2 className="text-xs font-bold text-[#A9E4F7] flex items-center gap-2">
                    <Database className="w-4 h-4 text-[#4DB6D6]" />
                    <span>{ad.firebaseTitle}</span>
                  </h2>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Project ID</span>
                      <span className="font-mono text-[#E6F8FF] truncate">{overview.firebase.projectId || "—"}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Auth Domain</span>
                      <span className="font-mono text-slate-300 truncate">{overview.firebase.authDomain || "—"}</span>
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-slate-500">Firestore DB</div>
                      <div className="font-mono text-[11px] text-[#A9E4F7] break-all">
                        {overview.firebase.firestoreDatabaseId || "—"}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-5 space-y-3">
                  <h2 className="text-xs font-bold text-[#A9E4F7] flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-[#4DB6D6]" />
                    <span>{ad.storageTitle}</span>
                  </h2>
                  <div className="space-y-2 text-xs tabular-nums">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">projects ({overview.storage.projectsFiles})</span>
                      <span className="font-mono text-[#E6F8FF]">{formatBytes(overview.storage.projectsBytes)}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">assets ({overview.storage.assetsFiles})</span>
                      <span className="font-mono text-[#E6F8FF]">{formatBytes(overview.storage.assetsBytes)}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">exports ({overview.storage.exportsFiles})</span>
                      <span className="font-mono text-[#E6F8FF]">{formatBytes(overview.storage.exportsBytes)}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">cache ({overview.storage.cacheFiles})</span>
                      <span className="font-mono text-[#A9E4F7]">{formatBytes(overview.storage.cacheBytes)}</span>
                    </div>
                  </div>
                </section>
              </div>

              {/* Configurable Billing Rules Overview */}
              <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-[#E6F8FF]">{ad.billingSummaryTitle}</h2>
                  <span className="text-[11px] font-mono text-slate-400">
                    Story: {BILLING_CONFIG.creditCosts.storyGeneration} cr · Image: {BILLING_CONFIG.creditCosts.sceneImage} cr · Audio:{" "}
                    {BILLING_CONFIG.creditCosts.sceneAudio} cr · Video: {BILLING_CONFIG.creditCosts.videoRender} cr
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {BILLING_CONFIG.plans.map((p) => (
                    <div key={p.id} className="rounded-lg bg-[#05090E] border border-[#0B2A3D] p-4 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#E6F8FF]">{p.name[lang]}</span>
                        <span className="font-mono text-[#4DB6D6]">
                          {BILLING_CONFIG.currencySymbol}
                          {p.monthlyPriceUsd}/mo
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {p.includedCredits.toLocaleString()} credits · {p.includedTokens.toLocaleString()} AI tokens · {p.maxResolution}p
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* All Studio Projects Table */}
              <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-[#E6F8FF]">
                    {ad.projectsTableTitle} ({filteredProjects.length})
                  </h2>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={projectSearch}
                      onChange={(e) => setProjectSearch(e.target.value)}
                      placeholder={ad.searchPlaceholder}
                      className="pl-8 pr-3 py-1.5 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF] w-full focus:outline-none focus:border-[#4DB6D6]"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-500 border-b border-[#0B2A3D]">
                      <tr>
                        <th className="py-2 pr-4 font-medium">{ad.colProjectTitle}</th>
                        <th className="py-2 pr-4 font-medium">{ad.colOwner}</th>
                        <th className="py-2 pr-4 font-medium">{ad.colProgress}</th>
                        <th className="py-2 pr-4 font-medium">{ad.colLang}</th>
                        <th className="py-2 pr-4 font-medium">{ad.colUpdated}</th>
                        <th className="py-2 text-right font-medium" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#0B2A3D]/60">
                      {filteredProjects.map((proj) => (
                        <tr key={proj.id} className="hover:bg-[#0B2A3D]/25">
                          <td className="py-2.5 pr-4">
                            <div className="font-medium text-[#E6F8FF]">{proj.title}</div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {proj.id} · {translateGenre(proj.genre, lang)}
                            </div>
                          </td>
                          <td className="py-2.5 pr-4 text-slate-300 whitespace-nowrap">{proj.ownerEmail}</td>
                          <td className="py-2.5 pr-4 font-mono text-[11px] text-[#A9E4F7] tabular-nums whitespace-nowrap">
                            {proj.chaptersCount} ch · {proj.scenesCount} sc ({proj.approvedImagesCount} img / {proj.voicedScenesCount} tts) ·{" "}
                            {proj.exportsCount} mp4 ({formatBytes(proj.totalExportBytes)})
                          </td>
                          <td className="py-2.5 pr-4 uppercase font-mono text-slate-300">{proj.narrationLanguage}</td>
                          <td className="py-2.5 pr-4 text-slate-400 font-mono whitespace-nowrap">
                            {new Date(proj.updatedAt).toLocaleString()}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenProject(proj.id)}
                              className="px-2.5 py-1 rounded bg-[#0B2A3D] hover:bg-[#104E6F] border border-[#1E7EA0]/60 text-[11px] font-medium text-[#E6F8FF] inline-flex items-center gap-1"
                            >
                              <span>{ad.openWorkspaceBtn}</span>
                              <ExternalLink className="w-3 h-3 text-[#4DB6D6]" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* SECTION 3: USERS, JOBS & LOGS */}
          {section === "users" && (
            <div className="space-y-6">
              {/* Users Table */}
              <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-5 space-y-4">
                <h2 className="text-sm font-bold text-[#E6F8FF]">
                  {ad.usersTableTitle} ({overview.users.length})
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-500 border-b border-[#0B2A3D]">
                      <tr>
                        <th className="py-2 pr-4 font-medium">{ad.colUser}</th>
                        <th className="py-2 pr-4 font-medium">{ad.colRole}</th>
                        <th className="py-2 pr-4 font-medium">{ad.colLang}</th>
                        <th className="py-2 pr-4 font-medium">{ad.colCount}</th>
                        <th className="py-2 font-medium">{ad.colUpdated}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#0B2A3D]/60">
                      {overview.users.map((u) => (
                        <tr key={u.uid} className="hover:bg-[#0B2A3D]/25">
                          <td className="py-2.5 pr-4">
                            <div className="font-medium text-[#E6F8FF]">
                              {u.displayName}
                              {u.studioName ? <span className="text-[#4DB6D6]"> · {u.studioName}</span> : null}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono">
                              {u.email} · {u.uid}
                            </div>
                          </td>
                          <td className="py-2.5 pr-4 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                                u.role === "admin"
                                  ? "bg-[#104E6F]/40 border-[#4DB6D6]/70 text-[#E6F8FF]"
                                  : "bg-[#05090E] border-[#0B2A3D] text-slate-300"
                              }`}
                            >
                              {u.role}
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 uppercase font-mono text-slate-300">{u.preferredLanguage}</td>
                          <td className="py-2.5 pr-4 font-mono text-[#A9E4F7] tabular-nums">
                            {u.projectsCount} / {u.exportsCount}
                          </td>
                          <td className="py-2.5 text-slate-400 font-mono whitespace-nowrap">
                            {u.updatedAt ? new Date(u.updatedAt).toLocaleString() : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Background Jobs & AI Logs */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-5 space-y-3">
                  <h2 className="text-sm font-bold text-[#E6F8FF]">
                    {ad.jobsTableTitle} ({overview.jobs.length})
                  </h2>
                  {overview.jobs.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">{t.dashboard.noJobs}</p>
                  ) : (
                    <div className="divide-y divide-[#0B2A3D]/80 max-h-80 overflow-y-auto text-xs">
                      {overview.jobs.map((job) => (
                        <div key={job.id} className="py-2 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[#E6F8FF] font-medium truncate">{job.label}</div>
                            <div className="text-[11px] text-slate-500 font-mono truncate">
                              {job.kind} · {job.projectId} · {job.progress}%
                              {job.error ? ` · ${job.error}` : ""}
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-medium shrink-0 ${
                              job.status === "completed"
                                ? "text-[#4DB6D6]"
                                : job.status === "failed" || job.status === "interrupted"
                                  ? "text-rose-400"
                                  : "text-[#A9E4F7]"
                            }`}
                          >
                            {job.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-5 space-y-3">
                  <h2 className="text-sm font-bold text-[#E6F8FF]">
                    {ad.logsTableTitle} ({overview.logs.length})
                  </h2>
                  {overview.logs.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">{t.dashboard.noLogs}</p>
                  ) : (
                    <div className="divide-y divide-[#0B2A3D]/80 max-h-80 overflow-y-auto text-xs">
                      {overview.logs.map((log) => (
                        <div key={log.id} className="py-2 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[#E6F8FF]">
                              {log.provider} · {log.operation} ({log.model})
                            </span>
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                              <span className={log.status === "ok" ? "text-[#4DB6D6]" : "text-rose-400"}>
                                {log.status}
                              </span>{" "}
                              · {log.latencyMs} ms
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">{log.detail}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
