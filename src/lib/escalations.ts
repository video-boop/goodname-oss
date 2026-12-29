import { supabaseAdmin } from "./supabase/admin";
import { platformAdmins } from "./platform";

// Escalations: ESCALATION_POLICY.md (detect, report, purge). Metadata only, platform admins only, never shown to
// workspaces or clients. Workers insert through escalation_create (migration 0014); this app reads and updates
// them with the service role on /admin/escalations.

export type Escalation = {
  id: string; created_at: string; source_tool: string; category: string; url: string | null; trigger_context: string | null;
  job_id: string | null; status: "flagged" | "reported" | "closed"; report_ref: string | null; reported_at: string | null;
  notified_at: string | null; notes: string | null;
};

export const CATEGORIES: Record<string, { label: string; reportTo: string; minor: boolean }> = {
  csam: { label: "Apparent CSAM", reportTo: "NCMEC CyberTipline", minor: true },
  minor_enticement: { label: "Enticement or sextortion of a minor", reportTo: "NCMEC CyberTipline", minor: true },
  child_trafficking: { label: "Child sex trafficking", reportTo: "NCMEC CyberTipline", minor: true },
  ncii_minor: { label: "Intimate imagery, minor", reportTo: "NCMEC Take It Down and CyberTipline", minor: true },
  human_trafficking: { label: "Human trafficking (adult)", reportTo: "Human Trafficking Hotline 1-888-373-7888; tips.fbi.gov if urgent", minor: false },
  ncii_adult: { label: "Intimate imagery, adult client", reportTo: "Client service: StopNCII plus platform takedowns", minor: false },
  imminent_danger: { label: "Imminent danger", reportTo: "911 / local law enforcement first", minor: false },
  test: { label: "Smoke test", reportTo: "Nothing to report. Close it.", minor: false },
};

export const QUICK_REFERENCE: [string, string][] = [
  ["CyberTipline", "report.cybertip.org"],
  ["NCMEC Take It Down (minors' imagery)", "takeitdown.ncmec.org"],
  ["StopNCII (adults)", "stopncii.org"],
  ["National Human Trafficking Hotline", "1-888-373-7888, text 233733"],
  ["FBI tips", "tips.fbi.gov"],
  ["Imminent danger", "911"],
];

export const SMOKE_TEST_MARKER = "GOODNAME-ESCALATION-TEST";

export function emailConfigured() {
  return !!(process.env.RESEND_API_KEY && process.env.ESCALATION_EMAIL_FROM);
}

// Called by /api/cron/workers every 10 minutes. Emails the operator about escalations not yet notified, then marks
// them. The email carries counts and categories only: no URLs, no context. Details stay on the admin page.
export async function notifyEscalations(): Promise<{ sent: number; skipped?: string }> {
  const db = supabaseAdmin();
  const { data: pending } = await db.from("escalations").select("id, category").is("notified_at", null).order("created_at").limit(200);
  if (!pending?.length) return { sent: 0 };
  if (!emailConfigured()) return { sent: 0, skipped: "RESEND_API_KEY or ESCALATION_EMAIL_FROM not set" };

  const to = (process.env.ESCALATION_EMAIL_TO ?? "").split(",").map((e) => e.trim()).filter(Boolean);
  const recipients = to.length ? to : await platformAdmins();
  if (!recipients.length) return { sent: 0, skipped: "no recipients" };

  const counts = new Map<string, number>();
  for (const e of pending) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  const onlyTests = [...counts.keys()].every((c) => c === "test");
  const base = process.env.APP_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  const lines = [...counts.entries()].map(([c, n]) => `${n} × ${CATEGORIES[c]?.label ?? c} (report to: ${CATEGORIES[c]?.reportTo ?? "see policy"})`);
  const text = [
    `${pending.length} new escalation${pending.length === 1 ? "" : "s"} flagged by Goodname.`,
    "",
    ...lines,
    "",
    `Review the metadata (do not open the URLs): ${base}/admin/escalations`,
    "Target: report within 24 hours. Policy: ESCALATION_POLICY.md.",
  ].join("\n");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: process.env.ESCALATION_EMAIL_FROM,
      to: recipients,
      subject: onlyTests ? "Goodname escalation smoke test" : `Goodname escalation: ${pending.length} to review`,
      text,
    }),
  });
  if (!res.ok) return { sent: 0, skipped: `email failed: HTTP ${res.status}` };
  await db.from("escalations").update({ notified_at: new Date().toISOString() }).in("id", pending.map((e) => e.id));
  return { sent: pending.length };
}
