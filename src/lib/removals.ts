import { supabaseAdmin } from "./supabase/admin";
import { RECHECK_DAYS, type Listing } from "./listings";
import type { BoardState } from "./crisis";
import { normProfile } from "./crisis";
import { US_STATES, stateFrom, cityFrom } from "./us-states";

// Automated broker removal through goodname-workers (an optional broker worker, which may be built on
// auto-identity-remove). Goodname queues a job with the client's profile; the worker searches each people-search
// site, fills the opt-out form, and (for broker_remove) submits it. Results come back as one row per broker
// and land in broker_listings through ingestBrokerJobs(), which the hourly scan calls.
//
// A removal sends the client's name, address and email to each broker's opt-out form, so it runs only when
// an operator has recorded the client's consent, state and zip on the Brokers page (clients.settings.removal).

export type RemovalSettings = { state?: string; zip?: string; consent_at?: string | null; consent_by?: string | null };
export type BrokerJobRow = { name: string; host: string | null; status: string; detail: string };
export type BrokerJob = {
  id: string; kind: "broker_scan" | "broker_remove"; status: string; error: string | null; created_at: string; finished_at: string | null;
  result: { seconds?: number; counts?: Record<string, number>; brokers?: BrokerJobRow[] } | null;
};

// What an engine result says about the listing. Only two results are evidence about the listing itself:
// notFound (the broker's own search came back empty) and a submitted opt-out. "preview" means only that the
// opt-out form loaded and could be filled; most brokers' forms don't search first, so it says nothing about
// whether the client is listed. Everything else becomes a note for a person, never a status.
const ENGINE_STATUSES: Record<string, Listing["status"] | null> = {
  notFound: "not_found",
  success: "requested",
  pending_confirm: "requested",
};
const NOTE_PREFIX: Record<string, string> = {
  preview: "Opt-out form loads and fills (dry run)", captcha_failed: "CAPTCHA needs a person", manual: "Needs a person",
  error: "Couldn't check", unverified: "Submitted, no confirmation seen",
};

export async function removalSettings(clientId: string): Promise<RemovalSettings> {
  const { data } = await supabaseAdmin().from("clients").select("settings").eq("id", clientId).single();
  return ((data?.settings as { removal?: RemovalSettings } | null)?.removal) ?? {};
}

export async function saveRemovalSettings(clientId: string, patch: RemovalSettings) {
  const db = supabaseAdmin();
  const { data } = await db.from("clients").select("settings").eq("id", clientId).single();
  const settings = (data?.settings as Record<string, unknown>) ?? {};
  const prev = (settings.removal as RemovalSettings) ?? {};
  await db.from("clients").update({ settings: { ...settings, removal: { ...prev, ...patch } } }).eq("id", clientId);
}

// What the worker needs about the client, from the board profile plus the removal settings.
export async function personFor(clientId: string): Promise<{ ok: true; person: Record<string, unknown> } | { ok: false; error: string }> {
  const db = supabaseAdmin();
  const { data: client } = await db.from("clients").select("name, settings").eq("id", clientId).single();
  if (!client) return { ok: false, error: "no client" };
  const settings = client.settings as { crisis_board?: BoardState; removal?: RemovalSettings } | null;
  const p = settings?.crisis_board?.profile ? normProfile(settings.crisis_board.profile) : null;
  const r = settings?.removal ?? {};
  const words = (p?.name || client.name).trim().split(/\s+/);
  if (words.length < 2) return { ok: false, error: "The profile needs a first and last name." };
  if (!p?.city) return { ok: false, error: "The profile needs a city (the board's profile step)." };
  const state = (r.state || stateFrom(p?.city) || "").toUpperCase();
  if (!US_STATES[state] || !r.zip) return { ok: false, error: "Add the client's state and zip first." };
  if (!r.consent_at) return { ok: false, error: "Record the client's consent first." };
  const email = p.emails.find(Boolean);
  if (!email) return { ok: false, error: "The profile needs an email address; brokers send confirmations there." };
  const aliases = (p.other_names ?? "").split(/[\n,;]/).map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 2).slice(0, 10);
  return {
    ok: true,
    // Profiles hold "City, State"; the forms want the city alone.
    person: { firstName: words[0], lastName: words[words.length - 1], aliases, city: cityFrom(p.city), state, zip: r.zip, email, phone: p.phones.find(Boolean) ?? "", country: "US" },
  };
}

export async function queueBrokerJob(clientId: string, kind: "broker_scan" | "broker_remove"): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const db = supabaseAdmin();
  const { data: open } = await db.from("worker_jobs").select("id").eq("client_id", clientId).in("kind", ["broker_scan", "broker_remove"]).in("status", ["queued", "running"]).limit(1);
  if (open?.length) return { ok: false, error: "A broker run is already queued or running for this client." };
  const who = await personFor(clientId);
  if (!who.ok) return who;
  const { data, error } = await db.from("worker_jobs").insert({ kind, client_id: clientId, payload: { person: who.person } }).select("id").single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: data.id };
}

export async function brokerJobsFor(clientId: string, limit = 5): Promise<BrokerJob[]> {
  const { data } = await supabaseAdmin().from("worker_jobs").select("id, kind, status, error, created_at, finished_at, result")
    .eq("client_id", clientId).in("kind", ["broker_scan", "broker_remove"]).order("created_at", { ascending: false }).limit(limit);
  return (data ?? []) as BrokerJob[];
}

// Finished broker jobs -> broker_listings. Never downgrades a removed or requested listing because a later scan
// couldn't tell; a listing seen again after removal becomes "reappeared". Returns how many listings changed.
export async function ingestBrokerJobs(): Promise<number> {
  const db = supabaseAdmin();
  const { data: jobs } = await db.from("worker_jobs").select("id, kind, client_id, result, status").in("kind", ["broker_scan", "broker_remove"]).in("status", ["done", "failed", "needs_human"]).limit(20);
  if (!jobs?.length) return 0;
  const { data: brokers } = await db.from("data_brokers").select("domain, other_domains");
  const domainOf = new Map<string, string>();
  for (const b of brokers ?? []) { domainOf.set(b.domain, b.domain); for (const d of (b.other_domains as string[]) ?? []) domainOf.set(d, b.domain); }
  let changed = 0;

  for (const job of jobs) {
    const rows = ((job.result as BrokerJob["result"])?.brokers ?? []) as BrokerJobRow[];
    if (job.client_id && rows.length) {
      const { data: existing } = await db.from("broker_listings").select("*").eq("client_id", job.client_id);
      const have = new Map((existing ?? []).map((l) => [l.broker_domain, l as Listing]));
      const now = new Date().toISOString();
      for (const r of rows) {
        const domain = r.host ? domainOf.get(r.host.replace(/^www\./, "")) : null;
        if (!domain) continue;
        const cur = have.get(domain);
        const next = ENGINE_STATUSES[r.status] ?? null;
        const note = NOTE_PREFIX[r.status] ? `${NOTE_PREFIX[r.status]}: ${r.detail}`.slice(0, 500) : null;
        const patch: Record<string, unknown> = { client_id: job.client_id, broker_domain: domain, updated_at: now };
        if (next === "not_found") {
          if (cur && ["requested", "removed"].includes(cur.status)) continue;  // the removal is what made it clear; the recheck handles that
          patch.status = "not_found"; patch.recheck_at = null;
        } else if (next === "requested") {
          if (cur?.status === "removed") continue;
          patch.status = "requested"; patch.requested_at = now; patch.recheck_at = new Date(Date.now() + RECHECK_DAYS * 86400e3).toISOString();
          patch.note = r.status === "pending_confirm" ? "Sent. The broker emailed a confirmation link to the client; it must be clicked." : "Sent by the removal worker.";
        } else if (note) {
          if (cur?.status === "removed" || cur?.status === "requested") continue;   // keep the removal note
          patch.note = note;
          if (cur) patch.updated_at = cur.updated_at;   // a note isn't a check; keep the finder's rotation order
        } else continue;
        const { error } = await db.from("broker_listings").upsert(patch, { onConflict: "client_id,broker_domain" });
        if (!error) changed++;
      }
    }
    await db.from("worker_jobs").update({ status: "ingested" }).eq("id", job.id);
  }
  return changed;
}
