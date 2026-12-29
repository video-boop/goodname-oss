import type { Metadata } from "next";
import { clientForToken } from "@/lib/report-client";
import { PLATFORMS } from "@/lib/platforms";
import { ReportForm } from "@/components/report-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Report a fake account", robots: { index: false, follow: false } };

export default async function ReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = await clientForToken(token);
  if (!client) {
    return <div className="rpage"><div className="rcard"><h1>Link not found</h1><p className="sub">This report link isn&apos;t valid. Please check the address you were given.</p></div></div>;
  }
  const agency = client.agencies as unknown as { name?: string; brand?: { product_name?: string } } | null;
  return (
    <div className="rpage">
      <div className="rcard">
        <div className="rbrand">{agency?.brand?.product_name ?? "Goodname"} · on behalf of {client.name}</div>
        <h1>Report a fake account using {client.name}&apos;s name or photos</h1>
        <p className="sub">
          If you matched with, were messaged by, or came across a profile pretending to be {client.name}, on a dating app, social media, text, or anywhere else, tell us here. Screenshots help the most.
        </p>
        <div className="rnote">
          <b>{client.name} will never ask you for money, gift cards, crypto, or banking details.</b> If someone using their name has, stop replying and don&apos;t send anything.
        </div>
        <ReportForm token={token} clientName={client.name} platforms={PLATFORMS.map((p) => ({ key: p.key, label: p.label }))} />
        <p className="rfoot">Reports go privately to {client.name}&apos;s team. Your contact details are optional and only used to follow up on this report.</p>
      </div>
    </div>
  );
}
