import type { Asset } from "./types";
import { supabaseAdmin } from "../supabase/admin";

// Shared plumbing for scanners whose work runs on optional goodname-workers. A scanner never waits:
//   - a finished job for this asset and kind -> return its result and mark it ingested;
//   - a queued or running one -> skip ("waiting on the worker");
//   - nothing within `everyMs` -> queue a new job with `payload`.
// pipeline.ts runs these scanners again as soon as a result is ready (WORKER_SCANNERS), so results land within
// about an hour of the worker finishing.

export type WorkerOutcome<T> = { result: T } | { skipped: string };

// everyMs null: never queue from here (something else schedules the jobs); only read results.
export async function workerJob<T>(asset: Asset, kind: string, payload: Record<string, unknown>, everyMs: number | null): Promise<WorkerOutcome<T>> {
  const db = supabaseAdmin();
  const { data: jobs } = await db.from("worker_jobs").select("id, status, result, error, created_at")
    .eq("asset_id", asset.id).eq("kind", kind).order("created_at", { ascending: false }).limit(5);
  const finished = (jobs ?? []).find((j) => ["done", "failed", "needs_human"].includes(j.status));
  const pending = (jobs ?? []).find((j) => ["queued", "running"].includes(j.status));

  if (finished) {
    await db.from("worker_jobs").update({ status: "ingested" }).eq("id", finished.id);
    if (finished.status !== "done") return { skipped: `worker: ${finished.error ?? finished.status}` };
    return { result: finished.result as T };
  }
  if (pending) return { skipped: `waiting on the worker (${pending.status})` };
  if (everyMs === null) return { skipped: "no result waiting" };
  const last = jobs?.[0];
  if (last && Date.now() - new Date(last.created_at).getTime() < everyMs) return { skipped: "checked recently" };

  const { error } = await db.from("worker_jobs").insert({ kind, client_id: asset.client_id, asset_id: asset.id, payload });
  if (error) throw error;
  return { skipped: "queued for the worker" };
}

// Scanner names whose results come from the worker; the pipeline runs them off-cadence when a result is waiting.
export const WORKER_SCANNERS = new Set(["maigret", "openosint", "ctwatch"]);
