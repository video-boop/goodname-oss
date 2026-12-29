import Link from "next/link";
import { notFound } from "next/navigation";
import { currentContext } from "@/lib/data";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isPlatformAdmin } from "@/lib/platform";
import { CATEGORIES, QUICK_REFERENCE, emailConfigured, type Escalation } from "@/lib/escalations";
import { updateEscalation, addManualEscalation, queueEscalationSmokeTest } from "@/lib/escalation-actions";

export const dynamic = "force-dynamic";

// Platform admins only. Metadata only: URLs are shown as plain text, never as links or previews, so nothing here
// invites a click on suspected exploitation material. See ESCALATION_POLICY.md.
export default async function Escalations() {
  const { user } = await currentContext();
  if (!(await isPlatformAdmin(user.email))) notFound();
  const { data } = await supabaseAdmin().from("escalations").select("*").order("created_at", { ascending: false }).limit(300);
  const rows = (data ?? []) as Escalation[];
  const open = rows.filter((r) => r.status === "flagged");
  const done = rows.filter((r) => r.status !== "flagged");

  return (
    <>
      <h2>Escalations</h2>
      <p className="sub">
        Findings that appear to involve child exploitation, trafficking, intimate imagery or imminent danger. Detect, report, purge.
        Review the metadata below. Do not visit the URLs. File with the destination shown, then record the confirmation number.
        Target: within 24 hours. <Link href="/admin">Back to admin</Link>
      </p>

      {!emailConfigured() && (
        <div className="card" style={{ marginBottom: 16, borderColor: "var(--crit)" }}>
          <h3>Email alerts are off</h3>
          <p className="sub" style={{ margin: 0 }}>Set <code>RESEND_API_KEY</code> and <code>ESCALATION_EMAIL_FROM</code> in Vercel (optionally <code>ESCALATION_EMAIL_TO</code>; defaults to the platform admins). Until then new escalations only show here.</p>
        </div>
      )}

      <div className="card" style={{ marginBottom: 16 }}>
        <h3>To review ({open.length})</h3>
        {open.length === 0 ? <div className="empty">Nothing waiting.</div> : open.map((e) => <Item key={e.id} e={e} />)}
      </div>

      <div className="grid g2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h3>Log one by hand</h3>
          <form action={addManualEscalation} style={{ display: "grid", gap: 8 }}>
            <select name="category" defaultValue="">
              <option value="" disabled>Category</option>
              {Object.entries(CATEGORIES).filter(([k]) => k !== "test").map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
            </select>
            <input name="url" placeholder="URL (as text; do not open it)" />
            <input name="trigger_context" placeholder="What made it apparent (no content, e.g. 'site category, tip from client')" />
            <div><button className="btn primary">Log escalation</button></div>
          </form>
        </div>
        <div className="card">
          <h3>Smoke test</h3>
          <p className="sub" style={{ margin: "0 0 8px" }}>Queues a ping job carrying the test marker. A worker should withhold it and a &quot;Smoke test&quot; row should appear here within a minute, then the email on the next 10-minute run. No real content is involved.</p>
          <form action={queueEscalationSmokeTest}><button className="btn">Run smoke test</button></form>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Reported and closed ({done.length})</h3>
        {done.length === 0 ? <div className="empty">None yet.</div> : (
          <div className="tw"><table><thead><tr><th>Flagged</th><th>Category</th><th>Source</th><th>Status</th><th>Reference</th><th>Reported</th></tr></thead><tbody>
            {done.map((e) => (
              <tr key={e.id}>
                <td>{new Date(e.created_at).toLocaleString()}</td>
                <td>{CATEGORIES[e.category]?.label ?? e.category}</td>
                <td>{e.source_tool}</td>
                <td><span className={`pill ${e.status === "reported" ? "filed" : ""}`}>{e.status}</span></td>
                <td>{e.report_ref ?? ""}</td>
                <td>{e.reported_at ? new Date(e.reported_at).toLocaleDateString() : ""}</td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </div>

      <div className="card">
        <h3>Where to report</h3>
        <table><tbody>{QUICK_REFERENCE.map(([what, where]) => <tr key={what}><td>{what}</td><td><code>{where}</code></td></tr>)}</tbody></table>
        <p className="sub" style={{ margin: "8px 0 0" }}>Unsure whether someone is a minor: treat them as a minor and report to NCMEC. Keep review brief, and step away after filing.</p>
      </div>
    </>
  );
}

function Item({ e }: { e: Escalation }) {
  const c = CATEGORIES[e.category];
  return (
    <div className="row" style={{ display: "block", padding: "12px 0" }}>
      <div className="meta" style={{ marginBottom: 6 }}>
        <span className={`pill ${c?.minor ? "crit" : e.category === "test" ? "info" : "action"}`}>{c?.label ?? e.category}</span>
        <span className="pill">{e.source_tool}</span>
        <span className="pill">{new Date(e.created_at).toLocaleString()}</span>
        {!e.notified_at && <span className="pill warn">not emailed yet</span>}
      </div>
      <div className="m">Report to: <b>{c?.reportTo ?? "see policy"}</b></div>
      {/* Plain text on purpose: never a link. */}
      <div className="m" style={{ wordBreak: "break-all" }}>URL: <code>{e.url ?? "(none)"}</code></div>
      <div className="m">Why: {e.trigger_context ?? "(none)"}{e.job_id ? ` · job ${e.job_id}` : ""}</div>
      <form action={updateEscalation.bind(null, e.id)} style={{ display: "grid", gap: 8, gridTemplateColumns: "140px 1fr", marginTop: 8 }}>
        <select name="status" defaultValue={e.status}>
          <option value="flagged">Flagged</option>
          <option value="reported">Reported</option>
          <option value="closed">Closed</option>
        </select>
        <input name="report_ref" defaultValue={e.report_ref ?? ""} placeholder="Report confirmation number" />
        <textarea name="notes" rows={2} defaultValue={e.notes ?? ""} placeholder="Notes (no content)" style={{ gridColumn: "1 / -1" }} />
        <div><button className="btn primary">Save</button></div>
      </form>
    </div>
  );
}
