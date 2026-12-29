import type { Metadata } from "next";
import { clientForBoardToken } from "@/lib/crisis-client";
import { latestFootprint } from "@/lib/footprint";
import { runFootprintBoard } from "@/lib/footprint-actions";
import { FootprintView } from "@/components/footprint/view";
import { RunFootprint } from "@/components/footprint/run-button";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const metadata: Metadata = { title: "Your footprint report", robots: { index: false, follow: false } };

export default async function BoardFootprint({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = await clientForBoardToken(token);
  if (!c) return <div className="gpage"><div className="gq"><h1>Link not found</h1><p>Ask your team for a new link.</p></div></div>;
  const [latest] = await latestFootprint(c.id);
  return (
    <div className="gpage"><div className="gwrap">
      <a className="glink" href={`/board/${token}`}>← Back to your board</a>
      <div className="gq-k" style={{ marginTop: 12 }}>Your footprint report</div>
      <h1 className="fp-h1">What&apos;s out there about you</h1>
      <p className="gfoot" style={{ marginTop: 0 }}>We search the web, people-search sites, data breaches, other sites using your username or email, and copies of your photos, then sum it up here.</p>
      <RunFootprint run={runFootprintBoard.bind(null, token)} label={latest ? "Update my report" : "Run my report"} className="gbtn primary" />
      {latest ? <div className="gpanel" style={{ marginTop: 16 }}><FootprintView r={latest} simple /></div> : null}
    </div></div>
  );
}
