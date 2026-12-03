import { readFile } from "node:fs/promises";
import crypto from "node:crypto";
import type { ImageProviderKind, ProviderSettings, VideoAspect } from "../../src/shared/types.ts";
import { logApiCall } from "../services/logger.ts";
import { resolveMediaUrlToFile } from "../store.ts";

export interface ImageGenRequest {
  prompt: string;
  negativePrompt: string;
  aspect: VideoAspect;
  seed?: number;
  referenceImageUrls: string[];
}

export interface ImageGenResult {
  bytes: Buffer;
  mime: string;
  provider: ImageProviderKind;
  model: string;
  seed: number;
}

export interface ProviderHealthStatus {
  id: string;
  name: string;
  ok: boolean;
  detail: string;
}

function validateServiceUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// or https:// provider URLs are supported.");
  }
  if (parsed.hostname === "169.254.169.254") {
    throw new Error("Blocked metadata address.");
  }
  return parsed.toString().replace(/\/$/, "");
}

function dimsForAspect(aspect: VideoAspect): { width: number; height: number } {
  if (aspect === "9:16") return { width: 768, height: 1344 };
  if (aspect === "1:1") return { width: 1024, height: 1024 };
  return { width: 1344, height: 768 };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 45000): Promise<Response> {
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function generateViaComfyUI(settings: ProviderSettings, req: ImageGenRequest): Promise<ImageGenResult> {
  const baseUrl = validateServiceUrl(settings.comfyuiUrl);
  const { width, height } = dimsForAspect(req.aspect);
  const seed = req.seed ?? Math.floor(Math.random() * 2_000_000_000);
  const clientId = crypto.randomUUID();

  // Upload any active scene character reference images so custom workflows can consume them
  const uploadedRefs: string[] = [];
  for (const refUrl of req.referenceImageUrls.slice(0, 3)) {
    try {
      const filePath = resolveMediaUrlToFile(refUrl);
      const bytes = await readFile(filePath);
      const form = new FormData();
      form.append("image", new Blob([bytes], { type: "image/jpeg" }), `ref_${uploadedRefs.length + 1}.jpg`);
      const upRes = await fetchWithTimeout(`${baseUrl}/upload/image`, { method: "POST", body: form }, 15000);
      if (upRes.ok) {
        const upJson = (await upRes.json()) as { name?: string };
        if (upJson.name) uploadedRefs.push(upJson.name);
      }
    } catch {
      // Reference upload is best-effort if workflow does not declare LoadImage
    }
  }

  let workflow: Record<string, unknown>;
  if (settings.comfyuiWorkflowJson?.trim()) {
    const template = settings.comfyuiWorkflowJson
      .replaceAll("{{PROMPT}}", JSON.stringify(req.prompt).slice(1, -1))
      .replaceAll("{{NEGATIVE_PROMPT}}", JSON.stringify(req.negativePrompt).slice(1, -1))
      .replaceAll("{{WIDTH}}", String(width))
      .replaceAll("{{HEIGHT}}", String(height))
      .replaceAll("{{SEED}}", String(seed))
      .replaceAll("{{REF_IMAGE_1}}", uploadedRefs[0] ?? "");
    workflow = JSON.parse(template) as Record<string, unknown>;
  } else {
    workflow = {
      "3": {
        class_type: "KSampler",
        inputs: {
          seed,
          steps: 24,
          cfg: 7.0,
          sampler_name: "dpmpp_2m",
          scheduler: "karras",
          denoise: 1,
          model: ["4", 0],
          positive: ["6", 0],
          negative: ["7", 0],
          latent_image: ["5", 0],
        },
      },
      "4": {
        class_type: "CheckpointLoaderSimple",
        inputs: { ckpt_name: settings.comfyuiCheckpoint || "v1-5-pruned-emaonly.safetensors" },
      },
      "5": {
        class_type: "EmptyLatentImage",
        inputs: { width, height, batch_size: 1 },
      },
      "6": {
        class_type: "CLIPTextEncode",
        inputs: { text: req.prompt, clip: ["4", 1] },
      },
      "7": {
        class_type: "CLIPTextEncode",
        inputs: { text: req.negativePrompt, clip: ["4", 1] },
      },
      "8": {
        class_type: "VAEDecode",
        inputs: { samples: ["3", 0], vae: ["4", 2] },
      },
      "9": {
        class_type: "SaveImage",
        inputs: { filename_prefix: "openmanga_scene", images: ["8", 0] },
      },
    };
  }

  const promptRes = await fetchWithTimeout(
    `${baseUrl}/prompt`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: workflow, client_id: clientId }),
    },
    20000,
  );
  if (!promptRes.ok) {
    throw new Error(`ComfyUI /prompt HTTP ${promptRes.status}: ${(await promptRes.text()).slice(0, 220)}`);
  }
  const { prompt_id } = (await promptRes.json()) as { prompt_id?: string };
  if (!prompt_id) throw new Error("ComfyUI did not return a prompt_id");

  // Poll /history/{prompt_id}
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1200));
    const histRes = await fetchWithTimeout(`${baseUrl}/history/${encodeURIComponent(prompt_id)}`, { method: "GET" }, 10000);
    if (!histRes.ok) continue;
    const hist = (await histRes.json()) as Record<string, { outputs?: Record<string, { images?: { filename: string; subfolder: string; type: string }[] }> }>;
    const entry = hist[prompt_id];
    if (!entry?.outputs) continue;
    for (const nodeOut of Object.values(entry.outputs)) {
      const img = nodeOut.images?.[0];
      if (img) {
        const viewUrl = `${baseUrl}/view?filename=${encodeURIComponent(img.filename)}&subfolder=${encodeURIComponent(img.subfolder ?? "")}&type=${encodeURIComponent(img.type ?? "output")}`;
        const imgRes = await fetchWithTimeout(viewUrl, { method: "GET" }, 20000);
        if (!imgRes.ok) throw new Error(`ComfyUI /view HTTP ${imgRes.status}`);
        const bytes = Buffer.from(await imgRes.arrayBuffer());
        return {
          bytes,
          mime: imgRes.headers.get("content-type") || "image/png",
          provider: "comfyui",
          model: settings.comfyuiCheckpoint || "comfyui-workflow",
          seed,
        };
      }
    }
  }
  throw new Error("ComfyUI timed out waiting for rendered image output.");
}

async function generateViaA1111(settings: ProviderSettings, req: ImageGenRequest): Promise<ImageGenResult> {
  const baseUrl = validateServiceUrl(settings.a1111Url);
  const { width, height } = dimsForAspect(req.aspect);
  const seed = req.seed ?? Math.floor(Math.random() * 2_000_000_000);

  const payload = {
    prompt: req.prompt,
    negative_prompt: req.negativePrompt,
    width,
    height,
    steps: settings.a1111Steps || 24,
    cfg_scale: settings.a1111CfgScale || 6.5,
    sampler_name: settings.a1111Sampler || "DPM++ 2M Karras",
    seed,
    batch_size: 1,
  };

  const res = await fetchWithTimeout(
    `${baseUrl}/sdapi/v1/txt2img`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    180_000,
  );
  if (!res.ok) {
    throw new Error(`Stable Diffusion WebUI HTTP ${res.status}: ${(await res.text()).slice(0, 220)}`);
  }
  const data = (await res.json()) as { images?: string[] };
  const b64 = data.images?.[0];
  if (!b64) throw new Error("Stable Diffusion WebUI returned no image.");

  return {
    bytes: Buffer.from(b64, "base64"),
    mime: "image/png",
    provider: "a1111",
    model: settings.a1111Sampler || "sd-webui",
    seed,
  };
}

async function generateViaHuggingFace(settings: ProviderSettings, req: ImageGenRequest): Promise<ImageGenResult> {
  const token = process.env.HF_TOKEN;
  if (!token) {
    throw new Error("HF_TOKEN is not configured in environment secrets. Add HF_TOKEN or switch to ComfyUI / Automatic1111.");
  }
  const model = settings.hfModel?.trim() || "black-forest-labs/FLUX.1-schnell";
  const { width, height } = dimsForAspect(req.aspect);
  const seed = req.seed ?? Math.floor(Math.random() * 2_000_000_000);

  const res = await fetchWithTimeout(
    `https://router.huggingface.co/hf-inference/models/${encodeURIComponent(model).replace(/%2F/g, "/")}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: req.prompt,
        parameters: {
          negative_prompt: req.negativePrompt,
          width,
          height,
          seed,
        },
      }),
    },
    120_000,
  );

  if (!res.ok) {
    throw new Error(`HuggingFace Inference HTTP ${res.status}: ${(await res.text()).slice(0, 220)}`);
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  return {
    bytes,
    mime: res.headers.get("content-type") || "image/jpeg",
    provider: "huggingface",
    model,
    seed,
  };
}

async function generateViaOpenAICompat(settings: ProviderSettings, req: ImageGenRequest): Promise<ImageGenResult> {
  if (!settings.openaiCompatUrl?.trim()) {
    throw new Error("OpenAI-compatible image base URL is not configured in Export Settings.");
  }
  const baseUrl = validateServiceUrl(settings.openaiCompatUrl);
  const key = process.env.OPENAI_COMPAT_IMAGE_KEY || "local";
  const size = req.aspect === "9:16" ? "1024x1792" : req.aspect === "1:1" ? "1024x1024" : "1792x1024";
  const seed = req.seed ?? Math.floor(Math.random() * 2_000_000_000);

  const res = await fetchWithTimeout(
    `${baseUrl}/images/generations`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: settings.openaiCompatModel || "flux-schnell",
        prompt: req.prompt,
        size,
        response_format: "b64_json",
      }),
    },
    120_000,
  );

  if (!res.ok) {
    throw new Error(`OpenAI-compat image HTTP ${res.status}: ${(await res.text()).slice(0, 220)}`);
  }
  const json = (await res.json()) as { data?: { b64_json?: string; url?: string }[] };
  const first = json.data?.[0];
  if (first?.b64_json) {
    return {
      bytes: Buffer.from(first.b64_json, "base64"),
      mime: "image/png",
      provider: "openai-compat",
      model: settings.openaiCompatModel || "openai-compat",
      seed,
    };
  }
  throw new Error("Image server did not return b64_json image payload.");
}

export async function generateSceneImage(
  settings: ProviderSettings,
  req: ImageGenRequest,
  providerOverride?: ImageProviderKind,
): Promise<ImageGenResult> {
  const provider = providerOverride ?? settings.activeImageProvider;
  const started = performance.now();
  try {
    let result: ImageGenResult;
    switch (provider) {
      case "comfyui":
        result = await generateViaComfyUI(settings, req);
        break;
      case "a1111":
        result = await generateViaA1111(settings, req);
        break;
      case "huggingface":
        result = await generateViaHuggingFace(settings, req);
        break;
      case "openai-compat":
        result = await generateViaOpenAICompat(settings, req);
        break;
    }
    await logApiCall({
      provider: result.provider,
      operation: "generate_scene_image",
      model: result.model,
      status: "ok",
      latencyMs: performance.now() - started,
      detail: `Generated ${result.bytes.length} bytes (seed ${result.seed}, refs ${req.referenceImageUrls.length})`,
    });
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logApiCall({
      provider,
      operation: "generate_scene_image",
      model: settings.comfyuiCheckpoint || settings.hfModel || "image",
      status: "error",
      latencyMs: performance.now() - started,
      detail: msg,
    });
    throw err;
  }
}

export async function checkImageProvidersHealth(settings: ProviderSettings): Promise<ProviderHealthStatus[]> {
  const checks: ProviderHealthStatus[] = [];

  // ComfyUI probe
  try {
    const url = validateServiceUrl(settings.comfyuiUrl);
    const res = await fetchWithTimeout(`${url}/system_stats`, { method: "GET" }, 2000);
    checks.push({
      id: "comfyui",
      name: "ComfyUI",
      ok: res.ok,
      detail: res.ok ? `Connected (${url})` : `HTTP ${res.status}`,
    });
  } catch {
    checks.push({
      id: "comfyui",
      name: "ComfyUI",
      ok: false,
      detail: `Offline at ${settings.comfyuiUrl}`,
    });
  }

  // A1111 / Forge probe
  try {
    const url = validateServiceUrl(settings.a1111Url);
    const res = await fetchWithTimeout(`${url}/sdapi/v1/sd-models`, { method: "GET" }, 2000);
    checks.push({
      id: "a1111",
      name: "Stable Diffusion WebUI",
      ok: res.ok,
      detail: res.ok ? `Connected (${url})` : `HTTP ${res.status}`,
    });
  } catch {
    checks.push({
      id: "a1111",
      name: "Stable Diffusion WebUI",
      ok: false,
      detail: `Offline at ${settings.a1111Url}`,
    });
  }

  // HuggingFace token check
  checks.push({
    id: "huggingface",
    name: "HuggingFace Inference",
    ok: Boolean(process.env.HF_TOKEN),
    detail: process.env.HF_TOKEN ? `Configured (${settings.hfModel})` : "HF_TOKEN not set",
  });

  // OpenAI-compat check
  checks.push({
    id: "openai-compat",
    name: "OpenAI-Compatible Image",
    ok: Boolean(settings.openaiCompatUrl?.trim()),
    detail: settings.openaiCompatUrl?.trim() ? `Configured (${settings.openaiCompatUrl})` : "Endpoint URL not set",
  });

  return checks;
}
