import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { strFromU8, unzipSync } from "fflate";
import { starterInput, starterStories } from "../server/starter-stories";
import { generatedCopy, copyLimits } from "../shared/launch-copy";
import { packJob } from "./fixtures/pack-job";

const revision = "a".repeat(40);
const oneLiner = "Turn lecture notes into practice quizzes.";
const audience = "Student developers";

test("starter drafts never replace existing work or quote private or unconfirmed material", () => {
  const job = packJob();
  const input = starterInput.parse({ revision, oneLiner, audience });
  assert.throws(() => starterStories(job, input), /public repository/);
  job.inspection = {
    private: true, revision, branch: "main", profile: "static_vite", buildCommand: null,
    outputDirectory: null, files: [], blockers: [], warnings: [], homepage: null,
    description: "This description was not approved", evidence: [],
  };
  job.phases.inspect = { state: "completed" };
  assert.throws(() => starterStories(job, input), /public repository/);
  job.inspection.private = false;
  assert.throws(() => starterStories(job, input), /already exist/);
  delete job.positioning;
  delete job.drafts;
  assert.throws(() => starterStories(job, { ...input, revision: "b".repeat(40) }), /source or audience/);
  assert.throws(() => starterStories(job, { ...input, audience: "different" }), /source or audience/);
  assert.throws(() => starterStories(job, { ...input, oneLiner: "Bearer test-value" }), /credentials/);
  assert.throws(() => starterInput.parse({ ...input, oneLiner: "    " }));
  job.name = "a".repeat(100);
  job.repository = "https://github.com/" + "a".repeat(39) + "/" + job.name;
  job.launchBrief!.audience = input.audience = "x".repeat(250);
  job.positioning = starterStories(job, { ...input, oneLiner: "🧠".repeat(75) });
  for (const index of [0, 1]) {
    job.selectedAngle = index;
    const copy = generatedCopy(job);
    for (const key of Object.keys(copy) as (keyof typeof copy)[]) {
      assert.ok(copy[key].length <= copyLimits[key], key);
      assert.doesNotMatch(copy[key], /This description|An early prototype|Find real testers/);
    }
    assert.equal(copy.instagram.split(job.repository).length, 2);
    assert.ok(!copy.x.includes("https:") || copy.x.includes(job.repository));
  }
});

test("a creator-approved source link survives into the copy without copying contents", () => {
  const job = packJob();
  delete job.positioning;
  delete job.drafts;
  job.launchBrief!.audience = audience;
  job.phases.inspect = {state:"completed"};
  const href = job.repository + "/blob/" + revision + "/README.md";
  job.inspection = {
    private:false, revision, branch:"main", profile:"documentation", buildCommand:null,
    outputDirectory:null, files:["README.md"], blockers:[], warnings:[], homepage:null,
    description:"Not approved for use",
    evidence:[{id:"source-1",kind:"source",title:"README.md",url:href,excerpt:"SOURCE CONTENT NOT APPROVED FOR POST",checkedAt:"2026-12-17"}],
  };
  const input = starterInput.parse({revision, oneLiner, audience, proofId:"source-1"});
  const result = starterStories(job,input);
  assert.ok(result.angles.every(a => a.evidenceIds.includes("source-1") && a.linkedin.includes(href)));
  assert.ok(result.angles.every(a => !a.linkedin.includes("SOURCE CONTENT")));
  assert.throws(() => starterStories(job,{...input,proofId:"unknown"}), /current repository inspection/);
  job.inspection.evidence[0].url = "https://github.com/another/repo/blob/" + revision + "/README.md";
  assert.throws(() => starterStories(job,input), /current repository inspection/);
});

test("no-key public repo → confirmed brief → two stories → reviewable ZIP, with no model credited", async () => {
  const base = "http://127.0.0.1:3327";
  const child = spawn(process.execPath, ["--import", "tsx", "tests/fixtures/api-runner.ts"], {
    env: { ...process.env, PORT: "3327", GOOGLE_API_KEY: "", NEBIUS_API_KEY: "", CUSTOM_MODEL_API_KEY: "", SUDO_DB_PATH: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Test API startup timeout")), 15_000);
      child.stdout.on("data", text => {
        if (text.toString().includes("Sudo Launch local API")) {
          clearTimeout(timeout); resolve();
        }
      });
      child.once("exit", () => { clearTimeout(timeout); reject(new Error("Test API exited")); });
    });
    const setup = await fetch(base + "/api/capabilities");
    const cookie = setup.headers.getSetCookie().find(v => v.startsWith("sudo_session="))!.split(";")[0];
    const headers = { Cookie: cookie, Origin: base, "Content-Type": "application/json" };
    const post = (path: string, data: unknown) => fetch(base + path, { method: "POST", headers, body: JSON.stringify(data) });
    const job = await (await post("/api/jobs", { repository: "https://github.com/fixture/app" })).json();
    const root = "/api/jobs/" + job.id;
    for (let i = 0; i < 100; i++) {
      const next = await (await fetch(base + root, { headers })).json();
      if (next.phases.inspect.state === "completed") {
        assert.equal(next.phases.analyze.state, "idle");
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const input = { revision, audience, oneLiner };
    assert.equal((await post(root + "/starter", input)).status, 409);
    assert.equal((await post(root + "/brief", { audience, goal: "Recruit 5", context: "Internal only" })).status, 200);
    const draft = await (await post(root + "/starter", input)).json();
    assert.equal(draft.positioning.provider, "template");
    assert.equal(draft.positioning.angles.length, 2);
    assert.equal(draft.phases.research.state, "idle");
    assert.equal((await post(root + "/starter", input)).status, 409);
    assert.equal((await post(root + "/angle", { index: 1 })).status, 200);
    assert.equal((await post(root + "/strategy", {})).status, 200);
    const script = { text: "An English voice sample.", provider: "local", approved: true };
    for (const invalid of [{ ...script, approved: false }, { ...script, provider: "unknown" }, { ...script, voice: "custom" }])
      assert.equal((await post(root + "/narrate", invalid)).status, 400);
    const caps = await setup.json();
    if (!caps.localNarration) {
      const blocked = await post(root + "/narrate", script);
      assert.equal(blocked.status, 409);
      assert.match((await blocked.json()).error, /No paid fallback/);
    }
    const zip = await fetch(base + root + "/pack.zip", { headers });
    const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    const linkedin = strFromU8(files["posts/linkedin.txt"]);
    assert.ok(linkedin.includes(oneLiner));
    assert.match(linkedin, /edge case/);
    assert.doesNotMatch(linkedin, /Internal only|Recruit 5|export default/);
    const receipt = JSON.parse(strFromU8(files["receipt.json"]));
    assert.equal(receipt.actualExecution.storyMethod, "creator-template");
    assert.equal(receipt.actualExecution.model, null);
    assert.equal(receipt.actualExecution.analysisModel, null);
  } finally {
    child.kill("SIGTERM");
  }
});
