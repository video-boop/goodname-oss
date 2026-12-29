import type { Metadata } from "next";
import { clientForBoardToken } from "@/lib/crisis-client";
import { buildCaseReport } from "@/lib/crisis-report";
import { ReportView } from "@/components/crisis/report-view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Case report", robots: { index: false, follow: false } };

export default async function BoardReport({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = await clientForBoardToken(token);
  if (!c || !c.board) return <div className="gpage"><div className="gq"><h1>No case yet</h1><p>Start the board first; the report fills in as you go.</p></div></div>;
  const r = await buildCaseReport(c.id, c.name, c.board);
  return <div className="gpage"><ReportView r={r} backHref={`/board/${token}`} /></div>;
}
