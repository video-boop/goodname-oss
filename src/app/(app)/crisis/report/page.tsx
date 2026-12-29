import { currentContext } from "@/lib/data";
import { buildCaseReport } from "@/lib/crisis-report";
import { ReportView } from "@/components/crisis/report-view";
import type { BoardState } from "@/lib/crisis";

export const dynamic = "force-dynamic";

export default async function CrisisReport() {
  const { db, client } = await currentContext();
  // RLS: this read only succeeds for a client in the operator's agency.
  const { data: full } = await db.from("clients").select("id, name, settings").eq("id", client!.id).single();
  const board = (full?.settings as { crisis_board?: BoardState } | null)?.crisis_board;
  if (!full || !board) return <div className="empty">No case yet. The report fills in as the client works through the board.</div>;
  const r = await buildCaseReport(full.id, full.name, board);
  return <ReportView r={r} backHref="/crisis" />;
}
