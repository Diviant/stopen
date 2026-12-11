import { useState } from "react";
import { ArrowUpRight, CalendarClock, Coins, Cpu, CreditCard, Layers, Plus } from "lucide-react";
import { BILLING_CONFIG, getPlanConfig, type BillingCycle, type PlanId } from "../config/billingConfig.ts";
import type { UserBillingState } from "../lib/billingStore.ts";
import { TRANSLATIONS, type UiLang } from "../lib/i18n.ts";

interface BillingViewProps {
  lang: UiLang;
  billing: UserBillingState;
  onSelectPlan: (planId: PlanId, cycle: BillingCycle) => void;
  onBuyCredits: (credits: number, label: string) => void;
  onToggleAutoRenew: () => void;
}

export function formatCompactNumber(val: number, lang: UiLang): string {
  if (val >= 1_000_000) {
    const num = (val / 1_000_000).toFixed(val % 1_000_000 === 0 ? 0 : 1);
    return lang === "ru" ? `${num} млн` : `${num}M`;
  }
  if (val >= 1000) {
    const num = (val / 1000).toFixed(val % 1000 === 0 ? 0 : 1);
    return `${num}K`;
  }
  return val.toLocaleString();
}

export function BillingView({
  lang,
  billing,
  onSelectPlan,
  onBuyCredits,
  onToggleAutoRenew,
}: BillingViewProps) {
  const t = TRANSLATIONS[lang];
  const b = t.billing;

  const [cycle, setCycle] = useState<BillingCycle>(billing.billingCycle);
  const [historyFilter, setHistoryFilter] = useState<"all" | "usage" | "topup">("all");

  const activePlan = getPlanConfig(billing.planId);
  const creditPct = Math.min(
    100,
    Math.round((billing.creditsBalance / Math.max(1, billing.creditsMonthlyAllocation)) * 100),
  );
  const tokenPct = Math.min(100, Math.round((billing.tokensUsed / Math.max(1, billing.tokensLimit)) * 100));

  const renewalText = new Date(billing.renewalDate).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const filteredHistory =
    historyFilter === "all"
      ? billing.creditHistory
      : historyFilter === "usage"
        ? billing.creditHistory.filter((item) => item.kind === "usage")
        : billing.creditHistory.filter((item) => item.kind !== "usage");

  const tokenBreakdown = billing.tokenHistory.reduce(
    (acc, item) => {
      const total = item.inputTokens + item.outputTokens;
      acc[item.operation] += total;
      acc.totalInput += item.inputTokens;
      acc.totalOutput += item.outputTokens;
      return acc;
    },
    { story: 0, chapter: 0, polish: 0, totalInput: 0, totalOutput: 0 },
  );
  const totalTrackedTokens = Math.max(1, tokenBreakdown.story + tokenBreakdown.chapter + tokenBreakdown.polish);

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#E6F8FF]">{b.pageTitle}</h1>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl">{b.pageSubtitle}</p>
        </div>
        <a
          href="#buy-credits-section"
          className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors shadow-[0_0_16px_rgba(77,182,214,0.16)]"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{b.buyCreditsBtn}</span>
        </a>
      </div>

      {/* Top Row: Current Subscription, Production Credits Balance, Separate AI Tokens Counter */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Subscription & Renewal */}
        <div className="rounded-xl bg-[#080F16] border border-[#0B2A3D] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-medium text-[#4DB6D6] flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5" />
                <span>{b.planWidgetTitle}</span>
              </div>
              <div className="text-lg font-bold text-[#E6F8FF] mt-1">{activePlan.name[lang]}</div>
              <div className="text-xs text-slate-400 mt-0.5">
                {billing.billingCycle === "annual" ? b.cycleAnnual : b.cycleMonthly} ·{" "}
                {activePlan.maxProjects === null
                  ? b.unlimitedProjects
                  : `${activePlan.maxProjects} ${b.projectsLimitLabel.toLowerCase()}`}{" "}
                · {activePlan.maxResolution}p
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-lg font-bold text-[#E6F8FF]">
                {BILLING_CONFIG.currencySymbol}
                {billing.billingCycle === "annual" ? activePlan.annualPriceUsd : activePlan.monthlyPriceUsd}
              </div>
              <div className="text-[11px] text-slate-500">{b.perMonth}</div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#0B2A3D] flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-1.5 text-slate-400">
              <CalendarClock className="w-3.5 h-3.5 text-[#4DB6D6]" />
              <span>
                {b.renewalLabel}: <strong className="text-[#E6F8FF] font-medium tabular-nums">{renewalText}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleAutoRenew}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                billing.autoRenew
                  ? "bg-[#0B2A3D] border-[#1E7EA0] text-[#A9E4F7]"
                  : "bg-[#05090E] border-[#104E6F]/50 text-slate-400 hover:text-[#E6F8FF]"
              }`}
            >
              {billing.autoRenew ? b.autoRenewOn : b.autoRenewOff}
            </button>
          </div>
        </div>

        {/* Production Credits Balance (Separate from AI Tokens) */}
        <div className="rounded-xl bg-[#080F16] border border-[#0B2A3D] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-medium text-[#4DB6D6] flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5" />
                <span>{b.creditsWidgetTitle}</span>
              </div>
              <div className="text-2xl font-bold text-[#E6F8FF] font-mono tabular-nums mt-1">
                {billing.creditsBalance.toLocaleString()}
              </div>
              <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                {b.monthlyPoolLabel}: {billing.creditsMonthlyAllocation.toLocaleString()} {b.creditsPerMonth}
              </div>
            </div>
            <a
              href="#buy-credits-section"
              className="px-3 py-1.5 rounded-lg border border-[#1E7EA0]/70 bg-[#0B2A3D]/60 hover:bg-[#104E6F]/60 text-[#A9E4F7] text-xs font-medium whitespace-nowrap transition-colors"
            >
              {b.buyCreditsBtn}
            </a>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
              <span>{b.remainingLabel}</span>
              <span className="text-[#A9E4F7] font-mono">{creditPct}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#05090E] border border-[#0B2A3D] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#1E7EA0] to-[#4DB6D6] transition-all"
                style={{ width: `${creditPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Separate AI Tokens Counter */}
        <div className="rounded-xl bg-[#080F16] border border-[#0B2A3D] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-medium text-[#A9E4F7] flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#4DB6D6]" />
                <span>{b.tokensWidgetTitle}</span>
              </div>
              <div className="text-2xl font-bold text-[#E6F8FF] font-mono tabular-nums mt-1">
                {formatCompactNumber(billing.tokensUsed, lang)}
              </div>
              <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                {b.remainingQuotaLabel}: {formatCompactNumber(billing.tokensLimit, lang)}
              </div>
            </div>
            <div className="text-right text-[11px] text-slate-400 font-mono tabular-nums">
              <div>IN {formatCompactNumber(tokenBreakdown.totalInput, lang)}</div>
              <div>OUT {formatCompactNumber(tokenBreakdown.totalOutput, lang)}</div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
              <span>{b.usedQuotaLabel}</span>
              <span className="text-[#A9E4F7] font-mono">{tokenPct}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#05090E] border border-[#0B2A3D] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#104E6F] to-[#A9E4F7] transition-all"
                style={{ width: `${tokenPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Plans Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-[#E6F8FF] flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#4DB6D6]" />
            <span>{b.plansTitle}</span>
          </h2>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#080F16] border border-[#0B2A3D]">
            <button
              type="button"
              onClick={() => setCycle("monthly")}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                cycle === "monthly" ? "bg-[#0B2A3D] text-[#E6F8FF]" : "text-slate-400 hover:text-[#A9E4F7]"
              }`}
            >
              {b.cycleMonthly}
            </button>
            <button
              type="button"
              onClick={() => setCycle("annual")}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                cycle === "annual" ? "bg-[#0B2A3D] text-[#E6F8FF]" : "text-slate-400 hover:text-[#A9E4F7]"
              }`}
            >
              {b.cycleAnnual}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
          {BILLING_CONFIG.plans.map((plan) => {
            const isCurrent = billing.planId === plan.id && billing.billingCycle === cycle;
            const price = cycle === "annual" ? plan.annualPriceUsd : plan.monthlyPriceUsd;
            return (
              <div
                key={plan.id}
                className={`rounded-xl bg-[#080F16] border p-6 flex flex-col justify-between gap-6 transition-colors ${
                  plan.featured
                    ? "border-[#1E7EA0] shadow-[0_0_24px_rgba(30,126,160,0.12)]"
                    : "border-[#0B2A3D] hover:border-[#104E6F]"
                }`}
              >
                <div className="space-y-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-bold text-[#E6F8FF]">{plan.name[lang]}</h3>
                      {billing.planId === plan.id && (
                        <span className="text-[11px] font-medium text-[#4DB6D6] whitespace-nowrap">
                          {b.currentPlanCta}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400">{plan.audience[lang]}</p>
                  </div>

                  <div className="flex items-baseline gap-1.5 pt-1">
                    <span className="text-3xl font-bold text-[#E6F8FF] font-mono tabular-nums">
                      {BILLING_CONFIG.currencySymbol}
                      {price}
                    </span>
                    <span className="text-xs text-slate-400">{b.perMonth}</span>
                  </div>

                  {/* Concrete Limits Matrix (Credits vs Tokens kept separate) */}
                  <div className="rounded-lg bg-[#05090E] border border-[#0B2A3D] divide-y divide-[#0B2A3D] text-xs">
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-slate-400">{b.creditsWidgetTitle}</span>
                      <span className="font-mono font-semibold text-[#A9E4F7] tabular-nums">
                        {plan.includedCredits.toLocaleString()}
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-slate-400">{b.tokensWidgetTitle}</span>
                      <span className="font-mono font-semibold text-[#E6F8FF] tabular-nums">
                        {formatCompactNumber(plan.includedTokens, lang)}
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-slate-400">{b.projectsLimitLabel}</span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {plan.maxProjects === null ? b.unlimitedProjects : plan.maxProjects}
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-slate-400">{b.resolutionLimitLabel}</span>
                      <span className="font-mono text-slate-200 tabular-nums">{plan.maxResolution}p MP4</span>
                    </div>
                  </div>

                  <ul className="space-y-2 text-xs text-slate-300 pt-1">
                    {plan.features[lang].map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <span className="text-[#4DB6D6] select-none">—</span>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={isCurrent}
                  onClick={() => onSelectPlan(plan.id, cycle)}
                  className={`w-full py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    isCurrent
                      ? "bg-[#05090E] border border-[#0B2A3D] text-slate-500 cursor-default"
                      : plan.featured
                        ? "bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A]"
                        : "bg-[#0B2A3D] hover:bg-[#104E6F] border border-[#1E7EA0]/60 text-[#E6F8FF]"
                  }`}
                >
                  {isCurrent ? b.currentPlanCta : b.selectPlanCta}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Buy Credits Packs */}
      <section
        id="buy-credits-section"
        className="rounded-xl bg-[#080F16] border border-[#0B2A3D] p-4 sm:p-6 space-y-4"
      >
        <div>
          <h2 className="text-base font-semibold text-[#E6F8FF]">{b.buyPacksTitle}</h2>
          <p className="text-xs text-slate-400 mt-0.5">{b.buyPacksSubtitle}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {BILLING_CONFIG.creditPacks.map((pack) => (
            <div
              key={pack.id}
              className="rounded-lg bg-[#05090E] border border-[#0B2A3D] hover:border-[#1E7EA0]/70 p-4 flex items-center justify-between gap-4 transition-colors"
            >
              <div className="space-y-1 min-w-0">
                <div className="text-sm font-bold text-[#E6F8FF] font-mono tabular-nums">{pack.label[lang]}</div>
                <div className="text-[11px] text-slate-400 truncate">{pack.note[lang]}</div>
              </div>
              <button
                type="button"
                onClick={() => onBuyCredits(pack.credits, pack.label[lang])}
                className="px-3.5 py-2 rounded-lg bg-[#1E7EA0] hover:bg-[#4DB6D6] text-[#E6F8FF] hover:text-[#04070A] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <span>
                  {BILLING_CONFIG.currencySymbol}
                  {pack.priceUsd}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Dual Analytics: Credit History Ledger vs AI Token Usage Statistics */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Credit Usage History */}
        <section className="rounded-xl bg-[#080F16] border border-[#0B2A3D] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[#E6F8FF]">{b.creditHistoryTitle}</h2>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#05090E] border border-[#0B2A3D]">
              {(
                [
                  { id: "all", label: b.filterAll },
                  { id: "usage", label: b.filterUsage },
                  { id: "topup", label: b.filterTopup },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHistoryFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                    historyFilter === tab.id ? "bg-[#0B2A3D] text-[#E6F8FF]" : "text-slate-400 hover:text-[#A9E4F7]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">{b.creditHistoryEmpty}</p>
          ) : (
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-500 border-b border-[#0B2A3D]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">{b.colDate}</th>
                    <th className="py-2 pr-3 font-medium">{b.colAction}</th>
                    <th className="py-2 pr-3 font-medium text-right">{b.colDelta}</th>
                    <th className="py-2 font-medium text-right">{b.colBalance}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0B2A3D]/70">
                  {filteredHistory.slice(0, 20).map((entry) => (
                    <tr key={entry.id} className="hover:bg-[#0B2A3D]/25">
                      <td className="py-2.5 pr-3 text-slate-400 font-mono whitespace-nowrap">
                        {new Date(entry.timestamp).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-US", {
                          month: "short",
                          day: "numeric",
                        })}
                      </td>
                      <td className="py-2.5 pr-3 min-w-0">
                        <div className="text-[#E6F8FF] truncate max-w-[200px]">{entry.label}</div>
                        {entry.projectTitle && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[200px]">{entry.projectTitle}</div>
                        )}
                      </td>
                      <td
                        className={`py-2.5 pr-3 font-mono text-right whitespace-nowrap ${
                          entry.delta >= 0 ? "text-[#4DB6D6]" : "text-slate-300"
                        }`}
                      >
                        {entry.delta >= 0 ? `+${entry.delta}` : entry.delta}
                      </td>
                      <td className="py-2.5 font-mono text-right text-slate-400 whitespace-nowrap">
                        {entry.balanceAfter.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* AI Token Usage & Statistics */}
        <section className="rounded-xl bg-[#080F16] border border-[#0B2A3D] p-4 sm:p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[#E6F8FF]">{b.tokenStatsTitle}</h2>
            <p className="text-xs text-slate-400 mt-0.5">{b.tokenStatsDesc}</p>
          </div>

          <div className="space-y-2.5 pt-1">
            {[
              { label: b.breakdownStory, count: tokenBreakdown.story, color: "bg-[#4DB6D6]" },
              { label: b.breakdownChapter, count: tokenBreakdown.chapter, color: "bg-[#1E7EA0]" },
              { label: b.breakdownPolish, count: tokenBreakdown.polish, color: "bg-[#104E6F]" },
            ].map((row) => {
              const pct = Math.round((row.count / totalTrackedTokens) * 100);
              return (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-slate-300">{row.label}</span>
                    <span className="font-mono text-[#A9E4F7]">
                      {row.count.toLocaleString()} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#05090E] border border-[#0B2A3D] overflow-hidden">
                    <div className={`h-full rounded-full ${row.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="overflow-x-auto max-h-56 overflow-y-auto pt-2">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 border-b border-[#0B2A3D]">
                <tr>
                  <th className="py-2 pr-3 font-medium">{b.colModel}</th>
                  <th className="py-2 pr-3 font-medium text-right">{b.colPromptTokens}</th>
                  <th className="py-2 pr-3 font-medium text-right">{b.colOutputTokens}</th>
                  <th className="py-2 font-medium text-right">{b.colTotalTokens}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0B2A3D]/70">
                {billing.tokenHistory.slice(0, 12).map((row) => (
                  <tr key={row.id} className="hover:bg-[#0B2A3D]/25">
                    <td className="py-2 pr-3">
                      <div className="text-[#E6F8FF] font-mono text-[11px]">{row.model}</div>
                      <div className="text-[11px] text-slate-500">
                        {row.operation === "story"
                          ? b.breakdownStory
                          : row.operation === "chapter"
                            ? b.breakdownChapter
                            : b.breakdownPolish}
                      </div>
                    </td>
                    <td className="py-2 pr-3 font-mono text-right text-slate-400 whitespace-nowrap">
                      {row.inputTokens.toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 font-mono text-right text-slate-400 whitespace-nowrap">
                      {row.outputTokens.toLocaleString()}
                    </td>
                    <td className="py-2 font-mono text-right text-[#A9E4F7] whitespace-nowrap">
                      {(row.inputTokens + row.outputTokens).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
