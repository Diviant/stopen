import type {
  CharacterProfile,
  KenBurnsMotion,
  ProjectData,
  SceneItem,
  StylePreset,
  VideoAspect,
} from "./types.ts";

export const SUPPORTED_GENRES = [
  "Post-apocalyptic",
  "Survival",
  "Horror",
  "Mysteries",
  "Science fiction",
  "Fantasy",
  "Adventure",
  "Drama",
  "Historical fiction",
  "Documentary-style",
  "RelaxingSleep Music",
] as const;

export const STORYTELLING_STYLES = [
  "Atmospheric & Immersive",
  "Fast-Paced Thriller",
  "First-Person Survivor Log",
  "Documentary Investigation",
  "Mythic & Poetic",
  "Chamber Psychological Drama",
  "RelaxingSleep Music Ambient",
] as const;

export const STYLE_PRESETS: StylePreset[] = [
  {
    key: "graphic-novel-noir",
    name: "Painterly Graphic Novel",
    summary: "Atmospheric painterly graphic novel artwork with crisp ink contours and rich cinematic texture.",
    lineTreatment: "Expressive ink contours with weathered organic line weight.",
    colorPolicy: "Muted atmospheric palette with motivated warm focal accents.",
    shading: "Deep painterly shadows with directional rim highlights.",
    lighting: "Dramatic practical and natural light with atmospheric haze.",
    exclusions: ["text", "speech bubbles", "captions", "watermark", "logo", "border", "panel frame"],
  },
  {
    key: "relaxing-sleep-music",
    name: "RelaxingSleep Music",
    summary: "Tranquil nocturnal ambient scenery designed for deep relaxation, sleep stories, and slow-pan YouTube ambient loops.",
    lineTreatment: "Soft painterly edges with gentle atmospheric blending.",
    colorPolicy: "Deep midnight slate, icy arctic blues, muted indigo, and soft warm candlelight.",
    shading: "Low-contrast velvet shadows with smooth ambient falloff.",
    lighting: "Soft moonlight, distant fireplace glow, snowfall mist, and peaceful aurora reflections.",
    exclusions: ["harsh neon", "chaotic action", "violence", "bright daylight", "text", "watermark", "logo"],
  },
  {
    key: "seinen",
    name: "Seinen Manga",
    summary: "Mature, grounded seinen manga illustration with realistic anatomy and dense environmental detail.",
    lineTreatment: "Fine detailed pen ink lines, realistic human proportions.",
    colorPolicy: "Stark monochrome ink with subtle grey tonal wash and screentones.",
    shading: "Cross-hatching and high-contrast ink shadows.",
    lighting: "Naturalistic low-key lighting.",
    exclusions: ["color splash", "text", "speech bubbles", "watermark", "chibi", "cartoon"],
  },
  {
    key: "dark-fantasy",
    name: "Dark Fantasy",
    summary: "Moody dark fantasy painted illustration with ominous scale and intricate worn materials.",
    lineTreatment: "Painterly edges with fine etching detail.",
    colorPolicy: "Desaturated slate, iron, ash, and ember highlights.",
    shading: "Chiaroscuro volume with heavy atmospheric occlusion.",
    lighting: "Cold moonlight, torchlight, and fog shafts.",
    exclusions: ["neon", "modern UI", "text", "speech bubbles", "watermark", "plastic skin"],
  },
  {
    key: "horror",
    name: "Psychological Horror",
    summary: "Unsettling horror illustration with claustrophobic framing and oppressive shadow.",
    lineTreatment: "Nervous, textured ink lines and raw grain.",
    colorPolicy: "Sickly desaturated palette or stark cold monochrome.",
    shading: "Deep ink shadows swallowing background detail.",
    lighting: "Underlighting and single weak practical light source.",
    exclusions: ["cheerful pastel", "text", "speech bubbles", "watermark", "comedy"],
  },
  {
    key: "realistic",
    name: "Cinematic Realism",
    summary: "Live-action 35mm cinema still with real physical textures, natural skin, and shallow depth of field.",
    lineTreatment: "No outlines or ink lines; edges formed strictly by light and focus.",
    colorPolicy: "Filmic color grading with realistic skin tones and material wear.",
    shading: "Physically accurate light falloff and soft bounce light.",
    lighting: "Motivated cinema key, fill, and practical ambient light.",
    exclusions: ["illustration", "drawing", "anime", "cartoon", "3D CGI render", "plastic airbrushed skin", "text", "watermark"],
    photoreal: true,
  },
  {
    key: "manhwa",
    name: "Modern Manhwa",
    summary: "Polished contemporary digital web-comic illustration with clean linework and luminous cel lighting.",
    lineTreatment: "Clean confident tapered lineart.",
    colorPolicy: "Balanced cinematic color palette with clear character silhouettes.",
    shading: "Two-tone cel shading with soft airbrushed gradients.",
    lighting: "Crisp rim lighting and atmospheric glow.",
    exclusions: ["text", "speech bubbles", "watermark", "blurry anatomy", "extra limbs"],
  },
  {
    key: "documentary",
    name: "Documentary Archive",
    summary: "Grounded historical and documentary realism reminiscent of archival 35mm photography and painted plates.",
    lineTreatment: "Natural photographic edges with subtle film grain.",
    colorPolicy: "Authentic muted historical earth and steel tones.",
    shading: "Natural overcast or tungsten directional lighting.",
    lighting: "Available documentary daylight or dim tungsten interior.",
    exclusions: ["sci-fi glow", "anime", "cartoon", "text overlay", "watermark", "modern logo"],
    photoreal: true,
  },
];

export const GEMINI_TTS_VOICES = [
  { id: "Charon", label: "Charon (Deep, calm male — Russian/Multilingual)", gender: "male" },
  { id: "Fenrir", label: "Fenrir (Gritty, dramatic male — Russian/Multilingual)", gender: "male" },
  { id: "Kore", label: "Kore (Clear, expressive female — Russian/Multilingual)", gender: "female" },
  { id: "Aoede", label: "Aoede (Warm narrative female — Russian/Multilingual)", gender: "female" },
  { id: "Puck", label: "Puck (Crisp, energetic — Russian/Multilingual)", gender: "neutral" },
  { id: "Zephyr", label: "Zephyr (Balanced documentary — Russian/Multilingual)", gender: "neutral" },
] as const;

export interface CompiledPromptResult {
  styleLock: string;
  characterLock: string;
  locationSection: string;
  sceneActionSection: string;
  requiredElementsSection: string;
  forbiddenElementsSection: string;
  referenceNote: string;
  referenceImagePaths: string[];
  fullPrompt: string;
  negativePrompt: string;
  includedCharacterIds: string[];
}

export function getStylePreset(key: string): StylePreset {
  return STYLE_PRESETS.find((s) => s.key === key) ?? STYLE_PRESETS[0];
}

/**
 * Compiles a scene prompt using strict modular locks derived from OpenManga's panelGenerationV1.
 * CRITICAL RULE: Characters absent from scene.presentCharacterIds are NEVER included in text or reference images.
 * Previous scene images are NEVER automatically passed as references.
 */
export function compileScenePrompt(
  project: Pick<ProjectData, "stylePresetKey" | "customStyleNotes" | "genre" | "characters" | "videoSettings">,
  scene: SceneItem,
): CompiledPromptResult {
  const preset = getStylePreset(project.stylePresetKey);
  const presentCharacters: CharacterProfile[] = project.characters.filter((c) =>
    scene.presentCharacterIds.includes(c.id),
  );
  const absentCharacters: CharacterProfile[] = project.characters.filter(
    (c) => !scene.presentCharacterIds.includes(c.id),
  );

  const aspectLabel = project.videoSettings.aspect === "9:16"
    ? "vertical 9:16 full-bleed frame"
    : project.videoSettings.aspect === "1:1"
      ? "square 1:1 full-bleed frame"
      : "widescreen 16:9 full-bleed frame";

  const styleLines = [
    `Format: ${aspectLabel}, artwork only with zero borders or letterboxing.`,
    `Preset (${preset.name}): ${preset.summary}`,
    `Genre tone: ${project.genre}.`,
    `Lines: ${preset.lineTreatment}`,
    `Color: ${preset.colorPolicy}`,
    `Shading: ${preset.shading}`,
    `Lighting style: ${preset.lighting}`,
    project.customStyleNotes.trim() ? `Project art direction: ${project.customStyleNotes.trim()}` : "",
  ].filter(Boolean);

  const styleLock = `STYLE LOCK:\n${styleLines.join("\n")}`;

  let characterLock = "";
  const referenceImagePaths: string[] = [];
  const refNotes: string[] = [];

  if (presentCharacters.length === 0) {
    characterLock = "CHARACTER LOCK:\nNo characters appear in this scene. Empty environment/object focus only. Do not insert any people.";
  } else {
    const blocks = presentCharacters.map((c) => {
      const refIdx = referenceImagePaths.length + 1;
      if (c.referenceImages.length > 0) {
        referenceImagePaths.push(c.referenceImages[0]);
        refNotes.push(
          `Reference ${refIdx} (${c.name}): preserve exact facial geometry, hairstyle, eye color, scar/distinctive marks, and clothing silhouette.`,
        );
      }
      const details = [
        `${c.name} (${c.role})`,
        c.ageDescription ? `Age: ${c.ageDescription}` : "",
        c.physicalAppearance ? `Appearance: ${c.physicalAppearance}` : "",
        c.clothing ? `Clothing: ${c.clothing}` : "",
        c.distinctiveFeatures.length ? `Distinctive features: ${c.distinctiveFeatures.join("; ")}` : "",
        c.immutableTraits.length ? `Immutable traits (never alter): ${c.immutableTraits.join("; ")}` : "",
      ].filter(Boolean);
      return details.join("\n  ");
    });
    characterLock = `CHARACTER LOCK (strictly ${presentCharacters.length} character${presentCharacters.length > 1 ? "s" : ""} visible):\n${blocks.join("\n\n")}`;
  }

  const locationSection = `LOCATION:\n${scene.location}${scene.locationDetails ? ` — ${scene.locationDetails}` : ""}`;

  const sceneActionSection = [
    "SCENE ACTION:",
    `Action: ${scene.mainAction}`,
    `Shot type: ${scene.shotType} | Camera angle: ${scene.cameraAngle}`,
    scene.composition ? `Composition: ${scene.composition}` : "",
    scene.lighting ? `Lighting: ${scene.lighting}` : "",
    scene.mood ? `Mood: ${scene.mood}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const requiredElementsSection =
    scene.requiredObjects.length > 0
      ? `REQUIRED ELEMENTS:\n${scene.requiredObjects.map((o) => `- ${o}`).join("\n")}`
      : "REQUIRED ELEMENTS:\n- Natural environmental props consistent with the location.";

  const globalExclusions = [
    ...preset.exclusions,
    "readable text, letters, numbers, logos, watermarks, speech bubbles, split panels, white borders",
    "extra limbs, distorted hands, mutated anatomy",
    ...absentCharacters.map((c) => `${c.name} (absent from this scene)`),
  ];
  const allForbidden = [...scene.forbiddenElements, ...globalExclusions].filter(Boolean);

  const forbiddenElementsSection = `FORBIDDEN ELEMENTS:\n${allForbidden.map((f) => `- No ${f}`).join("\n")}`;

  const referenceNote =
    refNotes.length > 0
      ? `REFERENCE IMAGES (${refNotes.length} attached):\n${refNotes.join("\n")}`
      : "REFERENCE IMAGES:\nNone attached for this scene.";

  const fullPrompt = [
    styleLock,
    characterLock,
    locationSection,
    sceneActionSection,
    requiredElementsSection,
    forbiddenElementsSection,
    referenceNote,
  ].join("\n\n");

  const negativePrompt = [...scene.forbiddenElements, ...preset.exclusions, "text, watermark, signature, speech bubble, split panel, extra fingers, bad anatomy"]
    .filter(Boolean)
    .join(", ");

  return {
    styleLock,
    characterLock,
    locationSection,
    sceneActionSection,
    requiredElementsSection,
    forbiddenElementsSection,
    referenceNote,
    referenceImagePaths,
    fullPrompt,
    negativePrompt,
    includedCharacterIds: presentCharacters.map((c) => c.id),
  };
}

// --- Video Motion & Subtitle Math (ported from OpenManga packages/domain/src/video.ts) ---

export function frameSizeFor(height: 720 | 1080, aspect: VideoAspect) {
  const long = Math.round(((height * 16) / 9) / 2) * 2;
  if (aspect === "9:16") return { frameW: height, frameH: long };
  if (aspect === "1:1") return { frameW: height, frameH: height };
  return { frameW: long, frameH: height };
}

export type ResolvedMotion = Exclude<KenBurnsMotion, "auto">;

export function resolveSceneMotions(scenes: Pick<SceneItem, "kenBurnsMotion" | "shotType">[]): ResolvedMotion[] {
  const out: ResolvedMotion[] = [];
  for (const s of scenes) {
    if (s.kenBurnsMotion && s.kenBurnsMotion !== "auto") {
      out.push(s.kenBurnsMotion);
      continue;
    }
    const isClose = s.shotType === "close" || s.shotType === "extreme-close" || s.shotType === "insert";
    const base: ResolvedMotion = isClose ? "pull-out" : "push-in";
    const candidates: ResolvedMotion[] = [base, "pan-right", "pan-left", "pan-up"];
    out.push(candidates.find((c) => c !== out[out.length - 1]) ?? base);
  }
  return out;
}

export function motionPath(motion: ResolvedMotion, zoomFraction: number) {
  const z = 1 + Math.max(0, Math.min(0.25, zoomFraction));
  const at = (v: number): [number, number] => [v, v];
  switch (motion) {
    case "static":
      return { z: at(1), x: at(0.5), y: at(0.5) };
    case "push-in":
      return { z: [1, z] as [number, number], x: at(0.5), y: at(0.5) };
    case "pull-out":
      return { z: [z, 1] as [number, number], x: at(0.5), y: at(0.5) };
    case "pan-left":
      return { z: at(z), x: [1, 0] as [number, number], y: at(0.5) };
    case "pan-right":
      return { z: at(z), x: [0, 1] as [number, number], y: at(0.5) };
    case "pan-up":
      return { z: at(z), x: at(0.5), y: [1, 0] as [number, number] };
    case "pan-down":
      return { z: at(z), x: at(0.5), y: [0, 1] as [number, number] };
  }
}

export function motionAt(motion: ResolvedMotion, zoomFraction: number, progress: number) {
  const t = Math.max(0, Math.min(1, progress));
  const p = motionPath(motion, zoomFraction);
  const lerp = ([a, b]: [number, number]) => a + (b - a) * t;
  return { z: lerp(p.z), x: lerp(p.x), y: lerp(p.y) };
}

export interface SubtitleCue {
  startMs: number;
  endMs: number;
  text: string;
}

export function splitSubtitleCues(text: string, startMs: number, endMs: number, maxWords = 8): SubtitleCue[] {
  const clean = text.trim().replace(/\s+/g, " ");
  if (!clean || endMs <= startMs) return [];
  const words = clean.split(" ");
  if (words.length <= maxWords) return [{ startMs, endMs, text: clean }];
  const chunkCount = Math.ceil(words.length / maxWords);
  const size = Math.ceil(words.length / chunkCount);
  const groups: string[] = [];
  for (let i = 0; i < words.length; i += size) {
    groups.push(words.slice(i, i + size).join(" "));
  }
  const totalChars = groups.reduce((acc, g) => acc + g.length, 0) || 1;
  let cursor = startMs;
  return groups.map((g, idx) => {
    const segEnd =
      idx === groups.length - 1
        ? endMs
        : Math.round(cursor + ((endMs - startMs) * g.length) / totalChars);
    const cue = { startMs: Math.round(cursor), endMs: Math.max(Math.round(cursor) + 200, segEnd), text: g };
    cursor = segEnd;
    return cue;
  });
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function formatSrtTime(ms: number) {
  const t = Math.max(0, Math.round(ms));
  const h = Math.floor(t / 3_600_000);
  const m = Math.floor(t / 60_000) % 60;
  const s = Math.floor(t / 1000) % 60;
  const milli = t % 1000;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${String(milli).padStart(3, "0")}`;
}

export function toSrt(cues: SubtitleCue[]): string {
  return cues
    .map((c, i) => `${i + 1}\n${formatSrtTime(c.startMs)} --> ${formatSrtTime(c.endMs)}\n${c.text.trim()}\n`)
    .join("\n");
}

function formatAssTime(ms: number) {
  const cs = Math.max(0, Math.round(ms / 10));
  const h = Math.floor(cs / 360_000);
  const m = Math.floor(cs / 6000) % 60;
  const s = Math.floor(cs / 100) % 60;
  const rem = cs % 100;
  return `${h}:${pad2(m)}:${pad2(s)}.${pad2(rem)}`;
}

export function toAss(
  cues: SubtitleCue[],
  frameW: number,
  frameH: number,
  position: "bottom" | "center",
): string {
  const short = Math.min(frameW, frameH);
  const fontSize = Math.max(22, Math.round(short * 0.052));
  const marginSide = Math.round(frameW * 0.08);
  const align = position === "center" ? 5 : 2;
  const marginV = position === "center" ? 0 : Math.round(frameH * 0.09);
  const outline = Math.max(2, Math.round(fontSize * 0.08));
  const escapeAss = (t: string) => t.replace(/[\\{}]/g, "").replace(/\n/g, "\\N");

  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${frameW}`,
    `PlayResY: ${frameH}`,
    "WrapStyle: 1",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,DejaVu Sans,${fontSize},&H00FFFFFF,&H00FFFFFF,&H00000000,&H88000000,-1,0,0,0,100,100,0,0,1,${outline},2,${align},${marginSide},${marginSide},${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...cues.map((c) => `Dialogue: 0,${formatAssTime(c.startMs)},${formatAssTime(c.endMs)},Default,,0,0,0,,${escapeAss(c.text)}`),
    "",
  ].join("\n");
}
