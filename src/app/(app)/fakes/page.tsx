import { randomBytes } from "crypto";
import { headers } from "next/headers";
import Link from "next/link";
import { currentContext } from "@/lib/data";
import { PLATFORMS } from "@/lib/platforms";
import { CopyBox } from "@/components/copy-box";

export const dynamic = "force-dynamic";

export default async function Fakes() {
  const { db, client } = await currentContext();
  const { data: full } = await db.from("clients").select("id, name, settings").eq("id", client!.id).single();
  const settings = (full?.settings ?? {}) as { report_token?: string };
  let token = settings.report_token;
  if (!token) {
    token = randomBytes(18).toString("base64url");
    await db.from("clients").update({ settings: { ...settings, report_token: token } }).eq("id", client!.id);
  }
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const link = `${base}/report/${token}`;
  const name = full?.name ?? "me";
  const first = name.split(/\s+/)[0];

  const [{ data: tips }, { count: romanceCount }, { data: names }] = await Promise.all([
    db.from("alerts").select("id, title, status, first_seen, raw").eq("client_id", client!.id).eq("source", "tip").order("first_seen", { ascending: false }).limit(10),
    db.from("alerts").select("id", { count: "exact", head: true }).eq("client_id", client!.id).eq("source", "romance").eq("status", "new"),
    db.from("assets").select("value").eq("client_id", client!.id).eq("type", "name").eq("active", true),
  ]);
  const openTips = (tips ?? []).filter((t) => t.status === "new").length;

  const shortPost = `Heads up: I'm not on any dating apps, and I will never message you asking for money, gift cards, or crypto. If someone using my name or photos contacts you, please don't reply. Report it here and send a screenshot: ${link}`;
  const longPost = `Fake accounts using my name and photos

People sometimes create fake profiles using my name and photos on dating apps, Facebook, Instagram, and messaging apps, usually to ask for money or personal information.

I am not on any dating apps. I will never ask you for money, gift cards, cryptocurrency, or banking details, and I won't ask you to move a conversation to WhatsApp or text.

If an account like this contacts you:
1. Don't reply or send anything.
2. Report it inside the app.
3. Let my team know here, with screenshots if you can: ${link}

Thank you for looking out for me.
${first}`;

  return (
    <>
      <h2>Fake profiles and dating</h2>
      <p className="sub">Fake accounts using {name}&apos;s name or photos, on dating apps, social media, classifieds, and in messages. Goodname searches the open web for these, and the public can report the ones inside apps it can&apos;t see.</p>

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="tile"><div className="k">Reports to review</div><div className="v" style={{ color: openTips ? "var(--crit)" : undefined }}>{openTips}</div><div className="d"><Link href="/queue">Open the review queue</Link></div></div>
        <div className="tile"><div className="k">Dating and scam search hits</div><div className="v">{romanceCount ?? 0}</div><div className="d">waiting for review</div></div>
        <div className="tile"><div className="k">Names searched</div><div className="v">{names?.length ?? 0}</div><div className="d">{(names ?? []).map((n) => n.value).join(", ") || "add a name asset"}</div></div>
      </div>

      <div className="grid g2">
        <div className="card">
          <h3>1. Public report link</h3>
          <p className="sub" style={{ marginBottom: 10 }}>Put this on {first}&apos;s website, link-in-bio, and podcast show notes. Anyone can use it; no account needed. Reports land in the review queue with their screenshots.</p>
          <CopyBox text={link} label="Report link" />
          <p style={{ margin: "10px 0 0" }}><a href={link} target="_blank" rel="noreferrer noopener">Preview the form ↗</a></p>
        </div>
        <div className="card">
          <h3>2. Warning post for followers</h3>
          <p className="sub" style={{ marginBottom: 10 }}>Short version for social posts and stories.</p>
          <CopyBox text={shortPost} label="Short warning post" multiline />
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>Longer version for a website page or newsletter</h3>
        <CopyBox text={longPost} label="Long warning post" multiline />
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>Recent reports from the public</h3>
        {!tips?.length && <div className="empty">No reports yet. Share the link above so people know where to send them.</div>}
        {!!tips?.length && (
          <div className="tw"><table><thead><tr><th>Received</th><th>Report</th><th>Status</th></tr></thead><tbody>
            {tips.map((t) => (
              <tr key={t.id}><td>{new Date(t.first_seen).toLocaleDateString()}</td><td>{t.title}</td><td><span className={`pill ${t.status === "new" ? "action" : ""}`}>{t.status === "new" ? "to review" : t.status}</span></td></tr>
            ))}
          </tbody></table></div>
        )}
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>Where Goodname can and can&apos;t look</h3>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li><b>Searched automatically:</b> public dating and personals sites, Craigslist and other classifieds, scam-warning forums, and pages calling {first} a scammer, all by name. Every public photo of {first} also runs through reverse image search.</li>
          <li><b>Not searchable:</b> Hinge, Bumble, Tinder, Match, Facebook Dating, and private messages. Those only surface when someone reports them with the link above.</li>
          <li><b>Not used, on purpose:</b> face-search services that find people inside dating apps. They are a stalking risk and break the apps&apos; terms.</li>
        </ul>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>How each platform takes impersonation reports</h3>
        <p className="sub" style={{ marginBottom: 10 }}>Approving a fake-profile alert opens a case with a drafted report for the right platform. This is the reference behind those drafts.</p>
        <div className="tw"><table><thead><tr><th>Platform</th><th>How to report</th><th>Who can file</th></tr></thead><tbody>
          {PLATFORMS.map((p) => (
            <tr key={p.key}>
              <td style={{ minWidth: 140 }}><b>{p.label}</b>{p.closed && <div className="src">not visible to Goodname</div>}</td>
              <td>{p.how}{p.link && <> <a href={p.link} target="_blank" rel="noreferrer noopener">{p.linkLabel ?? "Form"} ↗</a></>}<div className="src" style={{ marginTop: 4 }}>Needs: {p.needs}</div></td>
              <td style={{ minWidth: 140 }}>{p.whoCanReport}</td>
            </tr>
          ))}
        </tbody></table></div>
      </div>
    </>
  );
}
