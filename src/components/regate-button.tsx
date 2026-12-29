"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function RegateButton({ run }: { run: () => Promise<{ checked: number; cleared: number; by: Record<string, number> }> }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <span style={{ display: "inline-flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <button className="btn" disabled={busy} onClick={async () => {
        setBusy(true); setMsg(null);
        try { const r = await run(); setMsg(`Checked ${r.checked}, cleared ${r.cleared}${r.cleared ? ` (${Object.entries(r.by).map(([k, v]) => `${v} ${k}`).join(", ")})` : ""}.`); router.refresh(); }
        catch (e) { setMsg((e as Error).message); }
        setBusy(false);
      }}>{busy ? "Clearing namesakes and lookalikes..." : "Clear the obvious ones"}</button>
      {msg && <span className="muted" style={{ fontSize: 13 }}>{msg}</span>}
    </span>
  );
}
