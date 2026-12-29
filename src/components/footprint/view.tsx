import type { FootprintReport } from "@/lib/footprint";

const LEVEL: Record<string, [string, string]> = {
  low: ["Low exposure", "Not much about you is out in the open. Keep the watch running."],
  medium: ["Medium exposure", "Some of your details are easy to find. A few fixes will close most of it."],
  high: ["High exposure", "A lot about you is easy to find, or there are signs of impersonation. Start with the first steps below."],
};

export function FootprintView({ r, simple }: { r: FootprintReport; simple?: boolean }) {
  const [label, blurb] = LEVEL[r.level] ?? LEVEL.medium;
  return (
    <div className="fp">
      <div className={`fp-level ${r.level}`}><b>{label}</b><span>{blurb}</span></div>
      <p className="fp-sum">{r.summary}</p>
      <p className="fp-meta">Report from {new Date(r.created_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}{r.data.deferred ? ` · ${r.data.deferred} items will finish scanning in the next hour` : ""}</p>

      {r.actions.length > 0 && (
        <section><h3>What to do first</h3>
          <ol className="fp-actions">{r.actions.map((a) => <li key={a.title}><b>{a.title}</b><span>{a.why}</span></li>)}</ol>
        </section>
      )}

      <section><h3>What&apos;s out there</h3>
        <div className="fp-grid">{r.data.sections.map((s) => (
          <details key={s.key} className={`fp-sec ${s.count ? "has" : ""}`}>
            <summary><span className="fp-n">{s.count}</span><span>{s.title}</span></summary>
            {s.items.length ? <ul>{s.items.map((i, n) => <li key={n}>{i.url && !simple ? <a href={i.url} target="_blank" rel="noreferrer noopener">{i.label}</a> : i.label}{i.detail ? <span className="fp-d">{i.detail}</span> : null}</li>)}</ul> : <p className="fp-d">Nothing found.</p>}
            {s.count > s.items.length && <p className="fp-d">and {s.count - s.items.length} more</p>}
          </details>
        ))}</div>
      </section>

      {!simple && r.data.identity.length > 0 && (
        <section><h3>What we searched for</h3>
          <dl className="fp-id">{r.data.identity.map((i) => <div key={i.label}><dt>{i.label}</dt><dd>{i.values.join(", ")}</dd></div>)}</dl>
        </section>
      )}
    </div>
  );
}
