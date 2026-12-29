"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function FindButton({ run, label = "Look for listings now" }: { run: () => Promise<{ checked: number; found: number; skipped?: string }>; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="fp-run">
      <button className="btn primary" disabled={busy} onClick={async () => {
        setBusy(true); setMsg(null);
        try { const r = await run(); setMsg(r.skipped ?? `Checked ${r.checked} sites, found ${r.found}.`); router.refresh(); }
        catch (e) { setMsg((e as Error).message); }
        setBusy(false);
      }}>{busy ? "Searching about 24 sites..." : label}</button>
      {msg && <p className="fp-d">{msg}</p>}
    </div>
  );
}
