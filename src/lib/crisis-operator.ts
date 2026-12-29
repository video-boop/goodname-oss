"use server";
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { requireOperator } from "./operator";

// Operator side: create or replace the client's private board link. Replacing it cuts off the old link
// (use it if the link was forwarded somewhere it shouldn't be). The board's progress is kept.
export async function issueBoardLink(clientId: string) {
  const { db, user } = await requireOperator({ write: true });
  const { data: c } = await db.from("clients").select("id, settings").eq("id", clientId).single();
  if (!c) throw new Error("Client not found");
  const settings = (c.settings ?? {}) as Record<string, unknown>;
  const replacing = !!settings.crisis_token;
  await db.from("clients").update({ settings: { ...settings, crisis_token: randomBytes(24).toString("base64url") } }).eq("id", clientId);
  await db.from("audit_log").insert({ client_id: clientId, actor: user.id, action: replacing ? "crisis.link_replaced" : "crisis.link_created", target_type: "client", target_id: clientId, meta: {} });
  revalidatePath("/crisis"); revalidatePath("/client");
}
