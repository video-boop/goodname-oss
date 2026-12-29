import { currentContext } from "@/lib/data";
import { setLeakStatus } from "@/lib/actions";

export const dynamic = "force-dynamic";

export default async function Leaks() {
  const { db, client } = await currentContext();
  const [{ data: leaks }, { data: ids }] = await Promise.all([
    db.from("leak_matches").select("*, assets(value, type)").eq("client_id", client!.id).order("seen_at", { ascending: false }),
    db.from("assets").select("type").eq("client_id", client!.id).in("type", ["email", "phone", "handle"]).eq("active", true),
  ]);
  const mask = (v: string) => v.replace(/^(.{2})(.*)(@.*)$/, (_, a, b, c) => a + "*".repeat(Math.min(b.length, 6)) + c);
  const newest = (leaks ?? []).filter((l) => l.status === "new").length;
  return (
    <>
      <h2>Breaches and leaked credentials</h2>
      <p className="sub">Checks each monitored email against known data breaches (Have I Been Pwned). Early warning only: nothing can be removed from a breach dump. Rotate the password, turn on 2FA, mark it handled. Live dark web forum and stealer-log monitoring is not included yet.</p>
      <div className="grid g4">
        <div className="tile"><div className="k">Identifiers watched</div><div className="v">{ids?.length ?? 0}</div><div className="d">emails, phones, handles</div></div>
        <div className="tile"><div className="k">Breach matches</div><div className="v">{leaks?.length ?? 0}</div></div>
        <div className="tile"><div className="k">Unhandled</div><div className="v" style={{ color: newest ? "var(--warn)" : "var(--ok)" }}>{newest}</div></div>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="tw"><table><thead><tr><th>Seen</th><th>Identifier</th><th>Breach</th><th>Exposed</th><th>Status</th></tr></thead><tbody>
          {(leaks ?? []).map((l) => { const a = l.assets as unknown as { value: string } | null; return (
            <tr key={l.id}><td>{new Date(l.seen_at).toLocaleDateString()}</td><td className="mono">{a ? mask(a.value) : ""}</td><td>{l.breach_name}{l.breach_date ? ` (${l.breach_date})` : ""}</td><td>{(l.data_classes ?? []).join(", ")}</td>
              <td>{l.status === "new" ? <div className="actions" style={{ marginTop: 0 }}><form action={setLeakStatus.bind(null, l.id, "rotated")}><button className="btn">Rotated</button></form><form action={setLeakStatus.bind(null, l.id, "no_action")}><button className="btn ghost">No action</button></form></div> : <span className={`pill ${l.status === "rotated" ? "ok" : ""}`}>{l.status}</span>}</td></tr>
          ); })}
          {!leaks?.length && <tr><td colSpan={5} className="empty">No matches. Add an email asset and set HIBP_API_KEY to start.</td></tr>}
        </tbody></table></div>
      </div>
    </>
  );
}
