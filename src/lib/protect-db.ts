// Database side of Report & Protect. Callers pass the client they already resolved: the service role in the
// scan pipeline and the public report form, or the operator's session (row level security scopes it to the agency).

import type { SupabaseClient } from "@supabase/supabase-js";
import { extractIndicators, ownValues, type Indicator } from "./indicators";

export async function recordIndicators(db: SupabaseClient, clientId: string, alertId: string, text: string, exclude?: string[], alsoExclude: string[] = []) {
  let skip = exclude;
  if (!skip) {
    const { data: assets } = await db.from("assets").select("type, value").eq("client_id", clientId);
    skip = ownValues(assets ?? []);
  }
  skip = [...skip, ...alsoExclude.filter(Boolean)];
  const found = extractIndicators(text, skip);
  if (!found.length) return [];
  await db.from("indicators").upsert(found.map((i) => ({ client_id: clientId, alert_id: alertId, kind: i.kind, value: i.value, label: i.label })), { onConflict: "alert_id,kind,value", ignoreDuplicates: true });
  return found;
}

export type Linked = { alert_id: string; client_id: string; kind: string; value: string };

// Other alerts, for any client of this agency, that share an identifier with the given alerts.
// Only call with the operator's session client so row level security keeps it inside the agency.
export async function linkedFor(db: SupabaseClient, alertIds: string[]) {
  const mine = new Map<string, Indicator[]>();
  const links = new Map<string, Linked[]>();
  if (!alertIds.length) return { mine, links };
  const { data: own } = await db.from("indicators").select("alert_id, kind, value, label").in("alert_id", alertIds);
  for (const r of own ?? []) mine.set(r.alert_id, [...(mine.get(r.alert_id) ?? []), { kind: r.kind, value: r.value, label: r.label ?? r.kind }]);
  const values = [...new Set((own ?? []).map((r) => r.value))];
  if (!values.length) return { mine, links };
  const { data: hits } = await db.from("indicators").select("alert_id, client_id, kind, value").in("value", values.slice(0, 200));
  for (const r of own ?? []) {
    const others = (hits ?? []).filter((h) => h.value === r.value && h.kind === r.kind && h.alert_id !== r.alert_id);
    if (others.length) links.set(r.alert_id, [...(links.get(r.alert_id) ?? []), ...others]);
  }
  return { mine, links };
}

export async function purgeExpiredIndicators(db: SupabaseClient) {
  const { count } = await db.from("indicators").delete({ count: "exact" }).lt("expires_at", new Date().toISOString());
  return count ?? 0;
}
