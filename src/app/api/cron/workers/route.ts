import { NextResponse } from "next/server";
import { bearerOk } from "@/lib/cron-auth";
import { runDueScans } from "@/lib/pipeline";
import { notifyEscalations } from "@/lib/escalations";

// Every 10 minutes: read in finished goodname-workers results (certificate watch, Maigret, OpenOSINT, broker runs)
// so they reach the queue quickly, and emails the operator about new escalations. Runs no paid scanners.
export const maxDuration = 120;
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!bearerOk(req.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Escalations first, so a slow scan run can't delay the operator email (ESCALATION_POLICY.md).
  const escalations = await notifyEscalations().catch((e) => ({ sent: 0, skipped: `error: ${e instanceof Error ? e.message : e}` }));
  const summary = await runDueScans({ workerOnly: true, budgetMs: 85_000 });
  return NextResponse.json({ ran: summary.length, summary, escalations });
}
