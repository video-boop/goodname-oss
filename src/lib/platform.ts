import { supabaseAdmin } from "./supabase/admin";

// Platform admins run Goodname itself: invites, the known-sites list, scanner health. Being an admin does not
// open other workspaces' clients; every workspace (agency) only sees its own data.
// Admins come from two places, either one is enough:
//   - PLATFORM_ADMIN_EMAILS env var (comma separated), set in Vercel
//   - the platform_admins table (service role only), for adding an admin without a redeploy
const envAdmins = () => (process.env.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

export async function platformAdmins(): Promise<string[]> {
  const { data } = await supabaseAdmin().from("platform_admins").select("email");
  return [...new Set([...envAdmins(), ...(data ?? []).map((r) => String(r.email).toLowerCase())])];
}

export async function isPlatformAdmin(email?: string | null) {
  if (!email) return false;
  const e = email.toLowerCase();
  if (envAdmins().includes(e)) return true;
  const { data } = await supabaseAdmin().from("platform_admins").select("email").eq("email", e).maybeSingle();
  return !!data;
}

// Who may create a workspace: platform admins, and anyone an admin has invited.
// SIGNUP_MODE=open lets anyone who signs in create one (off by default: every workspace spends your API keys).
export async function canCreateWorkspace(email?: string | null) {
  if (!email) return false;
  if (process.env.SIGNUP_MODE === "open" || (await isPlatformAdmin(email))) return true;
  const { data } = await supabaseAdmin().from("invites").select("email").eq("email", email.toLowerCase()).maybeSingle();
  return !!data;
}
