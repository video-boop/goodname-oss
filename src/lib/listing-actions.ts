"use server";
import { revalidatePath } from "next/cache";
import { requireOperator } from "./operator";
import { clientForBoardToken } from "./crisis-client";
import { findListings, listingsFor, setListing, type Listing } from "./listings";
import { queueBrokerJob, saveRemovalSettings } from "./removals";
import { US_STATES } from "./us-states";

const STATUSES = new Set<Listing["status"]>(["unchecked", "not_found", "possible", "found", "requested", "removed", "reappeared"]);

async function operatorClient(clientId: string) {
  const { db } = await requireOperator({ write: true });
  const { data: c } = await db.from("clients").select("id").eq("id", clientId).maybeSingle();
  if (!c) throw new Error("Client not found");
}

// Operator: search the people-search sites for this client now.
export async function findListingsOperator(clientId: string) {
  await operatorClient(clientId);
  const r = await findListings(clientId);
  revalidatePath("/brokers"); revalidatePath("/client");
  return r;
}

export async function setListingOperator(clientId: string, domain: string, form: FormData) {
  await operatorClient(clientId);
  const status = String(form.get("status") ?? "");
  const url = form.get("listing_url"); const note = form.get("note");
  await setListing(clientId, domain, {
    ...(STATUSES.has(status as Listing["status"]) ? { status: status as Listing["status"] } : {}),
    ...(url !== null ? { listing_url: String(url).trim().slice(0, 500) || null } : {}),
    ...(note !== null ? { note: String(note).trim().slice(0, 500) || null } : {}),
  });
  revalidatePath("/brokers"); revalidatePath("/client");
}

// Client, from the board: what's found, and "I sent the request".
export async function boardListings(token: string) {
  const c = await clientForBoardToken(token);
  if (!c) return [];
  return (await listingsFor(c.id)).filter((r) => r.listing && ["found", "reappeared", "requested", "removed"].includes(r.listing.status));
}

export async function boardFindListings(token: string) {
  const c = await clientForBoardToken(token);
  if (!c) return { ok: false as const, error: "This board link isn't valid anymore." };
  const last = (c.settings as { broker_scan_at?: string }).broker_scan_at;
  if (last && Date.now() - Date.parse(last) < 20 * 3600e3) return { ok: false as const, error: "We checked within the last day. Try again tomorrow." };
  const r = await findListings(c.id);
  revalidatePath(`/board/${token}`);
  return { ok: true as const, ...r };
}

export async function boardMarkRequested(token: string, domain: string) {
  const c = await clientForBoardToken(token);
  if (!c) return;
  await setListing(c.id, domain, { status: "requested" });
  revalidatePath(`/board/${token}`);
}

// Automated removal through the broker worker (see removals.ts).
export async function saveRemovalOperator(clientId: string, form: FormData) {
  const { user } = await requireOperator({ write: true });
  await operatorClient(clientId);
  const raw = String(form.get("state") ?? "").trim().toUpperCase().slice(0, 2);
  const state = US_STATES[raw] ? raw : "";
  const zip = String(form.get("zip") ?? "").trim().slice(0, 10);
  const consent = form.get("consent") === "on";
  await saveRemovalSettings(clientId, {
    ...(state ? { state } : {}), ...(zip ? { zip } : {}),
    ...(consent ? { consent_at: new Date().toISOString(), consent_by: user.email ?? null } : {}),
  });
  revalidatePath("/brokers");
}

export async function queueBrokerJobOperator(clientId: string, kind: "broker_scan" | "broker_remove") {
  await operatorClient(clientId);
  const r = await queueBrokerJob(clientId, kind);
  revalidatePath("/brokers");
  return r;
}
