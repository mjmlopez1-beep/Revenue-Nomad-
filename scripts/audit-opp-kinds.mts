/**
 * The opportunity audit (lib/oppKind.ts, lib/table.ts oppKindReport): every listing the weekly scan follows, first seen in
 * the last 7 and 30 days, counted by kind (direct client, through an intermediary, talent network, fractional firm,
 * staffing agency, marketplace, evergreen application, full-time opening, contract project) and by function, with how
 * many are still open and how many count as active demand. Counts only: never a company, a title or a link, except
 * the well-known firms on the rule list's hand list.
 *
 * Read only. The state is copied into a new temporary folder and read there, so the file given is never written:
 *
 *   npx tsx scripts/audit-opp-kinds.mts <state: intel.json, or the data folder that holds it> [seed.json] [--now ISO] [--json]
 *
 * With no seed, RN_INTEL_SEED or the data folder's own seed is used, as the server would. The made-up seed the suites use:
 *
 *   node scripts/make-test-seed.mjs /tmp/seed.json && npx tsx scripts/audit-opp-kinds.mts /tmp/empty-dir /tmp/seed.json
 */
import { cpSync, existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const v = args[i + 1];
  args.splice(i, 2);
  return v ?? "";
};
const nowArg = flag("--now");
const asJson = args.includes("--json");
const rest = args.filter((a) => a !== "--json");
// --json prints one JSON object and nothing else there: a start's own lines (lib/table.ts namesPass) go to stderr.
const say = console.log;
if (asJson) console.log = console.error;
const [statePath, seedPath] = rest;
if (!statePath) {
  console.error("usage: npx tsx scripts/audit-opp-kinds.mts <intel.json | data folder> [seed.json] [--now ISO] [--json]");
  process.exit(2);
}
const nowMs = nowArg ? Date.parse(nowArg) : Date.now();
if (!Number.isFinite(nowMs)) {
  console.error(`audit-opp-kinds: --now is not a date: ${nowArg}`);
  process.exit(2);
}

const dir = mkdtempSync(path.join(tmpdir(), "rn-opp-audit-"));
const src = path.resolve(statePath);
if (existsSync(src)) {
  if (statSync(src).isDirectory()) {
    // The state's own files only (intel.json and its pieces), never a seed or a key.
    cpSync(src, dir, { recursive: true, filter: (f) => !/intel-seed|\.key$|\.private\./.test(path.basename(f)) });
  } else cpSync(src, path.join(dir, "intel.json"));
}
const env: Record<string, string> = { RN_DATA_DIR: dir, RN_LOGO_LOOKUP: "off" };
if (seedPath) env.RN_INTEL_SEED = path.resolve(seedPath);
Object.assign(process.env, env);
for (const k of ["RN_ABOUT", "RN_SCAN_TEST", "RESEND_API_KEY", "RN_SCHEDULER"]) delete process.env[k];

const KIND_WORDS: Record<string, string> = {
  direct: "Direct client",
  via: "Through an intermediary",
  network: "Talent network",
  evergreen: "Evergreen application",
  firm: "Fractional firm",
  staffing: "Staffing agency",
  marketplace: "Marketplace",
  fulltime: "Full-time opening",
  project: "Not a leader's role",
};
const KINDS = Object.keys(KIND_WORDS);

try {
  const t = await import("../lib/table");
  const r = await t.oppKindReport(nowMs);
  if (asJson) say(JSON.stringify(r, null, 2));
  else {
    console.log(`Opportunity kinds, as of ${r.at.slice(0, 10)}`);
    for (const d of ["7", "30"] as const) {
      const w = r.days[d];
      console.log(`\nFirst seen in the last ${d} days: ${w.listings} listings, ${w.open} still open, ${w.demand} active demand: ${w.demand - w.throughIntermediary} from ${w.demandPosters} companies, ${w.throughIntermediary} through an intermediary for an unnamed client`);
      console.log(`  Most open listings from one poster: ${w.topPosterOpen}`);
      for (const k of KINDS) if (w.byKind[k as keyof typeof w.byKind]) console.log(`  ${KIND_WORDS[k].padEnd(24)} ${w.byKind[k as keyof typeof w.byKind]}`);
      const hand = Object.entries(w.handListed);
      if (hand.length) console.log(`  Open, by hand-listed poster: ${hand.map(([n, k]) => `${n} ${k}`).join(", ")}`);
      const fns = Object.entries(w.byFunction).sort((a, b) => b[1].listings - a[1].listings || a[0].localeCompare(b[0]));
      if (fns.length) {
        console.log(`  ${"Function".padEnd(20)} ${"listed".padStart(6)} ${"open".padStart(5)} ${"demand".padStart(6)}  by kind`);
        for (const [fn, f] of fns)
          console.log(`  ${fn.padEnd(20)} ${String(f.listings).padStart(6)} ${String(f.open).padStart(5)} ${String(f.demand).padStart(6)}  ${KINDS.filter((k) => f.byKind[k as keyof typeof f.byKind]).map((k) => `${k} ${f.byKind[k as keyof typeof f.byKind]}`).join(", ")}`);
      }
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(0);
