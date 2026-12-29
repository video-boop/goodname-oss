import { NextResponse } from "next/server";
import { bearerOk } from "@/lib/cron-auth";
import { runDueScans } from "@/lib/pipeline";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

function authorized(req: Request) {
  const h = req.headers.get("authorization");
  return bearerOk(h);
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const u = new URL(req.url);
  const summary = await runDueScans({ force: u.searchParams.get("force") === "1", clientId: u.searchParams.get("client") ?? undefined });
  return NextResponse.json({ ran: summary.length, summary });
}
