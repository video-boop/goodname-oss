"use client";
import { useState } from "react";

export function CopyBox({ text, label, multiline }: { text: string; label: string; multiline?: boolean }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* clipboard blocked; text is selectable */ }
  };
  return (
    <div className="copybox">
      {multiline ? <textarea readOnly value={text} rows={Math.min(10, text.split("\n").length + 1)} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
        : <input readOnly value={text} aria-label={label} onFocus={(e) => e.currentTarget.select()} />}
      <button type="button" className="btn" onClick={copy}>{done ? "Copied" : "Copy"}</button>
    </div>
  );
}
