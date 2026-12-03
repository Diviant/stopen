import { ArrowRight, CheckCircle2, Film, RefreshCw, RotateCcw, Volume2 } from "lucide-react";
import type { ProviderHealthPayload } from "../lib/api.ts";
import { translateGenre, translateStoryStyle, TRANSLATIONS, type UiLang } from "../lib/i18n.ts";
import type { ApiLogRecord, JobRecord, ProjectData } from "../shared/types.ts";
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
  | "export";

interface DashboardViewProps {
  lang: UiLang;
  project: ProjectData | null;
  health: ProviderHealthPayload | null;
  jobs: JobRecord[];
  logs: ApiLogRecord[];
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
  busyAction,
  onNavigate,
  onRefreshHealth,
  onSynthesizeAllAudio,
  onRenderVideo,
  onRetryJob,
}: DashboardViewProps) {
  const t = TRANSLATIONS[lang];
  const d = t.dashboard;
  const totalScenes = project?.scenes.length ?? 0;
  const imagesReady =
    project?.scenes.filter((s) => s.approvedVariationId || s.variations.length > 0).length ?? 0;
  const imagesApproved = project?.scenes.filter((s) => s.imageStatus === "approved").length ?? 0;
  const audioReady = project?.scenes.filter((s) => Boolean(s.audioUrl)).length ?? 0;
  const totalAudioMs = project?.scenes.reduce((sum, s) => sum + (s.audioDurationMs ?? 0), 0) ?? 0;
  const latestExport = project?.exports[0] ?? null;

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
      {project ? (
        <section className="bg-[#12161F] border border-slate-800/80 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>{translateGenre(project.genre, lang)}</span>
              <span aria-hidden="true">·</span>
              <span>{translateStoryStyle(project.storytellingStyle, lang)}</span>
              <span aria-hidden="true">·</span>
              <span>{project.narrationLanguage === "ru" ? d.ruNarration : d.enNarration}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{project.videoSettings.aspect}</span>
            </div>
            <h2 className="text-2xl font-semibold text-slate-100">{project.title}</h2>
            <p className="text-sm text-slate-400 leading-relaxed">{project.premise}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onSynthesizeAllAudio}
              disabled={Boolean(busyAction)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-100 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <Volume2 className="w-4 h-4 text-amber-400" />
              <span>{busyAction === "audio-all" ? d.synthesizing : d.synthesizeMissing}</span>
            </button>
            <button
              type="button"
              onClick={onRenderVideo}
              disabled={Boolean(busyAction) || imagesReady < totalScenes || totalScenes === 0}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <Film className="w-4 h-4" />
              <span>{busyAction === "render-video" ? t.topbar.renderingMp4 : d.renderMp4}</span>
            </button>
          </div>
        </section>
      ) : (
        <section className="bg-[#12161F] border border-slate-800/80 rounded-xl p-8 text-center space-y-3">
          <h2 className="text-xl font-semibold text-slate-100">{d.noProjectTitle}</h2>
          <p className="text-sm text-slate-400">{d.noProjectDesc}</p>
          <button
            type="button"
            onClick={() => onNavigate("projects")}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400"
          >
            {d.openProjects}
          </button>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-200">{d.pipelineTitle}</h3>
          <span className="text-xs text-slate-500">{d.pipelineHint}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {pipelineStages.map((stage) => (
            <button
              key={stage.label}
              type="button"
              onClick={() => onNavigate(stage.tab)}
              className="text-left bg-[#12161F] border border-slate-800/80 hover:border-slate-700 rounded-xl p-4 transition-colors group"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-slate-200">{stage.label}</span>
                {stage.done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <ArrowRight className="w-4 h-4 text-slate-600 group-hover:text-amber-400 shrink-0 transition-colors" />
                )}
              </div>
              <p className="text-xs text-slate-400 tabular-nums truncate">{stage.detail}</p>
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#12161F] border border-slate-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-200">{d.providerStatusTitle}</h3>
            <button
              type="button"
              onClick={onRefreshHealth}
              className="text-xs text-slate-400 hover:text-slate-200 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{d.probe}</span>
            </button>
          </div>

          <div className="divide-y divide-slate-800/70 text-xs">
            <div className="py-2.5 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-slate-200">{d.geminiStoryName}</div>
                <div className="text-slate-500">{d.geminiStorySub}</div>
              </div>
              <span className={health?.geminiText ? "text-emerald-400 font-medium" : "text-rose-400 font-medium"}>
                {health?.geminiText ? t.status.ready : t.status.missingKey}
              </span>
            </div>

            {(health?.tts ?? []).map((item) => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-slate-200">{item.name}</div>
                  <div className="text-slate-500">{item.detail}</div>
                </div>
                <span className={item.ok ? "text-emerald-400 font-medium" : "text-slate-500 font-medium"}>
                  {item.ok ? t.status.ready : t.status.offline}
                </span>
              </div>
            ))}

            {(health?.image ?? []).map((img) => (
              <div key={img.id} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-slate-200">{img.name}</div>
                  <div className="text-slate-500">{img.detail}</div>
                </div>
                <span className={img.ok ? "text-emerald-400 font-medium" : "text-slate-500 font-medium"}>
                  {img.ok ? t.status.connected : t.status.offline}
                </span>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500 pt-1">{d.providerTip}</p>
        </section>

        <section className="bg-[#12161F] border border-slate-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-200">{d.recentJobsTitle}</h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {jobs.length} {d.recorded}
            </span>
          </div>

          {jobs.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">{d.noJobs}</p>
          ) : (
            <div className="divide-y divide-slate-800/70 max-h-72 overflow-y-auto text-xs">
              {jobs.slice(0, 12).map((job) => (
                <div key={job.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-200 truncate">{job.label}</div>
                    <div className="text-slate-500 truncate">
                      {job.kind} · {d.attempt} {job.attempts}
                      {job.error ? ` · ${job.error}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={
                        job.status === "completed"
                          ? "text-emerald-400 font-medium"
                          : job.status === "failed" || job.status === "interrupted"
                            ? "text-rose-400 font-medium"
                            : "text-amber-400 font-medium"
                      }
                    >
                      {job.status}
                    </span>
                    {(job.status === "failed" || job.status === "interrupted") && (
                      <button
                        type="button"
                        onClick={() => onRetryJob(job.id)}
                        className="p-1.5 rounded border border-slate-700 hover:bg-slate-800 text-slate-300"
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

      <section className="bg-[#12161F] border border-slate-800/80 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-200">{d.requestLogTitle}</h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {logs.length} {d.recentCalls}
          </span>
        </div>
        {logs.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">{d.noLogs}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 border-b border-slate-800">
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
              <tbody className="divide-y divide-slate-800/60">
                {logs.slice(0, 10).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/30">
                    <td className="py-2 pr-4 text-slate-400 font-mono whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2 pr-4 text-slate-200 whitespace-nowrap">{log.provider}</td>
                    <td className="py-2 pr-4 text-slate-300 whitespace-nowrap">{log.operation}</td>
                    <td className="py-2 pr-4 text-slate-400 whitespace-nowrap">{log.model}</td>
                    <td className="py-2 pr-4 whitespace-nowrap">
                      <span className={log.status === "ok" ? "text-emerald-400" : "text-rose-400"}>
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
