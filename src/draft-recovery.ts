import { copyLimits, type LaunchCopy } from "../shared/launch-copy";
import type { Job } from "../shared/types";

export type DraftRecovery = {
  copy: LaunchCopy;
  baseline: LaunchCopy;
  expectedUpdatedAt: string | null;
};

const prefix = "sudo-draft-recovery:v1:";
const fields = Object.keys(copyLimits) as (keyof LaunchCopy)[];
const maxEntries = 24;

export function recoveryKey(job: Job): string {
  return `${prefix}${job.id}:${job.positioning?.generatedAt ?? ""}:${job.selectedAngle}`;
}

export const recoveryLimit = (field: keyof LaunchCopy) => copyLimits[field] * 2;

function isCopy(input: unknown): input is LaunchCopy {
  if (!input || typeof input !== "object") return false;
  const value = input as Partial<LaunchCopy>;
  return fields.every(key => typeof value[key] === "string" && value[key]!.length <= recoveryLimit(key));
}

export function sameCopy(a: LaunchCopy, b: LaunchCopy): boolean {
  return fields.every(key => a[key] === b[key]);
}

export function parseRecovery(raw: string | null): DraftRecovery | undefined {
  if (!raw || raw.length > 65_536) return undefined;
  try {
    const parsed: Partial<DraftRecovery> = JSON.parse(raw);
    if (typeof parsed !== "object" || !parsed || !isCopy(parsed.copy) || !isCopy(parsed.baseline)) return;
    const stamp = parsed.expectedUpdatedAt;
    if (stamp !== null && (typeof stamp !== "string" || stamp.length > 32 || !Number.isFinite(Date.parse(stamp)))) return;
    if (sameCopy(parsed.copy, parsed.baseline)) return;
    return { copy: parsed.copy, baseline: parsed.baseline, expectedUpdatedAt: stamp };
  } catch {
    return undefined;
  }
}

export type DraftBuffers = Map<string, DraftRecovery>;

export function readRecovery(job: Job, memory: DraftBuffers) {
  const key = recoveryKey(job);
  if (memory.has(key)) {
    let stored = false;
    if (job.inspection?.private === false) {
      try { stored = parseRecovery(sessionStorage.getItem(key)) !== undefined; } catch {}
    }
    return { recovery: memory.get(key), stored };
  }
  if (job.inspection?.private !== false) return { recovery: undefined, stored: false };
  try {
    const recovery = parseRecovery(sessionStorage.getItem(key));
    return { recovery, stored: !!recovery };
  } catch {
    return { recovery: undefined, stored: false };
  }
}

export function writeRecovery(job: Job, memory: DraftBuffers, recovery: DraftRecovery): boolean {
  const key = recoveryKey(job);
  // Keep edits across in-app navigation. Private repos never go to storage.
  memory.delete(key);
  memory.set(key, recovery);
  if (memory.size > maxEntries) memory.delete(memory.keys().next().value!);
  if (job.inspection?.private !== false) return false;
  try {
    const raw = JSON.stringify(recovery);
    if (!parseRecovery(raw)) return false;
    sessionStorage.setItem(key, raw);
    return true;
  } catch {
    return false;
  }
}

export function clearRecovery(job: Job, memory: DraftBuffers, onlyCopy?: LaunchCopy) {
  const key = recoveryKey(job);
  const current = readRecovery(job, memory).recovery;
  if (onlyCopy && current && !sameCopy(current.copy, onlyCopy)) return;
  memory.delete(key);
  if (job.inspection?.private === false) {
    try { sessionStorage.removeItem(key); } catch {}
  }
}

export function clearJobRecovery(id: string, memory: DraftBuffers) {
  const jobPrefix = `${prefix}${id}:`;
  for (const key of memory.keys()) if (key.startsWith(jobPrefix)) memory.delete(key);
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(jobPrefix)) sessionStorage.removeItem(key);
    }
  } catch {}
}
