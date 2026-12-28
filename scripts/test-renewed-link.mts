/**
 * A member with a renewed sign-in link ("Sign out on other devices", lib/signin.ts rotateToken) is served like anyone else by
 * what Merlin does on its own. Three suites run once more with every seed member's link renewed (RENEWED=1,
 * scripts/renewedLinks.mts): new hires on a saved list (the weekly email and Slack), workflows, and "A call ends".
 * Every check of theirs holds, and every link they send signs that member in.
 *
 *   npx tsx scripts/test-renewed-link.mts      exits 1 on any failure
 */
import { spawnSync } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
let failed = 0;
for (const name of ["hired", "workflows", "call-triggers"]) {
  const r = spawnSync("npx", ["tsx", `scripts/test-${name}.mts`], { cwd: ROOT, env: { ...process.env, RENEWED: "1" }, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const lines = r.stdout.split("\n");
  const links = lines.find((l) => /^PASS every signed link /.test(l));
  const ok = r.status === 0 && !!links;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}, every member's sign-in link renewed: ${lines.filter((l) => l.startsWith("PASS ")).length} checks pass${links ? `; ${links.slice(5)}` : ""}`);
  if (!ok) console.log([...lines.filter((l) => l.startsWith("FAIL ")).slice(0, 12), r.stderr.slice(-1500)].join("\n"));
}
console.log(`\n${3 - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
