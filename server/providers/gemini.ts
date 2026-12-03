import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";
import type { CharacterProfile, NarrationLanguage, ProjectData, SceneItem, StoryChapter } from "../../src/shared/types.ts";
import { logApiCall } from "../services/logger.ts";

const TEXT_MODEL = "gemini-4-hydrogen";
const TTS_MODEL = "gemini-3.8-flash-lite-tts";

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in Settings > Secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

let cachedTtsAi: GoogleGenAI | null = null;
function getTtsAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in Settings > Secrets.");
  }
  if (!cachedTtsAi) {
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedTtsAi;
}

const GeneratedCharacterSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  role: z.enum(["protagonist", "antagonist", "supporting", "minor"]).catch("supporting"),
  description: z.string(),
  physicalAppearance: z.string(),
  ageDescription: z.string(),
  clothing: z.string(),
  distinctiveFeatures: z.array(z.string()).default([]),
  immutableTraits: z.array(z.string()).default([]),
});

const GeneratedChapterSchema = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  summary: z.string(),
  prose: z.string().min(1),
});

const GeneratedSceneSchema = z.object({
  chapterKey: z.string().min(1),
  title: z.string().min(1),
  location: z.string().min(1),
  locationDetails: z.string().default(""),
  presentCharacterKeys: z.array(z.string()).default([]),
  mainAction: z.string().min(1),
  requiredObjects: z.array(z.string()).default([]),
  forbiddenElements: z.array(z.string()).default([]),
  cameraAngle: z
    .enum(["eye-level", "low-angle", "high-angle", "dutch-tilt", "overhead", "over-shoulder", "pov"])
    .catch("eye-level"),
  shotType: z
    .enum(["extreme-wide", "wide", "medium-wide", "medium", "medium-close", "close", "extreme-close", "insert"])
    .catch("medium"),
  composition: z.string().default(""),
  lighting: z.string().default(""),
  mood: z.string().default(""),
  storyText: z.string().default(""),
  narrationText: z.string().min(1),
});

const GeneratedStoryBundleSchema = z.object({
  title: z.string().min(1),
  premise: z.string(),
  chapters: z.array(GeneratedChapterSchema).min(1),
  characters: z.array(GeneratedCharacterSchema).min(1),
  scenes: z.array(GeneratedSceneSchema).min(2),
});

function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  return trimmed;
}

async function withGeminiRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const transient = /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|timeout/i.test(msg);
      if (!transient || attempt === 2) throw err;
      await new Promise((r) => setTimeout(r, 1500 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

async function callStructuredJson<T>(
  operation: string,
  systemInstruction: string,
  contents: string,
  responseSchema: Record<string, unknown>,
  zodSchema: z.ZodType<T>,
): Promise<T> {
  const ai = getAiClient();
  const started = performance.now();
  try {
    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: TEXT_MODEL,
        contents,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema,
        },
      }),
    );
    const raw = extractJsonString(response.text ?? "");
    const parsed = zodSchema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      await logApiCall({
        provider: "gemini",
        operation,
        model: TEXT_MODEL,
        status: "ok",
        latencyMs: performance.now() - started,
        detail: `Validated structured output (${raw.length} chars)`,
      });
      return parsed.data;
    }

    // One repair attempt (OpenManga AGENTS.md rule #6: extract -> validate -> one repair -> fail clearly)
    const repairResp = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: `Repair the following JSON to match the schema errors.\nErrors: ${parsed.error.message}\n<broken_json>\n${raw}\n</broken_json>`,
      config: {
        systemInstruction: "Return strictly valid JSON fixing the listed schema errors without changing the story content.",
        responseMimeType: "application/json",
        responseSchema,
      },
    });
    const repairedRaw = extractJsonString(repairResp.text ?? "");
    const repaired = zodSchema.parse(JSON.parse(repairedRaw));
    await logApiCall({
      provider: "gemini",
      operation: `${operation}:repaired`,
      model: TEXT_MODEL,
      status: "ok",
      latencyMs: performance.now() - started,
      detail: "Validated after 1 repair pass",
    });
    return repaired;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logApiCall({
      provider: "gemini",
      operation,
      model: TEXT_MODEL,
      status: "error",
      latencyMs: performance.now() - started,
      detail: msg,
    });
    throw new Error(`Gemini (${TEXT_MODEL}) failed: ${msg}`);
  }
}

export async function generateFullStoryWithGemini(input: {
  titleOrIdea: string;
  genre: string;
  storytellingStyle: string;
  targetDurationMinutes: number;
  narrationLanguage: NarrationLanguage;
}): Promise<{
  title: string;
  premise: string;
  chapters: StoryChapter[];
  characters: CharacterProfile[];
  scenes: SceneItem[];
}> {
  const recommendedScenes = Math.max(4, Math.min(12, Math.round(input.targetDurationMinutes * 2.5)));
  const recommendedChapters = Math.max(2, Math.min(4, Math.ceil(recommendedScenes / 3)));
  const langName = input.narrationLanguage === "ru" ? "Russian (natural literary Russian)" : "English";

  const schema = {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      premise: { type: Type.STRING },
      chapters: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            key: { type: Type.STRING },
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            prose: { type: Type.STRING },
          },
          required: ["key", "title", "summary", "prose"],
        },
      },
      characters: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            key: { type: Type.STRING },
            name: { type: Type.STRING },
            role: { type: Type.STRING },
            description: { type: Type.STRING },
            physicalAppearance: { type: Type.STRING },
            ageDescription: { type: Type.STRING },
            clothing: { type: Type.STRING },
            distinctiveFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
            immutableTraits: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["key", "name", "role", "description", "physicalAppearance", "ageDescription", "clothing"],
        },
      },
      scenes: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            chapterKey: { type: Type.STRING },
            title: { type: Type.STRING },
            location: { type: Type.STRING },
            locationDetails: { type: Type.STRING },
            presentCharacterKeys: { type: Type.ARRAY, items: { type: Type.STRING } },
            mainAction: { type: Type.STRING },
            requiredObjects: { type: Type.ARRAY, items: { type: Type.STRING } },
            forbiddenElements: { type: Type.ARRAY, items: { type: Type.STRING } },
            cameraAngle: { type: Type.STRING },
            shotType: { type: Type.STRING },
            composition: { type: Type.STRING },
            lighting: { type: Type.STRING },
            mood: { type: Type.STRING },
            storyText: { type: Type.STRING },
            narrationText: { type: Type.STRING },
          },
          required: [
            "chapterKey",
            "title",
            "location",
            "presentCharacterKeys",
            "mainAction",
            "cameraAngle",
            "shotType",
            "narrationText",
          ],
        },
      },
    },
    required: ["title", "premise", "chapters", "characters", "scenes"],
  };

  const systemInstruction = `You are a master showrunner and storyboard architect for narrated YouTube story films.
Write all story titles, prose, character descriptions, and narrationText in ${langName}.
Write visual scene fields (physicalAppearance, clothing, distinctiveFeatures, immutableTraits, location, locationDetails, mainAction, requiredObjects, forbiddenElements, composition, lighting, mood) in clear descriptive English so image generators (ComfyUI / Stable Diffusion) render accurately.
Ensure logical continuity, consistent character identity, and a coherent ending.
Do NOT split the story into excessive tiny micro-scenes; produce exactly ${recommendedChapters} chapters and ${recommendedScenes} cohesive, high-impact visual scenes.
CRITICAL: Only list characters in presentCharacterKeys who physically appear in that frame; leave presentCharacterKeys empty for establishing/object scenes.`;

  const userPrompt = `Create a complete illustrated story production plan.
<story_brief>
Title or premise: ${input.titleOrIdea}
Genre: ${input.genre}
Storytelling style: ${input.storytellingStyle}
Target video duration: ~${input.targetDurationMinutes} minutes
Narration language: ${langName}
</story_brief>`;

  const bundle = await callStructuredJson(
    "generate_full_story",
    systemInstruction,
    userPrompt,
    schema,
    GeneratedStoryBundleSchema,
  );

  const chapterKeyToId = new Map<string, string>();
  const chapters: StoryChapter[] = bundle.chapters.map((ch, idx) => {
    const id = `chap-${idx + 1}-${Date.now()}`;
    chapterKeyToId.set(ch.key, id);
    return {
      id,
      order: idx + 1,
      title: ch.title,
      summary: ch.summary,
      prose: ch.prose,
    };
  });

  const charKeyToId = new Map<string, string>();
  const characters: CharacterProfile[] = bundle.characters.map((c, idx) => {
    const id = `char-${idx + 1}-${Date.now()}`;
    charKeyToId.set(c.key, id);
    return {
      id,
      name: c.name,
      role: c.role,
      description: c.description,
      physicalAppearance: c.physicalAppearance,
      ageDescription: c.ageDescription,
      clothing: c.clothing,
      distinctiveFeatures: c.distinctiveFeatures,
      immutableTraits: c.immutableTraits.length > 0 ? c.immutableTraits : c.distinctiveFeatures,
      referenceImages: [],
      voiceId: c.role === "protagonist" ? "Charon" : "Kore",
      voiceSpeed: 1.0,
    };
  });

  const fallbackChapterId = chapters[0]?.id ?? "chap-1";
  const scenes: SceneItem[] = bundle.scenes.map((s, idx) => ({
    id: `scene-${idx + 1}-${Date.now()}`,
    order: idx + 1,
    chapterId: chapterKeyToId.get(s.chapterKey) ?? fallbackChapterId,
    title: s.title,
    location: s.location,
    locationDetails: s.locationDetails,
    presentCharacterIds: s.presentCharacterKeys
      .map((k) => charKeyToId.get(k))
      .filter((x): x is string => Boolean(x)),
    mainAction: s.mainAction,
    requiredObjects: s.requiredObjects,
    forbiddenElements: s.forbiddenElements,
    cameraAngle: s.cameraAngle,
    shotType: s.shotType,
    composition: s.composition,
    lighting: s.lighting,
    mood: s.mood,
    storyText: s.storyText || s.narrationText,
    narrationText: s.narrationText,
    pauseAfterMs: 320,
    kenBurnsMotion: "auto",
    zoomPercent: 8,
    transition: idx === 0 ? "fade-black" : "crossfade",
    sfxVolume: 0.35,
    variations: [],
    imageStatus: "draft",
    audioStatus: "draft",
  }));

  return {
    title: bundle.title,
    premise: bundle.premise,
    chapters,
    characters,
    scenes,
  };
}

const RegeneratedChapterSchema = z.object({
  title: z.string().min(1),
  summary: z.string(),
  prose: z.string().min(1),
  updatedScenes: z.array(
    z.object({
      sceneId: z.string().optional(),
      title: z.string().min(1),
      narrationText: z.string().min(1),
      mainAction: z.string().min(1),
      location: z.string().min(1),
      mood: z.string().default(""),
    }),
  ),
});

export async function regenerateChapterWithGemini(
  project: ProjectData,
  chapterId: string,
  directionNote: string,
): Promise<z.infer<typeof RegeneratedChapterSchema>> {
  const chapter = project.chapters.find((c) => c.id === chapterId);
  if (!chapter) throw new Error("Chapter not found");
  const chapterScenes = project.scenes.filter((s) => s.chapterId === chapterId);
  const langName = project.narrationLanguage === "ru" ? "Russian" : "English";

  const schema = {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      summary: { type: Type.STRING },
      prose: { type: Type.STRING },
      updatedScenes: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            sceneId: { type: Type.STRING },
            title: { type: Type.STRING },
            narrationText: { type: Type.STRING },
            mainAction: { type: Type.STRING },
            location: { type: Type.STRING },
            mood: { type: Type.STRING },
          },
          required: ["title", "narrationText", "mainAction", "location"],
        },
      },
    },
    required: ["title", "summary", "prose", "updatedScenes"],
  };

  const contents = `Rewrite ONLY Chapter ${chapter.order} while preserving story continuity and character identities.
<project_context>
Title: ${project.title}
Genre: ${project.genre}
Style: ${project.storytellingStyle}
Language: ${langName}
Characters: ${project.characters.map((c) => `${c.name} (${c.role})`).join(", ")}
</project_context>
<chapter_to_rewrite>
Title: ${chapter.title}
Current summary: ${chapter.summary}
Current prose: ${chapter.prose}
Existing scenes in this chapter: ${JSON.stringify(
    chapterScenes.map((s) => ({ sceneId: s.id, title: s.title, narrationText: s.narrationText })),
  )}
</chapter_to_rewrite>
<user_direction>
${directionNote || "Improve pacing, emotional tension, and vivid sensory details."}
</user_direction>`;

  return callStructuredJson(
    "regenerate_chapter",
    `You rewrite a single chapter in ${langName} while keeping visual action fields in English and preserving existing sceneIds.`,
    contents,
    schema,
    RegeneratedChapterSchema,
  );
}

const ScenePolishSchema = z.object({
  mainAction: z.string().min(1),
  composition: z.string().min(1),
  lighting: z.string().min(1),
  requiredObjects: z.array(z.string()),
  forbiddenElements: z.array(z.string()),
});

export async function polishSceneVisualsWithGemini(
  project: ProjectData,
  scene: SceneItem,
): Promise<z.infer<typeof ScenePolishSchema>> {
  const present = project.characters.filter((c) => scene.presentCharacterIds.includes(c.id));
  const schema = {
    type: Type.OBJECT,
    properties: {
      mainAction: { type: Type.STRING },
      composition: { type: Type.STRING },
      lighting: { type: Type.STRING },
      requiredObjects: { type: Type.ARRAY, items: { type: Type.STRING } },
      forbiddenElements: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ["mainAction", "composition", "lighting", "requiredObjects", "forbiddenElements"],
  };

  const contents = `Refine the visual staging of this scene for maximum illustration clarity.
<scene_data>
Title: ${scene.title}
Location: ${scene.location} (${scene.locationDetails})
Shot: ${scene.shotType}, Angle: ${scene.cameraAngle}, Mood: ${scene.mood}
Narration: ${scene.narrationText}
Present characters: ${present.length ? present.map((c) => c.name).join(", ") : "NONE (empty scene)"}
</scene_data>`;

  return callStructuredJson(
    "polish_scene_visuals",
    "Return concise, concrete English visual staging descriptions for an illustrator. Never add absent characters.",
    contents,
    schema,
    ScenePolishSchema,
  );
}

export async function synthesizeGeminiTts(input: {
  text: string;
  voiceName: string;
  language: NarrationLanguage;
  mood?: string;
}): Promise<{ wavBuffer: Buffer; model: string }> {
  const started = performance.now();
  const ttsAi = getTtsAiClient();
  const styleHint =
    input.language === "ru"
      ? `Natural, expressive Russian audiobook narrator${input.mood ? `, mood: ${input.mood}` : ""}`
      : `Natural, expressive English documentary storyteller${input.mood ? `, mood: ${input.mood}` : ""}`;

  try {
    const response = await withGeminiRetry(() =>
      ttsAi.models.generateContent({
        model: TTS_MODEL,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: input.text.trim(),
                speechMetadata: {
                  style: styleHint,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: input.voiceName || "Charon",
              },
            },
          },
        },
      }),
    );

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error("Gemini TTS returned no audio data.");
    }

    const wavBuffer = Buffer.from(base64Audio, "base64");
    await logApiCall({
      provider: "gemini-tts",
      operation: "synthesize_narration",
      model: TTS_MODEL,
      status: "ok",
      latencyMs: performance.now() - started,
      detail: `Synthesized ${input.text.length} chars (${input.voiceName}, ${wavBuffer.length} bytes)`,
    });
    return { wavBuffer, model: TTS_MODEL };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logApiCall({
      provider: "gemini-tts",
      operation: "synthesize_narration",
      model: TTS_MODEL,
      status: "error",
      latencyMs: performance.now() - started,
      detail: msg,
    });
    throw new Error(`Gemini TTS failed: ${msg}`);
  }
}
