import { createHash } from "crypto";
import { supabaseAdmin } from "./supabase/admin";
import { triageSafe as triage } from "./triage";
import { captureEvidence, captureMatchImage } from "./evidence";
import { captureModeFor, stripImagery } from "./protect";
import { recordIndicators, purgeExpiredIndicators } from "./protect-db";
import { ownValues } from "./indicators";
import type { Asset, Scanner, Hit } from "./scanners/types";
import { webSearchScanner } from "./scanners/websearch";
import { tineyeScanner } from "./scanners/tineye";
import { lensScanner } from "./scanners/lens";
import { hibpScanner } from "./scanners/hibp";
import { domainScanner } from "./scanners/domain";
import { cloudflareScanner } from "./scanners/cloudflare";
import { youtubeScanner } from "./scanners/youtube";
import { romanceScanner } from "./scanners/romance";
import { yandexScanner } from "./scanners/yandex";
import { usernameScanner } from "./scanners/usernames";
import { watchedSitesScanner } from "./scanners/watched-sites";
import { lookalikeScanner } from "./scanners/lookalike";
import { maigretScanner } from "./scanners/maigret";
import { openosintScanner } from "./scanners/openosint";
import { ctWatchScanner } from "./scanners/ctwatch";
import { WORKER_SCANNERS } from "./scanners/worker-queue";
import { ingestBrokerJobs } from "./removals";
import { canonicalUrl } from "./url";
import { safeFetch } from "./safe-fetch";
import { clientContext, noiseGate, type Context } from "./noise";

export const SCANNERS: Scanner[] = [webSearchScanner, romanceScanner, watchedSitesScanner, usernameScanner, lensScanner, tineyeScanner, yandexScanner, hibpScanner, domainScanner, lookalikeScanner, cloudflareScanner, youtubeScanner, maigretScanner, openosintScanner, ctWatchScanner];

// One row per page, whichever engine found it. Username and breach hits have no page of their own, so they keep the source.
function fingerprint(hit: Hit) {
  const key = hit.url ? canonicalUrl(hit.url) : hit.source + "|" + (hit.title ?? JSON.stringify(hit.raw ?? {})).toLowerCase();
  return createHash("sha256").update(key).digest("hex");
}
// The fingerprint rows carried before October 2026 (source plus URL with the whole query string dropped).
function legacyFingerprint(hit: Hit) {
  const key = hit.source + "|" + (hit.url ?? hit.title ?? JSON.stringify(hit.raw ?? {})).toLowerCase().replace(/[?#].*$/, "");
  return createHash("sha256").update(key).digest("hex");
}

// Runs every scanner that is due for every active asset. Returns a summary.
// workerOnly: just read in finished goodname-workers results (the 10-minute cron); no paid scanners run.
export async function runDueScans(opts: { force?: boolean; clientId?: string; budgetMs?: number; workerOnly?: boolean } = {}) {
  const db = supabaseAdmin();
  let q = db.from("assets").select("*").eq("active", true);
  if (opts.clientId) q = q.eq("client_id", opts.clientId);
  // Oldest first, never-scanned at the very front, so a run that stops early still makes progress.
  const { data: assets, error } = await q.order("last_scanned_at", { ascending: true, nullsFirst: true });
  if (error) throw error;
  const byClient = new Map<string, Asset[]>();
  for (const a of assets as Asset[]) byClient.set(a.client_id, [...(byClient.get(a.client_id) ?? []), a]);

  const summary: { asset: string; scanner: string; status: string; hits: number; note?: string }[] = [];
  const now = Date.now();
  const contexts = new Map<string, Context>();
  const agencies = new Map<string, string | null>();

  // Stop picking up new assets before the function time limit (300 s); whatever is left stays due for the next run.
  // Finished broker worker runs first, so their listings are current before anything else looks at them.
  try { await ingestBrokerJobs(); } catch (e) { summary.push({ asset: "-", scanner: "broker_worker", status: "error", hits: 0, note: (e as Error).message }); }

  // Assets with a goodname-workers result waiting: picked up this run even if the asset isn't due, running only
  // the scanners that read worker results (so paid search APIs aren't called early).
  const { data: ready } = await db.from("worker_jobs").select("asset_id").in("status", ["done", "failed", "needs_human"]).not("asset_id", "is", null);
  const readyAssets = new Set((ready ?? []).map((r) => r.asset_id as string));

  const started = Date.now();
  const budgetMs = opts.budgetMs ?? Number(process.env.SCAN_BUDGET_MS ?? 230_000);
  for (const a of assets as Asset[]) {
    if (Date.now() - started > budgetMs) { summary.push({ asset: `${a.type}:${a.value}`, scanner: "-", status: "deferred", hits: 0, note: "time budget reached; next run" }); continue; }
    const { data: client } = await db.from("clients").select("plan, crisis_mode_until, agency_id, agencies(agency_admin(paused_at))").eq("id", a.client_id).single();
    if (client?.plan === "paused") continue;
    if ((client?.agencies as unknown as { agency_admin: { paused_at: string | null } | null } | null)?.agency_admin?.paused_at) continue;  // workspace paused by the platform admin
    agencies.set(a.client_id, client?.agency_id ?? null);
    if (!contexts.has(a.client_id)) contexts.set(a.client_id, await clientContext(a.client_id, byClient.get(a.client_id) ?? []));
    const crisis = client?.crisis_mode_until && new Date(client.crisis_mode_until).getTime() > now;
    // Crisis mode speeds scanning up, within what paid search APIs can sustain: names, handles, and brands
    // every 6 hours, photos once a day (reverse image indexes don't change faster than that).
    const crisisFloor = a.type === "image" ? 1440 : 360;
    const cadence = crisis ? Math.min(a.cadence_minutes, crisisFloor) : a.cadence_minutes;
    const due = !opts.workerOnly && (opts.force || !a.last_scanned_at || now - new Date(a.last_scanned_at).getTime() >= cadence * 60e3);
    if (!due && !readyAssets.has(a.id)) continue;

    for (const s of SCANNERS.filter((s) => s.handles(a) && (due || WORKER_SCANNERS.has(s.name)))) {
      const { data: scan } = await db.from("scans").insert({ client_id: a.client_id, asset_id: a.id, scanner: s.name }).select("id").single();
      try {
        const res = await s.run(a);
        let newHits = 0;
        for (const hit of res.hits) {
          if (s.name === "hibp") { await storeLeak(a, hit); newHits++; continue; }
          const fp = fingerprint(hit);
          let { data: existing } = await db.from("alerts").select("id, sources").eq("client_id", a.client_id).eq("fingerprint", fp).maybeSingle();
          if (!existing) {
            // An older row for the same page under the old key: adopt it rather than making a twin.
            const { data: old } = await db.from("alerts").select("id, sources").eq("client_id", a.client_id).eq("fingerprint", legacyFingerprint(hit)).maybeSingle();
            if (old) { await db.from("alerts").update({ fingerprint: fp }).eq("id", old.id); existing = old; }
          }
          if (existing) {
            const srcs = [...new Set([...(existing.sources ?? []), hit.source])];
            await db.from("alerts").update({ last_seen: new Date().toISOString(), sources: srcs }).eq("id", existing.id);
            continue;
          }
          const gated = await noiseGate(hit, a, byClient.get(a.client_id) ?? [], contexts.get(a.client_id)!, agencies.get(a.client_id) ?? null);
          const t = gated ?? await triage(hit, a, byClient.get(a.client_id) ?? []);
          const raw = t.classification === "minor_safety" ? stripImagery(hit.raw ?? {}) : (hit.raw ?? {});
          const { data: inserted } = await db.from("alerts").insert({
            client_id: a.client_id, asset_id: a.id, scan_id: scan?.id, source: hit.source, sources: [hit.source], fingerprint: fp,
            url: hit.url, title: hit.title, snippet: hit.snippet, raw,
            severity: t.severity, classification: t.classification, confidence: t.confidence, reasoning: t.reasoning,
            proposed_action: t.proposed_action, instrument: t.instrument, triaged_at: new Date().toISOString(),
            status: t.severity === "info" && t.classification === "harmless" && t.confidence >= (["google", "brave", "romance", "usernames"].includes(hit.source) ? 0.7 : 0.8) ? "dismissed" : "new",
          }).select("id").single();
          // Image matches come in by the dozen and archiving each one blows the function time limit;
          // their evidence is captured on approval instead (see approveAlert).
          // Image matches worth a look: keep a copy of the matched picture now, before the page or link disappears.
          if (inserted && t.severity !== "info" && ["lens", "tineye", "yandex"].includes(hit.source)) {
            const raw = (hit.raw ?? {}) as { thumbnail?: string; image?: string; image_url?: string };
            const shot = await captureMatchImage(a.client_id, inserted.id, [raw.thumbnail, raw.image, raw.image_url]);
            if (shot) await db.from("alerts").update({ evidence: { captured_at: shot.match_captured_at, ...shot } }).eq("id", inserted.id);
          }
          if (inserted && t.severity !== "info" && !["lens", "tineye", "yandex", "usernames", "lookalike", "openosint"].includes(hit.source)) {
            const ev = await captureEvidence(a.client_id, inserted.id, hit.url, captureModeFor(t.classification));
            await db.from("alerts").update({ evidence: ev }).eq("id", inserted.id);
          }
          // Scammer identifiers (wallets, payment handles, phone numbers) for linking reports across clients.
          if (inserted && ["impersonation", "scam", "sextortion", "intimate_imagery", "minor_safety"].includes(t.classification)) {
            await recordIndicators(db, a.client_id, inserted.id, `${hit.title ?? ""}\n${hit.snippet ?? ""}`, ownValues(byClient.get(a.client_id) ?? []));
          }
          newHits++;
        }
        await db.from("scans").update({ status: res.skipped ? "skipped" : "ok", hits_found: newHits, error: res.skipped ?? null, finished_at: new Date().toISOString() }).eq("id", scan!.id);
        summary.push({ asset: `${a.type}:${a.value}`, scanner: s.name, status: res.skipped ? "skipped" : "ok", hits: newHits, note: res.skipped });
      } catch (e) {
        await db.from("scans").update({ status: "error", error: (e as Error).message, finished_at: new Date().toISOString() }).eq("id", scan!.id);
        summary.push({ asset: `${a.type}:${a.value}`, scanner: s.name, status: "error", hits: 0, note: (e as Error).message });
      }
    }
    if (due) await db.from("assets").update({ last_scanned_at: new Date().toISOString() }).eq("id", a.id);
  }
  // Backfill: image matches still waiting for review that have no saved copy yet (found before this existed).
  if (!opts.workerOnly && Date.now() - started < budgetMs) {
    let bq = db.from("alerts").select("id, client_id, raw, evidence").in("source", ["lens", "tineye", "yandex"]).eq("status", "new").neq("severity", "info").is("evidence->>match_image_path", null).limit(25);
    if (opts.clientId) bq = bq.eq("client_id", opts.clientId);
    const { data: pending } = await bq;
    for (const al of pending ?? []) {
      if (Date.now() - started > budgetMs) break;
      const raw = (al.raw ?? {}) as { thumbnail?: string; image?: string; image_url?: string };
      const shot = await captureMatchImage(al.client_id, al.id, [raw.thumbnail, raw.image, raw.image_url]);
      await db.from("alerts").update({ evidence: { ...(al.evidence as object ?? {}), ...(shot ?? { match_image_failed_at: new Date().toISOString() }) } }).eq("id", al.id);
    }
  }
  return summary;
}

async function storeLeak(a: Asset, hit: Hit) {
  const db = supabaseAdmin();
  const raw = hit.raw as { name: string; breach_date: string; data_classes: string[] };
  await db.from("leak_matches").upsert({ client_id: a.client_id, asset_id: a.id, breach_name: raw.name, breach_date: raw.breach_date, data_classes: raw.data_classes }, { onConflict: "client_id,asset_id,breach_name", ignoreDuplicates: true });
}

// Rechecks: for filed cases past recheck_at, fetch the URL and see whether it still resolves with the same content.
export async function runRechecks() {
  const db = supabaseAdmin();
  const { data: due } = await db.from("cases").select("id, client_id, alert_id, instrument, deadline_at, alerts(url, evidence, source, raw)").in("status", ["filed", "escalated"]).lte("recheck_at", new Date().toISOString());
  const out: { case: string; result: string }[] = [];
  for (const c of due ?? []) {
    const alert = c.alerts as unknown as { url?: string; evidence?: { html_sha256?: string }; source?: string; raw?: { platform?: string } } | null;
    const url = alert?.url;
    let result = "unknown";
    if (alert?.source === "tip") {
      // Reported through the public form, usually inside a closed app. Goodname cannot see it; a person has to check.
      result = "manual: ask the person who reported it, or check from a member account";
    } else if (url) {
      try {
        const r = await safeFetch(url, { timeoutMs: 15000, maxBytes: 3_000_000 });
        if (r.status === 404 || r.status === 410) result = "gone";
        else {
          const html = r.body.toString("utf8");
          const sha = createHash("sha256").update(html).digest("hex");
          result = sha === alert?.evidence?.html_sha256 ? "unchanged" : "changed";
        }
      } catch { result = "unreachable"; }
    }
    const next = new Date(Date.now() + 5 * 86400e3).toISOString();
    const missed = c.instrument === "take_it_down" && c.deadline_at && Date.now() > new Date(c.deadline_at).getTime() && result !== "gone";
    if (result === "gone") await db.from("cases").update({ status: "removed", resolved_at: new Date().toISOString() }).eq("id", c.id);
    else if (missed) {
      // Past the 48-hour TAKE IT DOWN window and still up. Log it once and escalate; this record is what an FTC complaint needs.
      const { count } = await db.from("case_events").select("id", { count: "exact", head: true }).eq("case_id", c.id).eq("kind", "deadline_missed");
      if (!count) await db.from("case_events").insert({ case_id: c.id, kind: "deadline_missed", note: `Still online after the 48-hour TAKE IT DOWN deadline (${new Date(c.deadline_at!).toISOString().slice(0, 16)} UTC).` });
      await db.from("cases").update({ status: "escalated", recheck_at: new Date(Date.now() + 86400e3).toISOString() }).eq("id", c.id);
    }
    else await db.from("cases").update({ recheck_at: next }).eq("id", c.id);
    await db.from("case_events").insert({ case_id: c.id, kind: "recheck", note: `Recheck result: ${result}` });
    out.push({ case: c.id, result: missed ? `${result}, TAKE IT DOWN deadline missed` : result });
  }
  const purged = await purgeExpiredIndicators(db);
  if (purged) out.push({ case: "-", result: `purged ${purged} expired indicators` });
  return out;
}
