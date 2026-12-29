import type { Scanner, Hit, Asset } from "./types";
import { supabaseAdmin } from "../supabase/admin";

// Username check: looks for the client's own handles across ~700 sites using the WhatsMyName project's
// site list (https://github.com/WebBreacher/WhatsMyName, CC BY-SA 4.0, by Micah Hoffman and contributors).
// An account with the client's username on a site they don't use can be an impersonation account, or just a
// different person who picked the same name. Results go to the queue as "watch" for a person to judge.
//
// Runs on the client's own handles only. At most once a week per handle (about 700 requests each run),
// with a time limit so it never holds up the rest of the scan.

type Site = {
  name: string; uri_check: string; uri_pretty?: string; post_body?: string; headers?: Record<string, string>;
  e_code: number; e_string: string; m_code?: number; m_string?: string; cat?: string; valid?: boolean;
};

// Pinned to a commit so a change upstream can't redirect 700 requests somewhere unexpected. Bump deliberately.
const LIST_URL = "https://raw.githubusercontent.com/WebBreacher/WhatsMyName/0021b59114b4d61488aee7eac2ebcfd63626bc49/wmn-data.json";
const WEEK = 7 * 86400e3;
let cache: { at: number; sites: Site[] } | null = null;

async function sites(): Promise<Site[]> {
  if (cache && Date.now() - cache.at < 86400e3) return cache.sites;
  const r = await fetch(process.env.WHATSMYNAME_LIST_URL || LIST_URL, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`WhatsMyName list ${r.status}`);
  const j = (await r.json()) as { sites: Site[] };
  // Only plain public https/http sites by name: no IP addresses, no internal hosts, no odd ports.
  const okUrl = (u: string) => { try { const x = new URL(u.replace("{account}", "x")); return ["http:", "https:"].includes(x.protocol) && !x.port && !/^[\d.]+$|:|^localhost$|\.(local|internal)$/i.test(x.hostname); } catch { return false; } };
  const list = j.sites.filter((s) => s.valid !== false && s.cat !== "archived" && s.uri_check && s.e_string && okUrl(s.uri_check));
  cache = { at: Date.now(), sites: list };
  return list;
}

async function check(site: Site, user: string): Promise<boolean> {
  const fill = (x: string) => x.replaceAll("{account}", encodeURIComponent(user));
  try {
    const r = await fetch(fill(site.uri_check), {
      method: site.post_body ? "POST" : "GET",
      body: site.post_body ? fill(site.post_body) : undefined,
      headers: { "user-agent": "Mozilla/5.0 (compatible; goodname username check)", ...(site.headers ?? {}) },
      redirect: "follow", signal: AbortSignal.timeout(6000), cache: "no-store",
    });
    if (r.status !== site.e_code) return false;
    const body = (await r.text()).slice(0, 400_000);
    if (!body.includes(site.e_string)) return false;
    if (site.m_string && body.includes(site.m_string)) return false;
    return true;
  } catch { return false; }
}

// Sites the client already uses: their own handle assets name a platform.
const OWN: Record<string, string[]> = {
  instagram: ["instagram"], facebook: ["facebook"], tiktok: ["tiktok"], x: ["twitter", "x"], youtube: ["youtube"], linkedin: ["linkedin"],
};

export const usernameScanner: Scanner = {
  name: "usernames",
  handles: (a) => a.type === "handle",
  async run(asset: Asset) {
    const user = asset.value.trim().replace(/^@/, "");
    if (!/^[A-Za-z0-9._-]{2,40}$/.test(user)) return { hits: [], skipped: "not a plain username" };
    const { data: last } = await supabaseAdmin().from("scans").select("started_at").eq("asset_id", asset.id).eq("scanner", "usernames").eq("status", "ok").order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (last && Date.now() - new Date(last.started_at).getTime() < WEEK) return { hits: [], skipped: "checked within the last week" };

    const list = await sites();
    const { data: handles } = await supabaseAdmin().from("assets").select("platform").eq("client_id", asset.client_id).eq("type", "handle");
    const ownPlatforms = (handles ?? []).map((h) => (h.platform ?? "").toLowerCase());
    const own = Object.entries(OWN).filter(([k]) => k === (asset.platform ?? "") || ownPlatforms.includes(k)).flatMap(([, v]) => v);
    const deadline = Date.now() + 80_000;
    const found: Site[] = [];
    let i = 0;
    const worker = async () => {
      while (i < list.length && Date.now() < deadline) {
        const s = list[i++];
        if (await check(s, user)) found.push(s);
      }
    };
    await Promise.all(Array.from({ length: 40 }, worker));

    const hits: Hit[] = found
      .filter((s) => !own.some((o) => s.name.toLowerCase().includes(o)))
      .slice(0, 60)
      .map((s) => {
        const url = (s.uri_pretty ?? s.uri_check).replaceAll("{account}", encodeURIComponent(user));
        const nsfw = /nsfw/i.test(s.cat ?? "");
        return {
          source: "usernames", url, title: `@${user} on ${s.name}`,
          snippet: `An account named ${user} exists on ${s.name}${s.cat ? ` (${nsfw ? "adult site" : s.cat})` : ""}.`,
          raw: { site: s.name, category: s.cat, username: user, via: "whatsmyname" },
          // Same handle somewhere else is usually a different person. Only dating and adult sites are worth a look.
          severity: s.cat === "dating" || nsfw ? "watch" : "info",
          classification: s.cat === "dating" || nsfw ? "impersonation" : "harmless",
          confidence: s.cat === "dating" || nsfw ? 0.4 : 0.8,
          reasoning: `An account named ${user} exists on ${s.name}. Same username, unconfirmed: it may be the client, someone posing as them, or a stranger who picked the same name.${s.cat === "dating" || nsfw ? " On a dating or adult site that is worth opening." : ""}`,
          proposed_action: `Open the account. If it uses your name or photos, report it to ${s.name} as impersonation. If it's someone else, dismiss.`,
          instrument: "platform_impersonation",
        };
      });
    return { hits };
  },
};
