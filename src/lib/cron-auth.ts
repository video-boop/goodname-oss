import { timingSafeEqual } from "crypto";

// Bearer check for cron and internal routes, in constant time.
export function bearerOk(header: string | null, secret = process.env.CRON_SECRET): boolean {
  if (!secret || !header) return false;
  const a = Buffer.from(header), b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
