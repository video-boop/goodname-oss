import Link from "next/link";
import { notFound } from "next/navigation";
import { currentContext } from "@/lib/data";
import { isPlatformAdmin, platformAdmins } from "@/lib/platform";
import { allSites } from "@/lib/sites";
import { inviteUser, revokeInvite, saveSite, setSiteFlags, importBrokerCatalog } from "@/lib/platform-actions";
import { brokerStats, lastBrokerImport, peopleSearchBrokers } from "@/lib/brokers";
import { adminHealth, rel, KEYS } from "@/lib/admin-health";

export const dynamic = "force-dynamic";

const PLAN_LABEL: Record<string, string> = { onboarding: "onboarding", monitoring: "monitoring", crisis: "crisis", paused: "paused" };

// Platform admin: runs Goodname itself. Opens with "is anything broken" and "what needs me", then the workspaces as
// activity (counts only; client names and cases stay inside each workspace), then the configuration.
export default async function Admin() {
  const { user } = await currentContext();
  if (!(await isPlatformAdmin(user.email))) notFound();
  const [h, sites, bstats, bLast, people, admins] = await Promise.all([adminHealth(), allSites(), brokerStats(), lastBrokerImport(), peopleSearchBrokers(), platformAdmins()]);
  const crit = h.attention.filter((a) => a.tone === "crit").length;
  const maxDay = Math.max(4, ...h.perDay.map((p) => p.scans));
  const maxF = Math.max(4, ...h.perDay.map((p) => p.findings));

  return (
    <>
      <div className="phead">
        <div>
          <h2>Platform</h2>
          <p className="sub">
            {h.attention.length === 0 ? "Everything is running. Nothing needs you." : `${h.attention.length} thing${h.attention.length === 1 ? "" : "s"} need${h.attention.length === 1 ? "s" : ""} you${crit ? `, ${crit} urgent` : ""}.`}{" "}
            {h.workspaces.length} workspace{h.workspaces.length === 1 ? "" : "s"}, {h.workspaces.reduce((n, w) => n + w.clients, 0)} clients, {h.stats.scans30} scans in 30 days.
          </p>
        </div>
        <div className="actions" style={{ margin: 0 }}>
          <Link className="btn" href="/admin/accounts">Accounts</Link>
          <Link className="btn" href="/admin/escalations">Escalations</Link>
        </div>
      </div>

      <div className="health">
        {h.tiles.map((t) => {
          const inner = (
            <>
              <div className="k"><span className={`dot ${t.tone}`} aria-hidden="true" />{t.label}</div>
              <div className="v">{t.value}</div>
              <div className="d">{t.detail}</div>
            </>
          );
          return t.href ? <Link key={t.key} href={t.href} className={`htile ${t.tone}`}>{inner}</Link> : <a key={t.key} href={`#${t.key}`} className={`htile ${t.tone}`}>{inner}</a>;
        })}
      </div>

      <section className="psec">
        <h3>Needs attention</h3>
        {h.attention.length === 0 ? <div className="empty">All clear.</div> : (
          <div className="card list">
            {h.attention.map((x, i) => (
              <Link key={i} className="lrow" href={x.href}>
                <span className={`dot ${x.tone}`} aria-hidden="true" />
                <span className="lbody"><span className="t">{x.title}</span><span className="m">{x.sub}</span></span>
                <span className="lact">{x.action}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="psec grid g2" id="workers">
        <div className="card">
          <h3>Workers</h3>
          <p className="sub" style={{ margin: "0 0 10px" }}>Worker containers, seen through the jobs they claim. A container that has been quiet for 20 minutes while holding a job is counted as down.</p>
          <table><tbody>
            {h.jobs.byWorker.length === 0 && <tr><td className="empty">No worker has claimed a job yet.</td></tr>}
            {h.jobs.byWorker.map((w) => <tr key={w.name}><td><code>{w.name}</code></td><td>last heartbeat <b>{rel(w.beat)}</b></td><td className="muted">last finished {rel(w.done)}</td></tr>)}
          </tbody></table>
          <div className="meta" style={{ marginTop: 10 }}>
            <span className="pill">{h.jobs.queued} queued</span><span className="pill">{h.jobs.running} running</span>
            <span className={`pill ${h.jobs.failed24 ? "warn" : ""}`}>{h.jobs.failed24} failed today</span>
            {h.jobs.needsHuman > 0 && <span className="pill warn">{h.jobs.needsHuman} need a person</span>}
          </div>
          {h.jobs.recent.length > 0 && (
            <div className="tw" style={{ marginTop: 10 }}><table><thead><tr><th>Job</th><th>Status</th><th>Worker</th><th>When</th></tr></thead><tbody>
              {h.jobs.recent.map((j) => (
                <tr key={j.id}>
                  <td>{j.kind}</td>
                  <td><span className={`pill ${j.status === "failed" ? "fail" : j.status === "needs_human" ? "warn" : j.status === "running" ? "info" : j.status === "done" ? "ok" : ""}`}>{j.status.replace("_", " ")}</span>{j.error && <div className="src" style={{ maxWidth: 320 }}>{j.error.slice(0, 120)}</div>}</td>
                  <td className="muted">{j.worker ?? ""}</td>
                  <td className="muted">{rel(j.finished_at ?? j.heartbeat_at ?? j.created_at)}</td>
                </tr>
              ))}
            </tbody></table></div>
          )}
        </div>

        <div className="card" id="scanners">
          <h3>Scanners, last 24 hours</h3>
          {h.scanners.length === 0 ? <div className="empty">No scans in the last day.</div> : (
            <div className="sbars">
              {h.scanners.map((s) => {
                const n = s.ok + s.skipped + s.error;
                return (
                  <div className="sbar" key={s.scanner} title={s.lastError ?? undefined}>
                    <span className="n">{s.scanner}</span>
                    <span className="bar"><span className="ok" style={{ width: `${(s.ok / n) * 100}%` }} /><span className="warn" style={{ width: `${(s.skipped / n) * 100}%` }} /><span className="crit" style={{ width: `${(s.error / n) * 100}%` }} /></span>
                    <span className="c">{n}{s.error ? <b className="crit"> · {s.error} err</b> : ""}</span>
                  </div>
                );
              })}
              <div className="legend"><span><i className="ok" /> ok</span><span><i className="warn" /> skipped</span><span><i className="crit" /> error</span></div>
            </div>
          )}
          <div id="schedules" style={{ marginTop: 14 }}>
            <div className="k muted" style={{ fontSize: 13, marginBottom: 4 }}>Database schedules (pg_cron)</div>
            {h.cron.length === 0 ? <div className="muted" style={{ fontSize: 14 }}>None. Apply migration 0013 and 0015.</div> : (
              <table><tbody>{h.cron.map((c) => <tr key={c.jobname}><td><code>{c.jobname.replace(/^goodname-/, "")}</code></td><td className="muted">{c.schedule}</td><td><span className={`pill ${c.last_status === "succeeded" ? "ok" : c.last_status ? "fail" : ""}`}>{c.last_status ?? "never ran"}</span></td><td className="muted">{rel(c.last_start)}</td></tr>)}</tbody></table>
            )}
          </div>
        </div>
      </section>

      <section className="psec" id="workspaces">
        <h3>Workspaces <Link href="/admin/accounts" className="muted" style={{ fontSize: 13, fontWeight: 400, marginLeft: 8 }}>Manage accounts</Link></h3>
        <div className="card tw" style={{ padding: 0 }}>
          <table className="ptable"><thead><tr><th>Workspace</th><th>Owner</th><th>Last sign-in</th><th>Clients</th><th>To review</th><th>Open cases</th><th>Scans, 30 d</th><th>Findings, 30 d</th><th>Last scan</th></tr></thead><tbody>
            {h.workspaces.map((w) => (
              <tr key={w.id}>
                <td><Link href={`/admin/accounts/${w.id}`} className="plain"><b>{w.name}</b></Link><div className="src">{w.users} user{w.users === 1 ? "" : "s"}, since {new Date(w.created).toLocaleDateString("en-US", { month: "short", year: "numeric" })}</div></td>
                <td className="muted">{w.owner}</td>
                <td className={w.lastSignIn && Date.now() - Date.parse(w.lastSignIn) > 14 * 86400e3 ? "muted" : ""}>{rel(w.lastSignIn)}</td>
                <td>{w.clients}{w.clients > 0 && <div className="src">{Object.entries(w.plans).map(([p, n]) => `${n} ${PLAN_LABEL[p] ?? p}`).join(", ")}</div>}</td>
                <td>{w.openAlerts || <span className="muted">0</span>}</td>
                <td>{w.openCases || <span className="muted">0</span>}</td>
                <td>{w.scans30 || <span className="muted">0</span>}</td>
                <td>{w.alerts30 || <span className="muted">0</span>}</td>
                <td className={Date.now() - (w.lastScan ? Date.parse(w.lastScan) : 0) > 7 * 86400e3 && w.clients ? "crit" : "muted"}>{rel(w.lastScan)}</td>
              </tr>
            ))}
            {h.workspaces.length === 0 && <tr><td colSpan={9} className="empty">No workspaces yet.</td></tr>}
          </tbody></table>
        </div>
      </section>

      <section className="psec">
        <h3>Last 30 days</h3>
        <div className="card strip">
          <div className="spark">
            <div className="k">Scans per day</div>
            <div className="bars" role="img" aria-label={`Scans per day, ${h.stats.scans30} in all`}>
              {h.perDay.map((p) => <span key={p.d} className={p.errors > p.scans / 4 && p.scans >= 4 ? "act" : ""} style={{ height: `${Math.max(2, (p.scans / maxDay) * 40)}px` }} title={`${p.d}: ${p.scans} scans, ${p.errors} errors`} />)}
            </div>
          </div>
          <div className="vline" aria-hidden="true" />
          <div className="spark">
            <div className="k">Findings per day</div>
            <div className="bars" role="img" aria-label={`Findings per day, ${h.stats.findings30} in all`}>
              {h.perDay.map((p) => <span key={p.d} className={p.action ? "act" : ""} style={{ height: `${Math.max(2, (p.findings / maxF) * 40)}px` }} title={`${p.d}: ${p.findings} findings, ${p.action} needing action`} />)}
            </div>
          </div>
          <div className="vline" aria-hidden="true" />
          <div className="nums">
            <div><b>{h.stats.scans30}</b> scans</div>
            <div><b className={h.stats.errors30 ? "crit" : ""}>{h.stats.errors30}</b> errors</div>
            <div><b>{h.stats.findings30}</b> findings</div>
            <div><b>{h.stats.action30}</b> needing action</div>
          </div>
        </div>
      </section>

      <section className="psec">
        <h3>Access</h3>
        <div className="grid g2">
          <div className="card">
            <h3>Admins</h3>
            <div className="meta" style={{ marginBottom: 8 }}>{admins.map((a) => <span key={a} className="pill">{a}</span>)}</div>
            <p className="sub" style={{ margin: 0 }}>From the <code>PLATFORM_ADMIN_EMAILS</code> setting in Vercel and the <code>platform_admins</code> table. Never stored in the code.</p>
          </div>
          <div className="card" id="invites">
            <h3>Invites</h3>
            <form action={inviteUser} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              <input name="email" type="email" required placeholder="their@email.com" style={{ flex: 1, minWidth: 180 }} />
              <input name="note" placeholder="Note, e.g. Alex, developer" style={{ flex: 1, minWidth: 160 }} />
              <button className="btn primary">Invite</button>
            </form>
            {h.invites.length === 0 && <div className="empty" style={{ padding: "8px 0" }}>No invites yet.</div>}
            {h.invites.map((i) => (
              <div className="row" key={i.email}>
                <div className="body"><div className="t">{i.email}</div><div className="m">{i.note ?? ""}{i.used_at ? ` · joined ${rel(i.used_at)}` : ` · invited ${rel(i.created_at)}, not signed in yet`}</div></div>
                {!i.used_at && <form action={revokeInvite.bind(null, i.email)}><button className="btn ghost">Revoke</button></form>}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="psec">
        <h3>Reference data</h3>
        <div className="grid g2">
          <div className="card">
            <h3>Known sites</h3>
            <p className="sub" style={{ margin: "0 0 8px" }}>Shared by every workspace. A hit on a fake-profile site is escalated even when the page never names the client. Watched sites are searched for every client on every scan.</p>
            <div className="tw" style={{ maxHeight: 320, overflow: "auto" }}><table><thead><tr><th>Site</th><th>Type</th><th>Watched</th><th></th></tr></thead><tbody>
              {sites.map((s) => (
                <tr key={s.domain}>
                  <td>{s.domain}<div className="src">{s.label}</div></td>
                  <td><span className={`pill ${s.severity}`}>{s.category.replace(/_/g, " ")}</span></td>
                  <td>{s.scan ? "yes" : "no"}</td>
                  <td><form action={setSiteFlags.bind(null, s.domain, { scan: !s.scan })}><button className="btn ghost">{s.scan ? "Stop watching" : "Watch"}</button></form></td>
                </tr>
              ))}
            </tbody></table></div>
            <details style={{ marginTop: 12 }}>
              <summary>Add a site</summary>
              <form action={saveSite} style={{ display: "grid", gap: 8, marginTop: 8 }}>
                <input name="domain" required placeholder="example.com" />
                <input name="label" placeholder="Name (optional)" />
                <select name="category" defaultValue="fake_profile_farm">
                  <option value="fake_profile_farm">Fake-profile site (escalate every hit)</option>
                  <option value="profile_mirror">Profile mirror (check whose account)</option>
                  <option value="scam_report">Scam reports and warnings</option>
                  <option value="reverse_search">Reference tool (never a hit)</option>
                </select>
                <textarea name="what_it_means" rows={2} placeholder="What a hit here usually means" />
                <textarea name="how_to_act" rows={2} placeholder="What to do about it" />
                <label style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--fg)", fontSize: 13 }}><input type="checkbox" name="scan" style={{ width: "auto" }} /> Search this site for every client on every scan</label>
                <div><button className="btn primary">Save site</button></div>
              </form>
            </details>
          </div>

          <div className="card" id="brokers">
            <h3>Data broker catalog</h3>
            <p className="sub" style={{ margin: "0 0 8px" }}>Every company Goodname can remove a client from. From the California data broker registry (public record) and our own people-search list, plus Optery&apos;s directory when the operator enables it. Shared by every workspace.</p>
            <div className="meta" style={{ marginBottom: 8 }}>
              <span className="pill">{bstats.total} brokers</span><span className="pill">{bstats.ca} California registered</span>
              {Object.entries(bstats.category).map(([k, v]) => <span key={k} className="pill">{v} {k.replace(/_/g, " ")}</span>)}
            </div>
            <div className="actions" style={{ margin: 0, alignItems: "center" }}>
              <form action={importBrokerCatalog}><button className="btn primary">{bstats.total ? "Refresh from registry" : "Import the catalog"}</button></form>
              <span className="muted" style={{ fontSize: 13 }}>{bLast ? `Last refreshed ${rel(bLast)}.` : "Not imported yet."} Takes about 20 seconds.</span>
            </div>
            <details style={{ marginTop: 12 }}>
              <summary>People-search sites, in removal order</summary>
              {people.length === 0 ? <div className="empty">Import the catalog first.</div> : (
                <div className="tw" style={{ maxHeight: 360, overflow: "auto", marginTop: 8 }}><table><thead><tr><th>Site</th><th>Priority</th><th>Asks for</th><th>CA</th></tr></thead><tbody>
                  {people.slice(0, 120).map((b) => (
                    <tr key={b.domain}>
                      <td>{b.optout_url ? <a href={b.optout_url} target="_blank" rel="noreferrer">{b.name}</a> : b.name}<div className="src">{b.domain}</div></td>
                      <td><span className={`pill ${b.priority === "crucial" ? "action" : b.priority === "high" ? "watch" : ""}`}>{b.priority}</span></td>
                      <td>{b.requires.map((r) => r.replace(/_/g, " ")).join(", ")}</td>
                      <td>{b.ca_registered ? "yes" : ""}</td>
                    </tr>
                  ))}
                </tbody></table></div>
              )}
            </details>
          </div>

          <div className="card" id="keys">
            <h3>Scanner keys</h3>
            <table><tbody>{KEYS.map(([k, what]) => <tr key={k}><td><code>{k}</code><div className="src">{what}</div></td><td><span className={`pill ${process.env[k] ? "ok" : "warn"}`}>{process.env[k] ? "set" : "missing"}</span></td></tr>)}</tbody></table>
          </div>
        </div>
      </section>
    </>
  );
}
