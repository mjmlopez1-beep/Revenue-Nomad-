#!/usr/bin/env node
/**
 * The private test copy's start command (RN_DEMO=1; the Dockerfile's CMD runs it then). Plain Node, no build step. Only on the branch
 * the test copy is built from, never on the release branch.
 *
 *   RN_DEMO=1 RN_DEMO_KEY=<32 letters or more> node demo.mjs
 *
 * One process does the work: `node server.js` with scripts/demo-gate.mjs in front of every request (the private link, the switch between
 * the four people, "Start over", and the lock on everything outside). This one only starts it, and starts it again after "Start over".
 *
 * NOTHING OF THE REAL MERLIN GETS IN. The server is given only the settings named in this file. A key, a database or an address that
 * happens to be set on the host is left out, whatever its name.
 *
 *   RN_DEMO_KEY            required. The private link is <address>/demo/<key>
 *   RN_DEMO_URL            the copy's own address, for the links it shows (default: Railway's public domain, else http://localhost:<port>)
 *   RN_DEMO_DATABASE_URL   optional: a Postgres of its own, empty, for "Who's looking". Without it that one card is absent
 *   PORT, HOSTNAME, RN_DATA_DIR   as for the live app (an empty folder; default ./demo-data)
 */
import { spawn } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHECK_WORD, OVER } from "./demo-gate.mjs";

const env = process.env;
const say = (line) => console.log(`test copy: ${line}`);
const key = env.RN_DEMO_KEY ?? "";
if (!/^[A-Za-z0-9_-]{32,200}$/.test(key)) {
  say("RN_DEMO_KEY is needed: 32 or more letters, digits, - or _. Make one with: node -e \"console.log(require('crypto').randomBytes(32).toString('base64url'))\"");
  process.exit(1);
}
const here = path.dirname(fileURLToPath(import.meta.url));
const port = env.PORT || "3000";
const dir = path.resolve(env.RN_DATA_DIR || path.join(here, "demo-data"));
const address = (env.RN_DEMO_URL || (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : `http://localhost:${port}`)).replace(/\/+$/, "");

/** What the live app has on, and the new parts. The words in the four Stripe names are made up: plans show, and nobody can pay. */
const ON = {
  RN_UI2: "on", RN_UI3: "on", RN_WARM2: "1", RN_CHAT_LIVE: "1", RN_ADMIN3: "1", RN_PODS: "1", RN_KEEPSAKES: "1", RN_WORKFLOWS: "on", RN_WORKFLOWS_V2: "on", RN_FOUNDING: "1",
  RN_INVESTORS: "1", RN_INVESTOR_GRAPH: "1", RN_INVESTOR_HISTORY: "1", RN_PEOPLE_MOVES: "1", RN_LANDING: "1", RN_LANDING_LEAD: "1", RN_FUNDING: "1", RN_STARTER: "1", RN_SOON: "evidence", RN_CLOSE_HIDDEN: "1",
  RN_PROPOSALS2: "1", RN_PROPOSALS3: "1", RN_CONTRACTS2: "1", RN_LEADERS: "1", RN_WEBSITES: "1", RN_ABOUT: "1",
  RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "whsec_made_up", STRIPE_PRICE_MONTH: "price_made_up_month", STRIPE_PRICE_YEAR: "price_made_up_year",
  RN_PIPE2: "1", RN_MONEY: "1", RN_MONEY_SOW: "1", RN_FIRST_REPLY: "1", RN_VISITORS: "1",
  // Nothing runs by itself, and nothing is looked up.
  RN_SCHEDULER: "0", RN_DIGEST: "0", RN_LOGO_LOOKUP: "off", RN_ERROR_ALERT: "off",
};
const keep = Object.fromEntries(["PATH", "HOME", "LANG", "TZ", "NODE_OPTIONS", "HOSTNAME", "NODE_PATH"].filter((k) => env[k]).map((k) => [k, env[k]]));
const childEnv = {
  ...keep, ...ON, NODE_ENV: "production", PORT: port, RN_DEMO: "1", RN_DEMO_KEY: key, RN_DATA_DIR: dir, RN_PUBLIC_URL: address, RN_ID_SECRET: `demo-${CHECK_WORD(key, "ids")}`, RN_STARTER_CREDITS: "25",
  ...(env.RN_DEMO_DATABASE_URL ? { DATABASE_URL: env.RN_DEMO_DATABASE_URL } : {}),
};
/** Tests: `next start` in place of the container's server.js. */
const [cmd, ...args] = (env.RN_SERVER_CMD || "node server.js").split(/\s+/).filter(Boolean);
const gate = path.join(here, "demo-gate.mjs");

let child = null;
let stopping = false;
function start() {
  child = spawn(cmd, args, { stdio: "inherit", env: { ...childEnv, NODE_OPTIONS: `${keep.NODE_OPTIONS ?? ""} --import=${gate}`.trim() } });
  child.on("exit", (code, signal) => {
    if (stopping) return process.exit(code ?? 0);
    if (code !== OVER) {
      say(`the server stopped (${signal ?? `code ${code}`})`);
      return process.exit(code || 1);
    }
    // "Start over": the folder is emptied, only when it is the copy's own, and the world is made again.
    if (existsSync(path.join(dir, "demo.json"))) for (const f of readdirSync(dir)) if (f !== "lost+found") rmSync(path.join(dir, f), { recursive: true, force: true });
    say("starting over");
    start();
  });
}
for (const sig of ["SIGTERM", "SIGINT"])
  process.on(sig, () => {
    stopping = true;
    if (!child) process.exit(0);
    child.kill(sig);
    setTimeout(() => child?.kill("SIGKILL"), 20_000).unref();
  });
// The key itself is never written to the log.
say(`the way in is ${address}/demo/ and then RN_DEMO_KEY`);
say(`the host's health check is /demo/up/${CHECK_WORD(key, "up")}`);
if (!env.RN_DEMO_DATABASE_URL) say("no database of its own (RN_DEMO_DATABASE_URL): the card of companies that looked is absent");
start();
