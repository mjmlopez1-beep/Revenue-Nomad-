// The night reader's own check (scripts/test-nightfreeze.mts) of several versions, one after another, with the owner's list timed closer.
//   node scripts/zz-nf.mjs <sha> <sha>...      For the comparison only, never for a release.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { alone, tree } from "./zz-tree.mjs";
const shas = process.argv.slice(2);
const LINE = "() => T.importInvestorFirmsFromEnv(iso(22)));";
const MORE = `async () => {
  const Z = await import("./zz-holds.mts");
  const r = await Z.watch(() => T.importInvestorFirmsFromEnv(iso(22)));
  say(\`  owner's list turns, wall(own CPU): \${Z.holdWords(r.holds, 4)}\`);
  return r.v;
});`;
const dirs = {};
for (const sha of new Set(shas))
  dirs[sha] = await alone("trees", () => {
    const dir = tree(sha);
    const src = readFileSync(path.join(dir, "scripts/test-nightfreeze.mts"), "utf8");
    if (src.split(LINE).length !== 2) throw new Error("the owner's list's line reads another way");
    writeFileSync(path.join(dir, "scripts/zz-nightfreeze2.mts"), src.replace(LINE, MORE));
    return dir;
  });
const said = [];
for (const sha of shas) {
  const r = spawnSync("npx", ["tsx", "scripts/zz-nightfreeze2.mts"], { cwd: dirs[sha], env: process.env, encoding: "utf8", maxBuffer: 1 << 28 });
  const lines = (r.stdout ?? "").split("\n");
  const of = (w) => lines.find((l) => l.startsWith(`  ${w}`))?.match(/longest change (\d+) ms, the longest hold (\d+) ms/) ?? [];
  const list = of("the owner's list");
  const job = of("the job, 12 firms");
  const first = of("a first read of a full page");
  const turns = lines.find((l) => l.startsWith("  owner's list turns"))?.split(": ")[1] ?? "?";
  console.log(`== ${sha.slice(0, 8)}: ended with ${r.status}; ${lines.find((l) => / passed, /.test(l)) ?? (r.stderr ?? "").slice(-900)}`);
  for (const l of lines.filter((x) => /longest change|owner's list turns|^FAIL/.test(x))) console.log(l.slice(0, 300));
  said.push(`${sha.slice(0, 8)} list ${list[1] ?? "?"} hold ${list[2] ?? "?"} turns ${turns.split(" ").slice(0, 2).join(" ")}, job ${job[1] ?? "?"}/${job[2] ?? "?"}, first ${first[1] ?? "?"}/${first[2] ?? "?"}`);
}
console.log(`the owner's list: ${said.join("; ")}`);
