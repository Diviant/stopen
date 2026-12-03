import crypto from "node:crypto";
import type { JobRecord } from "../../src/shared/types.ts";
import { listJobs, saveJobs } from "../store.ts";

const activeDedupeKeys = new Map<string, string>();
const jobRunners = new Map<string, () => Promise<void>>();

let jobsWriteChain: Promise<void> = Promise.resolve();
function mutateJobs(mutator: (jobs: JobRecord[]) => JobRecord[]): Promise<JobRecord[]> {
  const next = jobsWriteChain.then(async () => {
    const current = await listJobs();
    const updated = mutator(current);
    await saveJobs(updated);
    return updated;
  });
  jobsWriteChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export async function getJob(jobId: string): Promise<JobRecord | null> {
  const jobs = await listJobs();
  return jobs.find((j) => j.id === jobId) ?? null;
}

export async function runTrackedJob(
  params: {
    projectId: string;
    sceneId?: string;
    kind: JobRecord["kind"];
    label: string;
    dedupeKey: string;
  },
  fn: (setProgress: (progress: number) => Promise<void>) => Promise<void>,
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
  const runner = () =>
    fn(async (progress) => {
      const clamped = Math.max(10, Math.min(99, Math.round(progress)));
      await mutateJobs((latest) =>
        latest.map((j) => (j.id === job.id ? { ...j, progress: clamped, updatedAt: new Date().toISOString() } : j)),
      );
    });
  jobRunners.set(job.id, runner);

  await mutateJobs((jobs) => [job, ...jobs]);

  try {
    await runner();
    await mutateJobs((latest) =>
      latest.map((j) =>
        j.id === job.id ? { ...j, status: "completed" as const, progress: 100, updatedAt: new Date().toISOString() } : j,
      ),
    );
    return { ...job, status: "completed", progress: 100 };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await mutateJobs((latest) =>
      latest.map((j) =>
        j.id === job.id ? { ...j, status: "failed" as const, error: message, updatedAt: new Date().toISOString() } : j,
      ),
    );
    throw err;
  } finally {
    activeDedupeKeys.delete(params.dedupeKey);
  }
}

export async function startBackgroundTrackedJob(
  params: {
    projectId: string;
    sceneId?: string;
    kind: JobRecord["kind"];
    label: string;
    dedupeKey: string;
  },
  fn: (setProgress: (progress: number) => Promise<void>) => Promise<void>,
): Promise<JobRecord> {
  const existingId = activeDedupeKeys.get(params.dedupeKey);
  if (existingId) {
    const existingJob = await getJob(existingId);
    if (existingJob) return existingJob;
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
  const runner = () =>
    fn(async (progress) => {
      const clamped = Math.max(10, Math.min(99, Math.round(progress)));
      await mutateJobs((latest) =>
        latest.map((j) => (j.id === job.id ? { ...j, progress: clamped, updatedAt: new Date().toISOString() } : j)),
      );
    });
  jobRunners.set(job.id, runner);

  await mutateJobs((jobs) => [job, ...jobs]);

  void (async () => {
    try {
      await runner();
      await mutateJobs((latest) =>
        latest.map((j) =>
          j.id === job.id
            ? { ...j, status: "completed" as const, progress: 100, updatedAt: new Date().toISOString() }
            : j,
        ),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await mutateJobs((latest) =>
        latest.map((j) =>
          j.id === job.id ? { ...j, status: "failed" as const, error: message, updatedAt: new Date().toISOString() } : j,
        ),
      );
    } finally {
      activeDedupeKeys.delete(params.dedupeKey);
    }
  })();

  return job;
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
  await mutateJobs((list) =>
    list.map((j) =>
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
    ),
  );

  try {
    await runner();
    const after = await mutateJobs((list) =>
      list.map((j) =>
        j.id === jobId ? { ...j, status: "completed" as const, progress: 100, updatedAt: new Date().toISOString() } : j,
      ),
    );
    return after.find((j) => j.id === jobId)!;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await mutateJobs((list) =>
      list.map((j) =>
        j.id === jobId ? { ...j, status: "failed" as const, error: msg, updatedAt: new Date().toISOString() } : j,
      ),
    );
    throw err;
  } finally {
    activeDedupeKeys.delete(existing.dedupeKey);
  }
}
