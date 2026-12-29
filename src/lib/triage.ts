import OpenAI from "openai";
import { z } from "zod";
import type { Hit, Asset } from "./scanners/types";
import { siteIntelFor } from "./sites";
import { safetyFlags, safetyClassification } from "./protect";

// Classifies a hit. Uses OpenAI when OPENAI_API_KEY is set (any OpenAI-compatible endpoint works via OPENAI_BASE_URL),
// otherwise a conservative heuristic so the pipeline still runs end to end.

export const Triage = z.object({
  severity: z.enum(["info", "watch", "action"]),
  classification: z.enum(["impersonation", "image_misuse", "image_match", "personal_data", "harassment", "hate_speech", "defamation", "scam", "domain_watch", "credential_leak", "negative_press", "intimate_imagery", "sextortion", "minor_safety", "harmless"]),
  confidence: z.number().min(0).max(1),
  reasoning: z.string(),
  proposed_action: z.string(),
  instrument: z.enum(["dmca", "platform_impersonation", "platform_report", "google_removal", "broker_optout", "take_it_down", "host_abuse", "ncmec_cybertip", "none"]),
});
export type TriageResult = z.infer<typeof Triage>;

const SYSTEM = `You triage web and social findings for a reputation monitoring service. The client is a public figure or small brand. Classify each finding and propose one action. Rules:
- "action" severity only when there is a concrete, lawful instrument: impersonation report, DMCA on client-owned content, personal data removal, platform policy violation (hate speech, harassment, nonconsensual imagery), scam.
- Criticism, negative reviews, and accurate reporting are "watch" at most, classification negative_press or harmless, instrument none. Never propose mass-reporting lawful content.
- Owned properties (the client's own site, verified accounts, podcast directories) are harmless unless the content itself is a problem.
- Data broker and people-search listings are personal_data, instrument broker_optout (plus google_removal if it shows an address or phone).
- Source "romance" comes from dating, scam, and classifieds searches on the client's name. A dating or personals profile, classified ad, or scam report that uses the client's name or photos is impersonation (or scam if it asks for money), severity action, instrument platform_impersonation. If it is clearly a different person who shares the name, severity info, classification harmless. If you cannot tell, severity watch with low confidence and say what would settle it.
- Sources "lens", "tineye", and "yandex" are reverse image matches on the client's photos. Fake dating profiles rarely use the client's real name, so judge by the site and page, not by whether the name appears.
- When "Known site" is given, it is Goodname's record of that domain from past cases. Follow it unless the page clearly shows otherwise.
- Source "watched_sites" is a site-restricted search on a site Goodname watches (first is sotwe.com, a mirror of public X posts and profiles). Mirrors only copy X, so any report goes to X, not the mirror. An account posing as the client is impersonation, instrument platform_impersonation. Threats, harassment, hate, doxxing, or sexualized content about the client is action, instrument platform_report. Criticism and opinion are watch, negative_press, instrument none. The client's own posts and accounts are harmless.
- Source "tip" is a report from a member of the public through the client's report form; treat as impersonation unless the description clearly says otherwise.
- Sexual, nude, or sexualized images of the client, real or AI-generated (deepfakes, "undressed" edits), are intimate_imagery, severity action, instrument take_it_down.
- Threats to publish sexual images (real or fabricated) unless the client pays are sextortion, severity action, instrument platform_report.
- Anything that may sexualize, exploit, or recruit someone under 18 is minor_safety, severity action, instrument ncmec_cybertip. Do not describe the content beyond what is needed to route it.
- Keep reasoning to two sentences. Proposed action is one sentence naming the exact step.
Respond with JSON only.`;

const IMAGE_SOURCES = ["lens", "tineye", "yandex"];

const ownedDomains = (assets: Asset[]) => assets.filter((a) => a.type === "domain").map((a) => a.value.toLowerCase());

export async function triage(hit: Hit, asset: Asset, clientAssets: Asset[]): Promise<TriageResult> {
  // Scanner already decided (breach matches, lookalike domains).
  if (hit.severity && hit.classification && hit.confidence != null) {
    return { severity: hit.severity, classification: hit.classification as TriageResult["classification"], confidence: hit.confidence, reasoning: hit.reasoning ?? "", proposed_action: hit.proposed_action ?? "", instrument: (hit.instrument as TriageResult["instrument"]) ?? "none" };
  }
  const host = (() => { try { return new URL(hit.url ?? "").hostname.replace(/^www\./, ""); } catch { return ""; } })();
  if (host && ownedDomains(clientAssets).some((d) => host === d || host.endsWith("." + d))) {
    return { severity: "info", classification: "harmless", confidence: 0.95, reasoning: "Result is on a domain the client owns.", proposed_action: "None.", instrument: "none" };
  }

  // Known sites from past cases (see sites.ts). Checked before the name-mention rule below, because fake dating
  // profiles almost never carry the client's real name and would otherwise be dismissed as harmless lookalikes.
  const known = await siteIntelFor(hit.url);
  if (known && known.category !== "reverse_search" && IMAGE_SOURCES.includes(hit.source)) {
    return { severity: known.severity, classification: known.classification, confidence: known.severity === "action" ? 0.85 : 0.7, reasoning: `Known site: ${known.label}. ${known.what_it_means}`, proposed_action: known.how_to_act, instrument: known.instrument };
  }

  if (IMAGE_SOURCES.includes(hit.source)) {
    const terms = clientAssets.filter((a) => ["name", "brand", "handle"].includes(a.type)).map((a) => a.value.toLowerCase().replace(/^@/, ""));
    const hay = `${hit.title ?? ""} ${hit.snippet ?? ""} ${hit.url ?? ""}`.toLowerCase();
    const mentions = terms.some((t) => hay.includes(t));
    if (!mentions) {
      return { severity: "info", classification: "harmless", confidence: 0.85, reasoning: "Visually similar image only. The page does not mention the client's name, brands, or handles.", proposed_action: "None.", instrument: "none" };
    }
  }

  if (process.env.OPENAI_API_KEY) {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, baseURL: process.env.OPENAI_BASE_URL });
    const user = `Client: ${clientAssets.filter((a) => a.type === "name").map((a) => a.value).join(", ")}
Brands/handles: ${clientAssets.filter((a) => ["brand", "handle"].includes(a.type)).map((a) => a.value).join(", ")}
Owned domains: ${ownedDomains(clientAssets).join(", ")}
Matched asset: ${asset.type} = ${asset.value}
Source: ${hit.source}
Known site: ${known ? `${known.label} (${known.category}): ${known.what_it_means}` : "none"}
URL: ${hit.url ?? ""}
Title: ${hit.title ?? ""}
Snippet: ${hit.snippet ?? ""}
Raw: ${JSON.stringify(hit.raw ?? {}).slice(0, 800)}`;
    const res = await openai.chat.completions.create({
      model: process.env.TRIAGE_MODEL ?? "gpt-4o-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: SYSTEM }, { role: "user", content: user }],
    });
    const rawText = res.choices[0]?.message?.content ?? "";
    const coerced = coerce(rawText);
    const parsed = Triage.safeParse(coerced);
    if (parsed.success) return parsed.data;
    const h = heuristic(hit, host);
    return { ...h, reasoning: `Classifier output rejected (${parsed.error.issues.map((i) => i.path.join(".") + ": " + i.message).join("; ").slice(0, 160)}). ${h.reasoning}` };
  }
  return heuristic(hit, host);
}

// Safety pass on top of any classifier: minor safety, sextortion, and intimate imagery are never left to a model's
// judgment alone, because they change how evidence is handled (see protect.ts).
// Web pages that merely discuss these topics (news, sermons, articles) stay as classified; only findings that are
// already a problem, or reports sent in by people, get escalated.
export function applySafety<T extends TriageResult>(t: T, text: string, fromReport = false): T {
  if (!fromReport && ["harmless", "negative_press", "domain_watch", "credential_leak", "personal_data"].includes(t.classification)) return t;
  const flags = safetyFlags(text);
  const cls = safetyClassification(flags, t.classification);
  if (!cls || cls === t.classification) return t;
  const instrument = cls === "minor_safety" ? "ncmec_cybertip" : cls === "intimate_imagery" ? "take_it_down" : t.instrument === "none" ? "platform_report" : t.instrument;
  const note = cls === "minor_safety" ? "Flagged as possible minor safety: no page copy, screenshot, or archive is made. Report the URL to NCMEC." : cls === "sextortion" ? "Flagged as sextortion: route to IC3 and the platform, and tell the client not to pay." : "Flagged as intimate imagery: file a TAKE IT DOWN request with the platform (48-hour removal).";
  return { ...t, classification: cls, severity: "action", instrument, confidence: Math.max(t.confidence, 0.6), reasoning: `${note} ${t.reasoning}`.trim() };
}

const hitText = (hit: Hit) => `${hit.title ?? ""} ${hit.snippet ?? ""}`;

export async function triageSafe(hit: Hit, asset: Asset, clientAssets: Asset[]): Promise<TriageResult & { triage_error?: string }> {
  try { return applySafety(await triage(hit, asset, clientAssets), hitText(hit), hit.source === "tip"); }
  catch (e) {
    const host = (() => { try { return new URL(hit.url ?? "").hostname.replace(/^www\./, ""); } catch { return ""; } })();
    const h = heuristic(hit, host);
    return applySafety({ ...h, reasoning: `Classifier unavailable (${(e as Error).message.slice(0, 80)}). ${h.reasoning}`, triage_error: (e as Error).message }, hitText(hit), hit.source === "tip");
  }
}

const CLASSES = Triage.shape.classification.options as readonly string[];
const INSTRUMENTS = Triage.shape.instrument.options as readonly string[];

// Models vary in how they shape JSON. Accept the common variations instead of discarding the answer.
function coerce(text: string): Record<string, unknown> {
  let t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = t.indexOf("{"), end = t.lastIndexOf("}");
  if (start >= 0 && end > start) t = t.slice(start, end + 1);
  let o: Record<string, unknown> = {};
  try { o = JSON.parse(t); } catch { return {}; }
  if (o.result && typeof o.result === "object") o = o.result as Record<string, unknown>;
  const norm = (v: unknown) => String(v ?? "").toLowerCase().trim().replace(/[\s-]+/g, "_");
  const sev = norm(o.severity);
  const cls = norm(o.classification ?? o.category ?? o.class);
  const ins = norm(o.instrument ?? o.action_type);
  let conf = Number(o.confidence);
  if (conf > 1) conf = conf / 100;
  return {
    severity: ["info", "watch", "action"].includes(sev) ? sev : sev === "high" || sev === "critical" ? "action" : sev === "medium" || sev === "low" ? "watch" : "info",
    classification: CLASSES.includes(cls) ? cls : "harmless",
    confidence: Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0.5,
    reasoning: String(o.reasoning ?? o.reason ?? ""),
    proposed_action: String(o.proposed_action ?? o.action ?? o.recommendation ?? ""),
    instrument: INSTRUMENTS.includes(ins) ? ins : "none",
  };
}

function heuristic(hit: Hit, host: string): TriageResult {

  const text = `${hit.title ?? ""} ${hit.snippet ?? ""}`.toLowerCase();
  if (hit.source === "watched_sites") return { severity: "watch", classification: "negative_press", confidence: 0.3, reasoning: "Mention of the client on a watched site (no classifier configured).", proposed_action: "Open it and decide: the client's own account, criticism, impersonation, or harassment to report to the original platform.", instrument: "none" };
  if (IMAGE_SOURCES.includes(hit.source)) return { severity: "watch", classification: "image_match", confidence: 0.7, reasoning: "Client image found on a third-party site. Needs a human look to decide if it is licensed or misused.", proposed_action: "Open the page and decide: licensed use, press, or misuse (DMCA).", instrument: "none" };
  if (/people[- ]search|whitepages|spokeo|beenverified|radaris|mylife|fastpeoplesearch|truepeoplesearch/.test(host + text)) return { severity: "action", classification: "personal_data", confidence: 0.85, reasoning: "People-search or data broker listing.", proposed_action: "File broker opt-out and Google personal info removal.", instrument: "broker_optout" };
  if (/\b(scam|fraud|fake|impost|pretend)/.test(text)) return { severity: "watch", classification: "scam", confidence: 0.4, reasoning: "Keyword match only, no classifier configured.", proposed_action: "Review manually.", instrument: "none" };
  return { severity: "info", classification: "harmless", confidence: 0.3, reasoning: "No classifier configured (OPENAI_API_KEY unset); defaulting to harmless for review.", proposed_action: "Review manually.", instrument: "none" };
}
