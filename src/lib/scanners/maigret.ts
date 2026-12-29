import type { Scanner, Hit, Asset } from "./types";
import { supabaseAdmin } from "../supabase/admin";
import { workerJob } from "./worker-queue";

// Deep username check with Maigret (github.com/soxoj/maigret, MIT), run by optional goodname-workers on a separate
// server because it's Python and takes several minutes. This scanner never waits for it:
//   1. if a finished job for this handle is waiting, turn it into hits and mark it ingested;
//   2. otherwise, if none is queued and the last one is over a week old, queue a new one.
// So results arrive one scan cycle (about an hour) after the worker finishes.
//
// Maigret checks ~1,500 sites (more than the WhatsMyName scanner) and reads profile details off the page, which
// lets us tell a lookalike using the client's real name from a stranger who just picked the same handle.

const WEEK = 7 * 86400e3;
const RISKY = new Set(["dating", "porn", "gambling", "crypto", "finance"]);

type Account = { site: string; url: string | null; tags: string[]; rank: number | null; profile: Record<string, string | string[]> };

const OWN: Record<string, string[]> = {
  instagram: ["instagram"], facebook: ["facebook"], tiktok: ["tiktok"], x: ["twitter", "x"], youtube: ["youtube"], linkedin: ["linkedin"],
};

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();

export const maigretScanner: Scanner = {
  name: "maigret",
  handles: (a) => a.type === "handle",
  async run(asset: Asset) {
    const user = asset.value.trim().replace(/^@/, "");
    if (!/^[A-Za-z0-9._-]{2,40}$/.test(user)) return { hits: [], skipped: "not a plain username" };
    const out = await workerJob<{ accounts?: Account[] }>(asset, "maigret", { username: user, top_sites: 1500 }, WEEK);
    if ("skipped" in out) return { hits: [], skipped: out.skipped };
    return { hits: await toHits(asset, user, out.result?.accounts ?? []) };
  },
};

async function toHits(asset: Asset, user: string, accounts: Account[]): Promise<Hit[]> {
  const db = supabaseAdmin();
  const { data: mine } = await db.from("assets").select("type, value, platform").eq("client_id", asset.client_id).in("type", ["name", "handle"]);
  const names = (mine ?? []).filter((a) => a.type === "name").map((a) => norm(a.value)).filter((n) => n.split(" ").length >= 2);
  const ownPlatforms = (mine ?? []).filter((a) => a.type === "handle").map((a) => (a.platform ?? "").toLowerCase());
  const own = Object.entries(OWN).filter(([k]) => k === (asset.platform ?? "") || ownPlatforms.includes(k)).flatMap(([, v]) => v);

  return accounts
    .filter((a) => a.url && !own.some((o) => a.site.toLowerCase().includes(o)))
    .slice(0, 80)
    .map((a) => {
      const shown = [a.profile.fullname, a.profile.name, [a.profile.first_name, a.profile.last_name].filter(Boolean).join(" ")]
        .flat().filter(Boolean).map((x) => norm(String(x)));
      const usesName = names.length > 0 && shown.some((s) => names.some((n) => s.includes(n)));
      const risky = a.tags.some((t) => RISKY.has(t));
      const watch = usesName || risky;
      const where = a.tags.filter((t) => t.length > 2).slice(0, 3).join(", ");
      return {
        source: "usernames", url: a.url!, title: `@${user} on ${a.site}`,
        snippet: `An account named ${user} exists on ${a.site}${where ? ` (${where})` : ""}.${usesName ? " It shows the client's name." : ""}`,
        raw: { site: a.site, tags: a.tags, username: user, profile: a.profile, via: "maigret" },
        severity: watch ? "watch" : "info",
        classification: watch ? "impersonation" : "harmless",
        confidence: usesName ? 0.6 : risky ? 0.4 : 0.8,
        reasoning: usesName
          ? `An account named ${user} on ${a.site} displays the client's name. If the client didn't make it, it is likely an impersonation account.`
          : `An account named ${user} exists on ${a.site}. Same username, unconfirmed: it may be the client, someone posing as them, or a stranger who picked the same name.${risky ? " The site is a dating, adult, gambling or money site, so it is worth opening." : ""}`,
        proposed_action: `Open the account. If it uses your name or photos, report it to ${a.site} as impersonation. If it's someone else, dismiss.`,
        instrument: "platform_impersonation",
      } satisfies Hit;
    });
}
