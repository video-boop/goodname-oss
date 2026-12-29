import { supabaseAdmin } from "./supabase/admin";
import { serper } from "./scanners/websearch";
import { peopleSearchBrokers, removalSteps, type Broker } from "./brokers";
import type { BoardState } from "./crisis";

// People-search listings for one client: which broker sites show them, and where each removal stands.
// Finding uses the search engines' index of each site (site:domain "Full Name"), never the sites themselves,
// so nothing is fetched from a broker and no account is created anywhere. Server only; callers check access.

export type Listing = {
  id: string; client_id: string; broker_domain: string;
  status: "unchecked" | "not_found" | "possible" | "found" | "requested" | "removed" | "reappeared";
  listing_url: string | null; requested_at: string | null; removed_at: string | null; recheck_at: string | null; note: string | null; updated_at: string;
};
export type ListingRow = { broker: Broker; listing: Listing | null; steps: string[] };

export const RECHECK_DAYS = 45;
const MAX_SITES_PER_RUN = 30;           // search credits: one query per site

// Name variants the sites would show: "Jane R. Example" becomes "Jane R. Example" and "Jane Example";
// "Sam Joe Example" also gives "Sam Example". Other names count only if they look like a person's name.
const NOT_A_PERSON = /\b(inc|llc|ltd|co|corp|media|solutions|productions|enterprises|group|studio|online|video|services)\b|\.(com|net|org|io)/i;
export function nameTerms(name: string, otherNames: string): string[] {
  const out: string[] = [];
  const add = (n: string) => {
    const w = n.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
    if (w.length < 2 || w.length > 4 || NOT_A_PERSON.test(n)) return;
    out.push(w.join(" "));
    if (w.length > 2) out.push(`${w[0]} ${w[w.length - 1]}`);
  };
  add(name);
  for (const n of otherNames.split(/[\n,;]/)) add(n);
  return [...new Set(out)].slice(0, 3);
}

// Searches the people-search sites for the client's name. Writes found/not_found rows; never downgrades
// requested or removed on its own, except that a listing seen again after removal becomes "reappeared".
export async function findListings(clientId: string): Promise<{ checked: number; found: number; skipped?: string }> {
  const db = supabaseAdmin();
  if (!process.env.SERPER_API_KEY) return { checked: 0, found: 0, skipped: "SERPER_API_KEY not set" };
  const { data: client } = await db.from("clients").select("name, settings").eq("id", clientId).single();
  if (!client) return { checked: 0, found: 0, skipped: "no client" };
  const board = (client.settings as { crisis_board?: BoardState } | null)?.crisis_board;
  const terms = nameTerms(board?.profile?.name || client.name, board?.profile?.other_names ?? "");
  if (!terms.length) return { checked: 0, found: 0, skipped: "need a first and last name" };
  const city = board?.profile?.city?.trim();

  const brokers = (await peopleSearchBrokers()).filter((b) => b.search_url || b.optout_url);
  const { data: existing } = await db.from("broker_listings").select("*").eq("client_id", clientId);
  const have = new Map((existing ?? []).map((l) => [l.broker_domain, l as Listing]));
  // Oldest-checked first, so repeated runs rotate through the whole list.
  const order = brokers.sort((a, b) => (have.get(a.domain)?.updated_at ?? "").localeCompare(have.get(b.domain)?.updated_at ?? ""));
  let found = 0, checked = 0;
  const sample: Record<string, string> = {};   // first result per site, for checking the search itself
  for (const b of order.slice(0, MAX_SITES_PER_RUN)) {
    const q = `site:${b.domain} ${terms.map((t) => `"${t}"`).join(" OR ")}`;
    let hits: Awaited<ReturnType<typeof serper>> = [];
    try { hits = await serper(q, { source: "people_search", tbs: null, pages: 1 }); } catch { continue; }
    checked++;
    sample[b.domain] = hits[0] ? `${hits[0].url} | ${(hits[0].title ?? "").slice(0, 60)}` : "no results";
    const nameRe = new RegExp(terms.map((t) => t.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+")).join("|"), "i");
    // The page has to be about this person: their name in the page title or in the web address, not just a mention
    // in the snippet (that's usually a relative's listing). A city match breaks ties between namesakes.
    const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const slugs = terms.map(slug);
    const pageIsTheirs = (h: { url?: string; title?: string }) => nameRe.test(h.title ?? "") || slugs.some((sl) => (h.url ?? "").toLowerCase().replace(/[_+.%20]+/g, "-").includes(sl));
    const matches = hits.filter((h) => h.url && h.url.toLowerCase().includes(b.domain) && pageIsTheirs(h));
    const cityRe = city ? new RegExp(city.split(",")[0].trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null;
    const sure = cityRe ? matches.find((h) => cityRe.test(`${h.title ?? ""} ${h.snippet ?? ""}`)) : undefined;
    const hit = sure ?? matches[0];
    const prev = have.get(b.domain);
    const now = new Date().toISOString();
    let status: Listing["status"];
    if (hit) {
      found++;
      // Operators' decisions stick: a confirmed, requested or removed listing isn't downgraded to "possible".
      if (prev && ["found", "requested", "reappeared"].includes(prev.status)) status = prev.status;
      else if (prev?.status === "removed") status = sure ? "reappeared" : "removed";
      else status = sure ? "found" : "possible";
    } else {
      status = prev && ["requested", "removed"].includes(prev.status) ? prev.status : prev?.status === "reappeared" ? "removed" : "not_found";
      if (prev?.status === "requested" && prev.recheck_at && prev.recheck_at <= now) status = "removed";
    }
    const row: Partial<Listing> & { client_id: string; broker_domain: string } = {
      client_id: clientId, broker_domain: b.domain, status, updated_at: now,
      listing_url: hit?.url ?? prev?.listing_url ?? null,
      removed_at: status === "removed" && prev?.status !== "removed" ? now : prev?.removed_at ?? null,
      recheck_at: status === "removed" ? new Date(Date.now() + RECHECK_DAYS * 86400e3).toISOString() : prev?.recheck_at ?? null,
    };
    await db.from("broker_listings").upsert(row, { onConflict: "client_id,broker_domain" });
  }
  await db.from("clients").update({ settings: { ...(client.settings as object ?? {}), broker_scan_at: new Date().toISOString() } }).eq("id", clientId);
  await db.from("audit_log").insert({ client_id: clientId, actor: null, action: "brokers.find", target_type: "client", target_id: clientId, meta: { checked, found, sample } });
  return { checked, found };
}

export async function listingsFor(clientId: string): Promise<ListingRow[]> {
  const [brokers, { data }] = await Promise.all([peopleSearchBrokers(), supabaseAdmin().from("broker_listings").select("*").eq("client_id", clientId)]);
  const by = new Map((data ?? []).map((l) => [l.broker_domain, l as Listing]));
  const rank = (r: ListingRow) => ({ reappeared: 0, found: 1, possible: 2, requested: 3, unchecked: 4, not_found: 5, removed: 6 })[r.listing?.status ?? "unchecked"];
  return brokers.map((b) => ({ broker: b, listing: by.get(b.domain) ?? null, steps: removalSteps(b) })).sort((a, b) => rank(a) - rank(b) || ({ crucial: 0, high: 1, normal: 2 })[a.broker.priority] - ({ crucial: 0, high: 1, normal: 2 })[b.broker.priority]);
}

export async function setListing(clientId: string, domain: string, patch: { status?: Listing["status"]; listing_url?: string | null; note?: string | null }) {
  const now = new Date().toISOString();
  const row: Record<string, unknown> = { client_id: clientId, broker_domain: domain, updated_at: now, ...patch };
  if (patch.status === "requested") { row.requested_at = now; row.recheck_at = new Date(Date.now() + RECHECK_DAYS * 86400e3).toISOString(); }
  if (patch.status === "removed") { row.removed_at = now; row.recheck_at = new Date(Date.now() + RECHECK_DAYS * 86400e3).toISOString(); }
  if (patch.status === "found" || patch.status === "not_found") { row.recheck_at = null; }
  const { error } = await supabaseAdmin().from("broker_listings").upsert(row, { onConflict: "client_id,broker_domain" });
  if (error) throw new Error(error.message);
}

// Clients whose listings haven't been looked for in a week, or that have a recheck due. Used by the daily cron.
export async function clientsDueForListings(): Promise<string[]> {
  const db = supabaseAdmin();
  const weekAgo = new Date(Date.now() - 7 * 86400e3).toISOString();
  const [{ data: clients }, { data: due }] = await Promise.all([
    db.from("clients").select("id, settings, crisis_mode_until"),
    db.from("broker_listings").select("client_id").lte("recheck_at", new Date().toISOString()),
  ]);
  const dueSet = new Set((due ?? []).map((d) => d.client_id));
  return (clients ?? []).filter((c) => {
    const last = (c.settings as { broker_scan_at?: string } | null)?.broker_scan_at;
    const crisis = !!c.crisis_mode_until && new Date(c.crisis_mode_until) > new Date();
    return dueSet.has(c.id) || !last || last < weekAgo || (crisis && last < new Date(Date.now() - 3 * 86400e3).toISOString());
  }).map((c) => c.id);
}
