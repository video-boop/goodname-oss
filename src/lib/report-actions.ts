"use server";
// Public report-a-fake form. No login. Every write goes through the service role after validating the client's
// report token, so the anon key never gets table access. Screenshots go straight from the browser to private
// storage through one-time signed upload URLs (keeps uploads off the server, which has a small body limit).

import { createHash, randomUUID } from "crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { supabaseAdmin } from "./supabase/admin";
import { platformByKey } from "./platforms";
import { clientForToken } from "./report-client";
import { inspectImage, type Forensics } from "./forensics";
import { safetyFlags, safetyClassification } from "./protect";
import { recordIndicators } from "./protect-db";
import { sniffImage, EXT_FOR } from "./safe-fetch";

const MAX_FILES = 5;
const MAX_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/heic", "image/heif", "image/gif"];

// What the reporter says this is about. Decides the route and how the screenshots are handled.
export type TipKind = "fake" | "threat" | "images" | "minor";
const KIND = {
  fake: { classification: "impersonation", instrument: "platform_impersonation", title: "Reported fake" },
  threat: { classification: "sextortion", instrument: "platform_report", title: "Reported sextortion threat" },
  images: { classification: "intimate_imagery", instrument: "take_it_down", title: "Reported intimate imagery" },
  minor: { classification: "minor_safety", instrument: "ncmec_cybertip", title: "Report involving someone under 18" },
} as const;

const Start = z.object({
  kind: z.enum(["fake", "threat", "images", "minor"]).optional().default("fake"),
  platform: z.string().min(1).max(40),
  payment_info: z.string().trim().max(300).optional().default(""),
  profile_name: z.string().trim().max(200).optional().default(""),
  profile_url: z.string().trim().max(1000).optional().default(""),
  description: z.string().trim().min(5, "Tell us a little about what happened.").max(4000),
  contacted_how: z.string().trim().max(200).optional().default(""),
  reporter_name: z.string().trim().max(200).optional().default(""),
  reporter_email: z.string().trim().max(320).optional().default(""),
  files: z.array(z.object({ name: z.string().max(300), type: z.string().max(100), size: z.number().int().nonnegative() })).max(MAX_FILES),
  website: z.string().max(0, "spam").optional().default(""),   // honeypot, must stay empty
  elapsed_ms: z.number().int(),                                // time on page before submit
});

async function ipHash() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
  return createHash("sha256").update(`goodname-tip|${ip}`).digest("hex").slice(0, 32);
}

type StartResult = { ok: true; alertId: string; uploads: { path: string; token: string }[] } | { ok: false; error: string };

export async function startReport(token: string, input: unknown): Promise<StartResult> {
  const client = await clientForToken(token);
  if (!client) return { ok: false, error: "This report link is not valid. Please check the address." };
  const parsed = Start.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message === "spam" ? "Something went wrong. Please try again." : parsed.error.issues[0]?.message ?? "Please check the form." };
  const f = parsed.data;
  if (f.elapsed_ms < 3000) return { ok: false, error: "Something went wrong. Please try again." };
  // Anything that may involve a minor is never uploaded or stored here, even by mistake. It goes to NCMEC.
  const flags = safetyFlags(`${f.description} ${f.profile_name} ${f.contacted_how}`);
  const kind: TipKind = flags.minor ? "minor" : f.kind;
  if (kind === "minor" && f.files.length) return { ok: false, error: "Please remove the screenshots. For anything involving someone under 18, don't send images to anyone, including us. Describe what you saw and include the link." };
  for (const file of f.files) {
    if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: `${file.name} is not an image. Screenshots only, please.` };
    if (file.size > MAX_BYTES) return { ok: false, error: `${file.name} is larger than 10 MB.` };
  }
  if (f.reporter_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.reporter_email)) return { ok: false, error: "That email address doesn't look right." };
  if (f.profile_url && !/^https?:\/\//i.test(f.profile_url)) f.profile_url = `https://${f.profile_url}`;

  const db = supabaseAdmin();
  const ip = await ipHash();
  const hourAgo = new Date(Date.now() - 3600e3).toISOString();
  const dayAgo = new Date(Date.now() - 86400e3).toISOString();
  const [{ count: fromIp }, { count: forClient }] = await Promise.all([
    db.from("alerts").select("id", { count: "exact", head: true }).eq("source", "tip").eq("raw->>ip_hash", ip).gte("first_seen", hourAgo),
    db.from("alerts").select("id", { count: "exact", head: true }).eq("source", "tip").eq("client_id", client.id).gte("first_seen", dayAgo),
  ]);
  if ((fromIp ?? 0) >= 5 || (forClient ?? 0) >= 100) return { ok: false, error: "We've received a lot of reports from this connection. Please try again later." };

  const platform = platformByKey(f.platform);
  const label = platform?.label ?? "Other";
  const id = randomUUID();
  // The reporter's choice, raised (never lowered) by the safety check on what they wrote.
  const chosen = KIND[kind];
  const classification = safetyClassification(flags, chosen.classification) ?? chosen.classification;
  const k = (Object.values(KIND).find((v) => v.classification === classification) ?? chosen);
  const proposed = {
    impersonation: `Confirm from the screenshots, then file a ${label} impersonation report.`,
    sextortion: "Report the account to the platform as sexual exploitation, file with IC3, and make sure whoever was threatened knows not to pay.",
    intimate_imagery: "File a TAKE IT DOWN request on the platform's intimate imagery form and mark it filed to start the 48-hour clock.",
    minor_safety: "Report the link to the NCMEC CyberTipline. Do not open, save, or forward any images.",
  }[k.classification];
  const { error } = await db.from("alerts").insert({
    id, client_id: client.id, source: "tip", fingerprint: createHash("sha256").update(`tip|${id}`).digest("hex"),
    url: f.profile_url || null,
    title: kind === "fake" && k.classification === "impersonation" ? `Reported fake ${label} profile${f.profile_name ? `: ${f.profile_name}` : ""}` : `${k.title} (${label})${f.profile_name ? `: ${f.profile_name}` : ""}`,
    snippet: f.description.slice(0, 500),
    severity: "action", classification: k.classification, confidence: 0.6,
    reasoning: `Reported by a member of the public through the report form${f.reporter_name ? ` (${f.reporter_name})` : ""}. ${k.classification === "minor_safety" ? "May involve a minor: no images were accepted and none will be stored." : platform?.closed ? `${label} profiles cannot be seen by Goodname, so confirm from the screenshots.` : "Open the link to confirm before filing."}`,
    proposed_action: proposed,
    instrument: k.instrument, status: "new", triaged_at: new Date().toISOString(),
    raw: {
      tip: true, kind, platform: f.platform, platform_label: label, profile_name: f.profile_name, description: f.description,
      contacted_how: f.contacted_how, payment_info: f.payment_info, reporter_name: f.reporter_name, reporter_email: f.reporter_email,
      ip_hash: ip, screenshots: [] as string[], expected_files: f.files.length,
    },
  });
  if (error) return { ok: false, error: "We couldn't save your report. Please try again in a minute." };

  const uploads: { path: string; token: string }[] = [];
  for (const [i, file] of f.files.entries()) {
    const ext = EXT_FOR[file.type] ?? "jpg";
    const path = `tips/${client.id}/${id}/${i + 1}.${ext}`;
    const { data: signed, error: sErr } = await db.storage.from("evidence").createSignedUploadUrl(path);
    if (sErr || !signed) return { ok: false, error: "We saved your report but couldn't prepare the screenshot upload. Please submit again without screenshots, or try later." };
    uploads.push({ path, token: signed.token });
  }
  // Scammer identifiers from the report, never the reporter's own contact details.
  await recordIndicators(db, client.id, id, [f.profile_name, f.profile_url, f.contacted_how, f.payment_info, f.description].join("\n"), undefined, [f.reporter_email, f.reporter_name]).catch(() => {});
  await db.from("audit_log").insert({ client_id: client.id, actor: null, action: "tip.received", target_type: "alert", target_id: id, meta: { platform: f.platform, kind, files: f.files.length } });
  return { ok: true, alertId: id, uploads };
}

export async function finishReport(token: string, alertId: string, paths: string[]): Promise<{ ok: boolean }> {
  const client = await clientForToken(token);
  if (!client || !/^[0-9a-f-]{36}$/.test(alertId)) return { ok: false };
  const db = supabaseAdmin();
  const { data: a } = await db.from("alerts").select("id, raw, first_seen, classification").eq("id", alertId).eq("client_id", client.id).eq("source", "tip").maybeSingle();
  if (!a || Date.now() - new Date(a.first_seen).getTime() > 3600e3) return { ok: false };
  const prefix = `tips/${client.id}/${alertId}/`;
  const good = paths.filter((p) => p.startsWith(prefix) && !p.includes("..")).slice(0, MAX_FILES);
  // Belt and braces: no upload URLs are issued for minor safety reports, but delete anything that arrives anyway.
  if (a.classification === "minor_safety") {
    if (good.length) await db.storage.from("evidence").remove(good);
    await db.from("alerts").update({ raw: { ...(a.raw as object), screenshots: [], files_discarded: good.length } }).eq("id", alertId);
    return { ok: true };
  }
  // Check each screenshot for AI credentials. Scammers send images that were generated, and an AI signature on one
  // is strong evidence for the platform report and for FTC/IC3. A failed check never blocks the report.
  const forensics: (Forensics & { path: string })[] = [];
  const kept: string[] = [];
  for (const path of good) {
    try {
      const { data: file } = await db.storage.from("evidence").download(path);
      if (!file) continue;
      const buf = Buffer.from(await file.arrayBuffer());
      // Not really a picture (a renamed web page, a script): delete it rather than keep it on our storage.
      if (!sniffImage(buf)) { await db.storage.from("evidence").remove([path]); continue; }
      kept.push(path);
      forensics.push({ path, ...inspectImage(buf) });
    } catch { /* skip this file */ }
  }
  good.splice(0, good.length, ...kept);
  const ai = forensics.filter((f) => f.verdict === "ai_generated" || f.verdict === "ai_edited");
  const update: Record<string, unknown> = { raw: { ...(a.raw as object), screenshots: good, forensics } };
  if (ai.length) {
    const { data: cur } = await db.from("alerts").select("reasoning").eq("id", alertId).single();
    const lines = ai.map((f) => `Screenshot ${good.indexOf(f.path) + 1}: ${f.summary}`).join(" ");
    update.reasoning = `${cur?.reasoning ?? ""} ${lines} Include this in the report as proof the images are fake.`.trim();
    update.confidence = 0.85;
  }
  await db.from("alerts").update(update).eq("id", alertId);
  return { ok: true };
}
