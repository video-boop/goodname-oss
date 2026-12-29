import Link from "next/link";
import { headers } from "next/headers";
import { currentContext } from "@/lib/data";
import { issueBoardLink } from "@/lib/crisis-operator";
import { QUESTIONS, progress, type BoardState } from "@/lib/crisis";
import { CopyBox } from "@/components/copy-box";

export const dynamic = "force-dynamic";

// Operator view of the client's crisis board. The client works the board through a private link;
// this page is where the operator issues that link and follows along.
export default async function CrisisOps() {
  const { db, client } = await currentContext();
  const { data: full } = await db.from("clients").select("id, name, settings, crisis_mode_until").eq("id", client!.id).single();
  const settings = (full?.settings ?? {}) as { crisis_token?: string; crisis_board?: BoardState };
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const link = settings.crisis_token ? `${base}/board/${settings.crisis_token}` : null;
  const board = settings.crisis_board;
  const p = board ? progress(board) : null;
  const first = (full?.name ?? "").split(/\s+/)[0];
  const message = link ? `Hi ${first}, here's your private page for getting this handled. It walks you through it one step at a time, and your answers go straight to me. Don't share the link: ${link}` : "";

  return (
    <>
      <h2>Crisis board</h2>
      <p className="sub">The client-facing side of crisis mode. {full?.name} works through a short interview and a board of steps on a private link, with no login. What they enter becomes assets, evidence, and a case report here.</p>

      <div className="grid g2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h3>1. Send {first} the board</h3>
          {link ? (
            <>
              <CopyBox text={link} label="Copy link" />
              <p className="sub" style={{ margin: "10px 0" }}>Text message to send:</p>
              <CopyBox text={message} label="Copy message" multiline />
              <form action={issueBoardLink.bind(null, client!.id)} style={{ marginTop: 10 }}><button className="btn ghost">Replace link (cuts off the old one)</button></form>
            </>
          ) : (
            <form action={issueBoardLink.bind(null, client!.id)}><p className="sub">No link yet. The link is private: it opens {first}&apos;s case details, so send it only to {first}.</p><button className="btn primary">Create private board link</button></form>
          )}
        </div>
        <div className="card">
          <h3>2. Follow along</h3>
          {p && board ? (
            <>
              <div className="tile" style={{ border: 0, padding: 0 }}><div className="k">Progress</div><div className="v">{p.done} / {p.total}</div><div className="d">steps done · started {new Date(board.started_at).toLocaleDateString()}</div></div>
              <div className="actions"><Link className="btn primary" href="/crisis/report">Open case report</Link><Link className="btn" href="/queue">Review queue</Link><Link className="btn" href="/assets">Assets added</Link></div>
            </>
          ) : <div className="empty">{first} hasn&apos;t started the board yet.</div>}
        </div>
      </div>

      {p && board && (
        <div className="grid g2">
          <div className="card">
            <h3>Stops</h3>
            {p.stops.map((s, i) => (
              <div className="row" key={s.stop.id}>
                <div className={`stripe ${s.complete ? "" : s.urgent ? "action" : i === p.current ? "watch" : ""}`} />
                <div className="body">
                  <div className="t">{i + 1}. {s.stop.name}: {s.stop.title}</div>
                  <div className="m">{s.done} of {s.total} done{s.urgent ? " · has do-first steps open" : ""}</div>
                  <div className="meta">{s.items.map((it) => <span key={it.id} className={`pill ${board.done[it.id] ? "ok" : ""}`}>{board.done[it.id] ? "✓ " : ""}{it.label.length > 34 ? it.label.slice(0, 33) + "…" : it.label}</span>)}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="card">
            <h3>Interview answers</h3>
            <table><tbody>{QUESTIONS.map((q) => <tr key={q.id}><td>{q.ask}</td><td><span className={`pill ${board.answers[q.id] === "yes" ? "action" : ""}`}>{board.answers[q.id] ?? "-"}</span></td></tr>)}</tbody></table>
            {(board.checks ?? []).length > 0 && (
              <>
                <h3 style={{ marginTop: 16 }}>Scammer images checked</h3>
                {(board.checks ?? []).map((c) => <div className="reason" key={c.path}><b>{c.name}</b>: {c.summary}</div>)}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
