import { mkdir, writeFile, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { zipSync } from "fflate";
import type { Job, Phase } from "../shared/types";
import { localProvenance, narrateLocally } from "./local-voice";
import { buildLaunchKit } from "./launch-pack";
import { safeError } from "./errors";

const script = "Your project is on GitHub. What happens next? Sudo Launch turns a script into a voiceover. The voice runs on your laptop. You get a launch kit with timed captions.";
const audience = "Solo developers";
const link = "https://github.com/alokrajshahi04/sudo-ai";
const phases: Phase[] = ["inspect", "analyze", "music", "research", "position", "verify", "recording", "narrate", "render", "carousel"];

try {
  const { audio, cues, srt } = await narrateLocally(script);
  const now = new Date().toISOString();
  const job: Job = {
    id: "offline-sample", name: "Sudo Launch", repository: link, launchMode: "prototype",
    brief: "A local voiceover for a developer's next launch.", selectedAngle: 0,
    createdAt: now, expiresAt: now, modelPreference: "custom",
    phases: Object.fromEntries(phases.map(p => [p, { state: p === "narrate" ? "completed" : "idle" }])) as Job["phases"],
    positioning: {
      provider: "template", model: null, generatedAt: now,
      limitations: ["Offline example. The script and posts were written in advance; no repository inspection, LLM or publication."],
      angles: [{
        title: "A voice for your next release", audience, rationale: "One self-contained demo.",
        evidenceIds: [], narration: script,
        linkedin: "I wanted a way to hear a launch script without sending it to a voice service. This sample runs Kokoro locally and packages the MP3, phrase captions and editable posts together. What would you change in the script?\n\n" + link,
        x: "This voiceover was generated on a CPU, without a speech API. Sudo Launch puts the MP3, captions and script in one ZIP. " + link,
      }],
    },
    narrationScript: script, captions: cues,
    artifacts: (["narration", "captions"] as const).map(type => ({
      type, url: type === "narration" ? "media/narration.mp3" : "media/captions.srt",
      provenance: localProvenance[type],
    })),
  };
  const { files } = buildLaunchKit(job, { narration: audio, captions: srt });
  await mkdir(".local", { recursive: true });
  const dir = await mkdtemp(".local/voice-demo-");
  await Promise.all([
    writeFile(join(dir, "launch-kit.zip"), zipSync(files, { level: 0 })),
    writeFile(join(dir, "narration.mp3"), audio),
    writeFile(join(dir, "captions.srt"), srt),
  ]);
  console.log("Offline sample · " + cues.at(-1)!.end.toFixed(1) + " s · " + cues.length + " phrases · " + dir);
} catch (error) {
  console.error(safeError(error));
  process.exitCode = 1;
}
