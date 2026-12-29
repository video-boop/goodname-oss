"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "./supabase/server";
import { supabaseAdmin } from "./supabase/admin";
import { isPlatformAdmin } from "./platform";
import { CATEGORIES, SMOKE_TEST_MARKER } from "./escalations";

async function adminOnly() {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user || !(await isPlatformAdmin(user.email))) throw new Error("Admins only");
  return user;
}

const clean = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max) || null;

// Status, report reference and notes. Marking "reported" needs the confirmation number (policy section 5).
export async function updateEscalation(id: string, form: FormData) {
  const user = await adminOnly();
  const db = supabaseAdmin();
  const status = String(form.get("status") ?? "");
  if (!["flagged", "reported", "closed"].includes(status)) throw new Error("Bad status");
  const report_ref = clean(form.get("report_ref"), 200);
  const { data: cur } = await db.from("escalations").select("category, reported_at").eq("id", id).single();
  if (!cur) throw new Error("Not found");
  if (status === "reported" && !report_ref && cur.category !== "test") throw new Error("Add the report confirmation number before marking it reported.");
  const patch: Record<string, unknown> = { status, report_ref, notes: clean(form.get("notes"), 4000) };
  if (status === "reported" && !cur.reported_at) patch.reported_at = new Date().toISOString();
  await db.from("escalations").update(patch).eq("id", id);
  await db.from("audit_log").insert({ client_id: null, actor: user.id, action: "escalation.update", target_type: "escalation", target_id: id, meta: { status } });
  revalidatePath("/admin/escalations");
}

// Something found outside the scanners (a tip, a manual search). Metadata only, same as the workers.
export async function addManualEscalation(form: FormData) {
  const user = await adminOnly();
  const category = String(form.get("category") ?? "");
  if (!CATEGORIES[category] || category === "test") throw new Error("Pick a category");
  const { data } = await supabaseAdmin().from("escalations").insert({
    source_tool: "manual", category, url: clean(form.get("url"), 2000), trigger_context: clean(form.get("trigger_context"), 500),
  }).select("id").single();
  await supabaseAdmin().from("audit_log").insert({ client_id: null, actor: user.id, action: "escalation.create", target_type: "escalation", target_id: data?.id ?? null, meta: { category } });
  revalidatePath("/admin/escalations");
}

// End-to-end test with no real content: a ping job whose echo carries the marker. The worker should withhold the
// item and record a "test" escalation; the email follows on the next workers cron.
export async function queueEscalationSmokeTest() {
  await adminOnly();
  await supabaseAdmin().from("worker_jobs").insert({
    kind: "ping", payload: { echo: [{ url: "https://example.invalid/escalation-test", note: SMOKE_TEST_MARKER }] },
  });
  revalidatePath("/admin/escalations");
}
