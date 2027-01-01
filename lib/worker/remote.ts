/**
 * The worker's changes reach the state through the web process, the one writer (owner, Dec 18, 2026).
 *
 * Why one writer: the state is a JSON file the web process keeps in memory and writes whole (lib/table.ts mutate,
 * persist). A second writer would need a lock, a version check and a reload of the whole state in the web process on
 * every worker write (seconds of its one thread on production's size), and any slip in that loses a member's change.
 * With one writer no member change can be lost to the worker: the worker never opens the state for writing at all
 * (lib/table.ts refuses mutate in the worker), it only reads the file, which the web process always replaces whole.
 *
 * How a change gets there: each function that writes for a worker job (saveAbout, saveLeaders, saveWebsites, saveOwn,
 * the funding saves, run records, paid calls) is wrapped in viaWeb(name, fn). In the web process, and with the worker
 * off, the wrapper is the function itself: nothing changes. In the worker it sends { name, args } to the web process
 * (POST /api/internal/worker, a random key scripts/start.mjs gives both processes, loopback only), which runs the same
 * function on its own state and answers once the change is on the disk (lib/table.ts saved()). The answer carries the
 * result and the arguments as the function left them (saveLeaders writes each outcome's count of names kept), so the
 * caller sees exactly what it would have in one process.
 *
 * Nothing is lost on the way: before sending, the call is written to the outbox (<data>/worker-outbox, one file each,
 * written whole and renamed into place) and removed only once the web process has it on the disk. A call that cannot
 * get through (the web process restarting) is tried again with backoff; one still not through after RETRY_FOR_MS is
 * left in the outbox and sent when the worker next starts (replayOutbox). Each call has an id the web process
 * remembers, so one sent twice is applied once while it runs; every write here is an upsert (a company's record, a
 * run's record), and paid calls carry their own id in the state, so a replay after a restart changes nothing twice.
 */
import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { inWorker } from "./role";
import { ownKeys } from "../ownKeys";

/** The header that carries the key both processes were given (RN_WORKER_SECRET). */
export const WORKER_HEADER = "x-merlin-worker";
const PATH = "/api/internal/worker";
/** How long a call keeps trying before it is left in the outbox for the next start. */
const RETRY_FOR_MS = () => Number(process.env.RN_WORKER_RETRY_MS) || 10 * 60_000;

const dataDir = () => process.env.RN_DATA_DIR || path.join(process.cwd(), "data");
export const outboxDir = () => path.join(dataDir(), "worker-outbox");

let seq = 0;
const newId = () => `${Date.now().toString(36)}-${process.pid.toString(36)}-${(seq++).toString(36)}-${randomBytes(4).toString("hex")}`;

const webUrl = () => `${(process.env.RN_WEB_URL || `http://127.0.0.1:${process.env.RN_WEB_PORT || "3000"}`).replace(/\/$/, "")}${PATH}`;
const workerUrl = () => `${(process.env.RN_WORKER_URL || `http://127.0.0.1:${process.env.RN_WORKER_PORT || "3101"}`).replace(/\/$/, "")}${PATH}`;
const key = () => process.env.RN_WORKER_SECRET ?? "";

/** What the web process answers for one call. */
export interface OpAnswer {
  ok: boolean;
  r?: unknown;
  /** The arguments as the function left them. */
  a?: unknown[];
  error?: string;
}

/** Copy what the function changed in its arguments back onto the caller's own objects (one level of arrays of objects, and objects). */
function assignBack(args: unknown[], back: unknown[] | undefined): void {
  if (!Array.isArray(back)) return;
  args.forEach((mine, i) => {
    const got = back[i];
    if (Array.isArray(mine) && Array.isArray(got)) {
      mine.forEach((x, j) => {
        if (x && typeof x === "object" && got[j] && typeof got[j] === "object") Object.assign(x, got[j]);
      });
    } else if (mine && typeof mine === "object" && !Array.isArray(mine) && got && typeof got === "object") Object.assign(mine, got);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** POST one call to the web process, once. Null when it could not be reached or was not ready (a retry may get through). */
async function postOnce(body: string, timeoutMs = 120_000): Promise<OpAnswer | null> {
  try {
    const res = await fetch(webUrl(), { method: "POST", headers: { "content-type": "application/json", [WORKER_HEADER]: key() }, body, signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 200) return (ownKeys(await res.json())) as OpAnswer;
    // 503 (state down, busy), 5xx, 404 (the route not up yet): try again.
    return null;
  } catch {
    return null;
  }
}

/** Write the call to the outbox, whole: a temporary file renamed into place, so the next start never reads half of one. */
async function toOutbox(id: string, body: string): Promise<string> {
  const dir = outboxDir();
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${id}.json`);
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, body, "utf8");
  await fs.rename(tmp, file);
  return file;
}

/**
 * Send one call to the web process and wait for its answer: written to the outbox first (durable), tried again with
 * backoff while the web process can't be reached. Throws what the function threw there.
 */
export async function callWeb<R>(name: string, args: unknown[], o: { durable?: boolean; tries?: number } = {}): Promise<R> {
  const id = newId();
  const body = JSON.stringify({ kind: "op", id, name, args });
  const durable = o.durable !== false;
  const file = durable ? await toOutbox(id, body) : null;
  const until = Date.now() + RETRY_FOR_MS();
  let wait = 250;
  for (let n = 1; ; n++) {
    const got = await postOnce(body);
    if (got) {
      if (file) await fs.unlink(file).catch(() => {});
      if (!got.ok) throw new Error(got.error || `${name} failed in the web process`);
      assignBack(args, got.a);
      return got.r as R;
    }
    if ((o.tries && n >= o.tries) || Date.now() > until) {
      throw new Error(`${name}: the web process could not be reached${file ? " (kept in the outbox for the next start)" : ""}`);
    }
    await sleep(wait);
    wait = Math.min(10_000, wait * 2);
  }
}

/**
 * A function that writes the state, made safe to call from the worker: there it is sent to the web process
 * (callWeb); everywhere else, and with the worker off, it is the function itself.
 */
export function viaWeb<A extends unknown[], R>(name: string, fn: (...a: A) => Promise<R>, o: { durable?: boolean } = {}): (...a: A) => Promise<R> {
  return (...a: A) => (inWorker() ? callWeb<R>(name, a, o) : fn(...a));
}

/**
 * The calls a worker left in its outbox (the web process was down past RETRY_FOR_MS, or the worker stopped mid-call),
 * sent in the order they were made, each removed once the web process has it. Stops at the first one that can't get
 * through, to keep the order. Returns how many went.
 */
export async function replayOutbox(): Promise<number> {
  const dir = outboxDir();
  const files = (await fs.readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).sort();
  let sent = 0;
  for (const f of files) {
    const file = path.join(dir, f);
    const body = await fs.readFile(file, "utf8").catch(() => null);
    if (!body) continue;
    const got = await postOnce(body);
    if (!got) break;
    if (!got.ok) console.error(`worker: a call left in the outbox was refused (${(got.error ?? "error").slice(0, 120)}); dropped`);
    await fs.unlink(file).catch(() => {});
    sent++;
  }
  return sent;
}

/** Ask the worker to do something (start a job now). Null when it can't be reached. */
export async function callWorker(cmd: string, payload: Record<string, unknown> = {}, timeoutMs = 10_000): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(workerUrl(), {
      method: "POST",
      headers: { "content-type": "application/json", [WORKER_HEADER]: key() },
      body: JSON.stringify({ kind: "cmd", cmd, ...payload }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (ownKeys(await res.json())) as Record<string, unknown>;
  } catch {
    return null;
  }
}
