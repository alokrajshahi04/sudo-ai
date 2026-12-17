import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import manifest from "../voice/manifest.json";
import { AppError } from "./errors";
import { captionsSrt } from "./media";

const root = fileURLToPath(new URL("../voice/", import.meta.url));
const setupError = "Local voice is not ready. Check FFmpeg, reinstall the optional voice package and verify the model. No paid fallback was used.";
export const localProvenance = {
  narration: "Local Kokoro-82M v1.0 (q8, af_heart). Synthetic English voice; no cloning or speech API.",
  captions: "Timed to the audio samples of each locally generated Kokoro phrase, not individual words.",
};

// Lightweight discovery only. The worker verifies every asset's SHA-256 before inference.
export function localVoiceAvailable(hosted: boolean, ffmpeg: boolean, directory = root) {
  if (hosted || !ffmpeg) return false;
  try {
    return ["kokoro-js", "@huggingface/transformers", "onnxruntime-node"].every(
      pkg => existsSync(join(directory, "node_modules", pkg, "package.json")),
    ) && existsSync(join(directory, "node_modules/kokoro-js/voices", manifest.speaker + ".bin"))
      && Object.entries(manifest.files).every(([path, [size]]) =>
        statSync(join(directory, "models", path)).size === size);
  } catch { return false; }
}

export function splitScript(script: string) {
  if (script.trim().length < 10 || script.length > 600 || !/[a-z]/i.test(script))
    throw new AppError(400, "Use 10–600 characters of English narration.");
  const phrases: string[] = [];
  for (const sentence of script.trim().split(/(?<=[.!?])\s+|[\r\n]+/u)) {
    const words = sentence.trim().split(/\s+/).filter(Boolean);
    while (words.length) {
      // Balance the last few words rather than leaving one isolated at the end.
      let n = Math.ceil(words.length / Math.ceil(words.length / 11));
      while (n > 1 && words.slice(0, n).join(" ").length > 72) n--;
      const phrase = words.splice(0, n).join(" ");
      if (phrase.length > 72 || !/[a-z0-9]/i.test(phrase) || phrases.length >= 20)
        throw new AppError(400, "Use short spoken phrases. Spell out links and keep the script under 20 phrases.");
      phrases.push(phrase);
    }
  }
  return phrases;
}

const cuesSchema = z.array(z.object({
  text: z.string(), start: z.number().nonnegative(), end: z.number().positive().max(90),
})).min(1).max(20);
let active = false;
export async function narrateLocally(script: string) {
  const phrases = splitScript(script);
  if (!localVoiceAvailable(false, true)) throw new AppError(409, setupError);
  if (active) throw new AppError(429, "Another local narration is running. Try again shortly.");
  active = true;
  let dir: string | undefined;
  try {
    dir = await mkdtemp(join(tmpdir(), "sudo-voice-"));
    const temporary = dir;
    const json = await new Promise<string>((resolve, reject) => {
      const worker = execFile(process.execPath, [join(root, "speak.mjs")], {
        cwd: temporary, timeout: 180_000, killSignal: "SIGKILL", maxBuffer: 96_000,
        // No server keys, auth files, launch script or inherited Node options in argv/env.
        env: {
          PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
          TEMP: temporary, TMPDIR: temporary, TMP: temporary,
        },
      }, (err, stdout) => {
        if (!err) return resolve(stdout);
        if (err.code === 12) return reject(new AppError(422, "Shorten the narration to under 90 seconds."));
        reject(new AppError(422, err.killed
          ? "Local generation timed out. Try a shorter English script."
          : setupError));
      });
      worker.stdin?.on("error", () => {}); // Early failure is reported by execFile.
      worker.stdin?.end(JSON.stringify(phrases));
    });
    const cues = cuesSchema.parse(JSON.parse(json));
    if (cues.length !== phrases.length || cues.some((cue, i) =>
      cue.text !== phrases[i] || cue.end <= cue.start || cue.start < (cues[i - 1]?.end || 0)))
      throw new AppError(422, "Local narration timing failed validation.");
    const audio = await readFile(join(dir, "narration.mp3"));
    if (!audio.length || audio.length > 5_000_000) throw new AppError(422, "Local audio failed validation.");
    return { audio, cues, srt: Buffer.from(captionsSrt(cues)) };
  } finally {
    active = false;
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
