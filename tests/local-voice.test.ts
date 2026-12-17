import test from "node:test";
import assert from "node:assert/strict";
import { localVoiceAvailable, splitScript } from "../server/local-voice";
import { localProvenance } from "../server/local-voice";
import { buildLaunchKit } from "../server/launch-pack";
import { packJob } from "./fixtures/pack-job";

test("local voice remains opt-in, unavailable on hosted demos or without FFmpeg/assets", () => {
  assert.equal(localVoiceAvailable(true, true), false);
  assert.equal(localVoiceAvailable(false, false), false);
  assert.equal(localVoiceAvailable(false, true, "tests/fixtures"), false);
});

test("caption splits preserve short phrases and reject out-of-budget or empty speech", () => {
  const lines = splitScript("What happens next?\n A launch kit, with captions. " + "word ".repeat(32));
  assert.deepEqual(lines.slice(0, 2), ["What happens next?", "A launch kit, with captions."]);
  assert.equal(lines.slice(2).join(" "), "word ".repeat(32).trim());
  assert.ok(lines.every(line => line.length <= 72 && line.split(" ").length <= 11));
  for (const text of ["tiny", "       ", ".".repeat(20), "a".repeat(73), "one. ".repeat(21), "h ".repeat(301)])
    assert.throws(() => splitScript(text));
});

test("local speech retains provenance in the receipt and disappears from the ZIP after edits", () => {
  const job = packJob();
  job.narrationScript = job.drafts!.narration;
  job.artifacts = [{ type: "narration", url: "media/narration.mp3", provenance: localProvenance.narration }];
  const assets = { narration: Buffer.from("fixture"), captions: Buffer.from("fixture") };
  const first = buildLaunchKit(job, assets);
  assert.match(Buffer.from(first.files["receipt.json"]).toString(), /Local Kokoro/);
  assert.ok(first.files["media/narration.mp3"]);
  job.drafts!.narration = "Changed after recording.";
  const second = buildLaunchKit(job, assets);
  assert.deepEqual(second.manifest.stale, ["media/narration.mp3", "media/captions.srt"]);
});
