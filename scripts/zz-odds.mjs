// How often the list-index suite's "a few at a time" block has fewer than 6 of 50 lists stand, by version, over many seeds.
//   node scripts/zz-odds.mjs <seeds a process> <processes> <sha> [sha ...]     always ends with 1, so its log is shown
import { spawn } from "node:child_process";
import { tree } from "./zz-tree.mjs";
const [per, procs, ...shas] = process.argv.slice(2);
const one = (dir, from, to) =>
  new Promise((done) => {
    let out = "";
    const p = spawn("npx", ["tsx", "scripts/zz-li.mts", String(from), String(to)], { cwd: dir, stdio: ["ignore", "pipe", "ignore"] });
    p.stdout.on("data", (d) => (out += d));
    p.on("close", () => done(out));
  });
const trees = shas.map(tree);
const all = shas.map(() => []);
for (let k = 0; k < Number(procs); k++) (await Promise.all(trees.map((d) => one(d, 1 + k * per, 1 + (k + 1) * per)))).forEach((o, i) => all[i].push(o));
shas.forEach((sha, i) => {
  const text = all[i].join("\n");
  const n = [...text.matchAll(/^seed (\d+) stood (\d+) of 50/gm)].map((m) => [Number(m[1]), Number(m[2])]);
  const xs = n.map((x) => x[1]).sort((a, b) => a - b);
  const sum = (re) => { const t = {}; for (const m of text.matchAll(re)) for (const [k, v] of Object.entries(JSON.parse(m[1]))) t[k] = Array.isArray(v) ? [(t[k]?.[0] ?? 0) + v[0], (t[k]?.[1] ?? 0) + v[1]] : (t[k] ?? 0) + v; return t; };
  console.log(`== ${sha.slice(0, 8)}: ${xs.length} seeds, stood of 50: mean ${(xs.reduce((a, b) => a + b, 0) / (xs.length || 1)).toFixed(1)}, least ${xs[0]}, median ${xs[xs.length >> 1]}, most ${xs.at(-1)}; under 6 in ${xs.filter((x) => x < 6).length}, 2 or fewer in ${xs.filter((x) => x <= 2).length}; seeds under 6: ${n.filter((x) => x[1] < 6).map((x) => x.join(":")).slice(0, 20).join(" ")}`);
  console.log(`   all: ${xs.join(" ")}`);
  console.log(`   why: ${JSON.stringify(sum(/^(\{.*\})$/gm))}`);
  console.log(`   stood where the check's own change does not move it, by kind of change: ${JSON.stringify(sum(/^where [^{]*(\{.*\})$/gm))}`);
  console.log(`   ${(text.match(/^seed .*$/m) ?? [""])[0]}`);
});
process.exit(1);
