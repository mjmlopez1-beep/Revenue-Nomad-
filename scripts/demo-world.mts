/**
 * The made-up world of the walk and of the private test copy (lib/demo/world.ts), written into a folder:
 *
 *   npx tsx scripts/demo-world.mts <empty folder> [--key <32 letters or more>] [--now 2026-12-25T15:00:00Z]
 *
 * It prints each person's sign-in token (the rn_table cookie). Every company, person and price is invented. With DATABASE_URL and
 * RN_VISITORS=1 set, the companies that looked at the fractionals' pages go into that database, which has to be empty or its own.
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const dir = path.resolve(args.find((a, k) => !a.startsWith("--") && !args[k - 1]?.startsWith("--")) ?? "");
if (dir === path.resolve("") || (existsSync(dir) && readdirSync(dir).length)) {
  console.error("Name an empty folder: npx tsx scripts/demo-world.mts <empty folder>");
  process.exit(1);
}
const key = opt("--key") ?? "made-up-key-of-the-walk-000000000000";
const nowMs = opt("--now") ? Date.parse(opt("--now")!) : Date.now();
process.env.RN_DATA_DIR = dir;
process.env.RN_INTEL_SEED = path.join(dir, "intel-seed.json");
for (const k of ["RN_INTEL_SEED_KEY", "RN_REQUIRE_SEED", "RESEND_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
Object.assign(process.env, { RN_ID_SECRET: process.env.RN_ID_SECRET ?? "made-up-id-secret-of-the-walk", RN_PUBLIC_URL: process.env.RN_PUBLIC_URL ?? "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_DIGEST: "0", RN_SCHEDULER: "0" });
if (!process.env.RN_BILLING) Object.assign(process.env, { RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "whsec_made_up", STRIPE_PRICE_MONTH: "price_month_made_up", STRIPE_PRICE_YEAR: "price_year_made_up" });

const [{ writeDemo, demoCrystal, demoVisits, demoToken }, { DEMO_WHO, DEMO_NAMES }] = await Promise.all([import("../lib/demo/start"), import("../lib/demo/who")]);
const w = writeDemo(dir, nowMs, key);
await demoCrystal(nowMs);
const looked = await demoVisits(w.visits, nowMs);
for (const who of DEMO_WHO) console.log(`${DEMO_NAMES[who].name.padEnd(15)} ${demoToken(key)(who)}`);
console.log(looked ? "with the companies that looked" : "without the companies that looked (no database)");
process.exit(0);
