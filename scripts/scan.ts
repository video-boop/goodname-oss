// Run all due scans from the command line. Usage: npm run scan   (add FORCE=1 to ignore cadence)
import { runDueScans } from "../src/lib/pipeline";
runDueScans({ force: process.env.FORCE === "1" }).then((s) => { console.table(s); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
