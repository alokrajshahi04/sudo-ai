import { mkdir, open, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { models, verify, verifySpeaker } from "./files.mjs";
import manifest from "./manifest.json" with { type: "json" };

async function install(name, [size, sha]) {
  const dest = join(models, name);
  if (await verify(dest, size, sha)) return;
  await mkdir(dirname(dest), { recursive: true });
  const temp = dest + "." + randomUUID() + ".part";
  try {
    const response = await fetch(
      "https://huggingface.co/" + manifest.repo + "/resolve/" + manifest.revision + "/" + name,
      { signal: AbortSignal.timeout(300_000) }
    );
    if (!response.ok || !response.body) throw Error("Download failed");
    const file = await open(temp, "wx", 0o600);
    try {
      let received = 0;
      for await (const chunk of response.body) {
        received += chunk.length;
        if (received > size) throw Error("Unexpected size");
        await file.writeFile(chunk);
      }
    } finally {
      await file.close();
    }
    if (!(await verify(temp, size, sha))) throw Error("Checksum mismatch");
    await rename(temp, dest);
  } finally {
    await rm(temp, { force: true });
  }
}

console.log("Kokoro-82M v1.0 · 92.4 MB from Hugging Face · Apache-2.0 · SHA-256 verified");
if (process.argv[2] !== "--download") {
  console.log("No download. Review THIRD_PARTY_NOTICES.md, then opt in with npm run voice:setup -- --download");
} else if (!(await verifySpeaker())) {
  console.error("Missing or incorrect speaker asset. Run npm ci --prefix voice --ignore-scripts first.");
  process.exitCode = 1;
} else {
  for (const [name, spec] of Object.entries(manifest.files)) {
    try {
      await install(name, spec);
      console.log("Verified " + name);
    } catch {
      console.error("Cannot download or verify " + name + ". Check disk space and network, then retry. No voice provider was called.");
      process.exitCode = 1;
      break;
    }
  }
  if (!process.exitCode) console.log("Ready. Restart Sudo Launch or run npm run voice:demo.");
}
