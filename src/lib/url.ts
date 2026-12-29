// One place for URL handling. A finding is the same finding whichever engine returned it, so fingerprints
// use the canonical form: lowercase host without www/m, tracking parameters dropped, fragment dropped.

const TRACKING = /^(utm_|fbclid$|gclid$|igshid$|igsh$|mc_|ref$|ref_src$|_hs|yclid$|msclkid$|si$|feature$|share|src$|source$|cmpid$|ncid$|ocid$|trk$|trkInfo$|originalSubdomain$)/i;

export const hostOf = (u?: string | null): string => { try { return new URL(u ?? "").hostname.toLowerCase().replace(/^(www|m|mobile)\./, ""); } catch { return ""; } };

export function canonicalUrl(u?: string | null): string {
  if (!u) return "";
  try {
    const x = new URL(u);
    const host = x.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
    const keep = [...x.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const qs = keep.length ? "?" + keep.map(([k, v]) => `${k}=${v}`).join("&") : "";
    const path = x.pathname.replace(/\/+$/, "") || "/";
    return `${host}${path}${qs}`;
  } catch { return u.trim().toLowerCase(); }
}
