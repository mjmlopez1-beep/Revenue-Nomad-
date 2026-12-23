/**
 * How far the owner's rule on a seat with no dates (lib/seatNow.ts) moves things, on the made-up world of
 * scripts/tieAuditWorld.mts: run it on two checkouts with the same day and compare the two files. Counts and made-up ids only.
 *
 *   npx tsx scripts/undated-numbers.mts out.json
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { MEM, TOKEN, buildWorld, writeAudit } from "./tieAuditWorld.mts";
import { tiesEnv } from "./tiesWorld.mts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const t0 = Date.parse(new Date().toISOString().slice(0, 10));
const W = buildWorld(24_000, 12, t0);
// One company in eight also has a fractional opening posted this month, half of them where a seat with no dates is on file.
const FNS = ["Sales", "Marketing", "RevOps", "Finance", "Operations", "People", "Product", "Growth", "Customer Success"];
const bare = new Set(W.seed.engagements.filter((e: Any) => !e.fields.status && !e.fields.start && !e.fields.end).map((e: Any) => e.companyId));
W.seed.companies.forEach((c: Any, i: number) => {
  if (i % 8 && !(bare.has(c.id) && i % 2)) return;
  const fn = FNS[i % 9], ago = i % 25, day = new Date(t0 - ago * 86_400_000).toISOString();
  W.seed.engagements.push({ id: `e_open${i}`, companyId: c.id, verified: true, fields: { source: "Demand scan", function: fn, type: "Fractional", role: `Fractional VP ${fn}`, status: "Open role", start: day.slice(0, 7), posting: `https://jobs.example.com/${c.id}` } } as Any);
});
const dir = mkdtempSync(path.join(tmpdir(), "undated-"));
writeAudit(dir, W);
Object.assign(process.env, tiesEnv(dir), { RN_ID_SECRET: "audit-ties-id-secret" });
const quiet = console.log;
console.log = () => {};
const T: Any = await import("../lib/table"), O: Any = await import("../lib/google/odds"), N: Any = await import("../lib/seatNow"), R: Any = await import("../lib/radar"), MV: Any = await import("../lib/movesView"), F: Any = await import("../lib/fractionals");
const seed = await T.loadSeed(), s = await T.loadState();
console.log = quiet;
const cell = (e: Any) => ({ cells: Object.fromEntries(["status", "start", "end"].filter((k) => e.fields[k]).map((k) => [k, { s: "value", v: e.fields[k] }])) });
const out: Any = { seats: seed.engagements.length, now: seed.engagements.filter((e: Any) => N.seatGoing(cell(e))).map((e: Any) => e.id) };
const ids = seed.companies.map((c: Any) => c.id);
out.odds = {};
for (const fn of ["Sales", "Marketing", "RevOps", "Finance", "Operations", "People", "Product", "Growth", "Customer Success"]) {
  const m: Map<string, Any> = O.oddsFor(seed, s, ids, fn, t0);
  out.odds[fn] = Object.fromEntries([...m].map(([id, o]) => [id, `${o.score.toFixed(4)}|${o.band}|${o.why}`]));
}
const me = seed.members.find((m: Any) => m.id === MEM.all);
const at = t0 + 12 * 3_600_000;
out.stats = (await T.buildView(TOKEN.all)).stats;
out.signedOut = (await T.buildView(null)).stats;
out.balls = {};
for (const fn of FNS) {
  s.profiles[me.id] = { ...s.profiles[me.id], function: fn };
  R.forgetDayRows(); R.forgetLastBalls();
  out.balls[fn] = R.crystalModel(seed, s, me, "range", at).raw?.length ?? null;
  out[`ball ${fn}`] = [...R.crystalModel(seed, s, me, "range", at).byDay.values()].flat().map((r: Any) => [r.companyId ?? r.id, r.score ?? null]);
}
// Home's three moves for every kind of member in every function, with the way in each one is led by.
const D: Any = await import("../lib/paths/ways");
out.moves = {};
for (const k of ["google", "none", "all"] as const) for (const fn of FNS) {
  s.profiles[MEM[k]] = { ...s.profiles[MEM[k]], function: fn };
  R.forgetDayRows(); R.forgetLastBalls();
  const mv: Any = await MV.movesFor(TOKEN[k], { nowMs: at });
  out.moves[`${k} ${fn}`] = (mv?.moves ?? []).map((x: Any) => `${x.companyId ?? x.move?.companyId ?? x.id} ${x.way?.kind ?? ""}`);
}
// Warm Paths' order, for the member with every source.
const wv: Any = await D.warmView(TOKEN.all);
out.warm = (wv.rows ?? []).map((r: Any) => `${r.id} ${r.level} ${r.best}`);
const b = F.baseOf(seed, s);
out.people = b.length;
out.peopleNow = b.filter((x: Any) => x.nowKnown.size).length;
out.seatsNowInDirectory = b.reduce((n: number, x: Any) => n + x.nowKnown.size, 0);
writeFileSync(process.argv[2], JSON.stringify(out));
console.log(JSON.stringify({ ...out, warm: out.warm.length, now: out.now.length, odds: undefined, ...Object.fromEntries(FNS.map((f) => [`ball ${f}`, out[`ball ${f}`].length])) }));
rmSync(dir, { recursive: true, force: true });
process.exit(0);
