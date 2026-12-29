// Report & Protect. Decides where a fraud finding should be reported (platform, IC3, FTC, NCMEC, the trafficking
// hotline, a TAKE IT DOWN request) and builds one evidence packet the operator can paste into each form.
// Goodname collects what is public or what the client and reporters sent in, and hands it off. It never contacts
// a scammer, never tries to identify one, and never stores imagery that may involve a minor.
// See docs/report-and-protect.md.

import type { Indicator } from "./indicators";

export type SafetyFlags = { minor: boolean; sextortion: boolean; intimate: boolean; recruitment: boolean; money: boolean };

// Classifications that change how evidence is handled.
export const PROTECTED = ["minor_safety", "intimate_imagery", "sextortion"] as const;
export const isProtected = (classification?: string | null) => !!classification && (PROTECTED as readonly string[]).includes(classification);
// No copy of the page, no screenshot, no web archive, no image previews. Record the URL and report it.
export const noCapture = (classification?: string | null) => classification === "minor_safety";
// Keep the page hash and text copy for the record, but never screenshot or push to a public archive,
// since that would make another copy of the imagery.
export const textOnlyCapture = (classification?: string | null) => classification === "intimate_imagery" || classification === "sextortion";
export const captureModeFor = (classification?: string | null): "full" | "text" | "none" => noCapture(classification) ? "none" : textOnlyCapture(classification) ? "text" : "full";

// Scanner payloads carry image links for previews. Drop them for minor safety findings so no screen ever loads them.
export function stripImagery(raw: Record<string, unknown>): Record<string, unknown> {
  const { thumbnail: _t, image: _i, images: _is, thumbnails: _ts, ...rest } = raw;
  void _t; void _i; void _is; void _ts;
  return { ...rest, imagery_removed: true };
}

const MINOR = /\b(minor|underage|under[ -]?18|child(ren)?|kid|teen(ager)?s?|middle school|high school|junior high|(?:[5-9]|1[0-2])th grade|grade (?:[5-9]|1[0-2])|1[0-7] ?(?:yo|y\/o|years? old)|age(?:d)? 1[0-7])\b/i;
const THREAT = /\b(leak|share|send|post|expose|release|spread|show)\w*\b[^.]{0,80}\b(nude|naked|pics?|photos?|videos?|images?|private)/i;
const DEMAND = /\b(pay|money|unless|or else|bitcoin|btc|crypto|gift ?cards?|cash ?app|venmo|zelle|wire|\$\d)/i;
const SEXTORT = /\bsextort\w*/i;
const SOLICIT = /\b(ask\w*|want\w*|request\w*|beg\w*|pressur\w*|send me|sent me)\b[^.]{0,40}\b(pics?|photos?|nudes?|videos?|images?|selfies?)\b/i;
const INTIMATE = /\b(nudes?|naked|explicit|porn\w*|sexual\w*|nsfw|deep ?fakes?|undress\w*|nudif\w*|intimate)\b/i;
const RECRUIT = /\b(model(?:ing|ling)? (?:job|gig|contract|agency)|job offer (?:abroad|overseas)|work (?:abroad|overseas)|visa (?:sponsor\w*|paid)|recruit\w*|escort\w*|travel (?:paid|for work) [^.]{0,40}(?:job|offer))\b/i;

export function safetyFlags(text: string): SafetyFlags {
  const t = text ?? "";
  const sextortion = SEXTORT.test(t) || (THREAT.test(t) && DEMAND.test(t));
  return {
    minor: MINOR.test(t) && (INTIMATE.test(t) || sextortion || THREAT.test(t) || SOLICIT.test(t) || RECRUIT.test(t)),
    sextortion,
    intimate: INTIMATE.test(t),
    recruitment: RECRUIT.test(t),
    money: DEMAND.test(t),
  };
}

// The classification a finding should carry once safety flags are known. Never downgrades an existing one.
export function safetyClassification(flags: SafetyFlags, current?: string | null): string | null {
  if (flags.minor) return "minor_safety";
  if (current === "minor_safety") return current;
  if (flags.sextortion) return "sextortion";
  if (current === "sextortion") return current;
  if (flags.intimate && ["impersonation", "image_match", "image_misuse", "harassment", "scam"].includes(current ?? "")) return "intimate_imagery";
  return null;
}

export type Route = { key: string; label: string; why: string; link: string; how: string };

const R: Record<string, Omit<Route, "why">> = {
  ic3: { key: "ic3", label: "FBI IC3", link: "https://www.ic3.gov", how: "File a complaint and paste the packet into the description. Record the complaint ID here." },
  ftc: { key: "ftc", label: "FTC ReportFraud", link: "https://reportfraud.ftc.gov", how: "Choose impersonation or romance scam, paste the packet, and record the report number." },
  take_it_down_act: { key: "take_it_down_act", label: "TAKE IT DOWN Act request", link: "", how: "Use the platform's nonconsensual intimate imagery form (not the general report). The platform has 48 hours from receipt to remove it and known copies. Mark the case filed the moment it is sent so the clock starts." },
  stopncii: { key: "stopncii", label: "StopNCII (adults)", link: "https://stopncii.org", how: "The client creates a fingerprint of the image on their own device. Participating platforms block matching uploads. The image is never uploaded." },
  ncmec: { key: "ncmec", label: "NCMEC CyberTipline", link: "https://report.cybertip.org", how: "Report the URL and what was seen. Do not download, screenshot, or forward the imagery; give NCMEC the link and let them collect it." },
  ncmec_takeitdown: { key: "ncmec_takeitdown", label: "NCMEC Take It Down (under 18)", link: "https://takeitdown.ncmec.org", how: "For a young person whose images are being shared or threatened. The young person or a parent creates the fingerprint on their own device." },
  hotline: { key: "hotline", label: "National Human Trafficking Hotline", link: "https://humantraffickinghotline.org", how: "Call 1-888-373-7888 or text 233733. Use for recruitment posts, fake job or modeling offers, or anyone who appears to be held or forced." },
};

export function routesFor(a: { classification?: string | null; instrument?: string | null; source?: string | null }, flags: SafetyFlags): Route[] {
  const out: Route[] = [];
  const add = (k: keyof typeof R, why: string) => { if (!out.some((o) => o.key === k)) out.push({ ...R[k], why }); };
  const c = a.classification ?? "";
  if (c === "minor_safety" || flags.minor) {
    add("ncmec", "The finding may involve someone under 18. NCMEC is the required route, and it forwards to the FBI and local police.");
    if (flags.sextortion || flags.intimate) add("ncmec_takeitdown", "Blocks the images from being reposted on participating platforms.");
  }
  if (c === "sextortion" || flags.sextortion) {
    add("ic3", "Sextortion is a federal crime and an FBI priority. Linked reports help connect cases from the same network.");
    if (!flags.minor) add("stopncii", "Blocks real or claimed images from being posted on major platforms before the threat is carried out.");
  }
  if (c === "intimate_imagery" || a.instrument === "take_it_down") {
    add("take_it_down_act", "Covers real, altered, and AI-generated intimate images published without consent.");
    if (!flags.minor) add("stopncii", "Stops the same images being re-uploaded on participating platforms.");
  }
  if (["scam", "impersonation"].includes(c) || a.source === "tip") {
    if (flags.money || c === "scam") add("ic3", "Someone used the client's identity to ask for money or payment details.");
    add("ftc", "Impersonation and romance scam reports feed the database police and regulators search.");
  }
  if (flags.recruitment) add("hotline", "The post recruits people with job, travel, or modeling offers, which is a common trafficking pattern.");
  return out;
}

type PacketAlert = {
  url?: string | null; title?: string | null; snippet?: string | null; source?: string | null; classification?: string | null;
  first_seen?: string | null; evidence?: { archive_url?: string; html_sha256?: string; captured_at?: string } | null;
  raw?: Record<string, unknown> | null;
};

const when = (iso?: string | null) => (iso ? new Date(iso).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "");

// One plain-text packet for every destination. Says only what Goodname holds; every identifier is "as reported".
export function buildPacket(a: PacketAlert, opts: { clientName: string; caseRef?: string; indicators: Indicator[]; linkedReports: number }): string {
  const raw = (a.raw ?? {}) as Record<string, unknown>;
  const minor = a.classification === "minor_safety";
  const lines: string[] = [];
  lines.push(`Evidence summary${opts.caseRef ? ` (${opts.caseRef})` : ""}`);
  lines.push(`Person being impersonated or targeted: ${opts.clientName}`);
  lines.push(`Type: ${LABEL[a.classification ?? ""] ?? a.classification ?? "Fraud"}`);
  lines.push(`First recorded: ${when(a.first_seen)}`);
  lines.push(`How it was found: ${a.source === "tip" ? "reported by a member of the public through the client's report form" : `automated monitoring (${a.source})`}`);
  lines.push("");
  if (a.url) lines.push(`Where: ${a.url}`);
  if (raw.platform_label) lines.push(`Platform: ${raw.platform_label}`);
  if (raw.profile_name) lines.push(`Name on the account: ${raw.profile_name}`);
  if (a.title && a.source !== "tip") lines.push(`Page title: ${a.title}`);
  const what = (raw.description as string) || a.snippet;
  if (what) lines.push("", "What happened:", String(what).slice(0, 1500));
  if (raw.payment_info) lines.push("", `Payment requested: ${String(raw.payment_info).slice(0, 300)}`);
  if (raw.contacted_how) lines.push(`Moved the conversation to: ${String(raw.contacted_how).slice(0, 200)}`);
  if (opts.indicators.length) {
    lines.push("", "Identifiers used by the account (as reported, not verified):");
    for (const i of opts.indicators) lines.push(`- ${i.label}: ${i.value.replace(/^[a-z]+:/, "")}`);
  }
  if (opts.linkedReports > 0) lines.push("", `The same identifiers appear in ${opts.linkedReports} other report${opts.linkedReports > 1 ? "s" : ""} handled by this agency. Case references are available on request.`);
  lines.push("", "Evidence held:");
  if (minor) lines.push("- URL only. No copy of the page or images was made, because the content may involve a minor.");
  else {
    if (a.evidence?.html_sha256) lines.push(`- Page copy captured ${when(a.evidence.captured_at)}, SHA-256 ${a.evidence.html_sha256}`);
    if (a.evidence?.archive_url && !isProtected(a.classification)) lines.push(`- Public archive: ${a.evidence.archive_url}`);
    const shots = Array.isArray(raw.screenshots) ? raw.screenshots.length : 0;
    if (shots) lines.push(`- ${shots} screenshot${shots > 1 ? "s" : ""} from the reporter, held privately`);
    const ai = (Array.isArray(raw.forensics) ? raw.forensics : []).filter((f: { verdict?: string }) => f.verdict === "ai_generated" || f.verdict === "ai_edited");
    if (ai.length) lines.push(`- ${ai.length} image${ai.length > 1 ? "s" : ""} carry an AI tool's content credentials (generated or edited)`);
    if (lines[lines.length - 1] === "Evidence held:") lines.push("- The link above. Ask for screenshots if needed.");
  }
  lines.push("", `Prepared ${when(new Date().toISOString())} by the client's monitoring service. No one from this service contacted the account holder.`);
  return lines.join("\n");
}

const LABEL: Record<string, string> = {
  impersonation: "Impersonation (fake account using the client's name or photos)",
  scam: "Fraud using the client's identity",
  sextortion: "Sextortion (threat to share real or fabricated sexual images unless paid)",
  intimate_imagery: "Nonconsensual intimate imagery (real, altered, or AI-generated)",
  minor_safety: "Possible exploitation of a minor",
  image_misuse: "Misuse of the client's images",
  harassment: "Harassment",
};
