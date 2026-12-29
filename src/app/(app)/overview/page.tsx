import Link from "next/link";
import { currentContext } from "@/lib/data";
import { todayData } from "@/lib/today";

export const dynamic = "force-dynamic";

// The operator's home: what needs a decision today, one line per client, then the last 30 days.
export default async function Today() {
  const { db, clients } = await currentContext();
  const t = await todayData(db);
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const max = Math.max(4, ...t.perDay.map((p) => p.n));
  const fmt = (iso: string | null) => iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";

  return (
    <>
      <div className="phead">
        <div>
          <h2>{today}</h2>
          <p className="sub">{t.todo.length ? `${t.todo.length} thing${t.todo.length === 1 ? "" : "s"} need${t.todo.length === 1 ? "s" : ""} you.` : "Nothing needs a decision right now."} {clients.length} client{clients.length === 1 ? "" : "s"}, {t.stats.scans} scans in the last 30 days{t.stats.errors ? `, ${t.stats.errors} errors` : ""}.</p>
        </div>
        <Link className="btn primary" href="/clients/new">Add client</Link>
      </div>

      <section className="psec">
        <h3>Needs a decision</h3>
        {t.todo.length === 0 ? <div className="empty">All clear. New findings show up here after the next scan.</div> : (
          <div className="card list">
            {t.todo.map((x, i) => (
              <Link key={i} className="lrow" href={`/go?c=${x.clientId}&to=${encodeURIComponent(x.to)}`}>
                <span className={`dot ${x.tone}`} aria-hidden="true" />
                <span className="lbody"><span className="t">{x.title}</span><span className="m">{x.sub}</span></span>
                <span className="lwho">{x.who}</span>
                <span className="lact">{x.action}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="psec">
        <h3>Clients</h3>
        <div className="card tw" style={{ padding: 0 }}>
          <table className="ptable"><thead><tr><th>Client</th><th>Status</th><th>Board</th><th>To review</th><th>Open cases</th><th>Last scan</th></tr></thead><tbody>
            {t.lines.map((c) => (
              <tr key={c.id}>
                <td><Link href={`/go?c=${c.id}&to=/client`} className="plain"><b>{c.name}</b></Link></td>
                <td><span className={`pill ${c.status === "crisis" ? "action" : "ok"}`}>{c.statusText}</span></td>
                <td>{c.boardPct === null ? <span className="muted">{c.board}</span> : <span className="meter"><span className="bar"><span className="ok" style={{ width: `${c.boardPct}%` }} /></span>{c.board}</span>}</td>
                <td>{c.review || <span className="muted">0</span>}</td>
                <td>{c.cases || <span className="muted">0</span>}</td>
                <td className="muted">{fmt(c.last) || "never"}</td>
              </tr>
            ))}
            {t.lines.length === 0 && <tr><td colSpan={6} className="empty">No clients yet.</td></tr>}
          </tbody></table>
        </div>
      </section>

      <section className="psec">
        <h3>Last 30 days</h3>
        <div className="card strip">
          <div className="spark">
            <div className="k">Findings per day</div>
            <div className="bars" role="img" aria-label={`Findings per day for the last 30 days, ${t.perDay.reduce((n, p) => n + p.n, 0)} in all`}>
              {t.perDay.map((p) => <span key={p.d} className={p.action ? "act" : ""} style={{ height: `${Math.max(2, (p.n / max) * 40)}px` }} title={`${p.d}: ${p.n}`} />)}
            </div>
          </div>
          <div className="vline" aria-hidden="true" />
          <div className="nums">
            <div><b>{t.stats.fakesRemoved}</b> fake profiles taken down</div>
            <div><b>{t.stats.listingsRemoved}</b> listings removed</div>
            <div><b>{t.stats.medianDays === null ? "–" : t.stats.medianDays.toFixed(0)}</b> days, typical removal</div>
            <div><b>{t.stats.scans}</b> scans{t.stats.skipped ? `, ${t.stats.skipped} skipped` : ""}</div>
          </div>
        </div>
      </section>
    </>
  );
}
