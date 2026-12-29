import type { Metadata } from "next";
import { headers } from "next/headers";
import { clientForBoardToken } from "@/lib/crisis-client";
import { CrisisBoard } from "@/components/crisis/board";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your crisis board", robots: { index: false, follow: false } };

export default async function BoardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = await clientForBoardToken(token);
  if (!c) return <div className="gpage"><div className="gq"><h1>Link not found</h1><p>This board link isn&apos;t valid anymore. Ask your team to send you a new one.</p></div></div>;
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const reportLink = c.settings.report_token ? `${base}/report/${c.settings.report_token}` : null;
  const warnPost = `Heads up: there are fake accounts using my name and photos. I will never message you asking for money, gift cards, or crypto. If one contacts you, please don't reply.${reportLink ? ` Report it here and send a screenshot: ${reportLink}` : " Report it in the app and let me know."}`;
  return (
    <div className="gpage">
      <div className="gbrand"><span className="gbrand-mark" aria-hidden="true">G</span>{c.productName}{c.agencyName ? `, from ${c.agencyName}` : ""}</div>
      <CrisisBoard token={token} clientName={c.name} from={c.agencyName ?? c.productName} board={c.board} reportLink={reportLink} warnPost={warnPost} />
    </div>
  );
}
