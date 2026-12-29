import { supabaseAdmin } from "./supabase/admin";

// Looks up the client behind a public report link. Server only; not a server action.
export async function clientForToken(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const db = supabaseAdmin();
  const { data } = await db.from("clients").select("id, name, agency_id, agencies(name, brand)").eq("settings->>report_token", token).maybeSingle();
  return data;
}
