/**
 * Where the history is kept (lib/past, RN_HISTORY=1): `history/` in the data folder, beside the state and never in it. Companies
 * are spread over SHARDS files. A change is one line added to the end of its file (`3f.log`), so nothing on file is ever written
 * over; once a day the lines are folded into a packed file (`3f.gz`) and what is past its time is left out.
 *
 *   a line   [company, mark, fact]    the last line of a mark is how that fact stands; null: it was let go
 *            [company, "@", looks]    the last look at each of its pages
 *            [company, "@off", day]   it is not on file since then: gone after PAST_ORPHAN_DAYS
 *
 * The web process alone writes here: the worker's reads reach it as every other change does (lib/worker/remote.ts), and the look is
 * noted once its own change is in the state. A history that can't be written never fails the read it came with.
 * Off-site: a packed copy of all of it, once a week, in `history-safe/` (lib/backup.ts FILE_FOLDERS), with the frozen lists.
 * What is deleted here is gone from that copy with the next one, and from the bucket by its own rule (30 days).
 */
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { gunzip as gunzipCb, gzip as gzipCb } from "node:zlib";
import { parseOwn } from "../ownKeys";
import { freeBytes, RESERVE_MB } from "../keptDir";
import { DATA_DIR } from "../table";
import { inWorker } from "../worker/role";
import { noPast, noteLook, tooOld, type CoPast } from "./facts";
import { PAST_DAY, PAST_DISK_MAX_MB, PAST_ORPHAN_DAYS, historyOn, type Look, type PastFact, type PastKind } from "./types";

const gzip = promisify(gzipCb);
const gunzip = promisify(gunzipCb);
const SHARDS = 256;
const MB = 1024 * 1024;
export const pastDir = (dir = DATA_DIR) => path.join(dir, "history");
/** Backed up off-site: the weekly copy and the frozen lists. */
export const pastSafeDir = (dir = DATA_DIR) => path.join(dir, "history-safe");
const COPY = "all.jsonl.gz";
const COPY_EVERY = 7 * PAST_DAY;

interface Shared {
  lane: Promise<unknown>;
  ready: Promise<void> | null;
  bytes: number | null;
  saidAt: number;
  counts: { looks: number; lines: number; skipped: number; failed: number };
}
const g = globalThis as { __merlinPast?: Shared };
const st: Shared = (g.__merlinPast ??= { lane: Promise.resolve(), ready: null, bytes: null, saidAt: 0, counts: { looks: 0, lines: 0, skipped: 0, failed: 0 } });

const shardOf = (id: string) => createHash("sha256").update(id).digest()[0].toString(16).padStart(2, "0");
const file = (shard: string, end: "gz" | "log") => path.join(pastDir(), `${shard}.${end}`);
const names = Array.from({ length: SHARDS }, (_, i) => i.toString(16).padStart(2, "0"));
const missing = (e: unknown) => (e as { code?: string }).code === "ENOENT";
const say = (what: string, e?: unknown) => {
  if (Date.now() - st.saidAt < 60_000) return;
  st.saidAt = Date.now();
  console.error(`history: ${what}${e ? ` (${String((e as { code?: unknown }).code ?? "error")})` : ""}`);
};
/** One after another: a write never meets the day's folding of the same file. */
const inLane = <T>(f: () => Promise<T>): Promise<T> => {
  const run = st.lane.then(f, f);
  st.lane = run.catch(() => undefined);
  return run;
};

type Line = [company: string, mark: string, v: unknown];
interface Shard {
  cos: Map<string, CoPast & { off?: string }>;
  /** It has lines that wait to be folded in. */
  open: boolean;
}
function take(s: Shard, text: string): void {
  for (const row of text.split("\n")) {
    if (!row) continue;
    let l: Line;
    try {
      l = parseOwn(row) as Line;
    } catch {
      continue; // A line a stop cut short. What it said is seen again at the next look.
    }
    let c = s.cos.get(l[0]);
    if (!c) s.cos.set(l[0], (c = noPast()));
    if (l[1] === "@") c.looks = l[2] as CoPast["looks"];
    else if (l[1] === "@off") c.off = (l[2] as string | null) ?? undefined;
    else if (l[2]) c.facts.set(l[1], l[2] as PastFact);
    else c.facts.delete(l[1]);
  }
}
async function readShard(name: string): Promise<Shard> {
  const s: Shard = { cos: new Map(), open: false };
  const base = await fs.readFile(file(name, "gz")).catch((e) => (missing(e) ? null : Promise.reject(e)));
  if (base) take(s, (await gunzip(base)).toString("utf8"));
  const log = await fs.readFile(file(name, "log"), "utf8").catch((e) => (missing(e) ? null : Promise.reject(e)));
  if (log) take(s, log), (s.open = true);
  return s;
}
const linesOf = (id: string, c: CoPast & { off?: string }): string[] => [
  ...[...c.facts].map(([k, f]) => JSON.stringify([id, k, f])),
  ...(Object.keys(c.looks).length ? [JSON.stringify([id, "@", c.looks])] : []),
  ...(c.off ? [JSON.stringify([id, "@off", c.off])] : []),
];
async function whole(to: string, data: Buffer): Promise<void> {
  await fs.writeFile(`${to}.tmp`, data, { mode: 0o600 });
  await fs.rename(`${to}.tmp`, to);
}

/** The folder, and after a restore with nothing here, the weekly copy put back. */
function ready(): Promise<void> {
  st.ready ??= (async () => {
    const dir = pastDir();
    const had = await fs.readdir(dir).catch(() => [] as string[]);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    if (had.some((f) => /^[0-9a-f]{2}\.(?:gz|log)$/.test(f))) return;
    const copy = await fs.readFile(path.join(pastSafeDir(), COPY)).catch(() => null);
    if (!copy) return;
    const by = new Map<string, string[]>();
    for (const row of (await gunzip(copy)).toString("utf8").split("\n")) if (row) {
      const n = shardOf((parseOwn(row) as Line)[0]);
      const l = by.get(n);
      if (l) l.push(row);
      else by.set(n, [row]);
    }
    for (const [n, rows] of by) await whole(file(n, "gz"), await gzip(rows.join("\n")));
    console.log(`history: put back from its weekly copy, ${by.size} files`);
  })();
  st.ready.catch(() => (st.ready = null));
  return st.ready;
}
async function sizeNow(): Promise<number> {
  let n = 0;
  for (const f of await fs.readdir(pastDir()).catch(() => [] as string[])) n += (await fs.stat(path.join(pastDir(), f)).catch(() => null))?.size ?? 0;
  return (st.bytes = n);
}
/** The state and its backups come first: nothing is written here with less than their reserve free, nor past the history's own share. */
const roomLeft = async () => (st.bytes ?? (await sizeNow())) < PAST_DISK_MAX_MB * MB && (await freeBytes(DATA_DIR)) > RESERVE_MB * MB;

/**
 * Note what a batch of reads showed. Called after the reads themselves are saved. Never throws: a history that can't be written is
 * said in the log and the next look tells the same.
 */
export async function noteLooks(looks: readonly Look[]): Promise<void> {
  if (!looks.length || !historyOn() || inWorker()) return;
  const by = new Map<string, Look[]>();
  for (const l of looks) by.set(shardOf(l.id), [...(by.get(shardOf(l.id)) ?? []), l]);
  for (const [n, xs] of by)
    await inLane(async () => {
      try {
        await ready();
        if (!(await roomLeft())) {
          st.counts.skipped += xs.length;
          return say("no room on the volume, so new facts are not kept");
        }
        const s = await readShard(n);
        const out: string[] = [];
        for (const x of xs) {
          let c = s.cos.get(x.id);
          if (!c) s.cos.set(x.id, (c = noPast()));
          const was = JSON.stringify(c.looks);
          for (const k of noteLook(c, x)) out.push(JSON.stringify([x.id, k, c.facts.get(k)]));
          const looksNow = JSON.stringify(c.looks);
          if (looksNow !== was) out.push(JSON.stringify([x.id, "@", c.looks]));
        }
        if (out.length) {
          // On a line of its own whatever a stop left at the end.
          const text = `\n${out.join("\n")}\n`;
          await fs.appendFile(file(n, "log"), text, { mode: 0o600 });
          st.bytes = (st.bytes ?? 0) + Buffer.byteLength(text);
        }
        st.counts.looks += xs.length;
        st.counts.lines += out.length;
      } catch (e) {
        st.counts.failed += xs.length;
        say("a look could not be kept", e);
      }
    });
}
/** The board was another company's: the jobs it gave were never theirs. */
export async function dropJobs(ids: readonly string[]): Promise<void> {
  if (!ids.length || inWorker() || !(await pastThere())) return;
  for (const id of ids)
    await inLane(async () => {
      try {
        const c = (await readShard(shardOf(id))).cos.get(id);
        const gone = [...(c?.facts ?? [])].filter(([, f]) => f.k === "job").map(([k]) => JSON.stringify([id, k, null]));
        if (!c?.looks.job) return;
        const { job: _j, ...looks } = c.looks; // eslint-disable-line @typescript-eslint/no-unused-vars
        await fs.appendFile(file(shardOf(id), "log"), `\n${[...gone, JSON.stringify([id, "@", looks])].join("\n")}\n`, { mode: 0o600 });
      } catch (e) {
        say("another company's jobs could not be let go", e);
      }
    });
}
const pastThere = () => fs.access(pastDir()).then(() => true, () => false);

/** One company's history, or null when none is on file. */
export async function pastOf(id: string): Promise<CoPast | null> {
  if (!(await pastThere())) return null;
  return inLane(async () => (await readShard(shardOf(id))).cos.get(id) ?? null);
}
/** Every company's history, a file at a time. */
export async function eachPast(f: (id: string, c: CoPast) => void): Promise<void> {
  if (!(await pastThere())) return;
  for (const n of names) {
    const s = await inLane(() => readShard(n));
    for (const [id, c] of s.cos) if (!c.off) f(id, c);
    await new Promise<void>((r) => setImmediate(r));
  }
}

export interface FoldReport {
  companies: number;
  facts: Partial<Record<PastKind, number>>;
  bytes: number;
  let: number;
  gone: number;
}
/**
 * The day's folding. `to` says where a company's history belongs now: its own id, the company it was joined with, or null when it
 * is on file no more. Runs with the switch off too while there is a history: what must go still goes.
 */
export async function foldPast(to: (id: string) => string | null, nowMs: number): Promise<FoldReport> {
  const r: FoldReport = { companies: 0, facts: {}, bytes: 0, let: 0, gone: 0 };
  await ready();
  const moves: [string, CoPast][] = [];
  const at = new Date(nowMs).toISOString();
  for (const n of names) {
    await inLane(async () => {
      const s = await readShard(n);
      let dirty = s.open;
      for (const [id, c] of [...s.cos]) {
        const home = to(id);
        if (home && home !== id) (moves.push([home, c]), s.cos.delete(id), (dirty = true));
        else if (!home) {
          // Away for a moment (a state put back from a backup) is not gone.
          if (!c.off) (c.off = at), (dirty = true);
          else if (nowMs - Date.parse(c.off) >= PAST_ORPHAN_DAYS * PAST_DAY) s.cos.delete(id), r.gone++, (dirty = true);
        } else if (c.off) delete c.off, (dirty = true);
        if (!s.cos.has(id)) continue;
        for (const k of tooOld(c, nowMs)) c.facts.delete(k), r.let++, (dirty = true);
      }
      for (const c of s.cos.values()) {
        r.companies++;
        for (const f of c.facts.values()) r.facts[f.k] = (r.facts[f.k] ?? 0) + 1;
      }
      if (!dirty) return;
      const rows = [...s.cos].flatMap(([id, c]) => linesOf(id, c));
      if (rows.length) await whole(file(n, "gz"), await gzip(rows.join("\n")));
      else await fs.rm(file(n, "gz"), { force: true });
      await fs.rm(file(n, "log"), { force: true });
    });
    await new Promise<void>((ok) => setImmediate(ok));
  }
  // Two records of one company: each page's history comes from the one that has it, the survivor's own first.
  for (const [id, c] of moves)
    await inLane(async () => {
      const mine = (await readShard(shardOf(id))).cos.get(id) ?? noPast();
      const kinds = new Set(Object.keys(mine.looks));
      const rows = [...c.facts].filter(([k, f]) => !kinds.has(f.k) && !mine.facts.has(k)).map(([k, f]) => JSON.stringify([id, k, f]));
      await fs.appendFile(file(shardOf(id), "log"), `\n${[...rows, JSON.stringify([id, "@", { ...c.looks, ...mine.looks }])].join("\n")}\n`, { mode: 0o600 });
    });
  r.bytes = await sizeNow();
  await copyWeekly(nowMs).catch((e) => say("the weekly copy could not be made", e));
  return r;
}
async function copyWeekly(nowMs: number): Promise<void> {
  const to = path.join(pastSafeDir(), COPY);
  const was = await fs.stat(to).catch(() => null);
  if (was && nowMs - was.mtimeMs < COPY_EVERY) return;
  if (!(await roomLeft())) return;
  const parts: Buffer[] = [];
  // A gzip file may be many, one after another.
  for (const n of names) {
    const rows = [...(await inLane(() => readShard(n))).cos].flatMap(([id, c]) => linesOf(id, c));
    if (rows.length) parts.push(await gzip(`${rows.join("\n")}\n`));
  }
  await fs.mkdir(pastSafeDir(), { recursive: true, mode: 0o700 });
  await whole(to, Buffer.concat(parts));
}
/** Since the start. Counts only. */
export const pastStatus = () => ({ on: historyOn(), bytes: st.bytes, ...st.counts });
export const hasPast = pastThere;
/** Tests: read the folder afresh. */
export const forgetPast = () => ((st.ready = null), (st.bytes = null));
