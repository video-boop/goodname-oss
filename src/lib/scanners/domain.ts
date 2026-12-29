import type { Scanner, Hit } from "./types";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Domain hardening checks via DNS over HTTPS (no API key needed). Writes to domain_checks directly.

async function doh(name: string, type: string) {
  const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`, { cache: "no-store" });
  if (!r.ok) return null;
  return r.json();
}

export const domainScanner: Scanner = {
  name: "domain",
  handles: (a) => a.type === "domain",
  async run(asset) {
    const db = supabaseAdmin();
    const d = asset.value.toLowerCase();
    const checks: { check_name: string; status: "pass" | "warn" | "fail" | "unknown"; detail: string }[] = [];

    const ns = await doh(d, "NS");
    const nsNames: string[] = (ns?.Answer ?? []).map((a: { data: string }) => a.data.toLowerCase());
    const onCf = nsNames.some((n) => n.includes("cloudflare"));
    checks.push({ check_name: "proxied", status: onCf ? "pass" : "warn", detail: onCf ? "Nameservers are Cloudflare" : `Nameservers: ${nsNames.join(", ") || "none found"}` });

    const ds = await doh(d, "DS");
    checks.push({ check_name: "dnssec", status: ds?.Answer?.length ? "pass" : "fail", detail: ds?.Answer?.length ? "DS record present" : "No DS record; DNSSEC is off" });

    const txt = await doh(d, "TXT");
    const txts: string[] = (txt?.Answer ?? []).map((a: { data: string }) => a.data.replace(/"/g, ""));
    const spf = txts.find((t) => t.startsWith("v=spf1"));
    checks.push({ check_name: "spf", status: spf ? (spf.includes("-all") ? "pass" : "warn") : "fail", detail: spf ?? "No SPF record" });

    const dm = await doh(`_dmarc.${d}`, "TXT");
    const dmarc = ((dm?.Answer ?? []).map((a: { data: string }) => a.data.replace(/"/g, "")) as string[]).find((t) => t.startsWith("v=DMARC1"));
    const p = dmarc?.match(/p=(\w+)/)?.[1];
    checks.push({ check_name: "dmarc", status: p === "reject" ? "pass" : p ? "warn" : "fail", detail: dmarc ?? "No DMARC record" });

    const mx = await doh(d, "MX");
    checks.push({ check_name: "mx", status: mx?.Answer?.length ? "pass" : "unknown", detail: (mx?.Answer ?? []).map((a: { data: string }) => a.data).join(", ") || "No MX" });

    for (const c of checks) {
      await db.from("domain_checks").upsert({ client_id: asset.client_id, domain: d, ...c, checked_at: new Date().toISOString() }, { onConflict: "client_id,domain,check_name" });
    }

    // Lookalike domains moved to lookalike.ts (dnstwist plus certificate transparency).
    const hits: Hit[] = [];
    return { hits };
  },
};
