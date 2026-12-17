import { useEffect, useRef, useState } from "react";
import type { Capabilities, Job } from "../shared/types";
import { currentDrafts, selectedCopy } from "../shared/launch-copy";
import "./VoiceStudio.css";

type Provider = "local" | "elevenlabs";
export default function VoiceStudio({ job, capabilities, dirty, running, generate }: {
  job: Job;
  capabilities: Capabilities | null;
  dirty: boolean;
  running: boolean;
  generate(input: { provider: Provider; text: string; approved: true }): void;
}) {
  const local = capabilities?.mode === "local";
  const [choice, setChoice] = useState<Provider>();
  const provider = local && (choice === "local" || (!choice &&
    (capabilities.localNarration || !capabilities.narration))) ? "local" : "elevenlabs";
  const offline = provider === "local";
  const available = offline ? capabilities?.localNarration : capabilities?.narration;
  const baseline = job.narrationScript || selectedCopy(job).narration;
  const [script, setScript] = useState(baseline);
  const [approval, setApproval] = useState<Provider>();
  const audio = job.artifacts.find(a => a.type === "narration");
  const enabled = !!job.positioning && !running && !dirty && !!available;
  const ready = enabled && approval === provider && script.trim().length >= 10;
  const words = script.match(/\S+/g)?.length ?? 0;
  useEffect(() => {
    setScript(baseline);
    setApproval(undefined);
  }, [baseline, job.id, job.positioning?.generatedAt, job.selectedAngle, currentDrafts(job)?.updatedAt]);

  return <div className="voice-desk">
    <form className="inline-form voice-editor" onSubmit={event => {
      event.preventDefault();
      if (!ready) return;
      setApproval(undefined);
      generate({ text: script.trim(), provider, approved: true });
    }}>
      {local && <>
        <label htmlFor="voice-provider">Narration engine</label>
        <select id="voice-provider" disabled={running} value={provider} onChange={event => {
          setChoice(event.target.value as Provider);
          setApproval(undefined);
        }}>
          <option value="local">Kokoro · local CPU</option>
          <option value="elevenlabs">ElevenLabs · cloud</option>
        </select>
      </>}
      {offline ? available ?
        <p className="voice-note">English · Heart voice · Runs on this computer. No speech API key or upload.</p> :
        <div className="voice-setup">
          <strong>Enable local voice once</strong>
          <p>Install FFmpeg. From the project folder, download the optional runtime and 92 MB model (about 500 MB installed). Restart the app.</p>
          <code>npm ci --prefix voice --ignore-scripts</code>
          <code>npm run voice:setup -- --download</code>
          <p>Prefer to skip this? Export the text pack or render without narration.</p>
        </div> :
        <p className="footnote">{available ? "Your approved script goes to ElevenLabs and uses provider quota." :
          local ? "Set an ElevenLabs API key and voice ID in .env, then restart. Or choose local Kokoro." :
          "ElevenLabs is not configured here. Export a silent video or text pack."}</p>}
      <label htmlFor="narration">Review and edit narration</label>
      <textarea id="narration" value={script} maxLength={600} disabled={running}
        onChange={event => { setScript(event.target.value); setApproval(undefined); }}
        placeholder="Choose a launch story, then edit the proposed narration." />
      <div className="voice-budget">{words} words · {script.length}/600 characters · Aim for 45–55 words for a 25 s promo.</div>
      {dirty && <p className="footnote">Save your changes to the launch pack before generating audio.</p>}
      <label className="checkbox-label">
        <input type="checkbox" disabled={!enabled} checked={approval === provider}
          onChange={event => setApproval(event.target.checked ? provider : undefined)} />
        {offline ? "I reviewed the script and approve local generation." :
          "I reviewed the script and approve sending it to ElevenLabs using my quota."}
      </label>
      <button className="outline" disabled={!ready}>
        {job.phases.narrate?.state === "running" ? "Generating narration…" :
          offline ? "Generate locally →" : "Generate narration →"}
      </button>
    </form>
    {audio && job.phases.narrate?.state !== "running" && <div className="voice-playback">
      {script.trim() !== job.narrationScript?.trim() &&
        <p className="footnote">This preview and your ZIP still use the last generated script.</p>}
      <CuePlayer url={audio.url} provenance={audio.provenance} cues={job.captions || []} />
    </div>}
  </div>;
}

function CuePlayer({ url, provenance, cues }: {
  url: string; provenance: string; cues: NonNullable<Job["captions"]>;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(cues.at(-1)?.end || 0);
  return <section className="voice-tape" aria-label="Narration review">
    <p>{provenance}</p>
    <audio ref={ref} src={url} controls preload="metadata" aria-label="Narration"
      onLoadedMetadata={e => { if (Number.isFinite(e.currentTarget.duration)) setLength(e.currentTarget.duration); }}
      onTimeUpdate={e => setTime(e.currentTarget.currentTime)} />
    <div className="voice-links">
      <strong>{length.toFixed(1)} s{length > 25 ? " · Over promo length" : ""}</strong>
      <a href={url} download="narration.mp3">MP3 ↓</a>
      {cues.length > 0 && <a href={url.replace(/narration$/, "captions")} download="captions.srt">SRT ↓</a>}
    </div>
    {length > 25 && <p>Shorten the script for a 25 s promo, or keep the full narration in the ZIP.</p>}
    {cues.length > 0 && <>
      <p>Select a caption to jump to that line.</p>
      <div className="voice-cues">
        {cues.map(({start, end, text}, i) => <button type="button" key={i}
          aria-current={time >= start && time < end ? "true" : undefined}
          onClick={() => {
            if (!ref.current) return;
            ref.current.currentTime = start;
            setTime(start);
            void ref.current.play().catch(() => {});
          }}>
          <span>{start.toFixed(2)}s</span>{text}
        </button>)}
      </div>
    </>}
  </section>;
}
