import { supabaseAdmin } from "./supabase/admin";
import { stateFrom } from "./us-states";
import { STOPS, FACTS, QUESTIONS, visibleItems, type BoardState } from "./crisis";

// Builds the case report from everything gathered on the board plus the evidence Goodname already holds.
// Server only. Callers must have checked access (operator session or the client's board token) first.

const ANSWER_TEXT: Record<string, Record<string, string>> = {
  money_sent: { yes: "Money, gift cards, or crypto were sent.", no: "No money was sent.", unsure: "Not sure whether money was sent." },
  bank_exposed: { yes: "The scammer had or asked for bank or card details.", no: "No bank or card details were shared.", unsure: "Not sure whether bank details were exposed." },
  still_contact: { yes: "The scammer was still in contact when this report was started.", no: "Contact had stopped.", unsure: "Not sure whether contact had stopped." },
  images_threat: { yes: "The scammer threatened to share photos or videos.", no: "", unsure: "" },
  impersonation: { yes: "Fake accounts were using the victim's name or photos.", no: "", unsure: "" },
  has_website: { yes: "", no: "", unsure: "" },
};

const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" }) + " PT" : "");

export type CaseReport = Awaited<ReturnType<typeof buildCaseReport>>;

export async function buildCaseReport(clientId: string, clientName: string, board: BoardState) {
  const db = supabaseAdmin();
  const { data: alerts } = await db.from("alerts")
    .select("source, url, title, snippet, classification, severity, first_seen, evidence")
    .eq("client_id", clientId).in("classification", ["scam", "impersonation", "harassment", "image_misuse"]).neq("status", "dismissed")
    .order("first_seen", { ascending: false }).limit(40);

  const situation = QUESTIONS.map((q) => ANSWER_TEXT[q.id]?.[board.answers[q.id] ?? ""] ?? "").filter(Boolean);
  const facts = FACTS.map((f) => ({ label: f.label, value: (board.facts[f.id] ?? "").trim() })).filter((f) => f.value);
  const steps = STOPS.map((s) => ({
    stop: s.title,
    items: visibleItems(s, board.answers, stateFrom(board.profile?.city)).filter((i) => board.done[i.id]).map((i) => ({ label: i.label, at: fmt(board.done[i.id]), note: (board.notes[i.id] ?? "").trim() })),
  })).filter((s) => s.items.length);
  const checks = (board.checks ?? []).map((c) => ({ ...c, at: fmt(c.at) }));
  const evidence = (alerts ?? []).map((a) => ({
    what: a.title ?? a.url ?? "Finding", url: a.url as string | null, kind: a.classification as string, seen: fmt(a.first_seen),
    source: a.source as string, archive: (a.evidence as { archive_url?: string } | null)?.archive_url ?? null, detail: a.snippet as string | null,
  }));
  const filed = ["ic3", "ftc", "police", "platforms", "call_bank"].map((id) => ({ id, done: !!board.done[id], note: (board.notes[id] ?? "").trim() }));

  // Plain text for pasting into the IC3 / FTC "describe what happened" box.
  const lines: string[] = [];
  lines.push(`Victim: ${clientName}`);
  const first = board.facts.first_contact?.trim(); if (first) lines.push(`First contact: ${first}`);
  const where = board.facts.platforms?.trim(); if (where) lines.push(`Where it happened: ${where}`);
  lines.push("");
  if (board.facts.summary?.trim()) lines.push(board.facts.summary.trim(), "");
  if (situation.length) lines.push(...situation, "");
  if (board.facts.scammer_ids?.trim()) lines.push("Scammer accounts and contact details:", board.facts.scammer_ids.trim(), "");
  if (board.facts.money?.trim()) lines.push("Money lost:", board.facts.money.trim(), "");
  const ai = checks.filter((c) => c.verdict === "ai_generated" || c.verdict === "ai_edited");
  if (ai.length) lines.push("Images sent by the scammer that were made with AI:", ...ai.map((c) => `- ${c.name}: ${c.summary}`), "");
  const fakes = evidence.filter((e) => e.url && (e.kind === "impersonation" || e.kind === "scam"));
  if (fakes.length) lines.push("Fake profiles and scam pages found:", ...fakes.slice(0, 15).map((e) => `- ${e.url}`), "");
  if (steps.length) lines.push("Steps taken:", ...steps.flatMap((s) => s.items.map((i) => `- ${i.at}: ${i.label}${i.note ? ` (${i.note})` : ""}`)));

  return { clientName, started: fmt(board.started_at), prepared: fmt(new Date().toISOString()), situation, facts, steps, checks, evidence, filed, text: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
}
