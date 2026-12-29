"use client";
import { useState } from "react";

export function PrintButton() {
  return <button className="gbtn primary" onClick={() => window.print()}>Print or save as PDF</button>;
}

export function CopyText({ text, label = "Copy" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return <button className="gbtn" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 2000); } catch { /* clipboard blocked */ } }}>{ok ? "Copied" : label}</button>;
}
