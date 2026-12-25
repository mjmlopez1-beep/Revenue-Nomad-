// The mirror's own check (scripts/test-db-mirror.mts) of several versions, one after another on one machine, each with a build of its own, six rounds of its speed part.
//   MIRROR_PORT=<port> node scripts/zz-mir.mjs <sha> <sha>...      For the comparison only, never for a release.
import { execSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
const shas = process.argv.slice(2);
const box = path.resolve("..", "mir");
mkdirSync(box, { recursive: true });
const sh = (c, cwd = process.cwd(), env = {}) => execSync(c, { cwd, shell: "/bin/bash", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env }, maxBuffer: 1 << 28 }).toString();
const LOOP = "for (let round = 0; round < 3 && !speedOk; round++) {";
const dirs = {};
const T0 = Date.now();
for (const sha of new Set(shas)) {
  const dir = (dirs[sha] = path.join(box, sha.slice(0, 8)));
  mkdirSync(dir, { recursive: true });
  sh(`git cat-file -e ${sha}^{tree} 2>/dev/null || git fetch --quiet --depth 1 origin ${sha}; git archive ${sha} | tar -x -C ${dir}; cp -al node_modules ${dir}/node_modules 2>/dev/null || cp -a node_modules ${dir}/node_modules`);
  const src = readFileSync(path.join(dir, "scripts/test-db-mirror.mts"), "utf8");
  if (src.split(LOOP).length !== 2) throw new Error("the speed part's loop reads another way");
  writeFileSync(path.join(dir, "scripts/zz-db-mirror.mts"), src.replace(LOOP, "for (let round = 0; round < 6; round++) {"));
  sh("npm run build", dir, { RN_BUILD_SKIP_TYPES: "1", NEXT_TELEMETRY_DISABLED: "1" });
  console.log(`${sha.slice(0, 8)} built at ${Math.round((Date.now() - T0) / 1000)} s`);
}
const by = {};
for (const sha of shas) {
  const r = spawnSync("npx", ["tsx", "scripts/zz-db-mirror.mts"], { cwd: dirs[sha], env: process.env, encoding: "utf8", maxBuffer: 1 << 28 });
  const lines = (r.stdout ?? "").split("\n");
  console.log(`== ${sha.slice(0, 8)}: ended with ${r.status}; ${lines.find((l) => / passed, /.test(l)) ?? (r.stderr ?? "").slice(-900)}`);
  for (const l of lines.filter((x) => /speed round|mirror work per pass|^FAIL/.test(x))) console.log(l.slice(0, 260));
  for (const l of lines) {
    const m = l.match(/p95 ([\d.]+) ms with the mirror, ([\d.]+) ms without \(p50 ([\d.]+) \/ ([\d.]+) ms/);
    if (m) (by[sha.slice(0, 8)] ??= []).push(m.slice(1).map(Number));
  }
}
const mid = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
for (const [k, l] of Object.entries(by)) {
  const over = l.map(([on, off]) => (on / off - 1) * 100);
  console.log(`${k}: ${l.length} rounds; p95 middle ${mid(l.map((x) => x[0]))} with, ${mid(l.map((x) => x[1]))} without; p50 middle ${mid(l.map((x) => x[2]))} / ${mid(l.map((x) => x[3]))}; p95 over by ${over.map((x) => x.toFixed(0)).join(" ")} %, ${over.filter((x) => x <= 10).length} of ${l.length} within 10`);
}
console.log(`the mirror: ${Object.entries(by).map(([k, l]) => `${k} ${l.filter(([on, off]) => on <= off * 1.1).length} of ${l.length} within 10 %, p95 middle ${mid(l.map((x) => x[0]))}/${mid(l.map((x) => x[1]))}, p50 ${mid(l.map((x) => x[2]))}/${mid(l.map((x) => x[3]))}`).join("; ")}`);
