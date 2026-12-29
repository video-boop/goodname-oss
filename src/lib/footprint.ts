import OpenAI from "openai";
import { supabaseAdmin } from "./supabase/admin";
import type { BoardState } from "./crisis";

// Footprint report: runs every scanner for one client, then pulls everything Goodname holds on them into one
// snapshot and writes a short plain-language summary with the top things to do. Server only.
// Callers check access first (operator session, or the client's board token).

export type Section = { key: string; title: string; count: number; items: { label: string; detail?: string; url?: string | null }[] };
export type FootprintData = { identity: { label: string; values: string[] }[]; sections: Section[]; scanned: number; deferred: number };
export type FootprintReport = { id: string; created_at: string; level: "low" | "medium" | "high"; summary: string; actions: { title: string; why: string }[]; data: FootprintData; requested_by: string };

const host = (u?: string | null) => { try { return new URL(u ?? "").hostname.replace(/^www\./, ""); } catch { return ""; } };

async function collect(clientId: string): Promise<FootprintData & { counts: Record<string, number> }> {
  const db = supabaseAdmin();
  const [{ data: client }, { data: assets }, { data: alerts }, { data: leaks }, { data: domains }] = await Promise.all([
    db.from("clients").select("name, settings").eq("id", clientId).single(),
    db.from("assets").select("type, value, platform").eq("client_id", clientId).eq("active", true),
    db.from("alerts").select("source, url, title, snippet, classification, severity, status, raw").eq("client_id", clientId).neq("status", "dismissed").order("first_seen", { ascending: false }).limit(1000),
    db.from("leak_matches").select("breach_name, breach_date, data_classes, status").eq("client_id", clientId).order("breach_date", { ascending: false }),
    db.from("domain_checks").select("domain, check_name, status, detail").eq("client_id", clientId).in("status", ["fail", "warn"]),
  ]);
  const board = (client?.settings as { crisis_board?: BoardState } | null)?.crisis_board;
  const by = (t: string) => (assets ?? []).filter((a) => a.type === t).map((a) => (a.platform ? `${a.value} (${a.platform})` : a.value));
  const identity = [
    { label: "Names", values: [...by("name"), ...by("brand")] }, { label: "Accounts", values: by("handle") },
    { label: "Email addresses", values: by("email") }, { label: "Phone numbers", values: by("phone") },
    { label: "Websites", values: by("domain") }, { label: "Photos watched", values: by("image").length ? [`${by("image").length} photos`] : [] },
  ].filter((x) => x.values.length);

  const A = alerts ?? [];
  const pick = (f: (a: (typeof A)[number]) => boolean, label: (a: (typeof A)[number]) => string, limit = 25) => {
    const rows = A.filter(f);
    return { count: rows.length, items: rows.slice(0, limit).map((a) => ({ label: label(a), detail: a.snippet?.slice(0, 160) ?? undefined, url: a.url })) };
  };
  const emailSites = (board?.email_sites ?? []).flatMap((e) => e.found.map((f) => ({ label: f.domain, detail: e.email })));
  const sections: Section[] = [
    { key: "fakes", title: "Possible fake profiles and impersonation", ...pick((a) => ["impersonation", "scam"].includes(a.classification ?? "") && a.source !== "usernames", (a) => `${host(a.url) || a.source}: ${a.title ?? ""}`) },
    { key: "people_search", title: "People-search listings (address, phone, relatives)", ...pick((a) => a.classification === "personal_data", (a) => host(a.url) || (a.title ?? "")) },
    { key: "breaches", title: "Data breaches your email or phone is in", count: leaks?.length ?? 0, items: (leaks ?? []).slice(0, 25).map((l) => ({ label: l.breach_name, detail: `${l.breach_date ?? ""} · ${(l.data_classes ?? []).slice(0, 4).join(", ")}${l.status !== "new" ? " · handled" : ""}` })) },
    { key: "usernames", title: "Accounts using your username on other sites", ...pick((a) => a.source === "usernames", (a) => (a.raw as { site?: string } | null)?.site ?? a.title ?? "") },
    { key: "email_sites", title: "Sites your email is signed up on", count: emailSites.length, items: emailSites.slice(0, 40) },
    { key: "images", title: "Your photos found elsewhere (to review)", ...pick((a) => ["lens", "yandex", "tineye"].includes(a.source) && a.severity !== "info", (a) => host(a.url) || (a.title ?? "")) },
    { key: "mentions", title: "Web mentions to keep an eye on", ...pick((a) => ["websearch", "romance", "watched_sites", "youtube"].includes(a.source) && !["impersonation", "scam", "personal_data"].includes(a.classification ?? "") && a.severity !== "info", (a) => a.title ?? host(a.url)) },
    { key: "website", title: "Website and email security gaps", count: domains?.length ?? 0, items: (domains ?? []).map((d) => ({ label: `${d.domain}: ${d.check_name}`, detail: `${d.status}${d.detail ? ` · ${d.detail}` : ""}` })) },
  ];
  const counts = Object.fromEntries(sections.map((s) => [s.key, s.count]));
  return { identity, sections, scanned: 0, deferred: 0, counts };
}

function levelOf(c: Record<string, number>): "low" | "medium" | "high" {
  const score = c.fakes * 4 + c.people_search * 3 + Math.min(c.breaches, 10) + Math.min(c.usernames, 10) * 0.5 + c.images + Math.min(c.mentions, 10) * 0.5 + c.website;
  return score >= 20 || c.fakes >= 3 ? "high" : score >= 6 ? "medium" : "low";
}

function fallback(name: string, c: Record<string, number>) {
  const lines: string[] = [];
  if (c.fakes) lines.push(`${c.fakes} possible fake profiles or impersonation accounts need a look.`);
  if (c.people_search) lines.push(`Your details are on ${c.people_search} people-search listings, where anyone can find your address and phone.`);
  if (c.breaches) lines.push(`Your email or phone appears in ${c.breaches} data breaches.`);
  if (c.email_sites) lines.push(`Your email is signed up on ${c.email_sites} sites.`);
  if (c.usernames) lines.push(`${c.usernames} accounts on other sites use your username.`);
  if (c.images) lines.push(`${c.images} copies of your photos turned up on other sites.`);
  if (c.website) lines.push(`Your website has ${c.website} security settings to fix.`);
  const actions = [
    c.fakes && { title: "Review the possible fake profiles", why: "Report the real ones to the platform as impersonation." },
    c.people_search && { title: "Remove people-search listings", why: "They show your address and phone to anyone, and come back if not re-checked." },
    c.breaches && { title: "Change passwords from breached accounts", why: "Use a new password for each and turn on two-step verification." },
    c.email_sites && { title: "Close accounts you don't use", why: "Old accounts are easy targets and leak your details." },
    c.website && { title: "Fix your website's security settings", why: "Stops others sending email as your domain or taking it over." },
  ].filter(Boolean) as { title: string; why: string }[];
  return { summary: lines.length ? `${name}: ${lines.join(" ")}` : `${name}: nothing significant turned up in this scan.`, actions };
}

async function summarize(name: string, data: FootprintData, c: Record<string, number>) {
  if (!process.env.OPENAI_API_KEY) return fallback(name, c);
  const brief = data.sections.map((s) => `${s.title}: ${s.count}${s.items.length ? ` (e.g. ${s.items.slice(0, 6).map((i) => i.label).join("; ")})` : ""}`).join("\n");
  try {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, baseURL: process.env.OPENAI_BASE_URL });
    const res = await openai.chat.completions.create({
      model: process.env.TRIAGE_MODEL ?? "gpt-4o-mini", temperature: 0.2, response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "You write a short digital-footprint summary for a non-technical person, often older and stressed. Plain, calm, direct words. No jargon, no dramatic phrasing, no em dashes. Never invent findings; use only the counts and examples given. Many image and username matches are lookalikes or different people with the same name, so describe those as 'to review', not as confirmed. Return JSON: {\"summary\": 3 to 5 short sentences, \"actions\": up to 5 items of {\"title\": imperative, under 8 words, \"why\": one sentence}} ordered most important first." },
        { role: "user", content: `Person: ${name}\nFindings:\n${brief}` },
      ],
    });
    const j = JSON.parse(res.choices[0]?.message?.content ?? "{}") as { summary?: string; actions?: { title?: string; why?: string }[] };
    if (!j.summary) return fallback(name, c);
    return { summary: String(j.summary).slice(0, 1200).replace(/—/g, ","), actions: (j.actions ?? []).slice(0, 5).map((a) => ({ title: String(a.title ?? "").slice(0, 80), why: String(a.why ?? "").slice(0, 240).replace(/—/g, ",") })).filter((a) => a.title) };
  } catch { return fallback(name, c); }
}

// Runs the scanners (bounded), collects, summarizes, stores. Returns the new report.
export async function runFootprint(clientId: string, requestedBy: "operator" | "client"): Promise<FootprintReport> {
  const db = supabaseAdmin();
  const { runDueScans } = await import("./pipeline");
  const ran = await runDueScans({ force: true, clientId, budgetMs: 200_000 });
  const { data: client } = await db.from("clients").select("name").eq("id", clientId).single();
  const { counts, ...data } = await collect(clientId);
  data.scanned = ran.filter((r) => r.status === "ok").length;
  data.deferred = ran.filter((r) => r.status === "deferred").length;
  const { summary, actions } = await summarize(client?.name ?? "This person", data, counts);
  const level = levelOf(counts);
  const { data: row, error } = await db.from("footprint_reports").insert({ client_id: clientId, requested_by: requestedBy, level, summary, actions, data }).select("*").single();
  if (error || !row) throw new Error(error?.message ?? "Could not save the report");
  await db.from("audit_log").insert({ client_id: clientId, actor: null, action: "footprint.run", target_type: "footprint_report", target_id: row.id, meta: { level, requested_by: requestedBy } });
  return row as FootprintReport;
}

export async function latestFootprint(clientId: string, limit = 1): Promise<FootprintReport[]> {
  const { data } = await supabaseAdmin().from("footprint_reports").select("*").eq("client_id", clientId).order("created_at", { ascending: false }).limit(limit);
  return (data ?? []) as FootprintReport[];
}

