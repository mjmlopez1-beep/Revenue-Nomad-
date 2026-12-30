/**
 * The server a test starts and stops (scripts/testServer.mjs, scripts/pulseRig.mts startApp). On December 29 a suite waited six
 * hours: its server had quit before the test asked it to stop, and the word "exit" it waited for had already been said.
 * Every wait here has a limit of its own, so this suite can fail but not hang. No build needed.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { check, count, newDir, say, startApp } from "./pulseRig.mts";
import { gone, stopServer, untilUp } from "./testServer.mjs";

const PORT = Number(process.env.TEST_SERVER_PORT || process.env.PORT || 5897);
const URL_ = `http://127.0.0.1:${PORT}/api/health`;
const dir = newDir("testserver");
const all: ChildProcess[] = [];
process.on("exit", () => all.forEach((p) => p.kill("SIGKILL")));

/** How long it took and what it said, or "hung" after `ms`. */
async function timed<T>(p: Promise<T>, ms = 15_000): Promise<{ ms: number; hung: boolean; no: string; got?: T }> {
  const t = Date.now();
  let timer: NodeJS.Timeout | undefined;
  const r = await Promise.race([p.then((got) => ({ hung: false, no: "", got }), (e: Error) => ({ hung: false, no: e.message })), new Promise<{ hung: boolean; no: string }>((r) => (timer = setTimeout(() => r({ hung: true, no: "" }), ms)))]);
  clearTimeout(timer);
  return { ms: Date.now() - t, ...r };
}
/** What a wait wrote to the error output while it ran. */
async function said(f: () => Promise<unknown>): Promise<string> {
  const write = process.stderr.write;
  let out = "";
  process.stderr.write = ((x: string) => ((out += x), true)) as typeof process.stderr.write;
  try {
    await f();
  } finally {
    process.stderr.write = write;
  }
  return out;
}
const quit = (p: ChildProcess) => new Promise<void>((r) => (gone(p) ? r() : p.once("exit", () => r())));
function run(code: string): { p: ChildProcess; log: () => string } {
  const p = spawn(process.execPath, ["-e", code], { stdio: ["ignore", "pipe", "pipe"] });
  all.push(p);
  let log = "";
  p.stdout.on("data", (x) => (log += x));
  p.stderr.on("data", (x) => (log += x));
  return { p, log: () => log };
}
const SERVE = `require("http").createServer((q, r) => { r.end("ok"); if (q.url === "/die") process.exit(3); }).listen(${PORT}, "127.0.0.1");`;

say("1. A server that never starts");
{
  const a = run(`console.error("no finished build here"); process.exit(1)`);
  const r = await timed(untilUp(a.p, URL_, a.log));
  check("it fails at once", !r.hung && r.ms < 5000 && /quit before it was ready \(code 1\)/.test(r.no), r);
  check("with the server's last lines", r.no.includes("no finished build here"), r.no);
  const s = await timed(stopServer(a.p));
  check("and stopping it comes back at once", !s.hung && s.ms < 500, s);
  const none = spawn(path.join(dir, "not-here"), { stdio: "ignore" });
  const n = await timed(untilUp(none, URL_, () => ""));
  check("a program that isn't there fails at once too", !n.hung && n.ms < 5000 && /ENOENT/.test(n.no), n);
  check("and stopping that, or no server at all, comes back at once", (await timed(stopServer(none))).ms < 500 && (await timed(stopServer(null))).ms < 500);
}

say("\n2. A server that dies halfway");
{
  const a = run(SERVE);
  const up = await timed(untilUp(a.p, URL_, a.log));
  check("it was up", !up.hung && !up.no, up);
  await fetch(URL_.replace("/api/health", "/die")).catch(() => {});
  await quit(a.p);
  let s = { ms: -1, hung: true };
  const why = await said(async () => (s = await timed(stopServer(a.p))));
  check("quit by itself: stopping it comes back at once", a.p.exitCode === 3 && !s.hung && s.ms < 500, s);
  check("and says it had crashed, with its exit code", /already quit by itself \(exit code 3\)/.test(why), why);
  check("  once", (await said(() => stopServer(a.p))) === "");
  const b = run(SERVE);
  await untilUp(b.p, URL_, b.log);
  b.p.kill("SIGKILL");
  await quit(b.p);
  const k = await timed(stopServer(b.p));
  check("one the test ended itself is no crash, so nothing is said", (await said(() => stopServer(b.p))) === "");
  check("killed from outside, so it has no exit code: at once as well", b.p.exitCode === null && !k.hung && k.ms < 500, k);
}

say("\n3. A server that is well, and one that won't go");
{
  const a = run(`${SERVE} process.on("SIGTERM", () => setTimeout(() => { require("fs").writeFileSync(${JSON.stringify(path.join(dir, "kept"))}, "1"); process.exit(0); }, 700));`);
  await untilUp(a.p, URL_, a.log);
  const s = await timed(stopServer(a.p));
  check("asked to stop, it has the time to write what it still had to", a.p.exitCode === 0 && s.ms >= 600, { ...s, code: a.p.exitCode });
  const b = run(`${SERVE} process.on("SIGTERM", () => {});`);
  await untilUp(b.p, URL_, b.log);
  const f = await timed(stopServer(b.p, 1000));
  check("one that won't go is ended after the time it was given", b.p.signalCode === "SIGKILL" && f.ms >= 900 && f.ms < 5000, f);
  const c = run(`console.log("still thinking"); setInterval(() => {}, 1000);`);
  const w = await timed(untilUp(c.p, URL_, c.log, { ms: 1500 }));
  check("one that never answers fails with its last lines, and is stopped", /not ready after 2 s: still thinking/.test(w.no) && gone(c.p), w);
}

say("\n4. The suites' own startApp");
{
  const r = await timed(startApp(PORT, dir, 0, { NODE_OPTIONS: `--require ${path.join(dir, "missing.cjs")}` }), 30_000);
  check("a server that can't start: startApp fails at once, with its last lines", !r.hung && r.ms < 10_000 && /quit before it was ready/.test(r.no) && r.no.includes("missing.cjs"), r);
  // In place of Merlin, which needs a build: a server that answers, then dies.
  const stand = path.join(dir, "stand.cjs");
  writeFileSync(stand, `const M = require("module"); const load = M._load; M._load = function (r, p, main) { if (!main) return load.apply(this, arguments); ${SERVE} };`);
  const app = await timed(startApp(PORT, dir, 0, { NODE_OPTIONS: `--require ${stand}` }), 30_000);
  check("one that starts is up", !app.hung && !app.no, app.no);
  if (app.got) {
    await fetch(`${app.got.base}/die`).catch(() => {});
    await new Promise((r) => setTimeout(r, 1000));
    check("it died", await fetch(URL_).then(() => false, () => true));
    const s = await timed(app.got.stop());
    check("and stop() comes back at once, where it waited for ever", !s.hung && s.ms < 500, s);
  }
}
rmSync(dir, { recursive: true, force: true });
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
