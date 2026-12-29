import type { SupabaseClient } from "@supabase/supabase-js";
import { progress, progressSentence, STOPS, type BoardState } from "./crisis";

// What the operator's home page needs: the things that need a decision across every client,
// one line per client, and the last 30 days. Reads through the operator's own session (RLS applies).

export type Todo = { tone: "crit" | "warn"; title: string; sub: string; who: string; clientId: string; to: string; action: string };
export type ClientLine = { id: string; name: string; status: "crisis" | "watching"; statusText: string; board: string; boardPct: number | null; review: number; cases: number; last: string | null };

const days = (iso?: string | null) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86400e3) : null);
const host = (u?: string | null) => { try { return new URL(u ?? "").hostname.replace(/^www\./, ""); } catch { return ""; } };

export async function todayData(db: SupabaseClient) {
  const since = new Date(Date.now() - 30 * 86400e3).toISOString();
  const [{ data: clients }, { data: alerts }, { data: cases }, { data: scans }, { data: removedCases }] = await Promise.all([
    db.from("clients").select("id, name, settings, crisis_mode_until").order("name"),
    db.from("alerts").select("id, client_id, source, url, title, severity, classification, first_seen, status").eq("status", "new").neq("severity", "info").order("first_seen", { ascending: false }).limit(2000),
    db.from("cases").select("id, client_id, ref, platform, instrument, status, filed_at, resolved_at, created_at").in("status", ["draft", "filed", "escalated"]),
    db.from("scans").select("client_id, status, hits_found, started_at").gte("started_at", since),
    db.from("cases").select("client_id, status, filed_at, resolved_at, instrument").eq("status", "removed").gte("resolved_at", since),
  ]);
  const C = clients ?? [], A = alerts ?? [], K = cases ?? [], S = scans ?? [];
  const name = (id: string) => C.find((c) => c.id === id)?.name ?? "";
  const first = (id: string) => name(id).split(/\s+/)[0];

  const todo: Todo[] = [];
  // Confirmed-looking fakes: action-severity impersonation on known fake-profile sites or dating sites.
  for (const a of A.filter((x) => x.severity === "action" && ["impersonation", "scam"].includes(x.classification ?? "")).slice(0, 3)) {
    todo.push({ tone: "crit", title: `${host(a.url) || a.source}: ${a.title ?? "possible fake profile"}`.slice(0, 90), sub: `Found ${days(a.first_seen) === 0 ? "today" : `${days(a.first_seen)} days ago`} by ${a.source}`, who: first(a.client_id), clientId: a.client_id, to: "/queue", action: "Review" });
  }
  // Boards that stalled: in crisis, not finished, nothing checked for 3 days.
  for (const c of C) {
    const b = (c.settings as { crisis_board?: BoardState } | null)?.crisis_board;
    if (!b) continue;
    const p = progress(b);
    if (p.current >= STOPS.length) continue;
    const lastDone = Object.values(b.done).sort().pop() ?? b.started_at;
    const d = days(lastDone) ?? 0;
    if (d >= 3) todo.push({ tone: d >= 7 ? "crit" : "warn", title: `${first(c.id)}'s board has been on ${STOPS[p.current].name} for ${d} days`, sub: `Nothing checked off since ${new Date(lastDone).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`, who: first(c.id), clientId: c.id, to: "/crisis", action: "Send a nudge" });
  }
  // Platforms not answering: filed cases with no resolution after 7 days.
  for (const k of K.filter((x) => x.status === "filed" && (days(x.filed_at) ?? 0) >= 7)) {
    todo.push({ tone: (days(k.filed_at) ?? 0) >= 14 ? "crit" : "warn", title: `${k.platform ?? k.instrument} hasn't answered ${k.ref}`, sub: `Sent ${days(k.filed_at)} days ago`, who: first(k.client_id), clientId: k.client_id, to: "/cases", action: "Follow up" });
  }
  // Image matches piling up.
  for (const c of C) {
    const n = A.filter((a) => a.client_id === c.id && ["lens", "yandex", "tineye"].includes(a.source)).length;
    if (n >= 5) todo.push({ tone: "warn", title: `${n} photo matches to look at`, sub: "Most are lookalikes; a quick pass clears them", who: first(c.id), clientId: c.id, to: "/queue", action: "Review" });
  }
  // Drafted cases never sent.
  for (const k of K.filter((x) => x.status === "draft" && (days(x.created_at) ?? 0) >= 2)) {
    todo.push({ tone: "warn", title: `${k.ref} is drafted but not sent`, sub: `${k.platform ?? k.instrument}, drafted ${days(k.created_at)} days ago`, who: first(k.client_id), clientId: k.client_id, to: "/cases", action: "Send it" });
  }
  const order = { crit: 0, warn: 1 };
  todo.sort((a, b) => order[a.tone] - order[b.tone]);

  const lines: ClientLine[] = C.map((c) => {
    const crisis = !!c.crisis_mode_until && new Date(c.crisis_mode_until) > new Date();
    const b = (c.settings as { crisis_board?: BoardState } | null)?.crisis_board;
    const p = b ? progress(b) : null;
    const lastDone = b ? Object.values(b.done).sort().pop() : null;
    const stalled = p && p.current < STOPS.length && (days(lastDone ?? b!.started_at) ?? 0) >= 3;
    const lastScan = S.filter((s) => s.client_id === c.id).map((s) => s.started_at).sort().pop() ?? null;
    return {
      id: c.id, name: c.name, status: crisis ? "crisis" : "watching",
      statusText: crisis ? `Crisis, ${Math.max(0, days(c.crisis_mode_until) ? -days(c.crisis_mode_until)! : 0)} days left` : "Watching",
      board: !p ? "Not started" : p.current >= STOPS.length ? "Finished" : `${p.done} of ${p.total}${stalled ? `, stuck ${days(lastDone ?? b!.started_at)} days` : ""}`,
      boardPct: p ? Math.round((p.done / Math.max(1, p.total)) * 100) : null,
      review: A.filter((a) => a.client_id === c.id).length,
      cases: K.filter((k) => k.client_id === c.id).length,
      last: lastScan,
    };
  });

  // Per-day findings for the strip, action on top.
  const dayKeys = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 86400e3).toISOString().slice(0, 10));
  const { data: all30 } = await db.from("alerts").select("severity, first_seen").gte("first_seen", since).limit(5000);
  const perDay = dayKeys.map((d) => ({ d, n: 0, action: 0 }));
  for (const a of all30 ?? []) { const r = perDay.find((p) => p.d === a.first_seen.slice(0, 10)); if (r) { r.n++; if (a.severity === "action") r.action++; } }
  const removed = removedCases ?? [];
  const med = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const stats = {
    listingsRemoved: removed.filter((r) => r.instrument === "broker_optout" || r.instrument === "people_search").length,
    fakesRemoved: removed.filter((r) => r.instrument !== "broker_optout" && r.instrument !== "people_search").length,
    medianDays: med(removed.filter((r) => r.filed_at && r.resolved_at).map((r) => (Date.parse(r.resolved_at!) - Date.parse(r.filed_at!)) / 86400e3)),
    scans: S.length, skipped: S.filter((s) => s.status === "skipped").length, errors: S.filter((s) => s.status === "error").length,
  };
  return { todo, lines, perDay, stats, sentence: (c: ClientLine) => { const b = (C.find((x) => x.id === c.id)?.settings as { crisis_board?: BoardState } | null)?.crisis_board; return b ? progressSentence(progress(b)) : ""; } };
}
