// Check images for AI credentials and metadata from the command line.
// Usage: npx tsx scripts/inspect-image.ts photo1.png photo2.jpg [--json]
import { readFileSync } from "fs";
import { basename } from "path";
import { inspectImage } from "../src/lib/forensics";

const args = process.argv.slice(2);
const json = args.includes("--json");
const files = args.filter((a) => a !== "--json");
if (!files.length) { console.error("Usage: npx tsx scripts/inspect-image.ts <image> [more images] [--json]"); process.exit(1); }

for (const f of files) {
  const r = inspectImage(readFileSync(f));
  if (json) { console.log(JSON.stringify({ file: f, ...r }, null, 2)); continue; }
  console.log(`${basename(f)}\n  ${r.verdict}: ${r.summary}`);
  if (r.c2pa) console.log(`  credential: ${JSON.stringify(r.c2pa)}`);
  if (r.exif && Object.keys(r.exif).length) console.log(`  exif: ${JSON.stringify(r.exif)}`);
}
