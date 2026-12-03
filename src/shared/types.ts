export type StoryGenre =
  | "Post-apocalyptic"
  | "Survival"
  | "Horror"
  | "Mysteries"
  | "Science fiction"
  | "Fantasy"
  | "Adventure"
  | "Drama"
  | "Historical fiction"
  | "Documentary-style"
  | string;

export type StorytellingStyle =
  | "Atmospheric & Immersive"
  | "Fast-Paced Thriller"
  | "First-Person Survivor Log"
  | "Documentary Investigation"
  | "Mythic & Poetic"
  | "Chamber Psychological Drama"
  | string;

export type NarrationLanguage = "ru" | "en";

export type ShotType =
  | "extreme-wide"
  | "wide"
  | "medium-wide"
  | "medium"
  | "medium-close"
  | "close"
  | "extreme-close"
  | "insert";

export type CameraAngle =
  | "eye-level"
  | "low-angle"
  | "high-angle"
  | "dutch-tilt"
  | "overhead"
  | "over-shoulder"
  | "pov";

export type KenBurnsMotion =
  | "auto"
  | "push-in"
  | "pull-out"
  | "pan-left"
  | "pan-right"
  | "pan-up"
  | "pan-down"
  | "static";

export type TransitionKind = "cut" | "fade-black" | "crossfade";

export type VideoAspect = "16:9" | "9:16" | "1:1";

export type AssetStatus = "draft" | "queued" | "generating" | "generated" | "approved" | "failed";

export interface StylePreset {
  key: string;
  name: string;
  summary: string;
  lineTreatment: string;
  colorPolicy: string;
  shading: string;
  lighting: string;
  exclusions: string[];
  photoreal?: boolean;
}

export interface CharacterProfile {
  id: string;
  name: string;
  role: "protagonist" | "antagonist" | "supporting" | "minor";
  description: string;
  physicalAppearance: string;
  ageDescription: string;
  clothing: string;
  distinctiveFeatures: string[];
  immutableTraits: string[];
  referenceImages: string[];
  voiceProviderId?: string;
  voiceId?: string;
  voiceSpeed?: number;
}

export interface ImageVariation {
  id: string;
  url: string;
  prompt: string;
  negativePrompt: string;
  provider: string;
  model: string;
  seed?: number;
  createdAt: string;
  status: "generated" | "approved" | "rejected";
}

export interface SceneItem {
  id: string;
  order: number;
  chapterId: string;
  title: string;
  location: string;
  locationDetails: string;
  presentCharacterIds: string[];
  mainAction: string;
  requiredObjects: string[];
  forbiddenElements: string[];
  cameraAngle: CameraAngle;
  shotType: ShotType;
  composition: string;
  lighting: string;
  mood: string;
  storyText: string;
  narrationText: string;
  pauseAfterMs: number;
  kenBurnsMotion: KenBurnsMotion;
  zoomPercent: number;
  transition: TransitionKind;
  sfxUrl?: string;
  sfxLabel?: string;
  sfxVolume: number;
  promptOverride?: string;
  negativePromptOverride?: string;
  variations: ImageVariation[];
  approvedVariationId?: string;
  imageStatus: AssetStatus;
  imageError?: string;
  audioUrl?: string;
  audioDurationMs?: number;
  audioVoice?: string;
  audioSpeed?: number;
  audioProvider?: string;
  audioStatus: AssetStatus;
  audioError?: string;
  approvedAudioHash?: string;
}

export interface StoryChapter {
  id: string;
  order: number;
  title: string;
  summary: string;
  prose: string;
}

export interface VideoSettings {
  aspect: VideoAspect;
  resolution: 720 | 1080;
  fps: 24 | 30;
  minHoldMs: number;
  defaultZoomPercent: number;
  burnSubtitles: boolean;
  subtitlePosition: "bottom" | "center";
  normalizeAudio: boolean;
  includeIntro: boolean;
  introTitle: string;
  introSubtitle: string;
  introDurationSec: number;
  includeOutro: boolean;
  outroTitle: string;
  outroSubtitle: string;
  outroDurationSec: number;
  musicUrl?: string;
  musicLabel?: string;
  musicVolume: number;
  musicDucking: boolean;
}

export interface RenderedExport {
  id: string;
  aspect: VideoAspect;
  resolution: number;
  mp4Url: string;
  srtUrl: string;
  metadataUrl: string;
  durationMs: number;
  fileSizeBytes: number;
  cacheHits: number;
  totalScenes: number;
  createdAt: string;
}

export interface AccountProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  bio: string;
  studioName: string;
  preferredLanguage: "ru" | "en";
  defaultNarrationLanguage: NarrationLanguage;
  defaultVoiceId: string;
  role: "user" | "admin";
  createdAt?: string;
  updatedAt?: string;
}

export interface ProjectData {
  id: string;
  ownerId?: string;
  ownerEmail?: string;
  title: string;
  premise: string;
  genre: StoryGenre;
  storytellingStyle: StorytellingStyle;
  stylePresetKey: string;
  customStyleNotes: string;
  targetDurationMinutes: number;
  narrationLanguage: NarrationLanguage;
  defaultVoiceId: string;
  defaultVoiceSpeed: number;
  chapters: StoryChapter[];
  characters: CharacterProfile[];
  scenes: SceneItem[];
  videoSettings: VideoSettings;
  exports: RenderedExport[];
  createdAt: string;
  updatedAt: string;
}

export type ImageProviderKind = "comfyui" | "a1111" | "huggingface" | "openai-compat";
export type TtsProviderKind = "gemini" | "piper" | "kokoro";

export interface ProviderSettings {
  activeImageProvider: ImageProviderKind;
  activeTtsProvider: TtsProviderKind;
  comfyuiUrl: string;
  comfyuiCheckpoint: string;
  comfyuiWorkflowJson?: string;
  a1111Url: string;
  a1111Sampler: string;
  a1111Steps: number;
  a1111CfgScale: number;
  hfModel: string;
  openaiCompatUrl: string;
  openaiCompatModel: string;
  piperUrl: string;
  piperVoice: string;
  kokoroUrl: string;
  kokoroVoice: string;
}

export interface JobRecord {
  id: string;
  projectId: string;
  sceneId?: string;
  kind: "story" | "chapter" | "image" | "audio" | "video";
  label: string;
  status: "queued" | "running" | "completed" | "failed" | "interrupted";
  progress: number;
  error?: string;
  dedupeKey: string;
  attempts: number;
  createdAt: string;
  updatedAt: string;
}

export interface ApiLogRecord {
  id: string;
  timestamp: string;
  provider: string;
  operation: string;
  model: string;
  status: "ok" | "error";
  latencyMs: number;
  detail: string;
}

export interface AdminEndpointSpec {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  access: "public" | "auth" | "admin";
  category: "system" | "account" | "projects" | "ai" | "media" | "jobs" | "admin";
  description: { ru: string; en: string };
}

export interface AdminProjectSummary {
  id: string;
  title: string;
  genre: string;
  storytellingStyle: string;
  stylePresetKey: string;
  narrationLanguage: NarrationLanguage;
  targetDurationMinutes: number;
  ownerId: string;
  ownerEmail: string;
  chaptersCount: number;
  charactersCount: number;
  scenesCount: number;
  approvedImagesCount: number;
  voicedScenesCount: number;
  exportsCount: number;
  totalExportBytes: number;
  totalAudioDurationMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserSummary {
  uid: string;
  email: string;
  displayName: string;
  studioName: string;
  role: "user" | "admin";
  preferredLanguage: "ru" | "en";
  projectsCount: number;
  exportsCount: number;
  updatedAt?: string;
}

export interface AdminEnvFlag {
  key: string;
  configured: boolean;
  kind: "secret" | "url" | "config";
  displayValue: string;
}

export interface AdminOverviewPayload {
  generatedAt: string;
  adminEmail: string;
  studio: {
    name: string;
    channelPresets: string[];
    supportedGenresCount: number;
    stylePresetsCount: number;
    ttsVoicesCount: number;
  };
  runtime: {
    nodeVersion: string;
    platform: string;
    arch: string;
    uptimeSec: number;
    port: number;
    environment: string;
    ffmpegOk: boolean;
    ffmpegVersion: string;
  };
  firebase: {
    projectId: string;
    firestoreDatabaseId: string;
    authDomain: string;
  };
  storage: {
    projectsFiles: number;
    projectsBytes: number;
    assetsFiles: number;
    assetsBytes: number;
    exportsFiles: number;
    exportsBytes: number;
    cacheFiles: number;
    cacheBytes: number;
    totalBytes: number;
  };
  totals: {
    projects: number;
    chapters: number;
    characters: number;
    scenes: number;
    approvedImages: number;
    voicedScenes: number;
    exports: number;
    exportBytes: number;
    users: number;
    jobs: number;
    logs: number;
  };
  envFlags: AdminEnvFlag[];
  apiCatalog: AdminEndpointSpec[];
  providersHealth: {
    geminiText: boolean;
    image: { id: string; name: string; ok: boolean; detail: string }[];
    tts: { id: string; name: string; ok: boolean; detail: string }[];
    activeImageProvider: ImageProviderKind;
    activeTtsProvider: TtsProviderKind;
  };
  projects: AdminProjectSummary[];
  users: AdminUserSummary[];
  jobs: JobRecord[];
  logs: ApiLogRecord[];
}
