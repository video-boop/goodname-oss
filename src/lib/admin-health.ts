import { supabaseAdmin } from "./supabase/admin";
import { WORKER_SCANNERS } from "./scanners/worker-queue";
import { lastBrokerImport } from "./brokers";

// What the platform admin page needs to answer "is anything broken?" and "what needs me?" in one look:
// a health tile per subsystem, a list of things to act on, scanner outcomes for the day, 30-day activity,
// and one line per workspace with real activity numbers. Service role; counts only, never client content.

export type Tone = "ok" | "warn" | "crit" | "off";
export type Tile = { key: string; label: string; tone: Tone; value: string; detail: string; href?: string };
export type Attention = { tone: "crit" | "warn"; title: string; sub: string; href: string; action: string };
export type ScannerDay = { scanner: string; ok: number; skipped: number; error: number; lastError: string | null; last: string | null };
export type Workspace = { id: string; name: string; owner: string; lastSignIn: string | null; users: number; clients: number; plans: Record<string, number>; scans30: number; alerts30: number; openAlerts: number; openCases: number; lastScan: string | null; created: string };

export const KEYS: [string, string][] = [
  ["SERPER_API_KEY", "Web, dating, Lens, account finder"], ["BRAVE_API_KEY", "Web search (second engine)"], ["SERPAPI_API_KEY", "Yandex reverse image"],
  ["TINEYE_API_KEY", "TinEye reverse image"], ["HIBP_API_KEY", "Breach checks"], ["YOUTUBE_API_KEY", "YouTube"], ["OPENAI_API_KEY", "Triage classifier"],
];

const H = 3600e3, D = 86400e3;
const ago = (iso: string | null | undefined) => (iso ? Date.now() - Date.parse(iso) : Infinity);
export function rel(iso: string | null | undefined) {
  if (!iso) return "never";
  const ms = ago(iso);
  if (ms < 90e3) return "just now";
  if (ms < H) return `${Math.round(ms / 60e3)} min ago`;
  if (ms < D) return `${Math.round(ms / H)} h ago`;
  return `${Math.round(ms / D)} d ago`;
}
const worst = (...t: Tone[]): Tone => (t.includes("crit") ? "crit" : t.includes("warn") ? "warn" : t.includes("ok") ? "ok" : "off");

type Job = { id: string; kind: string; status: string; worker: string | null; error: string | null; created_at: string; heartbeat_at: string | null; finished_at: string | null };
type CronRow = { jobname: string; schedule: string; active: boolean; last_start: string | null; last_status: string | null; last_message: string | null };

export async function adminHealth() {
  const db = supabaseAdmin();
  const since24 = new Date(Date.now() - D).toISOString();
  const since30 = new Date(Date.now() - 30 * D).toISOString();
  const [
    { data: jobs }, { data: cron }, { data: scans }, { data: alerts30 }, { data: openAlerts }, { data: openCases },
    { data: agencies }, { data: ops }, { data: clients }, { data: invites }, { data: users }, { count: activeAssets }, esc, brokerImport,
  ] = await Promise.all([
    db.from("worker_jobs").select("id, kind, status, worker, error, created_at, heartbeat_at, finished_at").or(`created_at.gte.${since24},status.in.(queued,running)`).order("created_at", { ascending: false }).limit(2000),
    db.rpc("admin_cron_status"),
    db.from("scans").select("client_id, scanner, status, error, started_at").gte("started_at", since30).order("started_at", { ascending: false }).limit(20000),
    db.from("alerts").select("client_id, severity, first_seen").gte("first_seen", since30).limit(20000),
    db.from("alerts").select("client_id").eq("status", "new").neq("severity", "info").limit(20000),
    db.from("cases").select("client_id").in("status", ["draft", "filed", "escalated"]).limit(5000),
    db.from("agencies").select("id, name, created_at").order("created_at"),
    db.from("operators").select("agency_id, role, user_id"),
    db.from("clients").select("id, agency_id, plan"),
    db.from("invites").select("email, note, created_at, used_at").order("created_at", { ascending: false }),
    db.auth.admin.listUsers({ perPage: 200 }).then((r) => ({ data: r.data?.users ?? [] })),
    db.from("assets").select("id", { count: "exact", head: true }).eq("active", true),
    db.from("escalations").select("id", { count: "exact", head: true }).eq("status", "flagged").then((r) => r.count ?? 0, () => null),
    lastBrokerImport(),
  ]);
  const J = (jobs ?? []) as Job[], S = scans ?? [], S24 = S.filter((s) => s.started_at >= since24);
  const C = (cron ?? []) as CronRow[];
  const attention: Attention[] = [];

  // --- Workers: worker containers, seen only through their jobs. ----------------------------------------
  const byWorker = new Map<string, { beat: string | null; done: string | null }>();
  for (const j of J) {
    if (!j.worker) continue;
    const w = byWorker.get(j.worker) ?? { beat: null, done: null };
    if (j.heartbeat_at && (!w.beat || j.heartbeat_at > w.beat)) w.beat = j.heartbeat_at;
    if (j.finished_at && (!w.done || j.finished_at > w.done)) w.done = j.finished_at;
    byWorker.set(j.worker, w);
  }
  const queued = J.filter((j) => j.status === "queued"), running = J.filter((j) => j.status === "running");
  const staleQueued = queued.filter((j) => ago(j.created_at) > 30 * 60e3);
  const staleRunning = running.filter((j) => ago(j.heartbeat_at) > 20 * 60e3);
  const failed24 = J.filter((j) => j.status === "failed" && j.finished_at && j.finished_at >= since24);
  const needsHuman = J.filter((j) => j.status === "needs_human");
  const lastAny = [...byWorker.values()].map((w) => w.beat ?? w.done).filter(Boolean).sort().pop() ?? null;
  const workerTone: Tone = staleRunning.length || (staleQueued.length && ago(lastAny) > 30 * 60e3) ? "crit" : staleQueued.length || failed24.length ? "warn" : byWorker.size ? "ok" : "off";
  const workersDetail = byWorker.size
    ? [...byWorker.entries()].map(([name, w]) => `${name} ${rel(w.beat ?? w.done)}`).join(" · ")
    : "no worker has claimed a job yet";
  const tiles: Tile[] = [{
    key: "workers", label: "Workers", tone: workerTone,
    value: running.length ? `${running.length} running` : queued.length ? `${queued.length} queued` : "idle",
    detail: workersDetail,
  }];
  if (staleRunning.length) attention.push({ tone: "crit", title: `${staleRunning.length} running job${staleRunning.length > 1 ? "s" : ""} stopped sending heartbeats`, sub: `${staleRunning.map((j) => j.kind).join(", ")}; a container may have crashed. The queue retries after 20 minutes.`, href: "/admin#workers", action: "Check the server" });
  if (staleQueued.length) attention.push({ tone: ago(lastAny) > 30 * 60e3 ? "crit" : "warn", title: `${staleQueued.length} job${staleQueued.length > 1 ? "s" : ""} waiting over 30 minutes`, sub: `${[...new Set(staleQueued.map((j) => j.kind))].join(", ")}. Last worker activity ${rel(lastAny)}.`, href: "/admin#workers", action: "Check the server" });
  if (failed24.length) attention.push({ tone: "warn", title: `${failed24.length} worker job${failed24.length > 1 ? "s" : ""} failed today`, sub: (failed24[0].error ?? "").slice(0, 140) || failed24.map((j) => j.kind).join(", "), href: "/admin#workers", action: "See errors" });
  if (needsHuman.length) attention.push({ tone: "warn", title: `${needsHuman.length} broker run${needsHuman.length > 1 ? "s" : ""} need a person`, sub: "CAPTCHAs or forms the engine couldn't finish.", href: "/brokers", action: "Finish by hand" });

  // --- Schedules: pg_cron in the database, Vercel crons seen through what they produce. --------------------
  const ct = C.find((c) => c.jobname === "goodname-ct-watch");
  const cronBad = C.filter((c) => c.active && (c.last_status === "failed" || (c.jobname === "goodname-ct-watch" && ago(c.last_start) > 35 * 60e3)));
  const lastVercelScan = S.find((s) => !WORKER_SCANNERS.has(s.scanner))?.started_at ?? null;
  const lastIngest = S.find((s) => WORKER_SCANNERS.has(s.scanner))?.started_at ?? null;
  const scanTone: Tone = !activeAssets ? "off" : ago(lastVercelScan) > 3 * H ? "crit" : ago(lastVercelScan) > 90 * 60e3 ? "warn" : "ok";
  const schedTone = worst(C.length ? (cronBad.length ? "crit" : "ok") : "off", scanTone);
  tiles.push({
    key: "schedules", label: "Schedules", tone: schedTone,
    value: schedTone === "ok" ? "on time" : schedTone === "off" ? "nothing to run" : cronBad.length ? `${cronBad.length} off` : "scan cron late",
    detail: `hourly scan ${rel(lastVercelScan)} · worker results ${rel(lastIngest)} · cert watch ${ct ? rel(ct.last_start) : "not scheduled"}`,
  });
  for (const c of cronBad) attention.push({ tone: "crit", title: `Database schedule ${c.jobname.replace(/^goodname-/, "")} ${c.last_status === "failed" ? "failed" : "hasn't run"}`, sub: c.last_status === "failed" ? (c.last_message ?? "").slice(0, 140) : `Last run ${rel(c.last_start)}; it should run ${c.schedule}.`, href: "/admin#schedules", action: "Check pg_cron" });
  if (scanTone === "crit") attention.push({ tone: "crit", title: "The hourly scan hasn't run", sub: `Last scanner activity ${rel(lastVercelScan)} with ${activeAssets} active assets. Check the Vercel cron and CRON_SECRET.`, href: "/admin#schedules", action: "Check Vercel" });

  // --- Scanners, last 24 hours. ---------------------------------------------------------------------------
  const byScanner = new Map<string, ScannerDay>();
  for (const s of S24) {
    const r: ScannerDay = byScanner.get(s.scanner) ?? { scanner: s.scanner, ok: 0, skipped: 0, error: 0, lastError: null, last: null };
    if (s.status === "ok" || s.status === "skipped" || s.status === "error") r[s.status as "ok" | "skipped" | "error"]++;
    if (s.status === "error" && !r.lastError) r.lastError = (s.error ?? "").slice(0, 160);
    if (!r.last) r.last = s.started_at;
    byScanner.set(s.scanner, r);
  }
  const scanners = [...byScanner.values()].sort((a, b) => b.ok + b.skipped + b.error - (a.ok + a.skipped + a.error));
  const errors24 = S24.filter((s) => s.status === "error").length;
  const sick = scanners.filter((s) => s.ok + s.error >= 4 && s.error / (s.ok + s.error) >= 0.25);
  tiles.push({
    key: "scanners", label: "Scans, 24 h", tone: sick.length ? "warn" : S24.length ? "ok" : "off",
    value: String(S24.length), detail: S24.length ? `${errors24} error${errors24 === 1 ? "" : "s"}, ${S24.filter((s) => s.status === "skipped").length} skipped, ${byScanner.size} scanners` : "no scans in the last day",
  });
  for (const s of sick) attention.push({ tone: "warn", title: `${s.scanner} is failing ${Math.round((s.error / (s.ok + s.error)) * 100)}% of the time`, sub: s.lastError ?? "", href: "/admin#scanners", action: "See error" });

  // --- Keys and escalations. -------------------------------------------------------------------------------
  const missing = KEYS.filter(([k]) => !process.env[k]);
  tiles.push({ key: "keys", label: "Scanner keys", tone: missing.length ? "warn" : "ok", value: missing.length ? `${missing.length} missing` : "all set", detail: missing.length ? missing.map(([k]) => k.replace(/_API_KEY$/, "").toLowerCase()).join(", ") : `${KEYS.length} keys configured` });
  if (missing.length) attention.push({ tone: "warn", title: `${missing.length} scanner key${missing.length > 1 ? "s" : ""} missing`, sub: missing.map(([k, w]) => `${k}: ${w}`).join("; "), href: "/admin#keys", action: "Add in Vercel" });
  if (esc !== null) {
    tiles.push({ key: "escalations", label: "Escalations", tone: esc ? "crit" : "ok", value: esc ? `${esc} waiting` : "none", detail: esc ? "report within 24 hours" : "nothing flagged", href: "/admin/escalations" });
    if (esc) attention.push({ tone: "crit", title: `${esc} escalation${esc > 1 ? "s" : ""} waiting for review`, sub: "Metadata only. Report to the destination shown, then record the confirmation number.", href: "/admin/escalations", action: "Review" });
  }

  // --- Workspaces, with real activity. --------------------------------------------------------------------
  const emailOf = new Map((users ?? []).map((u) => [u.id, { email: u.email ?? "", last: u.last_sign_in_at ?? null }]));
  const workspaces: Workspace[] = (agencies ?? []).map((a) => {
    const mine = (clients ?? []).filter((c) => c.agency_id === a.id);
    const ids = new Set(mine.map((c) => c.id));
    const owner = (ops ?? []).find((o) => o.agency_id === a.id && o.role === "owner");
    const plans: Record<string, number> = {};
    for (const c of mine) plans[c.plan] = (plans[c.plan] ?? 0) + 1;
    const myScans = S.filter((s) => ids.has(s.client_id));
    const signIns = (ops ?? []).filter((o) => o.agency_id === a.id).map((o) => emailOf.get(o.user_id)?.last ?? null).filter(Boolean).sort();
    return {
      id: a.id, name: a.name, owner: owner ? emailOf.get(owner.user_id)?.email ?? "" : "", lastSignIn: signIns.pop() ?? null,
      users: (ops ?? []).filter((o) => o.agency_id === a.id).length, clients: mine.length, plans,
      scans30: myScans.length, alerts30: (alerts30 ?? []).filter((x) => ids.has(x.client_id)).length,
      openAlerts: (openAlerts ?? []).filter((x) => ids.has(x.client_id)).length, openCases: (openCases ?? []).filter((x) => ids.has(x.client_id)).length,
      lastScan: myScans[0]?.started_at ?? null, created: a.created_at,
    };
  });
  for (const w of workspaces) {
    const watching = (w.plans.monitoring ?? 0) + (w.plans.crisis ?? 0);
    if (watching && ago(w.lastScan) > 7 * D) attention.push({ tone: "warn", title: `${w.name} has ${watching} client${watching > 1 ? "s" : ""} on a plan but no scans in a week`, sub: `Last scan ${rel(w.lastScan)}. Assets may be inactive or the workspace may have gone quiet.`, href: "/admin#workspaces", action: "Look" });
  }
  const oldInvites = (invites ?? []).filter((i) => !i.used_at && ago(i.created_at) > 14 * D);
  if (oldInvites.length) attention.push({ tone: "warn", title: `${oldInvites.length} invite${oldInvites.length > 1 ? "s" : ""} unused for over two weeks`, sub: oldInvites.map((i) => i.email).join(", "), href: "/admin#invites", action: "Nudge or revoke" });
  if (!brokerImport || ago(brokerImport) > 45 * D) attention.push({ tone: "warn", title: brokerImport ? "Broker catalog is over 45 days old" : "Broker catalog not imported", sub: brokerImport ? `Last refreshed ${rel(brokerImport)}. Registries change monthly.` : "Removals can't run without it.", href: "/admin#brokers", action: "Refresh" });

  // --- 30 days: scans and findings per day. ---------------------------------------------------------------
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * D).toISOString().slice(0, 10));
  const perDay = days.map((d) => ({ d, scans: 0, errors: 0, findings: 0, action: 0 }));
  for (const s of S) { const r = perDay.find((p) => p.d === s.started_at.slice(0, 10)); if (r) { r.scans++; if (s.status === "error") r.errors++; } }
  for (const a of alerts30 ?? []) { const r = perDay.find((p) => p.d === a.first_seen.slice(0, 10)); if (r) { r.findings++; if (a.severity === "action") r.action++; } }

  const order = { crit: 0, warn: 1 };
  attention.sort((a, b) => order[a.tone] - order[b.tone]);
  return {
    tiles, attention, scanners, workspaces, perDay, invites: invites ?? [], cron: C,
    jobs: { queued: queued.length, running: running.length, failed24: failed24.length, needsHuman: needsHuman.length, recent: J.filter((j) => j.status !== "ingested").slice(0, 12), byWorker: [...byWorker.entries()].map(([name, w]) => ({ name, ...w })) },
    stats: { scans30: S.length, errors30: S.filter((s) => s.status === "error").length, findings30: (alerts30 ?? []).length, action30: (alerts30 ?? []).filter((a) => a.severity === "action").length },
  };
}
