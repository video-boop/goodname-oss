"use client";
import { useState } from "react";
import { findMyAccounts, saveProfile } from "@/lib/crisis-actions";
import { normProfile, type BoardState, type Profile } from "@/lib/crisis";
import type { Candidate } from "@/lib/discover";

// Getting started: type a little, we look for the rest, the person confirms.
// Two screens: (1) name, email, city; (2) review what we found as an editable form.

const LABEL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", x: "X (Twitter)", youtube: "YouTube", linkedin: "LinkedIn", website: "Website", other: "Other" };
const ORDER = ["facebook", "instagram", "tiktok", "x", "youtube", "linkedin", "other"];

const empty = (name: string): Profile => ({ name, other_names: "", emails: [""], phones: [""], city: "", accounts: [], websites: [] });
const withBlanks = (p: Profile): Profile => { const n = normProfile(p); return { ...n, emails: n.emails.length ? n.emails : [""], phones: n.phones.length ? n.phones : [""] }; };

export function ProfileSetup({ token, clientName, board, onSaved, onSkip, gettingStarted }: {
  token: string; clientName: string; board: BoardState; gettingStarted: boolean;
  onSaved: (p: Profile, done: Record<string, string>) => void; onSkip: () => void;
}) {
  const [p, setP] = useState<Profile>(board.profile ? withBlanks(board.profile) : empty(clientName));
  const [phase, setPhase] = useState<"find" | "review">(board.profile ? "review" : "find");
  const [found, setFound] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const set = (k: keyof Profile, v: string) => setP({ ...p, [k]: v });

  async function find() {
    setBusy(true); setMsg(null);
    const r = await findMyAccounts(token, { name: p.name, email: p.emails[0] ?? "", city: p.city });
    setBusy(false);
    if (!r.ok) { setMsg(r.error); return; }
    setFound(r.candidates);
    // Merge results into the form. Strong matches start checked; everything else waits for the person.
    const accounts = [...p.accounts];
    const websites = [...p.websites];
    for (const c of r.candidates) {
      if (c.kind === "handle" && !accounts.some((a) => a.platform === c.platform && a.value.toLowerCase() === c.value.toLowerCase())) accounts.push({ platform: c.platform, value: c.value, url: c.url, mine: c.strong });
      if (c.kind === "domain" && !websites.some((w) => w.value === c.value)) websites.push({ value: c.value, mine: c.strong });
    }
    setP({ ...p, accounts, websites });
    if (!r.searched) setMsg("We couldn't search automatically right now. Add your accounts below and we'll take it from there.");
    else if (!r.candidates.length) setMsg("We didn't find accounts under that name. Add yours below.");
    setPhase("review");
  }

  async function save() {
    setBusy(true); setMsg(null);
    const r = await saveProfile(token, p);
    setBusy(false);
    if (!r.ok) { setMsg(r.error); return; }
    onSaved(r.profile, r.done);
  }

  const first = clientName.split(/\s+/)[0];
  if (phase === "find") {
    return (
      <div className="gq">
        <div className="gq-k">{gettingStarted ? "Getting started" : "Your profile"}</div>
        <h1>Let&apos;s find your accounts, so you don&apos;t have to type them.</h1>
        <p>Give us three things. We&apos;ll look up your social media and website, and you just tell us which ones are yours.</p>
        <div className="gform">
          <div><label htmlFor="pf-name">Your full name</label><input id="pf-name" value={p.name} autoComplete="name" onChange={(e) => set("name", e.target.value)} /></div>
          <div><label htmlFor="pf-email">Your email address</label><input id="pf-email" type="email" value={p.emails[0] ?? ""} autoComplete="email" onChange={(e) => setP({ ...p, emails: [e.target.value, ...p.emails.slice(1)] })} /></div>
          <div><label htmlFor="pf-city">City and state <span className="gopt">(helps tell you apart from people with the same name)</span></label><input id="pf-city" value={p.city} placeholder="Springfield, IL" autoComplete="address-level2" onChange={(e) => set("city", e.target.value)} /></div>
        </div>
        <div className="gq-row">
          <button className="gbtn primary" disabled={busy || p.name.trim().length < 3} onClick={find}>{busy ? "Looking..." : "Find my accounts"}</button>
          <button className="glink" onClick={gettingStarted ? onSkip : () => setPhase("review")}>{gettingStarted ? "Skip for now" : "Enter them myself"}</button>
        </div>
        {busy && <p className="gq-busy">Searching. This takes about 15 seconds.</p>}
        {msg && <div className="gmsg">{msg}</div>}
      </div>
    );
  }

  const groups = ORDER.map((pl) => ({ pl, items: p.accounts.map((a, i) => ({ a, i })).filter(({ a }) => a.platform === pl) })).filter((g) => g.items.length);
  const updAcc = (i: number, patch: Partial<Profile["accounts"][number]>) => setP({ ...p, accounts: p.accounts.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const updWeb = (i: number, patch: Partial<Profile["websites"][number]>) => setP({ ...p, websites: p.websites.map((w, j) => (j === i ? { ...w, ...patch } : w)) });
  const snippet = (url?: string) => found.find((f) => f.url === url);

  return (
    <div className="gprof">
      <div className="gq-k">{gettingStarted ? "Getting started" : "Your profile"}</div>
      <h1>{found.length ? `Here's what we found, ${first}.` : "Your profile"}</h1>
      <p className="gprof-sub">{found.length ? "Tick the ones that are yours and untick any that aren't. Change anything that's wrong. We only watch what you tick." : "Everything we watch for you. Change anything here and save."}</p>

      <section>
        <h2>About you</h2>
        <div className="gform two">
          <div><label>Full name</label><input value={p.name} onChange={(e) => set("name", e.target.value)} /></div>
          <div><label>City and state</label><input value={p.city} onChange={(e) => set("city", e.target.value)} /></div>
          <div className="span"><ListInput label="Email addresses" hint="every one you use, including old ones" type="email" placeholder="you@example.com" values={p.emails} addText="Add another email" onChange={(emails) => setP({ ...p, emails })} /></div>
          <div className="span"><ListInput label="Phone numbers" hint="mobile and any others" type="tel" placeholder="(555) 555-1234" values={p.phones} addText="Add another number" onChange={(phones) => setP({ ...p, phones })} /></div>
          <div className="span"><label>Other names people know you by <span className="gopt">(nickname, maiden name, business name; one per line)</span></label><textarea rows={2} value={p.other_names} onChange={(e) => set("other_names", e.target.value)} /></div>
        </div>
      </section>

      <section>
        <h2>Social media</h2>
        {groups.length === 0 && <p className="gprof-sub">None yet. Add yours below.</p>}
        {groups.map((g) => (
          <div key={g.pl} className="gacc-g">
            <h3>{LABEL[g.pl]}</h3>
            {g.items.map(({ a, i }) => { const f = snippet(a.url); return (
              <div key={i} className={`gacc ${a.mine ? "mine" : ""}`}>
                <button className="gcheck" role="checkbox" aria-checked={a.mine} aria-label={`This is mine: ${a.value}`} onClick={() => updAcc(i, { mine: !a.mine })}>{a.mine ? "✓" : ""}</button>
                <div className="gacc-b">
                  <input value={a.value} aria-label={`${LABEL[g.pl]} username`} onChange={(e) => updAcc(i, { value: e.target.value })} />
                  {f && <div className="gacc-s">{f.title}{f.strong ? "" : " · not sure this is you"}</div>}
                  {a.url && <a href={a.url} target="_blank" rel="noreferrer noopener" className="gout">Look at it ↗</a>}
                </div>
              </div>
            ); })}
          </div>
        ))}
        <AddAccount onAdd={(platform, value) => setP({ ...p, accounts: [...p.accounts, { platform, value, mine: true }] })} />
      </section>

      <section>
        <h2>Websites</h2>
        {p.websites.map((w, i) => (
          <div key={i} className={`gacc ${w.mine ? "mine" : ""}`}>
            <button className="gcheck" role="checkbox" aria-checked={w.mine} aria-label={`This is mine: ${w.value}`} onClick={() => updWeb(i, { mine: !w.mine })}>{w.mine ? "✓" : ""}</button>
            <div className="gacc-b"><input value={w.value} aria-label="Website" onChange={(e) => updWeb(i, { value: e.target.value })} /></div>
          </div>
        ))}
        <button className="glink" onClick={() => setP({ ...p, websites: [...p.websites, { value: "", mine: true }] })}>Add a website</button>
      </section>

      <div className="gprof-f">
        <button className="gbtn primary" disabled={busy} onClick={save}>{busy ? "Saving..." : "Save and start watching"}</button>
        {phase === "review" && <button className="glink" onClick={() => setPhase("find")}>Search again</button>}
        {gettingStarted && <button className="glink" onClick={onSkip}>Skip for now</button>}
      </div>
      {msg && <div className="gmsg">{msg}</div>}
      <p className="gfoot">This goes only to your team. We use it to watch for fake accounts and leaks; we never post or log in as you.</p>
    </div>
  );
}

function AddAccount({ onAdd }: { onAdd: (platform: string, value: string) => void }) {
  const [platform, setPlatform] = useState("instagram");
  const [value, setValue] = useState("");
  return (
    <div className="gadd">
      <select value={platform} aria-label="Platform" onChange={(e) => setPlatform(e.target.value)}>{ORDER.map((pl) => <option key={pl} value={pl}>{LABEL[pl]}</option>)}</select>
      <input value={value} placeholder="username or profile link" aria-label="Username" onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && value.trim()) { onAdd(platform, value.trim()); setValue(""); } }} />
      <button className="gbtn" disabled={!value.trim()} onClick={() => { onAdd(platform, value.trim()); setValue(""); }}>Add</button>
    </div>
  );
}

function ListInput({ label, hint, type, placeholder, values, addText, onChange }: { label: string; hint: string; type: string; placeholder: string; values: string[]; addText: string; onChange: (v: string[]) => void }) {
  const list = values.length ? values : [""];
  return (
    <div className="glist">
      <label>{label} <span className="gopt">({hint})</span></label>
      {list.map((v, i) => (
        <div key={i} className="glist-row">
          <input type={type} value={v} placeholder={placeholder} aria-label={`${label} ${i + 1}`} onChange={(e) => onChange(list.map((x, j) => (j === i ? e.target.value : x)))} />
          {list.length > 1 && <button type="button" className="gx" aria-label={`Remove ${v || "this one"}`} onClick={() => onChange(list.filter((_, j) => j !== i))}>×</button>}
        </div>
      ))}
      <button type="button" className="glink" onClick={() => onChange([...list, ""])}>{addText}</button>
    </div>
  );
}
