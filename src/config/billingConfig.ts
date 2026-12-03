export type PlanId = "starter" | "creator" | "studio";
export type BillingCycle = "monthly" | "annual";

export interface PricingPlanConfig {
  id: PlanId;
  featured?: boolean;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  includedCredits: number;
  includedTokens: number;
  maxProjects: number | null; // null = unlimited
  maxResolution: 720 | 1080;
  customNodesAllowed: boolean;
  name: { ru: string; en: string };
  audience: { ru: string; en: string };
  features: { ru: string[]; en: string[] };
}

export interface CreditPackConfig {
  id: string;
  credits: number;
  priceUsd: number;
  label: { ru: string; en: string };
  note: { ru: string; en: string };
}

export interface BillingSystemConfig {
  currencySymbol: string;
  annualDiscountPercent: number;
  defaultPlanId: PlanId;
  creditCosts: {
    storyGeneration: number;
    chapterRewrite: number;
    sceneImage: number;
    sceneAudio: number;
    videoRender: number;
  };
  tokenEstimates: {
    storyGeneration: { input: number; output: number };
    chapterRewrite: { input: number; output: number };
    scenePolish: { input: number; output: number };
  };
  plans: PricingPlanConfig[];
  creditPacks: CreditPackConfig[];
}

/**
 * Central configurable pricing, production credit costs, and AI token quotas.
 * Edit values here or load overrides from external config without touching UI components.
 */
export const BILLING_CONFIG: BillingSystemConfig = {
  currencySymbol: "$",
  annualDiscountPercent: 20,
  defaultPlanId: "creator",
  creditCosts: {
    storyGeneration: 40,
    chapterRewrite: 15,
    sceneImage: 12,
    sceneAudio: 8,
    videoRender: 35,
  },
  tokenEstimates: {
    storyGeneration: { input: 2400, output: 6800 },
    chapterRewrite: { input: 1600, output: 3200 },
    scenePolish: { input: 950, output: 1450 },
  },
  plans: [
    {
      id: "starter",
      monthlyPriceUsd: 0,
      annualPriceUsd: 0,
      includedCredits: 250,
      includedTokens: 150_000,
      maxProjects: 3,
      maxResolution: 720,
      customNodesAllowed: false,
      name: { ru: "Стартовый", en: "Starter" },
      audience: { ru: "Для первых историй и тестов пайплайна", en: "For first stories and pipeline testing" },
      features: {
        ru: [
          "До 3 активных проектов",
          "Экспорт MP4 до 720p (EBU R128)",
          "Базовые голоса Gemini TTS",
        ],
        en: [
          "Up to 3 active projects",
          "MP4 export up to 720p (EBU R128)",
          "Standard Gemini TTS narration voices",
        ],
      },
    },
    {
      id: "creator",
      featured: true,
      monthlyPriceUsd: 29,
      annualPriceUsd: 23,
      includedCredits: 1800,
      includedTokens: 1_000_000,
      maxProjects: 25,
      maxResolution: 1080,
      customNodesAllowed: true,
      name: { ru: "Креатор", en: "Creator" },
      audience: { ru: "Для регулярных YouTube-каналов и сериалов", en: "For active YouTube storytelling channels" },
      features: {
        ru: [
          "До 25 проектов с хронологией сцен",
          "Full HD 1080p MP4 с субтитрами",
          "ComfyUI, A1111 и Piper RU TTS ноды",
        ],
        en: [
          "Up to 25 persistent story projects",
          "Full HD 1080p MP4 with burned subtitles",
          "ComfyUI, A1111 & Piper RU TTS nodes",
        ],
      },
    },
    {
      id: "studio",
      monthlyPriceUsd: 79,
      annualPriceUsd: 63,
      includedCredits: 6000,
      includedTokens: 4_000_000,
      maxProjects: null,
      maxResolution: 1080,
      customNodesAllowed: true,
      name: { ru: "Студия Про", en: "Studio Pro" },
      audience: { ru: "Для продакшн-команд и массового выпуска", en: "For production teams and high-volume output" },
      features: {
        ru: [
          "Безлимитное количество проектов",
          "1080p экспорт и приоритетное кэширование",
          "Расширенная квота AI-токенов и пакетная озвучка",
        ],
        en: [
          "Unlimited active story projects",
          "1080p render with priority scene cache",
          "Expanded AI token pool & batch synthesis",
        ],
      },
    },
  ],
  creditPacks: [
    {
      id: "pack-500",
      credits: 500,
      priceUsd: 9,
      label: { ru: "+500 кредитов", en: "+500 Credits" },
      note: { ru: "~12 видео-проектов", en: "~12 full story pipelines" },
    },
    {
      id: "pack-2000",
      credits: 2000,
      priceUsd: 29,
      label: { ru: "+2 000 кредитов", en: "+2,000 Credits" },
      note: { ru: "Оптимальный запас на сериал", en: "Best value for weekly episodes" },
    },
    {
      id: "pack-6000",
      credits: 6000,
      priceUsd: 75,
      label: { ru: "+6 000 кредитов", en: "+6,000 Credits" },
      note: { ru: "Студийный пакет без сгорания", en: "Rollover studio production pack" },
    },
  ],
};

export function getPlanConfig(planId: PlanId): PricingPlanConfig {
  return BILLING_CONFIG.plans.find((p) => p.id === planId) ?? BILLING_CONFIG.plans[0];
}
