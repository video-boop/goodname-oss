import { supabaseAdmin } from "./supabase/admin";
import { PEOPLE_SEARCH } from "./brokers-seed";

// Data broker catalog. Two sources, merged by domain:
//  1. The California data broker registry (CPPA). Every company that sells personal data must register;
//     each one is also reached by a single California DROP request. Public record, refreshed monthly.
//  2. Goodname's people-search list (brokers-seed.ts): the sites that show home address and phone to anyone,
//     with opt-out pages and what each asks for. These are the ones to remove first.
// Server only.

export type BrokerSeed = {
  domain: string; name: string; category: string; priority: "crucial" | "high" | "normal"; method: string;
  requires: string[]; optout_url: string | null; search_url: string | null; privacy_email: string | null;
};
export type Broker = BrokerSeed & { dba: string | null; other_domains: string[]; privacy_url: string | null; ca_registered: boolean; sources: string[]; notes: string | null; active: boolean };

export const REGISTRY_CSV = "https://cppa.ca.gov/data_broker_registry/registry.csv";
// Optery's open directory (CC BY-NC-SA). Disabled by default; enable only when your use complies with its license or you have permission.
export const OPTERY_CSV = "https://raw.githubusercontent.com/optery/optery-data-brokers-directory/master/data/data-brokers.csv";
export const DROP_URL = "https://consumer.drop.privacy.ca.gov";

// Our own plain-language steps, built from what each site asks for.
export function removalSteps(b: Pick<Broker, "name" | "method" | "requires" | "optout_url" | "search_url" | "privacy_email">): string[] {
  const r = new Set(b.requires);
  const steps: string[] = [];
  steps.push(b.search_url ? `Search for yourself on ${b.name} first, using the same name and city they would show.` : `Search for yourself on ${b.name}.`);
  if (r.has("listing_url")) steps.push("Open your listing and copy its web address. The form needs that exact link.");
  if (b.method === "form" && b.optout_url) steps.push(`Open the opt-out page and fill it in. Use a spare email address, not your main one.`);
  if (b.method === "email" && b.privacy_email) steps.push(`Email ${b.privacy_email} asking them to delete your listing. Include the link to it.`);
  if (b.method === "account") steps.push("Sign in to the account and close it. Removing the account removes the profile.");
  if (r.has("phone")) steps.push("They confirm by phone: have your phone nearby for an automated call with a code.");
  if (r.has("id")) steps.push("They ask for ID. Cover your ID number and photo before sending, leaving only your name.");
  if (r.has("email_confirm")) steps.push("Click the confirmation link they email you. Nothing happens until you do.");
  if (r.has("paid")) steps.push("Don't pay for anything. Removal is free; paid reports and trials aren't needed.");
  steps.push("Check again in about six weeks. Listings often come back from other sources.");
  return steps;
}

// Minimal RFC 4180 CSV parser (quoted fields, doubled quotes, newlines inside quotes).
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let f = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const hostOf = (s: string) => {
  const t = s.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#\s]/)[0].toLowerCase();
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(t) ? t : "";
};
const splitList = (s: string) => s.split(/[;,]\s*|\s+(?=https?:\/\/)/).map((x) => x.trim()).filter(Boolean);

// Registry rows don't say what kind of broker each one is. These words in the name or sites mark a people-search site.
const PEOPLE_WORDS = /people|person|background|records|court|arrest|phone|lookup|search|finder|truth|verified|whitepages|neighbor|criminal|tracer|checkmate|intelius|spokeo|nuwber|radaris|address|zaba|ancestry|voter/i;
const CREDIT_WORDS = /experian|equifax|transunion|credit|lexisnexis|sbfe/i;
const B2B_WORDS = /zoominfo|apollo|lusha|rocketreach|seamless|contactout|cognism|hunter\.io|leadiq|uplead|swordfish|datanyze|clay|crunchbase|pitchbook|leads?\b|prospect|sales|recruit|hire|talent|b2b|intent|demand/i;

export type OpteryRow = { name: string; domain: string; category: string; optout_url: string | null; privacy_email: string | null; tier: string };

const OPTERY_CATEGORY: Record<string, string> = { "People Search Site": "people_search", "Phone Directory": "people_search", "Marketing": "marketing", "B2B Lead Generation": "b2b", "Business Search": "b2b", "Profile Data Broker": "marketing" };

export function parseOptery(csv: string): OpteryRow[] {
  const rows = parseCsv(csv);
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const i = (k: string) => head.indexOf(k);
  return rows.slice(1).map((r) => ({
    name: (r[i("title")] ?? "").trim(), domain: hostOf(r[i("website")] ?? ""),
    category: OPTERY_CATEGORY[(r[i("type")] ?? "").trim()] ?? "other",
    optout_url: (r[i("opt_out_url")] ?? "").trim() || null, privacy_email: (r[i("email")] ?? "").trim() || null,
    tier: (r[i("optery_support_tier")] ?? "").trim(),
  })).filter((r) => r.name && r.domain);
}

export type RegistryRow = { name: string; dba: string | null; domains: string[]; email: string | null; privacy_urls: string[] };

export function parseRegistry(csv: string): RegistryRow[] {
  const rows = parseCsv(csv);
  const head = rows[0].map((h) => h.toLowerCase());
  const col = (re: RegExp, fb: number) => { const i = head.findIndex((h) => re.test(h)); return i >= 0 ? i : fb; };
  const iName = col(/^(data broker )?name|business name/, 1), iDba = col(/doing business|dba/, 2), iWeb = col(/website/, 3),
    iMail = col(/email/, 4), iPriv = col(/privacy|opt.?out|link/, 11);
  return rows.slice(1).map((r) => ({
    name: (r[iName] ?? "").trim(),
    dba: (r[iDba] ?? "").trim() || null,
    domains: [...new Set(splitList(r[iWeb] ?? "").map(hostOf).filter(Boolean))],
    email: (r[iMail] ?? "").trim().split(/[;,\s]/)[0] || null,
    privacy_urls: splitList(r[iPriv] ?? "").map((u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`)).filter((u) => hostOf(u)),
  })).filter((r) => r.name && r.domains.length);
}

function categorize(r: RegistryRow): string {
  const hay = `${r.name} ${r.dba ?? ""} ${r.domains.join(" ")}`;
  if (CREDIT_WORDS.test(hay)) return "credit";
  if (PEOPLE_WORDS.test(hay)) return "people_search";
  if (B2B_WORDS.test(hay)) return "b2b";
  return "marketing";
}

// Fetches the registry (from the server; the site blocks nothing) and merges it with our list. Safe to rerun.
export async function importBrokers(): Promise<{ registry: number; people_search: number; total: number }> {
  const db = supabaseAdmin();
  let reg: RegistryRow[] = [];
  const res = await fetch(REGISTRY_CSV, { headers: { "user-agent": "Goodname broker catalog (+https://github.com/video-boop/goodname-oss)" }, cache: "no-store" });
  if (!res.ok) throw new Error(`Registry download failed (${res.status})`);
  reg = parseRegistry(await res.text());
  if (reg.length < 100) throw new Error(`Registry looked wrong (${reg.length} rows); nothing changed`);

  const rows = new Map<string, Record<string, unknown>>();
  const seedByDomain = new Map(PEOPLE_SEARCH.map((s) => [s.domain, s]));
  for (const r of reg) {
    // A registry row can list many sites (InfoPay runs a dozen). The first one is the company; the rest become other_domains,
    // except sites that are on our people-search list, which keep their own row so they get their own opt-out.
    const [main, ...rest] = r.domains;
    const optout = r.privacy_urls.find((u) => /opt.?out|do.?not.?sell|remov|suppress|dsar|request|choices|rights/i.test(u)) ?? null;
    const base = {
      name: r.name,
      dba: r.dba && !/^(n\/?a|none|no)$/i.test(r.dba) ? r.dba : null, privacy_email: r.email, privacy_url: r.privacy_urls[0] ?? null, ca_registered: true, sources: ["cppa"], category: categorize(r),
    };
    rows.set(main, { ...base, domain: main, other_domains: rest.filter((d) => !seedByDomain.has(d)), optout_url: optout, method: optout ? "form" : r.email ? "email" : "other" });
    for (const d of rest.filter((x) => seedByDomain.has(x))) {
      rows.set(d, { ...base, domain: d, other_domains: [], optout_url: r.privacy_urls.find((u) => hostOf(u) === d) ?? optout, method: "form" });
    }
  }
  // Optery's directory: adds the long tail of people-search and phone-lookup sites. Facts only.
  let optery: OpteryRow[] = [];
  if (process.env.ENABLE_OPTERY_IMPORT === "true") {
    try {
      const o = await fetch(OPTERY_CSV, { cache: "no-store" });
      if (o.ok) optery = parseOptery(await o.text());
    } catch { /* optional source */ }
  }
  for (const r of optery) {
    const prev = rows.get(r.domain);
    const base = prev ?? { domain: r.domain, name: r.name, dba: null, other_domains: [], privacy_url: null, ca_registered: false, sources: [] as string[], requires: [], priority: "normal" };
    rows.set(r.domain, {
      ...base,
      // The registry says what a company is; Optery says what kind of site it runs. Prefer Optery for the category.
      category: r.category !== "other" ? r.category : (prev?.category ?? "other"),
      optout_url: (prev?.optout_url as string | null) ?? r.optout_url, privacy_email: (prev?.privacy_email as string | null) ?? r.privacy_email,
      method: prev?.method ?? (r.optout_url ? "form" : r.privacy_email ? "email" : "other"),
      priority: prev?.priority ?? (r.category === "people_search" && r.tier === "Core" ? "high" : "normal"),
      sources: [...new Set([...((prev?.sources as string[]) ?? []), "optery"])],
    });
  }
  for (const s of PEOPLE_SEARCH) {
    const prev = rows.get(s.domain);
    // Our list wins on how to remove (it's checked by hand); the registry wins on legal facts.
    rows.set(s.domain, {
      ...(prev ?? { ca_registered: false, other_domains: [], dba: null, privacy_url: null }),
      domain: s.domain, name: s.name, category: s.category, priority: s.priority, method: s.method, requires: s.requires,
      optout_url: s.optout_url ?? (prev?.optout_url as string | null) ?? null, search_url: s.search_url,
      privacy_email: s.privacy_email ?? (prev?.privacy_email as string | null) ?? null,
      sources: [...new Set([...((prev?.sources as string[]) ?? []), "goodname"])],
    });
  }
  const all: Record<string, unknown>[] = [...rows.values()].map((r) => ({ requires: [], priority: "normal", ...r, updated_at: new Date().toISOString() }));
  for (const r of all) if (!["people_search", "marketing", "b2b", "credit", "other"].includes(r.category as string)) r.category = "other";
  for (let i = 0; i < all.length; i += 200) {
    const { error } = await db.from("data_brokers").upsert(all.slice(i, i + 200), { onConflict: "domain" });
    if (error) throw new Error(error.message);
  }
  await db.from("audit_log").insert({ action: "brokers.import", meta: { registry: reg.length, optery: optery.length, total: all.length } });
  return { registry: reg.length, people_search: all.filter((r) => r.category === "people_search").length, total: all.length };
}

export async function lastBrokerImport(): Promise<string | null> {
  const { data } = await supabaseAdmin().from("audit_log").select("at").eq("action", "brokers.import").order("at", { ascending: false }).limit(1);
  return data?.[0]?.at ?? null;
}

export async function brokerStats() {
  const db = supabaseAdmin();
  const count = (f: (q: ReturnType<typeof db.from>) => unknown) => { const q = db.from("data_brokers"); f(q); return q.select("domain", { count: "exact", head: true }).eq("active", true); };
  const [all, ca, ps, mk, b2b, cr, cru, hi] = await Promise.all([
    count(() => 0), count(() => 0).eq("ca_registered", true),
    count(() => 0).eq("category", "people_search"), count(() => 0).eq("category", "marketing"), count(() => 0).eq("category", "b2b"), count(() => 0).eq("category", "credit"),
    count(() => 0).eq("priority", "crucial"), count(() => 0).eq("priority", "high"),
  ]);
  return { total: all.count ?? 0, ca: ca.count ?? 0, category: { people_search: ps.count ?? 0, marketing: mk.count ?? 0, b2b: b2b.count ?? 0, credit: cr.count ?? 0 } as Record<string, number>, priority: { crucial: cru.count ?? 0, high: hi.count ?? 0 } as Record<string, number> };
}

export async function peopleSearchBrokers(): Promise<Broker[]> {
  const { data } = await supabaseAdmin().from("data_brokers").select("*").eq("active", true).eq("category", "people_search")
    .order("priority").order("name").range(0, 1999);
  const rank = { crucial: 0, high: 1, normal: 2 } as const;
  return ((data ?? []) as Broker[]).sort((a, b) => rank[a.priority] - rank[b.priority] || Number(b.sources.includes("goodname")) - Number(a.sources.includes("goodname")) || a.name.localeCompare(b.name));
}
