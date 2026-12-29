import { supabaseServer } from "./supabase/server";
import { cookies } from "next/headers";

// Resolves the operator's agency and the currently selected client (cookie "rm_client", else first client).
export async function currentContext() {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  const { data: op } = await db.from("operators").select("agency_id, role, display_name, agencies(name, brand)").eq("user_id", user!.id).single();
  const { data: clients } = await db.from("clients").select("id, name, slug, plan, crisis_mode_until").order("name");
  const store = await cookies();
  const want = store.get("rm_client")?.value;
  const client = clients?.find((c) => c.id === want) ?? clients?.[0] ?? null;
  return { db, user: user!, op, clients: clients ?? [], client };
}
