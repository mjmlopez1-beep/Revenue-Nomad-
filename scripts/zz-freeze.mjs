// The weekly email's own line of scripts/test-nightfreeze-scan.mts, from versions of the code, one after the other on one machine.
//   node scripts/zz-freeze.mjs [--why] <sha> <sha> ...
// The test runs as each version has it, with one more line: the longest turns of the loop while the weekly email goes out, wall (own CPU).
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { alone, tree } from "./zz-tree.mjs";
const why = process.argv.includes("--why");
const shas = process.argv.slice(2).filter((x) => !x.startsWith("--"));
const LINE = `await job("the weekly email", () => T.sendDigests(ago(0), "http://localhost"), (r) => r > 20 && mails > r);`;
const MORE = `{
  const Z = await import("./zz-holds.mts");
  const go = () => ${LINE.slice(6, -1)};
  const r = process.env.ZZ_WHY ? await Z.profiled(go, 8) : { ...(await Z.watch(go)), why: [] as string[] };
  say(\`  weekly email, longest turns, wall(own CPU): \${Z.holdWords(r.holds, 10)}; the thread's own time \${Math.round(r.cpu)} ms\`);
  for (const x of r.why) say(x);
}`;
const dirs = {};
for (const sha of new Set(shas)) {
  dirs[sha] = await alone("trees", () => {
    const dir = tree(sha);
    const src = readFileSync(path.join(dir, "scripts/test-nightfreeze-scan.mts"), "utf8");
    if (src.split(LINE).length !== 2) throw new Error("the weekly email's line reads another way");
    writeFileSync(path.join(dir, "scripts/zz-nightfreeze.mts"), src.replace(LINE, MORE));
    return dir;
  });
}
const said = [];
for (const sha of shas) {
  const r = spawnSync("npx", ["tsx", "scripts/zz-nightfreeze.mts"], { cwd: dirs[sha], env: { ...process.env, ...(why ? { ZZ_WHY: "1", FREEZE_ALL: "1" } : {}) }, encoding: "utf8", maxBuffer: 1 << 28 });
  const lines = (r.stdout ?? "").split("\n");
  const at = lines.findIndex((l) => l.startsWith("  the weekly email:"));
  const own = lines[at]?.match(/longest change (\d+) ms, the longest hold (\d+) ms, (\d+) ms in all/);
  const turns = lines.find((l) => l.startsWith("  weekly email, longest turns"))?.split(": ")[1] ?? "?";
  const worst = Math.max(0, ...lines.slice(0, at).map((l) => Number(l.match(/the longest hold (\d+) ms/)?.[1] ?? 0)));
  console.log(`== ${sha.slice(0, 8)}${why ? ", with the profile" : ""}: ended with ${r.status}; ${lines.find((l) => / passed, /.test(l)) ?? (r.stderr ?? "").slice(-1200)}`);
  for (const l of why ? lines.slice(at) : [lines[at], `  turns, wall(own CPU): ${turns}`, `  the longest hold of everything before it: ${worst} ms`]) console.log((l ?? "").slice(0, 2400));
  said.push(`${sha.slice(0, 8)} hold ${own?.[2] ?? "?"} ms (change ${own?.[1] ?? "?"}, all ${own?.[3] ?? "?"}; turns ${turns.split(" ").slice(0, 3).join(" ")}, ${turns.match(/own time (\d+) ms/)?.[1] ?? "?"} ms of the thread)`);
}
console.log(`the weekly email: ${said.join("; ")}`);
process.exit(why ? 1 : 0);
