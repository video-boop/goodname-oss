"use server";
// Actions behind the client's private crisis board. No login: every call validates the board token, then writes
// through the service role, scoped to that one client. What the client enters becomes monitored assets and
// evidence for the operator-side tools (scanners, breach checks, domain checks, AI image check).

import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "./supabase/admin";
import { clientForBoardToken } from "./crisis-client";
import { inspectImage } from "./forensics";
import { QUESTIONS, FACTS, STOPS, normProfile, type Answers, type BoardState, type ImageCheck, type Profile, type EmailSites } from "./crisis";
import { SUBSTEP_IDS } from "./guides";
import { sniffImage, EXT_FOR } from "./safe-fetch";

const ITEM_IDS = new Set(STOPS.flatMap((s) => s.items.map((i) => i.id)));
const FACT_IDS = new Set(FACTS.map((f) => f.id));
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/heic", "image/heif", "image/gif"];
const MAX_BYTES = 15 * 1024 * 1024;

async function ctx(token: string) {
  const c = await clientForBoardToken(token);
  if (!c) throw new Error("This board link isn't valid anymore. Ask your team for a new one.");
  return { db: supabaseAdmin(), c };
}

async function saveBoard(token: string, clientId: string, settings: Record<string, unknown>, board: BoardState) {
  await supabaseAdmin().from("clients").update({ settings: { ...settings, crisis_board: board } }).eq("id", clientId);
  revalidatePath(`/board/${token}`);
  revalidatePath("/crisis");
}

const audit = (clientId: string, action: string, meta: Record<string, unknown> = {}) =>
  supabaseAdmin().from("audit_log").insert({ client_id: clientId, actor: null, action, target_type: "client", target_id: clientId, meta });

// --- interview and checklist -------------------------------------------------------------------------------------

// Finishing the interview starts the board and turns on crisis mode for 14 days (names and handles every 6 hours, photos daily).
export async function startBoard(token: string, answers: Answers) {
  const { db, c } = await ctx(token);
  const clean: Answers = {};
  for (const q of QUESTIONS) { const a = answers[q.id]; if (a === "yes" || a === "no" || a === "unsure") clean[q.id] = a; }
  const prev = c.board;
  const board: BoardState = { started_at: prev?.started_at ?? new Date().toISOString(), answers: clean, done: prev?.done ?? {}, notes: prev?.notes ?? {}, facts: prev?.facts ?? {}, checks: prev?.checks ?? [], photos: prev?.photos ?? [] };
  await db.from("clients").update({ crisis_mode_until: new Date(Date.now() + 14 * 86400e3).toISOString() }).eq("id", c.id);
  await audit(c.id, prev ? "crisis.interview_redo" : "crisis.board_start", { answers: clean });
  await saveBoard(token, c.id, c.settings, board);
}

export async function setItemDone(token: string, itemId: string, done: boolean) {
  if (!ITEM_IDS.has(itemId) && !SUBSTEP_IDS.has(itemId)) return;
  const { c } = await ctx(token);
  if (!c.board) return;
  const d = { ...c.board.done };
  if (done) d[itemId] = new Date().toISOString(); else delete d[itemId];
  await saveBoard(token, c.id, c.settings, { ...c.board, done: d });
}

export async function setItemNote(token: string, itemId: string, note: string) {
  if (!ITEM_IDS.has(itemId)) return;
  const { c } = await ctx(token);
  if (!c.board) return;
  await saveBoard(token, c.id, c.settings, { ...c.board, notes: { ...c.board.notes, [itemId]: note.slice(0, 1000) } });
}

export async function setFacts(token: string, facts: Record<string, string>) {
  const { c } = await ctx(token);
  if (!c.board) return;
  const clean: Record<string, string> = { ...c.board.facts };
  for (const [k, v] of Object.entries(facts)) if (FACT_IDS.has(k)) clean[k] = String(v).slice(0, 8000);
  await saveBoard(token, c.id, c.settings, { ...c.board, facts: clean });
}

// --- inline tools: plain answers become monitored assets ---------------------------------------------------------

type AssetRow = { type: string; value: string; platform?: string | null; image_url?: string | null };

async function addAssets(clientId: string, rows: AssetRow[]) {
  const db = supabaseAdmin();
  const { data: existing } = await db.from("assets").select("type, value").eq("client_id", clientId);
  const have = new Set((existing ?? []).map((a) => `${a.type}|${String(a.value).toLowerCase()}`));
  const fresh = rows.filter((r) => r.value && !have.has(`${r.type}|${r.value.toLowerCase()}`));
  if (fresh.length) await db.from("assets").insert(fresh.map((r) => ({ client_id: clientId, cadence_minutes: 1440, ...r })));
  return fresh.length;
}


const PLATFORMS = ["instagram", "facebook", "tiktok", "x", "youtube", "linkedin", "website", "other"];

// Getting started: search for the person's own accounts from their name, email, and city. Nothing is saved
// or watched here; the person confirms each result first. Limited to 5 searches a day per board.
export async function findMyAccounts(token: string, input: { name: string; email: string; city: string }) {
  const { c } = await ctx(token);
  if (!c.board) return { ok: false as const, error: "Start the board first." };
  const name = input.name.trim().slice(0, 120);
  if (name.length < 3) return { ok: false as const, error: "Please enter your full name." };
  const dayAgo = Date.now() - 86400e3;
  const runs = (c.board.discover_runs ?? []).filter((t) => new Date(t).getTime() > dayAgo);
  if (runs.length >= 5) return { ok: false as const, error: "That's the most searches for today. You can still add accounts yourself below." };
  const { discoverProfile } = await import("./discover");
  const res = await discoverProfile({ name, email: input.email.trim().slice(0, 200), city: input.city.trim().slice(0, 80) });
  await saveBoard(token, c.id, c.settings, { ...c.board, discover_runs: [...runs, new Date().toISOString()] });
  await audit(c.id, "crisis.discover", { found: res.candidates.length, searched: res.searched });
  return { ok: true as const, ...res };
}

const handleOf = (v: string) => {
  const t = v.trim().replace(/^https?:\/\/[^/]+\//, "").replace(/\/$/, "").replace(/^@/, "");
  return t ? `@${t}` : "";
};
const domainOf = (v: string) => v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];

// Saves the confirmed profile: confirmed entries become monitored assets, entries unchecked since last time
// stop being watched. Marks the profile steps on the board done.
export async function saveProfile(token: string, input: Profile) {
  const { db, c } = await ctx(token);
  if (!c.board) return { ok: false as const, error: "Start the board first." };
  const cleanEmail = (e: unknown) => String(e ?? "").trim().toLowerCase().slice(0, 200);
  const p: Profile = {
    name: String(input.name ?? "").trim().slice(0, 120),
    other_names: String(input.other_names ?? "").slice(0, 600),
    emails: [...new Set((input.emails ?? []).map(cleanEmail).filter(Boolean))].slice(0, 6),
    phones: [...new Set((input.phones ?? []).map((x) => String(x ?? "").trim().slice(0, 40)).filter(Boolean))].slice(0, 4),
    city: String(input.city ?? "").trim().slice(0, 80),
    accounts: (input.accounts ?? []).slice(0, 30).map((a) => ({ platform: PLATFORMS.includes(a.platform) ? a.platform : "other", value: handleOf(String(a.value ?? "")).slice(0, 101), url: a.url ? String(a.url).slice(0, 500) : undefined, mine: !!a.mine })).filter((a) => a.value),
    websites: (input.websites ?? []).slice(0, 10).map((w) => ({ value: domainOf(String(w.value ?? "")).slice(0, 200), mine: !!w.mine })).filter((w) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(w.value)),
    saved_at: new Date().toISOString(),
  };
  const bad = p.emails.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (bad) return { ok: false as const, error: `"${bad}" doesn't look like an email address.` };
  const digits = (x: string) => x.replace(/[^\d+]/g, "");
  const phones = p.phones.map(digits).filter((x) => x.replace(/\D/g, "").length >= 10);

  const want: AssetRow[] = [
    ...[p.name, ...p.other_names.split("\n")].map((n) => n.trim()).filter((n) => n.length >= 3).slice(0, 6).map((value) => ({ type: "name", value })),
    ...p.emails.map((value) => ({ type: "email", value })),
    ...phones.map((value) => ({ type: "phone", value })),
    ...p.accounts.filter((a) => a.mine).map((a) => ({ type: "handle", value: a.value, platform: a.platform })),
    ...p.websites.filter((w) => w.mine).map((w) => ({ type: "domain", value: w.value })),
  ];
  const added = await addAssets(c.id, want);
  // Stop watching accounts and sites the person unchecked (only ones the board itself had confirmed before).
  const before = c.board.profile ? normProfile(c.board.profile) : undefined;
  const dropped = [
    ...(before?.emails ?? []).filter((e) => !p.emails.includes(e)).map((e) => ({ type: "email", value: e })),
    ...(before?.phones ?? []).map(digits).filter((x) => !phones.includes(x)).map((x) => ({ type: "phone", value: x })),
    ...(before?.accounts ?? []).filter((a) => a.mine && !p.accounts.some((x) => x.mine && x.value.toLowerCase() === a.value.toLowerCase())).map((a) => ({ type: "handle", value: a.value })),
    ...(before?.websites ?? []).filter((w) => w.mine && !p.websites.some((x) => x.mine && x.value === w.value)).map((w) => ({ type: "domain", value: w.value })),
  ];
  for (const d of dropped) await db.from("assets").update({ active: false }).eq("client_id", c.id).eq("type", d.type).ilike("value", d.value);

  const done = { ...c.board.done };
  const now = new Date().toISOString();
  if (want.some((w) => w.type === "name" || w.type === "handle")) done.assets_name ??= now;
  if (want.some((w) => w.type === "email" || w.type === "phone")) done.leaks ??= now;
  if (want.some((w) => w.type === "domain")) done.domains ??= now;
  await saveBoard(token, c.id, c.settings, { ...c.board, profile: p, done });
  await audit(c.id, "crisis.profile_saved", { added, dropped: dropped.length });
  return { ok: true as const, added, profile: p, done };
}

// --- uploads: the person's own photos (watched for reuse) and the scammer's images (checked for AI) --------------

const MAX_PHOTOS = 10;             // own photos watched per board; each one runs paid reverse image searches daily
const UPLOADS_PER_HOUR = 20;

export async function prepareUploads(token: string, kind: "photos" | "check", files: { name: string; type: string; size: number }[]) {
  const { db, c } = await ctx(token);
  // Rate limit per board: a leaked link shouldn't be able to fill storage or start dozens of paid image scans.
  const recent = ((c.settings as { upload_log?: string[] }).upload_log ?? []).filter((t) => Date.now() - Date.parse(t) < 3600e3);
  if (recent.length + files.length > UPLOADS_PER_HOUR) return { ok: false as const, error: "That's a lot of pictures in one hour. Please wait a bit and try again." };
  if (kind === "photos" && (c.board?.photos?.length ?? 0) + files.length > MAX_PHOTOS) return { ok: false as const, error: `We watch up to ${MAX_PHOTOS} of your photos. Your team can swap some out if you need to.` };
  await supabaseAdmin().from("clients").update({ settings: { ...c.settings, upload_log: [...recent, ...files.slice(0, 6).map(() => new Date().toISOString())] } }).eq("id", c.id);
  const out: { path: string; token: string }[] = [];
  for (const [i, f] of files.slice(0, 6).entries()) {
    if (!IMAGE_TYPES.includes(f.type)) return { ok: false as const, error: `${f.name} isn't a picture.` };
    if (f.size > MAX_BYTES) return { ok: false as const, error: `${f.name} is larger than 15 MB.` };
    // The extension comes from the checked type, never the file name, so "page.html" can't be stored as a picture.
    const ext = EXT_FOR[f.type] ?? "jpg";
    const path = `crisis/${c.id}/${kind}/${Date.now()}-${i + 1}.${ext}`;
    const { data, error } = await db.storage.from("evidence").createSignedUploadUrl(path);
    if (error || !data) return { ok: false as const, error: "Couldn't get the upload ready. Please try again in a minute." };
    out.push({ path, token: data.token });
  }
  return { ok: true as const, uploads: out };
}

const ownPath = (clientId: string, kind: string, paths: string[]) => paths.filter((p) => p.startsWith(`crisis/${clientId}/${kind}/`) && !p.includes("..")).slice(0, 6);

// Image assets need a URL the reverse image search services can fetch, so each photo gets a one-year signed URL.
export async function finishPhotos(token: string, paths: string[]) {
  const { db, c } = await ctx(token);
  // Check what each upload really is. Anything that isn't a picture is deleted before it gets a public link.
  const good: string[] = [];
  for (const p of ownPath(c.id, "photos", paths)) {
    const { data: file } = await db.storage.from("evidence").download(p);
    const buf = file ? Buffer.from(await file.arrayBuffer()) : null;
    if (buf && sniffImage(buf)) good.push(p); else await db.storage.from("evidence").remove([p]);
  }
  const rows: AssetRow[] = [];
  for (const [i, p] of good.entries()) {
    const { data } = await db.storage.from("evidence").createSignedUrl(p, 365 * 86400);
    if (data?.signedUrl) rows.push({ type: "image", value: `Photo from crisis board ${i + 1}`, image_url: data.signedUrl });
  }
  if (rows.length) await db.from("assets").insert(rows.map((r) => ({ client_id: c.id, cadence_minutes: 1440, ...r })));
  const fresh = await clientForBoardToken(token);
  if (fresh?.board) {
    await saveBoard(token, c.id, fresh.settings, { ...fresh.board, photos: [...(fresh.board.photos ?? []), ...good], done: { ...fresh.board.done, assets_images: fresh.board.done.assets_images ?? new Date().toISOString() } });
  }
  await audit(c.id, "crisis.assets_photos", { added: rows.length });
  return { added: rows.length };
}

export async function finishCheck(token: string, uploads: { path: string; name: string }[]) {
  const { db, c } = await ctx(token);
  const good = new Set(ownPath(c.id, "check", uploads.map((u) => u.path)));
  const results: ImageCheck[] = [];
  for (const u of uploads.filter((x) => good.has(x.path))) {
    try {
      const { data: file } = await db.storage.from("evidence").download(u.path);
      if (!file) continue;
      const buf = Buffer.from(await file.arrayBuffer());
      if (!sniffImage(buf)) { await db.storage.from("evidence").remove([u.path]); continue; }
      const r = inspectImage(buf);
      results.push({ path: u.path, name: u.name.slice(0, 120), verdict: r.verdict, summary: r.summary, at: new Date().toISOString() });
    } catch { /* skip unreadable file */ }
  }
  const fresh = await clientForBoardToken(token);
  if (fresh?.board && results.length) {
    await saveBoard(token, c.id, fresh.settings, { ...fresh.board, checks: [...(fresh.board.checks ?? []), ...results], done: { ...fresh.board.done, ai_check: fresh.board.done.ai_check ?? new Date().toISOString() } });
  }
  // An AI-signed image from a scammer goes to the operator's queue too, as evidence on the case.
  for (const r of results.filter((x) => x.verdict === "ai_generated" || x.verdict === "ai_edited")) {
    await db.from("alerts").insert({
      client_id: c.id, source: "crisis", fingerprint: `crisis|${r.path}`, title: `AI-made image sent by the scammer (${r.name})`, snippet: r.summary,
      severity: "action", classification: "scam", confidence: 0.9, reasoning: `Uploaded by ${c.name} on the crisis board. ${r.summary}`,
      proposed_action: "Attach to the IC3 and platform reports as proof the scammer's images are fabricated.", instrument: "none", status: "new",
      triaged_at: new Date().toISOString(), raw: { crisis: true, screenshots: [r.path] },
    });
  }
  await audit(c.id, "crisis.image_check", { checked: results.length });
  return { results };
}

// Email account check: which sites each of the person's own email addresses is registered on. Calls an
// optional, separately installed email-check service over HTTP, one email at a time, only for
// emails in the person's confirmed profile. Limited to 3 runs a day per board.
export async function checkEmailSites(token: string, email: string) {
  const { c } = await ctx(token);
  if (!c.board) return { ok: false as const, error: "Start the board first." };
  const mine = normProfile(c.board.profile ?? { name: "", other_names: "", emails: [], phones: [], city: "", accounts: [], websites: [] }).emails.map((e) => e.toLowerCase());
  const target = email.trim().toLowerCase();
  const serviceUrl = process.env.EMAIL_CHECK_URL;
  const serviceToken = process.env.EMAIL_CHECK_TOKEN;
  if (!serviceUrl || !serviceToken) return { ok: false as const, error: "The optional email account check is not enabled on this installation." };
  if (!mine.includes(target)) return { ok: false as const, error: "Add this email to your profile first. We only check your own addresses." };
  const dayAgo = Date.now() - 86400e3;
  const recent = (c.board.email_sites ?? []).filter((r) => new Date(r.at).getTime() > dayAgo);
  if (recent.length >= 3 * Math.max(1, mine.length)) return { ok: false as const, error: "That's the most checks for today. Try again tomorrow." };
  let j: { checked?: number; results?: { name: string; domain: string; exists: boolean; rateLimit: boolean }[]; error?: string };
  try {
    const url = new URL(serviceUrl);
    url.searchParams.set("email", target);
    const r = await fetch(url, { headers: { authorization: `Bearer ${serviceToken}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(58000) });
    j = await r.json();
    if (!r.ok) return { ok: false as const, error: "The check didn't run. Please try again in a few minutes." };
  } catch { return { ok: false as const, error: "The check took too long. Please try again in a few minutes." }; }
  const results = j.results ?? [];
  const entry: EmailSites = {
    email: target, at: new Date().toISOString(), checked: j.checked ?? results.length,
    found: results.filter((x) => x.exists).map((x) => ({ name: x.name, domain: x.domain })),
    unchecked: results.filter((x) => x.rateLimit && !x.exists).length,
  };
  const fresh = await clientForBoardToken(token);
  if (fresh?.board) {
    const others = (fresh.board.email_sites ?? []).filter((r) => r.email !== target);
    await saveBoard(token, c.id, fresh.settings, { ...fresh.board, email_sites: [...others, entry], done: { ...fresh.board.done, email_sites: fresh.board.done.email_sites ?? entry.at } });
  }
  await audit(c.id, "crisis.email_sites", { found: entry.found.length, unchecked: entry.unchecked });
  return { ok: true as const, entry };
}
