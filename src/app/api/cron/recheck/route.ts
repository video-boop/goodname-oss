import { NextResponse } from "next/server";
import { bearerOk } from "@/lib/cron-auth";
import { runRechecks } from "@/lib/pipeline";
import { importBrokers, lastBrokerImport } from "@/lib/brokers";
import { clientsDueForListings, findListings } from "@/lib/listings";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const h = req.headers.get("authorization");
  if (!bearerOk(h)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const rechecks = await runRechecks();
  // Broker catalog: refresh from the California registry once a month.
  let brokers: unknown = "fresh";
  const last = await lastBrokerImport();
  if (!last || Date.now() - Date.parse(last) > 30 * 86400e3) brokers = await importBrokers().catch((e) => ({ error: String(e) }));
  // People-search listings: weekly per client (every 3 days in crisis), plus any recheck that came due.
  const listings: Record<string, unknown> = {};
  const started = Date.now();
  for (const id of await clientsDueForListings()) {
    if (Date.now() - started > 80_000) { listings.deferred = true; break; }
    listings[id] = await findListings(id).catch((e) => ({ error: String(e) }));
  }
  return NextResponse.json({ rechecks, brokers, listings });
}
