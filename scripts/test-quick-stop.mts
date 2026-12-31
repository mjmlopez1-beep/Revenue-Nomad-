/**
 * How long Merlin takes to stop for an update (lib/stopping.ts), on the built app. Each kind of connection is held open over the signal
 * a deploy sends: a spare one, one kept after its answer, Messages' live line, a proposal being written, a page in a real browser, a save
 * still arriving, a read and a save that never end. What nobody waits for is closed at once, what is being saved is finished and is
 * there once after the start, and the process is gone by itself inside its own limit.
 *
 *   npm run build && STOP_PORT=7490 npx tsx scripts/test-quick-stop.mts      exits 1 on any failure
 *
 * Every person and company is made up (scripts/homeLoopWorld.mts).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { ID, TOK, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";
import { ROOT, WEB, check, count, findPlaywright, newDir, say } from "./pulseRig.mts";
import { gone, stopServer, untilUp } from "./testServer.mjs";
import { READS_MS, STOP_MS } from "../lib/stopping.ts";

const PORT = Number(process.env.STOP_PORT ?? 7490);
const AI_PORT = PORT + 1;
const base = `http://127.0.0.1:${PORT}`;
/** Closed at once, on a busy test machine too: far under the 5 and 10 seconds a kept connection used to take. */
const AT_ONCE = 2000;
/** The signal, the end of the process and its last save, over the limit itself. */
const SLACK = 2000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const dir = newDir("quick-stop");
writeWorld(dir);
const file = path.join(dir, "intel.json");
const disk = () => JSON.parse(readFileSync(file, "utf8")) as { benchRates?: { amount: number }[]; ledger: { memberId: string; ref: string }[] };

// The model: it takes the question and never answers.
let asked = 0;
const ai = http.createServer((q) => void q.resume().on("end", () => asked++)).listen(AI_PORT, "127.0.0.1");

const env: NodeJS.ProcessEnv = { ...process.env, ...worldEnv(dir, base), RN_UI2: "on", RN_JOBS: "0", RN_ONCE: "1", RN_CHAT_LIVE: "1" };
for (const k of [...WORLD_UNSET, "RN_WORKER", "RN_ROLE", "DATABASE_URL"]) delete env[k];
Object.assign(env, { RN_PROPOSALS: "1", RN_AI_DRAFTS: "1", ANTHROPIC_API_KEY: "made-up-key", RN_AI_MODEL: "made-up", RN_AI_TEST_BASE_URL: `http://127.0.0.1:${AI_PORT}` });

let log = "";
let server: ChildProcess | null = null;
async function start() {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout!.on("data", (x) => (log += x));
  server.stderr!.on("data", (x) => (log += x));
  await untilUp(server, `${base}/api/health`, () => log);
}
process.on("exit", () => void server?.kill("SIGKILL"));
/** Asks it to stop as a deploy does. How long it took, and whether it went by itself with nothing wrong. */
async function stop(most = 20_000): Promise<{ ms: number; clean: boolean }> {
  const p = server!;
  const t0 = Date.now();
  p.kill("SIGTERM");
  while (!gone(p) && Date.now() - t0 < most) await sleep(10);
  const r = { ms: Date.now() - t0, clean: p.exitCode === 0 };
  await stopServer(p, 1);
  return r;
}
const cookie = (k: Who) => `rn_table=${TOK[k]}`;
const head = (k: Who) => ({ host: `127.0.0.1:${PORT}`, cookie: cookie(k), "user-agent": WEB, origin: base });
/** A request on a connection of its own, whose body is sent by hand. */
function open(method: string, to: string, k: Who, headers: Record<string, string | number> = {}, agent: http.Agent | false = new http.Agent({ keepAlive: true })) {
  const r = { status: 0, text: "", ended: 0, broke: "", closeSaid: false };
  const req = http.request({ host: "127.0.0.1", port: PORT, method, path: to, agent, headers: { ...head(k), ...headers } }, (a) => {
    r.status = a.statusCode ?? 0;
    r.closeSaid = a.headers.connection === "close";
    a.on("data", (x) => (r.text += x));
    a.on("end", () => (r.ended = Date.now()));
    a.on("error", (e) => (r.broke = e.message));
  });
  req.on("error", (e) => (r.broke = e.message));
  return { req, r, end: async (ms = 15_000) => { for (const t = Date.now(); !r.ended && !r.broke && Date.now() - t < ms; ) await sleep(10); return r; } };
}
const rate = (amount: number) => JSON.stringify({ action: { type: "benchRate", function: "Sales", pricing: "Monthly retainer", rate: `$${amount}` } });
const holdsRate = (amount: number) => (disk().benchRates ?? []).filter((b) => b.amount === amount).length;
const post = (k: Who, amount: number, id: string, extra: Record<string, string | number> = {}) => open("POST", "/api/table", k, { "content-type": "application/json", "content-length": Buffer.byteLength(rate(amount)), "x-rn-once": id, ...extra });
/** Read once, so the held request meets a server that has everything loaded. */
const warm = async (k: Who) => {
  const a = open("GET", "/api/table", k);
  a.req.end();
  return (await a.end(60_000)).status === 200;
};

try {
  await start();
  await warm("NEW");
  let s = await stop();
  check("nothing open: gone at once", s.ms < AT_ONCE && s.clean, s);

  await start();
  await warm("NEW");
  {
    const spare = net.connect(PORT, "127.0.0.1");
    let closed = false;
    spare.on("close", () => (closed = true)).on("error", () => {}).resume();
    const half = net.connect(PORT, "127.0.0.1", () => half.write(`GET /api/health HTTP/1.1\r\nHost: 127.0.0.1\r\n`));
    half.on("error", () => {}).resume();
    await sleep(300);
    s = await stop();
    check("a spare connection nobody asked on, and one that began to ask and stopped: closed at once", s.ms < AT_ONCE && s.clean && closed, { ...s, closed });
    spare.destroy(), half.destroy();
  }

  await start();
  await warm("NEW");
  {
    const line = open("GET", "/api/table/live", "NEW");
    line.req.end();
    for (let i = 0; i < 100 && !line.r.text.includes("ready"); i++) await sleep(50);
    const was = line.r.text.includes("ready");
    s = await stop();
    check("Messages' live line: closed at once, ended as it should", was && s.ms < AT_ONCE && s.clean && !!line.r.ended && !line.r.broke, { was, ...s, broke: line.r.broke });
  }

  await start();
  await warm("NEW");
  {
    const words = "Vera asked what the first ninety days look like. They want a pipeline that holds, and one person who owns the number. ".repeat(8);
    const body = JSON.stringify({ op: "draft", templateId: "blank", companyName: "Alderbrook Labs", transcript: words, agree: "drafts-2" });
    const w = open("POST", "/api/proposals/live", "NEW", { "content-type": "application/json", "content-length": Buffer.byteLength(body) });
    w.req.end(body);
    for (let i = 0; i < 200 && !asked && !w.r.ended; i++) await sleep(50);
    s = await stop();
    check("a proposal being written: its line is closed at once", asked > 0 && s.ms < AT_ONCE && s.clean && !!w.r.ended, { asked, ...s, status: w.r.status, said: w.r.text.slice(0, 300) });
  }

  await start();
  await warm("NEW");
  {
    // The second half of the save arrives a second after the signal.
    const save = post("NEW", 7100, "quick-stop-save-0001-abcdefgh");
    const all = rate(7100);
    save.req.write(all.slice(0, 20));
    // Beside it, a connection that was used and kept, and a spare one.
    const spare = net.connect(PORT, "127.0.0.1");
    spare.on("error", () => {}).resume();
    await sleep(500);
    const stopping = stop();
    await sleep(1000);
    check("a save still arriving: Merlin waits for it", !gone(server));
    const t0 = Date.now();
    save.req.end(all.slice(20));
    const r = await save.end();
    s = await stopping;
    check("...it is answered, and its connection closes with the answer", r.status === 200 && r.closeSaid && !r.broke, r);
    check("...then Merlin is gone at once", s.clean && s.ms - 1000 < AT_ONCE && Date.now() - t0 < AT_ONCE + 500, s);
    check("...and what was saved is on the disk once", holdsRate(7100) === 1, holdsRate(7100));
    await start();
    const again = post("NEW", 7100, "quick-stop-save-0001-abcdefgh");
    again.req.end(all);
    const b = await again.end();
    await sleep(500);
    check("...sent again to the next one, still once", b.status === 200 && holdsRate(7100) === 1 && disk().ledger.filter((l) => l.memberId === ID.NEW && l.ref.startsWith("bench.")).length <= 1, [b.status, holdsRate(7100)]);
  }

  {
    // The page's own connection, kept by a browser after its answer, over ten saves sent as the signal comes.
    const sent = Array.from({ length: 10 }, (_, i) => ({ amount: 8000 + i * 100, ...post("LONG", 8000 + i * 100, `quick-stop-many-${i}-abcdefghijk`) }));
    for (const x of sent) x.req.end(rate(x.amount));
    await sleep(5);
    s = await stop();
    const answers = await Promise.all(sent.map((x) => x.end(1000)));
    const lost = sent.filter((x, i) => answers[i].status === 200 && !holdsRate(x.amount));
    const twice = sent.filter((x) => holdsRate(x.amount) > 1);
    check("ten saves sent as the signal comes: every one that was answered is on the disk, none twice", s.clean && !lost.length && !twice.length, { ...s, statuses: answers.map((a) => a.status || a.broke), lost: lost.length, twice: twice.length });
    check("...and no connection kept after its answer holds Merlin", s.ms < AT_ONCE + 1500, s);
  }

  await start();
  await warm("NEW");
  {
    // Neither ever ends: the read is let go first, the save at the limit. What was saved before is there.
    const done = post("NEW", 7300, "quick-stop-done-0001-abcdefgh");
    done.req.end(rate(7300));
    await done.end();
    const slow = net.connect({ port: PORT, host: "127.0.0.1", highWaterMark: 1024 });
    slow.on("error", () => {}).pause();
    // The biggest file of the app, asked for sixty times on one connection: far more than any buffer between holds.
    const files = readdirSync(path.join(ROOT, ".next/static/chunks")).filter((f) => f.endsWith(".js"));
    const big = files.sort((x, y) => statSync(path.join(ROOT, ".next/static/chunks", y)).size - statSync(path.join(ROOT, ".next/static/chunks", x)).size)[0];
    slow.write(`GET /_next/static/chunks/${big} HTTP/1.1\r\nHost: 127.0.0.1:${PORT}\r\nAccept-Encoding: identity\r\n\r\n`.repeat(60));
    await sleep(3000);
    s = await stop();
    check(`a page that stops reading its answer: let go after ${READS_MS} ms at most`, s.clean && s.ms >= READS_MS - 200 && s.ms < READS_MS + SLACK, s);
    slow.destroy();
    await start();
    const never = post("NEW", 7400, "quick-stop-never-001-abcdefgh");
    never.req.write(rate(7400).slice(0, 20));
    await sleep(500);
    s = await stop();
    check(`a save that never ends: Merlin is gone by itself at its own limit of ${STOP_MS} ms`, s.clean && s.ms >= STOP_MS - 200 && s.ms < STOP_MS + SLACK, s);
    check("...half a save is not saved, and the one before it is there once", holdsRate(7400) === 0 && holdsRate(7300) === 1, [holdsRate(7400), holdsRate(7300)]);
    never.req.destroy();
  }
  const drain = JSON.parse(readFileSync(path.join(ROOT, "railway.json"), "utf8")).deploy.drainingSeconds * 1000;
  check("the limit is well under the host's own", STOP_MS + SLACK <= drain / 2, [STOP_MS, drain]);

  const pw = findPlaywright();
  if (!pw) check("Playwright is here", false);
  else {
    const browser = await pw.chromium.launch();
    await start();
    for (const width of [390, 1280]) {
      const ctx = await browser.newContext({ viewport: { width, height: 844 } });
      await ctx.addCookies([{ name: "rn_table", value: TOK.NEW, url: base }]);
      await ctx.route((x) => !x.href.startsWith(base) && !/^(data|blob):/.test(x.href), (r) => r.abort());
      const p = await ctx.newPage();
      let lines = 0;
      p.on("response", (r) => r.url().endsWith("/api/table/live") && r.status() === 200 && lines++);
      await p.goto(`${base}/?p=pipeline`, { waitUntil: "domcontentloaded" });
      for (let i = 0; i < 200 && !lines; i++) await sleep(100);
      await sleep(1500);
      const was = lines;
      s = await stop();
      check(`${width}: Merlin open in a browser, its live line up: gone at once`, was > 0 && s.ms < AT_ONCE && s.clean, { was, ...s });
      await start();
      let back = false;
      for (const t = Date.now(); !back && Date.now() - t < 60_000; ) (await sleep(200)), (back = lines > was);
      const text = await p.locator("body").innerText();
      check(`${width}: ...the page has its line back by itself, and is still there`, back && text.length > 200 && !/Something went wrong|couldn't be reached/i.test(text), { was, lines, text: text.slice(0, 300) });
      await ctx.close();
    }
    await browser.close();
  }
} catch (e) {
  check("the suite ran to its end", false, `${(e as Error).stack}\n${log.slice(-1500)}`);
}
await stopServer(server);
ai.closeAllConnections();
ai.close();
rmSync(dir, { recursive: true, force: true });
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
