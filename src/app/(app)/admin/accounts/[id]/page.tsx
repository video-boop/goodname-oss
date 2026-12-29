import Link from "next/link";
import { notFound } from "next/navigation";
import { currentContext } from "@/lib/data";
import { isPlatformAdmin } from "@/lib/platform";
import { workspaceDetail } from "@/lib/admin-accounts";
import { rel } from "@/lib/admin-health";
import { setWorkspacePaused, saveWorkspaceControls, renameWorkspace, removeOperator, deleteWorkspace } from "@/lib/admin-account-actions";

export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<string, string> = {
  "alert.approve": "findings approved", "alert.dismiss": "findings dismissed", "case.file": "cases filed", "client.add": "clients added",
  "asset.add": "assets added", "listing.request": "removals requested", "brokers.import": "broker imports",
};

// One workspace, for the platform admin: is it alive, who is in it, how much is it doing, and the switches.
export default async function Account({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await currentContext();
  if (!(await isPlatformAdmin(user.email))) notFound();
  const { id } = await params;
  const w = await workspaceDetail(id);
  if (!w) notFound();
  const paused = !!w.ctrl.paused_at;
  const max = Math.max(4, ...w.perDay.map((p) => p.scans));
  const maxF = Math.max(4, ...w.perDay.map((p) => p.findings));
  const stale = w.clients.total > 0 && (!w.work.lastScan || Date.now() - Date.parse(w.work.lastScan) > 7 * 86400e3);
  const top = (o: Record<string, number>, n = 6) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);

  return (
    <>
      <div className="crumb"><Link href="/admin">Platform</Link> / <Link href="/admin/accounts">Accounts</Link> / {w.agency.name}</div>
      <div className="phead">
        <div>
          <h2>{w.agency.name}</h2>
          <p className="sub">
            {paused ? <b style={{ color: "var(--warn)" }}>Paused since {rel(w.ctrl.paused_at)}. </b> : stale ? <b style={{ color: "var(--crit)" }}>Quiet: no scans in a week. </b> : "Running. "}
            Since {new Date(w.agency.created_at).toLocaleDateString("en-US", { month: "long", year: "numeric" })}. {w.people.length} {w.people.length === 1 ? "person" : "people"}, {w.clients.total} client{w.clients.total === 1 ? "" : "s"}{w.clients.inCrisis ? `, ${w.clients.inCrisis} in crisis mode` : ""}. Last operator action {rel(w.work.lastActivity)}.
          </p>
        </div>
        <form action={setWorkspacePaused.bind(null, id, !paused)}><button className={`btn ${paused ? "primary" : ""}`}>{paused ? "Resume scanning" : "Pause scanning"}</button></form>
      </div>

      <div className="grid g4" style={{ marginBottom: 24 }}>
        <div className="card tile"><div className="k">To review</div><div className="v">{w.work.openAlerts}</div><div className="d">findings waiting on an operator</div></div>
        <div className="card tile"><div className="k">Open cases</div><div className="v">{w.work.openCases}</div><div className="d">{w.work.removed30} removed in 30 days</div></div>
        <div className="card tile"><div className="k">Scans, 30 days</div><div className="v">{w.work.scans30}</div><div className="d">{w.work.errors30 ? <span className="crit">{w.work.errors30} errors</span> : "no errors"}, last {rel(w.work.lastScan)}</div></div>
        <div className="card tile"><div className="k">Findings, 30 days</div><div className="v">{w.work.findings30}</div><div className="d">{w.work.action30} needing action</div></div>
      </div>

      <div className="card strip" style={{ marginBottom: 24 }}>
        <div className="spark">
          <div className="k">Scans per day</div>
          <div className="bars" role="img" aria-label={`Scans per day, ${w.work.scans30} in all`}>{w.perDay.map((p) => <span key={p.d} style={{ height: `${Math.max(2, (p.scans / max) * 40)}px` }} title={`${p.d}: ${p.scans}`} />)}</div>
        </div>
        <div className="vline" aria-hidden="true" />
        <div className="spark">
          <div className="k">Findings per day</div>
          <div className="bars" role="img" aria-label={`Findings per day, ${w.work.findings30} in all`}>{w.perDay.map((p) => <span key={p.d} className={p.action ? "act" : ""} style={{ height: `${Math.max(2, (p.findings / maxF) * 40)}px` }} title={`${p.d}: ${p.findings}`} />)}</div>
        </div>
        <div className="vline" aria-hidden="true" />
        <div className="nums">
          <div><b>{w.work.operatorActions30}</b> operator actions</div>
          {top(w.byAction, 3).map(([a, n]) => <div key={a}><b>{n}</b> {ACTION_LABEL[a] ?? a.replace(".", " ")}</div>)}
        </div>
      </div>

      <div className="grid g2" style={{ marginBottom: 24 }}>
        <div className="card">
          <h3>People</h3>
          <table><thead><tr><th>Who</th><th>Role</th><th>Last sign-in</th><th></th></tr></thead><tbody>
            {w.people.map((p) => (
              <tr key={p.userId}>
                <td>{p.name ?? p.email}<div className="src">{p.name ? p.email : `joined ${rel(p.joined)}`}</div></td>
                <td><span className="pill">{p.role}</span></td>
                <td className={!p.lastSignIn || Date.now() - Date.parse(p.lastSignIn) > 14 * 86400e3 ? "muted" : ""}>{rel(p.lastSignIn)}</td>
                <td>{p.role !== "owner" && <form action={removeOperator.bind(null, id, p.userId)}><button className="btn ghost">Remove</button></form>}</td>
              </tr>
            ))}
          </tbody></table>
        </div>
        <div className="card">
          <h3>What they watch</h3>
          <div className="meta" style={{ marginBottom: 10 }}>
            {Object.entries(w.clients.plans).map(([p, n]) => <span key={p} className={`pill ${p === "crisis" ? "action" : p === "paused" ? "" : "ok"}`}>{n} {p}</span>)}
            {w.clients.total === 0 && <span className="muted">No clients yet.</span>}
          </div>
          <table><tbody>
            {top(w.assetTypes).map(([t, n]) => <tr key={t}><td>{n} {t}{n === 1 ? "" : "s"} watched</td></tr>)}
            {top(w.byScanner).map(([s, n]) => <tr key={s}><td className="muted">{n} {s} scans in 30 days</td></tr>)}
            {top(w.jobKinds).map(([k, n]) => <tr key={k}><td className="muted">{n} {k.replace("_", " ")} worker jobs</td></tr>)}
          </tbody></table>
        </div>
      </div>

      <div className="grid g2">
        <div className="card">
          <h3>Platform controls</h3>
          <p className="sub" style={{ margin: "0 0 10px" }}>The workspace sees the effect (a limit message, no new findings while paused), never these settings.</p>
          <form action={saveWorkspaceControls.bind(null, id)} style={{ display: "grid", gap: 8 }}>
            <label>Client limit <span className="muted">(blank = no cap)</span></label>
            <input name="client_limit" type="number" min={0} defaultValue={w.ctrl.client_limit ?? ""} placeholder="no cap" style={{ maxWidth: 160 }} />
            <label>Admin note</label>
            <textarea name="note" rows={3} defaultValue={w.ctrl.note ?? ""} placeholder="Plan, contact, how they came in. Private to platform admins." />
            <div><button className="btn primary">Save</button>{w.ctrl.updated_at && <span className="muted" style={{ marginLeft: 10, fontSize: 13 }}>updated {rel(w.ctrl.updated_at)}</span>}</div>
          </form>
          <form action={renameWorkspace.bind(null, id)} style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <input name="name" defaultValue={w.agency.name} required style={{ flex: 1 }} />
            <button className="btn">Rename</button>
          </form>
        </div>
        <div className="card" style={{ borderColor: "var(--crit)" }}>
          <h3>Delete this workspace</h3>
          <p className="sub" style={{ margin: "0 0 10px" }}>Removes the workspace, its {w.clients.total} client{w.clients.total === 1 ? "" : "s"}, and every finding, case and evidence row with them. People keep their sign-in but land on the invite-only screen. This cannot be undone.</p>
          <form action={deleteWorkspace.bind(null, id)} style={{ display: "grid", gap: 8 }}>
            <input name="confirm" placeholder={`Type "${w.agency.name}" to confirm`} autoComplete="off" />
            <div><button className="btn" style={{ color: "var(--crit)", borderColor: "var(--crit)" }}>Delete workspace</button></div>
          </form>
        </div>
      </div>
    </>
  );
}
