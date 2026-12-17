import assert from "node:assert/strict";
import test from "node:test";
import { parseRecovery, recoveryKey, readRecovery, writeRecovery, clearRecovery, clearJobRecovery, type DraftBuffers } from "../src/draft-recovery";
import { selectedCopy } from "../shared/launch-copy";
import { packJob } from "./fixtures/pack-job";

test("recovery is scoped to project, story, and revision; private stays in memory", () => {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem(key: string) { return values.get(key) ?? null; },
    setItem(key: string, value: string) { values.set(key, value); },
    removeItem(key: string) { values.delete(key); },
    get length() { return values.size; },
    key(index: number) { return [...values.keys()][index] ?? null; },
  } });
  const job = packJob();
  job.inspection = { private: false } as NonNullable<typeof job.inspection>;
  const baseline = selectedCopy(job);
  const sample = { baseline, copy: { ...baseline, x: "Open a new public draft" }, expectedUpdatedAt: job.drafts!.updatedAt };
  const memory: DraftBuffers = new Map();
  try {
    assert.equal(writeRecovery(job, memory, sample), true);
    assert.deepEqual(readRecovery(job, new Map()), { recovery: sample, stored: true });
    const alternate = { ...job, selectedAngle: 1 };
    assert.equal(readRecovery(alternate, memory).recovery, undefined);
    const other = { ...job, id: "second-job" };
    assert.equal(readRecovery(other, memory).recovery, undefined);
    assert.equal(writeRecovery(other, memory, sample), true);
    const regenerated = { ...job, positioning: { ...job.positioning!, generatedAt: "2026-10-10T07:00:00Z" } };
    assert.equal(readRecovery(regenerated, memory).recovery, undefined);
    const confidential = { ...job, id: "private", inspection: { ...job.inspection!, private: true } };
    assert.equal(writeRecovery(confidential, memory, sample), false);
    assert.equal(values.has(recoveryKey(confidential)), false);
    assert.deepEqual(readRecovery(confidential, memory), { recovery: sample, stored: false });
    clearRecovery(job, memory, { ...sample.copy, x: "a different edit" });
    assert.deepEqual(readRecovery(job, memory).recovery, sample);
    clearJobRecovery(job.id, memory);
    assert.equal(readRecovery(job, memory).recovery, undefined);
    assert.deepEqual(readRecovery(other, new Map()).recovery, sample);
  } finally {
    Reflect.deleteProperty(globalThis, "sessionStorage");
  }
});

test("rejects damaged, oversized or unchanged recovery; blocked storage keeps a memory copy", () => {
  const job = packJob();
  job.inspection = { private: false } as NonNullable<typeof job.inspection>;
  const baseline = selectedCopy(job);
  const sample = { baseline, copy: { ...baseline, x: "Safe local text" }, expectedUpdatedAt: null };
  assert.deepEqual(parseRecovery(JSON.stringify(sample)), sample);
  for (const raw of ["bad json", "null", "{}", JSON.stringify({ ...sample, copy: baseline }),
    JSON.stringify({ ...sample, expectedUpdatedAt: "invalid date" }),
    JSON.stringify({ ...sample, copy: { ...baseline, x: "x".repeat(561) } })]) {
    assert.equal(parseRecovery(raw), undefined);
  }
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, get() { throw new Error("blocked"); } });
  const memory: DraftBuffers = new Map();
  try {
    assert.equal(writeRecovery(job, memory, sample), false);
    assert.deepEqual(readRecovery(job, memory), { recovery: sample, stored: false });
    assert.doesNotThrow(() => clearRecovery(job, memory));
    assert.equal(readRecovery(job, memory).recovery, undefined);
  } finally {
    Reflect.deleteProperty(globalThis, "sessionStorage");
  }
});
