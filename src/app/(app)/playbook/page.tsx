export default function Playbook() {
  const Box = ({ title, steps }: { title: string; steps: [string, string][] }) => (
    <div className="card"><h3>{title}</h3><ol style={{ paddingLeft: 18, margin: 0 }}>{steps.map(([b, t]) => <li key={b} style={{ marginBottom: 8 }}><b style={{ display: "block" }}>{b}</b>{t}</li>)}</ol></div>
  );
  return (
    <>
      <h2>Crisis playbook</h2>
      <p className="sub">Agreed with the client at onboarding. Start crisis mode (top right) opens the crisis board: send the client their private link, and when they finish the interview names, handles, and brands are scanned every 6 hours and photos daily for 14 days.</p>
      <div className="grid g2">
        <Box title="Sextortion or deepfake threat" steps={[["Do not pay. Do not reply.", "Most threats are bluffs with no content behind them."], ["Capture evidence.", "Screenshots of the demand, sender details, any sample sent."], ["Pre-register hashes.", "StopNCII.org (adults) or TakeItDown.ncmec.org (minors) so uploads are blocked on sight."], ["Crisis mode on.", "Hourly scans on all handles and images for 14 days."], ["If content appears:", "Take It Down Act request (48-hour clock), platform NCII report, DMCA where the base photo is the client's."], ["Report to IC3", "and local law enforcement with the evidence packet."]]} />
        <Box title="Impersonation account" steps={[["Capture", "profile, posts, follower count, archive link (the pipeline does this)."], ["Classify:", "scam (asking for money), parody, or malicious."], ["File", "platform impersonation report from the verified account. Attach ID if required."], ["Warn the audience", "with one post from the real account if the fake is soliciting money."], ["Recheck", "48 h, 7 d. Escalate to platform trust-and-safety contact if no action."]]} />
        <Box title="Negative press or viral criticism" steps={[["Assess", "reach, source credibility, whether the claim is true."], ["Do not mass-report", "lawful criticism. It burns reporting accounts."], ["Respond once, if at all,", "from the client, drafted and approved within 2 hours."], ["Suppress:", "publish owned content, push interviews, update profiles, so page one fills with current material."], ["Track", "search position weekly until the item leaves page one."]]} />
        <div className="card"><h3>What the service will not do</h3>
          <ul style={{ margin: 0, paddingLeft: 18, color: "var(--muted)" }}>
            <li>File DMCA or copyright claims on content the client does not own</li>
            <li>Report accurate reporting as harassment or misinformation</li>
            <li>Use false identities on reports or accounts</li>
            <li>Pay intermediaries who remove content by hacking or social engineering</li>
            <li>Promise removal from encrypted or dark web sources</li>
          </ul>
        </div>
      </div>
    </>
  );
}
