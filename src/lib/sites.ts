import { supabaseAdmin } from "./supabase/admin";

// Site intelligence: known domains, and what a hit on each one usually means.
// Image matches normally get dismissed when the page doesn't mention the client by name. Fake dating profiles
// almost never use the real name, so a hit on a known fake-profile site has to be escalated on the domain alone.
//
// The defaults below ship with the code so scanning works before the migration runs. Operators can add rows to
// the site_intel table (supabase/migrations/0002_site_intel.sql); a table row overrides a default for the same domain.

export type SiteCategory =
  | "fake_profile_farm"   // dating or personals site where scam networks mass-post stolen photos
  | "profile_mirror"      // third-party viewer that rehosts public Instagram or X profiles
  | "scam_report"         // scam-warning lists and forums
  | "reverse_search";     // reverse image search engines (useful to an operator, never a hit by themselves)

export type SiteIntel = {
  domain: string;               // registrable domain, no www; subdomains match too
  label: string;
  category: SiteCategory;
  severity: "info" | "watch" | "action";
  classification: "impersonation" | "image_match" | "scam" | "harmless";
  instrument: "platform_impersonation" | "platform_report" | "host_abuse" | "none";
  what_it_means: string;        // shown as triage reasoning
  how_to_act: string;           // shown as the proposed action
  first_seen_case?: string;     // where we learned about it
  scan?: boolean;               // search this site on every scan for the client's names, handles, and brands
};

const ROMANCE_CASE = "Default entry based on common impersonation patterns";

export const DEFAULT_SITES: SiteIntel[] = [
  {
    domain: "mamba.ru", label: "Mamba", category: "fake_profile_farm",
    severity: "action", classification: "impersonation", instrument: "platform_impersonation",
    what_it_means: "Mamba is a dating site where scam networks mass-post stolen photos as profiles in many cities and languages at once. A client photo here is almost certainly a fake profile.",
    how_to_act: "Capture the profile page, then report it through the profile's complaint option on Mamba and ask the host to remove all profiles using the same photo.",
    first_seen_case: ROMANCE_CASE,
  },
  {
    domain: "pixnoy.com", label: "Pixnoy (formerly Pixwox)", category: "profile_mirror",
    severity: "watch", classification: "image_match", instrument: "none",
    what_it_means: "Pixnoy rehosts public Instagram profiles. It usually shows the client's own account, but scammers harvest photos from mirrors like this. If the mirrored account is not the client's, it is an impersonation account.",
    how_to_act: "Check whose Instagram account is mirrored. If it is the client's, no action. If not, report that account to Instagram as impersonation.",
    first_seen_case: ROMANCE_CASE,
  },
  {
    domain: "pixwox.com", label: "Pixwox (now Pixnoy)", category: "profile_mirror",
    severity: "watch", classification: "image_match", instrument: "none",
    what_it_means: "Former name of Pixnoy, an Instagram profile mirror. Old links still circulate.",
    how_to_act: "Check whose Instagram account is mirrored. If it is not the client's, report that account to Instagram as impersonation.",
    first_seen_case: ROMANCE_CASE,
  },
  {
    domain: "sotwe.com", label: "Sotwe", category: "profile_mirror",
    severity: "watch", classification: "image_match", instrument: "none",
    what_it_means: "Sotwe rehosts public X (Twitter) profiles. Usually the client's own account; if the mirrored handle is not the client's, it is an impersonation account.",
    how_to_act: "Check whose X account is mirrored. If it is not the client's, report that account to X as impersonation.",
    first_seen_case: ROMANCE_CASE,
    // Scanned on schedule: Sotwe keeps X posts and profiles indexed by search engines, including replies and
    // accounts that attack, impersonate, or dox people, so it surfaces X content that is hard to find on X itself.
    scan: true,
  },
  {
    domain: "yandex.com", label: "Yandex Images", category: "reverse_search",
    severity: "info", classification: "harmless", instrument: "none",
    what_it_means: "Reverse image search engine. Strongest of the major engines at finding reposted photos on dating and Russian-language sites.",
    how_to_act: "None.",
    first_seen_case: ROMANCE_CASE,
  },
  {
    domain: "contentcredentials.org", label: "Content Credentials Verify", category: "reverse_search",
    severity: "info", classification: "harmless", instrument: "none",
    what_it_means: "Public checker for C2PA credentials. Upload an image to see whether an AI tool signed it.",
    how_to_act: "None.",
    first_seen_case: ROMANCE_CASE,
  },
];

const hostOf = (url?: string | null) => {
  try { return new URL(url ?? "").hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
};

let cache: { at: number; sites: SiteIntel[] } | null = null;

// Defaults merged with operator rows from site_intel. Cached for 10 minutes per server instance.
export async function allSites(): Promise<SiteIntel[]> {
  if (cache && Date.now() - cache.at < 10 * 60e3) return cache.sites;
  const merged = new Map(DEFAULT_SITES.map((s) => [s.domain, s]));
  try {
    const { data, error } = await supabaseAdmin().from("site_intel").select("*").eq("active", true);
    if (!error) for (const row of (data ?? []) as SiteIntel[]) merged.set(row.domain.toLowerCase().replace(/^www\./, ""), row);
  } catch { /* table not migrated yet, or no service role in this context: defaults only */ }
  cache = { at: Date.now(), sites: [...merged.values()] };
  return cache.sites;
}

export async function scannedSites(): Promise<SiteIntel[]> {
  return (await allSites()).filter((s) => s.scan);
}

export async function siteIntelFor(url?: string | null): Promise<SiteIntel | null> {
  const host = hostOf(url);
  if (!host) return null;
  const sites = await allSites();
  return sites.find((s) => host === s.domain || host.endsWith("." + s.domain)) ?? null;
}
