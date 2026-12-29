// Drafts the notice text for a case from the alert. The operator edits and submits it on the platform's form.
// Placeholders in [brackets] must be filled by a human. DMCA text includes the statutory statements; do not file
// a DMCA unless the client owns the work.

import { platformByKey, type Platform } from "./platforms";

type AlertRow = { url?: string | null; title?: string | null; snippet?: string | null; instrument?: string | null; classification?: string | null; reasoning?: string | null; source?: string | null; raw?: Record<string, unknown> | null; evidence?: { archive_url?: string; captured_at?: string } | null };

// Guess the platform from the link when the alert didn't come from the report form.
function platformFor(a: AlertRow): Platform | null {
  const fromForm = platformByKey(a.raw?.platform as string | undefined);
  if (fromForm) return fromForm;
  const host = (() => { try { return new URL(a.url ?? "").hostname.replace(/^www\./, ""); } catch { return ""; } })();
  const map: [RegExp, string][] = [[/facebook\.com|fb\.com/, "facebook"], [/instagram\.com/, "instagram"], [/hinge\.co/, "hinge"], [/bumble\.com/, "bumble"], [/tinder\.com/, "tinder"], [/match\.com|pof\.com|okcupid\.com/, "match_group"], [/tiktok\.com/, "tiktok"], [/x\.com|twitter\.com/, "x"], [/linkedin\.com/, "linkedin"], [/craigslist\.org|locanto|oodle/, "classifieds"]];
  const hit = map.find(([re]) => re.test(host));
  return platformByKey(hit ? hit[1] : host ? "other_site" : null);
}

function impersonationDraft(a: AlertRow, archive: string): string {
  const p = platformFor(a);
  const raw = (a.raw ?? {}) as Record<string, string | string[] | number | undefined>;
  const shots = Array.isArray(raw.screenshots) ? raw.screenshots.length : 0;
  const lines = [
    `Impersonation report${p ? `: ${p.label}` : ""}`,
    "",
    p ? `Where to file: ${p.link ? `${p.linkLabel ?? "report form"} ${p.link}` : "in the app or the site's help center"}` : "",
    p ? `How: ${p.how}` : "",
    p ? `Who can file: ${p.whoCanReport}` : "",
    p ? `They will ask for: ${p.needs}` : "",
    "",
    "--- Text to paste ---",
    "",
    `This ${p?.closed ? "profile" : "account"} is using my name and photos and pretending to be me. I did not create it, I have not authorized anyone to use my identity, and I am not on this platform under this profile.`,
    "",
    raw.profile_name ? `Profile name shown: ${raw.profile_name}` : "Profile name shown: [name on the fake profile]",
    a.url ? `Link: ${a.url}` : "Link: [none; profile is inside the app, see screenshots]",
    raw.contacted_how ? `It moved conversations to: ${raw.contacted_how}` : "",
    raw.description ? `What it has been doing (reported to me by someone it contacted): ${String(raw.description).slice(0, 600)}` : (a.snippet ? `What it is doing: ${a.snippet}` : ""),
    "",
    "My real accounts: [links to your verified profiles]",
    shots ? `Attached: ${shots} screenshot${shots > 1 ? "s" : ""} of the fake profile and messages (download them from the case in Goodname).` : "Attach: screenshots of the fake profile.",
    archive,
    "",
    "Please remove this profile and any others using my photos.",
    "",
    "Name: [full legal name]",
    "Email: [email]",
    "",
    p?.closed ? "Note: Goodname cannot see this profile. After filing, ask the person who reported it whether it is still up." : "",
  ];
  return lines.filter((l, i, arr) => !(l === "" && arr[i - 1] === "")).join("\n").trim();
}

export function draftNotice(a: AlertRow): string {
  const url = a.url ?? "[URL]";
  const archive = a.evidence?.archive_url ? `Archived copy: ${a.evidence.archive_url}` : "";
  switch (a.instrument) {
    case "dmca":
      return `DMCA Takedown Notice (17 U.S.C. § 512(c))

To the designated agent:

I am the copyright owner (or authorized agent) of the work described below.

Original work: [describe the photo or asset, where it was first published, date]
Infringing material: ${url}
${archive}

I have a good faith belief that the use of the material described above is not authorized by the copyright owner, its agent, or the law.

The information in this notification is accurate, and under penalty of perjury, I am the owner, or authorized to act on behalf of the owner, of an exclusive right that is allegedly infringed.

Please remove or disable access to the material.

Name: [full legal name]
Address: [mailing address]
Email: [email]
Phone: [phone]
Signature: [typed signature]
Date: ${new Date().toISOString().slice(0, 10)}`;
    case "platform_impersonation":
      return impersonationDraft(a, archive);
    case "ncmec_cybertip":
      return `NCMEC CyberTipline report (possible exploitation of a minor)

Where to file: https://report.cybertip.org
Goodname did not copy the page or any images, on purpose. Do not download, screenshot, or forward anything from it. Give NCMEC the link and let them collect it.

What to include:
- The link: ${url}
- When it was found: ${new Date().toISOString().slice(0, 10)}
- What it appeared to show, in one or two plain sentences, without describing images in detail
- Any usernames, phone numbers, or payment details shown (listed in the Report & Protect section of this case)

After filing, record the CyberTipline report number in this case. NCMEC forwards reports to the FBI and local police.`;
    case "platform_report":
      if (a.classification === "sextortion") return `Sextortion report

Platform: report the account under "sexual exploitation" or "threatening to share intimate images", not as spam.
Account or link: ${url}
${archive}

--- Text to paste ---

This account is threatening to publish sexual images of me, real or fabricated, unless I pay. I have not paid and will not. Please remove the account and preserve its records for law enforcement.

Also file with the FBI at https://www.ic3.gov (use the Report & Protect packet on this case).
Tell the client: do not pay, stop replying, block after saving screenshots, and do not delete the chat.`;
      return `Policy violation report

Content: ${url}
Policy: ${a.classification === "hate_speech" ? "Hate speech" : a.classification === "harassment" ? "Harassment and bullying" : "[policy]"}
Why: ${a.reasoning ?? ""}
${archive}

Report only the specific items that violate policy. Do not report lawful criticism.`;
    case "google_removal":
      return `Google personal information removal request
Form: https://support.google.com/websearch/answer/9673730

URL showing personal info: ${url}
Info exposed: [home address / phone / email]
${archive}`;
    case "broker_optout":
      return `Data broker opt-out

Listing: ${url}
Steps: find the site's opt-out page (search "<site> opt out"), submit the listing URL, confirm by email if required.
If the client has Optery or Incogni, check whether this broker is already covered before filing by hand.
${archive}`;
    case "take_it_down":
      return `TAKE IT DOWN Act removal request (nonconsensual intimate imagery, including altered and AI-generated images)

Where to file: the platform's nonconsensual intimate imagery or "intimate images shared without consent" form. Not the general report button. Covered platforms must have one.
After sending: mark this case filed right away. The platform has 48 hours from receipt to remove the content and known copies, and Goodname rechecks when the window closes.

--- Text to paste ---

I am the person shown in this content (or authorized to act for them). It is an intimate image published without my consent. It may be a real photo, or a real photo of me that was altered or generated to look sexual. I did not consent to its creation or publication.

I am requesting removal under the TAKE IT DOWN Act, within 48 hours of this request, along with any identical copies on your service.

Content: ${url}
Date I found it: ${new Date().toISOString().slice(0, 10)}

My real accounts, for identity: [links to your verified profiles]
Name: [full legal name]
Email: [email]
Signature: [typed signature]

--- Also ---
Adults: create image fingerprints at https://stopncii.org so participating platforms block re-uploads. The image never leaves your device.
Under 18: use https://takeitdown.ncmec.org instead, and report to NCMEC at https://report.cybertip.org.
Do not screenshot or forward the image to anyone else; the link above is enough.`;
    case "host_abuse":
      return `Abuse report to hosting provider / registrar

Site: ${url}
Issue: ${a.reasoning ?? ""}
${archive}
Find the host: https://www.whois.com/whois/ then email abuse@<host>.`;
    default:
      return `No filing instrument. Notes:\n${a.reasoning ?? ""}\n${url}\n${archive}`;
  }
}
