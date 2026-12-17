// Opt-in test: synthetic GitHub fixture, real Kokoro, SQLite, web UI, ZIP & FFmpeg.
// npm run build && npm run voice:check (requires optional voice files + Chromium)
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { unzipSync, strFromU8 } from "fflate";

const port = 3397, origin = "http://127.0.0.1:" + port;
const child = spawn(process.execPath, ["--import", "tsx", "tests/fixtures/api-runner.ts"], {
  env: { PATH: process.env.PATH, HOME: process.env.HOME, SystemRoot: process.env.SystemRoot,
    PLAYWRIGHT_CHROMIUM_PATH: process.env.PLAYWRIGHT_CHROMIUM_PATH, PORT: String(port) },
  stdio: ["ignore", "pipe", "inherit"],
});
const output = "test-results/voice/";
let browser, page;
try {
  await mkdir(output, { recursive: true });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("API startup timed out")), 15_000);
    child.stdout.on("data", data => { if (String(data).includes("Sudo Launch local API")) { clearTimeout(timer); resolve(); } });
    child.once("exit", () => { clearTimeout(timer); reject(Error("Test API stopped")); });
  });
  const caps = await (await fetch(origin + "/api/capabilities")).json();
  assert.ok(caps.localNarration && !caps.narration, "Install local voice and FFmpeg before this optional test.");
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH });
  page = await browser.newPage({ viewport: { width: 1440, height: 1030 } });
  page.setDefaultTimeout(12_000);
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const button = name => page.getByRole("button", { name });
  await page.goto(origin);
  await button("Start with my project →").click();
  await page.getByLabel("GitHub repository", { exact: true }).fill("https://github.com/fixture/quiet-queue");
  await button("Read my project →").click();
  await page.getByLabel("Who is it for?").fill("Solo developers");
  await page.getByLabel("What should this launch achieve?").fill("Find five testers");
  await button("Continue to launch stories →").click();
  await page.getByLabel("Describe one thing your project does today.").fill("Sort feature requests into one inbox.");
  await button("Create starter drafts →").click();
  await button(/STORY 01/).click();
  await button("Use this story & prepare my pack →").click();
  await page.getByText("Create a launch video", { exact: true }).click();
  await page.getByText("Voice & captions", { exact: true }).click();
  assert.equal(await page.getByLabel("Narration engine").inputValue(), "local");
  const text = "A customer sends feedback. What happens next? Quiet Queue puts feature requests in one inbox.";
  const approve = page.getByLabel("I reviewed the script and approve local generation.");
  await approve.check();
  await page.getByLabel("Narration engine").selectOption("elevenlabs");
  assert.ok(await button("Generate narration →").isDisabled());
  await page.getByLabel("Narration engine").selectOption("local");
  assert.ok(!(await approve.isChecked()));
  await approve.check();
  await page.getByLabel("Review and edit narration").fill(text);
  assert.ok(await button("Generate locally →").isDisabled());
  await approve.check();
  const posted = page.waitForRequest(r => r.url().endsWith("/narrate"));
  await button("Generate locally →").click();
  assert.deepEqual((await posted).postDataJSON(), { provider: "local", text, approved: true });
  const tape = page.getByRole("region", { name: "Narration review" });
  await tape.waitFor({ timeout: 200_000 });
  await tape.getByRole("button", { name: /What happens next/ }).click();
  await page.waitForFunction(() => document.querySelector(".voice-tape audio")?.currentTime > 1);
  await page.locator(".voice-tape audio").evaluate(a => a.pause());
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1030 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    if (width > 760) await page.getByText("Voice & captions", { exact: true }).evaluate(el => el.closest("details").scrollIntoView({ block: "center" }));
    else await tape.evaluate(el => el.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: output + "voice-" + width + ".png" });
  }
  const download = page.waitForEvent("download");
  await button("Download complete ZIP ↓").click();
  const zip = unzipSync(await readFile(await (await download).path()));
  const mp3 = output + "voice.mp3";
  await writeFile(mp3, zip["media/narration.mp3"]);
  const seconds = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3]));
  const receipt = JSON.parse(strFromU8(zip["receipt.json"]));
  assert.equal(receipt.actualExecution.model, null);
  assert.equal(receipt.actualExecution.storyMethod, "creator-template");
  assert.equal(strFromU8(zip["posts/narration-script.txt"]), text);
  assert.match(strFromU8(zip["media/captions.srt"]), /What happens next/);
  assert.equal(receipt.job.captions.map(x => x.text).join(" "), text);
  assert.ok(receipt.job.artifacts.some(a => a.provenance.includes("Kokoro")));
  assert.ok(Math.abs(seconds - receipt.job.captions.at(-1).end) < 0.12);
  console.log("Real local narration and ZIP verified:", seconds, "seconds;", receipt.job.captions.length, "captions");
} catch (error) {
  if (page) {
    await page.screenshot({ path: output + "error.png" });
    console.error((await page.locator("body").innerText()).slice(-850));
  }
  throw error;
} finally {
  await browser?.close();
  child.kill("SIGTERM");
}
