# OpenManga Studio — AI Story & Video Production Studio

Built on the architectural foundations of [pr0h0/OpenManga](https://github.com/pr0h0/OpenManga), adapted into an independent, full-stack Node.js + React + FFmpeg production studio for illustrated stories, Russian narrated audio stories, and YouTube-ready MP4 videos.

## Production Pipeline

`STORY -> CHARACTERS -> SCENES -> IMAGE PROMPTS -> IMAGES -> NARRATION -> VIDEO -> EXPORT`

- **Story Generation (`server/providers/gemini.ts`)**: Uses free-tier Gemini (`gemini-4-hydrogen`) with strict structured JSON schemas, Zod validation + one-pass repair, and chapter-level regeneration without wiping approved assets.
- **Persistent Character Bible (`src/components/CharactersView.tsx`)**: Stores character appearance, clothing, immutable traits, reference images, and voice assignments independently from scenes.
- **Structured Prompt Compiler (`src/shared/promptCompiler.ts`)**: Separates `STYLE LOCK`, `CHARACTER LOCK` (strictly only characters marked present in the current scene), `LOCATION`, `SCENE ACTION`, `REQUIRED ELEMENTS`, `FORBIDDEN ELEMENTS`, and `REFERENCE IMAGES`. Absent characters and previous scene frames are never leaked into scene prompts.
- **Modular Image Providers (`server/providers/image.ts`)**:
  - **ComfyUI** REST API (`/system_stats`, `/upload/image`, `/prompt`, `/history/{id}`, `/view`)
  - **Stable Diffusion WebUI / Automatic1111 / Forge** (`/sdapi/v1/sd-models`, `/sdapi/v1/txt2img`)
  - **HuggingFace Inference** (`HF_TOKEN`)
  - **OpenAI-Compatible Image Endpoint** (`/images/generations`)
  - **Direct Artwork Upload** (`POST /api/upload`) into scene variation slots for comparison and approval locking.
- **Russian & Multilingual Narration (`server/providers/tts.ts`)**:
  - Built-in **Gemini 3.8 Flash Lite TTS** (`gemini-3.8-flash-lite-tts` via `v1beta`) for natural Russian & English narration with FFmpeg speed (`atempo`) and silence trimming.
  - Modular HTTP adapters for **Piper TTS** (recommended for offline local Russian voices such as `ru_RU-dmitri-medium` / `ru_RU-irina-medium`) and **Kokoro-82M** (compatible with OpenManga's `services/kokoro/app.py` for English/European languages).
- **FFmpeg Video Assembly (`server/services/ffmpeg.ts`)**:
  - `16:9` YouTube, `9:16` Shorts, and `1:1` Square exports (`720p` / `1080p`, `24` / `30` fps).
  - Ken Burns `zoompan` camera moves (`push-in`, `pull-out`, `pan-left`, `pan-right`, `pan-up`, `pan-down`, `static`) with per-scene section caching in `./data/cache/`.
  - Intro/outro title cards (`DejaVuSans-Bold` Cyrillic support), background music with `sidechaincompress` auto-ducking, per-scene SFX (`adelay`), EBU R128 `loudnorm` (`-16 LUFS`), burned-in `.ass` subtitles, `.srt` export, and YouTube chapters `.txt`.

## Running Locally

```bash
npm install
npm run dev
```

Set `GEMINI_API_KEY` in your environment (or AI Studio Secrets panel). Optional self-hosted endpoints (`COMFYUI_URL`, `SD_WEBUI_URL`, `PIPER_TTS_URL`, `KOKORO_URL`, `HF_TOKEN`) can be configured in `.env` or in **Export Settings**.
