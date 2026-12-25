import { readFileSync } from "node:fs";
const [a, b] = process.argv.slice(2, 4).map((f) => readFileSync(f, "utf8").trim().split("\n").map((l) => JSON.parse(l)));
let same = 0, bad = 0;
const by = new Map();
if (a.length !== b.length) console.log(`lengths differ: ${a.length} and ${b.length}`);
for (let i = 0; i < Math.min(a.length, b.length); i++) {
  const x = a[i], y = b[i];
  if (x.k !== y.k || x.tool !== y.tool || x.plan !== y.plan || JSON.stringify(x.args) !== JSON.stringify(y.args)) { console.log(`the scripts part at ${i}: ${x.tool} ${JSON.stringify(x.args)} / ${y.tool} ${JSON.stringify(y.args)}`); bad++; break; }
  const t = by.get(x.tool) ?? { n: 0, bad: 0, err: 0 };
  t.n++;
  if (/^\{"error"/.test(x.text)) t.err++;
  if (x.text === y.text) same++;
  else {
    bad++; t.bad++;
    if (bad <= Number(process.argv[4] ?? 6)) {
      let j = 0; while (x.text[j] === y.text[j]) j++;
      console.log(`#${x.k} ${x.plan} ${x.tool} ${JSON.stringify(x.args)}\n   old …${x.text.slice(Math.max(0, j - 90), j + 160)}\n   new …${y.text.slice(Math.max(0, j - 90), j + 160)}`);
    }
  }
  by.set(x.tool, t);
}
console.log(`${same} the same, ${bad} not, of ${a.length}`);
console.log([...by].sort().map(([t, x]) => `${t} ${x.n}${x.err ? ` (${x.err} refusals)` : ""}${x.bad ? ` ${x.bad} DIFFER` : ""}`).join(", "));
const plans = {}; for (const x of a) plans[x.plan] = (plans[x.plan] ?? 0) + 1; console.log(JSON.stringify(plans));
process.exit(bad ? 1 : 0);
