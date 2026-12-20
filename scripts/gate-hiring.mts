// Run after npm run build, with CHROMIUM_PATH pointing to a local Chromium.
// Each child owns disposable data and a loopback server. Run serially so
// builds, browser rendering and HTTP measurements do not contend for CPU.
import { spawnSync } from "node:child_process";
const failed: string[] = [];
function run(name: string, script: string, extra: Record<string,string> = {}) {
  console.log("Testing",name);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(RN_|PERF_|STRIPE_|RESEND_|GOOGLE_|ANTHROPIC_|CLAY_)/.test(key)));
  const result = spawnSync(process.execPath, ["--import","tsx","scripts/"+script+".mts"], {
    env:{ ...env, RN_HIRING_PAGED:"1", RN_HIRING_DB:"1", PERF_GATE:"1", ...extra }, stdio:"inherit",
  });
  if (result.status !== 0) failed.push(name);
}
run("SQLite worker","test-hiring-read");
run("independent job worker","test-worker");
run("index integrity","test-hiring-order");
run("member parity","test-prepared-hiring");
run("cursor parity","test-role-pages");
run("mobile and desktop","test-role-browser");
run("cold burst","test-perf-load",{PERF_HIRING:"paged", PERF_WORKER:"1"});
run("repeat burst","test-perf-load",{PERF_HIRING:"paged", PERF_WORKER:"1",PERF_PREPARED:"1"});
if (failed.length) {
  console.error("Do not release. Failed checks",failed);
  process.exitCode = 1;
} else console.log("Hiring Now release checks passed");
