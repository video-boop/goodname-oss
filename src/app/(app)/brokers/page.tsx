import { currentContext } from "@/lib/data";
import { listingsFor, type ListingRow } from "@/lib/listings";
import { brokerStats, lastBrokerImport, DROP_URL } from "@/lib/brokers";
import { findListingsOperator, setListingOperator, saveRemovalOperator, queueBrokerJobOperator } from "@/lib/listing-actions";
import { removalSettings, brokerJobsFor } from "@/lib/removals";
import { stateFrom, US_STATES } from "@/lib/us-states";
import { RemovalPanel } from "@/components/brokers/removal-panel";
import { FindButton } from "@/components/brokers/find-button";

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = { unchecked: "Not checked", not_found: "Not found", possible: "Possible, check", found: "Found", requested: "Removal sent", removed: "Removed", reappeared: "Came back" };
const TONE: Record<string, string> = { found: "action", reappeared: "action", possible: "watch", requested: "watch", removed: "ok", not_found: "", unchecked: "" };
const short = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");

// People-search removal for the selected client: which sites show them, and where each removal stands.
export default async function Brokers() {
  const { client, db } = await currentContext();
  const cid = client!.id;
  const [rows, stats, last, { data: full }, removal, jobs] = await Promise.all([listingsFor(cid), brokerStats(), lastBrokerImport(), db.from("clients").select("settings").eq("id", cid).single(), removalSettings(cid), brokerJobsFor(cid)]);
  const scanAt = (full?.settings as { broker_scan_at?: string } | null)?.broker_scan_at;
  const home = removal.state || stateFrom((full?.settings as { crisis_board?: { profile?: { city?: string } } } | null)?.crisis_board?.profile?.city);
  const first = client!.name.split(/\s+/)[0];
  const n = (s: string) => rows.filter((r) => (r.listing?.status ?? "unchecked") === s).length;
  const open = n("found") + n("reappeared"), sent = n("requested"), gone = n("removed");
  const act = (domain: string) => setListingOperator.bind(null, cid, domain);
  const active = rows.filter((r) => ["found", "reappeared", "possible", "requested", "removed"].includes(r.listing?.status ?? ""));
  const clear = rows.filter((r) => r.listing?.status === "not_found");
  const pending = rows.filter((r) => !r.listing || r.listing.status === "unchecked");

  return (
    <>
      <div className="phead">
        <div>
          <h2>People-search removal</h2>
          <p className="sub">Which of the {rows.length} people-search sites show {first}&apos;s address, phone or relatives, and where each removal stands. We find listings through search engines, never by visiting the sites. {scanAt ? `Last looked ${short(scanAt)}.` : "Not looked yet."}</p>
        </div>
        <FindButton run={findListingsOperator.bind(null, cid)} />
      </div>

      <div className="card strip" style={{ marginBottom: 28 }}>
        <div className="nums">
          <div><b className={open ? "crit" : ""}>{open}</b> listings to remove</div>
          <div><b>{sent}</b> removals sent</div>
          <div><b>{gone}</b> removed</div>
          <div><b>{n("not_found")}</b> sites clear</div>
        </div>
        <div className="vline" aria-hidden="true" />
        <div className="meters" style={{ flex: 1, minWidth: 220 }}>
          <div><div className="mrow"><span>Progress</span><b>{gone} of {open + sent + gone}</b></div><div className="bar"><span className="ok" style={{ width: `${(gone / Math.max(1, open + sent + gone)) * 100}%` }} /><span className="warn" style={{ width: `${(sent / Math.max(1, open + sent + gone)) * 100}%` }} /><span className="crit" style={{ width: `${(open / Math.max(1, open + sent + gone)) * 100}%` }} /></div></div>
        </div>
      </div>

      {!home || home === "CA"
        ? <div className="reason" style={{ marginBottom: 20 }}><b>{home ? "California resident:" : "If they live in California:"}</b> one request on the state&apos;s DROP site reaches every registered broker ({stats.ca} of the {stats.total} in our catalog). Send that first, then work the people-search sites below, which also need their own opt-outs. <a href={DROP_URL} target="_blank" rel="noreferrer">DROP</a></div>
        : <div className="reason" style={{ marginBottom: 20 }}><b>{US_STATES[home]}:</b> there is no state-wide removal tool outside California, so each site below needs its own opt-out. That&apos;s what this list and the automated removal do.</div>}

      <RemovalPanel settings={{ ...removal, state: removal.state || home || undefined }} jobs={jobs} first={first} save={saveRemovalOperator.bind(null, cid)} queue={queueBrokerJobOperator.bind(null, cid)} />

      {n("possible") > 0 && <p className="sub">{n("possible")} marked <b>possible</b>: the name matched but not the city, so it may be a namesake. Open the listing; if it&apos;s {first}, set it to Found, otherwise Not found.</p>}
      {active.length === 0 && <div className="empty" style={{ marginBottom: 16 }}>No listings found yet. {scanAt ? "Every site checked so far is clear." : "Run a search to look."}</div>}
      {active.length > 0 && <Table rows={active} act={act} />}
      <details className="psec" open={active.length === 0}>
        <summary className="muted" style={{ cursor: "pointer" }}>Checked and clear ({clear.length})</summary>
        <div style={{ marginTop: 10 }}><Table rows={clear} act={act} /></div>
      </details>
      <details className="psec">
        <summary className="muted" style={{ cursor: "pointer" }}>Not checked yet ({pending.length}). The weekly search rotates through these, biggest sites first.</summary>
        <div style={{ marginTop: 10 }}><Table rows={pending} act={act} /></div>
      </details>
      <p className="sub" style={{ marginTop: 16 }}>Catalog: {stats.total} brokers, {stats.category.people_search ?? 0} people-search. {last ? `Refreshed ${short(last)}.` : ""} Sources: California registry, our own list, and the optional Optery directory when enabled. Managed on the Admin page.</p>
    </>
  );
}

function Table({ rows, act }: { rows: ListingRow[]; act: (domain: string) => (form: FormData) => Promise<void> }) {
  if (!rows.length) return <div className="empty">None.</div>;
  return (
      <div className="card tw" style={{ padding: 0 }}>
        <table className="ptable"><thead><tr><th>Site</th><th>Status</th><th>Listing</th><th>What they ask for</th><th>Update</th></tr></thead><tbody>
          {rows.map(({ broker: b, listing: l }) => {
            const st = l?.status ?? "unchecked";
            return (
              <tr key={b.domain}>
                <td><b>{b.name}</b><div className="src">{b.domain} · {b.priority}{b.ca_registered ? " · CA" : ""}</div></td>
                <td><span className={`pill ${TONE[st]}`}>{LABEL[st]}</span><div className="src">{st === "requested" && l?.recheck_at ? `recheck ${short(l.recheck_at)}` : st === "removed" ? `since ${short(l?.removed_at)}` : l?.updated_at ? short(l.updated_at) : ""}</div></td>
                <td style={{ maxWidth: 260 }}>{l?.listing_url ? <a href={l.listing_url} target="_blank" rel="noreferrer" className="url">{l.listing_url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)}</a> : b.search_url ? <a href={b.search_url} target="_blank" rel="noreferrer" className="muted">search there</a> : <span className="muted">none</span>}</td>
                <td className="muted" style={{ fontSize: 13 }}>{b.requires.map((r) => r.replace(/_/g, " ")).join(", ") || "a form"}{b.optout_url && <> · <a href={b.optout_url} target="_blank" rel="noreferrer">opt-out page</a></>}</td>
                <td>
                  <form action={act(b.domain)} className="lform">
                    <select name="status" defaultValue={st}>{Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                    <input name="listing_url" defaultValue={l?.listing_url ?? ""} placeholder="Listing link" />
                    <button className="btn">Save</button>
                  </form>
                </td>
              </tr>
            );
          })}
        </tbody></table>
      </div>
  );
}
