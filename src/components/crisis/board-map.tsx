"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { progress as progressFn } from "@/lib/crisis";

// The game board: a winding road with a small space for every step, a landmark for every stop,
// and a pawn that moves forward as steps are checked off. Tap a landmark to open that stop.

type Progress = ReturnType<typeof progressFn>;
type Pt = { x: number; y: number };

// Road shapes. Landscape for wide screens (three rows), portrait for phones (five rows).
// Each U-turn is a cubic curve; control points sit 4/3 of the turn radius out, which reads as a half circle.
function roadPath(wide: boolean) {
  const rows = wide ? [70, 200, 330] : [56, 186, 316, 446, 576];
  const [xl, xr] = wide ? [100, 860] : [88, 272];
  const k = 87;
  let d = `M ${xl} ${rows[0]}`;
  rows.forEach((y, i) => {
    const toRight = i % 2 === 0;
    d += ` H ${toRight ? xr : xl}`;
    const ny = rows[i + 1];
    if (ny !== undefined) d += toRight ? ` C ${xr + k} ${y} ${xr + k} ${ny} ${xr} ${ny}` : ` C ${xl - k} ${y} ${xl - k} ${ny} ${xl} ${ny}`;
  });
  return { d, width: wide ? 960 : 360, height: wide ? 410 : 640 };
}

const ICON: Record<string, string> = {
  safe: "M12 2.5l8 3v6c0 5-3.6 8.8-8 10.5-4.4-1.7-8-5.5-8-10.5v-6z M8.5 12l2.5 2.5 4.5-5",
  vault: "M3.5 4.5h17v15h-17z M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7z M12 8.5v-1 M12 16.5v-1 M5.5 19.5v1.5 M18.5 19.5v1.5",
  door: "M6 2.5h12v19H6z M14.5 12.5h.5 M3.5 21.5h17",
  home: "M3 11.5l9-8 9 8 M5.5 9.5v11h13v-11 M10 20.5v-6h4v6",
  sweep: "M15.5 2.5l-4.5 9 M6 12h9l2.5 9.5h-14z M9 16v5 M12.5 16v5",
  watch: "M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z",
  report: "M6 2.5h8.5l4.5 4.5v14.5H6z M14 2.5V7.5h5 M9 12h7 M9 15.5h7",
  finish: "M5.5 21.5V3 M5.5 3.5h12.5l-2.5 4.5 2.5 4.5H5.5",
};

type Node =
  | { kind: "start" }
  | { kind: "step"; stop: number; id: string; label: string; done: boolean }
  | { kind: "landmark"; stop: number }
  | { kind: "finish" };

export function BoardMap({ p, done, open, onOpen }: { p: Progress; done: Record<string, string>; open: number; onOpen: (i: number) => void }) {
  const [wide, setWide] = useState<boolean | null>(null);
  const [pts, setPts] = useState<Pt[]>([]);
  const pathRef = useRef<SVGPathElement>(null);
  const road = useMemo(() => roadPath(!!wide), [wide]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 760px)");
    const set = () => setWide(mq.matches);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);

  // Every space on the road, in order. Landmarks get more room than step spaces.
  const nodes = useMemo<Node[]>(() => {
    const out: Node[] = [{ kind: "start" }];
    p.stops.forEach((s, i) => {
      s.items.forEach((it) => out.push({ kind: "step", stop: i, id: it.id, label: it.label, done: !!done[it.id] }));
      out.push({ kind: "landmark", stop: i });
    });
    out.push({ kind: "finish" });
    return out;
  }, [p, done]);

  useLayoutEffect(() => {
    const el = pathRef.current;
    if (!el || wide === null) return;
    const len = el.getTotalLength();
    const gap = (n: Node) => (n.kind === "landmark" || n.kind === "finish" ? 1.9 : 1);
    const weights = nodes.map((n, i) => (i === 0 ? 0 : gap(n) + (nodes[i - 1].kind === "landmark" ? 0.9 : 0)));
    const total = weights.reduce((a, b) => a + b, 0);
    let acc = 0;
    setPts(weights.map((w) => { acc += w; const q = el.getPointAtLength((acc / total) * len); return { x: q.x, y: q.y }; }));
  }, [nodes, wide, road.d]);

  // Pawn: on the last space finished in the current stop, or on the landmark before it.
  const pawnAt = useMemo(() => {
    if (p.current >= p.stops.length) return nodes.length - 1;
    const doneHere = p.stops[p.current].done;
    const prevLandmark = p.current === 0 ? 0 : nodes.findIndex((n) => n.kind === "landmark" && n.stop === p.current - 1);
    if (doneHere === 0) return prevLandmark;
    return prevLandmark + doneHere;
  }, [p, nodes]);

  // "Stop cleared" moment when a stop turns complete during this visit.
  const [cleared, setCleared] = useState<number | null>(null);
  const prev = useRef<boolean[] | null>(null);
  useEffect(() => {
    const now = p.stops.map((s) => s.complete);
    if (prev.current) {
      const i = now.findIndex((c, j) => c && !prev.current![j]);
      if (i >= 0) { setCleared(i); const t = setTimeout(() => setCleared(null), 2800); prev.current = now; return () => clearTimeout(t); }
    }
    prev.current = now;
  }, [p]);

  const pawn = pts[pawnAt];
  return (
    <div className="gmap">
      <div className="gmap-board">
        <svg viewBox={`0 0 ${road.width} ${road.height}`} role="group" aria-label="Your board" className={wide ? "wide" : "tall"}>
          <path d={road.d} className="groad-edge" />
          <path d={road.d} className="groad" ref={pathRef} />
          <path d={road.d} className="groad-line" />
          {pts.length === nodes.length && nodes.map((n, i) => {
            const { x, y } = pts[i];
            if (n.kind === "start") return <g key="start" transform={`translate(${x} ${y})`}><circle r="14" className="gstart" /></g>;
            if (n.kind === "step") return (
              <g key={n.id} transform={`translate(${x} ${y})`} className={`gspace ${n.done ? "done" : ""}`}>
                <title>{n.label}{n.done ? " (done)" : ""}</title>
                <rect x="-8" y="-8" width="16" height="16" rx="4" />
                {n.done && <path d="M-4 0l3 3 5-6" className="gtick" />}
              </g>
            );
            if (n.kind === "finish") return (
              <g key="finish" transform={`translate(${x} ${y})`} className={`gland finish ${p.current >= p.stops.length ? "done" : ""}`}>
                <circle r="27" /><g transform="translate(-12 -12)"><path d={ICON.finish} className="gicon" /></g>
              </g>
            );
            const s = p.stops[n.stop];
            const cls = `gland ${s.complete ? "done" : ""} ${n.stop === p.current ? "here" : ""} ${s.urgent && !s.complete ? "urgent" : ""} ${n.stop === open ? "open" : ""}`;
            return (
              <g key={s.stop.id} transform={`translate(${x} ${y})`} className={cls} role="button" tabIndex={0}
                aria-label={`Stop ${n.stop + 1}, ${s.stop.name}: ${s.done} of ${s.total} done${s.urgent ? ", has do-first steps" : ""}`}
                onClick={() => onOpen(n.stop)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(n.stop); } }}>
                <circle r="27" className="gring" />
                <circle r="27" />
                <g transform="translate(-12 -12)"><path d={ICON[s.stop.id] ?? ICON.safe} className="gicon" /></g>
                {s.complete && <g transform="translate(17 -19)"><circle r="9" className="gcheckbadge" /><path d="M-4 0l3 3 5-6" className="gtick" /></g>}
              </g>
            );
          })}
          {/* Labels on their own layer so step spaces on a bend never cover them; kept inside the board edges. */}
          {pts.length === nodes.length && nodes.map((n, i) => {
            if (n.kind === "step") return null;
            const { x, y } = pts[i];
            const s = n.kind === "landmark" ? p.stops[n.stop] : null;
            const title = n.kind === "start" ? "Start" : n.kind === "finish" ? "Home free" : s!.stop.name;
            const sub = s ? `${s.done}/${s.total}${s.urgent && !s.complete ? " · do first" : ""}` : "";
            const half = Math.max(title.length * 4.2, sub.length * 3.3) + 6;
            const cx = Math.min(Math.max(x, half), road.width - half);
            const dy = n.kind === "start" ? 32 : 46;
            return (
              <g key={`label-${i}`} transform={`translate(${cx} ${y})`} aria-hidden="true" className={`glabels ${s?.urgent && !s.complete ? "urgent" : ""}`}>
                <text y={dy} className="glabel">{title}</text>
                {sub && <text y={dy + 16} className="gcount">{sub}</text>}
              </g>
            );
          })}
          {pawn && (
            <g className="gpiece" style={{ transform: `translate(${pawn.x}px, ${pawn.y - 34}px)` }} aria-hidden="true">
              <ellipse cx="0" cy="30" rx="11" ry="3.5" className="gpiece-shadow" />
              <path d="M-10 26c0-8 4-12 6-14h8c2 2 6 6 6 14z" className="gpiece-body" />
              <circle cx="0" cy="5" r="7.5" className="gpiece-body" />
            </g>
          )}
        </svg>
        {cleared !== null && (
          <div className="gcleared" role="status">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[p.stops[cleared].stop.id]} /></svg>
            <div><b>Stop cleared</b><span>{p.stops[cleared].stop.name}</span></div>
          </div>
        )}
      </div>

      <div className="gbadges" aria-label="Badges">
        {p.stops.map((s, i) => (
          <button key={s.stop.id} className={`gbadge ${s.complete ? "earned" : ""}`} onClick={() => onOpen(i)} title={s.complete ? `${s.stop.name}: cleared` : `${s.stop.name}: not yet`}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[s.stop.id]} /></svg>
            <span>{s.stop.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
