import type { NarrationLanguage, ProviderSettings, TtsProviderKind } from "../../src/shared/types.ts";
import { logApiCall } from "../services/logger.ts";
import { synthesizeGeminiTts } from "./gemini.ts";
import type { ProviderHealthStatus } from "./image.ts";

export interface TtsSynthRequest {
  text: string;
  voiceId: string;
  language: NarrationLanguage;
  mood?: string;
}

export interface TtsSynthResult {
  wavBuffer: Buffer;
  provider: TtsProviderKind;
  model: string;
}

function validateServiceUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// or https:// TTS URLs are supported.");
  }
  if (parsed.hostname === "169.254.169.254") {
    throw new Error("Blocked metadata address.");
  }
  return parsed.toString().replace(/\/$/, "");
}

async function synthesizeViaPiper(settings: ProviderSettings, req: TtsSynthRequest): Promise<TtsSynthResult> {
  const baseUrl = validateServiceUrl(settings.piperUrl);
  const started = performance.now();
  try {
    const res = await fetch(baseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: req.text,
        voice: settings.piperVoice || "ru_RU-dmitri-medium",
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) {
      throw new Error(`Piper TTS HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }
    const wavBuffer = Buffer.from(await res.arrayBuffer());
    await logApiCall({
      provider: "piper",
      operation: "synthesize_narration",
      model: settings.piperVoice || "piper",
      status: "ok",
      latencyMs: performance.now() - started,
      detail: `Synthesized ${req.text.length} chars via Piper`,
    });
    return { wavBuffer, provider: "piper", model: settings.piperVoice || "piper" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logApiCall({
      provider: "piper",
      operation: "synthesize_narration",
      model: settings.piperVoice || "piper",
      status: "error",
      latencyMs: performance.now() - started,
      detail: msg,
    });
    throw err;
  }
}

async function synthesizeViaKokoro(settings: ProviderSettings, req: TtsSynthRequest): Promise<TtsSynthResult> {
  if (req.language === "ru") {
    throw new Error("Kokoro-82M supports English, Spanish, French, Italian, Portuguese, and Hindi — switch to Gemini TTS or Piper TTS for Russian.");
  }
  const baseUrl = validateServiceUrl(settings.kokoroUrl);
  const started = performance.now();
  try {
    const res = await fetch(`${baseUrl}/synthesize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: req.text,
        voice: settings.kokoroVoice || "af_heart",
        speed: 1.0,
        format: "wav",
        language: req.language,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      throw new Error(`Kokoro TTS HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }
    const wavBuffer = Buffer.from(await res.arrayBuffer());
    await logApiCall({
      provider: "kokoro",
      operation: "synthesize_narration",
      model: settings.kokoroVoice || "kokoro-82m",
      status: "ok",
      latencyMs: performance.now() - started,
      detail: `Synthesized ${req.text.length} chars via Kokoro`,
    });
    return { wavBuffer, provider: "kokoro", model: settings.kokoroVoice || "kokoro-82m" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logApiCall({
      provider: "kokoro",
      operation: "synthesize_narration",
      model: settings.kokoroVoice || "kokoro-82m",
      status: "error",
      latencyMs: performance.now() - started,
      detail: msg,
    });
    throw err;
  }
}

export async function synthesizeNarrationAudio(
  settings: ProviderSettings,
  req: TtsSynthRequest,
  providerOverride?: TtsProviderKind,
): Promise<TtsSynthResult> {
  const provider = providerOverride ?? settings.activeTtsProvider;
  if (provider === "piper") return synthesizeViaPiper(settings, req);
  if (provider === "kokoro") return synthesizeViaKokoro(settings, req);
  const res = await synthesizeGeminiTts({
    text: req.text,
    voiceName: req.voiceId,
    language: req.language,
    mood: req.mood,
  });
  return {
    wavBuffer: res.wavBuffer,
    provider: "gemini",
    model: res.model,
  };
}

export async function checkTtsProvidersHealth(settings: ProviderSettings): Promise<ProviderHealthStatus[]> {
  const out: ProviderHealthStatus[] = [
    {
      id: "gemini",
      name: "Gemini 3.8 TTS (Russian & Multilingual)",
      ok: Boolean(process.env.GEMINI_API_KEY),
      detail: process.env.GEMINI_API_KEY ? "Ready (gemini-3.8-flash-lite-tts)" : "GEMINI_API_KEY not set",
    },
  ];

  try {
    const url = validateServiceUrl(settings.piperUrl);
    const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(1800) });
    out.push({
      id: "piper",
      name: "Piper TTS (Local Russian)",
      ok: res.ok || res.status === 405,
      detail: `Reachable (${url})`,
    });
  } catch {
    out.push({
      id: "piper",
      name: "Piper TTS (Local Russian)",
      ok: false,
      detail: `Offline at ${settings.piperUrl}`,
    });
  }

  try {
    const url = validateServiceUrl(settings.kokoroUrl);
    const res = await fetch(`${url}/health`, { method: "GET", signal: AbortSignal.timeout(1800) });
    out.push({
      id: "kokoro",
      name: "Kokoro-82M (Local EN/EU)",
      ok: res.ok,
      detail: res.ok ? `Ready (${url})` : `HTTP ${res.status}`,
    });
  } catch {
    out.push({
      id: "kokoro",
      name: "Kokoro-82M (Local EN/EU)",
      ok: false,
      detail: `Offline at ${settings.kokoroUrl}`,
    });
  }

  return out;
}
