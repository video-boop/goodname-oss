import type { Scanner, Hit } from "./types";
import { serper, brave } from "./websearch";
import { scannedSites } from "../sites";

// Searches specific sites for the client by name, handle, and brand on every scan.
// Which sites: rows in site_intel (or defaults in sites.ts) with scan = true. First one is sotwe.com, an X mirror
// that keeps posts, replies, and profiles indexed, so attacks, impersonation, and doxxing on X show up here even
// when X's own search hides them. Uses search engines' index of the site rather than fetching the site directly.
export const watchedSitesScanner: Scanner = {
  name: "watched_sites",
  handles: (a) => ["name", "handle", "brand"].includes(a.type),
  async run(asset) {
    if (!process.env.SERPER_API_KEY && !process.env.BRAVE_API_KEY) return { hits: [], skipped: "SERPER_API_KEY or BRAVE_API_KEY not set" };
    const sites = await scannedSites();
    if (!sites.length) return { hits: [], skipped: "no sites marked scan in site_intel" };
    const term = asset.type === "handle" ? asset.value.replace(/^@/, "") : asset.value;
    const results = await Promise.all(
      sites.map(async (site) => {
        const q = `site:${site.domain} "${term}"`;
        const [a, b] = await Promise.all([
          serper(q, { tbs: "qdr:m", source: "watched_sites" }),
          brave(q, { freshness: "pm", source: "watched_sites" }),
        ]);
        return [...a, ...b].map((h): Hit => ({ ...h, raw: { ...(h.raw ?? {}), site: site.domain, site_label: site.label, query: q } }));
      })
    );
    const seen = new Set<string>();
    const hits = results.flat().filter((h) => { const k = (h.url ?? "").toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; });
    return { hits };
  },
};
