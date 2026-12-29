import { lookup } from "dns/promises";
import { isIP } from "net";

// Fetches for URLs that came from outside (scanner results, the public report form, broker lists).
// Only http and https, never a private, loopback, link-local or cloud-metadata address, redirects re-checked
// at every hop, and the body capped so one huge page can't stall a scan.

const BLOCKED_V4: [number, number][] = [
  [0x00000000, 8], [0x0a000000, 8], [0x64400000, 10], [0x7f000000, 8], [0xa9fe0000, 16],
  [0xac100000, 12], [0xc0000000, 24], [0xc0a80000, 16], [0xc6120000, 15], [0xe0000000, 4], [0xf0000000, 4],
];
const v4num = (ip: string) => ip.split(".").reduce((n, o) => (n << 8) + Number(o), 0) >>> 0;
function privateV4(ip: string) {
  const n = v4num(ip);
  return BLOCKED_V4.some(([base, bits]) => ((n >>> (32 - bits)) << (32 - bits)) >>> 0 === base);
}
function privateV6(ip: string) {
  const x = ip.toLowerCase();
  if (x === "::" || x === "::1") return true;
  if (x.startsWith("::ffff:")) return privateV4(x.slice(7));
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x);
}
export const isPrivateAddress = (ip: string) => (isIP(ip) === 4 ? privateV4(ip) : isIP(ip) === 6 ? privateV6(ip) : true);

export async function assertPublicUrl(raw: string): Promise<URL> {
  const u = new URL(raw);
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("only http and https");
  if (u.username || u.password) throw new Error("no credentials in URLs");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/i.test(host)) throw new Error("internal host");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new Error("private address");
  return u;
}

export type SafeResponse = { status: number; ok: boolean; url: string; headers: Headers; body: Buffer };

export async function safeFetch(url: string, init: RequestInit & { maxBytes?: number; timeoutMs?: number; maxRedirects?: number } = {}): Promise<SafeResponse> {
  const { maxBytes = 2_000_000, timeoutMs = 8000, maxRedirects = 3, ...rest } = init;
  let current = url;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertPublicUrl(current);
    const r = await fetch(current, { ...rest, redirect: "manual", signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      current = new URL(r.headers.get("location")!, current).toString();
      continue;
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (r.body) {
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) { await reader.cancel(); break; }
        chunks.push(value);
      }
    }
    return { status: r.status, ok: r.ok, url: current, headers: r.headers, body: Buffer.concat(chunks) };
  }
  throw new Error("too many redirects");
}

// What a file really is, from its first bytes, not from its name or the browser's say-so.
export function sniffImage(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (buf.subarray(0, 4).toString("latin1") === "GIF8") return { mime: "image/gif", ext: "gif" };
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return { mime: "image/webp", ext: "webp" };
  const brand = buf.subarray(4, 12).toString("latin1");
  if (/^ftyp(heic|heix|hevc|mif1|msf1)/.test(brand)) return { mime: "image/heic", ext: "heic" };
  if (/^ftyp(avif|avis)/.test(brand)) return { mime: "image/avif", ext: "avif" };
  return null;
}

export const EXT_FOR: Record<string, string> = { "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/heic": "heic", "image/heif": "heic", "image/avif": "avif" };
