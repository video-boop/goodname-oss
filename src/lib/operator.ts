import { supabaseServer } from "./supabase/server";

// Signed-in operator for server actions. Viewers can look but not change anything (approve, dismiss, file,
// run paid scans, issue board links).
export async function requireOperator(opts: { write?: boolean } = { write: true }) {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) throw new Error("Not signed in");
  if (opts.write !== false) {
    const { data: op } = await db.from("operators").select("role").eq("user_id", user.id).maybeSingle();
    if (!op) throw new Error("No workspace");
    if (op.role === "viewer") throw new Error("Your role is view only. Ask the workspace owner to make changes.");
  }
  return { db, user };
}
