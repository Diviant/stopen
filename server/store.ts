import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import crypto from "node:crypto";
import type { AccountProfile, JobRecord, ProjectData, ProviderSettings } from "../src/shared/types.ts";

export const ROOT_DIR = process.cwd();
export const DATA_DIR = process.env.DATA_DIR ? resolve(ROOT_DIR, process.env.DATA_DIR) : resolve(ROOT_DIR, "data");
export const PROJECTS_DIR = join(DATA_DIR, "projects");
export const ASSETS_DIR = join(DATA_DIR, "assets");
export const EXPORTS_DIR = join(DATA_DIR, "exports");
export const CACHE_DIR = join(DATA_DIR, "cache");
export const USER_SETTINGS_DIR = join(DATA_DIR, "user-settings");
export const PROFILES_DIR = join(DATA_DIR, "profiles");
export const JOBS_FILE = join(DATA_DIR, "jobs.json");
export const SETTINGS_FILE = join(DATA_DIR, "settings.json");

export function resolveSafeInside(baseDir: string, unsafeSegment: string): string {
  const cleanName = unsafeSegment.replace(/[^a-zA-Z0-9._-]/g, "_");
  const resolved = resolve(baseDir, cleanName);
  if (!resolved.startsWith(resolve(baseDir) + sep)) {
    throw new Error("Invalid storage path");
  }
  return resolved;
}

/**
 * Resolves a project media URL ("/data/assets/..." or "/src/assets/images/...") to an absolute filesystem path
 * confined inside allowed project directories.
 */
export function resolveMediaUrlToFile(url: string): string {
  if (url.startsWith("/data/assets/")) {
    const rel = url.slice("/data/assets/".length);
    const target = resolve(ASSETS_DIR, rel);
    if (!target.startsWith(resolve(ASSETS_DIR) + sep)) throw new Error("Forbidden asset path");
    return target;
  }
  if (url.startsWith("/src/assets/images/")) {
    const rel = url.slice("/src/assets/images/".length);
    const base = resolve(ROOT_DIR, "src", "assets", "images");
    const target = resolve(base, rel);
    if (!target.startsWith(base + sep)) throw new Error("Forbidden starter asset path");
    return target;
  }
  throw new Error(`Unsupported media URL: ${url}`);
}

async function atomicWriteJson(filePath: string, data: unknown) {
  const tmp = `${filePath}.${crypto.randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await rename(tmp, filePath);
}

export const DEFAULT_PROVIDER_SETTINGS: ProviderSettings = {
  activeImageProvider: "comfyui",
  activeTtsProvider: "gemini",
  comfyuiUrl: process.env.COMFYUI_URL || "http://127.0.0.1:8188",
  comfyuiCheckpoint: "v1-5-pruned-emaonly.safetensors",
  a1111Url: process.env.SD_WEBUI_URL || "http://127.0.0.1:7860",
  a1111Sampler: "DPM++ 2M Karras",
  a1111Steps: 24,
  a1111CfgScale: 6.5,
  hfModel: "black-forest-labs/FLUX.1-schnell",
  openaiCompatUrl: process.env.OPENAI_COMPAT_IMAGE_URL || "",
  openaiCompatModel: "flux-schnell",
  piperUrl: process.env.PIPER_TTS_URL || "http://127.0.0.1:5000",
  piperVoice: "ru_RU-dmitri-medium",
  kokoroUrl: process.env.KOKORO_URL || "http://127.0.0.1:8000",
  kokoroVoice: "af_heart",
};

function createStarterProject(): ProjectData {
  const now = new Date().toISOString();
  const charKiraId = "char-kira";
  const charVolkovId = "char-volkov";
  const chapter1Id = "chap-1";
  const chapter2Id = "chap-2";

  return {
    id: "proj-north-bridge",
    title: "Пепел над Северным мостом",
    premise:
      "Через три зимы после ледяного блэкаута радистка Кира пересекает рухнувший Северный мост, чтобы проверить слабый сигнал маяка в заброшенной долине.",
    genre: "Post-apocalyptic",
    storytellingStyle: "Atmospheric & Immersive",
    stylePresetKey: "graphic-novel-noir",
    customStyleNotes: "Cold winter ash palette, slate blues and muted charcoal with warm amber lantern highlights.",
    targetDurationMinutes: 3,
    narrationLanguage: "ru",
    defaultVoiceId: "Charon",
    defaultVoiceSpeed: 1.0,
    chapters: [
      {
        id: chapter1Id,
        order: 1,
        title: "Глава 1. Рухнувший пролёт",
        summary: "Кира выходит к замёрзшей реке у Северного моста и спускается в старый диспетчерский бункер за картой переправы.",
        prose:
          "Морозный туман стелился над руслом так низко, что стальные опоры Северного моста казались обломками затонувшего корабля. Кира подняла латунный фонарь: жёлтое пламя едва выхватывало трещины на льду.\n\nВ диспетчерском бункере под береговой насыпью ещё держался запах сырого бетона и старой солярки. Она разложила на ржавом столе выцветшую карту и сверила курс по тяжёлому латунному компасу — перевал за сосновым хребтом оставался единственным проходом.",
      },
      {
        id: chapter2Id,
        order: 2,
        title: "Глава 2. Частота рассвета",
        summary: "Ночью на наблюдательной вышке оживает старый коротковолновый приёмник, указывая путь к уцелевшему поселению на рассвете.",
        prose:
          "К полуночи ветер затих, и в промёрзшей радиорубке на вышке вспыхнула зелёная шкала старого приёмника. Сквозь треск помех пробился ровный, едва слышный тональный импульс — кто-то действительно держал генератор в долине.\n\nКогда пепельные тучи на востоке наконец прорезал холодный золотой рассвет, Кира стояла на каменистом гребне. Внизу, среди заснеженных скал, над деревянной стеной поднимались тонкие струйки дыма из жилых печей.",
      },
    ],
    characters: [
      {
        id: charKiraId,
        name: "Кира Соколова",
        role: "protagonist",
        description: "Бывший инженер-связист северного узла, выносливая и сосредоточенная разведчица.",
        physicalAppearance: "28-year-old woman, athletic lean build, sharp amber eyes, short tousled dark brown hair",
        ageDescription: "28 years old",
        clothing: "Weathered olive-charcoal winter parka with fur-trimmed hood collar, dark thermal trousers, worn leather backpack straps",
        distinctiveFeatures: ["thin pale vertical scar above her left eyebrow", "soot smudge on cheekbone"],
        immutableTraits: ["short tousled dark brown hair", "amber eyes", "thin scar above left eyebrow", "olive-charcoal fur-collared parka"],
        referenceImages: ["/src/assets/images/char_kira_ref_1796267596352.jpg"],
        voiceId: "Kore",
        voiceSpeed: 1.0,
      },
      {
        id: charVolkovId,
        name: "Смотритель Волков",
        role: "supporting",
        description: "Оператор далёкой долинной станции, чей голос звучит лишь в радиоэфире до самого финала.",
        physicalAppearance: "60-year-old gaunt man, grey beard, wire-rimmed glasses, heavy wool greatcoat",
        ageDescription: "60 years old",
        clothing: "Thick grey wool greatcoat and knitted fingerless gloves",
        distinctiveFeatures: ["wire-rimmed spectacles", "weathered hands"],
        immutableTraits: ["grey cropped beard", "wire-rimmed glasses"],
        referenceImages: [],
        voiceId: "Charon",
        voiceSpeed: 0.95,
      },
    ],
    scenes: [
      {
        id: "scene-1",
        order: 1,
        chapterId: chapter1Id,
        title: "Край обрушенного моста",
        location: "Collapsed steel suspension bridge over frozen river",
        locationDetails: "Twisted steel cables, snow-covered concrete deck sloping into cracked river ice, dense mist.",
        presentCharacterIds: [charKiraId],
        mainAction: "Kira stands on the snowy rocky riverbank holding a glowing brass storm lantern, looking across the collapsed bridge.",
        requiredObjects: ["glowing brass storm lantern", "collapsed steel bridge towers", "frozen river with ice cracks"],
        forbiddenElements: ["cars", "modern streetlights", "other people", "sunny blue sky"],
        cameraAngle: "eye-level",
        shotType: "wide",
        composition: "Kira framed in the lower-right foreground facing the ruined bridge towers spanning left to right.",
        lighting: "Cold twilight slate-blue ambient light contrasted with warm amber glow from the brass lantern.",
        mood: "Bleak, quiet tension, solitary determination",
        storyText:
          "Морозный туман стелился над руслом так низко, что стальные опоры Северного моста казались обломками затонувшего корабля.",
        narrationText:
          "Морозный туман стелился над руслом так низко, что стальные опоры Северного моста казались обломками затонувшего корабля. Кира подняла фонарь, вглядываясь в трещины на льду.",
        pauseAfterMs: 350,
        kenBurnsMotion: "push-in",
        zoomPercent: 8,
        transition: "fade-black",
        sfxVolume: 0.35,
        variations: [
          {
            id: "var-s1-starter",
            url: "/src/assets/images/scene_01_bridge_1796267596303.jpg",
            prompt: "Starter graphic novel keyframe: Collapsed Northern Bridge at twilight.",
            negativePrompt: "text, speech bubbles, watermark",
            provider: "studio-starter",
            model: "openmanga-starter-pack",
            createdAt: now,
            status: "approved",
          },
        ],
        approvedVariationId: "var-s1-starter",
        imageStatus: "approved",
        audioStatus: "draft",
      },
      {
        id: "scene-2",
        order: 2,
        chapterId: chapter1Id,
        title: "Карта в диспетчерском бункере",
        location: "Concrete underground shelter bunker",
        locationDetails: "Cracked damp concrete walls, rusted electrical cabinet, metal worktable.",
        presentCharacterIds: [charKiraId],
        mainAction: "Kira leans over the rusted metal table, holding a brass compass while marking a route on a torn paper map.",
        requiredObjects: ["torn paper map", "open brass compass", "two warm amber caged wall lamps"],
        forbiddenElements: ["digital screens", "smartphones", "other survivors", "readable printed words"],
        cameraAngle: "eye-level",
        shotType: "medium",
        composition: "Kira centered at three-quarter angle leaning toward the map table, warm wall lamp to the left.",
        lighting: "Warm amber emergency bulbs cutting through heavy concrete shadows.",
        mood: "Focused, claustrophobic, methodical",
        storyText:
          "В диспетчерском бункере под насыпью она разложила на ржавом столе выцветшую карту и сверила курс по латунному компасу.",
        narrationText:
          "В диспетчерском бункере под береговой насыпью она разложила на ржавом столе выцветшую карту и сверила курс по старому латунному компасу. Перевал оставался единственным выходом.",
        pauseAfterMs: 300,
        kenBurnsMotion: "pan-right",
        zoomPercent: 7,
        transition: "crossfade",
        sfxVolume: 0.35,
        variations: [
          {
            id: "var-s2-starter",
            url: "/src/assets/images/scene_02_bunker_1796267596400.jpg",
            prompt: "Starter graphic novel keyframe: Kira studying map inside concrete bunker.",
            negativePrompt: "text, speech bubbles, watermark",
            provider: "studio-starter",
            model: "openmanga-starter-pack",
            createdAt: now,
            status: "approved",
          },
        ],
        approvedVariationId: "var-s2-starter",
        imageStatus: "approved",
        audioStatus: "draft",
      },
      {
        id: "scene-3",
        order: 3,
        chapterId: chapter2Id,
        title: "Пульс на коротких волнах",
        location: "Abandoned snowy radio watchtower interior",
        locationDetails: "Peeling wooden walls, frosted cracked window overlooking snowy dark pines, wooden desk.",
        presentCharacterIds: [],
        mainAction: "No characters visible; the vintage steel shortwave radio glows softly in the dark watchtower as snow falls outside.",
        requiredObjects: ["vintage steel shortwave radio with emerald dial and glowing vacuum tubes", "tin mug", "coiled headphones", "frosted cracked window"],
        forbiddenElements: ["Kira", "Volkov", "any human figures", "modern laptop", "readable numbers"],
        cameraAngle: "eye-level",
        shotType: "close",
        composition: "Radio receiver angled slightly right on wooden desk beneath frosted window frames.",
        lighting: "Cool moonlight through frost balanced by emerald dial glow and warm amber vacuum tubes.",
        mood: "Eerie anticipation, fragile hope",
        storyText:
          "К полуночи в промёрзшей радиорубке вспыхнула зелёная шкала приёмника, и сквозь треск помех пробился ровный тональный импульс.",
        narrationText:
          "К полуночи ветер затих, и в промёрзшей радиорубке вспыхнула зелёная шкала старого приёмника. Сквозь треск помех пробился ровный, едва слышный тональный импульс маяка.",
        pauseAfterMs: 400,
        kenBurnsMotion: "pull-out",
        zoomPercent: 8,
        transition: "fade-black",
        sfxVolume: 0.35,
        variations: [
          {
            id: "var-s3-starter",
            url: "/src/assets/images/scene_03_signal_1796267597333.jpg",
            prompt: "Starter graphic novel keyframe: Empty snowy radio tower with glowing shortwave receiver.",
            negativePrompt: "people, human, character, text, watermark",
            provider: "studio-starter",
            model: "openmanga-starter-pack",
            createdAt: now,
            status: "approved",
          },
        ],
        approvedVariationId: "var-s3-starter",
        imageStatus: "approved",
        audioStatus: "draft",
      },
      {
        id: "scene-4",
        order: 4,
        chapterId: chapter2Id,
        title: "Дым живой долины",
        location: "Rocky snow ridge overlooking a fortified valley settlement",
        locationDetails: "Jagged snow-dusted cliffs, distant timber palisade settlement with warm fires and rising chimney smoke.",
        presentCharacterIds: [charKiraId],
        mainAction: "Kira stands on the right rocky ridge in silhouette, looking down at the surviving settlement as golden dawn breaks through ash clouds.",
        requiredObjects: ["fortified wooden settlement in snowy valley", "rising smoke plumes", "sunbeams breaking through heavy ash clouds"],
        forbiddenElements: ["modern skyscrapers", "helicopters", "other foreground people"],
        cameraAngle: "eye-level",
        shotType: "extreme-wide",
        composition: "Kira standing on the right cliff edge balancing the illuminated settlement in the lower-left valley.",
        lighting: "Cold pale golden dawn shafts piercing dark grey ash clouds.",
        mood: "Hopeful, vast, hard-won relief",
        storyText:
          "Когда пепельные тучи на востоке прорезал холодный рассвет, внизу, среди заснеженных скал, над жилыми печами поднимались тонкие струйки дыма.",
        narrationText:
          "Когда пепельные тучи на востоке прорезал холодный золотой рассвет, Кира увидела внизу, среди заснеженных скал, деревянные стены и живой дым из печей. Сигнал привёл её домой.",
        pauseAfterMs: 600,
        kenBurnsMotion: "pan-left",
        zoomPercent: 7,
        transition: "fade-black",
        sfxVolume: 0.35,
        variations: [
          {
            id: "var-s4-starter",
            url: "/src/assets/images/scene_04_dawn_1796267598234.jpg",
            prompt: "Starter graphic novel keyframe: Kira overlooking surviving snowy valley settlement at dawn.",
            negativePrompt: "text, watermark, modern buildings",
            provider: "studio-starter",
            model: "openmanga-starter-pack",
            createdAt: now,
            status: "approved",
          },
        ],
        approvedVariationId: "var-s4-starter",
        imageStatus: "approved",
        audioStatus: "draft",
      },
    ],
    videoSettings: {
      aspect: "16:9",
      resolution: 720,
      fps: 24,
      minHoldMs: 3200,
      defaultZoomPercent: 8,
      burnSubtitles: true,
      subtitlePosition: "bottom",
      normalizeAudio: true,
      includeIntro: true,
      introTitle: "Пепел над Северным мостом",
      introSubtitle: "Иллюстрированная история · Глава 1–2",
      introDurationSec: 2.5,
      includeOutro: true,
      outroTitle: "Конец первой части",
      outroSubtitle: "Forge Studio",
      outroDurationSec: 2.5,
      musicVolume: 0.18,
      musicDucking: true,
    },
    exports: [],
    createdAt: now,
    updatedAt: now,
  };
}

export async function ensureDataStore(): Promise<void> {
  await mkdir(PROJECTS_DIR, { recursive: true });
  await mkdir(ASSETS_DIR, { recursive: true });
  await mkdir(EXPORTS_DIR, { recursive: true });
  await mkdir(CACHE_DIR, { recursive: true });
  await mkdir(USER_SETTINGS_DIR, { recursive: true });
  await mkdir(PROFILES_DIR, { recursive: true });
  await mkdir(join(DATA_DIR, "logs"), { recursive: true });

  const existing = await readdir(PROJECTS_DIR);
  if (existing.filter((f) => f.endsWith(".json")).length === 0) {
    const starter = createStarterProject();
    await saveProject(starter);
  }

  // Mark any leftover running/queued jobs from an unexpected restart as interrupted
  const jobs = await listJobs();
  let changed = false;
  for (const job of jobs) {
    if (job.status === "running" || job.status === "queued") {
      job.status = "interrupted";
      job.error = "Server restarted before task finished. Click Retry to resume.";
      job.updatedAt = new Date().toISOString();
      changed = true;
    }
  }
  if (changed) {
    await atomicWriteJson(JOBS_FILE, jobs);
  }
}

export async function listProjects(): Promise<ProjectData[]> {
  await mkdir(PROJECTS_DIR, { recursive: true });
  const files = await readdir(PROJECTS_DIR);
  const items: ProjectData[] = [];
  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    try {
      const raw = await readFile(join(PROJECTS_DIR, file), "utf8");
      items.push(JSON.parse(raw) as ProjectData);
    } catch {
      // Skip corrupted files gracefully
    }
  }
  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function listProjectsForUser(uid: string, isAdmin: boolean): Promise<ProjectData[]> {
  const all = await listProjects();
  if (isAdmin) return all;
  return all.filter((p) => p.ownerId === uid);
}

export async function ensureUserStarterProject(uid: string, email: string): Promise<void> {
  const owned = await listProjectsForUser(uid, false);
  if (owned.length > 0) return;

  const starter = createStarterProject();
  const safePrefix = uid.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12) || "user";
  starter.id = `proj-starter-${safePrefix}`;
  starter.ownerId = uid;
  starter.ownerEmail = email;
  await saveProject(starter);
}

export async function getProject(projectId: string): Promise<ProjectData | null> {
  const path = resolveSafeInside(PROJECTS_DIR, `${projectId}.json`);
  try {
    const raw = await readFile(path, "utf8");
    return JSON.parse(raw) as ProjectData;
  } catch {
    return null;
  }
}

export async function saveProject(project: ProjectData): Promise<ProjectData> {
  const updated: ProjectData = {
    ...project,
    updatedAt: new Date().toISOString(),
  };
  const path = resolveSafeInside(PROJECTS_DIR, `${updated.id}.json`);
  await atomicWriteJson(path, updated);
  return updated;
}

export async function deleteProject(projectId: string): Promise<boolean> {
  const path = resolveSafeInside(PROJECTS_DIR, `${projectId}.json`);
  try {
    await rm(path);
    return true;
  } catch {
    return false;
  }
}

export async function getProviderSettings(uid?: string): Promise<ProviderSettings> {
  let base = { ...DEFAULT_PROVIDER_SETTINGS };
  try {
    const rawGlobal = await readFile(SETTINGS_FILE, "utf8");
    base = { ...base, ...(JSON.parse(rawGlobal) as Partial<ProviderSettings>) };
  } catch {
    // Use defaults
  }

  if (uid) {
    try {
      await mkdir(USER_SETTINGS_DIR, { recursive: true });
      const userPath = resolveSafeInside(USER_SETTINGS_DIR, `${uid}.json`);
      const rawUser = await readFile(userPath, "utf8");
      return { ...base, ...(JSON.parse(rawUser) as Partial<ProviderSettings>) };
    } catch {
      return base;
    }
  }
  return base;
}

export async function saveProviderSettings(next: Partial<ProviderSettings>, uid?: string): Promise<ProviderSettings> {
  const current = await getProviderSettings(uid);
  const merged = { ...current, ...next };
  if (uid) {
    await mkdir(USER_SETTINGS_DIR, { recursive: true });
    const userPath = resolveSafeInside(USER_SETTINGS_DIR, `${uid}.json`);
    await atomicWriteJson(userPath, merged);
    return merged;
  }
  await atomicWriteJson(SETTINGS_FILE, merged);
  return merged;
}

export async function getUserProfileStore(uid: string): Promise<AccountProfile | null> {
  try {
    await mkdir(PROFILES_DIR, { recursive: true });
    const path = resolveSafeInside(PROFILES_DIR, `${uid}.json`);
    const raw = await readFile(path, "utf8");
    return JSON.parse(raw) as AccountProfile;
  } catch {
    return null;
  }
}

export async function saveUserProfileStore(uid: string, profile: AccountProfile): Promise<AccountProfile> {
  await mkdir(PROFILES_DIR, { recursive: true });
  const path = resolveSafeInside(PROFILES_DIR, `${uid}.json`);
  const record: AccountProfile = {
    ...profile,
    uid,
    updatedAt: new Date().toISOString(),
  };
  await atomicWriteJson(path, record);
  return record;
}

export async function listUserProfilesStore(): Promise<AccountProfile[]> {
  try {
    await mkdir(PROFILES_DIR, { recursive: true });
    const files = await readdir(PROFILES_DIR);
    const profiles: AccountProfile[] = [];
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      try {
        const raw = await readFile(join(PROFILES_DIR, file), "utf8");
        profiles.push(JSON.parse(raw) as AccountProfile);
      } catch {
        // Skip malformed profile JSON
      }
    }
    return profiles;
  } catch {
    return [];
  }
}

async function measureDirBytes(dirPath: string): Promise<{ files: number; bytes: number }> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    let files = 0;
    let bytes = 0;
    for (const entry of entries) {
      const fullPath = join(dirPath, entry.name);
      if (entry.isFile()) {
        try {
          const info = await stat(fullPath);
          files += 1;
          bytes += info.size;
        } catch {
          // Ignore disappeared file
        }
      } else if (entry.isDirectory()) {
        const sub = await measureDirBytes(fullPath);
        files += sub.files;
        bytes += sub.bytes;
      }
    }
    return { files, bytes };
  } catch {
    return { files: 0, bytes: 0 };
  }
}

export async function getStorageStats() {
  const [projects, assets, exportsStats, cache] = await Promise.all([
    measureDirBytes(PROJECTS_DIR),
    measureDirBytes(ASSETS_DIR),
    measureDirBytes(EXPORTS_DIR),
    measureDirBytes(CACHE_DIR),
  ]);
  return {
    projectsFiles: projects.files,
    projectsBytes: projects.bytes,
    assetsFiles: assets.files,
    assetsBytes: assets.bytes,
    exportsFiles: exportsStats.files,
    exportsBytes: exportsStats.bytes,
    cacheFiles: cache.files,
    cacheBytes: cache.bytes,
    totalBytes: projects.bytes + assets.bytes + exportsStats.bytes + cache.bytes,
  };
}

export async function getPublicFirebaseInfo(): Promise<{
  projectId: string;
  firestoreDatabaseId: string;
  authDomain: string;
}> {
  try {
    const raw = await readFile(join(ROOT_DIR, "firebase-applet-config.json"), "utf8");
    const parsed = JSON.parse(raw) as {
      projectId?: string;
      firestoreDatabaseId?: string;
      authDomain?: string;
    };
    return {
      projectId: parsed.projectId || "",
      firestoreDatabaseId: parsed.firestoreDatabaseId || "",
      authDomain: parsed.authDomain || "",
    };
  } catch {
    return { projectId: "", firestoreDatabaseId: "", authDomain: "" };
  }
}

export async function listJobs(): Promise<JobRecord[]> {
  try {
    const raw = await readFile(JOBS_FILE, "utf8");
    return JSON.parse(raw) as JobRecord[];
  } catch {
    return [];
  }
}

export async function saveJobs(jobs: JobRecord[]): Promise<void> {
  await atomicWriteJson(JOBS_FILE, jobs.slice(0, 120));
}
