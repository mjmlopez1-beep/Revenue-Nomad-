/**
 * The owner's accuracy counts (lib/table.ts accuracyReport) for a seed file, in process in a temporary data folder:
 * counts only, never a name, a website or an About. For the made-up seed the suites use:
 *
 *   node scripts/make-test-seed.mjs /tmp/seed.json && npx tsx scripts/accuracy-counts.mts /tmp/seed.json
 *
 * Production's own numbers are in Pilot metrics, Data accuracy (GET /api/admin/accuracy).
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const seedPath = process.argv[2];
if (!seedPath) {
  console.error("usage: npx tsx scripts/accuracy-counts.mts <seed.json>");
  process.exit(2);
}
const dir = mkdtempSync(path.join(tmpdir(), "rn-acc-counts-"));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.resolve(seedPath), RN_LOGO_LOOKUP: "off" });
for (const k of ["RN_ABOUT", "RN_SCAN_TEST", "RESEND_API_KEY", "RN_INTEL_SEED_KEY"]) delete process.env[k];
const t = await import("../lib/table");
const r = await t.accuracyReport(Date.now(), 0);
const { sample: _ids, at: _at, ...counts } = r; // eslint-disable-line @typescript-eslint/no-unused-vars
console.log(JSON.stringify(counts, null, 2));
rmSync(dir, { recursive: true, force: true });
process.exit(0);
