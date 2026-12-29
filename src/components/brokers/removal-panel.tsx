"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { BrokerJob, RemovalSettings } from "@/lib/removals";
import { US_STATES } from "@/lib/us-states";

type Queue = (kind: "broker_scan" | "broker_remove") => Promise<{ ok: true; id: string } | { ok: false; error: string }>;

const KIND: Record<string, string> = { broker_scan: "Search", broker_remove: "Removal run" };
const STATE: Record<string, string> = { queued: "waiting for the server", running: "running", done: "finished", ingested: "finished", failed: "failed", needs_human: "finished, some need a person" };
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// Automated removal: state and zip (the forms need them), consent, and the two buttons that queue a worker run.
export function RemovalPanel({ settings, jobs, save, queue, first }: { settings: RemovalSettings; jobs: BrokerJob[]; save: (f: FormData) => Promise<void>; queue: Queue; first: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  const ready = !!(settings.state && settings.zip && settings.consent_at);
  const open = jobs.find((j) => ["queued", "running"].includes(j.status));
  const run = async (kind: "broker_scan" | "broker_remove") => {
    setBusy(kind); setMsg(null);
    const r = await queue(kind);
    setMsg(r.ok ? (kind === "broker_scan" ? "Queued. The server opens every site's search and opt-out form without submitting anything. Takes about 45 minutes; sites where you aren't listed are marked clear, the rest get a note." : "Queued. The server submits the opt-out forms; this can take an hour or more.") : r.error);
    setBusy(null); router.refresh();
  };
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>Automated removal</h3>
      <p className="sub">Our server visits each people-search site as {first}, fills the opt-out form, and submits it. It needs the address the sites hold, and {first}&apos;s OK to submit on their behalf.</p>
      <form action={save} className="fp-row" style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
        <div><label htmlFor="rm-state">State</label><select id="rm-state" name="state" defaultValue={settings.state ?? ""}><option value="">Choose</option>{Object.entries(US_STATES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></div>
        <div><label htmlFor="rm-zip">Zip</label><input id="rm-zip" name="zip" defaultValue={settings.zip ?? ""} maxLength={10} placeholder="Zip" style={{ width: 100 }} /></div>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" name="consent" defaultChecked={!!settings.consent_at} /> {first} agreed to removals submitted in their name{settings.consent_at ? ` (recorded ${when(settings.consent_at)})` : ""}</label>
        <button className="btn">Save</button>
      </form>
      <div className="actions" style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn" disabled={!ready || !!busy || !!open} onClick={() => run("broker_scan")}>{busy === "broker_scan" ? "Queuing..." : "Search all sites (no submissions)"}</button>
        <button className="btn primary" disabled={!ready || !!busy || !!open} onClick={() => run("broker_remove")}>{busy === "broker_remove" ? "Queuing..." : "Send removal requests"}</button>
        {!ready && <span className="src" style={{ alignSelf: "center" }}>Save state, zip and consent to enable.</span>}
      </div>
      {msg && <p className="fp-d">{msg}</p>}
      {jobs.length > 0 && (
        <ul className="src" style={{ marginTop: 10, paddingLeft: 18 }}>
          {jobs.slice(0, 3).map((j) => {
            const c = j.result?.counts ?? {};
            const sum = Object.keys(c).length ? ` · ${[["success", "sent"], ["preview", "forms ready"], ["notFound", "clear"], ["pending_confirm", "await email"], ["captcha_failed", "captcha"], ["manual", "manual"], ["error", "errors"]].filter(([k]) => c[k]).map(([k, l]) => `${c[k]} ${l}`).join(", ")}` : "";
            return <li key={j.id}>{KIND[j.kind]} {when(j.created_at)}: {STATE[j.status] ?? j.status}{sum}{j.error && j.status === "failed" ? ` · ${j.error.slice(0, 120)}` : ""}</li>;
          })}
        </ul>
      )}
    </div>
  );
}
