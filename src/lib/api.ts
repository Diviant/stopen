import type {
  AccountProfile,
  AdminOverviewPayload,
  ApiLogRecord,
  ImageProviderKind,
  JobRecord,
  ProjectData,
  ProviderSettings,
  TtsProviderKind,
  VideoAspect,
} from "../shared/types.ts";

export interface ProviderHealthPayload {
  geminiText: boolean;
  image: { id: string; name: string; ok: boolean; detail: string }[];
  tts: { id: string; name: string; ok: boolean; detail: string }[];
}

export interface BootstrapPayload {
  projects: ProjectData[];
  settings: ProviderSettings;
  jobs: JobRecord[];
  logs: ApiLogRecord[];
  health: ProviderHealthPayload;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

let authTokenGetter: (() => Promise<string | null>) | null = null;

export function setAuthTokenGetter(getter: (() => Promise<string | null>) | null) {
  authTokenGetter = getter;
}

async function withAuthHeaders(initHeaders?: HeadersInit): Promise<Headers> {
  const headers = new Headers(initHeaders);
  if (authTokenGetter) {
    const token = await authTokenGetter();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }
  return headers;
}

async function requestJson<T>(url: string, init?: RequestInit, opts?: { retries?: number }): Promise<T> {
  const method = (init?.method || "GET").toUpperCase();
  const maxRetries = opts?.retries ?? (method === "GET" ? 2 : 0);

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const headers = await withAuthHeaders(init?.headers);
      const res = await fetch(url, { ...init, headers });
      const text = await res.text();
      let data: unknown = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        // non-json response
      }

      if (!res.ok) {
        if (attempt < maxRetries && isRetryableStatus(res.status)) {
          await sleep(500 * (attempt + 1));
          continue;
        }
        const errMsg =
          data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
            ? (data as { error: string }).error
            : `Request failed (HTTP ${res.status})`;
        throw new Error(errMsg);
      }
      return data as T;
    } catch (err) {
      lastErr = err;
      const isNetworkDrop = err instanceof TypeError;
      if (isNetworkDrop && attempt < maxRetries) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      if (isNetworkDrop) {
        throw new Error("Connection to studio server was interrupted. Please retry.");
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function waitForAsyncJob(jobId: string, projectId: string, timeoutMs = 420_000): Promise<ProjectData> {
  const started = Date.now();
  let consecutivePollErrors = 0;

  while (Date.now() - started < timeoutMs) {
    await sleep(1100);
    let job: JobRecord;
    try {
      job = await requestJson<JobRecord>(`/api/jobs/${encodeURIComponent(jobId)}`, undefined, { retries: 1 });
      consecutivePollErrors = 0;
    } catch {
      consecutivePollErrors++;
      if (consecutivePollErrors >= 8) {
        throw new Error("Lost connection while tracking background task. Reload projects to check saved progress.");
      }
      continue;
    }

    if (job.status === "completed") {
      return requestJson<ProjectData>(`/api/projects/${encodeURIComponent(projectId)}`);
    }
    if (job.status === "failed" || job.status === "interrupted") {
      throw new Error(job.error || "Background task failed.");
    }
  }

  throw new Error("Task timed out waiting for completion.");
}

export const api = {
  bootstrap: () => requestJson<BootstrapPayload>("/api/bootstrap"),
  getAccountProfile: () => requestJson<AccountProfile>("/api/account/profile"),
  saveAccountProfile: (profile: Partial<AccountProfile>) =>
    requestJson<AccountProfile>("/api/account/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profile),
    }),
  getHealth: () => requestJson<ProviderHealthPayload>("/api/providers/health"),
  getAdminOverview: () => requestJson<AdminOverviewPayload>("/api/admin/overview"),
  probeEndpoint: async (path: string) => {
    const t0 = performance.now();
    const data = await requestJson<unknown>(path, undefined, { retries: 0 });
    return { latencyMs: Math.round(performance.now() - t0), data };
  },
  getJobs: () => requestJson<JobRecord[]>("/api/jobs"),
  getJob: (jobId: string) => requestJson<JobRecord>(`/api/jobs/${encodeURIComponent(jobId)}`),
  getLogs: () => requestJson<ApiLogRecord[]>("/api/logs"),
  getProject: (projectId: string) => requestJson<ProjectData>(`/api/projects/${encodeURIComponent(projectId)}`),
  retryJob: (jobId: string) =>
    requestJson<JobRecord>(`/api/jobs/${encodeURIComponent(jobId)}/retry`, { method: "POST" }),

  saveSettings: (settings: Partial<ProviderSettings>) =>
    requestJson<ProviderSettings>("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    }),

  createProject: (project: Partial<ProjectData>) =>
    requestJson<ProjectData>("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(project),
    }),

  saveProject: (project: ProjectData) =>
    requestJson<ProjectData>(`/api/projects/${encodeURIComponent(project.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(project),
    }),

  deleteProject: (projectId: string) =>
    requestJson<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}`, { method: "DELETE" }),

  duplicateProject: (projectId: string) =>
    requestJson<ProjectData>(`/api/projects/${encodeURIComponent(projectId)}/duplicate`, { method: "POST" }),

  generateStory: async (payload: {
    titleOrIdea: string;
    genre: string;
    storytellingStyle: string;
    stylePresetKey: string;
    customStyleNotes: string;
    targetDurationMinutes: number;
    narrationLanguage: "ru" | "en";
    defaultVoiceId: string;
    aspect: VideoAspect;
  }) => {
    const accepted = await requestJson<{ jobId: string; projectId: string }>("/api/projects/generate?async=1", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return waitForAsyncJob(accepted.jobId, accepted.projectId);
  },

  regenerateChapter: async (projectId: string, chapterId: string, direction: string) => {
    const accepted = await requestJson<{ jobId: string; projectId: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/chapters/${encodeURIComponent(chapterId)}/regenerate?async=1`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ direction }),
      },
    );
    return waitForAsyncJob(accepted.jobId, accepted.projectId);
  },

  polishScene: (projectId: string, sceneId: string) =>
    requestJson<ProjectData>(
      `/api/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}/polish`,
      {
        method: "POST",
      },
    ),

  generateSceneImage: (
    projectId: string,
    sceneId: string,
    opts: { count?: number; forceOverwrite?: boolean; provider?: ImageProviderKind },
  ) =>
    requestJson<ProjectData>(
      `/api/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}/generate-image`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      },
    ),

  approveSceneImage: (projectId: string, sceneId: string, variationId: string) =>
    requestJson<ProjectData>(
      `/api/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}/approve-image`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variationId }),
      },
    ),

  generateSceneAudio: (
    projectId: string,
    sceneId: string,
    opts: { voiceId?: string; speed?: number; forceOverwrite?: boolean; provider?: TtsProviderKind },
  ) =>
    requestJson<ProjectData>(
      `/api/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}/generate-audio`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      },
    ),

  generateAllAudio: async (projectId: string, onlyMissing = true) => {
    const accepted = await requestJson<{ jobId: string; projectId: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/generate-all-audio?async=1`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ onlyMissing }),
      },
    );
    return waitForAsyncJob(accepted.jobId, accepted.projectId);
  },

  renderVideo: async (projectId: string) => {
    const accepted = await requestJson<{ jobId: string; projectId: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/render-video?async=1`,
      {
        method: "POST",
      },
    );
    return waitForAsyncJob(accepted.jobId, accepted.projectId);
  },

  uploadFile: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const headers = await withAuthHeaders();
    const res = await fetch("/api/upload", { method: "POST", body: form, headers });
    const data = (await res.json()) as { url?: string; originalName?: string; bytes?: number; error?: string };
    if (!res.ok || !data.url) {
      throw new Error(data.error || `Upload failed (HTTP ${res.status})`);
    }
    return data as { url: string; originalName: string; bytes: number };
  },
};
