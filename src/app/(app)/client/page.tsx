import Link from "next/link";
import { headers } from "next/headers";
import { currentContext } from "@/lib/data";
import { progress, progressSentence, STOPS, type BoardState } from "@/lib/crisis";
import { RoadStrip } from "@/components/crisis/road-strip";
import { CopyBox } from "@/components/copy-box";
import { issueBoardLink } from "@/lib/crisis-operator";

export const dynamic = "force-dynamic";

const days = (iso?: string | null) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86400e3) : null);
const short = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const host = (u?: string | null) => { try { return new URL(u ?? "").hostname.replace(/^www\./, ""); } catch { return ""; } };

// Everything about one client on one page: where they are on the board, what's out there, open cases, timeline.
export default async function ClientPage() {
  const { db, client } = await currentContext();
  const cid = client!.id;
  const [{ data: full }, { data: alerts }, { data: cases }, { data: leaks }, { data: listings }, { data: log }, { data: fp }] = await Promise.all([
    db.from("clients").select("id, name, settings, crisis_mode_until, created_at").eq("id", cid).single(),
    db.from("alerts").select("source, url, title, severity, classification, status, first_seen").eq("client_id", cid).neq("status", "dismissed").limit(3000),
    db.from("cases").select("id, ref, platform, instrument, status, filed_at, resolved_at, created_at").eq("client_id", cid).order("created_at", { ascending: false }),
    db.from("leak_matches").select("status").eq("client_id", cid),
    db.from("broker_listings").select("status").eq("client_id", cid),
    db.from("audit_log").select("action, meta, at").eq("client_id", cid).order("at", { ascending: false }).limit(12),
    db.from("footprint_reports").select("level, created_at").eq("client_id", cid).order("created_at", { ascending: false }).limit(1),
  ]);
  const settings = (full?.settings ?? {}) as { crisis_token?: string; crisis_board?: BoardState };
  const board = settings.crisis_board;
  const p = board ? progress(board) : null;
  const crisis = !!full?.crisis_mode_until && new Date(full.crisis_mode_until) > new Date();
  const first = (full?.name ?? "").split(/\s+/)[0];
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const link = settings.crisis_token ? `${base}/board/${settings.crisis_token}` : null;
  const lastDone = board ? (Object.values(board.done).sort().pop() ?? board.started_at) : null;
  const stalled = p && p.current < STOPS.length && (days(lastDone) ?? 0) >= 3;
  const nudge = p && link ? `Hi ${first}, checking in. You're ${p.done} of ${p.total} steps in. The next one is ${STOPS[Math.min(p.current, STOPS.length - 1)].next}, and it only takes a few minutes: ${link}` : "";

  const A = alerts ?? [];
  const fakesConfirmed = A.filter((a) => ["approved", "filed"].includes(a.status) && ["impersonation", "scam"].includes(a.classification ?? "")).length;
  const fakesReview = A.filter((a) => a.status === "new" && a.severity !== "info" && ["impersonation", "scam"].includes(a.classification ?? "")).length;
  const imagesReview = A.filter((a) => a.status === "new" && a.severity !== "info" && ["lens", "yandex", "tineye"].includes(a.source)).length;
  const L = listings ?? [];
  const psFound = L.filter((l) => ["found", "requested", "reappeared"].includes(l.status)).length + A.filter((a) => a.classification === "personal_data" && a.status === "new").length;
  const psRemoved = L.filter((l) => l.status === "removed").length;
  const breaches = (leaks ?? []).length, breachesHandled = (leaks ?? []).filter((l) => l.status !== "new").length;
  const emailSites = (board?.email_sites ?? []).reduce((n, e) => n + e.found.length, 0);
  const openCases = (cases ?? []).filter((c) => ["draft", "filed", "escalated"].includes(c.status));
  const pct = (n: number, d: number) => `${d ? Math.min(100, Math.round((n / d) * 100)) : 0}%`;

  const events = [
    ...(log ?? []).map((e) => ({ at: e.at, what: describe(e.action, e.meta as Record<string, unknown>) })),
    ...(cases ?? []).slice(0, 5).map((c) => ({ at: c.filed_at ?? c.created_at, what: `${c.ref} ${c.status === "removed" ? "removed" : c.filed_at ? "filed" : "drafted"}: ${c.platform ?? c.instrument}` })),
    ...(p ? p.stops.filter((s) => s.complete).map((s) => ({ at: s.items.map((i) => board!.done[i.id]).sort().pop()!, what: `${first} finished ${s.stop.name}: ${s.stop.did}.` })) : []),
  ].filter((e) => e.at).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 10);

  return (
    <>
      <div className="crumb"><Link href="/overview">Today</Link> / {full?.name}</div>
      <div className="phead">
        <div>
          <h2>{full?.name}</h2>
          <p className="sub">{crisis ? `Crisis mode until ${short(full!.crisis_mode_until!)}.` : "Watching."} Client since {short(full!.created_at)}.{fp?.[0] ? ` Footprint: ${fp[0].level}, ${short(fp[0].created_at)}.` : ""}</p>
        </div>
        <div className="actions" style={{ margin: 0 }}>
          <Link className="btn" href="/crisis/report">Case report</Link>
          <Link className="btn" href="/footprint">Footprint</Link>
          <Link className="btn primary" href="/queue">Review{fakesReview + imagesReview ? ` (${fakesReview + imagesReview})` : ""}</Link>
        </div>
      </div>

      <div className="grid g2">
        <section className="card">
          <h3>Where {first} is on the board</h3>
          {p && board ? (
            <>
              <RoadStrip stops={p.stops.map((s) => ({ id: s.stop.id, name: s.stop.name, done: s.complete, urgent: s.urgent }))} current={p.current} label={`${first}'s road`} />
              <div className="t" style={{ fontWeight: 600, marginTop: 10 }}>{p.current >= STOPS.length ? "Finished every stop" : `${STOPS[p.current].name}: ${STOPS[p.current].title.toLowerCase()}`}</div>
              <div className="m muted">{progressSentence(p).replace(/^You've/, `${first} has`).replace(/^First:/, "First up:")} {p.done} of {p.total} steps. Last activity {short(lastDone!)}.{stalled ? ` Stalled ${days(lastDone)} days.` : ""}</div>
              <details style={{ marginTop: 12 }}>
                <summary>Send a nudge by text</summary>
                <div style={{ marginTop: 8 }}><CopyBox text={nudge} label="Nudge text" multiline /></div>
              </details>
            </>
          ) : link ? (
            <>
              <p className="muted" style={{ margin: "0 0 8px" }}>{first} hasn&apos;t opened the board yet. Send the private link:</p>
              <CopyBox text={link} label="Board link" />
            </>
          ) : (
            <form action={issueBoardLink.bind(null, cid)}><p className="muted" style={{ margin: "0 0 8px" }}>No board yet.</p><button className="btn primary">Create {first}&apos;s private board link</button></form>
          )}
          <div className="m" style={{ marginTop: 12 }}><Link href="/crisis">Board details and interview answers</Link></div>
        </section>

        <section className="card">
          <h3>What&apos;s out there</h3>
          <div className="meters">
            <div><div className="mrow"><span>Fake profiles using {first}&apos;s photos</span><b className={fakesConfirmed ? "crit" : ""}>{fakesConfirmed} confirmed, {fakesReview} to review</b></div><div className="bar"><span className="crit" style={{ width: pct(fakesConfirmed, fakesConfirmed + fakesReview) }} /><span className="warn" style={{ width: pct(fakesReview, fakesConfirmed + fakesReview) }} /></div></div>
            <div><div className="mrow"><span>Photo matches to review</span><b>{imagesReview}</b></div><div className="bar"><span className="info" style={{ width: pct(imagesReview, Math.max(imagesReview, 40)) }} /></div></div>
            <div><div className="mrow"><span>People-search listings</span><b>{psFound} found, {psRemoved} removed</b></div><div className="bar"><span className="ok" style={{ width: pct(psRemoved, psFound + psRemoved) }} /><span className="warn" style={{ width: pct(psFound, psFound + psRemoved) }} /></div></div>
            <div><div className="mrow"><span>Breaches with {first}&apos;s email</span><b>{breaches}{breachesHandled ? `, ${breachesHandled} handled` : ""}</b></div><div className="bar"><span className="ok" style={{ width: pct(breachesHandled, breaches) }} /><span className="info" style={{ width: pct(breaches - breachesHandled, breaches) }} /></div></div>
            <div><div className="mrow"><span>Sites {first}&apos;s email is signed up on</span><b>{emailSites}</b></div><div className="bar"><span className="info" style={{ width: pct(emailSites, Math.max(emailSites, 60)) }} /></div></div>
          </div>
          <div className="legend"><span><i className="ok" /> handled</span><span><i className="warn" /> open</span><span><i className="crit" /> confirmed fake</span><span><i className="info" /> to know</span></div>
          <div className="m" style={{ marginTop: 12 }}><Link href="/fakes">Fake profiles</Link> · <Link href="/leaks">Breaches</Link> · <Link href="/assets">What we watch</Link> · <Link href="/domains">Website</Link></div>
        </section>
      </div>

      <section className="psec">
        <h3>Open cases</h3>
        {openCases.length === 0 ? <div className="empty">No open cases. Approving a finding in Review opens one.</div> : (
          <div className="card list">
            {openCases.map((c) => {
              const w = c.filed_at ? days(c.filed_at) ?? 0 : null;
              return (
                <Link key={c.id} className="lrow" href="/cases">
                  <span className="lbody"><span className="t">{c.ref}: {c.platform ?? c.instrument}</span><span className="m">{c.filed_at ? `Sent ${short(c.filed_at)}` : `Drafted ${short(c.created_at)}, not sent yet`}</span></span>
                  {w !== null && <span className={`wait ${w >= 7 ? "crit" : ""}`}><span className="bar"><span className={w >= 7 ? "crit" : "warn"} style={{ width: `${Math.min(100, (w / 14) * 100)}%` }} /></span>{w === 0 ? "today" : `${w} days`}</span>}
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="psec">
        <h3>Timeline</h3>
        <div className="tl">
          {events.map((e, i) => <div className="tlrow" key={i}><span className="when">{new Date(e.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span><span>{e.what}</span></div>)}
          {events.length === 0 && <div className="empty">Nothing yet.</div>}
        </div>
      </section>
    </>
  );
}

function describe(action: string, meta: Record<string, unknown>): string {
  switch (action) {
    case "footprint.run": return `Footprint report run: ${meta.level ?? ""}${meta.requested_by === "client" ? " (from the board)" : ""}.`;
    case "crisis.link_created": return "Private board link created.";
    case "crisis.link_replaced": return "Board link replaced; the old one stopped working.";
    case "tip.received": return "Someone reported a fake account through the public link.";
    case "crisis.board_start": return "Started the board and answered the interview.";
    case "crisis.interview_redo": return "Changed interview answers.";
    case "crisis.discover": return "Searched for their own accounts from the board.";
    case "crisis.profile_saved": return "Confirmed their profile: names, emails, phones, accounts.";
    case "crisis.assets_photos": return `Added ${meta.added ?? ""} photo${meta.added === 1 ? "" : "s"} to watch.`;
    case "crisis.image_check": return "Checked the scammer's pictures for AI signs.";
    case "crisis.email_sites": return `Checked which sites ${meta.email ? "an email" : "their email"} is signed up on.`;
    case "alert.approve": return "A finding was approved and a case opened.";
    case "case.file": return "A case was filed with the platform.";
    default: return action.replace(/[._]/g, " ");
  }
}
