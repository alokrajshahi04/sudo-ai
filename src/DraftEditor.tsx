import { useEffect, useRef, useState } from "react";
import type { Job } from "../shared/types";
import { copyLimits, currentDrafts, selectedCopy, type LaunchCopy } from "../shared/launch-copy";
import { ApiError, api, getJob } from "./api";
import { clearRecovery, readRecovery, recoveryKey, recoveryLimit, sameCopy, writeRecovery, type DraftBuffers } from "./draft-recovery";
import "./DraftEditor.css";

const labels: Record<keyof LaunchCopy, string> = {
  linkedin: "LinkedIn post", x: "X post", instagram: "Instagram caption", narration: "Narration draft",
};
const fields = Object.keys(labels) as (keyof LaunchCopy)[];
export default function DraftEditor({ job, busy, buffers, onJob, onNotice, onDirtyChange }: {
  job: Job; busy: boolean; buffers: DraftBuffers;
  onJob: (job: Job) => void; onNotice: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  // The parent keys this editor by exact story, so drafts never follow a
  // different project, generated revision, or angle.
  const [initial] = useState(() => readRecovery(job, buffers));
  const [copy, setCopy] = useState<LaunchCopy>(() => initial.recovery?.copy ?? selectedCopy(job));
  const [baseline, setBaseline] = useState<LaunchCopy>(() => initial.recovery?.baseline ?? selectedCopy(job));
  const [stored, setStored] = useState(initial.stored);
  const [restored, setRestored] = useState(!!initial.recovery);
  const [reviewed, setReviewed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState(() =>
    initial.recovery ? initial.recovery.expectedUpdatedAt : currentDrafts(job)?.updatedAt ?? null,
  );
  const mounted = useRef(false);
  const dirty = !sameCopy(copy, baseline);
  const savedDraft = currentDrafts(job);
  const latest = selectedCopy(job);
  const externalSave = (savedDraft?.updatedAt ?? null) !== expectedUpdatedAt || !sameCopy(latest, baseline);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; onDirtyChange(false); };
  }, [onDirtyChange]);
  useEffect(() => { onDirtyChange(dirty || pending); }, [dirty, pending, onDirtyChange]);
  useEffect(() => {
    if (dirty) return;
    const selected = selectedCopy(job);
    setCopy(selected);
    setBaseline(selected);
    setExpectedUpdatedAt(currentDrafts(job)?.updatedAt ?? null);
    setReviewed(false);
  }, [savedDraft?.updatedAt, job.site?.finalUrl, job.site?.reachable]);

  useEffect(() => {
    if (!dirty || stored) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty, stored]);

  function change(field: keyof LaunchCopy, value: string) {
    const next = { ...copy, [field]: value };
    setCopy(next);
    setReviewed(false);
    setRestored(false);
    if (sameCopy(next, baseline)) {
      clearRecovery(job, buffers);
      setStored(false);
    } else {
      setStored(writeRecovery(job, buffers, { copy: next, baseline, expectedUpdatedAt }));
    }
  }

  function downloadUnsaved() {
    const text = fields.map(key => `## ${labels[key]}\n\n${copy[key]}`).join("\n\n");
    const url = URL.createObjectURL(new Blob(["# Unsaved launch drafts — not reviewed\n\n", text], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.download = "sudo-launch-unreviewed-drafts.md";
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const valid = fields.every(key => {
    const length = copy[key].trim().length;
    return length >= (key === "narration" ? 10 : 1) && copy[key].length <= copyLimits[key];
  });
  async function update(revert: boolean) {
    setPending(true);
    setError("");
    try {
      const revision = { angleIndex: job.selectedAngle, positioningGeneratedAt: job.positioning!.generatedAt, expectedUpdatedAt };
      const next = await api<Job>(`/jobs/${job.id}/drafts${revert ? "/revert" : ""}`, revert ? revision : { ...revision, ...copy, reviewed: true });
      clearRecovery(job, buffers, copy);
      onJob(next);
      if (!mounted.current) return;
      const nextCopy = selectedCopy(next);
      setRestored(false);
      setStored(false);
      setCopy(nextCopy);
      setBaseline(nextCopy);
      setExpectedUpdatedAt(currentDrafts(next)?.updatedAt || null);
      setReviewed(false);
      onNotice(revert ? "Generated drafts restored. Review them before sharing." : "Reviewed edits saved. Downloads and calendar reminders now use this copy.");
    } catch (e) {
      if (!mounted.current) return;
      setError(e instanceof Error ? e.message : "Drafts could not be saved.");
      if (e instanceof ApiError && e.status === 409) {
        try {
          const newer = await getJob(job.id);
          if (!mounted.current) return;
          if (recoveryKey(newer) === recoveryKey(job)) onJob(newer);
          else {
            setBlocked(true);
            setError("The launch story changed. Copy or download your unsaved text before reopening the project.");
          }
        } catch {
          // Keep the edited text if the refresh also fails.
        }
      }
    } finally { if (mounted.current) setPending(false); }
  }
  function reload() {
    clearRecovery(job, buffers);
    const nextCopy = selectedCopy(job);
    setRestored(false); setStored(false);
    setCopy(nextCopy); setBaseline(nextCopy);
    setExpectedUpdatedAt(currentDrafts(job)?.updatedAt || null); setReviewed(false); setError("");
  }
  return <section className="draft-editor" aria-label="Editable launch drafts">
    <div className="draft-editor-heading">
      <div><h3>Make the words yours.</h3><p>Save your reviewed edits before downloading. Posts remain yours to publish.</p></div>
      <span className="footnote" role="status">{dirty ? "Unsaved edits" : savedDraft?.reviewedAt ? `Reviewed and saved · ${new Date(savedDraft.reviewedAt).toLocaleTimeString()}` : savedDraft ? "Saved edits · review required" : "Generated drafts · review required"}</span>
    </div>
    {dirty && (
      <div className="draft-recovery" role="status">
        {restored ? "Recovered your unsaved edits. " : ""}
        {stored ? "This tab can recover your edits after a refresh. " : "A refresh may lose these unsaved edits. "}
        They won’t replace your saved copy until you review and save.
      </div>
    )}
    <div className="draft-editor-grid">{fields.map(key => <article className="draft-card" key={key}>
      <div className="draft-card-head"><label htmlFor={`draft-${key}`}>{labels[key]}</label><span className={copy[key].length > copyLimits[key] ? "draft-over-limit" : "footnote"}>{copy[key].length}/{copyLimits[key]}</span></div>
      <textarea id={`draft-${key}`} value={copy[key]} rows={key === "x" ? 5 : 8} maxLength={recoveryLimit(key)} disabled={pending || busy} onChange={e => change(key, e.target.value)} aria-describedby={key === "narration" ? "draft-narration-note" : undefined}/>
      <button className="text-button" onClick={async () => {try {await navigator.clipboard.writeText(copy[key]);onNotice(`${labels[key]} copied${dirty ? " from unsaved edits" : ""}.`);}catch {onNotice("Clipboard unavailable. Select the text to copy it.");}}}>Copy {labels[key]} →</button>
    </article>)}</div>
    <p id="draft-narration-note" className="footnote">Changing saved narration clears the old voice, captions and rendered video so they cannot contradict your script. Post edits preserve your video.</p>
    {externalSave && dirty && <p role="alert">
      The saved drafts changed. Your edits are still here and haven’t overwritten them.
      <button className="text-button" disabled={pending} onClick={reload}>Discard edits and load saved drafts →</button>
    </p>}
    {error && <p role="alert" className="draft-save-error">{error}</p>}
    <label className="checkbox-label"><input type="checkbox" checked={reviewed} disabled={busy || pending} onChange={e => setReviewed(e.target.checked)}/>I reviewed the claims, links and wording in all four drafts.</label>
    <div className="draft-editor-actions">
      <button className="primary" disabled={busy || pending || !reviewed || !valid || externalSave || blocked} onClick={() => void update(false)}>{pending ? "Saving…" : "Save reviewed edits →"}</button>
      <button className="outline" disabled={busy || pending || !savedDraft || externalSave || dirty || blocked} onClick={() => void update(true)}>Revert to generated drafts</button>
      {dirty && <button className="text-button" onClick={downloadUnsaved}>Download unsaved text backup ↓</button>}
      {dirty && !externalSave && <button className="text-button" disabled={pending} onClick={reload}>Discard unsaved edits</button>}
    </div>
  </section>;
}
