/**
 * Every company the nightly readers read is kept (lib/about/run.ts, lib/leaders/run.ts, Dec 25, 2026).
 *
 * Both runs read several sites at once and save every 20. A save takes the list of finished reads and starts a new one. A
 * read still on its way at that moment used to be added to the list already taken, and was lost: not stored, not counted,
 * and read again the next night. Here 90 made-up sites answer after different waits, twelve at a time, so every save has
 * reads on their way. In process; nothing leaves the machine.
 *
 *   npx tsx scripts/test-reads-kept.mts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const SITES = 90;
const dir = mkdtempSync(path.join(tmpdir(), "rn-reads-"));
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    members: [{ id: "m1", name: "Ada Admin", email: "ada@example.com", title: "Founder", token: "tok-ada" }],
    companies: Array.from({ length: SITES }, (_, i) => ({ id: `c_${i}`, fields: { name: `Made Up ${i}`, website: `made-up-${i}.test` } })),
    engagements: [],
    contacts: [],
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ADMIN_EMAILS: "ada@example.com", RN_LOGO_LOOKUP: "off" });
for (const k of ["RN_LEADERS", "RN_ABOUT", "RN_SCAN", "RN_SCAN_TEST", "RN_ABOUT_TEST_PORT", "RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_TIERS"]) delete process.env[k];

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${JSON.stringify(detail)}`}`);
};

const { runAbout } = await import("../lib/about/run");
const { runLeaders } = await import("../lib/leaders/run");
const stored = () => JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")) as { about?: { companies: Record<string, unknown> }; leaders?: Record<string, unknown> };

/** A site that answers after 1 to 40 ms, each at its own time. */
let asked = 0;
const page = async () => {
  await new Promise((r) => setTimeout(r, 1 + ((asked++ * 17) % 40)));
  return { ok: false as const, kind: "failed" as const, reason: "timeout" };
};

console.log("\nEvery finished read is kept");
const about = await runAbout({ fetchPage: page, delayMs: 0, concurrency: 12 });
check(`About: ${SITES} sites asked for, ${SITES} counted`, about.total === SITES && about.done === SITES, [about.total, about.done]);
check("  and each one's answer is stored", Object.keys(stored().about?.companies ?? {}).length === SITES, Object.keys(stored().about?.companies ?? {}).length);
const leaders = await runLeaders({ fetchHome: page, delayMs: 0, concurrency: 12, scope: "all" });
check(`leaders: ${SITES} sites asked for, ${SITES} counted`, leaders.total === SITES && leaders.done === SITES, [leaders.total, leaders.done]);
check("  and each one's answer is stored", Object.keys(stored().leaders ?? {}).length === SITES, Object.keys(stored().leaders ?? {}).length);

rmSync(dir, { recursive: true, force: true });
console.log(`\n${failed ? "FAILED" : "passed"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
