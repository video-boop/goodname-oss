import type { Scanner, Hit } from "./types";

// Google Lens reverse image search via Serper (same SERPER_API_KEY as web search).
// Asset: type=image with a publicly reachable image_url.
export const lensScanner: Scanner = {
  name: "lens",
  handles: (a) => a.type === "image" && !!a.image_url,
  async run(asset) {
    const key = process.env.SERPER_API_KEY;
    if (!key) return { hits: [], skipped: "SERPER_API_KEY not set" };
    const r = await fetch("https://google.serper.dev/lens", {
      method: "POST",
      headers: { "X-API-KEY": key, "content-type": "application/json" },
      body: JSON.stringify({ url: asset.image_url, gl: "us", hl: "en" }),
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`serper lens ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    const hits: Hit[] = [];
    for (const m of j.organic ?? []) {
      hits.push({
        source: "lens",
        url: m.link,
        title: m.title,
        snippet: `Visual match on ${m.source ?? new URL(m.link).hostname}`,
        raw: { via: "serper-lens", source: m.source, thumbnail: m.thumbnailUrl, image: m.imageUrl, position: m.position },
        classification: "image_match",
      });
    }
    return { hits };
  },
};
