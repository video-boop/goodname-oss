"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { startReport, finishReport } from "@/lib/report-actions";

type Props = { token: string; clientName: string; platforms: { key: string; label: string }[] };

export function ReportForm({ token, clientName, platforms }: Props) {
  const opened = useRef(Date.now());
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const [kind, setKind] = useState<"fake" | "threat" | "images" | "minor">("fake");
  const first = clientName.split(/\s+/)[0];
  const KINDS: [typeof kind, string][] = [
    ["fake", `A fake account using ${first}'s name or photos`],
    ["threat", "Someone threatened to share sexual photos (of me or of " + first + ") unless they get paid"],
    ["images", `Sexual or fake-nude images of ${first} posted online`],
    ["minor", "Something involving someone under 18"],
  ];

  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    setFiles((cur) => [...cur, ...Array.from(list).filter((f) => f.type.startsWith("image/"))].slice(0, 5));
  };

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    const get = (k: string) => String(fd.get(k) ?? "");
    setState("sending"); setProgress("Sending report...");
    const res = await startReport(token, {
      kind, payment_info: get("payment_info"),
      platform: get("platform"), profile_name: get("profile_name"), profile_url: get("profile_url"),
      description: get("description"), contacted_how: get("contacted_how"),
      reporter_name: get("reporter_name"), reporter_email: get("reporter_email"), website: get("website"),
      files: (kind === "minor" ? [] : files).map((f) => ({ name: f.name, type: f.type || "image/png", size: f.size })),
      elapsed_ms: Date.now() - opened.current,
    });
    if (!res.ok) { setError(res.error); setState("idle"); return; }
    if (res.uploads.length) {
      const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
      const done: string[] = [];
      for (const [i, u] of res.uploads.entries()) {
        setProgress(`Uploading screenshot ${i + 1} of ${res.uploads.length}...`);
        const { error: upErr } = await sb.storage.from("evidence").uploadToSignedUrl(u.path, u.token, files[i], { contentType: files[i].type || "image/png" });
        if (!upErr) done.push(u.path);
      }
      await finishReport(token, res.alertId, done);
      if (done.length < res.uploads.length) setError(`Your report was sent, but ${res.uploads.length - done.length} screenshot(s) didn't upload. That's okay; the team has your description.`);
    }
    setState("done");
  }

  if (state === "done") {
    return (
      <div className="rdone">
        <h2>Thank you. Your report was sent.</h2>
        <p>{clientName}&apos;s team will review it. If the account asked you for money or personal information, don&apos;t reply to it again, and report it inside the app where you saw it as well.</p>
        {kind === "threat" && <p><b>If you are the one being threatened:</b> don&apos;t pay and stop replying. Keep the chat and screenshots, and report it to the FBI at <a href="https://www.ic3.gov" target="_blank" rel="noreferrer noopener">ic3.gov</a>. <a href="https://stopncii.org" target="_blank" rel="noreferrer noopener">StopNCII.org</a> can block the images from being posted on major platforms. If you are under 18, use <a href="https://takeitdown.ncmec.org" target="_blank" rel="noreferrer noopener">Take It Down</a> instead. This is not your fault, and help is available.</p>}
        {kind === "minor" && <p><b>Please also report this to NCMEC</b> at <a href="https://report.cybertip.org" target="_blank" rel="noreferrer noopener">report.cybertip.org</a> or 1-800-843-5678. They work with the FBI and local police. Don&apos;t save or forward any images. If someone is in immediate danger, call 911.</p>}
        {error && <p className="rerr">{error}</p>}
      </div>
    );
  }

  return (
    <form className="rform" onSubmit={submit}>
      <fieldset className="rkind">
        <legend>What is this about?</legend>
        {KINDS.map(([k, label]) => (
          <label key={k} className="rradio"><input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} /> {label}</label>
        ))}
      </fieldset>
      {kind === "threat" && <div className="rnote">Don&apos;t pay and stop replying. Paying almost never ends it. Keep the messages; screenshots of the chat and the account help the most.</div>}
      {kind === "images" && <div className="rnote">Send the link and a screenshot of the account or post name. Please don&apos;t upload the image itself.</div>}
      {kind === "minor" && <div className="rnote"><b>Don&apos;t upload or forward any images, including to us.</b> Describe what you saw and include the link. Please also report it to NCMEC at <a href="https://report.cybertip.org" target="_blank" rel="noreferrer noopener">report.cybertip.org</a>. If someone is in immediate danger, call 911.</div>}

      <label htmlFor="platform">Where did you see it?</label>
      <select id="platform" name="platform" required defaultValue="">
        <option value="" disabled>Choose one</option>
        {platforms.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
      </select>

      <label htmlFor="profile_name">Name or username on the fake account <span className="opt">(if you know it)</span></label>
      <input id="profile_name" name="profile_name" maxLength={200} autoComplete="off" />

      <label htmlFor="profile_url">Link to the profile <span className="opt">(if there is one)</span></label>
      <input id="profile_url" name="profile_url" inputMode="url" maxLength={1000} placeholder="https://" autoComplete="off" />

      <label htmlFor="description">What happened?</label>
      <textarea id="description" name="description" required minLength={5} maxLength={4000} rows={5} placeholder="For example: we matched on Hinge last week, he said he was traveling for work and asked me to move to WhatsApp..." />

      <label htmlFor="contacted_how">Did they move the conversation somewhere else? <span className="opt">(phone number, WhatsApp, email)</span></label>
      <input id="contacted_how" name="contacted_how" maxLength={200} autoComplete="off" />

      <label htmlFor="payment_info">Did they ask for payment? How? <span className="opt">(Cash App, Venmo, gift cards, crypto wallet address, bank)</span></label>
      <input id="payment_info" name="payment_info" maxLength={300} autoComplete="off" />

      {kind !== "minor" && <>
      <label>Screenshots <span className="opt">(up to 5; {kind === "fake" ? "profile photos, name, bio, messages" : "the account name and messages, not the images"})</span></label>
      <div className="rdrop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
        <input id="shots" type="file" accept="image/*" multiple onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        <label htmlFor="shots" className="btn">Add screenshots</label>
        <span className="opt">or drag them here</span>
      </div>
      {files.length > 0 && (
        <div className="rthumbs">
          {previews.map((u, i) => (
            <div key={u} className="rthumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt={`Screenshot ${i + 1}`} />
              <button type="button" aria-label="Remove screenshot" onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
      )}
      </>}

      <fieldset className="rme">
        <legend>Your details <span className="opt">(optional, only so we can follow up)</span></legend>
        <label htmlFor="reporter_name">Your name</label>
        <input id="reporter_name" name="reporter_name" maxLength={200} autoComplete="name" />
        <label htmlFor="reporter_email">Your email</label>
        <input id="reporter_email" name="reporter_email" type="email" maxLength={320} autoComplete="email" />
      </fieldset>

      <div className="hp" aria-hidden="true"><label htmlFor="website">Website</label><input id="website" name="website" tabIndex={-1} autoComplete="off" /></div>

      {error && <p className="rerr" role="alert">{error}</p>}
      <button className="btn primary rsend" disabled={state === "sending"}>{state === "sending" ? progress : "Send report"}</button>
    </form>
  );
}
