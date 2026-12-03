import { appendFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import crypto from "node:crypto";
import type { ApiLogRecord } from "../../src/shared/types.ts";

const DATA_DIR = process.env.DATA_DIR ? join(process.cwd(), process.env.DATA_DIR) : join(process.cwd(), "data");
const LOG_DIR = join(DATA_DIR, "logs");
const LOG_FILE = join(LOG_DIR, "requests.jsonl");

function redactSecrets(text: string): string {
  return text
    .replace(/(AIza[0-9A-Za-z_-]{20,})/g, "[REDACTED_KEY]")
    .replace(/(sk-[0-9A-Za-z_-]{16,})/g, "[REDACTED_KEY]")
    .replace(/(hf_[0-9A-Za-z_-]{16,})/g, "[REDACTED_KEY]")
    .replace(/(Bearer\s+[0-9A-Za-z._-]+)/gi, "Bearer [REDACTED]");
}

export async function logApiCall(entry: Omit<ApiLogRecord, "id" | "timestamp">): Promise<ApiLogRecord> {
  await mkdir(LOG_DIR, { recursive: true });
  const record: ApiLogRecord = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    provider: entry.provider,
    operation: entry.operation,
    model: entry.model,
    status: entry.status,
    latencyMs: Math.round(entry.latencyMs),
    detail: redactSecrets(entry.detail).slice(0, 400),
  };
  await appendFile(LOG_FILE, `${JSON.stringify(record)}\n`, "utf8");
  return record;
}

export async function readApiLogs(limit = 80): Promise<ApiLogRecord[]> {
  try {
    const raw = await readFile(LOG_FILE, "utf8");
    const lines = raw.trim().split("\n").filter(Boolean);
    return lines
      .slice(-limit)
      .reverse()
      .map((line) => {
        try {
          return JSON.parse(line) as ApiLogRecord;
        } catch {
          return null;
        }
      })
      .filter((x): x is ApiLogRecord => x !== null);
  } catch {
    return [];
  }
}
