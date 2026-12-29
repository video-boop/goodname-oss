"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { approveAlert, setAlertsStatus, suppressHost } from "@/lib/actions";

export type QueueItem = {
  id: string; source: string; url: string | null; title: string | null; snippet: string | null;
  severity: string; classification: string | null; confidence: number; reasoning: string | null;
  proposed_action: string | null; instrument: string | null; status: string; first_seen: string;
  archive_url: string | null; site: string | null; thumb: string | null; image: string | null; saved_copy?: boolean;
  asset_id: string | null; asset_label: string | null; asset_image: string | null;
  screenshots: string[];
  tip: { platform: string | null; profile_name: string | null; description: string | null; contacted_how: string | null; payment_info: string | null; reporter_name: string | null; reporter_email: string | null } | null;
  query_group: string | null;
  hidden: string | null;          // set for minor safety and intimate imagery: previews are not loaded
  noOpen: boolean;                // minor safety: never link to the page from here
};

type Filter = "all" | "fakes" | "images" | "web" | "other";
type Toast = { msg: string; undo?: { ids: string[]; to: "new" | "held" | "dismissed" }; href?: string } | null;

const IMAGE_SOURCES = new Set(["lens", "tineye"]);
const WEB_SOURCES = new Set(["google", "brave", "websearch", "serper", "youtube"]);
const FAKE_SOURCES = new Set(["tip", "romance"]);
const kindOf = (i: QueueItem): Exclude<Filter, "all"> => i.hidden || FAKE_SOURCES.has(i.source) ? "fakes" : IMAGE_SOURCES.has(i.source) ? "images" : WEB_SOURCES.has(i.source) ? "web" : "other";
const GROUP_LABEL: Record<string, string> = { dating: "Dating search", scam: "Scam search", classifieds: "Classifieds search" };

function hostOf(url: string | null) { try { return url ? new URL(url).hostname.replace(/^www\./, "") : ""; } catch { return ""; } }
function favicon(url: string | null) { const h = hostOf(url); return h ? `https://www.google.com/s2/favicons?domain=${h}&sz=64` : null; }
function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
const LABELS: Record<string, string> = {
  image_match: "Image match", impersonation: "Impersonation", image_misuse: "Image misuse", personal_data: "Personal data",
  harassment: "Harassment", hate_speech: "Hate speech", defamation: "Defamation", scam: "Scam", domain_watch: "Domain", harmless: "Harmless",
  sextortion: "Sextortion", intimate_imagery: "Intimate imagery", minor_safety: "Minor safety",
};

function Img({ srcs, alt, className }: { srcs: (string | null)[]; alt: string; className?: string }) {
  const list = srcs.filter(Boolean) as string[];
  const [i, setI] = useState(0);
  if (i >= list.length) return <div className={`noimg ${className ?? ""}`} aria-label={alt}>No preview</div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={list[i]} alt={alt} className={className} loading="lazy" referrerPolicy="no-referrer" onError={() => setI((n) => n + 1)} />;
}

function SiteLine({ item }: { item: QueueItem }) {
  const fav = favicon(item.url);
  return (
    <div className="site">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {fav && <img src={fav} alt="" width={16} height={16} referrerPolicy="no-referrer" />}
      <span className="name">{item.site ?? hostOf(item.url) ?? item.source}</span>
      <span className="host">{hostOf(item.url)}</span>
    </div>
  );
}

export function QueueBoard({ items, status }: { items: QueueItem[]; status: string }) {
  const [list, setList] = useState(items);
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [focus, setFocus] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<Toast>(null);
  const [pending, start] = useTransition();
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { setList(items); }, [items]);

  const counts = useMemo(() => {
    const c = { all: list.length, fakes: 0, images: 0, web: 0, other: 0 };
    for (const i of list) c[kindOf(i)]++;
    return c;
  }, [list]);

  const visible = useMemo(() => list.filter((i) => filter === "all" || kindOf(i) === filter), [list, filter]);

  // Image matches grouped under the client's own photo, then everything else as a list.
  const groups = useMemo(() => {
    const m = new Map<string, { key: string; label: string; image: string | null; items: QueueItem[] }>();
    for (const i of visible.filter((x) => kindOf(x) === "images")) {
      const key = i.asset_id ?? "unknown";
      if (!m.has(key)) m.set(key, { key, label: i.asset_label ?? "Photo", image: i.asset_image, items: [] });
      m.get(key)!.items.push(i);
    }
    return [...m.values()].sort((a, b) => b.items.length - a.items.length);
  }, [visible]);
  const rows = useMemo(() => visible.filter((x) => kindOf(x) !== "images").sort((a, b) => Number(kindOf(b) === "fakes") - Number(kindOf(a) === "fakes")), [visible]);
  const fakeRows = useMemo(() => rows.filter((x) => kindOf(x) === "fakes"), [rows]);
  const otherRows = useMemo(() => rows.filter((x) => kindOf(x) !== "fakes"), [rows]);
  const ordered = useMemo(() => [...fakeRows, ...groups.flatMap((g) => g.items), ...otherRows], [fakeRows, groups, otherRows]);

  const focusId = ordered[Math.min(focus, ordered.length - 1)]?.id;
  const openItem = openId ? list.find((i) => i.id === openId) ?? null : null;
  const openIdx = openItem ? ordered.findIndex((i) => i.id === openItem.id) : -1;

  const showToast = useCallback((t: Toast) => {
    setToast(t);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 7000);
  }, []);

  const removeLocal = useCallback((ids: string[]) => {
    const drop = new Set(ids);
    setList((l) => l.filter((i) => !drop.has(i.id)));
    setSelected((s) => { const n = new Set(s); ids.forEach((id) => n.delete(id)); return n; });
  }, []);

  const move = useCallback((ids: string[], to: "new" | "held" | "dismissed") => {
    if (!ids.length) return;
    const nextOpen = openItem && ids.includes(openItem.id) ? ordered[openIdx + 1]?.id ?? ordered[openIdx - 1]?.id ?? null : openId;
    removeLocal(ids);
    setOpenId(nextOpen && !ids.includes(nextOpen) ? nextOpen : null);
    const verb = to === "dismissed" ? "Dismissed" : to === "held" ? "Held" : "Moved back to review";
    showToast({ msg: `${verb} ${ids.length} item${ids.length > 1 ? "s" : ""}.`, undo: { ids, to: status as "new" | "held" | "dismissed" } });
    start(async () => { await setAlertsStatus(ids, to); });
  }, [openItem, openIdx, ordered, openId, removeLocal, showToast, status]);

  const approve = useCallback((id: string) => {
    const nextOpen = openItem?.id === id ? ordered[openIdx + 1]?.id ?? ordered[openIdx - 1]?.id ?? null : openId;
    removeLocal([id]);
    setOpenId(nextOpen === id ? null : nextOpen);
    showToast({ msg: "Approved. Opening a case and saving evidence..." });
    start(async () => {
      const ref = await approveAlert(id);
      showToast({ msg: `Case ${ref ?? ""} opened with a drafted notice.`, href: "/cases" });
    });
  }, [openItem, openIdx, ordered, openId, removeLocal, showToast]);

  const undo = useCallback(() => {
    if (!toast?.undo) return;
    const { ids, to } = toast.undo;
    setToast(null);
    start(async () => { await setAlertsStatus(ids, to); });
    // The server revalidates the page; the items come back through props.
  }, [toast]);

  // Keyboard: J/K or arrows to move, A approve, D dismiss, H hold, Enter open, Esc close.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable) || e.metaKey || e.ctrlKey || e.altKey) return;
      const cur = openItem ?? ordered.find((i) => i.id === focusId) ?? null;
      const k = e.key.toLowerCase();
      if (k === "j" || e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        if (openItem) setOpenId(ordered[Math.min(openIdx + 1, ordered.length - 1)]?.id ?? null); else setFocus((f) => Math.min(f + 1, ordered.length - 1));
      } else if (k === "k" || e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        if (openItem) setOpenId(ordered[Math.max(openIdx - 1, 0)]?.id ?? null); else setFocus((f) => Math.max(f - 1, 0));
      } else if (e.key === "Enter" && !openItem && cur) { e.preventDefault(); setOpenId(cur.id); }
      else if (e.key === "Escape") setOpenId(null);
      else if (cur && k === "a" && status !== "approved") { e.preventDefault(); approve(cur.id); }
      else if (cur && k === "d" && status !== "dismissed") { e.preventDefault(); move([cur.id], "dismissed"); }
      else if (cur && k === "h" && status === "new") { e.preventDefault(); move([cur.id], "held"); }
      else if (k === "x" && cur && !openItem) { e.preventDefault(); setSelected((s) => { const n = new Set(s); if (n.has(cur.id)) n.delete(cur.id); else n.add(cur.id); return n; }); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ordered, focusId, openItem, openIdx, approve, move, status]);

  useEffect(() => {
    if (!focusId || openItem) return;
    document.querySelector(`[data-qid="${focusId}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focusId, openItem]);

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const canApprove = status !== "approved";
  const canDismiss = status !== "dismissed" && status !== "approved";

  const Actions = ({ item, compact }: { item: QueueItem; compact?: boolean }) => (
    <div className={compact ? "qact compact" : "qact"}>
      {canApprove && <button className={compact ? "btn" : "btn primary"} onClick={(e) => { e.stopPropagation(); approve(item.id); }} title="Approve and open a takedown case (A)">Approve</button>}
      {status === "new" && !compact && <button className="btn" onClick={() => move([item.id], "held")} title="Hold for later (H)">Hold</button>}
      {(status === "held" || status === "dismissed") && <button className="btn" onClick={(e) => { e.stopPropagation(); move([item.id], "new"); }}>Back to review</button>}
      {canDismiss && <button className="btn ghost" onClick={(e) => { e.stopPropagation(); move([item.id], "dismissed"); }} title="Not a problem (D)">Dismiss</button>}
    </div>
  );


  const Row = ({ i }: { i: QueueItem }) => (
    <article data-qid={i.id} className={`qrow ${i.id === focusId ? "focus" : ""} ${selected.has(i.id) ? "sel" : ""}`}>
      <input type="checkbox" checked={selected.has(i.id)} onChange={() => toggle(i.id)} aria-label="Select" />
      <div className={`stripe ${i.severity}`} />
      <div className="rbody" onClick={() => setOpenId(i.id)}>
        {i.tip ? (
          <div className="site"><span className="pill action">Reported by the public</span><span className="name">{i.tip.platform ?? "Unknown platform"}</span></div>
        ) : <SiteLine item={i} />}
        <div className="rtitle">{i.title ?? i.url}</div>
        {i.snippet && <div className="rsnip">{i.snippet}</div>}
        {i.hidden && <div className="hidden-preview" style={{ marginTop: 8 }}>{i.hidden}</div>}
        {!i.hidden && i.screenshots.length > 0 && (
          <div className="shotstrip">{i.screenshots.slice(0, 4).map((u, n) => <Img key={u} srcs={[u]} alt={`Screenshot ${n + 1}`} />)}{i.screenshots.length > 4 && <span className="more">+{i.screenshots.length - 4}</span>}</div>
        )}
        <div className="meta">
          <span className={`pill ${i.severity}`}>{LABELS[i.classification ?? ""] ?? i.classification}</span>
          {i.query_group && <span className="pill">{GROUP_LABEL[i.query_group] ?? i.query_group}</span>}
          <span className="src">{ago(i.first_seen)}</span>
        </div>
      </div>
      <Actions item={i} compact />
    </article>
  );

  return (
    <div className="qboard">
      <div className="qbar">
        <div className="chips" role="tablist" aria-label="Type">
          {([["all", "All"], ["fakes", "Fake profiles & dating"], ["images", "Image matches"], ["web", "Web mentions"], ["other", "Other"]] as [Filter, string][])
            .filter(([k]) => k === "all" || counts[k] > 0)
            .map(([k, l]) => (
              <button key={k} role="tab" aria-selected={filter === k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => { setFilter(k); setFocus(0); }}>
                {l} <span className="n">{counts[k]}</span>
              </button>
            ))}
        </div>
        <div className="bulk">
          {selected.size > 0 ? (
            <>
              <span>{selected.size} selected</span>
              {canDismiss && <button className="btn" onClick={() => move([...selected], "dismissed")}>Dismiss selected</button>}
              {status === "new" && <button className="btn ghost" onClick={() => move([...selected], "held")}>Hold selected</button>}
              <button className="btn ghost" onClick={() => setSelected(new Set())}>Clear</button>
            </>
          ) : ordered.length > 0 ? (
            <button className="btn ghost" onClick={() => setSelected(new Set(ordered.map((i) => i.id)))}>Select all {ordered.length}</button>
          ) : null}
        </div>
      </div>
      {ordered.length > 0 && (
        <p className="keys">Shortcuts: <kbd>J</kbd>/<kbd>K</kbd> move, <kbd>Enter</kbd> open, <kbd>A</kbd> approve, <kbd>D</kbd> dismiss{status === "new" && <>, <kbd>H</kbd> hold</>}, <kbd>X</kbd> select</p>
      )}

      {!ordered.length && <div className="empty">{status === "new" ? "All caught up. Nothing waiting for review." : `Nothing ${status}.`}</div>}

      {fakeRows.length > 0 && (
        <section className="qgroup fakes">
          <header className="ghead plain"><div className="gtext"><div className="k">Fake profiles and dating</div><div className="t">Reports from the public and dating or scam search results</div></div></header>
          <div className="qlist">{fakeRows.map((i) => <Row key={i.id} i={i} />)}</div>
        </section>
      )}

      {groups.map((g) => (
        <section className="qgroup" key={g.key}>
          <header className="ghead">
            <Img srcs={[g.image]} alt={`Your photo: ${g.label}`} className="mine" />
            <div className="gtext">
              <div className="k">Your photo</div>
              <div className="t">{g.label}</div>
              <div className="m">{g.items.length} possible match{g.items.length > 1 ? "es" : ""} found by reverse image search</div>
            </div>
            {canDismiss && <button className="btn ghost" onClick={() => { if (confirm(`Dismiss all ${g.items.length} matches for this photo?`)) move(g.items.map((i) => i.id), "dismissed"); }}>Dismiss all {g.items.length}</button>}
          </header>
          <div className="mgrid">
            {g.items.map((i) => (
              <article key={i.id} data-qid={i.id} className={`mcard ${i.id === focusId ? "focus" : ""} ${selected.has(i.id) ? "sel" : ""}`}>
                <label className="pick" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={selected.has(i.id)} onChange={() => toggle(i.id)} aria-label="Select" /></label>
                <button className="thumb" onClick={() => { setOpenId(i.id); setFocus(ordered.indexOf(i)); }} aria-label={`Open ${i.title ?? "match"}`}>
                  <Img srcs={[i.thumb, i.image]} alt={i.title ?? "Matched image"} />
                </button>
                <div className="mbody">
                  <SiteLine item={i} />
                  <button className="mtitle" onClick={() => setOpenId(i.id)}>{i.title ?? i.url}</button>
                  <Actions item={i} compact />
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}

      {otherRows.length > 0 && (
        <section className="qgroup">
          {(groups.length > 0 || fakeRows.length > 0) && <header className="ghead plain"><div className="gtext"><div className="t">Web mentions and other alerts</div></div></header>}
          <div className="qlist">{otherRows.map((i) => <Row key={i.id} i={i} />)}</div>
        </section>
      )}

      {openItem && (
        <div className="drawer-wrap" onClick={() => setOpenId(null)}>
          <aside className="drawer" role="dialog" aria-label="Alert details" onClick={(e) => e.stopPropagation()}>
            <div className="dtop">
              <span className="src">{openIdx + 1} of {ordered.length}</span>
              <div className="nav">
                <button className="btn ghost" disabled={openIdx <= 0} onClick={() => setOpenId(ordered[openIdx - 1]?.id ?? null)} aria-label="Previous">‹ Prev</button>
                <button className="btn ghost" disabled={openIdx >= ordered.length - 1} onClick={() => setOpenId(ordered[openIdx + 1]?.id ?? null)} aria-label="Next">Next ›</button>
                <button className="btn ghost" onClick={() => setOpenId(null)} aria-label="Close">✕</button>
              </div>
            </div>

            {kindOf(openItem) === "images" ? (
              <div className="compare">
                <figure><Img srcs={[openItem.asset_image]} alt="Your photo" /><figcaption>Your photo</figcaption></figure>
                <figure><Img srcs={[openItem.image, openItem.thumb]} alt="Found image" /><figcaption>Found on {openItem.site ?? hostOf(openItem.url)}{openItem.saved_copy ? " · saved copy" : ""}</figcaption></figure>
              </div>
            ) : null}

            {openItem.screenshots.length > 0 && (
              <div className="shotgrid">{openItem.screenshots.map((u, n) => <a key={u} href={u} target="_blank" rel="noreferrer noopener"><Img srcs={[u]} alt={`Screenshot ${n + 1}`} /></a>)}</div>
            )}
            {openItem.tip ? <div className="site"><span className="pill action">Reported by the public</span><span className="name">{openItem.tip.platform}</span></div> : <SiteLine item={openItem} />}
            <h3 className="dtitle">{openItem.title ?? openItem.url}</h3>
            {openItem.tip ? (
              <dl className="tipdl">
                {openItem.tip.profile_name && <><dt>Name on fake profile</dt><dd>{openItem.tip.profile_name}</dd></>}
                {openItem.tip.description && <><dt>What happened</dt><dd>{openItem.tip.description}</dd></>}
                {openItem.tip.contacted_how && <><dt>Moved conversation to</dt><dd>{openItem.tip.contacted_how}</dd></>}
                {openItem.tip.payment_info && <><dt>Payment requested</dt><dd>{openItem.tip.payment_info}</dd></>}
                <dt>Reported by</dt><dd>{openItem.tip.reporter_name || "Anonymous"}{openItem.tip.reporter_email && <> · <a href={`mailto:${openItem.tip.reporter_email}`}>{openItem.tip.reporter_email}</a></>}</dd>
              </dl>
            ) : openItem.snippet && <p className="rsnip">{openItem.snippet}</p>}

            {openItem.hidden && <div className="hidden-preview" style={{ margin: "8px 0" }}>{openItem.hidden}</div>}
            <div className="links">
              {openItem.url && !openItem.noOpen && <a className="btn" href={openItem.url} target="_blank" rel="noreferrer noopener">Open page ↗</a>}
              {openItem.image && !openItem.hidden && <a className="btn ghost" href={openItem.image} target="_blank" rel="noreferrer noopener">Full image ↗</a>}
              {openItem.archive_url && <a className="btn ghost" href={openItem.archive_url} target="_blank" rel="noreferrer noopener">Archived copy ↗</a>}
            </div>
            {openItem.url && <div className="url mono">{openItem.url}</div>}

            <div className="reason">
              <div className="meta" style={{ marginTop: 0, marginBottom: 6 }}>
                <span className={`pill ${openItem.severity}`}>{LABELS[openItem.classification ?? ""] ?? openItem.classification}</span>
                <span className="pill">confidence {openItem.confidence.toFixed(2)}</span>
                <span className="src">found {ago(openItem.first_seen)}</span>
              </div>
              {openItem.reasoning && <><b>Why flagged.</b> {openItem.reasoning}<br /></>}
              {openItem.proposed_action && <><b>If approved.</b> {openItem.proposed_action}{openItem.instrument && openItem.instrument !== "none" && <> <span className="pill">{openItem.instrument}</span></>}</>}
            </div>

            <div className="dfoot">
              <Actions item={openItem} />
              {openItem.url && hostOf(openItem.url) && (
                <button className="btn ghost" style={{ marginTop: 8 }} onClick={async () => {
                  const r = await suppressHost(openItem.id);
                  if (r.ok) { setList((xs) => xs.filter((x) => hostOf(x.url) !== r.host)); setOpenId(null); showToast({ msg: `Never again from ${r.host}. ${r.dismissed} dismissed.` }); }
                }}>Never again from {hostOf(openItem.url)}</button>
              )}
            </div>
          </aside>
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          {toast.undo && <button className="btn ghost" onClick={undo}>Undo</button>}
          {toast.href && <Link className="btn ghost" href={toast.href}>View case</Link>}
          {pending && <span className="spin" aria-hidden />}
        </div>
      )}
    </div>
  );
}
