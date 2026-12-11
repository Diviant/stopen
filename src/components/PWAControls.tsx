import { useState } from "react";
import { CheckCircle2, Download, Share, Smartphone, WifiOff, X } from "lucide-react";
import { useOnlineStatus } from "../hooks/useOnlineStatus.ts";
import { usePWAInstall } from "../hooks/usePWAInstall.ts";
import { TRANSLATIONS, type UiLang } from "../lib/i18n.ts";

interface PWAInstallButtonProps {
  lang: UiLang;
  variant?: "sidebar" | "compact" | "card";
}

export function PWAInstallButton({ lang, variant = "sidebar" }: PWAInstallButtonProps) {
  const { canNativeInstall, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const p = TRANSLATIONS[lang].pwa;

  async function handlePress() {
    if (canNativeInstall) {
      const outcome = await install();
      if (outcome !== "manual") return;
    }
    setShowGuide(true);
  }

  if (isInstalled && variant !== "card") {
    return null;
  }

  return (
    <>
      {variant === "card" ? (
        <section className="rounded-xl border border-[#0B2A3D] bg-[#080F16] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-bold text-[#A9E4F7]">
              <Smartphone className="w-4 h-4 text-[#4DB6D6] shrink-0" />
              <span>{p.cardTitle}</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">{p.cardDesc}</p>
          </div>
          {isInstalled ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A9E4F7] px-3 py-2 rounded-lg bg-[#05090E] border border-[#1E7EA0]/60">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#4DB6D6]" />
              <span>{p.installedBadge}</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void handlePress()}
              className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg bg-[#0B2A3D] hover:bg-[#104E6F] border border-[#1E7EA0]/70 text-[#E6F8FF] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors shrink-0"
            >
              <Download className="w-4 h-4 text-[#4DB6D6]" />
              <span>{p.installBtn}</span>
            </button>
          )}
        </section>
      ) : variant === "compact" ? (
        <button
          type="button"
          onClick={() => void handlePress()}
          className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#104E6F]/80 bg-[#080F16] hover:bg-[#0B2A3D] text-xs font-medium text-[#A9E4F7] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-[#4DB6D6]" />
          <span>{p.installBtn}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handlePress()}
          className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#104E6F]/70 bg-[#080F16] hover:bg-[#0B2A3D]/80 hover:border-[#1E7EA0] text-xs font-medium text-[#E6F8FF] flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-[#4DB6D6] shrink-0" />
          <span className="truncate">{p.installBtn}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-dialog-title"
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-[#1E7EA0]/80 bg-[#080F16] p-6 pb-8 sm:pb-6 space-y-4 shadow-[0_24px_60px_rgba(4,7,10,0.9)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#0B2A3D] border border-[#1E7EA0]/70 flex items-center justify-center text-[#A9E4F7] shrink-0">
                  {isIOS ? <Share className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
                </div>
                <div>
                  <h2 id="pwa-install-dialog-title" className="text-sm font-bold text-[#E6F8FF]">
                    {isIOS ? p.iosTitle : p.installBtn}
                  </h2>
                  <p className="text-[11px] text-slate-400">Forge Studio</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={p.closeMenu}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-[#E6F8FF] hover:bg-[#0B2A3D]/60 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-slate-300 leading-relaxed bg-[#05090E] border border-[#0B2A3D] rounded-xl p-4">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-[#4DB6D6]">1.</span>
                  <span>{p.iosStep1}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-[#4DB6D6]">2.</span>
                  <span>{p.iosStep2}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-[#4DB6D6]">3.</span>
                  <span>{p.iosStep3}</span>
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs text-slate-300 leading-relaxed bg-[#05090E] border border-[#0B2A3D] rounded-xl p-4">
                <p>{p.cardDesc}</p>
                <p className="text-[#A9E4F7]">{p.desktopHint}</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] text-xs font-bold transition-colors"
            >
              {p.gotIt}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator({ lang }: { lang: UiLang }) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[4.5rem] lg:bottom-4 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-sm z-40 rounded-xl border border-[#1E7EA0] bg-[#080F16]/95 backdrop-blur-md px-3.5 py-2.5 shadow-[0_12px_32px_rgba(4,7,10,0.8)] flex items-center gap-2.5 text-xs text-[#E6F8FF]"
    >
      <WifiOff className="w-4 h-4 text-[#4DB6D6] shrink-0" />
      <span className="leading-snug">{TRANSLATIONS[lang].pwa.offlineBanner}</span>
    </div>
  );
}
