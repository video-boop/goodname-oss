// Getting started: find a person's own accounts and website from a little information, so they confirm
// instead of typing. Runs only for the person the board belongs to (they start it themselves), and nothing
// is watched until they confirm each result. Namesakes are common, so only strong matches start checked.
//
// Uses Serper (Google results) when SERPER_API_KEY is set, Brave when BRAVE_API_KEY is set.

export type Candidate = {
  kind: "handle" | "domain";
  platform: string;          // instagram, facebook, tiktok, x, youtube, linkedin, website
  value: string;             // @handle, or domain
  url: string;
  title: string;
  snippet: string;
  strong: boolean;           // name matched the profile title; starts checked
};

const PLATFORMS: { platform: string; site: string; handle: (u: URL) => string | null }[] = [
  { platform: "instagram", site: "instagram.com", handle: (u) => seg(u, 0, ["p", "reel", "reels", "explore", "stories", "tv"]) },
  { platform: "facebook", site: "facebook.com", handle: (u) => (u.pathname.startsWith("/people/") ? seg(u, 1, []) : seg(u, 0, ["groups", "events", "watch", "photo", "photos", "posts", "story.php", "permalink.php", "marketplace", "pages", "public", "profile.php"])) },
  { platform: "tiktok", site: "tiktok.com", handle: (u) => { const s = seg(u, 0, ["discover", "tag", "music"]); return s?.startsWith("@") ? s.slice(1) : null; } },
  { platform: "x", site: "x.com OR site:twitter.com", handle: (u) => seg(u, 0, ["i", "search", "hashtag", "home", "explore"]) },
  { platform: "youtube", site: "youtube.com", handle: (u) => { const s = seg(u, 0, ["watch", "shorts", "results", "playlist"]); if (s?.startsWith("@")) return s.slice(1); if (s === "c" || s === "user") return seg(u, 1, []); return null; } },
  { platform: "linkedin", site: "linkedin.com/in", handle: (u) => (u.pathname.startsWith("/in/") ? seg(u, 1, []) : null) },
];

const FREEMAIL = new Set(["gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "icloud.com", "me.com", "mac.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "aol.com", "proton.me", "protonmail.com", "comcast.net", "att.net", "sbcglobal.net", "verizon.net", "charter.net", "cox.net"]);
const SOCIAL = ["instagram.com", "facebook.com", "tiktok.com", "x.com", "twitter.com", "youtube.com", "linkedin.com", "pinterest.com", "reddit.com", "wikipedia.org", "imdb.com", "spotify.com", "apple.com", "amazon.com"];

function seg(u: URL, i: number, skip: string[]): string | null {
  const s = u.pathname.split("/").filter(Boolean)[i];
  if (!s || skip.includes(s.toLowerCase()) || s.length > 60) return null;
  return decodeURIComponent(s);
}

type Result = { link: string; title: string; snippet: string };

async function search(q: string): Promise<Result[]> {
  if (process.env.SERPER_API_KEY) {
    const r = await fetch("https://google.serper.dev/search", {
      method: "POST", headers: { "X-API-KEY": process.env.SERPER_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ q, gl: "us", hl: "en", num: 10 }), cache: "no-store", signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return [];
    const j = await r.json();
    return (j.organic ?? []).map((o: { link: string; title?: string; snippet?: string }) => ({ link: o.link, title: o.title ?? "", snippet: o.snippet ?? "" }));
  }
  if (process.env.BRAVE_API_KEY) {
    const u = new URL("https://api.search.brave.com/res/v1/web/search");
    u.searchParams.set("q", q); u.searchParams.set("count", "10");
    const r = await fetch(u, { headers: { "X-Subscription-Token": process.env.BRAVE_API_KEY, accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15000) });
    if (!r.ok) return [];
    const j = await r.json();
    return (j.web?.results ?? []).map((o: { url: string; title?: string; description?: string }) => ({ link: o.url, title: o.title ?? "", snippet: o.description ?? "" }));
  }
  return [];
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();

export async function discoverProfile(input: { name: string; email?: string; city?: string }) {
  const name = input.name.trim();
  const nameN = norm(name);
  const tokens = nameN.split(" ").filter((t) => t.length > 1);
  const city = input.city?.trim();
  const hasSearch = !!(process.env.SERPER_API_KEY || process.env.BRAVE_API_KEY);
  const candidates: Candidate[] = [];

  // The website behind a non-freemail email address is almost always theirs.
  const emailDomain = input.email?.split("@")[1]?.toLowerCase().trim();
  if (emailDomain && !FREEMAIL.has(emailDomain)) {
    candidates.push({ kind: "domain", platform: "website", value: emailDomain, url: `https://${emailDomain}`, title: emailDomain, snippet: "From your email address.", strong: true });
  }
  if (!hasSearch || tokens.length === 0) return { candidates, searched: false };

  const loc = city ? ` "${city}"` : "";
  const runs = await Promise.all([
    ...PLATFORMS.map(async (p) => ({ p, res: await search(`"${name}"${loc} site:${p.site}`).catch(() => []) })),
    (async () => ({ p: null, res: await search(`"${name}"${loc} ${SOCIAL.map((s) => `-site:${s}`).join(" ")}`).catch(() => []) }))(),
  ]);

  const seen = new Set(candidates.map((c) => `${c.platform}|${c.value.toLowerCase()}`));
  for (const { p, res } of runs) {
    let kept = 0;
    for (const r of res) {
      let u: URL; try { u = new URL(r.link); } catch { continue; }
      const titleN = norm(r.title);
      const strong = titleN.includes(nameN) || tokens.every((t) => titleN.includes(t));
      if (p) {
        const h = p.handle(u);
        if (!h || /^\d+$/.test(h) && p.platform !== "facebook") continue;
        const key = `${p.platform}|${h.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        candidates.push({ kind: "handle", platform: p.platform, value: `@${h}`, url: `${u.origin}${u.pathname}`, title: r.title, snippet: r.snippet, strong: strong && (!city || norm(r.snippet + " " + r.title).includes(norm(city)) || res.length < 4) });
        if (++kept >= 3) break;
      } else {
        // Personal or business site: the domain or page title has to carry the name.
        const host = u.hostname.replace(/^www\./, "");
        const hostN = host.replace(/[^a-z0-9]/g, "");
        const domainMatch = tokens.filter((t) => t.length > 2).some((t) => hostN.includes(t.replace(/[^a-z0-9]/g, "")));
        if (!domainMatch && !strong) continue;
        const key = `website|${host}`;
        if (seen.has(key)) continue;
        seen.add(key);
        candidates.push({ kind: "domain", platform: "website", value: host, url: `${u.origin}`, title: r.title, snippet: r.snippet, strong: domainMatch && strong });
        if (++kept >= 3) break;
      }
    }
  }
  return { candidates, searched: true };
}
