// Image forensics: reads an image's embedded metadata and reports whether an AI tool signed it.
// Dependency-free, works on PNG and JPEG (the formats scam screenshots and photos arrive in).
//
// What it looks for, strongest first:
//   1. C2PA Content Credentials (PNG caBX chunk, JPEG APP11 JUMBF). OpenAI, Adobe Firefly, Microsoft, Google and
//      others sign generated images. The signature also records the tool, the model, and the creation time.
//      In the Oct 2026 romance-scam case this proved the "TrueHearts payment page" photo was made with ChatGPT.
//   2. IPTC digital source type in XMP (used by Meta, Google and others even without a full C2PA manifest).
//   3. EXIF: camera make/model, software, dates, and the "Screenshot" marker iPhones write.
//
// Limits: metadata is easy to strip. Re-saving, screenshotting, or uploading through most social apps removes it,
// so "no credential found" never means "real". Only a positive result is evidence.
// The credential signature is detected, not cryptographically verified; for a verified report, upload the
// original file at https://contentcredentials.org/verify.

export type ForensicsVerdict = "ai_generated" | "ai_edited" | "camera_photo" | "screenshot" | "no_metadata";

export type Forensics = {
  format: "png" | "jpeg" | "other";
  verdict: ForensicsVerdict;
  summary: string;                         // one plain sentence for the review queue
  c2pa?: {
    generator?: string;                    // e.g. "OpenAI Media Service API"
    software_agent?: string;               // e.g. "ChatGPT gpt-image"
    digital_source_type?: string;          // e.g. "trainedAlgorithmicMedia"
    created_at?: string;                   // ISO time recorded in the manifest
    signer?: string;                       // organization named on the signing certificate, when recognizable
  };
  xmp_source_type?: string;
  exif?: { make?: string; model?: string; software?: string; taken_at?: string; description?: string; user_comment?: string };
};

const AI_TYPES = ["trainedAlgorithmicMedia", "algorithmicMedia"];
const AI_EDIT_TYPES = ["compositeWithTrainedAlgorithmicMedia", "algorithmicallyEnhanced", "compositeSynthetic"];
const SIGNERS = ["OpenAI", "Adobe", "Google", "Microsoft", "Meta", "Truepic", "Samsung", "Leica", "Sony", "Nikon", "Canon", "Qualcomm", "Midjourney", "Stability", "Runway", "TikTok", "LinkedIn"];

const ascii = (b: Buffer) => b.toString("latin1");

// --- container parsing -------------------------------------------------------------------------------------------

type Parts = { format: Forensics["format"]; c2pa: Buffer[]; exif: Buffer[]; xmp: string[] };

function splitPng(buf: Buffer): Parts {
  const out: Parts = { format: "png", c2pa: [], exif: [], xmp: [] };
  let i = 8;
  while (i + 8 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = ascii(buf.subarray(i + 4, i + 8));
    const data = buf.subarray(i + 8, Math.min(buf.length, i + 8 + len));
    if (type === "caBX") out.c2pa.push(data);
    else if (type === "eXIf") out.exif.push(data);
    else if ((type === "iTXt" || type === "tEXt") && ascii(data.subarray(0, 17)) === "XML:com.adobe.xmp") out.xmp.push(data.toString("utf8"));
    if (type === "IEND") break;
    i += 12 + len;
  }
  return out;
}

function splitJpeg(buf: Buffer): Parts {
  const out: Parts = { format: "jpeg", c2pa: [], exif: [], xmp: [] };
  let i = 2;
  while (i + 4 <= buf.length && buf[i] === 0xff) {
    const marker = buf[i + 1];
    if (marker === 0xda || marker === 0xd9) break;        // start of scan / end of image: no more metadata
    if (marker >= 0xd0 && marker <= 0xd7) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    const data = buf.subarray(i + 4, Math.min(buf.length, i + 2 + len));
    if (marker === 0xe1 && ascii(data.subarray(0, 6)) === "Exif\0\0") out.exif.push(data.subarray(6));
    else if (marker === 0xe1 && ascii(data.subarray(0, 28)).startsWith("http://ns.adobe.com/xap/1.0/")) out.xmp.push(data.toString("utf8"));
    else if (marker === 0xeb && data.includes("jumb")) out.c2pa.push(data);   // APP11 JUMBF, may be split across segments
    i += 2 + len;
  }
  return out;
}

// --- C2PA (JUMBF boxes holding CBOR). We pull the few labeled strings we need rather than decoding the whole tree.

function cborTextAt(b: Buffer, i: number): string | undefined {
  const h = b[i];
  if (h === undefined || h >> 5 !== 3) return undefined;   // major type 3 = text string
  const info = h & 0x1f;
  let len = info, start = i + 1;
  if (info === 24) { len = b[i + 1]; start = i + 2; }
  else if (info === 25) { len = b.readUInt16BE(i + 1); start = i + 3; }
  else if (info > 25) return undefined;
  return b.subarray(start, start + len).toString("utf8");
}

// Finds `label`, then the next CBOR key `key` within `window` bytes, and returns its text value.
function cborValueAfter(b: Buffer, label: string, key: string, window = 300): string | undefined {
  const at = b.indexOf(label);
  if (at < 0) return undefined;
  const keyBytes = Buffer.concat([Buffer.from([0x60 + key.length]), Buffer.from(key)]);
  const k = b.indexOf(keyBytes, at);
  if (k < 0 || k - at > window) return undefined;
  return cborTextAt(b, k + keyBytes.length);
}

function readC2pa(blob: Buffer): NonNullable<Forensics["c2pa"]> {
  const s = ascii(blob);
  const dst = s.match(/digitalsourcetype\/([A-Za-z]+)/)?.[1];
  const created = (() => {
    const at = s.indexOf("c2pa.created");
    const m = at >= 0 ? s.slice(at, at + 200).match(/(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z)/) : null;
    return m?.[1];
  })();
  const agentName = cborValueAfter(blob, "softwareAgent", "name");
  const agentVersion = cborValueAfter(blob, "softwareAgent", "version", 400);
  const generator = cborValueAfter(blob, "claim_generator_info", "name") ?? s.match(/claim_generator.{1,4}([A-Za-z][\x20-\x7e]{3,60})/)?.[1];
  const signer = SIGNERS.find((o) => new RegExp(`${o}[\\x20-\\x7e]{0,30}(?:LLC|Inc|Corporation|Ltd|OpCo|Platforms)`).test(s));
  return {
    generator,
    software_agent: [agentName, agentVersion].filter(Boolean).join(" ") || undefined,
    digital_source_type: dst,
    created_at: created,
    signer,
  };
}

// --- EXIF (TIFF IFDs). Only the handful of tags useful for scam evidence.

function readExif(t: Buffer): NonNullable<Forensics["exif"]> {
  const out: NonNullable<Forensics["exif"]> = {};
  if (t.length < 8) return out;
  const le = ascii(t.subarray(0, 2)) === "II";
  const u16 = (o: number) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
  const u32 = (o: number) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  const str = (o: number, n: number) => t.subarray(o, o + n).toString("latin1").replace(/\0+$/, "").trim();
  const walk = (off: number, depth: number) => {
    if (depth > 2 || off + 2 > t.length) return;
    const n = u16(off);
    for (let k = 0; k < n; k++) {
      const e = off + 2 + k * 12;
      if (e + 12 > t.length) return;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      const size = type === 2 || type === 7 ? count : 0;
      const vo = size > 4 ? u32(e + 8) : e + 8;
      if (vo + size > t.length) continue;
      if (tag === 0x8769) { walk(u32(e + 8), depth + 1); continue; }   // Exif sub-IFD
      if (!size) continue;
      const v = str(vo, size);
      if (tag === 0x010f) out.make = v;
      else if (tag === 0x0110) out.model = v;
      else if (tag === 0x0131) out.software = v;
      else if (tag === 0x010e) out.description = v;
      else if (tag === 0x9003 || (tag === 0x0132 && !out.taken_at)) out.taken_at = v;
      else if (tag === 0x9286) out.user_comment = str(vo + 8, size - 8);    // first 8 bytes are the charset id
    }
  };
  walk(u32(4), 0);
  return out;
}

// --- verdict -----------------------------------------------------------------------------------------------------

export function inspectImage(buf: Buffer): Forensics {
  const isPng = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const parts: Parts = isPng ? splitPng(buf) : isJpeg ? splitJpeg(buf) : { format: "other", c2pa: [], exif: [], xmp: [] };

  const c2pa = parts.c2pa.length ? readC2pa(Buffer.concat(parts.c2pa)) : undefined;
  const xmp = parts.xmp.join("\n");
  const xmpType = xmp.match(/digitalsourcetype\/([A-Za-z]+)/i)?.[1];
  const exif = parts.exif.length ? readExif(parts.exif[0]) : undefined;

  const srcType = c2pa?.digital_source_type ?? xmpType;
  const tool = [c2pa?.software_agent, c2pa?.generator && !c2pa.software_agent?.includes(c2pa.generator) ? `via ${c2pa.generator}` : ""].filter(Boolean).join(" ");
  const when = c2pa?.created_at ? ` on ${c2pa.created_at.replace("T", " ").replace(/\.\d+Z$/, " UTC").replace(/Z$/, " UTC")}` : "";
  const isShot = /screenshot/i.test(`${exif?.user_comment ?? ""} ${exif?.description ?? ""} ${xmp.match(/<exif:UserComment>([^<]*)/)?.[1] ?? ""}`);

  let verdict: ForensicsVerdict, summary: string;
  if (srcType && AI_TYPES.includes(srcType)) {
    verdict = "ai_generated";
    summary = c2pa
      ? `AI-generated: signed Content Credentials${c2pa.signer ? ` from ${c2pa.signer}` : ""}${tool ? `, made with ${tool}` : ""}${when}.`
      : `AI-generated: the file's metadata labels it as ${srcType}.`;
  } else if (srcType && AI_EDIT_TYPES.includes(srcType)) {
    verdict = "ai_edited";
    summary = `Edited with AI (${srcType})${tool ? ` using ${tool}` : ""}${when}.`;
  } else if (isShot) {
    verdict = "screenshot";
    summary = `Screenshot${exif?.taken_at ? ` taken ${exif.taken_at}` : ""}. Original camera data is gone, so AI use can't be ruled in or out from the file.`;
  } else if (exif?.make || exif?.model) {
    verdict = "camera_photo";
    summary = `Camera photo: ${[exif.make, exif.model].filter(Boolean).join(" ")}${exif.taken_at ? `, ${exif.taken_at}` : ""}${exif.software ? `, software ${exif.software}` : ""}. No AI credential found.`;
  } else {
    verdict = "no_metadata";
    summary = "No camera data or credentials. Metadata was stripped (common for images saved from social media or messaging apps), so the file alone can't say whether it is AI.";
  }
  if (c2pa && verdict !== "ai_generated" && verdict !== "ai_edited") summary += ` Has Content Credentials${c2pa.signer ? ` from ${c2pa.signer}` : ""}${tool ? ` (${tool})` : ""}.`;

  return { format: parts.format, verdict, summary, c2pa, xmp_source_type: xmpType, exif };
}
