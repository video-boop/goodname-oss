import { currentContext } from "@/lib/data";
import { markFiled, setCaseStatus, logAgencyReport } from "@/lib/actions";
import { buildPacket, routesFor, safetyFlags } from "@/lib/protect";
import { linkedFor } from "@/lib/protect-db";
import { CopyBox } from "@/components/copy-box";

export const dynamic = "force-dynamic";
const cols: [string, string][] = [["draft", "Drafted, not filed"], ["filed", "Filed"], ["escalated", "Escalated"], ["removed", "Removed"], ["not_removable", "Not removable, suppressing"]];
const FRAUD = ["impersonation", "scam", "sextortion", "intimate_imagery", "minor_safety"];

type AlertRow = { id: string; url?: string | null; title?: string | null; snippet?: string | null; source?: string | null; classification?: string | null; first_seen?: string | null; evidence?: Record<string, string> | null; raw?: Record<string, unknown> | null };

function clock(deadline: string | null, status: string) {
  if (!deadline || !["filed", "escalated"].includes(status)) return null;
  const left = new Date(deadline).getTime() - Date.now();
  if (left <= 0) return <span className="pill clock">48h deadline passed</span>;
  return <span className="pill clock">{Math.ceil(left / 3600e3)}h left on 48h clock</span>;
}

export default async function Cases() {
  const { db, client } = await currentContext();
  const { data: cases } = await db.from("cases")
    .select("*, alerts(id, url, title, snippet, source, classification, first_seen, evidence, raw), case_events(kind, note, at)")
    .eq("client_id", client!.id).order("created_at", { ascending: false });

  // Report & Protect: identifiers on each fraud case, and how many other reports across the agency share them.
  const fraudAlerts = (cases ?? []).map((c) => c.alerts as unknown as AlertRow | null).filter((a): a is AlertRow => !!a && FRAUD.includes(a.classification ?? ""));
  const { mine, links } = await linkedFor(db, fraudAlerts.map((a) => a.id));
  const otherClients = [...new Set([...links.values()].flat().map((l) => l.client_id).filter((id) => id !== client!.id))];
  const { data: names } = otherClients.length ? await db.from("clients").select("id, name").in("id", otherClients) : { data: [] };
  const nameOf = new Map((names ?? []).map((n) => [n.id, n.name as string]));

  return (
    <>
      <h2>Takedown cases</h2>
      <p className="sub">Each case carries the drafted notice. Copy it into the platform&apos;s form, then mark it filed with the case ID the platform gave you. Rechecks run daily and move a case to Removed when the URL is gone. Fraud cases also have a Report &amp; Protect packet for IC3, the FTC, and NCMEC.</p>
      <div className="lane">
        {cols.map(([k, label]) => (
          <div className="col" key={k}><h4>{label}</h4>
            {(cases ?? []).filter((c) => c.status === k).map((c) => {
              const al = c.alerts as unknown as AlertRow | null;
              const events = (c.case_events as unknown as { kind: string; note: string | null; at: string }[] | null) ?? [];
              const fraud = !!al && FRAUD.includes(al.classification ?? "");
              const raw = (al?.raw ?? {}) as Record<string, unknown>;
              const flags = safetyFlags(`${al?.title ?? ""} ${al?.snippet ?? ""} ${raw.description ?? ""} ${raw.payment_info ?? ""}`);
              const routes = fraud && al ? routesFor({ ...al, instrument: c.instrument }, flags) : [];
              const indicators = al ? mine.get(al.id) ?? [] : [];
              const linked = al ? links.get(al.id) ?? [] : [];
              const linkedAlerts = new Set(linked.map((l) => l.alert_id)).size;
              const reported = new Map(events.filter((e) => e.kind.startsWith("report:")).map((e) => [e.kind.slice(7), e]));
              const missed = events.some((e) => e.kind === "deadline_missed");
              return (
                <div className="cs" key={c.id}>
                  <div className="id">{c.ref} · {c.instrument}{c.platform ? ` · ${c.platform}` : ""}</div>
                  <div style={{ overflowWrap: "anywhere" }}>{al?.title ?? al?.url}</div>
                  <div className="meta">
                    {c.filed_at && <span className="pill filed">filed {new Date(c.filed_at).toLocaleDateString()}</span>}
                    {clock(c.deadline_at, c.status)}
                    {missed && <span className="pill clock">platform missed deadline</span>}
                    {c.recheck_at && ["filed", "escalated"].includes(c.status) && <span className="pill">recheck {new Date(c.recheck_at).toLocaleDateString()}</span>}
                    {c.platform_case_id && <span className="pill">#{c.platform_case_id}</span>}
                    {linkedAlerts > 0 && <span className="pill warn">linked to {linkedAlerts} other report{linkedAlerts > 1 ? "s" : ""}</span>}
                  </div>
                  {c.status === "draft" && (
                    <details style={{ marginTop: 8 }}><summary>Drafted notice</summary>
                      <textarea className="draft" readOnly defaultValue={c.draft_text ?? ""} />
                      <form action={async (f) => { "use server"; await markFiled(c.id, String(f.get("pcid") ?? "")); }} className="actions">
                        <input name="pcid" placeholder="Platform case ID (optional)" style={{ width: "auto", flex: 1 }} />
                        <button className="btn primary">Mark filed</button>
                      </form>
                    </details>
                  )}
                  {fraud && al && (
                    <details className="protect"><summary>Report &amp; Protect{reported.size ? ` · ${reported.size}/${routes.length} sent` : ""}</summary>
                      {routes.length > 0 && (
                        <div className="routes">
                          {routes.map((r) => {
                            const done = reported.get(r.key);
                            return (
                              <div className="route" key={r.key}>
                                <div><b>{r.label}</b>{r.link && <> · <a href={r.link} target="_blank" rel="noreferrer noopener">open ↗</a></>}</div>
                                <div className="why">{r.why} {r.how}</div>
                                {done ? <div className="done">Sent {new Date(done.at).toLocaleDateString()}{done.note && done.note !== "Filed" ? ` · ${done.note}` : ""}</div> : (
                                  <form action={async (f) => { "use server"; await logAgencyReport(c.id, r.key, String(f.get("ref") ?? "")); }}>
                                    <input name="ref" placeholder="Report or complaint number" />
                                    <button className="btn">Mark sent</button>
                                  </form>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      <CopyBox label="Evidence packet" multiline text={buildPacket(al, { clientName: client!.name, caseRef: c.ref, indicators, linkedReports: linkedAlerts })} />
                      {indicators.length > 0 && (
                        <div style={{ marginTop: 8 }}>
                          <div className="src">Identifiers found (as reported)</div>
                          {indicators.map((i) => {
                            const same = linked.filter((l) => l.value === i.value);
                            const where = [...new Set(same.map((l) => l.client_id === client!.id ? "this client" : nameOf.get(l.client_id) ?? "another client"))];
                            return <div className="ind" key={`${i.kind}${i.value}`}>{i.label}: {i.value.replace(/^[a-z]+:/, "")}{same.length > 0 && <> · also in {same.length} report{same.length > 1 ? "s" : ""} ({where.join(", ")})</>}</div>;
                          })}
                        </div>
                      )}
                    </details>
                  )}
                  {["filed", "escalated"].includes(c.status) && (
                    <div className="actions">
                      {c.status === "filed" && <form action={setCaseStatus.bind(null, c.id, "escalated", undefined)}><button className="btn">Escalate</button></form>}
                      <form action={setCaseStatus.bind(null, c.id, "removed", undefined)}><button className="btn">Removed</button></form>
                      <form action={setCaseStatus.bind(null, c.id, "not_removable", undefined)}><button className="btn ghost">Not removable</button></form>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
