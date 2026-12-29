import type { Scanner, Hit } from "./types";

// Yandex reverse image search via SerpApi (SERPAPI_API_KEY). Yandex has no official API.
// Yandex is the engine most likely to find a client's photo reposted on dating and Russian-language sites,
// which Google Lens and TinEye often miss. In the Oct 2026 romance-scam case it was the only engine that
// surfaced the fake-profile network (mamba.ru) and the original accounts the photos were taken from.
// Docs: https://serpapi.com/blog/how-to-scrape-yandex-reverse-image/
// Asset: type=image with a publicly reachable image_url.
export const yandexScanner: Scanner = {
  name: "yandex",
  handles: (a) => a.type === "image" && !!a.image_url,
  async run(asset) {
    const key = process.env.SERPAPI_API_KEY;
    if (!key) return { hits: [], skipped: "SERPAPI_API_KEY not set" };
    const u = new URL("https://serpapi.com/search.json");
    u.searchParams.set("engine", "yandex_images");
    u.searchParams.set("url", asset.image_url!);
    u.searchParams.set("api_key", key);
    const r = await fetch(u, { cache: "no-store", signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`serpapi yandex ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    if (j.error) {
      // SerpApi returns 200 with an error string when Yandex finds nothing.
      if (/hasn't returned any results/i.test(j.error)) return { hits: [] };
      throw new Error(`serpapi yandex: ${String(j.error).slice(0, 200)}`);
    }
    type Item = { title?: string; snippet?: string; source?: string; link?: string; thumbnail?: { link?: string; width?: number; height?: number }; original_image?: { link?: string; width?: number; height?: number } };
    const hits: Hit[] = [];
    for (const m of (j.image_results ?? []) as Item[]) {
      if (!m.link) continue;
      const host = (() => { try { return new URL(m.link!).hostname.replace(/^www\./, ""); } catch { return m.source ?? ""; } })();
      const size = m.original_image?.width && m.original_image?.height ? ` (${m.original_image.width}x${m.original_image.height})` : "";
      hits.push({
        source: "yandex",
        url: m.link,
        title: m.title,
        snippet: `Visual match on ${host}${size}${m.snippet ? `: ${m.snippet}` : ""}`.slice(0, 500),
        raw: { via: "serpapi-yandex", source: m.source, thumbnail: m.thumbnail?.link, image: m.original_image?.link, width: m.original_image?.width, height: m.original_image?.height },
        classification: "image_match",
      });
    }
    return { hits };
  },
};
