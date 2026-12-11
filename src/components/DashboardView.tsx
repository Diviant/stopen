import {
  ArrowRight,
  CheckCircle2,
  Coins,
  Cpu,
  CreditCard,
  Film,
  RefreshCw,
  RotateCcw,
  Volume2,
} from "lucide-react";
import { getPlanConfig } from "../config/billingConfig.ts";
import type { ProviderHealthPayload } from "../lib/api.ts";
import type { UserBillingState } from "../lib/billingStore.ts";
import { translateGenre, translateStoryStyle, TRANSLATIONS, type UiLang } from "../lib/i18n.ts";
import type { ApiLogRecord, JobRecord, ProjectData } from "../shared/types.ts";
import { formatCompactNumber } from "./BillingView.tsx";
import { formatDurationMs } from "./StatusText.tsx";

export type NavTab =
  | "dashboard"
  | "projects"
  | "story"
  | "characters"
  | "storyboard"
  | "images"
  | "audio"
  | "video"
  | "export"
  | "billing"
  | "account"
  | "admin";

interface DashboardViewProps {
  lang: UiLang;
  project: ProjectData | null;
  health: ProviderHealthPayload | null;
  jobs: JobRecord[];
  logs: ApiLogRecord[];
  billing: UserBillingState;
  busyAction: string | null;
  onNavigate: (tab: NavTab) => void;
  onRefreshHealth: () => void;
  onSynthesizeAllAudio: () => void;
  onRenderVideo: () => void;
  onRetryJob: (jobId: string) => void;
}

export function DashboardView({
  lang,
  project,
  health,
  jobs,
  logs,
  billing,
  busyAction,
  onNavigate,
  onRefreshHealth,
  onSynthesizeAllAudio,
  onRenderVideo,
  onRetryJob,
}: DashboardViewProps) {
  const t = TRANSLATIONS[lang];
  const d = t.dashboard;
  const b = t.billing;

  const totalScenes = project?.scenes.length ?? 0;
  const imagesReady =
    project?.scenes.filter((s) => s.approvedVariationId || s.variations.length > 0).length ?? 0;
  const imagesApproved = project?.scenes.filter((s) => s.imageStatus === "approved").length ?? 0;
  const audioReady = project?.scenes.filter((s) => Boolean(s.audioUrl)).length ?? 0;
  const totalAudioMs = project?.scenes.reduce((sum, s) => sum + (s.audioDurationMs ?? 0), 0) ?? 0;
  const latestExport = project?.exports[0] ?? null;

  const activePlan = getPlanConfig(billing.planId);
  const creditPct = Math.min(
    100,
    Math.round((billing.creditsBalance / Math.max(1, billing.creditsMonthlyAllocation)) * 100),
  );
  const tokenPct = Math.min(100, Math.round((billing.tokensUsed / Math.max(1, billing.tokensLimit)) * 100));
  const renewalShort = new Date(billing.renewalDate).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-US", {
    month: "short",
    day: "numeric",
  });

  const pipelineStages: { label: string; detail: string; done: boolean; tab: NavTab }[] = [
    {
      label: d.stageStory,
      detail: project ? `${project.chapters.length} ${t.common.chapters}` : d.noProjectTitle,
      done: Boolean(project && project.chapters.length > 0),
      tab: "story",
    },
    {
      label: d.stageCharacters,
      detail: project ? `${project.characters.length} ${t.common.profiles}` : `0 ${t.common.profiles}`,
      done: Boolean(project && project.characters.length > 0),
      tab: "characters",
    },
    {
      label: d.stageScenes,
      detail: `${totalScenes} ${d.planned}`,
      done: totalScenes > 0,
      tab: "storyboard",
    },
    {
      label: d.stageImages,
      detail: `${imagesReady}/${totalScenes} ${d.readyCount} · ${imagesApproved} ${d.approvedCount}`,
      done: totalScenes > 0 && imagesReady === totalScenes,
      tab: "images",
    },
    {
      label: d.stageNarration,
      detail: `${audioReady}/${totalScenes} ${d.voicedCount} · ${formatDurationMs(totalAudioMs)}`,
      done: totalScenes > 0 && audioReady === totalScenes,
      tab: "audio",
    },
    {
      label: d.stageExport,
      detail: latestExport ? `${latestExport.aspect} ${d.mp4Ready}` : d.notRendered,
      done: Boolean(latestExport),
      tab: "export",
    },
  ];

  return (
    <div className="space-y-8">
      {/* Credits / AI Tokens / Plan Widgets Row */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-medium text-[#4DB6D6] flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5" />
                <span>{b.creditsWidgetTitle}</span>
              </div>
              <div className="text-xl font-bold text-[#E6F8FF] font-mono tabular-nums mt-1">
                {billing.creditsBalance.toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("billing")}
              className="px-2.5 py-1 rounded-md border border-[#1E7EA0]/60 bg-[#0B2A3D]/70 hover:bg-[#104E6F]/70 text-[#A9E4F7] text-[11px] font-medium whitespace-nowrap transition-colors"
            >
              {b.buyCreditsBtn}
            </button>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
              <span>
                {billing.creditsBalance.toLocaleString()} {b.ofLabel} {billing.creditsMonthlyAllocation.toLocaleString()}
              </span>
              <span className="font-mono text-[#A9E4F7]">{creditPct}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#05090E] border border-[#0B2A3D] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#1E7EA0] to-[#4DB6D6]"
                style={{ width: `${creditPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-medium text-[#A9E4F7] flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#4DB6D6]" />
                <span>{b.tokensWidgetTitle}</span>
              </div>
              <div className="text-xl font-bold text-[#E6F8FF] font-mono tabular-nums mt-1">
                {formatCompactNumber(billing.tokensUsed, lang)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("billing")}
              className="text-[11px] text-[#4DB6D6] hover:text-[#A9E4F7] whitespace-nowrap transition-colors"
            >
              {b.widgetManageLink}
            </button>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
              <span>
                {formatCompactNumber(billing.tokensUsed, lang)} {b.ofLabel}{" "}
                {formatCompactNumber(billing.tokensLimit, lang)}
              </span>
              <span className="font-mono text-[#A9E4F7]">{tokenPct}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#05090E] border border-[#0B2A3D] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#104E6F] to-[#A9E4F7]"
                style={{ width: `${tokenPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-medium text-[#4DB6D6] flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5" />
                <span>{b.planWidgetTitle}</span>
              </div>
              <div className="text-xl font-bold text-[#E6F8FF] mt-1">{activePlan.name[lang]}</div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("billing")}
              className="px-2.5 py-1 rounded-md border border-[#104E6F]/70 hover:border-[#4DB6D6]/60 bg-[#05090E] text-slate-200 hover:text-[#E6F8FF] text-[11px] font-medium whitespace-nowrap transition-colors"
            >
              {b.managePlanBtn}
            </button>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums pt-1 border-t border-[#0B2A3D]/80">
            <span>
              {activePlan.maxProjects === null
                ? b.unlimitedProjects
                : `${activePlan.maxProjects} ${b.projectsLimitLabel.toLowerCase()}`}{" "}
              · {activePlan.maxResolution}p
            </span>
            <span className="text-[#A9E4F7]">
              {b.renewalLabel}: {renewalShort}
            </span>
          </div>
        </div>
      </section>

      {project ? (
        <section className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 sm:gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>{translateGenre(project.genre, lang)}</span>
              <span aria-hidden="true">·</span>
              <span>{translateStoryStyle(project.storytellingStyle, lang)}</span>
              <span aria-hidden="true">·</span>
              <span>{project.narrationLanguage === "ru" ? d.ruNarration : d.enNarration}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums text-[#A9E4F7]">{project.videoSettings.aspect}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-semibold text-[#E6F8FF]">{project.title}</h2>
            <p className="text-sm text-slate-400 leading-relaxed">{project.premise}</p>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 shrink-0 w-full lg:w-auto">
            <button
              type="button"
              onClick={onSynthesizeAllAudio}
              disabled={Boolean(busyAction)}
              className="min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs font-medium rounded-lg border border-[#104E6F]/80 bg-[#0B2A3D]/50 hover:bg-[#0B2A3D] text-[#E6F8FF] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
            >
              <Volume2 className="w-4 h-4 text-[#4DB6D6]" />
              <span>{busyAction === "audio-all" ? d.synthesizing : d.synthesizeMissing}</span>
            </button>
            <button
              type="button"
              onClick={onRenderVideo}
              disabled={Boolean(busyAction) || imagesReady < totalScenes || totalScenes === 0}
              className="min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors shadow-[0_0_16px_rgba(77,182,214,0.16)]"
            >
              <Film className="w-4 h-4" />
              <span>{busyAction === "render-video" ? t.topbar.renderingMp4 : d.renderMp4}</span>
            </button>
          </div>
        </section>
      ) : (
        <section className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-6 sm:p-8 text-center space-y-3">
          <h2 className="text-xl font-semibold text-[#E6F8FF]">{d.noProjectTitle}</h2>
          <p className="text-sm text-slate-400">{d.noProjectDesc}</p>
          <button
            type="button"
            onClick={() => onNavigate("projects")}
            className="min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#4DB6D6] text-[#04070A] hover:bg-[#A9E4F7]"
          >
            {d.openProjects}
          </button>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#E6F8FF]">{d.pipelineTitle}</h3>
          <span className="text-xs text-slate-500">{d.pipelineHint}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {pipelineStages.map((stage) => (
            <button
              key={stage.label}
              type="button"
              onClick={() => onNavigate(stage.tab)}
              className="text-left bg-[#080F16] border border-[#0B2A3D] hover:border-[#1E7EA0] rounded-xl p-4 transition-colors group"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-[#E6F8FF]">{stage.label}</span>
                {stage.done ? (
                  <CheckCircle2 className="w-4 h-4 text-[#4DB6D6] shrink-0" />
                ) : (
                  <ArrowRight className="w-4 h-4 text-slate-600 group-hover:text-[#A9E4F7] shrink-0 transition-colors" />
                )}
              </div>
              <p className="text-xs text-slate-400 tabular-nums truncate">{stage.detail}</p>
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#E6F8FF]">{d.providerStatusTitle}</h3>
            <button
              type="button"
              onClick={onRefreshHealth}
              className="text-xs text-[#4DB6D6] hover:text-[#A9E4F7] inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{d.probe}</span>
            </button>
          </div>

          <div className="divide-y divide-[#0B2A3D]/80 text-xs">
            <div className="py-2.5 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[#E6F8FF]">{d.geminiStoryName}</div>
                <div className="text-slate-500">{d.geminiStorySub}</div>
              </div>
              <span className={health?.geminiText ? "text-[#A9E4F7] font-medium" : "text-rose-400 font-medium"}>
                {health?.geminiText ? t.status.ready : t.status.missingKey}
              </span>
            </div>

            {(health?.tts ?? []).map((item) => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-[#E6F8FF]">{item.name}</div>
                  <div className="text-slate-500">{item.detail}</div>
                </div>
                <span className={item.ok ? "text-[#A9E4F7] font-medium" : "text-slate-500 font-medium"}>
                  {item.ok ? t.status.ready : t.status.offline}
                </span>
              </div>
            ))}

            {(health?.image ?? []).map((img) => (
              <div key={img.id} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-[#E6F8FF]">{img.name}</div>
                  <div className="text-slate-500">{img.detail}</div>
                </div>
                <span className={img.ok ? "text-[#A9E4F7] font-medium" : "text-slate-500 font-medium"}>
                  {img.ok ? t.status.connected : t.status.offline}
                </span>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500 pt-1">{d.providerTip}</p>
        </section>

        <section className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#E6F8FF]">{d.recentJobsTitle}</h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {jobs.length} {d.recorded}
            </span>
          </div>

          {jobs.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">{d.noJobs}</p>
          ) : (
            <div className="divide-y divide-[#0B2A3D]/80 max-h-72 overflow-y-auto text-xs">
              {jobs.slice(0, 12).map((job) => (
                <div key={job.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-[#E6F8FF] truncate">{job.label}</div>
                    <div className="text-slate-500 truncate">
                      {job.kind} · {d.attempt} {job.attempts}
                      {job.error ? ` · ${job.error}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={
                        job.status === "completed"
                          ? "text-[#4DB6D6] font-medium"
                          : job.status === "failed" || job.status === "interrupted"
                            ? "text-rose-400 font-medium"
                            : "text-[#A9E4F7] font-medium"
                      }
                    >
                      {job.status}
                    </span>
                    {(job.status === "failed" || job.status === "interrupted") && (
                      <button
                        type="button"
                        onClick={() => onRetryJob(job.id)}
                        className="p-1.5 rounded border border-[#104E6F] hover:bg-[#0B2A3D] text-[#E6F8FF]"
                        title={t.common.retry}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#E6F8FF]">{d.requestLogTitle}</h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {logs.length} {d.recentCalls}
          </span>
        </div>
        {logs.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">{d.noLogs}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 border-b border-[#0B2A3D]">
                <tr>
                  <th className="py-2 pr-4 font-medium">{d.colTime}</th>
                  <th className="py-2 pr-4 font-medium">{d.colProvider}</th>
                  <th className="py-2 pr-4 font-medium">{d.colOperation}</th>
                  <th className="py-2 pr-4 font-medium">{d.colModel}</th>
                  <th className="py-2 pr-4 font-medium">{d.colStatus}</th>
                  <th className="py-2 pr-4 font-medium text-right">{d.colLatency}</th>
                  <th className="py-2 font-medium">{d.colDetail}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0B2A3D]/60">
                {logs.slice(0, 10).map((log) => (
                  <tr key={log.id} className="hover:bg-[#0B2A3D]/30">
                    <td className="py-2 pr-4 text-slate-400 font-mono whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2 pr-4 text-[#E6F8FF] whitespace-nowrap">{log.provider}</td>
                    <td className="py-2 pr-4 text-slate-300 whitespace-nowrap">{log.operation}</td>
                    <td className="py-2 pr-4 text-slate-400 whitespace-nowrap">{log.model}</td>
                    <td className="py-2 pr-4 whitespace-nowrap">
                      <span className={log.status === "ok" ? "text-[#4DB6D6]" : "text-rose-400"}>
                        {log.status === "ok" ? t.status.ok : t.status.error}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-slate-400 font-mono text-right whitespace-nowrap">
                      {log.latencyMs} ms
                    </td>
                    <td className="py-2 text-slate-400 truncate max-w-xs">{log.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
