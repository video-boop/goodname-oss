import type { Scanner, Hit } from "./types";

// TinEye API. Needs TINEYE_API_KEY. Pay per search bundle.
// Docs: https://services.tineye.com/developers/tineyeapi
export const tineyeScanner: Scanner = {
  name: "tineye",
  handles: (a) => a.type === "image" && !!a.image_url,
  async run(asset) {
    const key = process.env.TINEYE_API_KEY;
    if (!key) return { hits: [], skipped: "TINEYE_API_KEY not set" };
    const u = new URL("https://api.tineye.com/rest/search/");
    u.searchParams.set("image_url", asset.image_url!);
    u.searchParams.set("limit", "50");
    u.searchParams.set("sort", "crawl_date");
    u.searchParams.set("order", "desc");
    const r = await fetch(u, { headers: { "x-api-key": key }, cache: "no-store" });
    if (!r.ok) throw new Error(`tineye ${r.status}: ${await r.text()}`);
    const j = await r.json();
    const hits: Hit[] = [];
    for (const m of j.results?.matches ?? []) {
      for (const b of m.backlinks ?? []) {
        hits.push({
          source: "tineye",
          url: b.backlink,
          title: m.domain,
          snippet: `Image match on ${m.domain} (score ${m.score}), crawled ${b.crawl_date}`,
          raw: { score: m.score, image_url: b.url, crawl_date: b.crawl_date },
          classification: "image_match",
        });
      }
    }
    return { hits };
  },
};
