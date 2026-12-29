import { currentContext } from "@/lib/data";

export const dynamic = "force-dynamic";
const labels: Record<string, string> = { proxied: "Behind Cloudflare", dnssec: "DNSSEC", spf: "SPF (-all)", dmarc: "DMARC p=reject", mx: "Mail (MX)", dkim: "DKIM", email_grade: "Email spoofing grade", registrar_lock: "Transfer lock", expiry: "Registration expiry", ssl: "SSL mode", always_https: "Always HTTPS", bot_fight: "Bot Fight Mode" };

export default async function Domains() {
  const { db, client } = await currentContext();
  const since = new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10);
  const [{ data: checks }, { data: stats }, { data: domains }] = await Promise.all([
    db.from("domain_checks").select("*").eq("client_id", client!.id),
    db.from("domain_stats").select("*").eq("client_id", client!.id).gte("day", since),
    db.from("assets").select("value").eq("client_id", client!.id).eq("type", "domain").eq("active", true),
  ]);
  const ds = (domains ?? []).map((d) => d.value);
  const checkNames = [...new Set((checks ?? []).map((c) => c.check_name))].sort((a, b) => Object.keys(labels).indexOf(a) - Object.keys(labels).indexOf(b));
  const req = (stats ?? []).reduce((n, s) => n + Number(s.requests), 0), blk = (stats ?? []).reduce((n, s) => n + Number(s.blocked), 0);
  const reasons: Record<string, number> = {};
  for (const s of stats ?? []) for (const [k, v] of Object.entries(s.by_reason ?? {})) reasons[k] = Math.max(reasons[k] ?? 0, Number(v));
  const pass = (checks ?? []).filter((c) => c.status === "pass").length;
  return (
    <>
      <h2>Domain and site protection</h2>
      <p className="sub">DNS checks run without any key. Traffic and block counts need a read-only Cloudflare token in the client&apos;s integrations.</p>
      <div className="grid g4">
        <div className="tile"><div className="k">Requests, 7 days</div><div className="v">{req.toLocaleString()}</div><div className="d">{stats?.length ? `${new Set(stats.map((s) => s.domain)).size} zones` : "no Cloudflare data yet"}</div></div>
        <div className="tile"><div className="k">Blocked or challenged</div><div className="v" style={{ color: blk ? "var(--warn)" : undefined }}>{blk.toLocaleString()}</div><div className="d">{req ? `${((blk / req) * 100).toFixed(1)}% of traffic` : ""}</div></div>
        <div className="tile"><div className="k">Hardening checks</div><div className="v" style={{ color: checks?.length && pass < checks.length ? "var(--crit)" : undefined }}>{pass} / {checks?.length ?? 0}</div><div className="d">passing</div></div>
        <div className="tile"><div className="k">Domains watched</div><div className="v">{ds.length}</div></div>
      </div>
      {!!Object.keys(reasons).length && (
        <div className="card" style={{ marginTop: 12 }}><h3>Blocked by reason, 7 days</h3>
          <div className="tw"><table><tbody>{Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([k, v]) => <tr key={k}><td>{k}</td><td>{v.toLocaleString()}</td></tr>)}</tbody></table></div>
        </div>
      )}
      <div className="card" style={{ marginTop: 12 }}><h3>Hardening checklist</h3>
        <div className="tw"><table><thead><tr><th>Check</th>{ds.map((d) => <th key={d}>{d}</th>)}</tr></thead><tbody>
          {checkNames.map((cn) => <tr key={cn}><td>{labels[cn] ?? cn}</td>{ds.map((d) => { const c = (checks ?? []).find((x) => x.domain === d && x.check_name === cn); return <td key={d}>{c ? <span className={`pill ${c.status}`} title={c.detail ?? ""}>{c.status}</span> : <span className="pill">–</span>}</td>; })}</tr>)}
          {!checkNames.length && <tr><td colSpan={ds.length + 1} className="empty">No checks yet. Add a domain asset and run a scan.</td></tr>}
        </tbody></table></div>
        <p style={{ margin: "10px 0 0", color: "var(--muted)", fontSize: 13 }}>Not checkable from outside: registrar lock, registrar 2FA, origin firewall. Those stay on the onboarding checklist.</p>
      </div>
    </>
  );
}
