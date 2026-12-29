// Pulls scammer identifiers out of free text (tip descriptions, page snippets, case facts) so the same person can
// be recognized across reports and handed to investigators in one list. Pattern matching only; every value is
// "as reported" and unverified. Nothing here contacts or looks up the people behind these identifiers.

export type IndicatorKind = "handle" | "phone" | "email" | "wallet" | "payment" | "messaging" | "domain";
export type Indicator = { kind: IndicatorKind; value: string; label: string };

const RULES: { kind: IndicatorKind; label: string; re: RegExp; norm?: (m: RegExpMatchArray) => string | null }[] = [
  // Crypto wallets. These are the most useful single identifiers for investigators.
  { kind: "wallet", label: "BTC wallet", re: /\b(bc1[ac-hj-np-z02-9]{25,59}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/g, norm: (m) => m[1] },
  { kind: "wallet", label: "ETH/EVM wallet", re: /\b(0x[a-fA-F0-9]{40})\b/g, norm: (m) => m[1].toLowerCase() },
  { kind: "wallet", label: "TRON (USDT) wallet", re: /\b(T[1-9A-HJ-NP-Za-km-z]{33})\b/g, norm: (m) => m[1] },
  // Payment handles.
  { kind: "payment", label: "Cash App", re: /(?:^|[\s(])\$([A-Za-z][A-Za-z0-9_-]{1,19})\b/g, norm: (m) => `cashapp:${m[1].toLowerCase()}` },
  { kind: "payment", label: "PayPal", re: /paypal\.me\/([A-Za-z0-9_.-]{2,40})/gi, norm: (m) => `paypal:${m[1].toLowerCase()}` },
  { kind: "payment", label: "Venmo", re: /venmo(?:\.com\/(?:u\/)?|\s*(?:is|:|at|@)?\s*@)([A-Za-z0-9_-]{3,30})/gi, norm: (m) => `venmo:${m[1].toLowerCase()}` },
  // Off-platform messaging, where scammers move the conversation.
  { kind: "messaging", label: "Telegram", re: /(?:t\.me\/|telegram(?:\s*(?:is|:|at|@))?\s*@)([A-Za-z0-9_]{5,32})/gi, norm: (m) => `telegram:${m[1].toLowerCase()}` },
  { kind: "messaging", label: "WhatsApp", re: /wa\.me\/(\d{8,15})/gi, norm: (m) => `whatsapp:${m[1]}` },
  // Contact details.
  { kind: "email", label: "Email", re: /\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g, norm: (m) => m[1].toLowerCase() },
  { kind: "phone", label: "Phone", re: /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g, norm: (m) => {
    const d = m[0].replace(/\D/g, "");
    // A bare run of digits is usually an order or ID number; accept it only as a plain US-length number.
    if (!/[\s().+-]/.test(m[0].trim())) return d.length === 10 || (d.length === 11 && d.startsWith("1")) ? d : null;
    return d.length >= 10 && d.length <= 15 ? d : null;
  } },
  // Social handles written as @name.
  { kind: "handle", label: "Handle", re: /(?:^|[\s(])@([A-Za-z0-9_.]{3,30})\b/g, norm: (m) => m[1].toLowerCase().replace(/\.$/, "") },
];

const CHAIN_WORDS = /\b(bitcoin|btc|ethereum|eth|usdt|tether|crypto|wallet|tron|trc20|erc20)\b/i;

export function extractIndicators(text: string, exclude: string[] = []): Indicator[] {
  if (!text) return [];
  const skip = new Set(exclude.map((e) => e.toLowerCase().replace(/^@/, "")));
  const out = new Map<string, Indicator>();
  for (const r of RULES) {
    for (const m of text.matchAll(r.re)) {
      const v = r.norm ? r.norm(m) : m[0];
      if (!v) continue;
      // Legacy BTC and TRON patterns overlap with ordinary words and IDs; keep them only when the text talks about crypto.
      if (r.kind === "wallet" && !v.startsWith("bc1") && !v.startsWith("0x") && !CHAIN_WORDS.test(text)) continue;
      // An email's domain or local part should not also show up as a handle.
      if (r.kind === "handle" && [...out.values()].some((o) => (o.kind === "email" && o.value.includes(v)) || ((o.kind === "messaging" || o.kind === "payment") && o.value.endsWith(`:${v}`)))) continue;
      const bare = v.replace(/^[a-z]+:/, "");
      if (skip.has(v) || skip.has(bare)) continue;
      out.set(`${r.kind}|${v}`, { kind: r.kind, value: v, label: r.label });
    }
  }
  return [...out.values()].slice(0, 40);
}

// Client's own identifiers, so they are never recorded as the scammer's.
export function ownValues(assets: { type: string; value: string }[]): string[] {
  return assets.filter((a) => ["handle", "email", "phone", "domain", "brand"].includes(a.type)).flatMap((a) => {
    const v = a.value.trim().toLowerCase().replace(/^@/, "");
    return a.type === "phone" ? [v.replace(/\D/g, "")] : [v];
  });
}
