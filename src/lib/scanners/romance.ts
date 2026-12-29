import type { Scanner, Hit } from "./types";
import { serper, brave } from "./websearch";

// Dating, romance-scam, and classifieds impersonation on the open web.
// Closed apps (Hinge, Bumble, Tinder, Match, Facebook Dating) are not indexed and cannot be scanned;
// those come in through the public report-a-fake form instead. This scanner covers what search engines can see:
// public dating and personals sites, classifieds, scam-warning forums, and posts naming the client as a scammer or victim.
//
// Deliberately not done: face-search services that locate people inside dating apps (stalking risk, breaks platform terms).

const GROUPS: { group: string; build: (name: string) => string }[] = [
  { group: "dating", build: (n) => `"${n}" (dating OR "dating profile" OR "dating site" OR personals OR "looking for love")` },
  { group: "scam", build: (n) => `"${n}" (catfish OR "romance scam" OR scammer OR "fake profile" OR "fake account" OR impersonating OR impersonator)` },
  { group: "classifieds", build: (n) => `"${n}" (site:craigslist.org OR site:locanto.com OR site:oodle.com)` },
];

export const romanceScanner: Scanner = {
  name: "romance",
  handles: (a) => a.type === "name",
  async run(asset) {
    if (!process.env.SERPER_API_KEY && !process.env.BRAVE_API_KEY) return { hits: [], skipped: "SERPER_API_KEY or BRAVE_API_KEY not set" };
    const results = await Promise.all(
      GROUPS.map(async ({ group, build }) => {
        const q = build(asset.value);
        const [a, b] = await Promise.all([
          serper(q, { tbs: "qdr:y", source: "romance" }),
          brave(q, { freshness: "py", source: "romance" }),
        ]);
        return [...a, ...b].map((h): Hit => ({ ...h, raw: { ...(h.raw ?? {}), query_group: group, query: q } }));
      })
    );
    // Same URL can come back from several query groups; keep the first.
    const seen = new Set<string>();
    const hits = results.flat().filter((h) => { const k = (h.url ?? "").toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; });
    return { hits };
  },
};
