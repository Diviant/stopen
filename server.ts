import "dotenv/config";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import express from "express";
import multer from "multer";
import { z } from "zod";
import {
  compileScenePrompt,
  GEMINI_TTS_VOICES,
  STYLE_PRESETS,
  STORYTELLING_STYLES,
  SUPPORTED_GENRES,
} from "./src/shared/promptCompiler.ts";
import type {
  AdminEndpointSpec,
  AdminOverviewPayload,
  AdminProjectSummary,
  AdminUserSummary,
  ImageProviderKind,
  ImageVariation,
  ProjectData,
  TtsProviderKind,
} from "./src/shared/types.ts";
import {
  generateFullStoryWithGemini,
  polishSceneVisualsWithGemini,
  regenerateChapterWithGemini,
} from "./server/providers/gemini.ts";
import { checkImageProvidersHealth, generateSceneImage } from "./server/providers/image.ts";
import { checkTtsProvidersHealth, synthesizeNarrationAudio } from "./server/providers/tts.ts";
import { processNarrationWav, renderProjectVideo } from "./server/services/ffmpeg.ts";
import { getJob, retryTrackedJob, runTrackedJob, startBackgroundTrackedJob } from "./server/services/jobs.ts";
import { readApiLogs } from "./server/services/logger.ts";
import { ADMIN_EMAIL, canAccessProject, requireAdmin, requireAuth } from "./server/middleware/auth.ts";
import {
  ASSETS_DIR,
  deleteProject,
  ensureDataStore,
  ensureUserStarterProject,
  EXPORTS_DIR,
  getProject,
  getProviderSettings,
  getPublicFirebaseInfo,
  getStorageStats,
  getUserProfileStore,
  listJobs,
  listProjects,
  listProjectsForUser,
  listUserProfilesStore,
  resolveSafeInside,
  ROOT_DIR,
  saveProject,
  saveProviderSettings,
  saveUserProfileStore,
} from "./server/store.ts";

const app = express();
app.use(express.json({ limit: "20mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

// Serve stored assets, rendered MP4/SRT exports, and starter illustrations
app.use("/data/assets", express.static(ASSETS_DIR));
app.use("/data/exports", express.static(EXPORTS_DIR));
app.use("/src/assets/images", express.static(resolve(ROOT_DIR, "src", "assets", "images")));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, geminiConfigured: Boolean(process.env.GEMINI_API_KEY) });
});

// Require verified Firebase ID token for all Studio API routes below
app.use("/api", requireAuth);

const AccountProfileInput = z.object({
  displayName: z.string().trim().min(1).max(80),
  photoURL: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) => {
        if (!val) return true;
        try {
          const u = new URL(val);
          return u.protocol === "https:" || u.protocol === "http:";
        } catch {
          return false;
        }
      },
      { message: "Invalid avatar URL" },
    )
    .default(""),
  bio: z.string().trim().max(500).default(""),
  studioName: z.string().trim().max(100).default(""),
  preferredLanguage: z.enum(["ru", "en"]).default("ru"),
  defaultNarrationLanguage: z.enum(["ru", "en"]).default("ru"),
  defaultVoiceId: z.string().trim().min(1).max(40).default("Charon"),
});

app.get("/api/account/profile", async (req, res) => {
  const user = req.authUser!;
  const existing = await getUserProfileStore(user.uid);
  const role: "user" | "admin" = user.isAdmin ? "admin" : "user";
  res.json(
    existing
      ? { ...existing, uid: user.uid, email: user.email || existing.email, role }
      : {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName || "Author",
          photoURL: user.photoURL || "",
          bio: "",
          studioName: "",
          preferredLanguage: "ru",
          defaultNarrationLanguage: "ru",
          defaultVoiceId: "Charon",
          role,
        },
  );
});

app.put("/api/account/profile", async (req, res) => {
  try {
    const user = req.authUser!;
    const parsed = AccountProfileInput.parse(req.body ?? {});
    const saved = await saveUserProfileStore(user.uid, {
      uid: user.uid,
      email: user.email,
      displayName: parsed.displayName,
      photoURL: parsed.photoURL,
      bio: parsed.bio,
      studioName: parsed.studioName,
      preferredLanguage: parsed.preferredLanguage,
      defaultNarrationLanguage: parsed.defaultNarrationLanguage,
      defaultVoiceId: parsed.defaultVoiceId,
      role: user.isAdmin ? "admin" : "user",
    });
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/bootstrap", async (req, res) => {
  try {
    const user = req.authUser!;
    if (!user.isAdmin) {
      await ensureUserStarterProject(user.uid, user.email);
    }
    const [projects, settings, allJobs, allLogs] = await Promise.all([
      listProjectsForUser(user.uid, user.isAdmin),
      getProviderSettings(user.uid),
      listJobs(),
      user.isAdmin ? readApiLogs(80) : Promise.resolve([]),
    ]);
    const ownedIds = new Set(projects.map((p) => p.id));
    const jobs = user.isAdmin ? allJobs : allJobs.filter((j) => ownedIds.has(j.projectId));
    const [imageHealth, ttsHealth] = await Promise.all([
      checkImageProvidersHealth(settings),
      checkTtsProvidersHealth(settings),
    ]);
    res.json({
      projects,
      settings,
      jobs,
      logs: allLogs,
      health: {
        geminiText: Boolean(process.env.GEMINI_API_KEY),
        image: imageHealth,
        tts: ttsHealth,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/providers/health", async (req, res) => {
  try {
    const settings = await getProviderSettings(req.authUser!.uid);
    const [image, tts] = await Promise.all([checkImageProvidersHealth(settings), checkTtsProvidersHealth(settings)]);
    res.json({ geminiText: Boolean(process.env.GEMINI_API_KEY), image, tts });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/settings", async (req, res) => {
  res.json(await getProviderSettings(req.authUser!.uid));
});

app.put("/api/settings", async (req, res) => {
  try {
    const saved = await saveProviderSettings(req.body ?? {}, req.authUser!.uid);
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/jobs", async (req, res) => {
  const user = req.authUser!;
  const allJobs = await listJobs();
  if (user.isAdmin) return res.json(allJobs);
  const owned = new Set((await listProjectsForUser(user.uid, false)).map((p) => p.id));
  res.json(allJobs.filter((j) => owned.has(j.projectId)));
});

app.get("/api/jobs/:jobId", async (req, res) => {
  const user = req.authUser!;
  const job = await getJob(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Job not found" });
  if (!user.isAdmin) {
    const project = await getProject(job.projectId);
    if (project && !canAccessProject(project, user)) {
      return res.status(403).json({ error: "Forbidden" });
    }
  }
  res.json(job);
});

app.post("/api/jobs/:jobId/retry", async (req, res) => {
  try {
    const user = req.authUser!;
    const existing = await getJob(req.params.jobId);
    if (!existing) return res.status(404).json({ error: "Job not found" });
    if (!user.isAdmin) {
      const project = await getProject(existing.projectId);
      if (!project || !canAccessProject(project, user)) {
        return res.status(403).json({ error: "Forbidden" });
      }
    }
    const job = await retryTrackedJob(req.params.jobId);
    res.json(job);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/logs", requireAdmin, async (_req, res) => {
  res.json(await readApiLogs(120));
});

const API_CATALOG: AdminEndpointSpec[] = [
  { method: "GET", path: "/api/health", access: "public", category: "system", description: { ru: "Проверка доступности сервера и ключа Gemini", en: "Server health and Gemini key readiness" } },
  { method: "GET", path: "/api/bootstrap", access: "auth", category: "system", description: { ru: "Начальная загрузка проектов, настроек, задач и здоровья провайдеров", en: "Workspace bootstrap data for projects, settings, jobs, and provider health" } },
  { method: "GET", path: "/api/account/profile", access: "auth", category: "account", description: { ru: "Профиль текущего пользователя и серверная роль", en: "Current authenticated profile and resolved server role" } },
  { method: "PUT", path: "/api/account/profile", access: "auth", category: "account", description: { ru: "Обновление профиля и настроек озвучки личного кабинета", en: "Update personal cabinet profile and narration defaults" } },
  { method: "GET", path: "/api/providers/health", access: "auth", category: "ai", description: { ru: "Живая проверка Gemini, ComfyUI, A1111, HF, Piper и Kokoro", en: "Live health check for Gemini, image providers, and TTS engines" } },
  { method: "GET", path: "/api/settings", access: "auth", category: "system", description: { ru: "Получение пользовательских URL и моделей генерации", en: "Fetch user provider URLs and model settings" } },
  { method: "PUT", path: "/api/settings", access: "auth", category: "system", description: { ru: "Сохранение настроек локальных и облачных AI-провайдеров", en: "Save AI image and TTS provider configuration" } },
  { method: "GET", path: "/api/projects", access: "auth", category: "projects", description: { ru: "Список проектов пользователя (или все проекты для админа)", en: "List user projects (all projects for admin)" } },
  { method: "GET", path: "/api/projects/:id", access: "auth", category: "projects", description: { ru: "Детальная загрузка проекта по ID", en: "Fetch full project JSON by ID" } },
  { method: "POST", path: "/api/projects", access: "auth", category: "projects", description: { ru: "Создание пустого или импортированного проекта", en: "Create blank or imported story project" } },
  { method: "PUT", path: "/api/projects/:id", access: "auth", category: "projects", description: { ru: "Сохранение глав, персонажей, сцен и настроек видео", en: "Persist chapters, characters, scenes, and video settings" } },
  { method: "DELETE", path: "/api/projects/:id", access: "auth", category: "projects", description: { ru: "Удаление проекта", en: "Delete project by ID" } },
  { method: "POST", path: "/api/projects/:id/duplicate", access: "auth", category: "projects", description: { ru: "Дублирование существующего проекта", en: "Duplicate an existing project" } },
  { method: "POST", path: "/api/projects/generate", access: "auth", category: "ai", description: { ru: "AI-генерация полной истории, персонажей и раскадровки через Gemini", en: "Generate complete story, characters, and storyboard via Gemini" } },
  { method: "POST", path: "/api/projects/:id/chapters/:chapterId/regenerate", access: "auth", category: "ai", description: { ru: "Перегенерация выбранной главы без сброса одобренных кадров", en: "Rewrite single chapter without overwriting approved art" } },
  { method: "POST", path: "/api/projects/:id/scenes/:sceneId/polish", access: "auth", category: "ai", description: { ru: "AI-полировка визуальной композиции и освещения сцены", en: "Refine scene framing, composition, and lighting via Gemini" } },
  { method: "POST", path: "/api/projects/:id/scenes/:sceneId/generate-image", access: "auth", category: "ai", description: { ru: "Генерация иллюстраций сцены (ComfyUI / A1111 / HF / OpenAI-compat)", en: "Generate scene artwork variations with active image provider" } },
  { method: "POST", path: "/api/projects/:id/scenes/:sceneId/approve-image", access: "auth", category: "projects", description: { ru: "Утверждение выбранной иллюстрации для видеомонтажа", en: "Approve and lock chosen variation for video assembly" } },
  { method: "POST", path: "/api/projects/:id/scenes/:sceneId/generate-audio", access: "auth", category: "ai", description: { ru: "Синтез озвучки сцены (Gemini TTS / Piper / Kokoro)", en: "Synthesize single-scene voiceover audio" } },
  { method: "POST", path: "/api/projects/:id/generate-all-audio", access: "auth", category: "ai", description: { ru: "Пакетный синтез озвучки для всех недостающих сцен", en: "Batch synthesize missing scene narrations" } },
  { method: "POST", path: "/api/projects/:id/render-video", access: "auth", category: "media", description: { ru: "Сборка финального YouTube MP4 и субтитров SRT через FFmpeg", en: "Render final H.264 MP4 and SRT subtitles via FFmpeg" } },
  { method: "POST", path: "/api/upload", access: "auth", category: "media", description: { ru: "Загрузка портретов персонажей, иллюстраций, музыки и SFX", en: "Upload character references, custom frames, music beds, and SFX" } },
  { method: "GET", path: "/api/jobs", access: "auth", category: "jobs", description: { ru: "Список фоновых задач генерации и рендера", en: "List background generation and rendering jobs" } },
  { method: "GET", path: "/api/jobs/:jobId", access: "auth", category: "jobs", description: { ru: "Статус и прогресс конкретной фоновой задачи", en: "Inspect single job progress and status" } },
  { method: "POST", path: "/api/jobs/:jobId/retry", access: "auth", category: "jobs", description: { ru: "Повторный запуск прерванной задачи", en: "Retry interrupted or failed background job" } },
  { method: "GET", path: "/api/logs", access: "admin", category: "admin", description: { ru: "Журнал вызовов внешних AI-провайдеров (только администратор)", en: "External AI provider request telemetry logs (admin only)" } },
  { method: "GET", path: "/api/admin/overview", access: "admin", category: "admin", description: { ru: "Сводка админ-панели: все API, диагностика сервера, проекты, пользователи и хранилище", en: "Admin console payload: all APIs, system diagnostics, projects, users, and storage" } },
];

async function checkFfmpegVersion(): Promise<{ ok: boolean; version: string }> {
  return new Promise((resolveFn) => {
    const child = spawn("ffmpeg", ["-version"], { shell: false });
    let out = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolveFn({ ok: false, version: "timeout" });
    }, 2000);
    child.stdout.on("data", (chunk) => {
      out += String(chunk);
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolveFn({ ok: false, version: "not installed" });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const firstLine = out.split("\n")[0]?.trim() || "";
      resolveFn({ ok: code === 0, version: firstLine || (code === 0 ? "available" : "unavailable") });
    });
  });
}

app.get("/api/admin/overview", requireAdmin, async (req, res) => {
  try {
    const adminUser = req.authUser!;
    const [allProjects, allProfiles, settings, jobs, logs, storage, firebase, ffmpeg] = await Promise.all([
      listProjects(),
      listUserProfilesStore(),
      getProviderSettings(adminUser.uid),
      listJobs(),
      readApiLogs(120),
      getStorageStats(),
      getPublicFirebaseInfo(),
      checkFfmpegVersion(),
    ]);

    const [imageHealth, ttsHealth] = await Promise.all([
      checkImageProvidersHealth(settings),
      checkTtsProvidersHealth(settings),
    ]);

    const projectSummaries: AdminProjectSummary[] = allProjects.map((p) => ({
      id: p.id,
      title: p.title,
      genre: p.genre,
      storytellingStyle: p.storytellingStyle,
      stylePresetKey: p.stylePresetKey,
      narrationLanguage: p.narrationLanguage,
      targetDurationMinutes: p.targetDurationMinutes,
      ownerId: p.ownerId || "shared",
      ownerEmail: p.ownerEmail || "starter@forge.studio",
      chaptersCount: p.chapters.length,
      charactersCount: p.characters.length,
      scenesCount: p.scenes.length,
      approvedImagesCount: p.scenes.filter((s) => s.imageStatus === "approved").length,
      voicedScenesCount: p.scenes.filter((s) => Boolean(s.audioUrl)).length,
      exportsCount: p.exports.length,
      totalExportBytes: p.exports.reduce((sum, e) => sum + (e.fileSizeBytes || 0), 0),
      totalAudioDurationMs: p.scenes.reduce((sum, s) => sum + (s.audioDurationMs || 0), 0),
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));

    const userMap = new Map<string, AdminUserSummary>();
    for (const prof of allProfiles) {
      userMap.set(prof.uid, {
        uid: prof.uid,
        email: prof.email,
        displayName: prof.displayName,
        studioName: prof.studioName || "",
        role: prof.email.toLowerCase() === ADMIN_EMAIL ? "admin" : prof.role,
        preferredLanguage: prof.preferredLanguage,
        projectsCount: 0,
        exportsCount: 0,
        updatedAt: prof.updatedAt,
      });
    }
    for (const proj of projectSummaries) {
      if (proj.ownerId && proj.ownerId !== "shared") {
        const existing = userMap.get(proj.ownerId);
        if (existing) {
          existing.projectsCount += 1;
          existing.exportsCount += proj.exportsCount;
        } else {
          userMap.set(proj.ownerId, {
            uid: proj.ownerId,
            email: proj.ownerEmail,
            displayName: proj.ownerEmail.split("@")[0] || proj.ownerId,
            studioName: "",
            role: proj.ownerEmail.toLowerCase() === ADMIN_EMAIL ? "admin" : "user",
            preferredLanguage: proj.narrationLanguage,
            projectsCount: 1,
            exportsCount: proj.exportsCount,
            updatedAt: proj.updatedAt,
          });
        }
      }
    }
    const users = Array.from(userMap.values()).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));

    const payload: AdminOverviewPayload = {
      generatedAt: new Date().toISOString(),
      adminEmail: ADMIN_EMAIL,
      studio: {
        name: "Forge Studio",
        channelPresets: ["Forge Studio", "RelaxingSleep Music"],
        supportedGenresCount: SUPPORTED_GENRES.length,
        stylePresetsCount: STYLE_PRESETS.length,
        ttsVoicesCount: GEMINI_TTS_VOICES.length,
      },
      runtime: {
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        uptimeSec: Math.round(process.uptime()),
        port: Number(process.env.PORT || 3000),
        environment: process.env.NODE_ENV || "development",
        ffmpegOk: ffmpeg.ok,
        ffmpegVersion: ffmpeg.version,
      },
      firebase,
      storage,
      totals: {
        projects: projectSummaries.length,
        chapters: projectSummaries.reduce((sum, p) => sum + p.chaptersCount, 0),
        characters: projectSummaries.reduce((sum, p) => sum + p.charactersCount, 0),
        scenes: projectSummaries.reduce((sum, p) => sum + p.scenesCount, 0),
        approvedImages: projectSummaries.reduce((sum, p) => sum + p.approvedImagesCount, 0),
        voicedScenes: projectSummaries.reduce((sum, p) => sum + p.voicedScenesCount, 0),
        exports: projectSummaries.reduce((sum, p) => sum + p.exportsCount, 0),
        exportBytes: projectSummaries.reduce((sum, p) => sum + p.totalExportBytes, 0),
        users: users.length,
        jobs: jobs.length,
        logs: logs.length,
      },
      envFlags: [
        { key: "GEMINI_API_KEY", configured: Boolean(process.env.GEMINI_API_KEY), kind: "secret", displayValue: process.env.GEMINI_API_KEY ? "Configured (hidden)" : "Not set" },
        { key: "HF_TOKEN", configured: Boolean(process.env.HF_TOKEN), kind: "secret", displayValue: process.env.HF_TOKEN ? "Configured (hidden)" : "Not set" },
        { key: "COMFYUI_URL", configured: Boolean(settings.comfyuiUrl), kind: "url", displayValue: settings.comfyuiUrl || "Not set" },
        { key: "SD_WEBUI_URL", configured: Boolean(settings.a1111Url), kind: "url", displayValue: settings.a1111Url || "Not set" },
        { key: "OPENAI_COMPAT_IMAGE_URL", configured: Boolean(settings.openaiCompatUrl), kind: "url", displayValue: settings.openaiCompatUrl || "Not set" },
        { key: "PIPER_TTS_URL", configured: Boolean(settings.piperUrl), kind: "url", displayValue: settings.piperUrl || "Not set" },
        { key: "KOKORO_URL", configured: Boolean(settings.kokoroUrl), kind: "url", displayValue: settings.kokoroUrl || "Not set" },
        { key: "APP_URL", configured: Boolean(process.env.APP_URL), kind: "config", displayValue: process.env.APP_URL || "Local / Proxy" },
        { key: "DATA_DIR", configured: true, kind: "config", displayValue: process.env.DATA_DIR || "./data" },
      ],
      apiCatalog: API_CATALOG,
      providersHealth: {
        geminiText: Boolean(process.env.GEMINI_API_KEY),
        image: imageHealth,
        tts: ttsHealth,
        activeImageProvider: settings.activeImageProvider,
        activeTtsProvider: settings.activeTtsProvider,
      },
      projects: projectSummaries,
      users,
      jobs: jobs.slice(0, 60),
      logs,
    };

    void STORYTELLING_STYLES;
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// --- Projects CRUD ---

app.get("/api/projects", async (req, res) => {
  const user = req.authUser!;
  res.json(await listProjectsForUser(user.uid, user.isAdmin));
});

app.get("/api/projects/:id", async (req, res) => {
  const project = await getProject(req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  if (!canAccessProject(project, req.authUser!)) return res.status(403).json({ error: "Forbidden" });
  res.json(project);
});

app.post("/api/projects", async (req, res) => {
  try {
    const user = req.authUser!;
    const body = req.body as Partial<ProjectData>;
    const now = new Date().toISOString();
    const candidateId = body.id?.trim() || `proj-${Date.now()}`;
    const collision = await getProject(candidateId);
    const id = collision && !canAccessProject(collision, user) ? `proj-${Date.now()}` : candidateId;
    const project: ProjectData = {
      id,
      ownerId: user.uid,
      ownerEmail: user.email,
      title: body.title?.trim() || "Untitled Story Project",
      premise: body.premise?.trim() || "",
      genre: body.genre || "Post-apocalyptic",
      storytellingStyle: body.storytellingStyle || "Atmospheric & Immersive",
      stylePresetKey: body.stylePresetKey || "graphic-novel-noir",
      customStyleNotes: body.customStyleNotes || "",
      targetDurationMinutes: body.targetDurationMinutes || 3,
      narrationLanguage: body.narrationLanguage || "ru",
      defaultVoiceId: body.defaultVoiceId || "Charon",
      defaultVoiceSpeed: body.defaultVoiceSpeed || 1.0,
      chapters: body.chapters || [],
      characters: body.characters || [],
      scenes: body.scenes || [],
      videoSettings: body.videoSettings || {
        aspect: "16:9",
        resolution: 720,
        fps: 24,
        minHoldMs: 3200,
        defaultZoomPercent: 8,
        burnSubtitles: true,
        subtitlePosition: "bottom",
        normalizeAudio: true,
        includeIntro: true,
        introTitle: body.title?.trim() || "Untitled Story",
        introSubtitle: body.genre || "Story",
        introDurationSec: 2.5,
        includeOutro: true,
        outroTitle: "Fin",
        outroSubtitle: "Forge Studio",
        outroDurationSec: 2.5,
        musicVolume: 0.18,
        musicDucking: true,
      },
      exports: body.exports || [],
      createdAt: body.createdAt || now,
      updatedAt: now,
    };
    const saved = await saveProject(project);
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.put("/api/projects/:id", async (req, res) => {
  try {
    const user = req.authUser!;
    const existing = await getProject(req.params.id);
    if (!existing) return res.status(404).json({ error: "Project not found" });
    if (!canAccessProject(existing, user)) return res.status(403).json({ error: "Forbidden" });
    const merged: ProjectData = {
      ...existing,
      ...(req.body as Partial<ProjectData>),
      id: existing.id,
      ownerId: existing.ownerId ?? user.uid,
      ownerEmail: existing.ownerEmail ?? user.email,
      createdAt: existing.createdAt,
    };
    const saved = await saveProject(merged);
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.delete("/api/projects/:id", async (req, res) => {
  const existing = await getProject(req.params.id);
  if (!existing) return res.status(404).json({ error: "Project not found" });
  if (!canAccessProject(existing, req.authUser!)) return res.status(403).json({ error: "Forbidden" });
  const ok = await deleteProject(req.params.id);
  if (!ok) return res.status(404).json({ error: "Project not found" });
  res.json({ ok: true });
});

app.post("/api/projects/:id/duplicate", async (req, res) => {
  const user = req.authUser!;
  const existing = await getProject(req.params.id);
  if (!existing) return res.status(404).json({ error: "Project not found" });
  if (!canAccessProject(existing, user)) return res.status(403).json({ error: "Forbidden" });
  const now = new Date().toISOString();
  const copy: ProjectData = {
    ...structuredClone(existing),
    id: `proj-${Date.now()}`,
    ownerId: user.uid,
    ownerEmail: user.email,
    title: `${existing.title} (Copy)`,
    exports: [],
    createdAt: now,
    updatedAt: now,
  };
  const saved = await saveProject(copy);
  res.status(201).json(saved);
});

// --- AI Story & Chapter Generation ---

const GenerateStoryInput = z.object({
  titleOrIdea: z.string().min(3).max(2000),
  genre: z.string().min(1),
  storytellingStyle: z.string().min(1),
  stylePresetKey: z.string().default("graphic-novel-noir"),
  customStyleNotes: z.string().default(""),
  targetDurationMinutes: z.number().min(1).max(20).default(3),
  narrationLanguage: z.enum(["ru", "en"]).default("ru"),
  defaultVoiceId: z.string().default("Charon"),
  aspect: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
});

app.post("/api/projects/generate", async (req, res) => {
  try {
    const user = req.authUser!;
    const input = GenerateStoryInput.parse(req.body);
    const projectId = `proj-${Date.now()}`;
    let createdProject: ProjectData | null = null;
    const isAsync = req.query.async === "1";

    const jobParams = {
      projectId,
      kind: "story" as const,
      label: `Generate story: ${input.titleOrIdea.slice(0, 40)}`,
      dedupeKey: `story:${user.uid}:${input.titleOrIdea.slice(0, 80)}`,
    };

    const execute = async (setProgress: (p: number) => Promise<void>) => {
      await setProgress(25);
      const bundle = await generateFullStoryWithGemini({
        titleOrIdea: input.titleOrIdea,
        genre: input.genre,
        storytellingStyle: input.storytellingStyle,
        targetDurationMinutes: input.targetDurationMinutes,
        narrationLanguage: input.narrationLanguage,
      });
      await setProgress(85);
      const now = new Date().toISOString();
      const project: ProjectData = {
        id: projectId,
        ownerId: user.uid,
        ownerEmail: user.email,
        title: bundle.title,
        premise: bundle.premise,
        genre: input.genre,
        storytellingStyle: input.storytellingStyle,
        stylePresetKey: input.stylePresetKey,
        customStyleNotes: input.customStyleNotes,
        targetDurationMinutes: input.targetDurationMinutes,
        narrationLanguage: input.narrationLanguage,
        defaultVoiceId: input.defaultVoiceId,
        defaultVoiceSpeed: 1.0,
        chapters: bundle.chapters,
        characters: bundle.characters,
        scenes: bundle.scenes,
        videoSettings: {
          aspect: input.aspect,
          resolution: 720,
          fps: 24,
          minHoldMs: 3200,
          defaultZoomPercent: 8,
          burnSubtitles: true,
          subtitlePosition: "bottom",
          normalizeAudio: true,
          includeIntro: true,
          introTitle: bundle.title,
          introSubtitle: `${input.genre} · ${input.storytellingStyle}`,
          introDurationSec: 2.5,
          includeOutro: true,
          outroTitle: input.narrationLanguage === "ru" ? "Конец истории" : "The End",
          outroSubtitle: "Forge Studio",
          outroDurationSec: 2.5,
          musicVolume: 0.18,
          musicDucking: true,
        },
        exports: [],
        createdAt: now,
        updatedAt: now,
      };
      createdProject = await saveProject(project);
    };

    if (isAsync) {
      const job = await startBackgroundTrackedJob(jobParams, execute);
      return res.status(202).json({ jobId: job.id, projectId: job.projectId });
    }

    await runTrackedJob(jobParams, execute);
    res.status(201).json(createdProject);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/projects/:id/chapters/:chapterId/regenerate", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    if (!canAccessProject(project, req.authUser!)) return res.status(403).json({ error: "Forbidden" });
    const direction = String(req.body?.direction ?? "");
    const isAsync = req.query.async === "1";

    let updatedProject = project;
    const jobParams = {
      projectId: project.id,
      kind: "chapter" as const,
      label: `Regenerate chapter ${req.params.chapterId}`,
      dedupeKey: `chapter:${project.id}:${req.params.chapterId}`,
    };

    const execute = async (setProgress: (p: number) => Promise<void>) => {
      await setProgress(30);
      const result = await regenerateChapterWithGemini(project, req.params.chapterId, direction);
      await setProgress(85);
      const latest = (await getProject(project.id)) ?? project;
      const nextChapters = latest.chapters.map((c) =>
        c.id === req.params.chapterId
          ? { ...c, title: result.title, summary: result.summary, prose: result.prose }
          : c,
      );
      const nextScenes = latest.scenes.map((sc) => {
        if (sc.chapterId !== req.params.chapterId) return sc;
        const match = result.updatedScenes.find((u) => u.sceneId === sc.id);
        if (!match) return sc;
        const narrationChanged = match.narrationText !== sc.narrationText;
        return {
          ...sc,
          title: match.title,
          mainAction: match.mainAction,
          location: match.location,
          mood: match.mood || sc.mood,
          narrationText: match.narrationText,
          storyText: match.narrationText,
          audioStatus: narrationChanged && sc.audioStatus !== "approved" ? ("draft" as const) : sc.audioStatus,
        };
      });
      updatedProject = await saveProject({ ...latest, chapters: nextChapters, scenes: nextScenes });
    };

    if (isAsync) {
      const job = await startBackgroundTrackedJob(jobParams, execute);
      return res.status(202).json({ jobId: job.id, projectId: project.id });
    }

    await runTrackedJob(jobParams, execute);
    res.json(updatedProject);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/projects/:id/scenes/:sceneId/polish", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    if (!canAccessProject(project, req.authUser!)) return res.status(403).json({ error: "Forbidden" });
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) return res.status(404).json({ error: "Scene not found" });

    const refined = await polishSceneVisualsWithGemini(project, scene);
    const nextScenes = project.scenes.map((s) =>
      s.id === scene.id
        ? {
            ...s,
            mainAction: refined.mainAction,
            composition: refined.composition,
            lighting: refined.lighting,
            requiredObjects: refined.requiredObjects,
            forbiddenElements: refined.forbiddenElements,
          }
        : s,
    );
    const saved = await saveProject({ ...project, scenes: nextScenes });
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// --- Image Generation & Approval ---

app.post("/api/projects/:id/scenes/:sceneId/generate-image", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    if (!canAccessProject(project, req.authUser!)) return res.status(403).json({ error: "Forbidden" });
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) return res.status(404).json({ error: "Scene not found" });

    const forceOverwrite = Boolean(req.body?.forceOverwrite);
    const count = Math.max(1, Math.min(3, Number(req.body?.count ?? 1)));
    const providerOverride = req.body?.provider as ImageProviderKind | undefined;

    if (scene.imageStatus === "approved" && !forceOverwrite) {
      return res.status(409).json({
        error: "This scene has an approved illustration. Confirm replacement (forceOverwrite) to add new variations.",
      });
    }

    const compiled = compileScenePrompt(project, scene);
    const prompt = scene.promptOverride?.trim() || compiled.fullPrompt;
    const negativePrompt = scene.negativePromptOverride?.trim() || compiled.negativePrompt;
    const settings = await getProviderSettings(req.authUser!.uid);

    let updatedProject = project;
    await runTrackedJob(
      {
        projectId: project.id,
        sceneId: scene.id,
        kind: "image",
        label: `Generate ${count} image(s) for Scene ${scene.order}`,
        dedupeKey: `img:${project.id}:${scene.id}`,
      },
      async () => {
        const newVariations: ImageVariation[] = [];
        for (let i = 0; i < count; i++) {
          const img = await generateSceneImage(
            settings,
            {
              prompt,
              negativePrompt,
              aspect: project.videoSettings.aspect,
              referenceImageUrls: compiled.referenceImagePaths,
            },
            providerOverride,
          );
          const ext = img.mime.includes("png") ? ".png" : ".jpg";
          const filename = `scene_${project.id}_${scene.id}_${Date.now()}_${i}${ext}`;
          const targetPath = resolveSafeInside(ASSETS_DIR, filename);
          await writeFile(targetPath, img.bytes);
          newVariations.push({
            id: `var-${crypto.randomUUID().slice(0, 8)}`,
            url: `/data/assets/${filename}`,
            prompt,
            negativePrompt,
            provider: img.provider,
            model: img.model,
            seed: img.seed,
            createdAt: new Date().toISOString(),
            status: "generated",
          });
        }

        const nextScenes = project.scenes.map((s) => {
          if (s.id !== scene.id) return s;
          return {
            ...s,
            variations: [...newVariations, ...s.variations],
            imageStatus: s.approvedVariationId ? ("approved" as const) : ("generated" as const),
            imageError: undefined,
          };
        });
        updatedProject = await saveProject({ ...project, scenes: nextScenes });
      },
    );

    res.json(updatedProject);
  } catch (err) {
    // Persist failed image status cleanly
    const existing = await getProject(req.params.id);
    if (existing) {
      const msg = err instanceof Error ? err.message : String(err);
      await saveProject({
        ...existing,
        scenes: existing.scenes.map((s) =>
          s.id === req.params.sceneId && s.imageStatus !== "approved"
            ? { ...s, imageStatus: "failed", imageError: msg }
            : s,
        ),
      });
    }
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/projects/:id/scenes/:sceneId/approve-image", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    if (!canAccessProject(project, req.authUser!)) return res.status(403).json({ error: "Forbidden" });
    const variationId = String(req.body?.variationId ?? "");
    const nextScenes = project.scenes.map((s) => {
      if (s.id !== req.params.sceneId) return s;
      const found = s.variations.find((v) => v.id === variationId);
      if (!found) throw new Error("Variation not found");
      return {
        ...s,
        approvedVariationId: variationId,
        imageStatus: "approved" as const,
        imageError: undefined,
        variations: s.variations.map((v) => ({
          ...v,
          status: v.id === variationId ? ("approved" as const) : v.status === "approved" ? ("generated" as const) : v.status,
        })),
      };
    });
    const saved = await saveProject({ ...project, scenes: nextScenes });
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// --- Audio / Russian Narration Synthesis (Independent from Images) ---

app.post("/api/projects/:id/scenes/:sceneId/generate-audio", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    if (!canAccessProject(project, req.authUser!)) return res.status(403).json({ error: "Forbidden" });
    const scene = project.scenes.find((s) => s.id === req.params.sceneId);
    if (!scene) return res.status(404).json({ error: "Scene not found" });

    const forceOverwrite = Boolean(req.body?.forceOverwrite);
    if (scene.audioStatus === "approved" && !forceOverwrite) {
      return res.status(409).json({
        error: "Scene narration is approved. Confirm overwrite to regenerate audio.",
      });
    }

    const voiceId = String(req.body?.voiceId ?? scene.audioVoice ?? project.defaultVoiceId ?? "Charon");
    const speed = Number(req.body?.speed ?? scene.audioSpeed ?? project.defaultVoiceSpeed ?? 1.0);
    const providerOverride = req.body?.provider as TtsProviderKind | undefined;
    const settings = await getProviderSettings(req.authUser!.uid);

    let updatedProject = project;
    await runTrackedJob(
      {
        projectId: project.id,
        sceneId: scene.id,
        kind: "audio",
        label: `Synthesize narration for Scene ${scene.order}`,
        dedupeKey: `audio:${project.id}:${scene.id}`,
      },
      async () => {
        const raw = await synthesizeNarrationAudio(
          settings,
          {
            text: scene.narrationText,
            voiceId,
            language: project.narrationLanguage,
            mood: scene.mood,
          },
          providerOverride,
        );
        const processed = await processNarrationWav(raw.wavBuffer, speed);
        const filename = `audio_${project.id}_${scene.id}_${Date.now()}.wav`;
        const targetPath = resolveSafeInside(ASSETS_DIR, filename);
        await writeFile(targetPath, processed.wavBuffer);

        const nextScenes = project.scenes.map((s) =>
          s.id === scene.id
            ? {
                ...s,
                audioUrl: `/data/assets/${filename}`,
                audioDurationMs: processed.durationMs,
                audioVoice: voiceId,
                audioSpeed: speed,
                audioProvider: raw.provider,
                audioStatus: "generated" as const,
                audioError: undefined,
              }
            : s,
        );
        updatedProject = await saveProject({ ...project, scenes: nextScenes });
      },
    );

    res.json(updatedProject);
  } catch (err) {
    const existing = await getProject(req.params.id);
    if (existing) {
      const msg = err instanceof Error ? err.message : String(err);
      await saveProject({
        ...existing,
        scenes: existing.scenes.map((s) =>
          s.id === req.params.sceneId && s.audioStatus !== "approved"
            ? { ...s, audioStatus: "failed", audioError: msg }
            : s,
        ),
      });
    }
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/projects/:id/generate-all-audio", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    if (!canAccessProject(project, req.authUser!)) return res.status(403).json({ error: "Forbidden" });
    const onlyMissing = req.body?.onlyMissing !== false;
    const settings = await getProviderSettings(req.authUser!.uid);
    const isAsync = req.query.async === "1";

    let current = project;
    const jobParams = {
      projectId: project.id,
      kind: "audio" as const,
      label: `Synthesize all scenes (${project.narrationLanguage.toUpperCase()})`,
      dedupeKey: `audio-all:${project.id}`,
    };

    const execute = async (setProgress: (p: number) => Promise<void>) => {
      const ordered = [...current.scenes].sort((a, b) => a.order - b.order);
      for (let i = 0; i < ordered.length; i++) {
        const sc = ordered[i];
        await setProgress(10 + ((i + 1) / Math.max(1, ordered.length)) * 85);
        if (sc.audioStatus === "approved") continue;
        if (onlyMissing && sc.audioUrl && sc.audioStatus === "generated") continue;
        if (!sc.narrationText.trim()) continue;

        const voiceId = sc.audioVoice ?? current.defaultVoiceId ?? "Charon";
        const speed = sc.audioSpeed ?? current.defaultVoiceSpeed ?? 1.0;
        const raw = await synthesizeNarrationAudio(settings, {
          text: sc.narrationText,
          voiceId,
          language: current.narrationLanguage,
          mood: sc.mood,
        });
        const processed = await processNarrationWav(raw.wavBuffer, speed);
        const filename = `audio_${current.id}_${sc.id}_${Date.now()}.wav`;
        await writeFile(resolveSafeInside(ASSETS_DIR, filename), processed.wavBuffer);

        const latest = (await getProject(current.id)) ?? current;
        current = await saveProject({
          ...latest,
          scenes: latest.scenes.map((item) =>
            item.id === sc.id
              ? {
                  ...item,
                  audioUrl: `/data/assets/${filename}`,
                  audioDurationMs: processed.durationMs,
                  audioVoice: voiceId,
                  audioSpeed: speed,
                  audioProvider: raw.provider,
                  audioStatus: "generated",
                  audioError: undefined,
                }
              : item,
          ),
        });
      }
    };

    if (isAsync) {
      const job = await startBackgroundTrackedJob(jobParams, execute);
      return res.status(202).json({ jobId: job.id, projectId: project.id });
    }

    await runTrackedJob(jobParams, execute);
    res.json(current);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// --- File Upload (Character References, Scene Illustrations, Music, SFX) ---

app.post("/api/upload", upload.single("file"), async (req, res) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ error: "No file uploaded" });
    const allowedExt = new Set([".png", ".jpg", ".jpeg", ".webp", ".wav", ".mp3", ".ogg", ".m4a"]);
    const ext = extname(file.originalname).toLowerCase() || (file.mimetype.includes("audio") ? ".mp3" : ".png");
    if (!allowedExt.has(ext)) {
      return res.status(400).json({ error: `Unsupported file type: ${ext}` });
    }
    const filename = `upload_${Date.now()}_${crypto.randomUUID().slice(0, 6)}${ext}`;
    const targetPath = resolveSafeInside(ASSETS_DIR, filename);
    await writeFile(targetPath, file.buffer);
    res.json({ url: `/data/assets/${filename}`, originalName: file.originalname, bytes: file.size });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// --- FFmpeg Video Rendering & Export ---

app.post("/api/projects/:id/render-video", async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    if (!canAccessProject(project, req.authUser!)) return res.status(403).json({ error: "Forbidden" });
    const isAsync = req.query.async === "1";

    let updatedProject = project;
    const jobParams = {
      projectId: project.id,
      kind: "video" as const,
      label: `Render ${project.videoSettings.aspect} MP4 (${project.videoSettings.resolution}p)`,
      dedupeKey: `video:${project.id}`,
    };

    const execute = async (setProgress: (p: number) => Promise<void>) => {
      await setProgress(20);
      const exported = await renderProjectVideo(project);
      await setProgress(90);
      const latest = (await getProject(project.id)) ?? project;
      updatedProject = await saveProject({
        ...latest,
        exports: [exported, ...latest.exports].slice(0, 15),
      });
    };

    if (isAsync) {
      const job = await startBackgroundTrackedJob(jobParams, execute);
      return res.status(202).json({ jobId: job.id, projectId: project.id });
    }

    await runTrackedJob(jobParams, execute);
    res.json(updatedProject);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

async function startServer() {
  await ensureDataStore();
  await mkdir(join(ROOT_DIR, "data"), { recursive: true });

  const httpServer = createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: process.env.DISABLE_HMR === "true" ? false : { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = resolve(ROOT_DIR, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(join(distDir, "index.html"));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, "0.0.0.0", () => {
    console.log(`Forge Studio running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
