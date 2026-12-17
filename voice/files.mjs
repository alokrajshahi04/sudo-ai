import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import manifest from "./manifest.json" with { type: "json" };

export const models = join(import.meta.dirname, "models");
const voicePath = join(import.meta.dirname, "node_modules", "kokoro-js", "voices", manifest.speaker + ".bin");

export async function verify(path, size, checksum) {
  try {
    if ((await stat(path)).size !== size) return false;
    const digest = createHash("sha256");
    for await (const chunk of createReadStream(path)) digest.update(chunk);
    return digest.digest("hex") === checksum;
  } catch {
    return false;
  }
}

export function verifySpeaker() {
  return verify(voicePath, 522240, manifest.speakerSha256);
}

export async function verifyModels() {
  if (!(await verifySpeaker())) return false;
  for (const [name, [size, digest]] of Object.entries(manifest.files))
    if (!(await verify(join(models, name), size, digest))) return false;
  return true;
}
