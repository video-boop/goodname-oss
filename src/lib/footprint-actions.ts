"use server";
import { revalidatePath } from "next/cache";
import { requireOperator } from "./operator";
import { clientForBoardToken } from "./crisis-client";
import { runFootprint, latestFootprint } from "./footprint";

// Operator: run for the selected client (access checked through row level security).
export async function runFootprintOperator(clientId: string) {
  const { db } = await requireOperator({ write: true });
  const { data: c } = await db.from("clients").select("id").eq("id", clientId).maybeSingle();
  if (!c) throw new Error("Client not found");
  await runFootprint(clientId, "operator");
  revalidatePath("/footprint");
}

// Client, from their board: once a day.
export async function runFootprintBoard(token: string) {
  const c = await clientForBoardToken(token);
  if (!c) return { ok: false as const, error: "This board link isn't valid anymore." };
  const [last] = await latestFootprint(c.id);
  if (last && Date.now() - new Date(last.created_at).getTime() < 20 * 3600e3) return { ok: false as const, error: "Your report was updated in the last day. Check back tomorrow for a new one." };
  await runFootprint(c.id, "client");
  revalidatePath(`/board/${token}/footprint`);
  return { ok: true as const };
}
