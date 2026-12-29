# Report & Protect

Built Oct 2026. Turns fraud findings into clean evidence for platforms and agencies, and links the same scammer across an agency's clients. It is one feature inside the existing flow (scan or report, review, approve, case), not a separate product.

## Why
Fake accounts that impersonate a pastor, creator, or public figure exist to take money from that person's followers. Some of the networks behind them run sextortion as well, including fabricated sexual images made from real photos, and some of the large scam operations in Southeast Asia run on trafficked labor. Goodname already finds these accounts. Each one is also a fraud lead. A single report usually sits in a queue; several reports that share a wallet or payment handle are something an investigator can act on.

## What it does
1. **Intake types on the public report form.** The reporter picks what it is about: a fake account, a sextortion threat (against them or the client), sexual or fake-nude images of the client, or something involving someone under 18. Each type sets the route and how evidence is handled. A new "payment requested" field captures Cash App, Venmo, gift card, and wallet details.
2. **Safety classifications.** Triage gains `sextortion`, `intimate_imagery`, and `minor_safety`. A pattern check runs on top of the classifier (`applySafety` in `triage.ts`) so these never depend on a model's judgment alone. It only escalates findings that are already a problem or that came from a report, so news articles and sermons about these topics stay as they were.
3. **Identifiers.** Wallets (BTC, ETH, TRON), payment handles, Telegram and WhatsApp links, emails, phone numbers, and handles are pulled from reports and fraud findings into the `indicators` table (`indicators.ts`). The client's own handles and the reporter's own contact details are excluded.
4. **Cross-client linking.** Each case shows how many other reports across the agency share an identifier, and which client they belong to. Row level security keeps this inside one agency; nothing is shared between agencies.
5. **Evidence packet.** Every fraud case has one plain-text packet for every destination (`buildPacket` in `protect.ts`): what, where, when, identifiers marked "as reported, not verified", the evidence held with hashes, and a count of linked reports. Other clients' names are never put in the packet; case references are "available on request".
6. **Routing.** `routesFor` lists where the packet goes, with links and one line on why: the platform, FBI IC3, FTC, a TAKE IT DOWN request, StopNCII, NCMEC CyberTipline, NCMEC Take It Down, and the National Human Trafficking Hotline for recruitment posts. The operator files each one and records the reference number on the case.
7. **TAKE IT DOWN clock.** Marking a `take_it_down` case filed starts a 48-hour deadline. The recheck runs an hour after it closes. If the content is still up, the case is escalated and a `deadline_missed` event is logged, which is the record an FTC complaint needs.

## Hard lines
These are built into the code, not left to operator judgment.
- **Never store imagery that may involve a minor.** `minor_safety` findings get no page copy, no screenshot, and no web archive. Image links are stripped from the scanner payload. The public form refuses screenshots for these reports and deletes any that arrive anyway. The review screen does not link to the page. The only route is NCMEC, which collects the content itself.
- **No second copy of intimate imagery.** `intimate_imagery` and `sextortion` findings keep the page hash and HTML for the record, but no screenshot and no Wayback archive. Previews are withheld in the review queue.
- **Collect and hand off only.** Goodname never contacts a scammer, never tries to identify or unmask one, and never "hacks back". It records what is public or what people sent in.
- **Not a data broker.** Identifiers expire after two years and are purged by the daily recheck job. They are used for linking and reporting, nothing else.
- **No face search inside dating apps.** Unchanged from the dating work: a stalking risk and against platform terms.

## Files
- `supabase/migrations/0004_report_protect.sql`: `indicators` table with RLS and expiry; `cases.deadline_at`.
- `src/lib/protect.ts`: safety flags, capture rules, routing, evidence packet.
- `src/lib/indicators.ts`: identifier extraction.
- `src/lib/protect-db.ts`: record, link, and purge identifiers.
- Changed: `triage.ts`, `pipeline.ts`, `evidence.ts`, `drafts.ts` (TAKE IT DOWN, NCMEC, and sextortion drafts), `actions.ts` (`logAgencyReport`, deadline on filing), `report-actions.ts` and `report-form.tsx` (intake types), the cases and queue pages, and the crisis board (a TAKE IT DOWN step when images are threatened).

## Not built yet
- Submitting to IC3, the FTC, or NCMEC directly. None of them offer a filing API for this kind of reporter, so the operator pastes the packet. Revisit if one opens.
- A shared, hashed identifier list across agencies. Useful for law enforcement, but it needs a data-sharing agreement and legal review before any white-label agency joins it.
- Outreach to an FBI field office and to groups that work on pig-butchering scams, once there are linked cases to show. Get a lawyer's read before marketing this as a law enforcement feed.
- Automated deepfake detection beyond C2PA credentials. The current check only catches images an AI tool signed.
