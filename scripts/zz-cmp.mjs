// Every page's answers from two versions of the code, on the same made-up world: the same bytes, or a line for each that is not.
//   node scripts/zz-cmp.mjs <old sha> <new sha> <back|cold|restart|trials|edge> <companies> [only these asks, a | between]
// Left out of the comparison: a table's version, how old the ways in are, and the time the server took over firstwin.
import { spawn } from "node:child_process";
import { existsSync, openSync, readFileSync } from "node:fs";
import path from "node:path";
import { BOX, alone, tree } from "./zz-tree.mjs";
const [old, neu, C, companies, only = ""] = process.argv.slice(2);
const T0 = Date.now();
const secs = () => Math.round((Date.now() - T0) / 1000);
const run = (dir, args, out, env = {}) =>
  new Promise((done) => {
    // Straight into files: through a pipe the end of a long answer was lost when the script ended itself.
    const p = spawn("npx", ["tsx", ...args], { cwd: dir, env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=4608", ...env }, stdio: ["ignore", openSync(out, "w"), openSync(`${out}.err`, "w")] });
    p.on("close", (code) => done(code));
  });
const world = path.join(BOX, `w${companies}`);
const trees = await alone("trees", () => [tree(old), tree(neu)]);
await alone(`w${companies}`, async () => {
  if (existsSync(path.join(world, "meta.json"))) return;
  const code = await run(trees[0], ["scripts/zz-mkworld.mts", world, companies], `${world}.log`);
  if (code) throw new Error(`the world was not made: ${readFileSync(`${world}.log.err`, "utf8").slice(-900)}`);
});
console.log(`world of ${companies} companies ready at ${secs()} s`);
const rounds = process.env.ROUNDS ?? (Number(companies) > 10_000 ? "2" : "3");
const together = C === "restart" || C === "trials" ? "25" : "5";
const name = (v) => path.join(BOX, `${v}-${old.slice(0, 4)}-${C}-${companies}-${only ? "some" : "all"}.txt`);
const codes = await Promise.all(["old", "new"].map((v, k) => run(trees[k], ["scripts/zz-dumpr.mts", world, together, rounds], name(v), { CASE: C, ONLY: only })));
const read = (v) => {
  const asks = new Map();
  const other = [];
  for (const l of readFileSync(name(v), "utf8").split("\n")) {
    const m = l.match(/^([0-2]) (mem_\S+) (.*) (\d{3}):(\S+) (\d+)$/);
    if (m) asks.set(`${m[1]} ${m[2]} ${m[3]}`, `${m[4]}:${m[5]}`);
    else if (/^(files|add|status|live roles) ?/.test(l)) other.push(l);
  }
  return { asks, other };
};
const [a, b] = [read("old"), read("new")];
const count = (x, re) => [...x.asks.values()].filter((v) => re.test(v)).length;
const differ = [...new Set([...a.asks.keys(), ...b.asks.keys()])].filter((k) => a.asks.get(k) !== b.asks.get(k));
const same = [...a.asks.keys()].filter((k) => a.asks.get(k) === b.asks.get(k)).length;
for (const k of differ.slice(0, 24)) console.log(`FAIL differs: ${k.slice(0, 160)}  old ${a.asks.get(k)}  new ${b.asks.get(k)}`);
const lines = [a.other.filter((l) => !b.other.includes(l)), b.other.filter((l) => !a.other.includes(l))];
if (lines.flat().length) console.log(`FAIL other lines: old ${JSON.stringify(lines[0]).slice(0, 700)} new ${JSON.stringify(lines[1]).slice(0, 700)}`);
for (const [k, code] of codes.entries()) if (code) console.log(`FAIL ${k ? "new" : "old"} ended with ${code}: ${readFileSync(`${name(k ? "new" : "old")}.err`, "utf8").slice(-900)}`);
const busy = [count(a, /^503/), count(b, /^503/)];
// Every member asked the same number of things in every round, and the script's last lines are there: nothing was cut off.
const perVisit = (x) => { const t = {}; for (const k of x.asks.keys()) { const v = k.split(" ").slice(0, 2).join(" "); t[v] = (t[v] ?? 0) + 1; } return t; };
const visits = [perVisit(a), perVisit(b)].map((t) => ({ n: Object.keys(t).length, least: Math.min(...Object.values(t)), most: Math.max(...Object.values(t)) }));
const cut = [a, b].some((x) => !x.other.some((l) => l.startsWith("status")));
if (cut) console.log("FAIL an answer file was cut short");
const bad = cut || differ.length > 0 || lines.flat().length > 0 || codes.some(Boolean) || !a.asks.size || busy[0] + busy[1] > 0;
const kinds = {};
for (const k of a.asks.keys()) { const n = k.split(" ").slice(2).join(" ").split(/[?&=]/).slice(0, 2).join("?"); kinds[n] = (kinds[n] ?? 0) + 1; }
console.log(`${Object.keys(kinds).length} kinds of ask; ${count(a, /^200/)} answered 200, ${count(a, /^40[34]/)} refused; visits ${visits.map((v) => `${v.n} of ${v.least} to ${v.most} asks`).join(" and ")}; ${a.other.filter((l) => !l.startsWith("status")).join(", ")}`);
console.log(`${C} at ${companies}: ${a.asks.size} and ${b.asks.size} asks, ${same} the same, ${differ.length} differ, busy ${busy.join(" and ")}, ${count(a, /^200/)} were 200; ${a.other.filter((l) => l.startsWith("live")).join(", ")} ${secs()} s`);
process.exit(bad ? 1 : 0);
