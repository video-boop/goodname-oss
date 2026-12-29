import type { CaseReport } from "@/lib/crisis-report";
import { PrintButton, CopyText } from "./report-tools";

const VERDICT: Record<string, string> = { ai_generated: "Made with AI", ai_edited: "Edited with AI", camera_photo: "Camera photo", screenshot: "Screenshot", no_metadata: "No hidden data" };
const FILE_AT: Record<string, { name: string; href?: string; how: string }> = {
  ic3: { name: "FBI Internet Crime Complaint Center (IC3)", href: "https://www.ic3.gov", how: "Paste the statement below into the description box. Add the scammer details and payments in their own fields." },
  ftc: { name: "Federal Trade Commission", href: "https://reportfraud.ftc.gov", how: "Same statement. The FTC shares reports with police nationwide." },
  police: { name: "Local police (non-emergency line)", how: "Bring a printed copy. Ask for a report number; banks and credit bureaus ask for it." },
  call_bank: { name: "Bank fraud department", how: "Use the number on the back of the card. Give them the police or IC3 number once you have it." },
  platforms: { name: "Each platform where the scammer had an account", how: "Use the platform's scam or impersonation report and include the account links listed below." },
};

export function ReportView({ r, backHref }: { r: CaseReport; backHref: string }) {
  return (
    <div className="crep">
      <div className="crep-bar noprint">
        <a className="glink" href={backHref}>← Back to the board</a>
        <div className="crep-acts"><CopyText text={r.text} label="Copy statement" /><PrintButton /></div>
      </div>

      <header>
        <div className="gq-k">Case report</div>
        <h1>Fraud and extortion report: {r.clientName}</h1>
        <p className="crep-meta">Case opened {r.started} · Prepared {r.prepared}</p>
      </header>

      {r.situation.length > 0 && <section><h2>Situation</h2><ul>{r.situation.map((s) => <li key={s}>{s}</li>)}</ul></section>}

      {r.facts.length > 0 && (
        <section><h2>Case details</h2>
          <dl>{r.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
        </section>
      )}

      {r.checks.length > 0 && (
        <section><h2>Images checked for AI</h2>
          <table><thead><tr><th>Image</th><th>Result</th><th>Detail</th></tr></thead>
            <tbody>{r.checks.map((c) => <tr key={c.path}><td>{c.name}</td><td>{VERDICT[c.verdict] ?? c.verdict}</td><td>{c.summary}</td></tr>)}</tbody></table>
          <p className="crep-note">Results come from Content Credentials (C2PA) signatures and metadata inside each file. An AI tool&apos;s signature is strong evidence. No signature does not prove an image is real, because the data is easy to strip. Originals can be verified independently at contentcredentials.org/verify.</p>
        </section>
      )}

      {r.evidence.length > 0 && (
        <section><h2>Fake profiles and related findings</h2>
          <table><thead><tr><th>Found</th><th>What</th><th>Link</th></tr></thead>
            <tbody>{r.evidence.map((e, i) => <tr key={i}><td>{e.seen}</td><td>{e.what}<div className="crep-sub">{e.kind}{e.archive ? <> · <a href={e.archive}>archived copy</a></> : null}</div></td><td className="crep-url">{e.url ?? ""}</td></tr>)}</tbody></table>
        </section>
      )}

      {r.steps.length > 0 && (
        <section><h2>Steps taken</h2>
          {r.steps.map((s) => (
            <div key={s.stop} className="crep-step"><h3>{s.stop}</h3>
              <ul>{s.items.map((i) => <li key={i.label}><span className="crep-when">{i.at}</span> {i.label}{i.note && <span className="crep-sub"> · {i.note}</span>}</li>)}</ul>
            </div>
          ))}
        </section>
      )}

      <section><h2>Where to file</h2>
        <ul className="crep-file">{r.filed.map((f) => { const d = FILE_AT[f.id]; return (
          <li key={f.id}><b>{f.done ? "✓ " : ""}{d.href ? <a href={d.href}>{d.name}</a> : d.name}</b><span>{d.how}</span>{f.note && <span className="crep-sub">Reference: {f.note}</span>}</li>
        ); })}</ul>
      </section>

      <section className="crep-statement"><h2>Statement for IC3 and FTC</h2>
        <pre>{r.text}</pre>
      </section>
    </div>
  );
}
