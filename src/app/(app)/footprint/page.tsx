import { currentContext } from "@/lib/data";
import { latestFootprint } from "@/lib/footprint";
import { runFootprintOperator } from "@/lib/footprint-actions";
import { FootprintView } from "@/components/footprint/view";
import { RunFootprint } from "@/components/footprint/run-button";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function Footprint() {
  const { client } = await currentContext();
  const reports = await latestFootprint(client!.id, 6);
  const [latest, ...older] = reports;
  return (
    <>
      <h2>Footprint report</h2>
      <p className="sub">Runs every scanner for {client!.name}, then sums up everything Goodname knows is out there: fake profiles, people-search listings, breaches, accounts, photos, mentions, and website gaps, with the first things to do. The client sees a simpler version on their board.</p>
      <RunFootprint run={runFootprintOperator.bind(null, client!.id)} label={latest ? "Run a new report" : "Run the first report"} />
      {latest ? <div className="card" style={{ marginTop: 14 }}><FootprintView r={latest} /></div> : <div className="empty" style={{ marginTop: 14 }}>No report yet.</div>}
      {older.length > 0 && (
        <div className="card" style={{ marginTop: 14 }}><h3>Earlier reports</h3>
          <table><tbody>{older.map((o) => <tr key={o.id}><td>{new Date(o.created_at).toLocaleDateString()}</td><td><span className={`pill ${o.level === "high" ? "action" : o.level === "medium" ? "watch" : "ok"}`}>{o.level}</span></td><td>{o.data.sections.map((s) => `${s.count} ${s.key.replace("_", " ")}`).join(" · ")}</td></tr>)}</tbody></table>
        </div>
      )}
    </>
  );
}
