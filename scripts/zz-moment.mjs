// The slow moment of 22:45:51 on the live app, from two versions of the code: an admin with a full account comes back, nothing of
// theirs is kept, nine reads land together while a state of 24 MB is written. Prints the times; the answers must be the same.
//   node scripts/zz-moment.mjs <old sha> <new sha>
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { BOX, alone, tree } from "./zz-tree.mjs";
const [old, neu] = process.argv.slice(2);
const trees = await alone("trees", () => ({ old: tree(old), new: tree(neu) }));
const run = (dir, args, env = {}) => {
  const r = spawnSync("npx", ["tsx", ...args], { cwd: dir, env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=4096", ...env }, encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status) throw new Error(`${args.join(" ")}: ${(r.stderr || r.stdout).slice(-1500)}`);
  return r.stdout;
};
const world = path.join(BOX, "mom");
if (!existsSync(path.join(world, "meta.json"))) console.log(run(trees.new, ["scripts/zz-mommake.mts", world]));
const got = { old: [], new: [] };
const strict = {};
for (const v of ["old", "new"]) {
  const out = path.join(BOX, `mom-${v}-strict.json`);
  run(trees[v], ["scripts/zz-moment.mts", world], { STRICT: "1", OUT: out });
  strict[v] = JSON.parse(readFileSync(out, "utf8")).reads;
}
const wrong = strict.old.filter((x, k) => x.h !== strict.new[k].h || x.status !== strict.new[k].status || x.status !== 200);
for (let k = 0; k < 4; k++)
  for (const v of k % 2 ? ["new", "old"] : ["old", "new"]) {
    const out = path.join(BOX, `mom-${v}-${k}.json`);
    const text = run(trees[v], ["scripts/zz-moment.mts", world, ...(k === 3 ? ["--why"] : [])], { OUT: out });
    const x = JSON.parse(readFileSync(out, "utf8"));
    if (k) got[v].push(x);
    console.log(`== ${v}, round ${k}${k ? "" : " (not counted)"}\n${text.split("\n").map((l) => l.slice(0, 1800)).join("\n")}`);
  }
const mid = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const say = (v) => {
  const xs = got[v];
  return `longest hold ${mid(xs.map((x) => Math.round(Math.max(...x.holds.map((h) => h.ms)))))} ms, second ${mid(xs.map((x) => Math.round([...x.holds].sort((a, b) => b.ms - a.ms)[1]?.ms ?? 0)))}, holds over 100 ms ${mid(xs.map((x) => x.holds.filter((h) => h.ms > 100).length))}, all nine ${mid(xs.map((x) => Math.round(x.wall)))} ms, thread ${mid(xs.map((x) => Math.round(x.cpu)))} ms`;
};
for (const [k, x] of strict.old.entries()) console.log(`  ${x.at}: old ${mid(got.old.map((r) => r.reads[k].ms))} ms, new ${mid(got.new.map((r) => r.reads[k].ms))} ms; ${x.h === strict.new[k].h ? "the same answer" : "ANOTHER ANSWER"}`);
console.log(`old: ${say("old")}\nnew: ${say("new")}`);
console.log(wrong.length ? `FAIL ${wrong.length} answers differ: ${wrong.map((x) => x.at).join(", ")}` : `the nine answers are the same (${strict.old.length}); it ends as failed so that its whole log is printed`);
process.exit(1);
