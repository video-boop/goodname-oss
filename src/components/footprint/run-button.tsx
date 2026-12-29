"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

// Runs a report through the given action; it takes a few minutes because every scanner runs first.
export function RunFootprint({ run, label, className = "btn primary" }: { run: () => Promise<{ ok: boolean; error?: string } | void>; label: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="fp-run">
      <button className={className} disabled={busy} onClick={async () => {
        setBusy(true); setMsg(null);
        try { const r = await run(); if (r && !r.ok) setMsg(r.error ?? "Something went wrong."); else router.refresh(); }
        catch { setMsg("The report took too long or failed. Anything it found is saved; try again in a few minutes."); }
        setBusy(false);
      }}>{busy ? "Scanning everything, this takes 2 to 4 minutes..." : label}</button>
      {msg && <p className="fp-d">{msg}</p>}
    </div>
  );
}
