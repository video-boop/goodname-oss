import type { Scanner, Hit } from "./types";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Lookalike domains, weekly per client domain. Two sources through the Python function api/lookalikes.py:
//  - dnstwist: every plausible misspelling and swap that is actually registered, and whether it has mail set up
//    (mail on a lookalike is the setup for phishing in the client's name)
//  - certificate transparency (crt.sh): certificates issued in the last 120 days for names containing the client's
//    domain label, which catches a fake site the moment it gets HTTPS, often before it has content
const WEEK = 7 * 86400e3;

export const lookalikeScanner: Scanner = {
  name: "lookalike",
  handles: (a) => a.type === "domain",
  async run(asset) {
    const db = supabaseAdmin();
    const { data: last } = await db.from("scans").select("started_at").eq("asset_id", asset.id).eq("scanner", "lookalike").eq("status", "ok").order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (last && Date.now() - new Date(last.started_at).getTime() < WEEK) return { hits: [], skipped: "checked within the last week" };
    const base = process.env.APP_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
    if (!base || !process.env.CRON_SECRET) return { hits: [], skipped: "APP_URL or CRON_SECRET not set" };
    const d = asset.value.toLowerCase();
    const r = await fetch(`${base}/api/lookalikes?domain=${encodeURIComponent(d)}`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, cache: "no-store", signal: AbortSignal.timeout(118_000) });
    if (!r.ok) throw new Error(`lookalikes ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json() as { registered: { domain: string; fuzzer: string; a: string[]; mx: string[]; ns: string[] }[]; certs: { name: string; issued: string; issuer: string }[] };

    const { data: owned } = await db.from("assets").select("value").eq("client_id", asset.client_id).eq("type", "domain");
    const own = new Set((owned ?? []).map((o) => String(o.value).toLowerCase()));
    const isOwn = (n: string) => [...own].some((o) => n === o || n.endsWith("." + o));
    const hits: Hit[] = [];

    for (const x of j.registered ?? []) {
      if (isOwn(x.domain)) continue;
      const mail = x.mx.length > 0;
      hits.push({
        source: "lookalike", url: `https://${x.domain}`, title: `${mail ? "Lookalike domain with mail set up" : "Lookalike domain registered"}: ${x.domain}`,
        snippet: `${x.domain} (${x.fuzzer.replace(/_/g, " ")}) resolves${x.a.length ? ` to ${x.a.slice(0, 2).join(", ")}` : ""}${mail ? `, mail: ${x.mx.slice(0, 2).join(", ")}` : ""}.`,
        raw: { candidate: x.domain, of: d, fuzzer: x.fuzzer, a: x.a, mx: x.mx, ns: x.ns, via: "dnstwist" },
        classification: "domain_watch", severity: mail ? "action" : "watch", confidence: mail ? 0.7 : 0.55,
        reasoning: mail ? "A domain one typo away from the client's has mail servers. That is what phishing in the client's name is sent from." : "A domain close to the client's is registered and resolves. Could be parked, a squatter, or staging for a scam.",
        proposed_action: mail ? "Open it and check who registered it. If it isn't the client's, report it to the registrar's abuse contact and warn the client's contacts." : "Open it. If it copies the client's site, file a host abuse report or UDRP. Otherwise watch.",
        instrument: mail ? "host_abuse" : "none",
      });
    }
    for (const c of j.certs ?? []) {
      if (isOwn(c.name) || hits.some((h) => h.url === `https://${c.name}`)) continue;
      hits.push({
        source: "lookalike", url: `https://${c.name}`, title: `New certificate for a name like the client's: ${c.name}`,
        snippet: `Issued ${c.issued} by ${c.issuer.replace(/^.*O=/, "").split(",")[0]}. A site is being set up on it.`,
        raw: { candidate: c.name, of: d, issued: c.issued, issuer: c.issuer, via: "crt.sh" },
        classification: "domain_watch", severity: "watch", confidence: 0.5,
        reasoning: "Certificate transparency shows HTTPS was set up recently for a name containing the client's. Often harmless (a namesake, a fan page), sometimes a fake site before it goes live.",
        proposed_action: "Open it in a week if it isn't live yet. If it imitates the client, file a host abuse report.", instrument: "none",
      });
    }
    return { hits };
  },
};
