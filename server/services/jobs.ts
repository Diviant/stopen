import crypto from "node:crypto";
import type { JobRecord } from "../../src/shared/types.ts";
import { listJobs, saveJobs } from "../store.ts";

const activeDedupeKeys = new Map<string, string>();
const jobRunners = new Map<string, () => Promise<void>>();

export async function runTrackedJob(
  params: {
    projectId: string;
    sceneId?: string;
    kind: JobRecord["kind"];
    label: string;
    dedupeKey: string;
  },
  fn: () => Promise<void>,
): Promise<JobRecord> {
  if (activeDedupeKeys.has(params.dedupeKey)) {
    throw new Error(`A job for "${params.label}" is already running.`);
  }

  const now = new Date().toISOString();
  const job: JobRecord = {
    id: crypto.randomUUID(),
    projectId: params.projectId,
    sceneId: params.sceneId,
    kind: params.kind,
    label: params.label,
    status: "running",
    progress: 10,
    dedupeKey: params.dedupeKey,
    attempts: 1,
    createdAt: now,
    updatedAt: now,
  };

  activeDedupeKeys.set(params.dedupeKey, job.id);
  jobRunners.set(job.id, fn);

  const jobs = await listJobs();
  await saveJobs([job, ...jobs]);

  try {
    await fn();
    const latest = await listJobs();
    const updated = latest.map((j) =>
      j.id === job.id ? { ...j, status: "completed" as const, progress: 100, updatedAt: new Date().toISOString() } : j,
    );
    await saveJobs(updated);
    return { ...job, status: "completed", progress: 100 };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const latest = await listJobs();
    const updated = latest.map((j) =>
      j.id === job.id ? { ...j, status: "failed" as const, error: message, updatedAt: new Date().toISOString() } : j,
    );
    await saveJobs(updated);
    throw err;
  } finally {
    activeDedupeKeys.delete(params.dedupeKey);
  }
}

export async function retryTrackedJob(jobId: string): Promise<JobRecord> {
  const jobs = await listJobs();
  const existing = jobs.find((j) => j.id === jobId);
  if (!existing) throw new Error("Job not found");
  const runner = jobRunners.get(jobId);
  if (!runner) {
    throw new Error("This task was interrupted by a server restart; re-trigger it directly from the scene or editor.");
  }
  if (activeDedupeKeys.has(existing.dedupeKey)) {
    throw new Error("Task is already running.");
  }

  activeDedupeKeys.set(existing.dedupeKey, existing.id);
  const runningList = jobs.map((j) =>
    j.id === jobId
      ? {
          ...j,
          status: "running" as const,
          attempts: j.attempts + 1,
          error: undefined,
          progress: 15,
          updatedAt: new Date().toISOString(),
        }
      : j,
  );
  await saveJobs(runningList);

  try {
    await runner();
    const after = await listJobs();
    const doneList = after.map((j) =>
      j.id === jobId ? { ...j, status: "completed" as const, progress: 100, updatedAt: new Date().toISOString() } : j,
    );
    await saveJobs(doneList);
    return doneList.find((j) => j.id === jobId)!;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const after = await listJobs();
    const failList = after.map((j) =>
      j.id === jobId ? { ...j, status: "failed" as const, error: msg, updatedAt: new Date().toISOString() } : j,
    );
    await saveJobs(failList);
    throw err;
  } finally {
    activeDedupeKeys.delete(existing.dedupeKey);
  }
}
