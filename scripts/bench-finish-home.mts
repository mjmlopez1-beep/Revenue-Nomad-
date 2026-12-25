/**
 * Finish set-up to Home, in process, on the made-up seed the size of production's (scripts/madeUpSeed.mts: every name,
 * company and token is invented; removed at the end). No server, no real data.
 *
 *   npx tsx scripts/bench-finish-home.mts [--companies 7400] [--wait 4000] [--warm] [--json]
 *
 * A member on the trial sends set-up's ideal client (Sales, US SaaS) and, --wait ms later (the rest of set-up), presses
 * Finish: the settings Finish sends, then what Home asks for on arrival (the table, Today, the daily loop's day, First win), one after the other
 * as the server's one thread runs them. Prints each part and the total.
 */
import { mkdtempSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { madeUp as madeUpSeed, MADE_UP_ADMIN } from "./madeUpSeed.mts";

const args = process.argv.slice(2);
const num = (k: string, d: number) => ((i) => (i >= 0 ? Number(args[i + 1]) || d : d))(args.indexOf(k));
const N = num("--companies", 7400);
const WAIT = num("--wait", 4000);
const dir = mkdtempSync(path.join(tmpdir(), "rn-finish-home-"));
const dataDir = path.join(dir, "data");
mkdirSync(dataDir);
const made = madeUpSeed(dataDir, path.join(dir, "seed.json"), N);
Object.assign(process.env, { RN_DATA_DIR: dataDir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: MADE_UP_ADMIN, RN_LOGO_LOOKUP: "off", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_UI3: "on" });
for (const k of ["RN_INTEL_SEED_KEY", "RN_BILLING", "RN_SCAN", "RN_RADAR", "RESEND_API_KEY", "ANTHROPIC_API_KEY", "RN_BACKUP_S3_ENDPOINT"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const T = await import("../lib/table");
const { todayView } = await import("../lib/today");
const { homeDay } = await import("../lib/dayList");
const { firstWinView } = await import("../lib/firstWinView");
const { packedViewJson } = await import("../lib/viewWire");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ICP = { industries: ["SaaS"], employees: ["11–50", "51–200"], revenue: [], countries: ["United States"] };
const BASE = "https://post.example.com";

// A running server: the shared table is built for someone else first.
await T.buildView(made.members[3].token);
const tok = made.members[41].token;
const parts: Record<string, number> = {};
const time = async <R,>(k: string, f: () => Promise<R>): Promise<R> => {
  const a = performance.now();
  const r = await f();
  parts[k] = Math.round(performance.now() - a);
  return r;
};
await time("ideal client sent", () => T.perform(tok, { type: "profile", function: "Sales", icp: ICP } as never, BASE));
// --warm: what POST /api/table does after set-up saves the ideal client (lib/warmHome.ts).
if (args.includes("--warm")) (await import("../lib/warmHome")).warmHome(tok, made.members[41].id);
await sleep(WAIT);
const t0 = performance.now();
await time("finish: settings", async () => {
  await T.perform(tok, { type: "settings", radar: false } as never, BASE);
  await T.perform(tok, { type: "settings", stripOff: "whatsnew" } as never, BASE);
});
await time("home: today", () => todayView(tok));
await time("home: day", () => homeDay(tok, "America/New_York"));
await time("home: day again", () => homeDay(tok, "America/New_York"));
// A target added, then the day read again: what each tap on Home costs.
{
  const co = (await T.buildView(tok))?.companies.find((c) => !c.hidden)?.id;
  const PA = await import("../lib/pipelineActions");
  if (co) await PA.performPipeline(tok, { type: "pipeline.add", companyIds: [co], from: "crystal" } as never).catch(() => null);
  await time("home: day after a tap", () => homeDay(tok, "America/New_York"));
}
await time("home: table", async () => packedViewJson(await T.buildView(tok)));
await time("home: first win", () => firstWinView(tok));
const total = Math.round(performance.now() - t0);
if (args.includes("--json")) console.log(JSON.stringify({ N, WAIT, total, parts }));
else {
  for (const [k, v] of Object.entries(parts)) console.log(`${k.padEnd(22)} ${v} ms`);
  console.log(`${"finish to Home".padEnd(22)} ${total} ms`);
}
rmSync(dir, { recursive: true, force: true });
process.exit(0);
