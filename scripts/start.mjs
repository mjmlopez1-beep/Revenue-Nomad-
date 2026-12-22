#!/usr/bin/env node
/**
 * Merlin's start command with the background worker on (RN_WORKER=1). Plain Node, no build step: the Dockerfile
 * copies it next to server.js and runs it only when RN_WORKER=1 (otherwise `node server.js`, exactly as before).
 *
 * Two processes from the same build, in the same container, on the same volume:
 *   web     `node server.js` on PORT (0.0.0.0): every request, and the light timers.
 *   worker  `node server.js` on RN_WORKER_PORT (default 3101), bound to 127.0.0.1 only, with RN_ROLE=worker: the
 *           crawl and enrichment jobs (lib/worker/role.ts WORKER_JOBS). It reads the state file and never writes
 *           it: its changes go to the web process over loopback (lib/worker/remote.ts).
 *
 * Why one container and not a second Railway service: a Railway volume attaches to one service only, and the worker
 * must read the state file on it. Two processes, not threads: a crawl's CPU (parsing pages, matching filings) and its
 * memory are the worker's alone, so a heavy run can neither freeze the web process's one thread nor take it down
 * when it runs out of memory.
 *
 * Both get a random key (RN_WORKER_SECRET), made here at each start, for the calls between them. The worker is
 * started again when it stops (1 s, doubling to 60 s while it keeps failing); the container stops when the web
 * process stops, so Railway restarts both. SIGTERM and SIGINT go to both, and the container waits for both (a
 * deploy's drain) before it exits.
 *
 *   RN_WORKER_PORT          the worker's port (default 3101)
 *   RN_WORKER_NODE_OPTIONS  the worker's NODE_OPTIONS (default --max-old-space-size=2048)
 *   RN_NODE_TUNE            "off": NODE_OPTIONS as set, nothing added, and the worker's cap 768 MB as before (tuned below)
 *   RN_CODE_CACHE           "off": no cache of compiled code on the volume (codeCache below)
 *   RN_SERVER_CMD           the command for each process (default "node server.js"; tests: "node node_modules/next/dist/bin/next start")
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, statfsSync } from "node:fs";
import path from "node:path";

const env = process.env;
const webPort = env.PORT || "3000";
const workerPort = env.RN_WORKER_PORT || "3101";
const secret = env.RN_WORKER_SECRET && env.RN_WORKER_SECRET.length >= 16 ? env.RN_WORKER_SECRET : randomBytes(24).toString("base64url");
const [cmd, ...args] = (env.RN_SERVER_CMD || "node server.js").split(/\s+/).filter(Boolean);
const shared = { RN_WORKER: "1", RN_WORKER_SECRET: secret, RN_WORKER_PORT: workerPort, RN_WEB_PORT: webPort, RN_WORKER_URL: `http://127.0.0.1:${workerPort}`, RN_WEB_URL: `http://127.0.0.1:${webPort}` };

const say = (line) => console.log(`start: ${line}`);

/**
 * Node's own cache of compiled code (NODE_COMPILE_CACHE), kept on the volume: a start reads its modules compiled instead of
 * compiling them while members wait (about 1 s of the first page, 2026-12-22). Node checks each entry against the code it
 * is for, and each build adds its own: past CODE_CACHE_MB in all the folder starts over. The volume is small and the state and its
 * backups come first (lib/keptDir.ts): with less than RESERVE_MB free, everything in `kept/` goes and none is made. RN_CODE_CACHE=off: none.
 */
const CODE_CACHE_MB = 30;
const RESERVE_MB = 120;
function codeCache() {
  const data = env.RN_DATA_DIR;
  if (!data) return {};
  const kept = path.join(data, "kept");
  const dir = path.join(kept, "code");
  try {
    const free = statfsSync(data);
    if ((free.bavail * free.bsize) / 1024 / 1024 < RESERVE_MB) {
      if (existsSync(kept)) say("the volume is short of room: what a restart would reuse is removed");
      rmSync(kept, { recursive: true, force: true });
      return {};
    }
    if (env.NODE_COMPILE_CACHE || env.RN_CODE_CACHE === "off") return {};
    let bytes = 0;
    if (existsSync(dir)) for (const f of readdirSync(dir, { recursive: true, withFileTypes: true })) if (f.isFile()) bytes += statSync(path.join(f.parentPath ?? f.path, f.name)).size;
    if (bytes > CODE_CACHE_MB * 1024 * 1024) rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    return { NODE_COMPILE_CACHE: dir };
  } catch {
    return {};
  }
}
/**
 * NODE_OPTIONS as they are set, with what the app needs added when they do not say it: a larger space for new objects
 * (about a quarter less of the web process's time goes to the collector) and the worker's own heap cap. What is already
 * there always wins. RN_NODE_TUNE=off: nothing is added.
 */
const tuned = (options, flags) => (env.RN_NODE_TUNE === "off" ? options : [options, ...flags.filter((f) => !options.replaceAll("_", "-").includes(f.split("=")[0]))].filter(Boolean).join(" "));
const webOptions = tuned(env.NODE_OPTIONS || "", ["--max-semi-space-size=64"]);
const workerOptions = env.RN_WORKER_NODE_OPTIONS || (env.RN_NODE_TUNE === "off" ? "--max-old-space-size=768" : "--max-old-space-size=2048");
Object.assign(shared, codeCache());

let stopping = false;
let worker = null;
let workerWait = 1000;
let workerTimer = null;

const web = spawn(cmd, args, { stdio: "inherit", env: { ...env, ...shared, RN_ROLE: "web", PORT: webPort, NODE_OPTIONS: webOptions } });

function startWorker() {
  if (stopping) return;
  const startedAt = Date.now();
  worker = spawn(cmd, args, {
    stdio: "inherit",
    env: {
      ...env,
      ...shared,
      RN_ROLE: "worker",
      PORT: workerPort,
      HOSTNAME: "127.0.0.1",
      NODE_OPTIONS: workerOptions,
    },
  });
  worker.on("exit", (code, signal) => {
    worker = null;
    if (stopping) return maybeExit();
    // A worker that ran a while before it stopped starts again at once; one that keeps failing waits longer each time.
    if (Date.now() - startedAt > 5 * 60_000) workerWait = 1000;
    say(`the worker stopped (${signal ?? `code ${code}`}); starting it again in ${Math.round(workerWait / 1000)} s`);
    workerTimer = setTimeout(startWorker, workerWait);
    workerWait = Math.min(60_000, workerWait * 2);
  });
}
say(`web on port ${webPort}, worker on 127.0.0.1:${workerPort}`);
startWorker();

let webCode = 0;
let webDone = false;
web.on("exit", (code, signal) => {
  webDone = true;
  webCode = code ?? (signal ? 1 : 0);
  if (!stopping) {
    say(`the web process stopped (${signal ?? `code ${code}`}); stopping the worker`);
    stop("SIGTERM");
  }
  maybeExit();
});

function maybeExit() {
  if (webDone && !worker) process.exit(webCode);
}

function stop(sig) {
  if (stopping) return;
  stopping = true;
  if (workerTimer) clearTimeout(workerTimer);
  if (!webDone) web.kill(sig);
  if (worker) worker.kill(sig);
  // Never hang a deploy: past 25 s, whatever is left is stopped.
  setTimeout(() => {
    if (worker) worker.kill("SIGKILL");
    if (!webDone) web.kill("SIGKILL");
    setTimeout(() => process.exit(webCode || 1), 1000).unref();
  }, 25_000).unref();
}
process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));
