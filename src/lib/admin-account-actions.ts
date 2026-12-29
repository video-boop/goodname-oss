"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";
import { supabaseAdmin } from "./supabase/admin";
import { isPlatformAdmin } from "./platform";

// Platform admin actions on a workspace. Every one is audited with no client_id (platform-level).

async function adminOnly() {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user || !(await isPlatformAdmin(user.email))) throw new Error("Admins only");
  return user;
}
const audit = (actor: string, action: string, agencyId: string, meta: Record<string, unknown> = {}) =>
  supabaseAdmin().from("audit_log").insert({ client_id: null, actor, action, target_type: "agency", target_id: agencyId, meta });
const refresh = (id: string) => { revalidatePath("/admin"); revalidatePath("/admin/accounts"); revalidatePath(`/admin/accounts/${id}`); };

export async function setWorkspacePaused(agencyId: string, paused: boolean) {
  const user = await adminOnly();
  await supabaseAdmin().from("agency_admin").upsert({ agency_id: agencyId, paused_at: paused ? new Date().toISOString() : null, updated_at: new Date().toISOString() });
  await audit(user.id, paused ? "workspace.pause" : "workspace.resume", agencyId);
  refresh(agencyId);
}

export async function saveWorkspaceControls(agencyId: string, form: FormData) {
  const user = await adminOnly();
  const raw = String(form.get("client_limit") ?? "").trim();
  const client_limit = raw === "" ? null : Math.max(0, Math.min(10000, parseInt(raw, 10) || 0));
  const note = String(form.get("note") ?? "").trim().slice(0, 2000) || null;
  await supabaseAdmin().from("agency_admin").upsert({ agency_id: agencyId, client_limit, note, updated_at: new Date().toISOString() });
  await audit(user.id, "workspace.controls", agencyId, { client_limit });
  refresh(agencyId);
}

export async function renameWorkspace(agencyId: string, form: FormData) {
  const user = await adminOnly();
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  if (name.length < 2) throw new Error("Enter a name");
  await supabaseAdmin().from("agencies").update({ name }).eq("id", agencyId);
  await audit(user.id, "workspace.rename", agencyId, { name });
  refresh(agencyId);
}

// Removes a person's access to the workspace. Their sign-in stays; they land on the invite-only screen.
export async function removeOperator(agencyId: string, userId: string) {
  const user = await adminOnly();
  const db = supabaseAdmin();
  const { data: op } = await db.from("operators").select("role").eq("agency_id", agencyId).eq("user_id", userId).maybeSingle();
  if (!op) throw new Error("Not in this workspace");
  if (op.role === "owner") throw new Error("The owner can't be removed. Delete the workspace instead.");
  await db.from("operators").delete().eq("agency_id", agencyId).eq("user_id", userId);
  await audit(user.id, "workspace.remove_user", agencyId, { user_id: userId });
  refresh(agencyId);
}

// Deletes the workspace and everything in it (clients, findings, cases, evidence rows cascade). The admin types
// the workspace name to confirm. Not reversible.
export async function deleteWorkspace(agencyId: string, form: FormData) {
  const user = await adminOnly();
  const db = supabaseAdmin();
  const { data: ag } = await db.from("agencies").select("name").eq("id", agencyId).single();
  if (!ag) throw new Error("Not found");
  if (String(form.get("confirm") ?? "").trim() !== ag.name) throw new Error("Type the workspace name exactly to confirm.");
  const { count } = await db.from("clients").select("id", { count: "exact", head: true }).eq("agency_id", agencyId);
  await audit(user.id, "workspace.delete", agencyId, { name: ag.name, clients: count ?? 0 });
  const { error } = await db.from("agencies").delete().eq("id", agencyId);
  if (error) throw new Error(error.message);
  revalidatePath("/admin"); revalidatePath("/admin/accounts");
  redirect("/admin/accounts");
}
