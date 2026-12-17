// A short-lived local worker. Only the explicit setup command can download weights.
import { spawnSync } from "node:child_process";
import { verifyModels, models } from "./files.mjs";
import manifest from "./manifest.json" with { type: "json" };
globalThis.fetch = async () => { throw Error("Offline speech only"); };
if (!(await verifyModels())) process.exit(10);

const { env, AutoTokenizer, StyleTextToSpeech2Model } = await import("@huggingface/transformers");
env.allowRemoteModels = false;
env.useFSCache = false;
const { KokoroTTS } = await import("kokoro-js");
const engine = new KokoroTTS(
  await StyleTextToSpeech2Model.from_pretrained(models, {
    dtype: "q8", device: "cpu", local_files_only: true,
    session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
  }),
  await AutoTokenizer.from_pretrained(models, { local_files_only: true }),
);
let body = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) body += chunk;
const phrases = JSON.parse(body);
const rate = 24000, pcm = [], cues = [];
let count = 0;
for (const text of phrases) {
  const { audio, sampling_rate } = await engine.generate(text, { voice: manifest.speaker });
  if (sampling_rate !== rate || !audio.length || !audio.every(Number.isFinite) ||
    !audio.some(v => Math.abs(v) > 0.002)) process.exit(11);
  if (count) {
    const gap = Math.round(rate * 0.08);
    pcm.push(Buffer.alloc(gap * 4));
    count += gap;
  }
  const start = count / rate;
  count += audio.length;
  if (count > rate * 90) process.exit(12);
  cues.push({ text, start, end: count / rate });
  pcm.push(Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength));
}

// Seekable output lets FFmpeg write valid duration and encoder-delay metadata.
const encoded = spawnSync("ffmpeg", [
  "-v", "error", "-f", "f32le", "-ar", String(rate), "-ac", "1", "-i", "pipe:0",
  "-c:a", "libmp3lame", "-b:a", "96k", "narration.mp3",
], { input: Buffer.concat(pcm), timeout: 20_000 });
if (encoded.status !== 0) process.exit(13);
process.stdout.write(JSON.stringify(cues));
