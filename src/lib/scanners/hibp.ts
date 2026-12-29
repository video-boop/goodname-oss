import type { Scanner, Hit } from "./types";

// Have I Been Pwned v3. Needs HIBP_API_KEY ($3.50/mo for the lowest tier).
// Email only; HIBP does not search phone numbers.
export const hibpScanner: Scanner = {
  name: "hibp",
  handles: (a) => a.type === "email",
  async run(asset) {
    const key = process.env.HIBP_API_KEY;
    if (!key) return { hits: [], skipped: "HIBP_API_KEY not set" };
    const r = await fetch(
      `https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(asset.value)}?truncateResponse=false`,
      { headers: { "hibp-api-key": key, "user-agent": "goodname" }, cache: "no-store" }
    );
    if (r.status === 404) return { hits: [] };
    if (!r.ok) throw new Error(`hibp ${r.status}: ${await r.text()}`);
    const breaches = await r.json();
    const hits: Hit[] = breaches.map((b: Record<string, unknown>) => {
      const classes = (b.DataClasses as string[]) ?? [];
      const hasPassword = classes.some((c) => /password/i.test(c));
      return {
        source: "hibp",
        url: `https://haveibeenpwned.com/breach/${b.Name}`,
        title: `${b.Title} breach`,
        snippet: `${asset.value} appeared in ${b.Title} (${b.BreachDate}). Exposed: ${classes.join(", ")}`,
        raw: { name: b.Name, breach_date: b.BreachDate, data_classes: classes, added: b.AddedDate },
        severity: hasPassword ? "action" : "watch",
        classification: "credential_leak",
        confidence: 1,
        reasoning: hasPassword ? "A password was exposed. Rotate it anywhere it was reused." : "Personal data exposed, no password. Nothing to rotate; watch for phishing.",
        proposed_action: hasPassword ? "Rotate password, enable 2FA, mark as rotated." : "Mark as no action possible.",
        instrument: "none",
      } satisfies Hit;
    });
    return { hits };
  },
};
