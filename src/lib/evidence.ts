import { createHash } from "crypto";
import { supabaseAdmin } from "./supabase/admin";
import { safeFetch, sniffImage } from "./safe-fetch";

// Evidence capture at detection time: fetch the page, hash it, store the HTML in Supabase Storage,
// and ask the Wayback Machine to archive it. Screenshots need a browser; add a Browserless/ScreenshotOne
// call here when a key is configured (SCREENSHOT_API_URL).

export type Evidence = { captured_at: string; html_sha256?: string; html_path?: string; archive_url?: string; screenshot_path?: string; error?: string; withheld?: string };

// "text": page hash and HTML only, for intimate imagery and sextortion (a screenshot or public archive would be
// another copy of the imagery). "none": nothing fetched or stored, for anything that may involve a minor.
export type CaptureMode = "full" | "text" | "none";

export async function captureEvidence(clientId: string, alertId: string, url?: string, mode: CaptureMode = "full"): Promise<Evidence> {
  const ev: Evidence = { captured_at: new Date().toISOString() };
  if (mode === "none") return { ...ev, withheld: "Possible minor safety. URL recorded only; report it to NCMEC." };
  if (!url) return ev;
  const db = supabaseAdmin();
  try {
    const r = await safeFetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; goodname evidence capture)" }, maxBytes: 3_000_000 });
    const html = r.body.toString("utf8");
    ev.html_sha256 = createHash("sha256").update(html).digest("hex");
    const path = `${clientId}/${alertId}/${ev.captured_at.replace(/[:.]/g, "-")}.html`;
    const { error } = await db.storage.from("evidence").upload(path, new Blob([html], { type: "text/html" }), { upsert: true });
    if (!error) ev.html_path = path; else ev.error = error.message;
  } catch (e) { ev.error = (e as Error).message; }

  if (mode === "text") return { ...ev, withheld: "Intimate imagery. No screenshot or public archive." };

  try {
    // Wayback Save Page Now. Works without a key at low volume; add an archive.org S3 key for reliability.
    const r = await fetch(`https://web.archive.org/save/${url}`, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(6000), headers: { "user-agent": "goodname" } });
    const loc = r.headers.get("location") || r.headers.get("content-location");
    if (loc) ev.archive_url = loc.startsWith("http") ? loc : `https://web.archive.org${loc}`;
    else ev.archive_url = `https://web.archive.org/web/*/${url}`;
  } catch { /* archive is best effort */ }

  if (process.env.SCREENSHOT_API_URL) {
    try {
      const r = await fetch(`${process.env.SCREENSHOT_API_URL}${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(30000) });
      const buf = Buffer.from(await r.arrayBuffer());
      const path = `${clientId}/${alertId}/${ev.captured_at.replace(/[:.]/g, "-")}.png`;
      const { error } = await db.storage.from("evidence").upload(path, buf, { contentType: "image/png", upsert: true });
      if (!error) ev.screenshot_path = path;
    } catch { /* best effort */ }
  }
  return ev;
}

// Image matches: save a copy of the matched picture as soon as it is found. Sites like mamba.ru block
// visitors by region, require a login, or delete profiles, and their image links expire; the copy Yandex,
// Google, or TinEye serves is usually still reachable, so try those first. Never used for withheld categories.
export async function captureMatchImage(clientId: string, alertId: string, urls: (string | null | undefined)[]) {
  const db = supabaseAdmin();
  for (const u of urls.filter((x): x is string => !!x && /^https?:\/\//.test(x))) {
    try {
      const r = await safeFetch(u, { headers: { "user-agent": "Mozilla/5.0 (compatible; goodname evidence capture)" }, maxBytes: 8 * 1024 * 1024 });
      const kind = sniffImage(r.body);
      if (!r.ok || !kind) continue;
      const buf = r.body, type = kind.mime, ext = kind.ext;
      if (buf.length < 500) continue;
      const path = `${clientId}/${alertId}/match.${ext}`;
      const { error } = await db.storage.from("evidence").upload(path, buf, { contentType: type, upsert: true });
      if (error) continue;
      return { match_image_path: path, match_image_from: u, match_image_sha256: createHash("sha256").update(buf).digest("hex"), match_captured_at: new Date().toISOString() };
    } catch { /* try the next source */ }
  }
  return null;
}
