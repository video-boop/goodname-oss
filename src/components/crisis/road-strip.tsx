// A small winding road: one landmark per stop, a pawn on the current one. No step spaces, so it fits a phone
// or a card. The full board with every step is board-map.tsx. Works as a plain picture or with tap-to-open.

export type StripStop = { id: string; name: string; done: boolean; urgent: boolean };

const ICON: Record<string, string> = {
  safe: "M12 2.5l8 3v6c0 5-3.6 8.8-8 10.5-4.4-1.7-8-5.5-8-10.5v-6z",
  vault: "M3.5 4.5h17v15h-17z M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7z",
  door: "M6 2.5h12v19H6z M14.5 12.5h.5",
  home: "M3 11.5l9-8 9 8 M5.5 9.5v11h13v-11",
  sweep: "M15.5 2.5l-4.5 9 M6 12h9l2.5 9.5h-14z",
  watch: "M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z",
  report: "M6 2.5h8.5l4.5 4.5v14.5H6z M14 2.5V7.5h5",
};

// Three rows, snake order. Positions for up to 7 stops plus a finish flag.
const PTS = [[48, 30], [138, 30], [228, 30], [232, 78], [142, 78], [52, 126], [142, 126], [232, 126], [312, 126]] as const;
const ROAD = "M24 30 H232 C296 30 296 78 232 78 H120 C56 78 56 126 120 126 H330";

export function RoadStrip({ stops, current, onOpen, label }: { stops: StripStop[]; current: number; onOpen?: (i: number) => void; label?: string }) {
  // Stops sit on landmarks 0,1,2,4,5,6,7 (3 is a bend); finish at 8.
  const slots = [0, 1, 2, 4, 5, 6, 7];
  return (
    <svg className="roadstrip" viewBox="0 0 350 150" role="img" aria-label={label ?? "Your road, stop by stop"}>
      <path d={ROAD} className="rs-road" />
      <path d={ROAD} className="rs-dash" />
      {stops.map((s, i) => {
        const [x, y] = PTS[slots[i]];
        const here = i === current;
        const cls = `rs-stop ${s.done ? "done" : ""} ${here ? "here" : ""} ${s.urgent && !s.done ? "urgent" : ""}`;
        const body = (
          <>
            <circle cx={x} cy={y} r={here ? 13 : 11} className="rs-dot" />
            {s.done ? <path d={`M${x - 5} ${y}l3.5 3.5L${x + 5} ${y - 4}`} className="rs-tick" /> : <path d={ICON[s.id] ?? ""} className="rs-icon" transform={`translate(${x - 7} ${y - 7}) scale(.58)`} />}
            {here && <g transform={`translate(${x} ${y - 21})`} className="rs-pawn"><circle cx="0" cy="-2" r="4.5" /><path d="M-6.5 10 C-6.5 2 6.5 2 6.5 10 Z" /></g>}
            <title>{s.name}{s.done ? ", done" : here ? ", you are here" : ""}</title>
          </>
        );
        return onOpen
          ? <g key={s.id} className={cls} role="button" tabIndex={0} aria-label={`Open ${s.name}`} onClick={() => onOpen(i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(i); } }}>{body}</g>
          : <g key={s.id} className={cls}>{body}</g>;
      })}
      <circle cx={PTS[8][0]} cy={PTS[8][1]} r="12" className={`rs-finish ${current >= stops.length ? "done" : ""}`} />
      <path d="M-4 7V-6 M-4 -6h8l-2 3 2 3H-4" className="rs-icon" transform={`translate(${PTS[8][0]} ${PTS[8][1]})`} />
    </svg>
  );
}
