"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";
import { supabaseAdmin } from "./supabase/admin";
import { isPlatformAdmin, canCreateWorkspace } from "./platform";
import { DEFAULT_SITES } from "./sites";

async function me() {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) throw new Error("Not signed in");
  return user;
}
async function adminOnly() {
  const user = await me();
  if (!(await isPlatformAdmin(user.email))) throw new Error("Admins only");
  return user;
}

// First sign in: the person gets their own workspace and becomes its owner.
export async function createWorkspace(form: FormData) {
  const user = await me();
  if (!(await canCreateWorkspace(user.email))) throw new Error("Goodname is invite only right now.");
  const db = supabaseAdmin();
  const { data: existing } = await db.from("operators").select("agency_id").eq("user_id", user.id).maybeSingle();
  if (existing) redirect("/overview");
  const name = String(form.get("workspace") ?? "").trim().slice(0, 80) || "My workspace";
  const display = String(form.get("display_name") ?? "").trim().slice(0, 80) || null;
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "ws"}-${Math.random().toString(36).slice(2, 7)}`;
  const { data: agency, error } = await db.from("agencies").insert({ name, slug, brand: { product_name: "Goodname" } }).select("id").single();
  if (error || !agency) throw new Error(error?.message ?? "Could not create workspace");
  await db.from("operators").insert({ user_id: user.id, agency_id: agency.id, role: "owner", display_name: display });
  await db.from("invites").update({ used_at: new Date().toISOString(), agency_id: agency.id }).eq("email", (user.email ?? "").toLowerCase());
  await db.from("audit_log").insert({ client_id: null, actor: user.id, action: "workspace.create", target_type: "agency", target_id: agency.id, meta: { name } });
  redirect("/clients/new");
}

export async function inviteUser(form: FormData) {
  const user = await adminOnly();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email");
  await supabaseAdmin().from("invites").upsert({ email, invited_by: user.id, note: String(form.get("note") ?? "").slice(0, 200) || null }, { onConflict: "email" });
  revalidatePath("/admin");
}

export async function revokeInvite(email: string) {
  await adminOnly();
  await supabaseAdmin().from("invites").delete().eq("email", email).is("used_at", null);
  revalidatePath("/admin");
}

const CATEGORIES = ["fake_profile_farm", "profile_mirror", "scam_report", "reverse_search"];
const DEFAULTS: Record<string, { severity: string; classification: string; instrument: string }> = {
  fake_profile_farm: { severity: "action", classification: "impersonation", instrument: "platform_impersonation" },
  profile_mirror: { severity: "watch", classification: "image_match", instrument: "none" },
  scam_report: { severity: "watch", classification: "scam", instrument: "none" },
  reverse_search: { severity: "info", classification: "harmless", instrument: "none" },
};

// Known-sites list (shared by every workspace: it describes websites, not clients).
export async function saveSite(form: FormData) {
  const user = await adminOnly();
  const domain = String(form.get("domain") ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) throw new Error("Enter a domain like example.com");
  const category = CATEGORIES.includes(String(form.get("category"))) ? String(form.get("category")) : "profile_mirror";
  const d = DEFAULTS[category];
  await supabaseAdmin().from("site_intel").upsert({
    domain, label: String(form.get("label") ?? "").trim().slice(0, 80) || domain, category, ...d,
    what_it_means: String(form.get("what_it_means") ?? "").trim().slice(0, 600) || "Added by an admin.",
    how_to_act: String(form.get("how_to_act") ?? "").trim().slice(0, 400) || "Review the page and decide.",
    scan: form.get("scan") === "on", active: true, added_by: user.id,
  }, { onConflict: "domain" });
  revalidatePath("/admin");
}

export async function setSiteFlags(domain: string, patch: { scan?: boolean; active?: boolean }) {
  const user = await adminOnly();
  const db = supabaseAdmin();
  const { data: row } = await db.from("site_intel").select("domain").eq("domain", domain).maybeSingle();
  if (row) await db.from("site_intel").update(patch).eq("domain", domain);
  else {
    // A built-in default that has no table row yet: write the default with the change.
    const def = DEFAULT_SITES.find((x) => x.domain === domain);
    if (def) await db.from("site_intel").insert({ ...def, scan: !!def.scan, active: true, ...patch, added_by: user.id });
  }
  revalidatePath("/admin");
}

// Refreshes the shared data broker catalog from the California registry plus our people-search list.
export async function importBrokerCatalog() {
  await adminOnly();
  const { importBrokers } = await import("./brokers");
  await importBrokers();
  revalidatePath("/admin");
}
