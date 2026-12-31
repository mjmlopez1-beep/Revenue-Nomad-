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
 * A packed file that can't be opened is put aside (`aside-<day>-3f.gz`, gone after PAST_ORPHAN_DAYS), what can still be read of it is
 * kept, and everything else goes on. All of it, the weekly copy too, stays inside PAST_DISK_MAX_MB.
 */
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { constants, gunzip as gunzipCb, gzip as gzipCb } from "node:zlib";
import { parseOwn } from "../ownKeys";
import { freeBytes, RESERVE_MB } from "../keptDir";
import { DATA_DIR } from "../table";
import { inWorker } from "../worker/role";
import { atEdge, noPast, noteLook, tooOld, type CoPast } from "./facts";
import { PAST_DAY, PAST_DISK_MAX_MB, PAST_ORPHAN_DAYS, historyOn, type Look, type PastFact, type PastKind } from "./types";

const gzip = promisify(gzipCb);
const gunzip = promisify<Buffer, object, Buffer>(gunzipCb);
const SHARDS = 256;
const MB = 1024 * 1024;
export const pastDir = (dir = DATA_DIR) => path.join(dir, "history");
/** Backed up off-site: the weekly copy and the frozen lists. */
export const pastSafeDir = (dir = DATA_DIR) => path.join(dir, "history-safe");
const COPY = "all.jsonl.gz";
const COPY_EVERY = 7 * PAST_DAY;

/** Bytes on the disk: packed files and all else here, lines that wait to be folded, the weekly copy, and what else is backed up with it. */
interface Sizes {
  packed: number;
  lines: number;
  copy: number;
  rest: number;
}
interface Shared {
  lane: Promise<unknown>;
  ready: Promise<void> | null;
  bytes: Sizes | null;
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
/** What a packed file says; of a damaged one, as much as comes before the damage. */
async function unpack(b: Buffer): Promise<{ text: string; bad: boolean }> {
  const all = await gunzip(b, {}).catch(() => null);
  if (all) return { text: all.toString("utf8"), bad: false };
  const some = await gunzip(b, { finishFlush: constants.Z_SYNC_FLUSH }).catch(() => null);
  return { text: some?.toString("utf8") ?? "", bad: true };
}
/** Out of the way, so it is met once: said in the log, and gone after PAST_ORPHAN_DAYS. */
async function putAside(from: string): Promise<void> {
  const to = `aside-${new Date().toISOString().slice(0, 10)}-${path.basename(from)}`;
  await fs.rename(from, path.join(pastDir(), to));
  console.error(`history: ${path.basename(from)} was damaged and is put aside as ${to}`);
}
async function dropAside(): Promise<void> {
  for (const f of await fs.readdir(pastDir())) {
    const day = /^aside-(\d{4}-\d{2}-\d{2})-/.exec(f)?.[1];
    if (day && Date.now() - Date.parse(day) >= PAST_ORPHAN_DAYS * PAST_DAY) await fs.rm(path.join(pastDir(), f), { force: true });
  }
}
async function readShard(name: string): Promise<Shard> {
  const s: Shard = { cos: new Map(), open: false };
  const base = await fs.readFile(file(name, "gz")).catch((e) => (missing(e) ? null : Promise.reject(e)));
  if (base) {
    const { text, bad } = await unpack(base);
    if (bad) {
      await putAside(file(name, "gz"));
      if (text) await whole(file(name, "gz"), await gzip(text)).catch((e) => say("what was left of a damaged file could not be kept", e));
    }
    take(s, text);
  }
  const log = await fs.readFile(file(name, "log"), "utf8").catch((e) => (missing(e) ? null : Promise.reject(e)));
  if (log) take(s, log), (s.open = true);
  return s;
}
const linesOf = (id: string, c: CoPast & { off?: string }): string[] => [
  ...[...c.facts].map(([k, f]) => JSON.stringify([id, k, f])),
  ...(Object.keys(c.looks).length ? [JSON.stringify([id, "@", c.looks])] : []),
  ...(c.off ? [JSON.stringify([id, "@off", c.off])] : []),
];
/** Written beside it and moved into its place: a stop never leaves half a file. */
export async function whole(to: string, data: Buffer): Promise<void> {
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
    const { text, bad } = await unpack(copy);
    if (bad) await putAside(path.join(pastSafeDir(), COPY));
    const by = new Map<string, string[]>();
    for (const row of text.split("\n")) if (row) {
      let n: string;
      try {
        n = shardOf((parseOwn(row) as Line)[0]);
      } catch {
        continue; // Where the damage begins.
      }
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
async function sizeNow(): Promise<Sizes> {
  const n: Sizes = { packed: 0, lines: 0, copy: 0, rest: 0 };
  const add = async (dir: string, kind: (f: string) => keyof Sizes) => {
    for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => []))
      if (e.isDirectory()) await add(path.join(dir, e.name), kind);
      else n[kind(e.name)] += (await fs.stat(path.join(dir, e.name)).catch(() => null))?.size ?? 0;
  };
  await add(pastDir(), (f) => (f.endsWith(".log") ? "lines" : "packed"));
  await add(pastSafeDir(), (f) => (f === COPY ? "copy" : "rest"));
  return (st.bytes = n);
}
const total = (n: Sizes) => n.packed + n.lines + n.copy + n.rest;
/** Lines pack to a fifth or less. */
const PACKS_TO = 4;
/**
 * The state and its backups come first: nothing is written here with less than their reserve free, nor past the history's own share,
 * in which the next weekly copy has its place already.
 */
async function roomLeft(): Promise<boolean> {
  const n = st.bytes ?? (await sizeNow());
  const next = n.packed + n.lines / PACKS_TO;
  return n.packed + n.lines + n.rest + Math.max(n.copy, next) < PAST_DISK_MAX_MB * MB && (await freeBytes(DATA_DIR)) > RESERVE_MB * MB;
}

const BEGAN = "began.json";
const beganFile = () => path.join(pastSafeDir(), BEGAN);
const readBegan = (): Promise<string | null> => fs.readFile(beganFile(), "utf8").then((x) => (parseOwn(x) as { at: string }).at).then((at) => (Number.isFinite(Date.parse(at)) ? at : null)).catch(() => null);
/** The oldest day anywhere in the files. Read in the lane. */
async function oldestDay(): Promise<string | null> {
  let old: string | null = null;
  const see = (d: string) => void (old = old === null || d < old ? d : old);
  for (const n of names) {
    for (const c of (await readShard(n)).cos.values()) {
      for (const f of c.facts.values()) see(f.f);
      for (const l of Object.values(c.looks)) if (l) see(l.at);
    }
    await new Promise<void>((ok) => setImmediate(ok));
  }
  return old;
}
/** The day of the first look, kept with the weekly copy so a restore has it too. Missing or not readable, it is the oldest day on file. */
async function noteBegan(looks: readonly Look[]): Promise<void> {
  if (await readBegan()) return;
  await writeBegan([(await oldestDay()) ?? looks[0].day, ...looks.map((x) => x.day)].reduce((a, d) => (d < a ? d : a)));
}
async function writeBegan(at: string): Promise<void> {
  await fs.mkdir(pastSafeDir(), { recursive: true, mode: 0o700 });
  await whole(beganFile(), Buffer.from(JSON.stringify({ at })));
}
/** When this history began, or null. */
export async function pastBegan(): Promise<string | null> {
  const at = await readBegan();
  if (at || !(await pastThere())) return at;
  return inLane(async () => {
    const old = await oldestDay();
    if (old) await writeBegan(old).catch((e) => say("the day it began could not be kept", e));
    return old;
  });
}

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
        await noteBegan(xs);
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
          if (st.bytes) st.bytes.lines += Buffer.byteLength(text);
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
 * is on file no more. Runs with the switch off too while there is a history: what must go still goes. One file that fails is said in
 * the log and is tried again the next day; the others are folded all the same.
 */
export async function foldPast(to: (id: string) => string | null, nowMs: number): Promise<FoldReport> {
  const r: FoldReport = { companies: 0, facts: {}, bytes: 0, let: 0, gone: 0 };
  await ready();
  const at = new Date(nowMs).toISOString();
  for (const n of names) {
    await inLane(async () => {
      const s = await readShard(n);
      let dirty = s.open;
      for (const [id, c] of [...s.cos]) {
        const home = to(id);
        if (home && home !== id) {
          // On the company that stays first, then gone from here: a stop between the two loses nothing.
          await join(s, n, home, c);
          s.cos.delete(id), (dirty = true);
        }
        else if (!home) {
          // Away for a moment (a state put back from a backup) is not gone.
          if (!c.off) (c.off = at), (dirty = true);
          else if (nowMs - Date.parse(c.off) >= PAST_ORPHAN_DAYS * PAST_DAY) s.cos.delete(id), r.gone++, (dirty = true);
        } else if (c.off) delete c.off, (dirty = true);
        if (!s.cos.has(id)) continue;
        for (const k of tooOld(c, nowMs)) c.facts.delete(k), r.let++, (dirty = true);
      }
      for (const c of s.cos.values()) {
        if (atEdge(c, nowMs)) dirty = true;
        r.companies++;
        for (const f of c.facts.values()) r.facts[f.k] = (r.facts[f.k] ?? 0) + 1;
      }
      if (!dirty) return;
      const rows = [...s.cos].flatMap(([id, c]) => linesOf(id, c));
      if (rows.length) await whole(file(n, "gz"), await gzip(rows.join("\n")));
      else await fs.rm(file(n, "gz"), { force: true });
      await fs.rm(file(n, "log"), { force: true });
    }).catch((e) => {
      console.error(`history: ${n} could not be folded today (${String((e as { code?: unknown }).code ?? "error")})`);
    });
    await new Promise<void>((ok) => setImmediate(ok));
  }
  await dropAside().catch((e) => say("a damaged file put aside could not be removed", e));
  await copyWeekly(nowMs).catch((e) => say("the weekly copy could not be made", e));
  r.bytes = total(await sizeNow());
  return r;
}
/** Two records of one company: each page's history comes from the one that has it, the survivor's own first. Done twice, it adds nothing. */
async function join(here: Shard, n: string, id: string, c: CoPast): Promise<void> {
  const at = shardOf(id);
  const there = at === n ? here : await readShard(at);
  const mine = there.cos.get(id) ?? noPast();
  const kinds = new Set(Object.keys(mine.looks));
  const facts = [...c.facts].filter(([k, f]) => !kinds.has(f.k) && !mine.facts.has(k));
  const looks = { ...c.looks, ...mine.looks };
  // The looks last: a line a stop cut short is written again the next day.
  if (at !== n) return fs.appendFile(file(at, "log"), `\n${[...facts.map(([k, f]) => JSON.stringify([id, k, f])), JSON.stringify([id, "@", looks])].join("\n")}\n`, { mode: 0o600 });
  for (const [k, f] of facts) mine.facts.set(k, f);
  mine.looks = looks;
  here.cos.set(id, mine);
}
async function copyWeekly(nowMs: number): Promise<void> {
  const to = path.join(pastSafeDir(), COPY);
  const was = await fs.stat(to).catch(() => null);
  if (was && nowMs - was.mtimeMs < COPY_EVERY) return;
  const parts: Buffer[] = [];
  // A gzip file may be many, one after another.
  for (const n of names) {
    const rows = [...(await inLane(() => readShard(n))).cos].flatMap(([id, c]) => linesOf(id, c));
    if (rows.length) parts.push(await gzip(`${rows.join("\n")}\n`));
  }
  // Its own size decides, beside the free space: until it takes the old one's place both are on the disk.
  const all = Buffer.concat(parts);
  const n = await sizeNow();
  if (total(n) - n.copy + all.length > PAST_DISK_MAX_MB * MB || (await freeBytes(DATA_DIR)) - all.length < RESERVE_MB * MB) return say("no room for this week's copy");
  await fs.mkdir(pastSafeDir(), { recursive: true, mode: 0o700 });
  await whole(to, all);
}
/** Since the start. Counts only. */
export const pastStatus = () => ({ on: historyOn(), bytes: st.bytes && total(st.bytes), ...st.counts });
export const hasPast = pastThere;
/** Tests: read the folder afresh. */
export const forgetPast = () => ((st.ready = null), (st.bytes = null));
