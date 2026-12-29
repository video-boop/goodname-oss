import type { Scanner, Hit, Asset } from "./types";
import { supabaseAdmin } from "../supabase/admin";
import { workerJob } from "./worker-queue";

// Passive checks from OpenOSINT (github.com/OpenOSINT/OpenOSINT, MIT), run weekly by goodname-workers:
//   domain   -> email-security grade (SPF, DMARC, DKIM) and registry data (expiry, transfer lock), written to
//               domain_checks for the Domains page, with alerts for what needs doing
//   email    -> mentions on paste sites (where leaked credentials surface first)
//   handle   -> paste mentions, and the GitHub account of that name with any emails its commits expose

const WEEK = 7 * 86400e3;
const DAY = 86400e3;

type DomainResult = {
  kind: "domain"; target: string;
  email_security: { grade?: string; issues?: string[]; dkimSelectorsFound?: string[]; dkimProbed?: boolean; dkimWildcard?: boolean; mailProfile?: string; error?: string };
  rdap: { registrar?: string | null; createdDate?: string | null; expiresDate?: string | null; status?: string[]; error?: string };
};
type Pastes = { count?: number; items?: { id: string; time: string; url: string }[]; error?: string };
type Github = { found?: boolean; url?: string; name?: string | null; location?: string | null; public_repos?: number; commit_emails?: string[]; error?: string };
type Result = DomainResult | { kind: "email"; target: string; pastes: Pastes } | { kind: "username"; target: string; pastes: Pastes; github: Github };

export const openosintScanner: Scanner = {
  name: "openosint",
  handles: (a) => ["domain", "email", "handle"].includes(a.type),
  async run(asset: Asset) {
    const v = asset.value.trim();
    const payload = asset.type === "domain" ? { domain: v.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "") }
      : asset.type === "email" ? { email: v.toLowerCase() }
      : { username: v.replace(/^@/, "") };
    if (asset.type === "handle" && !/^[A-Za-z0-9._-]{2,40}$/.test(payload.username!)) return { hits: [], skipped: "not a plain username" };
    const out = await workerJob<Result>(asset, "openosint", payload, WEEK);
    if ("skipped" in out) return { hits: [], skipped: out.skipped };
    const r = out.result;
    if (r.kind === "domain") return { hits: await domainHits(asset, r) };
    const hits = pasteHits(asset, r.target, r.pastes);
    if (r.kind === "username") hits.push(...await githubHits(asset, r.target, r.github));
    return { hits };
  },
};

async function domainHits(asset: Asset, r: DomainResult): Promise<Hit[]> {
  const db = supabaseAdmin();
  const d = r.target;
  const hits: Hit[] = [];
  const checks: { check_name: string; status: "pass" | "warn" | "fail" | "unknown"; detail: string }[] = [];
  const es = r.email_security;

  if (!es.error && es.grade) {
    const g = es.grade;
    checks.push({ check_name: "email_grade", status: g <= "B" ? "pass" : g === "C" ? "warn" : "fail", detail: `Grade ${g}${es.issues?.length ? `: ${es.issues.join(" ")}` : ""}` });
    if (es.mailProfile !== "no-mail") {
      const dk = es.dkimWildcard ? "unknown" : es.dkimSelectorsFound?.length ? "pass" : es.dkimProbed ? "fail" : "unknown";
      checks.push({ check_name: "dkim", status: dk, detail: es.dkimSelectorsFound?.length ? `Selectors: ${es.dkimSelectorsFound.map((s) => s.split(":")[0]).join(", ")}` : es.dkimWildcard ? "DNS answers every selector; can't tell" : "No DKIM key on common selectors" });
    }
    if (g === "D" || g === "F") hits.push({
      source: "openosint", title: `Email from ${d} can be faked (grade ${g})`,
      snippet: (es.issues ?? []).join(" ").slice(0, 400),
      raw: { domain: d, ...es, via: "openosint" },
      severity: "watch", classification: "domain_watch", confidence: 0.9,
      reasoning: `Mail servers have weak or no instructions to reject email that pretends to come from ${d}. Scammers use this to send messages that look like they're from the client.`,
      proposed_action: `Add or tighten the domain's email records: SPF ending in -all, DMARC with p=quarantine then p=reject, and DKIM from the mail provider.`,
      instrument: "none",
    });
  }

  if (!r.rdap.error) {
    const status = r.rdap.status ?? [];
    const locked = status.some((s) => /transfer ?prohibited/i.test(s));
    checks.push({ check_name: "registrar_lock", status: locked ? "pass" : "warn", detail: locked ? `Transfer lock on (${r.rdap.registrar ?? "registrar unknown"})` : `No transfer lock. Status: ${status.join(", ") || "none listed"}` });
    const exp = r.rdap.expiresDate ? Date.parse(r.rdap.expiresDate) : NaN;
    if (!Number.isNaN(exp)) {
      const days = Math.floor((exp - Date.now()) / DAY);
      const when = new Date(exp).toISOString().slice(0, 10);
      checks.push({ check_name: "expiry", status: days < 30 ? "fail" : days < 60 ? "warn" : "pass", detail: `Expires ${when} (${days} days)${r.rdap.registrar ? ` at ${r.rdap.registrar}` : ""}` });
      if (days < 45) hits.push({
        source: "openosint", title: `${d} expires ${when}`,
        snippet: `${days < 0 ? "Expired" : `${days} days left`}. Registrar: ${r.rdap.registrar ?? "unknown"}.`,
        raw: { domain: d, ...r.rdap, via: "openosint" },
        severity: "action", classification: "domain_watch", confidence: 0.95,
        reasoning: `An expired domain can be bought by anyone, who then receives the client's email and can put up a site in their name.`,
        proposed_action: `Renew ${d} now and turn on auto-renew at ${r.rdap.registrar ?? "the registrar"}.`,
        instrument: "none",
      });
    }
    if (!locked) hits.push({
      source: "openosint", title: `${d} has no transfer lock`,
      snippet: `Registry status: ${status.join(", ") || "none listed"}.`,
      raw: { domain: d, ...r.rdap, via: "openosint" },
      severity: "watch", classification: "domain_watch", confidence: 0.85,
      reasoning: `Without a transfer lock, someone who gets into the registrar account (or tricks support) can move the domain away quickly.`,
      proposed_action: `Turn on the transfer lock (often called "domain lock") in the registrar account, and make sure that account has two-factor login.`,
      instrument: "none",
    });
  }

  for (const c of checks) {
    await db.from("domain_checks").upsert({ client_id: asset.client_id, domain: d, ...c, checked_at: new Date().toISOString() }, { onConflict: "client_id,domain,check_name" });
  }
  return hits;
}

function pasteHits(asset: Asset, target: string, p: Pastes): Hit[] {
  if (p.error || !p.items?.length) return [];
  const isEmail = target.includes("@");
  return p.items.slice(0, 15).map((it) => ({
    source: "openosint", url: it.url, title: `${target} appears in a paste (${(it.time ?? "").slice(0, 10) || "date unknown"})`,
    snippet: `A paste site dump mentions ${target}. Pastes are where leaked logins and personal details are often posted first.`,
    raw: { target, paste: it, via: "openosint/psbdmp" },
    severity: isEmail ? "action" : "watch",
    classification: isEmail ? "credential_leak" : "personal_data",
    confidence: isEmail ? 0.7 : 0.4,
    reasoning: isEmail
      ? `The client's email address is in a pasted dump. If a password is next to it, that password is public.`
      : `The username appears in a paste. It may be the client or someone else with the same handle; open it to check.`,
    proposed_action: isEmail
      ? `Open the paste. If it lists a password, change it everywhere it was used and turn on two-factor login. Ask the paste site to remove it.`
      : `Open the paste. If it's about the client, ask the paste site to remove it; otherwise dismiss.`,
    instrument: isEmail ? "host_abuse" : "none",
  }));
}

async function githubHits(asset: Asset, user: string, g: Github): Promise<Hit[]> {
  if (g.error || !g.found || !g.commit_emails?.length) return [];
  const { data: own } = await supabaseAdmin().from("assets").select("value").eq("client_id", asset.client_id).eq("type", "email");
  const mine = new Set((own ?? []).map((a) => a.value.toLowerCase()));
  const theirs = g.commit_emails.filter((e) => mine.has(e.toLowerCase()));
  if (!theirs.length) return [];   // emails we don't know as the client's: likely a different person with this name
  return [{
    source: "openosint", url: g.url, title: `GitHub @${user} exposes ${theirs.join(", ")}`,
    snippet: `Public commits on github.com/${user} carry the client's email address${theirs.length > 1 ? "es" : ""}.`,
    raw: { username: user, github: g, exposed: theirs, via: "openosint/github" },
    severity: "watch", classification: "personal_data", confidence: 0.85,
    reasoning: `Anyone can read commit author emails on public repositories, so this address is easy to harvest for spam and phishing.`,
    proposed_action: `In GitHub settings, turn on "Keep my email addresses private" and "Block command line pushes that expose my email". Old commits keep the address; rewriting them is optional.`,
    instrument: "none",
  }];
}
