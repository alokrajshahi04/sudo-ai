import { z } from "zod";
import { copyLimits } from "../shared/launch-copy";
import type { Job, Positioning } from "../shared/types";
import { AppError, redact } from "./errors";

export const starterInput = z.object({
  oneLiner: z.string().trim().min(8).max(150),
  revision: z.string().regex(/^[a-f0-9]{40}$/),
  audience: z.string().min(3).max(250),
  proofId: z.string().max(80).optional(),
}).strict();

// Do not clip a URL or leave half of a Unicode character in a short post.
function shortPost(sentence: string, ask: string, repo: string) {
  const full = [sentence, ask, repo].join("\n\n");
  if (full.length <= copyLimits.x) return full;
  const compact = [sentence, ask].join("\n\n");
  return compact.length <= copyLimits.x ? compact : ask + "\n\n" + repo;
}

/** Opt-in, creator-written starter for a public repo. No code, private brief
 * notes, external research or model predictions are copied into the posts. */
export function starterStories(job: Job, input: z.infer<typeof starterInput>): Positioning {
  const source = job.inspection;
  if (!source || source.private !== false || job.phases.inspect.state !== "completed")
    throw new AppError(409, "Read a public repository before using starter drafts.");
  if (!job.launchBrief || job.launchBrief.audience !== input.audience || input.revision !== source.revision)
    throw new AppError(409, "The source or audience changed. Reload and confirm the brief.");
  if (job.positioning || job.drafts)
    throw new AppError(409, "Stories already exist. Reload to review or edit them.");

  const audience = redact(job.launchBrief.audience).replace(/\s+/g, " ");
  const raw = input.oneLiner.replace(/\s+/g, " ");
  if (redact(raw) !== raw)
    throw new AppError(400, "Remove credentials from the public description.");
  const sentence = /[.!?…]$/.test(raw) ? raw : raw + ".";
  const name = job.name;
  const intro = job.launchMode === "prototype" ? "a prototype" : "a project";
  const evidenceIds = source.evidence.filter(e => e.kind === "repository_metadata").map(e => e.id);
  const link = job.repository;
  const proof = input.proofId
    ? source.evidence.find(e => e.id === input.proofId && e.kind === "source"
      && e.url.startsWith(link + "/blob/" + source.revision + "/"))
    : undefined;
  if (input.proofId && !proof)
    throw new AppError(409, "Choose a source from the current repository inspection.");
  const links = proof ? [link, "Source: " + proof.url] : [link];
  if (proof) evidenceIds.push(proof.id);
  const opening = `I’m building ${name} for ${audience}.`;
  const firstAsk = "What would you try first?";
  const reviewAsk = "What’s one edge case I should test next?";
  return {
    provider: "template",
    model: null,
    generatedAt: new Date().toISOString(),
    limitations: [
      "Creator templates use your sentence and audience. No model wrote these drafts.",
      proof ? "The linked file is the source you chose. It does not verify the claim or a live deployment."
        : "Check the wording and repo link. Source inspection does not verify product behavior.",
    ],
    angles: [
      {
        title: "A first look at " + name,
        audience,
        evidenceIds,
        rationale: "Ask a potential user where this would fit in their day.",
        linkedin: [opening, sentence, "If this fits a task you do today, what would you try first? What do you use now?", ...links].join("\n\n"),
        x: shortPost(sentence, firstAsk, link),
        narration: [opening, sentence, firstAsk].join(" "),
      },
      {
        title: "What would you test next?",
        audience,
        evidenceIds,
        rationale: "Invite a developer to find the next test case, not just leave a star.",
        linkedin: [`I’d like a second pair of eyes on ${name}, ${intro} for ${audience}.`, sentence, reviewAsk + " A short example with the expected result would help.", ...links].join("\n\n"),
        x: shortPost(sentence, reviewAsk, link),
        narration: [`Here’s ${name}, ${intro} for ${audience}.`, sentence, reviewAsk].join(" "),
      },
    ],
  };
}
