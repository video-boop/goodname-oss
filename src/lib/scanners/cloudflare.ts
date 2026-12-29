import type { Scanner } from "./types";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Cloudflare GraphQL analytics for each zone in the client's integration config.
// Per-client token (read-only: Zone Analytics Read, Zone Settings Read, Firewall Read) stored in integrations.config.
// Writes domain_stats for the last 7 days and a few domain_checks. Returns no alerts.

const GQL = `query($zone:String!,$since:Date!,$until:Date!){
  viewer{ zones(filter:{zoneTag:$zone}){
    totals: httpRequests1dGroups(limit:10,filter:{date_geq:$since,date_leq:$until}){ dimensions{date} sum{requests threats} }
    fw: firewallEventsAdaptiveGroups(limit:200,filter:{datetime_geq:$since,datetime_leq:$until}){ count dimensions{action source} }
  }}}`;

export const cloudflareScanner: Scanner = {
  name: "cloudflare",
  handles: (a) => a.type === "domain",
  async run(asset) {
    const db = supabaseAdmin();
    const { data: integ } = await db.from("integrations").select("config").eq("client_id", asset.client_id).eq("provider", "cloudflare").eq("active", true).maybeSingle();
    const token = integ?.config?.api_token ?? process.env.CLOUDFLARE_API_TOKEN;
    if (!token) return { hits: [], skipped: "No Cloudflare token for this client" };

    // Find the zone id for this domain.
    const zr = await fetch(`https://api.cloudflare.com/client/v4/zones?name=${asset.value}`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
    const zj = await zr.json();
    const zone = zj.result?.[0];
    if (!zone) return { hits: [], skipped: `Zone ${asset.value} not in this Cloudflare account` };

    const until = new Date(); const since = new Date(until.getTime() - 7 * 86400e3);
    const d = (x: Date) => x.toISOString().slice(0, 10);
    const r = await fetch("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ query: GQL, variables: { zone: zone.id, since: d(since), until: d(until) } }), cache: "no-store",
    });
    const j = await r.json();
    if (j.errors?.length) throw new Error(`cloudflare graphql: ${JSON.stringify(j.errors)}`);
    const z = j.data?.viewer?.zones?.[0];
    const byReason: Record<string, number> = {};
    for (const g of z?.fw ?? []) byReason[`${g.dimensions.source}:${g.dimensions.action}`] = (byReason[`${g.dimensions.source}:${g.dimensions.action}`] ?? 0) + g.count;
    for (const g of z?.totals ?? []) {
      await db.from("domain_stats").upsert({
        client_id: asset.client_id, domain: asset.value, day: g.dimensions.date,
        requests: g.sum.requests, blocked: g.sum.threats, by_reason: byReason,
      }, { onConflict: "client_id,domain,day" });
    }

    // Settings checks
    const sr = await fetch(`https://api.cloudflare.com/client/v4/zones/${zone.id}/settings`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
    const sj = await sr.json();
    const setting = (id: string) => sj.result?.find((s: { id: string }) => s.id === id)?.value;
    const checks = [
      { check_name: "ssl", status: ["full", "strict"].includes(setting("ssl")) ? "pass" : "warn", detail: `SSL mode: ${setting("ssl")}` },
      { check_name: "always_https", status: setting("always_use_https") === "on" ? "pass" : "warn", detail: `Always HTTPS: ${setting("always_use_https")}` },
      { check_name: "bot_fight", status: setting("bot_fight_mode") === "on" ? "pass" : "warn", detail: `Bot Fight Mode: ${setting("bot_fight_mode") ?? "unknown"}` },
    ];
    for (const c of checks) await db.from("domain_checks").upsert({ client_id: asset.client_id, domain: asset.value, ...c, checked_at: new Date().toISOString() }, { onConflict: "client_id,domain,check_name" });
    return { hits: [] };
  },
};
