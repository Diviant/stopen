import type {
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

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // non-json response
  }
  if (!res.ok) {
    const errMsg =
      data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Request failed (HTTP ${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export const api = {
  bootstrap: () => requestJson<BootstrapPayload>("/api/bootstrap"),
  getHealth: () => requestJson<ProviderHealthPayload>("/api/providers/health"),
  getJobs: () => requestJson<JobRecord[]>("/api/jobs"),
  getLogs: () => requestJson<ApiLogRecord[]>("/api/logs"),
  retryJob: (jobId: string) => requestJson<JobRecord>(`/api/jobs/${encodeURIComponent(jobId)}/retry`, { method: "POST" }),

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

  generateStory: (payload: {
    titleOrIdea: string;
    genre: string;
    storytellingStyle: string;
    stylePresetKey: string;
    customStyleNotes: string;
    targetDurationMinutes: number;
    narrationLanguage: "ru" | "en";
    defaultVoiceId: string;
    aspect: VideoAspect;
  }) =>
    requestJson<ProjectData>("/api/projects/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  regenerateChapter: (projectId: string, chapterId: string, direction: string) =>
    requestJson<ProjectData>(`/api/projects/${encodeURIComponent(projectId)}/chapters/${encodeURIComponent(chapterId)}/regenerate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ direction }),
    }),

  polishScene: (projectId: string, sceneId: string) =>
    requestJson<ProjectData>(`/api/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}/polish`, {
      method: "POST",
    }),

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

  generateAllAudio: (projectId: string, onlyMissing = true) =>
    requestJson<ProjectData>(`/api/projects/${encodeURIComponent(projectId)}/generate-all-audio`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ onlyMissing }),
    }),

  renderVideo: (projectId: string) =>
    requestJson<ProjectData>(`/api/projects/${encodeURIComponent(projectId)}/render-video`, {
      method: "POST",
    }),

  uploadFile: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: form });
    const data = (await res.json()) as { url?: string; originalName?: string; bytes?: number; error?: string };
    if (!res.ok || !data.url) {
      throw new Error(data.error || `Upload failed (HTTP ${res.status})`);
    }
    return data as { url: string; originalName: string; bytes: number };
  },
};
