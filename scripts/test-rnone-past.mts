/**
 * The line from the member's own past on Home's picks (lib/dayPast.ts, RN_RN_ONE; owner, 2026-12-22, board I): "You did this
 * at ...", from their own seats only, on the trial (named companies) and on Free, where the day's one pick stays described
 * and the line never says more of it than its card does. The made-up world of scripts/homeLoopWorld.mts, in process.
 *
 *   npx tsx scripts/test-rnone-past.mts      exits 1 on any failure
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PICKABLE, TOK, WORLD_UNSET, worldEnv, writeWorld } from "./homeLoopWorld.mts";

let pass = 0;
let fail = 0;
const check = (n: string, ok: boolean, got?: unknown) => (ok ? pass++ : (fail++, console.log(`FAIL ${n}${got === undefined ? "" : `: ${JSON.stringify(got).slice(0, 700)}`}`)));

const dir = mkdtempSync(path.join(tmpdir(), "rn-rnone-past-"));
writeWorld(dir);
const f = path.join(dir, "intel-seed.json");
const seed = JSON.parse(readFileSync(f, "utf8"));
const CLIENT = "Halden Made Up";
seed.companies.push({ id: "c_halden", fields: { name: CLIENT, website: "halden.example", industry: "SaaS", employees: "51-200", hq: "Denver, CO" } });
for (const [k, name] of [["free", "Robin Loopmade"], ["trial", "Morgan Loopmade"]])
  seed.engagements.push({ id: `e_halden${k}`, companyId: "c_halden", verified: true, fields: { source: "Member", operator: name, role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Ended", start: "2023-02", end: "2024-05" } });
writeFileSync(f, JSON.stringify(seed));
for (const k of WORLD_UNSET) delete process.env[k];
Object.assign(process.env, worldEnv(dir), { RN_PLATFORM: "1", REVENUE_NOMAD_API_KEY: "0123456789abcdef".repeat(4) });
delete process.env.RN_RN_ONE;

const { pastLines } = await import("../lib/dayPast");
type P = Parameters<typeof pastLines>;
const pastLine = (p: P[0][number], seats: P[1]) => pastLines([p], seats)[0];
const S = (name: string, x: object = {}) => ({ name, fn: "Sales", industry: "SaaS", employees: "51\u2013200", now: false, ...x });
const pick = { industry: "SaaS", employees: "51\u2013200", openFn: "Sales" };
check("the same work: said plainly, the closest client leads", pastLine(pick, [S("Far", { industry: "Health" }), S("Near")]) === "You did this at Near.");
check("a client now reads as now", pastLine(pick, [S("Near", { now: true })]) === "You do this at Near.");
check("no open role: never \"you did this\", only what both cards show", pastLine({ ...pick, openFn: null }, [S("Near")]) === "Same industry as Near, your past client.");
check("another function's role is not their work", pastLine({ ...pick, openFn: "Finance", industry: "Health" }, [S("Near")]) === null);
check("three picks, two clients: each is said once, the third pick has no line", JSON.stringify(pastLines([pick, pick, pick], [S("Near"), S("Far", { industry: "Health" })])) === JSON.stringify(["You did this at Near.", "You did this at Far.", null]));
check("nothing in common, or no seats: no line", pastLine({ ...pick, openFn: null, industry: null }, [S("Near", { industry: null })]) === null && pastLine(pick, []) === null);

const { homeDay } = await import("../lib/dayList");
const day = async (tok: string, on: boolean, plus: number) => {
  if (on) process.env.RN_RN_ONE = "1";
  else delete process.env.RN_RN_ONE;
  // Another minute each time: the day is kept for one.
  return (await homeDay(tok, "UTC", Date.now() + plus * 61_000))!;
};
await day(TOK.TRIAL, false, 0);
const t0 = await day(TOK.TRIAL, false, 1);
const t1 = await day(TOK.TRIAL, true, 2);
check("off: Home's day is what it was", !JSON.stringify(t0).includes("past"), t0.picks);
check("trial: companies named, hiring what, and what they did before", t1.picks.length === 3 && t1.picks.every((p) => !!p.co.name) && t1.picks[0].past === `You did this at ${CLIENT}.` && t1.picks.filter((p) => p.past).length === 1, t1.picks);
await day(TOK.FREE, false, 3);
const f0 = await day(TOK.FREE, false, 4);
const f1 = await day(TOK.FREE, true, 5);
check("Free: one pick, described and never named, with the line", f1.picks.length === 1 && f1.picks[0].co.name === null && f1.picks[0].can === "open-free" && f1.picks[0].past === `You did this at ${CLIENT}.`, f1.picks);
const bare = (d: typeof f1) => JSON.stringify(d.picks.map(({ past: _p, ...x }) => x)); // eslint-disable-line @typescript-eslint/no-unused-vars
check("Free: the line is all that is added to the card", bare(f0) === bare(f1), [f0.picks, f1.picks]);
const told = PICKABLE.flatMap(([id, name]) => [id, name, name.split(" ")[0], `${name.toLowerCase().replace(/[^a-z]+/g, "")}.example`]);
check("Free: nothing in the day names a locked company, its website or its id", !told.some((x) => JSON.stringify(f1).toLowerCase().includes(x.toLowerCase())), f1.picks);
check("the line is made without the picked company's name: it is never handed it", !/name|website|\bid\b/i.test(readFileSync(path.resolve(import.meta.dirname, "../lib/dayPast.ts"), "utf8").match(/export interface PastPick \{([^}]*)\}/)![1]));

rmSync(dir, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
