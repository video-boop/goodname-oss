import { supabaseAdmin } from "./supabase/admin";
import type { BoardState } from "./crisis";

// Looks up the client behind a private crisis board link. Server only; not a server action.
// The board token is separate from the public report-a-fake token: the report link gets posted publicly,
// the board link is sent only to the client because the board holds their case details.
export async function clientForBoardToken(token: string) {
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) return null;
  const db = supabaseAdmin();
  const { data } = await db.from("clients").select("id, name, agency_id, settings, crisis_mode_until, agencies(name, brand)").eq("settings->>crisis_token", token).maybeSingle();
  if (!data) return null;
  const settings = (data.settings ?? {}) as Record<string, unknown> & { crisis_board?: BoardState; report_token?: string };
  const agency = data.agencies as unknown as { name?: string; brand?: { product_name?: string } } | null;
  return { id: data.id as string, name: data.name as string, settings, board: settings.crisis_board ?? null, crisisUntil: data.crisis_mode_until as string | null, agencyName: agency?.name ?? "", productName: agency?.brand?.product_name ?? "Goodname" };
}
