import type { Scanner, Hit } from "./types";

// Whole-web search for name, brand, and keyword assets.
// Google's Custom Search JSON API no longer allows "search the entire web" for engines created after Jan 2026
// and is retired on Jan 1, 2027, so this scanner uses:
//   SERPER_API_KEY  (serper.dev, live Google results, 2,500 free then $50 / 50k)   preferred
//   BRAVE_API_KEY   (api.search.brave.com, 2,000 free / month)                    also run if set
// Both are run when both keys exist; results are deduped downstream by URL fingerprint.

export async function serper(q: string, opts: { tbs?: string | null; source?: string; pages?: number } = {}): Promise<Hit[]> {
  const key = process.env.SERPER_API_KEY;
  if (!key) return [];
  const hits: Hit[] = [];
  for (let page = 1; page <= (opts.pages ?? 2); page++) {
    const r = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: { "X-API-KEY": key, "content-type": "application/json" },
      body: JSON.stringify({ q, gl: "us", hl: "en", num: 10, page, ...(opts.tbs === null ? {} : { tbs: opts.tbs ?? "qdr:m" }) }), // default: last month; null = any time
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`serper ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    for (const it of j.organic ?? []) {
      hits.push({ source: opts.source ?? "google", url: it.link, title: it.title, snippet: it.snippet, raw: { rank: it.position, page, via: "serper", date: it.date } });
    }
    if (!j.organic?.length) break;
  }
  return hits;
}

export async function brave(q: string, opts: { freshness?: string; source?: string } = {}): Promise<Hit[]> {
  const key = process.env.BRAVE_API_KEY;
  if (!key) return [];
  const u = new URL("https://api.search.brave.com/res/v1/web/search");
  u.searchParams.set("q", q); u.searchParams.set("count", "20"); u.searchParams.set("country", "us"); u.searchParams.set("search_lang", "en"); u.searchParams.set("freshness", opts.freshness ?? "pm"); // default: past month
  const r = await fetch(u, { headers: { "X-Subscription-Token": key, accept: "application/json" }, cache: "no-store" });
  if (!r.ok) throw new Error(`brave ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  return (j.web?.results ?? []).map((it: { url: string; title: string; description: string; age?: string }, i: number) => ({
    source: opts.source ?? "brave", url: it.url, title: it.title, snippet: it.description, raw: { rank: i + 1, via: "brave", age: it.age },
  }));
}

export const webSearchScanner: Scanner = {
  name: "websearch",
  handles: (a) => ["name", "brand", "keyword"].includes(a.type),
  async run(asset) {
    if (!process.env.SERPER_API_KEY && !process.env.BRAVE_API_KEY) return { hits: [], skipped: "SERPER_API_KEY or BRAVE_API_KEY not set" };
    const q = `"${asset.value}"`;
    const [a, b] = await Promise.all([serper(q), brave(q)]);
    return { hits: [...a, ...b] };
  },
};
