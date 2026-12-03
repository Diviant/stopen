import { BILLING_CONFIG, getPlanConfig, type BillingCycle, type PlanId } from "../config/billingConfig.ts";

export interface CreditHistoryEntry {
  id: string;
  timestamp: string;
  kind: "usage" | "topup" | "plan_grant";
  actionKey: "story" | "chapter" | "image" | "audio" | "video" | "topup" | "plan";
  label: string;
  projectTitle?: string;
  delta: number;
  balanceAfter: number;
}

export interface TokenUsageEntry {
  id: string;
  timestamp: string;
  operation: "story" | "chapter" | "polish";
  model: string;
  inputTokens: number;
  outputTokens: number;
  projectTitle?: string;
}

export interface UserBillingState {
  planId: PlanId;
  billingCycle: BillingCycle;
  renewalDate: string;
  autoRenew: boolean;
  creditsBalance: number;
  creditsMonthlyAllocation: number;
  tokensUsed: number;
  tokensLimit: number;
  creditHistory: CreditHistoryEntry[];
  tokenHistory: TokenUsageEntry[];
}

function storageKey(uid: string): string {
  return `openmanga_billing_v1_${uid}`;
}

function futureRenewalIso(daysAhead = 28): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString();
}

export function createInitialBillingState(): UserBillingState {
  const plan = getPlanConfig(BILLING_CONFIG.defaultPlanId);
  const now = Date.now();
  const t1 = new Date(now - 1000 * 60 * 60 * 38).toISOString();
  const t2 = new Date(now - 1000 * 60 * 60 * 16).toISOString();
  const t3 = new Date(now - 1000 * 60 * 60 * 4).toISOString();

  const initialCredits = plan.includedCredits;
  const spent1 = BILLING_CONFIG.creditCosts.storyGeneration;
  const spent2 = BILLING_CONFIG.creditCosts.sceneImage * 2;
  const spent3 = BILLING_CONFIG.creditCosts.sceneAudio * 2;
  const balance = Math.max(0, initialCredits - spent1 - spent2 - spent3);

  const tok1 = BILLING_CONFIG.tokenEstimates.storyGeneration;
  const tok2 = BILLING_CONFIG.tokenEstimates.chapterRewrite;
  const tok3 = BILLING_CONFIG.tokenEstimates.scenePolish;
  const totalTok = tok1.input + tok1.output + tok2.input + tok2.output + tok3.input + tok3.output;

  return {
    planId: plan.id,
    billingCycle: "monthly",
    renewalDate: futureRenewalIso(26),
    autoRenew: true,
    creditsBalance: balance,
    creditsMonthlyAllocation: plan.includedCredits,
    tokensUsed: totalTok,
    tokensLimit: plan.includedTokens,
    creditHistory: [
      {
        id: "cred-3",
        timestamp: t3,
        kind: "usage",
        actionKey: "audio",
        label: "TTS Synthesis (2 scenes)",
        projectTitle: "Пепел над Северным мостом",
        delta: -spent3,
        balanceAfter: balance,
      },
      {
        id: "cred-2",
        timestamp: t2,
        kind: "usage",
        actionKey: "image",
        label: "Scene Keyframes (2 frames)",
        projectTitle: "Пепел над Северным мостом",
        delta: -spent2,
        balanceAfter: balance + spent3,
      },
      {
        id: "cred-1",
        timestamp: t1,
        kind: "usage",
        actionKey: "story",
        label: "Story & Character Bible",
        projectTitle: "Пепел над Северным мостом",
        delta: -spent1,
        balanceAfter: balance + spent3 + spent2,
      },
      {
        id: "cred-0",
        timestamp: new Date(now - 1000 * 60 * 60 * 72).toISOString(),
        kind: "plan_grant",
        actionKey: "plan",
        label: `${plan.name.en} Monthly Credits`,
        delta: initialCredits,
        balanceAfter: initialCredits,
      },
    ],
    tokenHistory: [
      {
        id: "tok-3",
        timestamp: t3,
        operation: "polish",
        model: "gemini-4-hydrogen",
        inputTokens: tok3.input,
        outputTokens: tok3.output,
        projectTitle: "Пепел над Северным мостом",
      },
      {
        id: "tok-2",
        timestamp: t2,
        operation: "chapter",
        model: "gemini-4-hydrogen",
        inputTokens: tok2.input,
        outputTokens: tok2.output,
        projectTitle: "Пепел над Северным мостом",
      },
      {
        id: "tok-1",
        timestamp: t1,
        operation: "story",
        model: "gemini-4-hydrogen",
        inputTokens: tok1.input,
        outputTokens: tok1.output,
        projectTitle: "Пепел над Северным мостом",
      },
    ],
  };
}

export function loadBillingState(uid: string): UserBillingState {
  try {
    const raw = localStorage.getItem(storageKey(uid));
    if (!raw) {
      const initial = createInitialBillingState();
      localStorage.setItem(storageKey(uid), JSON.stringify(initial));
      return initial;
    }
    return JSON.parse(raw) as UserBillingState;
  } catch {
    return createInitialBillingState();
  }
}

export function saveBillingState(uid: string, state: UserBillingState): UserBillingState {
  try {
    localStorage.setItem(storageKey(uid), JSON.stringify(state));
  } catch {
    // Ignore storage quota issues gracefully
  }
  return state;
}

export function recordProductionUsage(
  uid: string,
  prev: UserBillingState,
  event: {
    creditAction: "story" | "chapter" | "image" | "audio" | "video" | null;
    creditCount?: number;
    creditLabel: string;
    tokenOperation?: "story" | "chapter" | "polish";
    projectTitle?: string;
  },
): UserBillingState {
  const now = new Date().toISOString();
  let creditsBalance = prev.creditsBalance;
  const nextCreditHistory = [...prev.creditHistory];
  const nextTokenHistory = [...prev.tokenHistory];
  let tokensUsed = prev.tokensUsed;

  if (event.creditAction) {
    const unitCost =
      event.creditAction === "story"
        ? BILLING_CONFIG.creditCosts.storyGeneration
        : event.creditAction === "chapter"
          ? BILLING_CONFIG.creditCosts.chapterRewrite
          : event.creditAction === "image"
            ? BILLING_CONFIG.creditCosts.sceneImage
            : event.creditAction === "audio"
              ? BILLING_CONFIG.creditCosts.sceneAudio
              : BILLING_CONFIG.creditCosts.videoRender;
    const cost = Math.max(1, unitCost * (event.creditCount ?? 1));
    creditsBalance = Math.max(0, creditsBalance - cost);
    nextCreditHistory.unshift({
      id: `cred-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      kind: "usage",
      actionKey: event.creditAction,
      label: event.creditLabel,
      projectTitle: event.projectTitle,
      delta: -cost,
      balanceAfter: creditsBalance,
    });
  }

  if (event.tokenOperation) {
    const est =
      event.tokenOperation === "story"
        ? BILLING_CONFIG.tokenEstimates.storyGeneration
        : event.tokenOperation === "chapter"
          ? BILLING_CONFIG.tokenEstimates.chapterRewrite
          : BILLING_CONFIG.tokenEstimates.scenePolish;
    tokensUsed += est.input + est.output;
    nextTokenHistory.unshift({
      id: `tok-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      operation: event.tokenOperation,
      model: "gemini-4-hydrogen",
      inputTokens: est.input,
      outputTokens: est.output,
      projectTitle: event.projectTitle,
    });
  }

  return saveBillingState(uid, {
    ...prev,
    creditsBalance,
    tokensUsed,
    creditHistory: nextCreditHistory.slice(0, 60),
    tokenHistory: nextTokenHistory.slice(0, 60),
  });
}

export function applyCreditTopup(
  uid: string,
  prev: UserBillingState,
  creditsToAdd: number,
  label: string,
): UserBillingState {
  const nextBalance = prev.creditsBalance + creditsToAdd;
  const entry: CreditHistoryEntry = {
    id: `cred-topup-${Date.now()}`,
    timestamp: new Date().toISOString(),
    kind: "topup",
    actionKey: "topup",
    label,
    delta: creditsToAdd,
    balanceAfter: nextBalance,
  };
  return saveBillingState(uid, {
    ...prev,
    creditsBalance: nextBalance,
    creditHistory: [entry, ...prev.creditHistory].slice(0, 60),
  });
}

export function applyPlanChange(
  uid: string,
  prev: UserBillingState,
  planId: PlanId,
  cycle: BillingCycle,
): UserBillingState {
  const plan = getPlanConfig(planId);
  const planChanged = prev.planId !== planId;
  const diff = planChanged ? Math.max(0, plan.includedCredits - prev.creditsMonthlyAllocation) : 0;
  const nextBalance = prev.creditsBalance + diff;
  const nextHistory =
    diff > 0
      ? [
          {
            id: `cred-plan-${Date.now()}`,
            timestamp: new Date().toISOString(),
            kind: "plan_grant" as const,
            actionKey: "plan" as const,
            label: `${plan.name.en} Upgrade Bonus`,
            delta: diff,
            balanceAfter: nextBalance,
          },
          ...prev.creditHistory,
        ]
      : prev.creditHistory;

  return saveBillingState(uid, {
    ...prev,
    planId,
    billingCycle: cycle,
    renewalDate: futureRenewalIso(cycle === "annual" ? 365 : 30),
    autoRenew: true,
    creditsBalance: nextBalance,
    creditsMonthlyAllocation: plan.includedCredits,
    tokensLimit: plan.includedTokens,
    creditHistory: nextHistory.slice(0, 60),
  });
}
