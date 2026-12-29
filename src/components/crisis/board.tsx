"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { QUESTIONS, STOPS, FACTS, progress, progressSentence, isFirst, normProfile, type Answers, type BoardState, type Item, type ImageCheck } from "@/lib/crisis";
import { startBoard, setItemDone, setItemNote, setFacts, prepareUploads, finishPhotos, finishCheck, checkEmailSites } from "@/lib/crisis-actions";
import { boardListings, boardFindListings, boardMarkRequested } from "@/lib/listing-actions";
import type { ListingRow } from "@/lib/listings";
import { useEffect } from "react";
import { ProfileSetup } from "./profile";
import { GUIDES, GUIDED_ITEMS, emailProvider, type Guide } from "@/lib/guides";
import { BoardMap } from "./board-map";
import { RoadStrip } from "./road-strip";

type Props = { token: string; clientName: string; from: string; board: BoardState | null; reportLink: string | null; warnPost: string };

export function CrisisBoard({ token, clientName, from, board: initial, reportLink, warnPost }: Props) {
  const [board, setBoard] = useState<BoardState | null>(initial);
  const [view, setView] = useState<"interview" | "profile" | "board">(!initial ? "interview" : "board");
  const [gettingStarted, setGettingStarted] = useState(false);
  if (view === "interview" || !board) {
    return <Interview initial={board?.answers} first={clientName.split(/\s+/)[0]} from={from} onDone={async (answers) => {
      await startBoard(token, answers);
      const firstTime = !board;
      setBoard((b) => ({ started_at: b?.started_at ?? new Date().toISOString(), done: b?.done ?? {}, notes: b?.notes ?? {}, facts: b?.facts ?? {}, checks: b?.checks ?? [], photos: b?.photos ?? [], profile: b?.profile, answers }));
      // First time through: getting started (find their accounts) comes right after the interview.
      setGettingStarted(firstTime);
      setView(firstTime ? "profile" : "board");
    }} />;
  }
  if (view === "profile") {
    return <ProfileSetup token={token} clientName={clientName} board={board} gettingStarted={gettingStarted}
      onSaved={(profile, done) => { setBoard((b) => b && ({ ...b, profile, done: { ...b.done, ...done } })); setView("board"); }}
      onSkip={() => setView("board")} />;
  }
  return <Board token={token} clientName={clientName} board={board} setBoard={setBoard} reportLink={reportLink} warnPost={warnPost} redo={() => setView("interview")} openProfile={() => { setGettingStarted(false); setView("profile"); }} />;
}

// --- interview: one question at a time --------------------------------------------------------------------------

function Interview({ initial, first, from, onDone }: { initial?: Answers; first: string; from: string; onDone: (a: Answers) => Promise<void> }) {
  const [step, setStep] = useState(-1);
  const [answers, setAnswers] = useState<Answers>(initial ?? {});
  const [busy, setBusy] = useState(false);
  if (step === -1) {
    return (
      <div className="gq gwelcome">
        <h1>{first}, this page is yours.</h1>
        <p>{from ? `${from} set it up` : "It was set up"} to walk you through getting this handled, one step at a time. There&apos;s no login and nothing to install.</p>
        <ul className="gpromise">
          <li><Shield /><span>Only you and your team can see what you enter here.</span></li>
          <li><Clock /><span>Most steps take a few minutes. Stop whenever you like and come back.</span></li>
          <li><Lock /><span>We never ask for passwords or full account numbers.</span></li>
        </ul>
        <button className="gbtn primary big" onClick={() => setStep(0)}>Start</button>
        <p className="gopt" style={{ textAlign: "center" }}>Six quick questions first, so we only show the steps that apply to you.</p>
      </div>
    );
  }
  const q = QUESTIONS[step];
  const pick = async (a: "yes" | "no" | "unsure") => {
    const next = { ...answers, [q.id]: a };
    setAnswers(next);
    if (step < QUESTIONS.length - 1) { setStep(step + 1); return; }
    setBusy(true);
    await onDone(next);
  };
  return (
    <div className="gq">
      <div className="gq-dots" aria-label={`Question ${step + 1} of ${QUESTIONS.length}`}>
        {QUESTIONS.map((x, i) => <span key={x.id} className={i < step ? "done" : i === step ? "on" : ""} />)}
      </div>
      <div className="gq-k">Question {step + 1} of {QUESTIONS.length}</div>
      <h1>{q.ask}</h1>
      <p>{q.hint}</p>
      <div className="gq-a">
        {(["yes", "no", "unsure"] as const).map((a) => (
          <button key={a} disabled={busy} className={`gbtn ${answers[q.id] === a ? "picked" : ""}`} onClick={() => pick(a)}>{a === "unsure" ? "Not sure" : a === "yes" ? "Yes" : "No"}</button>
        ))}
      </div>
      {busy && <p className="gq-busy">Building your board...</p>}
      {step > 0 && !busy && <button className="glink" onClick={() => setStep(step - 1)}>Back</button>}
    </div>
  );
}

const Shield = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6z"/></svg>;
const Clock = () => <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>;
const Lock = () => <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>;

// --- the board ----------------------------------------------------------------------------------------------------

type BoardProps = { token: string; clientName: string; board: BoardState; setBoard: (f: (b: BoardState | null) => BoardState | null) => void; reportLink: string | null; warnPost: string; redo: () => void; openProfile: () => void };

function Board({ token, clientName, board, setBoard, reportLink, warnPost, redo, openProfile }: BoardProps) {
  const p = useMemo(() => progress(board), [board]);
  const [open, setOpen] = useState(Math.min(p.current, STOPS.length - 1));
  const [focusId, setFocusId] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const [, start] = useTransition();
  const allDone = p.current >= STOPS.length;
  const stop = p.stops[open];

  const toggle = (id: string, on: boolean) => {
    setBoard((b) => b && ({ ...b, done: on ? { ...b.done, [id]: new Date().toISOString() } : Object.fromEntries(Object.entries(b.done).filter(([k]) => k !== id)) }));
    start(() => setItemDone(token, id, on));
  };
  const markLocal = (id: string) => setBoard((b) => b && ({ ...b, done: { ...b.done, [id]: b.done[id] ?? new Date().toISOString() } }));

  // Items at this stop: do-first ones first. The focus is one open item; the rest wait underneath.
  const ordered = [...stop.items].sort((a, b) => Number(isFirst(b, board.answers)) - Number(isFirst(a, board.answers)));
  const todo = ordered.filter((it) => !board.done[it.id]);
  const finished = ordered.filter((it) => !!board.done[it.id]);
  const focus = todo.find((it) => it.id === focusId) ?? finished.find((it) => it.id === focusId) ?? todo[0] ?? null;
  const goStop = (i: number) => { setOpen(i); setFocusId(null); setShowMap(false); requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })); };
  const advance = (after: string) => {
    const rest = todo.filter((it) => it.id !== after);
    if (rest.length) { setFocusId(rest[0].id); return; }
    if (open < STOPS.length - 1) goStop(open + 1);
  };
  const stripStops = p.stops.map((s) => ({ id: s.stop.id, name: s.stop.name, done: s.complete, urgent: s.urgent }));

  return (
    <div className="gwrap">
      <div className="ghead">
        <div>
          <div className="gq-k">{clientName.split(/\s+/)[0]}&apos;s board</div>
          <p className="gsay">{progressSentence(p)}</p>
        </div>
        <div className="gscore"><b>{p.done}</b> of {p.total} done</div>
      </div>
      <div className="gsegs" aria-hidden="true">{p.stops.map((s, i) => <span key={s.stop.id} className={s.complete ? "done" : i === p.current ? "on" : ""} />)}</div>

      <div className={`gmap-mini ${showMap ? "hide" : ""}`}><div className="gmap-board"><RoadStrip stops={stripStops} current={p.current} onOpen={goStop} /></div></div>
      <div className={`gmap-full ${showMap ? "show" : ""}`}><BoardMap p={p} done={board.done} open={open} onOpen={goStop} /></div>
      <button className="glink gmap-toggle" onClick={() => setShowMap(!showMap)}>{showMap ? "Hide the full board" : "See every step on the board"}</button>

      <section className="gpanel" ref={panelRef}>
        <div className="gpanel-h">
          <div className="gq-k">{stop.stop.name}, stop {open + 1} of {STOPS.length}{todo.length ? ` · ${stop.done + 1} of ${stop.total}` : ""}</div>
          {!focus && <><h2>{stop.complete ? "This stop is done." : stop.stop.title}</h2><p>{stop.complete ? "Nothing left here. Carry on to the next stop." : stop.stop.why}</p></>}
        </div>
        {focus && (
          <ItemRow key={focus.id} item={focus} token={token} board={board} first={isFirst(focus, board.answers)} done={!!board.done[focus.id]} toggle={toggle} markLocal={markLocal} setBoard={setBoard} reportLink={reportLink} warnPost={warnPost} clientName={clientName} openProfile={openProfile}
            focus onDone={() => { toggle(focus.id, true); advance(focus.id); }} onSkip={() => advance(focus.id)} />
        )}
        {todo.filter((it) => it.id !== focus?.id).length > 0 && (
          <div className="gqueue">
            <div className="gqueue-h">Coming up at this stop</div>
            {todo.filter((it) => it.id !== focus?.id).map((it) => (
              <button key={it.id} className="gqueue-row" onClick={() => setFocusId(it.id)}><span className="gqueue-dot" aria-hidden="true" /><span>{it.label}</span>{isFirst(it, board.answers) && <span className="gfirst">Do first</span>}</button>
            ))}
          </div>
        )}
        {finished.length > 0 && (
          <details className="gqueue gdone-list">
            <summary className="gqueue-h">Done at this stop ({finished.length})</summary>
            {finished.map((it) => (
              <button key={it.id} className="gqueue-row done" onClick={() => setFocusId(it.id)}><span className="gqueue-dot" aria-hidden="true">✓</span><span>{it.label}</span></button>
            ))}
          </details>
        )}
        {stop.stop.id === "report" && <Facts token={token} board={board} setBoard={setBoard} />}
        <div className="gpanel-f">
          {open > 0 && <button className="gbtn" onClick={() => goStop(open - 1)}>Previous stop</button>}
          {open < STOPS.length - 1 && <button className={`gbtn ${stop.complete ? "primary" : ""}`} onClick={() => goStop(open + 1)}>Next stop</button>}
          {stop.stop.id === "report" && <Link className="gbtn primary" href={`/board/${token}/report`}>Open your case report</Link>}
          {allDone && <span className="gsaved">You made it home.</span>}
        </div>
      </section>

      <p className="gfoot">
        Your team sees your progress and what you enter here. Don&apos;t type passwords or full account numbers anywhere on this page.
        {" "}<button className="glink" onClick={redo}>Change my interview answers</button>
      </p>
    </div>
  );
}

function ItemRow(props: { item: Item; token: string; board: BoardState; first: boolean; done: boolean; toggle: (id: string, on: boolean) => void; markLocal: (id: string) => void; setBoard: BoardProps["setBoard"]; reportLink: string | null; warnPost: string; clientName: string; openProfile: () => void; focus?: boolean; onDone?: () => void; onSkip?: () => void }) {
  const { item, token, board, first, done, toggle, focus } = props;
  const [note, setNote] = useState(board.notes[item.id] ?? "");
  const [saved, setSaved] = useState(false);
  return (
    <div className={`gitem ${done ? "done" : ""} ${focus ? "focus" : ""}`}>
      {!focus && <button className="gcheck" role="checkbox" aria-checked={done} aria-label={done ? `Mark not done: ${item.label}` : `Mark done: ${item.label}`} onClick={() => toggle(item.id, !done)}>{done ? "✓" : ""}</button>}
      <div className="gitem-b">
        {focus ? <h2 className="gitem-h">{item.label}{first && !done && <span className="gfirst">Do this first</span>}</h2> : <div className="gitem-t">{item.label}{first && !done && <span className="gfirst">Do this first</span>}</div>}
        <div className="gitem-d">{item.detail}</div>
        {item.link && <a className="gout" href={item.link.href} target="_blank" rel="noreferrer noopener">{item.link.text} ↗</a>}
        {item.tool && <ToolBox {...props} />}
        {GUIDED_ITEMS[item.id] && <GuideList item={item} board={board} toggle={toggle} />}
        {item.note && (
          <div className="gnote">
            <input value={note} placeholder={`Write down: ${item.note.toLowerCase()}`} onChange={(e) => { setNote(e.target.value); setSaved(false); }}
              onBlur={async () => { if (note !== (board.notes[item.id] ?? "")) { props.setBoard((b) => b && ({ ...b, notes: { ...b.notes, [item.id]: note } })); await setItemNote(token, item.id, note); setSaved(true); } }} />
            {saved && <span className="gsaved">Saved to your case</span>}
          </div>
        )}
        {focus && (
          <div className="gfocus-f">
            {done
              ? <button className="gbtn" onClick={() => toggle(item.id, false)}>Mark not done</button>
              : <><button className="gbtn primary big" onClick={props.onDone}>Done, next step</button><button className="gbtn" onClick={props.onSkip}>Skip for now</button></>}
          </div>
        )}
      </div>
    </div>
  );
}

// --- per-app how-to: one row per app, carrier, or email provider, each with its own check -------------------

function guidesFor(itemId: string, board: BoardState): { shown: Guide[]; more: Guide[] } {
  const group = GUIDED_ITEMS[itemId];
  const all = GUIDES[group];
  const p = board.profile ? normProfile(board.profile) : null;
  let mine: string[] = [];
  if (group === "social") mine = (p?.accounts ?? []).filter((a) => a.mine).map((a) => a.platform);
  if (group === "email") mine = (p?.emails ?? []).filter(Boolean).map(emailProvider);
  const shown = mine.length ? all.filter((g) => mine.includes(g.id)) : group === "social" ? all.filter((g) => ["facebook", "instagram"].includes(g.id)) : all;
  return { shown, more: all.filter((g) => !shown.includes(g)) };
}

function GuideList({ item, board, toggle }: { item: Item; board: BoardState; toggle: (id: string, on: boolean) => void }) {
  const { shown, more } = guidesFor(item.id, board);
  const [extra, setExtra] = useState<string[]>(() => more.filter((g) => board.done[`${item.id}:${g.id}`]).map((g) => g.id));
  const list = [...shown, ...more.filter((g) => extra.includes(g.id))];
  const doneCount = list.filter((g) => board.done[`${item.id}:${g.id}`]).length;
  const tick = (g: Guide, on: boolean) => {
    toggle(`${item.id}:${g.id}`, on);
    // Finishing every app on the list checks off the step itself.
    // Carriers: you only have one, so finishing yours finishes the step.
    const allDone = GUIDED_ITEMS[item.id] === "carrier" ? on : list.every((x) => (x.id === g.id ? on : !!board.done[`${item.id}:${x.id}`]));
    if (on && allDone && !board.done[item.id]) toggle(item.id, true);
  };
  const noun = GUIDED_ITEMS[item.id] === "carrier" ? "carrier" : GUIDED_ITEMS[item.id] === "email" ? "email account" : "app";
  return (
    <div className="gguides">
      <div className="gguides-h">{GUIDED_ITEMS[item.id] === "carrier" ? "Open the carrier you use" : `${doneCount} of ${list.length} done`}</div>
      {list.map((g) => {
        const key = `${item.id}:${g.id}`;
        const isDone = !!board.done[key];
        return (
          <details key={g.id} className={`gguide ${isDone ? "done" : ""}`}>
            <summary>
              <span className="gguide-dot" aria-hidden="true">{isDone ? "✓" : ""}</span>
              <span className="gguide-name">{g.label}</span>
              <span className="gguide-open">{isDone ? "Done" : "Show me how"}</span>
            </summary>
            <div className="gguide-b">
              <ol>{g.steps.map((s) => <li key={s}>{s}</li>)}</ol>
              {g.devices && <><h4>Then sign out of devices you don&apos;t recognize</h4><ol>{g.devices.map((s) => <li key={s}>{s}</li>)}</ol></>}
              {g.link && <a className="gout" href={g.link.href} target="_blank" rel="noreferrer noopener">{g.link.text} ↗</a>}
              <button className={`gbtn ${isDone ? "" : "primary"}`} onClick={() => tick(g, !isDone)}>{isDone ? "Mark not done" : `I did this for ${g.label}`}</button>
            </div>
          </details>
        );
      })}
      {more.filter((g) => !extra.includes(g.id)).length > 0 && (
        <div className="gguides-more">
          <span>Use another {noun}?</span>
          {more.filter((g) => !extra.includes(g.id)).map((g) => <button key={g.id} className="gchip" onClick={() => setExtra([...extra, g.id])}>+ {g.label}</button>)}
        </div>
      )}
    </div>
  );
}

// --- email account check ----------------------------------------------------------------------------------------

function EmailSitesTool({ token, board, setBoard, markLocal, openProfile }: { token: string; board: BoardState; setBoard: BoardProps["setBoard"]; markLocal: () => void; openProfile: () => void }) {
  const emails = board.profile ? normProfile(board.profile).emails.filter(Boolean) : [];
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (!emails.length) return <div className="gtool"><div className="gmsg">Add your email addresses to your profile first.</div><button className="gbtn" onClick={openProfile}>Open your profile</button></div>;
  const run = async (email: string) => {
    setBusy(email); setMsg(null);
    const r = await checkEmailSites(token, email);
    setBusy(null);
    if (!r.ok) { setMsg(r.error); return; }
    setBoard((b) => b && ({ ...b, email_sites: [...(b.email_sites ?? []).filter((x) => x.email !== email), r.entry] }));
    markLocal();
  };
  return (
    <div className="gtool">
      {emails.map((email) => {
        const res = (board.email_sites ?? []).find((x) => x.email === email.toLowerCase());
        return (
          <div key={email} className="gemail">
            <div className="gemail-h"><b>{email}</b>
              <button className={`gbtn ${res ? "" : "primary"}`} disabled={!!busy} onClick={() => run(email)}>{busy === email ? "Checking, about 30 seconds..." : res ? "Check again" : "Check this email"}</button>
            </div>
            {res && (
              <div className="gemail-r">
                {res.found.length ? <p>Signed up on <b>{res.found.length}</b> of the {res.checked} sites we checked:</p> : <p>Not found on any of the {res.checked - res.unchecked} sites we could check.</p>}
                {res.found.length > 0 && <div className="gemail-list">{res.found.map((f) => <span key={f.domain} className="gchip">{f.domain}</span>)}</div>}
                {res.unchecked > 0 && <p className="gopt">{res.unchecked} sites didn&apos;t answer, so we couldn&apos;t check them. That isn&apos;t a &quot;no.&quot;</p>}
                <p className="gopt">Checked {new Date(res.at).toLocaleDateString()}. Don&apos;t recognize one? Sign in there (or use its password reset), and close the account or change its password.</p>
              </div>
            )}
          </div>
        );
      })}
      {msg && <div className="gmsg">{msg}</div>}
    </div>
  );
}

// --- people-search listings --------------------------------------------------------------------------------------

function BrokersTool({ token, markLocal }: { token: string; markLocal: () => void }) {
  const [rows, setRows] = useState<ListingRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = async () => setRows(await boardListings(token));
  useEffect(() => { load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (rows ?? []).filter((r) => ["found", "reappeared"].includes(r.listing!.status));
  const sent = (rows ?? []).filter((r) => r.listing!.status === "requested");
  const gone = (rows ?? []).filter((r) => r.listing!.status === "removed");
  return (
    <div className="gtool" style={{ maxWidth: 640 }}>
      {rows === null ? <div className="gopt">Loading...</div> : rows.length === 0 ? (
        <>
          <div className="gmsg">We haven&apos;t looked for you on these sites yet.</div>
          <button className="gbtn primary" disabled={busy} onClick={async () => { setBusy(true); const r = await boardFindListings(token); setBusy(false); if (!r.ok) setMsg(r.error); else { setMsg(`Checked ${r.checked} sites, found ${r.found}.`); load(); } }}>{busy ? "Looking, about a minute..." : "Look for me on people-search sites"}</button>
        </>
      ) : (
        <>
          <div className="gmsg">{open.length ? `Found on ${open.length} site${open.length === 1 ? "" : "s"}. ${sent.length ? `${sent.length} removal${sent.length === 1 ? "" : "s"} sent. ` : ""}${gone.length ? `${gone.length} gone.` : ""}` : sent.length ? `All ${sent.length} removals sent. We check again in six weeks.` : `Nothing found right now. ${gone.length ? `${gone.length} removed so far.` : ""}`}</div>
          {open.map((r) => (
            <details key={r.broker.domain} className="gguide">
              <summary><span className="gguide-dot" aria-hidden="true" /><span className="gguide-name">{r.broker.name}</span><span className="gguide-open">Show me how</span></summary>
              <div className="gguide-b">
                {r.listing!.listing_url && <a className="gout" href={r.listing!.listing_url} target="_blank" rel="noreferrer noopener">Your listing on {r.broker.name} ↗</a>}
                <ol>{r.steps.map((st) => <li key={st}>{st}</li>)}</ol>
                {r.broker.optout_url && <a className="gout" href={r.broker.optout_url} target="_blank" rel="noreferrer noopener">Opt-out page ↗</a>}
                <button className="gbtn primary" onClick={async () => { await boardMarkRequested(token, r.broker.domain); markLocal(); load(); }}>I sent the request</button>
              </div>
            </details>
          ))}
          {sent.length > 0 && <div className="gemail-list">{sent.map((r) => <span key={r.broker.domain} className="gchip">{r.broker.name}: sent</span>)}</div>}
        </>
      )}
      {msg && <div className="gopt">{msg}</div>}
    </div>
  );
}

// --- inline tools -------------------------------------------------------------------------------------------------

function ToolBox(props: { item: Item; token: string; board: BoardState; markLocal: (id: string) => void; setBoard: BoardProps["setBoard"]; reportLink: string | null; warnPost: string; clientName: string; openProfile: () => void }) {
  const { item, token, markLocal } = props;
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (item.tool === "profile") return <ProfileSummary item={item} board={props.board} open={props.openProfile} />;
  if (item.tool === "photos") return <Upload kind="photos" token={token} cta="Add photos" busy={busy} setBusy={setBusy} msg={msg} setMsg={setMsg} onDone={async (ups) => { const r = await finishPhotos(token, ups.map((u) => u.path)); markLocal(item.id); return `Added ${r.added} photo${r.added === 1 ? "" : "s"}. We'll watch for them being reused.`; }} />;
  if (item.tool === "check") return <CheckTool {...props} busy={busy} setBusy={setBusy} msg={msg} setMsg={setMsg} />;
  if (item.tool === "emailsites") return <EmailSitesTool token={token} board={props.board} setBoard={props.setBoard} markLocal={() => markLocal(item.id)} openProfile={props.openProfile} />;
  if (item.tool === "brokers") return <BrokersTool token={token} markLocal={() => markLocal(item.id)} />;
  if (item.tool === "footprint") return <div className="gtool"><a className="gbtn primary" href={`/board/${token}/footprint`} onClick={() => markLocal(item.id)}>Open my footprint report</a></div>;
  if (item.tool === "reportlink") return props.reportLink ? <Copy text={props.reportLink} label="Copy link" /> : <div className="gmsg">Your team hasn&apos;t set up your report link yet.</div>;
  if (item.tool === "warnpost") return <Copy text={props.warnPost} label="Copy post" long />;
  return null;
}

function ProfileSummary({ item, board, open }: { item: Item; board: BoardState; open: () => void }) {
  const p = board.profile;
  const line = !p ? "" : item.id === "assets_name"
    ? [p.name, ...p.accounts.filter((a) => a.mine).map((a) => `${a.value} (${a.platform})`)].filter(Boolean).join(", ")
    : item.id === "leaks" ? (() => { const n = normProfile(p); return [...n.emails, ...n.phones].filter(Boolean).join(", "); })()
    : p.websites.filter((w) => w.mine).map((w) => w.value).join(", ");
  return (
    <div className="gtool">
      {line ? <div className="gmsg">Watching: {line}</div> : null}
      <button className={`gbtn ${line ? "" : "primary"}`} onClick={open}>{p ? "Review your profile" : "Find my accounts"}</button>
    </div>
  );
}

type Up = { path: string; name: string };
async function uploadAll(token: string, kind: "photos" | "check", files: File[], status: (s: string) => void): Promise<Up[]> {
  const prep = await prepareUploads(token, kind, files.map((f) => ({ name: f.name, type: f.type || "image/png", size: f.size })));
  if (!prep.ok) throw new Error(prep.error);
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const done: Up[] = [];
  for (const [i, u] of prep.uploads.entries()) {
    status(`Uploading ${i + 1} of ${prep.uploads.length}...`);
    const { error } = await sb.storage.from("evidence").uploadToSignedUrl(u.path, u.token, files[i], { contentType: files[i].type || "image/png" });
    if (!error) done.push({ path: u.path, name: files[i].name });
  }
  if (!done.length) throw new Error("The upload didn't go through. Please try again.");
  return done;
}

function Upload({ kind, token, cta, busy, setBusy, msg, setMsg, onDone }: { kind: "photos" | "check"; token: string; cta: string; busy: boolean; setBusy: (b: boolean) => void; msg: string | null; setMsg: (m: string | null) => void; onDone: (ups: Up[]) => Promise<string> }) {
  const id = `up-${kind}`;
  return (
    <div className="gtool">
      <input id={id} type="file" accept="image/*" multiple hidden onChange={async (e) => {
        const files = Array.from(e.target.files ?? []).slice(0, 6);
        e.target.value = "";
        if (!files.length) return;
        setBusy(true); setMsg(null);
        try { const ups = await uploadAll(token, kind, files, setMsg); setMsg(await onDone(ups)); }
        catch (err) { setMsg((err as Error).message); }
        setBusy(false);
      }} />
      <label htmlFor={id} className={`gbtn primary ${busy ? "disabled" : ""}`}>{busy ? "Working..." : cta}</label>
      {msg && <div className="gmsg">{msg}</div>}
    </div>
  );
}

const VERDICT: Record<string, [string, string]> = {
  ai_generated: ["Made with AI", "bad"], ai_edited: ["Edited with AI", "bad"], camera_photo: ["Camera photo", "ok"],
  screenshot: ["Screenshot", "neutral"], no_metadata: ["No hidden data", "neutral"],
};

function CheckTool(props: { item: Item; token: string; board: BoardState; markLocal: (id: string) => void; setBoard: BoardProps["setBoard"]; busy: boolean; setBusy: (b: boolean) => void; msg: string | null; setMsg: (m: string | null) => void }) {
  const { token, board, item } = props;
  const checks = board.checks ?? [];
  return (
    <>
      <Upload kind="check" token={token} cta="Check pictures" busy={props.busy} setBusy={props.setBusy} msg={props.msg} setMsg={props.setMsg} onDone={async (ups) => {
        const { results } = await finishCheck(token, ups);
        props.setBoard((b) => b && ({ ...b, checks: [...(b.checks ?? []), ...results] }));
        props.markLocal(item.id);
        const ai = results.filter((r) => r.verdict.startsWith("ai_")).length;
        return ai ? `${ai} of ${results.length} picture${results.length === 1 ? " was" : "s were"} made with AI. That's saved to your case report.` : `Checked ${results.length}. No AI signature found, which doesn't prove they're real; it often means the hidden data was stripped.`;
      }} />
      {checks.length > 0 && <ul className="gchecks">{checks.map((c: ImageCheck) => { const [t, tone] = VERDICT[c.verdict] ?? ["Checked", "neutral"]; return <li key={c.path}><span className={`gv ${tone}`}>{t}</span><b>{c.name}</b><span>{c.summary}</span></li>; })}</ul>}
    </>
  );
}

function Copy({ text, label, long }: { text: string; label: string; long?: boolean }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="gtool">
      {long ? <div className="gcopytext">{text}</div> : <code className="gcopyline">{text}</code>}
      <button className="gbtn" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); } catch { setOk(false); } }}>{ok ? "Copied" : label}</button>
    </div>
  );
}

// --- case facts on the last stop ----------------------------------------------------------------------------------

function Facts({ token, board, setBoard }: { token: string; board: BoardState; setBoard: BoardProps["setBoard"] }) {
  const [vals, setVals] = useState<Record<string, string>>(board.facts);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  return (
    <div className="gfacts">
      <h3>Your case details</h3>
      <p>This becomes your case report. Write it the way you&apos;d tell a police officer: what happened, in order. Leave out passwords and full account numbers.</p>
      {FACTS.map((f) => (
        <div key={f.id}>
          <label>{f.label}</label>
          {f.long
            ? <textarea rows={f.id === "summary" ? 6 : 3} value={vals[f.id] ?? ""} placeholder={f.hint} onChange={(e) => { setVals({ ...vals, [f.id]: e.target.value }); setState("idle"); }} />
            : <input value={vals[f.id] ?? ""} placeholder={f.hint} onChange={(e) => { setVals({ ...vals, [f.id]: e.target.value }); setState("idle"); }} />}
        </div>
      ))}
      <button className="gbtn primary" disabled={state === "saving"} onClick={async () => { setState("saving"); setBoard((b) => b && ({ ...b, facts: vals })); await setFacts(token, vals); setState("saved"); }}>
        {state === "saving" ? "Saving..." : state === "saved" ? "Saved" : "Save case details"}
      </button>
    </div>
  );
}
