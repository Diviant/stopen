import { AlertTriangle, CheckCircle2, Clock, Loader2, Lock } from "lucide-react";
import { TRANSLATIONS, type UiLang } from "../lib/i18n.ts";
import type { AssetStatus } from "../shared/types.ts";

export function StatusText({
  status,
  label,
  lang = "ru",
}: {
  status: AssetStatus;
  label?: string;
  lang?: UiLang;
}) {
  const st = TRANSLATIONS[lang].status;
  switch (status) {
    case "approved":
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A9E4F7] whitespace-nowrap">
          <Lock className="w-3.5 h-3.5 shrink-0 text-[#4DB6D6]" />
          <span>{label ?? st.approved}</span>
        </span>
      );
    case "generated":
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4DB6D6] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{label ?? st.generated}</span>
        </span>
      );
    case "generating":
    case "queued":
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A9E4F7] whitespace-nowrap">
          <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-[#4DB6D6]" />
          <span>{label ?? st.generating}</span>
        </span>
      );
    case "failed":
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{label ?? st.failed}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{label ?? st.draft}</span>
        </span>
      );
  }
}

export function formatDurationMs(ms?: number): string {
  if (!ms || ms <= 0) return "0:00";
  const totalSec = Math.round(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
