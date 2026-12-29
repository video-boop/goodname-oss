import { NextResponse } from "next/server";

// Switch the active client, then go to a page: /go?c=<client id>&to=/queue
export async function GET(req: Request) {
  const u = new URL(req.url);
  const c = u.searchParams.get("c") ?? "";
  const to = u.searchParams.get("to") ?? "/client";
  let target = new URL("/client", u.origin);
  try { const t = new URL(to, u.origin); if (t.origin === u.origin) target = t; } catch { /* keep default */ }
  const res = NextResponse.redirect(target);
  if (/^[0-9a-f-]{36}$/i.test(c)) res.cookies.set("rm_client", c, { path: "/", maxAge: 31536000, sameSite: "lax" });
  return res;
}
