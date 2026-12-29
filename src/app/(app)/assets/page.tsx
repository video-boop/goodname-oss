import { currentContext } from "@/lib/data";
import { addAsset, toggleAsset, scanNow } from "@/lib/actions";
import { SCANNERS } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
const keyFor: Record<string, string | undefined> = { websearch: process.env.SERPER_API_KEY || process.env.BRAVE_API_KEY, romance: process.env.SERPER_API_KEY || process.env.BRAVE_API_KEY, watched_sites: process.env.SERPER_API_KEY || process.env.BRAVE_API_KEY, yandex: process.env.SERPAPI_API_KEY, usernames: "free", maigret: "worker", openosint: "worker", lookalike: "free", lens: process.env.SERPER_API_KEY, tineye: process.env.TINEYE_API_KEY, hibp: process.env.HIBP_API_KEY, youtube: process.env.YOUTUBE_API_KEY, domain: "ok", cloudflare: process.env.CLOUDFLARE_API_TOKEN ?? "per-client" };

export default async function Assets() {
  const { db, client } = await currentContext();
  const { data: assets } = await db.from("assets").select("*").eq("client_id", client!.id).order("type").order("value");
  return (
    <>
      <h2>Monitored assets</h2>
      <p className="sub">What the scanners watch for {client!.name}. Each asset is picked up by every scanner that handles its type.</p>
      <form action={scanNow.bind(null, client!.id)} className="actions" style={{ marginBottom: 12, marginTop: 0 }}><button className="btn primary">Scan now</button><span className="src" style={{ alignSelf: "center" }}>Runs every scanner on every active asset. Takes up to a minute.</span></form>
      <div className="grid g2">
        <div className="card">
          <div className="tw"><table><thead><tr><th>Asset</th><th>Type</th><th>Scanners</th><th>Cadence</th><th>Last run</th><th></th></tr></thead><tbody>
            {(assets ?? []).map((a) => (
              <tr key={a.id} style={{ opacity: a.active ? 1 : 0.5 }}>
                <td style={{ overflowWrap: "anywhere" }}>{a.value}{a.platform ? <span className="src"> {a.platform}</span> : null}</td><td>{a.type}</td>
                <td>{SCANNERS.filter((s) => s.handles(a)).map((s) => s.name).join(", ") || "none"}</td>
                <td>{a.cadence_minutes >= 1440 ? `${a.cadence_minutes / 1440} d` : `${a.cadence_minutes / 60} h`}</td>
                <td>{a.last_scanned_at ? new Date(a.last_scanned_at).toLocaleString() : "never"}</td>
                <td><form action={toggleAsset.bind(null, a.id, !a.active)}><button className="btn ghost">{a.active ? "Pause" : "Resume"}</button></form></td>
              </tr>
            ))}
            {!assets?.length && <tr><td colSpan={6} className="empty">No assets yet.</td></tr>}
          </tbody></table></div>
        </div>
        <div>
          <form action={addAsset} className="card" style={{ display: "grid", gap: 10 }}>
            <h3>Add asset</h3>
            <input type="hidden" name="client_id" value={client!.id} />
            <div><label htmlFor="type">Type</label><select id="type" name="type">{["name", "brand", "handle", "image", "domain", "email", "phone", "keyword"].map((t) => <option key={t}>{t}</option>)}</select></div>
            <div><label htmlFor="value">Value</label><input id="value" name="value" required placeholder="Jane Example / @handle / example.com / email" /></div>
            <div><label htmlFor="platform">Platform (handles only)</label><select id="platform" name="platform"><option value="">none</option>{["youtube", "instagram", "tiktok", "x", "facebook"].map((p) => <option key={p}>{p}</option>)}</select></div>
            <div><label htmlFor="image_url">Image URL (images only)</label><input id="image_url" name="image_url" placeholder="https://.../headshot.jpg" /></div>
            <div><label htmlFor="cadence">Cadence</label><select id="cadence" name="cadence_minutes" defaultValue="1440"><option value="60">hourly</option><option value="360">every 6 h</option><option value="1440">daily</option><option value="10080">weekly</option></select></div>
            <div className="actions"><button className="btn primary">Add</button></div>
          </form>
          <div className="card" style={{ marginTop: 12 }}>
            <h3>Scanner keys</h3>
            <div className="tw"><table><tbody>
              {SCANNERS.map((s) => <tr key={s.name}><td>{s.name}</td><td><span className={`pill ${keyFor[s.name] ? "ok" : "warn"}`}>{keyFor[s.name] ? "configured" : "missing key"}</span></td></tr>)}
            </tbody></table></div>
          </div>
        </div>
      </div>
    </>
  );
}
