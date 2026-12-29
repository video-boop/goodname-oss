# Goodname Escalation Policy: Child Exploitation, Trafficking, and NCII

Version 1.0, drafted 2026-10-31. Applies to the Goodname app and all server-side tools (optional goodname-workers). Keep a copy with any worker deployment. Review annually or when the law changes.

## 1. Purpose

Goodname's scanners (maigret, openosint, ct_watch, broker tools, and any future tool) crawl public sources and will occasionally surface material that appears to involve child sexual abuse material (CSAM), sexual exploitation or enticement of a minor, sex or labor trafficking, or nonconsensual intimate imagery (NCII). This policy defines exactly what the system and its operators do in those cases.

The governing principle: **detect, report, purge.** Goodname is never a repository for this material or an investigative body. We route it to the organizations with legal authority to handle it, keep only the minimum metadata needed to prove we reported it, and delete everything else.

## 2. Legal background (why the rules are what they are)

- Possession of CSAM is a strict liability federal crime (18 U.S.C. 2252/2252A). There is no good-intent or research exception for private companies. Only NCMEC and law enforcement have statutory cover to hold it.
- 18 U.S.C. 2258A, as amended by the REPORT Act (2024), requires electronic service providers to report apparent CSAM, child sex trafficking, and enticement of a minor to NCMEC's CyberTipline, and to preserve report contents for one year. Whether or not Goodname meets the statutory definition of a provider, we follow this framework voluntarily.
- The federal TAKE IT DOWN Act requires platforms to remove reported NCII within 48 hours. NCII of adults is handled as a client service, not a criminal escalation, unless a minor is involved.

## 3. Hard rules (non-negotiable)

1. **Never download, copy, store, cache, screenshot, or re-host suspected content.** Not for evidence, not for verification, not temporarily.
2. **Never open suspected CSAM to "check."** If context (site, filename, description, surrounding text) makes exploitation apparent, that is enough to report. Viewing it helps no one and harms the reviewer.
3. **Record metadata only:** URL, source tool, timestamp, category, and the non-content context that triggered the flag. No images, no video, no message bodies containing imagery.
4. **Purge immediately.** Any content a worker fetched before the flag fired (temp files, response bodies, container scratch space) is deleted as part of the escalation, before anything else happens.
5. **Never surface the material or links to it in the client-facing app.** Escalations are invisible to clients. A link in a dashboard is distribution.
6. **No private databases.** Goodname does not build or keep lists of suspected offenders, suspected victims, or exploitation sources. We do not do attribution or investigation. That work belongs to law enforcement.
7. **No tipping off.** Operators do not contact site owners, uploaders, or any person who appears in flagged material. Takedown requests for this category go through NCMEC and law enforcement, not through us.
8. **Report fast.** Target: CyberTipline report filed within 24 hours of an escalation being flagged, same day whenever possible.

## 4. Escalation categories and destinations

| Category | What it looks like in our data | Report to |
|---|---|---|
| Apparent CSAM | Imagery or explicit offers involving minors found by any scanner | NCMEC CyberTipline, report.cybertip.org |
| Enticement / sextortion of a minor | Grooming, solicitation, or extortion of someone identified as under 18 | NCMEC CyberTipline |
| Child sex trafficking | Advertising or arranging commercial sex involving a minor | NCMEC CyberTipline |
| Human trafficking (adult, sex or labor) | Indicators of coerced commercial sex or forced labor | National Human Trafficking Hotline (Polaris), 1-888-373-7888, text 233733; tips.fbi.gov for urgent federal matters |
| NCII involving a minor | Intimate imagery of a client or third party who is under 18 | NCMEC Take It Down (takeitdown.ncmec.org) AND CyberTipline |
| NCII, adult client | Intimate imagery of an adult client shared without consent | Client service flow: StopNCII.org hash submission plus platform takedowns under the TAKE IT DOWN Act. Not a criminal escalation unless other factors apply. |
| Imminent danger to a person | Credible, specific, immediate threat | 911 / local law enforcement first, then the relevant line above |

If a case fits more than one row, file with every destination listed. When unsure whether a subject is a minor, treat them as a minor and report to NCMEC; NCMEC triages.

## 5. Workflow

1. **Flag (automated).** A worker's trigger logic fires. The worker writes an escalation record (metadata only), suppresses the finding from normal job results and client-visible alerts, purges any fetched content, and continues the job.
2. **Notify (automated).** Admin notification goes out immediately (email to the operator). Escalations are never batched into the normal digest.
3. **Review (human, metadata only).** The operator (the designated reviewer) reviews the escalation record in the admin panel. Review means reading the URL, source, and trigger context. It never means visiting the URL to view suspected CSAM.
4. **Report (human).** File with the destination(s) in section 4. Record the report confirmation number or reference in the escalation record. CyberTipline reports are filed through the public form; if escalation volume ever grows, register with NCMEC's ESP program for API reporting.
5. **Close and preserve.** Mark the escalation reported. The metadata record is preserved for 1 year minimum (mirrors 2258A), then eligible for deletion. Nothing else is retained.
6. **Law enforcement follow-up.** If NCMEC or law enforcement contacts us, we cooperate fully, respond to valid legal process, and preserve the escalation record for as long as they ask.

## 6. Client communication

- Escalations are not shown in the client dashboard and are not described to the client in specifics.
- If the flagged material targets the client (for example NCII of the client, or sextortion of a client's child), the operator contacts the client directly, explains that a report was filed with the proper authority, and walks them through the victim-side resources (Take It Down, StopNCII, FBI, local law enforcement). We do not send them the link.
- If the flagged material does not involve the client, the client is not told. It was found incidentally and reported; it is not their data.

## 7. Operator wellbeing

Even metadata-level exposure to this category is corrosive. Keep escalation review brief and factual, never review this material late at night or in bulk, and if a case is disturbing, step away after filing. If volume ever becomes more than rare and incidental, that is the point to engage counsel and formal partnerships rather than scale up solo review.

## 8. What this policy forbids building

For the record, because the product roadmap will keep growing: Goodname will not build scanners whose purpose is to seek out exploitation content, a stored corpus or index of such content, offender identification features, or any "silent collection" capability in this category. Detection stays incidental to the service's normal reputation and privacy work; everything detected follows sections 3 through 5.

## 9. Quick reference card

- CyberTipline: report.cybertip.org
- NCMEC Take It Down (minors' imagery): takeitdown.ncmec.org
- StopNCII (adults): stopncii.org
- National Human Trafficking Hotline: 1-888-373-7888, text 233733
- FBI tips: tips.fbi.gov
- Imminent danger: 911

Policy owner: the operator of this deployment. Questions or edge cases: when in doubt, report to NCMEC and purge.
