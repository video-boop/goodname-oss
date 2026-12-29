import Link from "next/link";
import { notFound } from "next/navigation";
import { currentContext } from "@/lib/data";
import { isPlatformAdmin } from "@/lib/platform";
import { adminHealth, rel } from "@/lib/admin-health";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Every workspace as a row of activity. Click one for its detail and the platform's switches for it.
export default async function Accounts() {
  const { user } = await currentContext();
  if (!(await isPlatformAdmin(user.email))) notFound();
  const [h, { data: ctrls }] = await Promise.all([adminHealth(), supabaseAdmin().from("agency_admin").select("agency_id, paused_at, client_limit")]);
  const ctrl = new Map((ctrls ?? []).map((c) => [c.agency_id, c]));
  const stale = (iso: string | null, days: number) => !iso || Date.now() - Date.parse(iso) > days * 86400e3;
  const quiet = h.workspaces.filter((w) => w.clients && stale(w.lastScan, 7) && !ctrl.get(w.id)?.paused_at).length;

  return (
    <>
      <div className="crumb"><Link href="/admin">Platform</Link> / Accounts</div>
      <div className="phead">
        <div>
          <h2>Accounts</h2>
          <p className="sub">{h.workspaces.length} workspace{h.workspaces.length === 1 ? "" : "s"}, {h.workspaces.reduce((n, w) => n + w.clients, 0)} clients, {h.workspaces.reduce((n, w) => n + w.users, 0)} people.{quiet ? ` ${quiet} with clients but no scans in a week.` : ""} Counts only; what each workspace is working on stays inside it.</p>
        </div>
      </div>
      <div className="card tw" style={{ padding: 0 }}>
        <table className="ptable"><thead><tr><th>Workspace</th><th>Owner</th><th>Last sign-in</th><th>Clients</th><th>To review</th><th>Open cases</th><th>Scans, 30 d</th><th>Findings, 30 d</th><th>Last scan</th><th></th></tr></thead><tbody>
          {h.workspaces.map((w) => {
            const c = ctrl.get(w.id);
            return (
              <tr key={w.id}>
                <td><Link href={`/admin/accounts/${w.id}`} className="plain"><b>{w.name}</b></Link><div className="src">{c?.paused_at ? <span className="pill warn">paused</span> : null} {w.users} user{w.users === 1 ? "" : "s"}, since {new Date(w.created).toLocaleDateString("en-US", { month: "short", year: "numeric" })}</div></td>
                <td className="muted">{w.owner}</td>
                <td className={stale(w.lastSignIn, 14) ? "muted" : ""}>{rel(w.lastSignIn)}</td>
                <td>{w.clients}{c?.client_limit != null ? <span className="muted"> / {c.client_limit}</span> : ""}{w.clients > 0 && <div className="src">{Object.entries(w.plans).map(([p, n]) => `${n} ${p}`).join(", ")}</div>}</td>
                <td>{w.openAlerts || <span className="muted">0</span>}</td>
                <td>{w.openCases || <span className="muted">0</span>}</td>
                <td>{w.scans30 || <span className="muted">0</span>}</td>
                <td>{w.alerts30 || <span className="muted">0</span>}</td>
                <td className={w.clients && stale(w.lastScan, 7) && !c?.paused_at ? "crit" : "muted"}>{rel(w.lastScan)}</td>
                <td><Link className="btn ghost" href={`/admin/accounts/${w.id}`}>Open</Link></td>
              </tr>
            );
          })}
          {h.workspaces.length === 0 && <tr><td colSpan={10} className="empty">No workspaces yet.</td></tr>}
        </tbody></table>
      </div>
    </>
  );
}
