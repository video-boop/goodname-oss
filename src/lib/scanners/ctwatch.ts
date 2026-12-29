import type { Scanner, Hit } from "./types";
import { supabaseAdmin } from "../supabase/admin";
import { workerJob } from "./worker-queue";

// Certificate transparency watch, every 15 minutes per client domain. The database queues the jobs
// (schedule_ct_watch via pg_cron); goodname-workers checks crt.sh for certificates logged in the last day for
// names containing the domain's label; /api/cron/workers reads results in every 10 minutes.
// Hits use source "lookalike" and the same URL as the weekly lookalike scanner, so one site is one alert.

type Cert = { name: string; logged: string; not_before: string; issuer: string };

export const ctWatchScanner: Scanner = {
  name: "ctwatch",
  handles: (a) => a.type === "domain",
  async run(asset) {
    // The database schedules these jobs; this only reads results.
    const out = await workerJob<{ certs?: Cert[] }>(asset, "ct_watch", {}, null);
    if ("skipped" in out) return { hits: [], skipped: out.skipped };
    const certs = out.result?.certs ?? [];
    if (!certs.length) return { hits: [] };

    const { data: owned } = await supabaseAdmin().from("assets").select("value").eq("client_id", asset.client_id).eq("type", "domain");
    const own = (owned ?? []).map((o) => String(o.value).toLowerCase());
    const isOwn = (n: string) => own.some((o) => n === o || n.endsWith("." + o));
    const d = asset.value.toLowerCase();

    const hits = certs.filter((c) => !isOwn(c.name)).map((c): Hit => ({
      source: "lookalike", url: `https://${c.name}`, title: `New certificate for a name like the client's: ${c.name}`,
      snippet: `Logged ${c.logged.replace("T", " ")} UTC, issued by ${c.issuer.replace(/^.*O=/, "").split(",")[0]}. A site is being set up on it.`,
      raw: { candidate: c.name, of: d, logged: c.logged, issued: c.not_before, issuer: c.issuer, via: "crt.sh (live watch)" },
      classification: "domain_watch", severity: "watch", confidence: 0.5,
      reasoning: "Certificate transparency shows HTTPS was set up in the last day for a name containing the client's. Often harmless (a namesake, a fan page), sometimes a fake site before it goes live.",
      proposed_action: "Open it. If it imitates the client, file a host abuse report and warn the client's contacts. If it isn't live yet, check again in a few days.",
      instrument: "none",
    }));
    return { hits };
  },
};
