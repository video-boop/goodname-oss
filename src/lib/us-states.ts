// US states and DC, for reading a state out of free-text "City, State" and for state-specific steps.
// Goodname serves people in every state; nothing should assume California.
export const US_STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

// "Redding, CA", "Austin Texas", "Portland, OR 97201" -> "CA" / "TX" / "OR". Null when it can't tell.
export function stateFrom(text: string | null | undefined): string | null {
  const t = (text ?? "").replace(/\d{5}(-\d{4})?/g, "").trim();
  if (!t) return null;
  const code = t.match(/(?:^|[\s,])([A-Za-z]{2})\.?\s*$/)?.[1]?.toUpperCase();
  if (code && US_STATES[code]) return code;
  const lower = t.toLowerCase();
  const byName = Object.entries(US_STATES).sort((a, b) => b[1].length - a[1].length).find(([, n]) => lower.endsWith(n.toLowerCase()));
  return byName ? byName[0] : null;
}

// The city part alone: "Redding, CA" -> "Redding".
export function cityFrom(text: string | null | undefined): string {
  const t = (text ?? "").replace(/\d{5}(-\d{4})?/g, "").trim();
  const st = stateFrom(t);
  if (!st) return t.replace(/,\s*$/, "");
  return t.replace(new RegExp(`[\\s,]*(${st}|${US_STATES[st]})\\.?\\s*$`, "i"), "").trim();
}
