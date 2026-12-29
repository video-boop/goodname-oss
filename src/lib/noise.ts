import { createHash } from "crypto";
import { supabaseAdmin } from "./supabase/admin";
import { hostOf } from "./url";
import { safeFetch, sniffImage } from "./safe-fetch";
import type { Hit, Asset } from "./scanners/types";
import type { TriageResult } from "./triage";
import type { BoardState } from "./crisis";

// Noise control, run before the classifier. Each check either returns a verdict (the hit is settled, usually
// harmless at high confidence so it auto-dismisses) or null (carry on to the classifier).

const TEXT_SOURCES = ["google", "brave", "romance", "websearch"];
const IMAGE_SOURCES = ["lens", "tineye", "yandex"];
const GENERIC_HOSTS = /(^|\.)(linkedin\.com|facebook\.com|instagram\.com|x\.com|twitter\.com|youtube\.com|tiktok\.com|pinterest\.com|reddit\.com|medium\.com|wikipedia\.org|amazon\.com|spotify\.com|apple\.com)$/i;

export type Context = { names: string[]; terms: string[]; city: string | null };

// What ties a page to this client beyond the name: handles, brands, domains, city, employer words from the board.
export async function clientContext(clientId: string, assets: Asset[]): Promise<Context> {
  const { data: c } = await supabaseAdmin().from("clients").select("settings").eq("id", clientId).single();
  const board = (c?.settings as { crisis_board?: BoardState } | null)?.crisis_board;
  const p = board?.profile;
  const names = [...assets.filter((a) => a.type === "name").map((a) => a.value), ...(p?.other_names ?? "").split(/[\n,;]/)].map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 2);
  const terms = [
    ...assets.filter((a) => ["handle", "brand", "domain"].includes(a.type)).map((a) => a.value.replace(/^@/, "")),
    ...(p?.accounts ?? []).filter((a) => a.mine).map((a) => a.value.replace(/^@/, "")),
    ...(p?.websites ?? []).filter((w) => w.mine).map((w) => w.value),
    ...(p?.other_names ?? "").split(/[\n,;]/).map((s) => s.trim()).filter((s) => s.length > 3 && s.split(/\s+/).length < 5),
  ].map((t) => t.toLowerCase()).filter((t) => t.length > 2);
  const city = p?.city?.split(",")[0]?.trim() || null;
  return { names: [...new Set(names)], terms: [...new Set(terms)], city };
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Name hits from web search: score how much the page has to do with this client. Below 2 is a namesake.
export function contextScore(hit: Hit, ctx: Context): { score: number; why: string[] } {
  const title = (hit.title ?? "").toLowerCase();
  // Hashtags aren't mentions: "#examplealias" on a stranger's post says nothing about the client.
  const body = `${hit.title ?? ""} ${hit.snippet ?? ""} ${hit.url ?? ""}`.toLowerCase().replace(/#[\p{L}\p{N}_]+/gu, " ");
  const why: string[] = []; let score = 0;
  const nameRe = new RegExp(ctx.names.map((n) => n.split(/\s+/).map(esc).join("\\s+")).join("|"), "i");
  if (ctx.names.length && nameRe.test(title)) { score += 2; why.push("name in title"); }
  else if (ctx.names.length && nameRe.test(body)) { score += 1; why.push("name in text"); }
  // Context terms must be something other than the name itself, or the name gets counted twice.
  const lowerNames = ctx.names.map((n) => n.toLowerCase());
  const term = ctx.terms.find((t) => !lowerNames.includes(t) && !lowerNames.some((n) => n.includes(t) || t.includes(n)) && new RegExp(`(^|[^\\p{L}\\p{N}])${esc(t)}([^\\p{L}\\p{N}]|$)`, "iu").test(body));
  if (term) {
    // A one-word alias ("examplealias") is weak unless it's in the web address, where it's usually the account itself.
    const strong = /[\s.]/.test(term) || (hit.url ?? "").toLowerCase().includes(term);
    score += strong ? 2 : 1; why.push(`mentions ${term}`);
  }
  if (ctx.city && body.includes(ctx.city.toLowerCase())) { score += 2; why.push(`mentions ${ctx.city}`); }
  const host = hostOf(hit.url);
  if (GENERIC_HOSTS.test(host) && !term && !(ctx.city && body.includes(ctx.city.toLowerCase()))) { score -= 2; why.push("big site, nothing tying it to the client"); }
  // The dating search adds dating words to every query, so they only count for other sources.
  if (hit.source !== "romance" && /\b(dating|scam|scammer|catfish|fake profile|impersonat)/i.test(body)) { score += 1; why.push("scam or dating words"); }
  return { score, why };
}

// "Jane Example and 853 others" is a reaction count: the client liked or reacted to someone's post.
export function isReactionList(hit: Hit, ctx: Context): boolean {
  const text = `${hit.title ?? ""} ${hit.snippet ?? ""}`;
  return ctx.names.some((n) => new RegExp(`${n.split(/\s+/).map(esc).join("\\s+")}\\s+and\\s+[\\d,.]+[kK]?\\s+others`, "i").test(text));
}

export async function noiseGate(hit: Hit, asset: Asset, clientAssets: Asset[], ctx: Context, agencyId: string | null): Promise<(TriageResult & { gate: string }) | null> {
  const host = hostOf(hit.url);
  const db = supabaseAdmin();

  // 1. Operator said never again from this site.
  if (host && agencyId) {
    const { data: sup } = await db.from("suppressions").select("id, value, kind, client_id").eq("agency_id", agencyId).or(`client_id.is.null,client_id.eq.${asset.client_id}`);
    const hitSup = (sup ?? []).find((s) => (s.kind === "host" && (host === s.value || host.endsWith("." + s.value))) || (s.kind === "url_prefix" && (hit.url ?? "").startsWith(s.value)));
    if (hitSup) return { severity: "info", classification: "harmless", confidence: 0.99, reasoning: `An operator chose to never see findings from ${hitSup.value} again.`, proposed_action: "None.", instrument: "none", gate: "suppressed" };
  }

  // 2. Learned from dismissals: three or more dismissed from this site for this client, none ever approved.
  if (host && !IMAGE_SOURCES.includes(hit.source)) {
    const { data: past } = await db.from("alerts").select("status, url").eq("client_id", asset.client_id).in("status", ["dismissed", "approved", "filed"]).ilike("url", `%${host}%`).limit(200);
    const same = (past ?? []).filter((p) => hostOf(p.url) === host);
    const dismissed = same.filter((p) => p.status === "dismissed").length, kept = same.filter((p) => p.status !== "dismissed").length;
    if (dismissed >= 3 && kept === 0) return { severity: "info", classification: "harmless", confidence: 0.9, reasoning: `Operators dismissed ${dismissed} findings from ${host} for this client and kept none.`, proposed_action: "None.", instrument: "none", gate: "learned" };
  }

  // 3. Name hits with nothing tying the page to the client, or where the client only reacted to the post.
  if (TEXT_SOURCES.includes(hit.source) && isReactionList(hit, ctx)) {
    return { severity: "info", classification: "harmless", confidence: 0.92, reasoning: "The client reacted to this post; their name is in the reaction count, not in the post.", proposed_action: "None.", instrument: "none", gate: "reaction" };
  }
  if (TEXT_SOURCES.includes(hit.source) && asset.type === "name") {
    const { score, why } = contextScore(hit, ctx);
    if (score < 2) return { severity: "info", classification: "harmless", confidence: 0.9, reasoning: `Probably a different ${asset.value}: ${why.join(", ") || "only the name matches"}.`, proposed_action: "None.", instrument: "none", gate: "context" };
    hit.raw = { ...(hit.raw ?? {}), context_score: score, context_why: why };
  }

  // 4. Image matches: compare the matched picture with the client's own photo.
  if (IMAGE_SOURCES.includes(hit.source) && asset.image_url) {
    const raw = (hit.raw ?? {}) as { thumbnail?: string; image?: string; image_url?: string };
    const cand = [raw.image, raw.image_url, raw.thumbnail].filter(Boolean) as string[];
    const d = await imageDistance(asset, cand);
    if (d !== null) {
      hit.raw = { ...(hit.raw ?? {}), image_distance: d };
      if (d > 14) return { severity: "info", classification: "harmless", confidence: 0.9, reasoning: `Looks similar but is a different picture (hash distance ${d}).`, proposed_action: "None.", instrument: "none", gate: "image" };
      if (d <= 8) { hit.severity = "action"; hit.classification = "image_match"; hit.confidence = 0.9; hit.reasoning = `This is the client's photo (hash distance ${d}).`; }
    }
  }
  return null;
}

// Perceptual hash: 9x8 grayscale, each bit is "left pixel brighter than right". Same picture resized or
// recompressed stays within a few bits; a different picture of a similar person is usually 20 or more.
async function dhash(buf: Buffer): Promise<Uint8Array | null> {
  try {
    const sharp = (await import("sharp")).default;
    const px = await sharp(buf).grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
    const bits = new Uint8Array(64);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits[y * 8 + x] = px[y * 9 + x] > px[y * 9 + x + 1] ? 1 : 0;
    return bits;
  } catch { return null; }
}
const hamming = (a: Uint8Array, b: Uint8Array) => { let n = 0; for (let i = 0; i < 64; i++) if (a[i] !== b[i]) n++; return n; };

async function fetchImage(url: string): Promise<Buffer | null> {
  try {
    const r = await safeFetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; Goodname)" }, maxBytes: 6_000_000 });
    return r.ok && sniffImage(r.body) ? r.body : null;
  } catch { return null; }
}

const ownHashes = new Map<string, Uint8Array | null>();
async function imageDistance(asset: Asset, candidates: string[]): Promise<number | null> {
  const key = createHash("sha1").update(asset.image_url!).digest("hex");
  if (!ownHashes.has(key)) { const b = await fetchImage(asset.image_url!); ownHashes.set(key, b ? await dhash(b) : null); }
  const own = ownHashes.get(key);
  if (own == null) return null;
  for (const u of candidates.slice(0, 2)) {
    const b = await fetchImage(u); if (!b) continue;
    const h = await dhash(b); if (h == null) continue;
    return hamming(own, h);
  }
  return null;
}

// Runs the gates over what's already waiting in the queue for one client. Anything a gate settles is dismissed
// with the gate's reasoning, so the operator can see why. Returns how many were cleared.
export async function regateQueue(clientId: string): Promise<{ checked: number; cleared: number; by: Record<string, number> }> {
  const db = supabaseAdmin();
  const [{ data: assets }, { data: client }, { data: alerts }] = await Promise.all([
    db.from("assets").select("*").eq("client_id", clientId),
    db.from("clients").select("agency_id").eq("id", clientId).single(),
    db.from("alerts").select("id, source, url, title, snippet, raw, asset_id").eq("client_id", clientId).eq("status", "new").limit(1000),
  ]);
  const A = (assets ?? []) as Asset[];
  const ctx = await clientContext(clientId, A);
  const by: Record<string, number> = {};
  let cleared = 0;
  for (const al of alerts ?? []) {
    const asset = A.find((a) => a.id === al.asset_id) ?? A.find((a) => a.type === "name");
    if (!asset) continue;
    const hit: Hit = { source: al.source, url: al.url ?? undefined, title: al.title ?? undefined, snippet: al.snippet ?? undefined, raw: (al.raw as Record<string, unknown>) ?? {} };
    const g = await noiseGate(hit, asset, A, ctx, client?.agency_id ?? null);
    if (g && g.severity === "info") {
      await db.from("alerts").update({ status: "dismissed", severity: "info", classification: "harmless", confidence: g.confidence, reasoning: g.reasoning, raw: hit.raw }).eq("id", al.id);
      cleared++; by[g.gate] = (by[g.gate] ?? 0) + 1;
    } else if (hit.raw && (hit.raw as { image_distance?: number }).image_distance !== undefined) {
      await db.from("alerts").update({ raw: hit.raw, ...(hit.severity ? { severity: hit.severity, confidence: hit.confidence, reasoning: hit.reasoning } : {}) }).eq("id", al.id);
    }
  }
  return { checked: (alerts ?? []).length, cleared, by };
}
