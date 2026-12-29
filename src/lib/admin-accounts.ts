import { supabaseAdmin } from "./supabase/admin";

// One workspace (agency) for the platform admin: activity, people, and the platform's own switches for it.
// Counts and timestamps only. Client names, findings and cases stay inside the workspace.

const D = 86400e3;

export async function workspaceDetail(id: string) {
  const db = supabaseAdmin();
  const since30 = new Date(Date.now() - 30 * D).toISOString();
  const { data: agency } = await db.from("agencies").select("id, name, slug, brand, created_at").eq("id", id).maybeSingle();
  if (!agency) return null;
  const [{ data: ctrl }, { data: ops }, { data: clients }, { data: users }] = await Promise.all([
    db.from("agency_admin").select("paused_at, client_limit, note, updated_at").eq("agency_id", id).maybeSingle(),
    db.from("operators").select("user_id, role, display_name, created_at").eq("agency_id", id).order("created_at"),
    db.from("clients").select("id, plan, crisis_mode_until, created_at").eq("agency_id", id),
    db.auth.admin.listUsers({ perPage: 200 }).then((r) => ({ data: r.data?.users ?? [] })),
  ]);
  const ids = (clients ?? []).map((c) => c.id);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const none = { data: [] as any[] };
  const [{ data: scans }, { data: alerts }, { data: openAlerts }, { data: cases }, { data: audit }, { data: assets }, { data: jobs }] = ids.length ? await Promise.all([
    db.from("scans").select("client_id, scanner, status, started_at").in("client_id", ids).gte("started_at", since30).limit(20000),
    db.from("alerts").select("client_id, severity, first_seen").in("client_id", ids).gte("first_seen", since30).limit(20000),
    db.from("alerts").select("client_id").in("client_id", ids).eq("status", "new").neq("severity", "info").limit(20000),
    db.from("cases").select("client_id, status, filed_at, resolved_at").in("client_id", ids).limit(5000),
    db.from("audit_log").select("client_id, action, at").in("client_id", ids).gte("at", since30).order("at", { ascending: false }).limit(2000),
    db.from("assets").select("client_id, type, active").in("client_id", ids).limit(5000),
    db.from("worker_jobs").select("client_id, kind, status, created_at").in("client_id", ids).gte("created_at", since30).limit(5000),
  ]) : [none, none, none, none, none, none, none];

  const userOf = new Map((users ?? []).map((u) => [u.id, u]));
  const people = (ops ?? []).map((o) => ({ userId: o.user_id, email: userOf.get(o.user_id)?.email ?? "", name: o.display_name, role: o.role, joined: o.created_at, lastSignIn: userOf.get(o.user_id)?.last_sign_in_at ?? null }));

  const plans: Record<string, number> = {};
  for (const c of clients ?? []) plans[c.plan] = (plans[c.plan] ?? 0) + 1;
  const inCrisis = (clients ?? []).filter((c) => c.crisis_mode_until && Date.parse(c.crisis_mode_until) > Date.now()).length;
  const S = scans ?? [], A = alerts ?? [], K = cases ?? [];
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * D).toISOString().slice(0, 10));
  const perDay = days.map((d) => ({ d, scans: 0, findings: 0, action: 0 }));
  for (const s of S) { const r = perDay.find((p) => p.d === s.started_at!.slice(0, 10)); if (r) r.scans++; }
  for (const a of A) { const r = perDay.find((p) => p.d === a.first_seen!.slice(0, 10)); if (r) { r.findings++; if (a.severity === "action") r.action++; } }
  const byScanner: Record<string, number> = {};
  for (const s of S) byScanner[s.scanner!] = (byScanner[s.scanner!] ?? 0) + 1;
  const assetTypes: Record<string, number> = {};
  for (const a of (assets ?? []) as { type: string; active: boolean }[]) if (a.active) assetTypes[a.type] = (assetTypes[a.type] ?? 0) + 1;
  const byAction: Record<string, number> = {};
  for (const e of audit ?? []) byAction[e.action!] = (byAction[e.action!] ?? 0) + 1;
  const jobKinds: Record<string, number> = {};
  for (const j of (jobs ?? []) as { kind: string }[]) jobKinds[j.kind] = (jobKinds[j.kind] ?? 0) + 1;

  return {
    agency, ctrl: ctrl ?? { paused_at: null, client_limit: null, note: null, updated_at: null }, people,
    clients: { total: (clients ?? []).length, plans, inCrisis },
    work: {
      openAlerts: (openAlerts ?? []).length,
      openCases: K.filter((k) => ["draft", "filed", "escalated"].includes(k.status!)).length,
      removed30: K.filter((k) => k.status === "removed" && k.resolved_at && k.resolved_at >= since30).length,
      scans30: S.length, errors30: S.filter((s) => s.status === "error").length, findings30: A.length, action30: A.filter((a) => a.severity === "action").length,
      lastScan: S.map((s) => s.started_at!).sort().pop() ?? null,
      lastActivity: (audit ?? [])[0]?.at ?? null,
      operatorActions30: (audit ?? []).length,
    },
    perDay, byScanner, assetTypes, byAction, jobKinds,
  };
}
