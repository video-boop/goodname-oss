"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "./supabase/server";
import { requireOperator } from "./operator";
import { draftNotice } from "./drafts";
import { captureEvidence } from "./evidence";
import { captureModeFor } from "./protect";

// Every action in this file changes something, so viewers are turned away here.
const ctx = () => requireOperator({ write: true });

async function audit(db: Awaited<ReturnType<typeof supabaseServer>>, clientId: string, actor: string, action: string, targetType: string, targetId: string, meta: Record<string, unknown> = {}) {
  await db.from("audit_log").insert({ client_id: clientId, actor, action, target_type: targetType, target_id: targetId, meta });
}

export async function approveAlert(alertId: string) {
  const { db, user } = await ctx();
  const { data: a } = await db.from("alerts").select("*").eq("id", alertId).single();
  if (!a) throw new Error("Alert not found");
  // Image matches skip evidence capture at scan time (too slow at volume); capture it once someone approves.
  if (a.url && !a.evidence?.html_sha256 && !a.evidence?.archive_url) {
    const ev = await captureEvidence(a.client_id, a.id, a.url, captureModeFor(a.classification));
    await db.from("alerts").update({ evidence: ev }).eq("id", a.id);
    a.evidence = ev;
  }
  const draft = draftNotice(a);
  const { data: c } = await db.from("cases").insert({
    client_id: a.client_id, alert_id: a.id, instrument: a.instrument ?? "none", platform: hostOf(a.url),
    status: "draft", draft_text: draft, recheck_at: new Date(Date.now() + 2 * 86400e3).toISOString(),
  }).select("id, ref").single();
  await db.from("alerts").update({ status: "approved" }).eq("id", alertId);
  await audit(db, a.client_id, user.id, "alert.approve", "alert", alertId, { case: c?.ref });
  revalidatePath("/queue"); revalidatePath("/cases"); revalidatePath("/");
  return c?.ref;
}

// Bulk status change from the review board (dismiss, hold, or restore to the queue for undo).
export async function setAlertsStatus(ids: string[], status: "new" | "held" | "dismissed") {
  if (!ids.length) return;
  const { db, user } = await ctx();
  const { data: rows } = await db.from("alerts").update({ status }).in("id", ids).select("id, client_id");
  for (const r of rows ?? []) await audit(db, r.client_id, user.id, `alert.${status === "new" ? "restore" : status === "held" ? "hold" : "dismiss"}`, "alert", r.id);
  revalidatePath("/queue"); revalidatePath("/overview");
}

export async function holdAlert(alertId: string) {
  const { db, user } = await ctx();
  const { data: a } = await db.from("alerts").update({ status: "held" }).eq("id", alertId).select("client_id").single();
  if (a) await audit(db, a.client_id, user.id, "alert.hold", "alert", alertId);
  revalidatePath("/queue");
}

export async function dismissAlert(alertId: string) {
  const { db, user } = await ctx();
  const { data: a } = await db.from("alerts").update({ status: "dismissed" }).eq("id", alertId).select("client_id").single();
  if (a) await audit(db, a.client_id, user.id, "alert.dismiss", "alert", alertId);
  revalidatePath("/queue");
}

export async function markFiled(caseId: string, platformCaseId: string) {
  const { db, user } = await ctx();
  const { data: cur } = await db.from("cases").select("instrument").eq("id", caseId).single();
  // TAKE IT DOWN: the platform's 48 hours run from receipt of the request. Recheck an hour after the deadline.
  const tid = cur?.instrument === "take_it_down";
  const deadline = tid ? new Date(Date.now() + 48 * 3600e3) : null;
  const patch = { status: "filed", filed_at: new Date().toISOString(), platform_case_id: platformCaseId || null, deadline_at: deadline?.toISOString() ?? null, recheck_at: new Date(deadline ? deadline.getTime() + 3600e3 : Date.now() + 2 * 86400e3).toISOString() };
  const { data: c } = await db.from("cases").update(patch).eq("id", caseId).select("client_id, alert_id").single();
  if (c) {
    await db.from("case_events").insert({ case_id: caseId, kind: "filed", note: `${platformCaseId ? `Platform case ${platformCaseId}` : "Filed"}${deadline ? `. TAKE IT DOWN deadline ${deadline.toISOString().slice(0, 16)} UTC` : ""}` });
    if (c.alert_id) await db.from("alerts").update({ status: "filed" }).eq("id", c.alert_id);
    await audit(db, c.client_id, user.id, "case.file", "case", caseId, { platform_case_id: platformCaseId });
  }
  revalidatePath("/cases");
}

// Report & Protect: record that the packet went to an agency or hotline (IC3, FTC, NCMEC, ...), with its reference.
export async function logAgencyReport(caseId: string, route: string, reference: string) {
  const { db, user } = await ctx();
  const { data: c } = await db.from("cases").select("client_id").eq("id", caseId).single();
  if (!c) throw new Error("Case not found");
  const ref = reference.trim().slice(0, 120);
  await db.from("case_events").insert({ case_id: caseId, kind: `report:${route.slice(0, 30)}`, note: ref || "Filed" });
  await audit(db, c.client_id, user.id, "case.agency_report", "case", caseId, { route, reference: ref });
  revalidatePath("/cases");
}

export async function setCaseStatus(caseId: string, status: "escalated" | "removed" | "not_removable" | "closed", note?: string) {
  const { db, user } = await ctx();
  const patch: Record<string, unknown> = { status };
  if (status === "removed" || status === "closed" || status === "not_removable") patch.resolved_at = new Date().toISOString();
  const { data: c } = await db.from("cases").update(patch).eq("id", caseId).select("client_id").single();
  if (c) {
    await db.from("case_events").insert({ case_id: caseId, kind: status, note: note ?? null });
    await audit(db, c.client_id, user.id, `case.${status}`, "case", caseId);
  }
  revalidatePath("/cases");
}

export async function setLeakStatus(id: string, status: "rotated" | "no_action") {
  const { db, user } = await ctx();
  const { data: l } = await db.from("leak_matches").update({ status }).eq("id", id).select("client_id").single();
  if (l) await audit(db, l.client_id, user.id, `leak.${status}`, "leak", id);
  revalidatePath("/leaks");
}

export async function addAsset(form: FormData) {
  const { db, user } = await ctx();
  const client_id = String(form.get("client_id"));
  const row = {
    client_id, type: String(form.get("type")), value: String(form.get("value")).trim(),
    platform: String(form.get("platform") || "") || null, image_url: String(form.get("image_url") || "") || null,
    cadence_minutes: Number(form.get("cadence_minutes") || 1440),
  };
  const { data } = await db.from("assets").insert(row).select("id").single();
  if (data) await audit(db, client_id, user.id, "asset.add", "asset", data.id, row);
  revalidatePath("/assets");
}

export async function toggleAsset(id: string, active: boolean) {
  const { db } = await ctx();
  await db.from("assets").update({ active }).eq("id", id);
  revalidatePath("/assets");
}

// New client under the operator's agency. Selects it and goes to the crisis board when it's a crisis intake.
export async function addClient(form: FormData) {
  const { db, user } = await ctx();
  const name = String(form.get("name") ?? "").trim().slice(0, 120);
  if (name.length < 2) throw new Error("Enter the client's name");
  const { data: op } = await db.from("operators").select("agency_id").eq("user_id", user.id).single();
  if (!op) throw new Error("No agency");
  const { supabaseAdmin } = await import("./supabase/admin");
  const { data: ag } = await supabaseAdmin().from("agency_admin").select("client_limit").eq("agency_id", op.agency_id).maybeSingle();
  if (ag?.client_limit != null) {
    const { count } = await db.from("clients").select("id", { count: "exact", head: true }).eq("agency_id", op.agency_id);
    if ((count ?? 0) >= ag.client_limit) throw new Error(`This workspace is at its limit of ${ag.client_limit} clients. Ask Goodname to raise it.`);
  }
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "client";
  const slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  const { data: c, error } = await db.from("clients").insert({ agency_id: op.agency_id, name, slug }).select("id").single();
  if (error || !c) throw new Error(error?.message ?? "Could not create client");
  await audit(db, c.id, user.id, "client.add", "client", c.id, { name });
  const { cookies } = await import("next/headers");
  (await cookies()).set("rm_client", c.id, { path: "/", maxAge: 31536000 });
  const { redirect } = await import("next/navigation");
  redirect(form.get("crisis") ? "/crisis" : "/assets");
}

export async function setCrisisMode(clientId: string, on: boolean) {
  const { db, user } = await ctx();
  await db.from("clients").update({ crisis_mode_until: on ? new Date(Date.now() + 14 * 86400e3).toISOString() : null }).eq("id", clientId);
  await audit(db, clientId, user.id, on ? "client.crisis_on" : "client.crisis_off", "client", clientId);
  revalidatePath("/");
}

function hostOf(url?: string | null) { try { return url ? new URL(url).hostname.replace(/^www\./, "") : null; } catch { return null; } }

export async function scanNow(clientId: string) {
  const { db, user } = await ctx();
  const { data: ok } = await db.from("clients").select("id").eq("id", clientId).maybeSingle();
  if (!ok) throw new Error("Not your client");
  const { runDueScans } = await import("./pipeline");
  const summary = await runDueScans({ force: true, clientId });
  await audit(db, clientId, user.id, "scan.manual", "client", clientId, { ran: summary.length });
  revalidatePath("/assets"); revalidatePath("/overview"); revalidatePath("/queue"); revalidatePath("/domains"); revalidatePath("/leaks");
}

// "Never again from this site": dismisses every open finding from the host for this client and records a
// suppression so the scanners drop future ones before triage.
export async function suppressHost(alertId: string, everyClient = false) {
  const { db, user } = await ctx();
  const { data: a } = await db.from("alerts").select("id, client_id, url").eq("id", alertId).single();
  if (!a?.url) return { ok: false as const, error: "No site on this finding." };
  const host = (() => { try { return new URL(a.url!).hostname.toLowerCase().replace(/^(www|m)\./, ""); } catch { return ""; } })();
  if (!host) return { ok: false as const, error: "No site on this finding." };
  const { data: c } = await db.from("clients").select("agency_id").eq("id", a.client_id).single();
  if (!c) return { ok: false as const, error: "Client not found." };
  await db.from("suppressions").upsert({ agency_id: c.agency_id, client_id: everyClient ? null : a.client_id, kind: "host", value: host, created_by: user.id }, { onConflict: "agency_id,client_id,kind,value", ignoreDuplicates: true });
  let q = db.from("alerts").update({ status: "dismissed" }).in("status", ["new", "held"]).ilike("url", `%${host}%`);
  if (!everyClient) q = q.eq("client_id", a.client_id);
  const { data: rows } = await q.select("id");
  await audit(db, a.client_id, user.id, "site.suppress", "alert", alertId, { host, every_client: everyClient, dismissed: rows?.length ?? 0 });
  revalidatePath("/queue"); revalidatePath("/overview");
  return { ok: true as const, host, dismissed: rows?.length ?? 0 };
}

// Apply the noise rules to everything already waiting for this client.
export async function regateQueueAction(clientId: string) {
  const { db, user } = await ctx();
  const { data: c } = await db.from("clients").select("id").eq("id", clientId).maybeSingle();
  if (!c) throw new Error("Client not found");
  const { regateQueue } = await import("./noise");
  const r = await regateQueue(clientId);
  await audit(db, clientId, user.id, "queue.regate", "client", clientId, r);
  revalidatePath("/queue"); revalidatePath("/overview");
  return r;
}
