/**
 * Ask a question of the state (lib/data/questions.ts): from memory, or from Postgres where RN_DB_READS says so
 * (lib/data/mode.ts, lib/db/README.md "Reads").
 *
 *   await ask("credits", { memberId }, s)     the answer; `s` is the state in hand, what memory answers from
 *   shadow("follows", { memberId })           no answer: a sample is compared, for a screen still built from memory
 *
 * From Postgres: the read waits a moment for the member's own last change to be there (RN_DB_OWN_WAIT_MS) and gives up
 * after RN_DB_READ_TIMEOUT_MS. Late, slow, down or part way through a resync: memory answers, and it is counted. After a
 * few failures in a row Postgres is left alone for a few seconds, so an outage never costs each request its timeout.
 *
 * Shadow reads run after the answer, one at a time, off the request path, and compare the two at the same version, so a
 * mirror a few ms behind never reads as a mismatch. The whole answers are compared; what is said of a mismatch is how many
 * ids each had, never an id or a value. A question Postgres answers is sampled the same way, and one mismatch gives it
 * back to memory until the next start.
 */
import { versionOf } from "../db/version";
import { owned } from "../db/writes";
import type { State } from "../table";
import { QUESTION_NAMES, readMode, readTiming, readsOn, unknownWords, type QuestionName } from "./mode";
import { mustHold, newest, stateAt } from "./own";
import { QUESTIONS, type Asked, type Question } from "./questions";

type Args<K extends QuestionName> = Asked[K]["args"];
type Answer<K extends QuestionName> = Asked[K]["answer"];

/* ---------- counts (globalThis: every bundle in the process counts together) ---------- */
/** Why memory answered a question Postgres was asked. `differs`: a sample of its answers did not match memory. */
type Miss = "late" | "slow" | "down" | "resync" | "resting" | "differs";
interface Count {
  served: number;
  memory: Record<Miss, number>;
  match: number;
  mismatch: number;
  /** Compared with no memory at the same version (a burst of commits), or not at all: not counted either way. */
  unpaired: number;
  skipped: number;
  /** ms: a commit until Postgres held it, as shadow reads saw it; and Postgres's own time to answer. */
  lag: number[];
  ms: number[];
  lastMismatch: string | null;
}
interface Shared {
  by: Map<QuestionName, Count>;
  failures: number;
  restUntil: number;
  queue: (() => Promise<void>)[];
  running: boolean;
  timer: ReturnType<typeof setInterval> | null;
  /** Questions Postgres got wrong once: memory answers them until the next start. */
  wrong: Set<QuestionName>;
  loggedMiss: number;
  loggedMismatch: Map<QuestionName, number>;
  lastLine: string;
}
const g = globalThis as { __merlinReads?: Shared };
const st: Shared = (g.__merlinReads ??= { by: new Map(), failures: 0, restUntil: 0, queue: [], running: false, timer: null, wrong: new Set(), loggedMiss: 0, loggedMismatch: new Map(), lastLine: "" });
const count = (k: QuestionName): Count => {
  let c = st.by.get(k);
  if (!c) st.by.set(k, (c = { served: 0, memory: { late: 0, slow: 0, down: 0, resync: 0, resting: 0, differs: 0 }, match: 0, mismatch: 0, unpaired: 0, skipped: 0, lag: [], ms: [], lastMismatch: null }));
  return c;
};
const ring = (xs: number[], v: number) => {
  xs.push(Math.round(v * 100) / 100);
  if (xs.length > 500) xs.shift();
};
const pct = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};

/** The first read with the reads on: a summary line now and then, and a typo in RN_DB_READS said once. */
function start() {
  if (st.timer) return;
  st.timer = setInterval(logLine, readTiming().logMinutes * 60_000);
  st.timer.unref?.();
  const odd = unknownWords();
  console.log(`db reads: on; ${QUESTION_NAMES.map((k) => `${k} ${readMode(k)}`).join(", ")}${odd.length ? `; ${odd.length} word(s) in RN_DB_READS name no question` : ""}`);
}
function logLine() {
  const parts: string[] = [];
  for (const [k, c] of st.by) {
    const miss = Object.entries(c.memory).filter(([, n]) => n).map(([w, n]) => `${w} ${n}`);
    parts.push(`${k} ${c.served ? `${c.served} from Postgres, ` : ""}${miss.length ? `memory instead (${miss.join(", ")}), ` : ""}${c.match} match, ${c.mismatch} mismatch, lag p95 ${pct(c.lag, 95)} ms`);
  }
  const line = parts.join("; ");
  if (!line || line === st.lastLine) return;
  st.lastLine = line;
  console.log(`db reads: ${line}`);
}

/** For the admin endpoint: per question, who answers and the counts. Never an id or a value. */
export function readsStatus() {
  if (!readsOn()) return { on: false as const };
  return {
    on: true as const,
    resting: Date.now() < st.restUntil,
    questions: Object.fromEntries(
      QUESTION_NAMES.map((k) => {
        const c = count(k);
        return [k, { from: readMode(k), served: c.served, memoryInstead: c.memory, match: c.match, mismatch: c.mismatch, unpaired: c.unpaired, skipped: c.skipped, lastMismatch: c.lastMismatch, lagMs: { p50: pct(c.lag, 50), p95: pct(c.lag, 95) }, postgresMs: { p50: pct(c.ms, 50), p95: pct(c.ms, 95) } }];
      }),
    ),
  };
}

/* ---------- Postgres ---------- */
class Missed extends Error {
  constructor(readonly why: Miss) {
    super(why);
  }
}
/** One question answered by Postgres, with the version it was read at: one statement, so one snapshot of the rows and the version. */
export async function fromPostgres<K extends QuestionName>(q: Question<K>, a: Args<K>, timeoutMs: number): Promise<{ answer: Answer<K>; version: number }> {
  const work = (async () => {
    const { getReadPool } = await import("../db/pool");
    return (await getReadPool()).query<{ v: string; s: boolean; a: unknown }>({ name: `q_${q.name}`, text: `SELECT m.version::text AS v, m.syncing AS s, ${q.sql} AS a FROM mirror_version m WHERE m.id = 1`, values: q.params(a) });
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const r = await Promise.race([work, new Promise<never>((_, rej) => (timer = setTimeout(() => rej(new Missed("slow")), timeoutMs)))]).finally(() => {
    clearTimeout(timer);
    work.catch(() => {});
  });
  const x = r.rows[0];
  if (!x || x.s) throw new Missed("resync");
  return { answer: q.read(x.a, a), version: Number(x.v) };
}
const whenHeld = async (version: number, ms: number) => (await import("../db/feed")).whenHeld(version, ms);

function missed(k: QuestionName, e: unknown) {
  const why: Miss = e instanceof Missed ? e.why : /timeout/i.test(e instanceof Error ? e.message : "") ? "slow" : "down";
  count(k).memory[why]++;
  if (why === "slow" || why === "down") {
    const t = readTiming();
    if (++st.failures >= t.breakAfter) st.restUntil = Date.now() + t.restMs;
  }
  if (Date.now() - st.loggedMiss >= 60_000) {
    st.loggedMiss = Date.now();
    const total = [...st.by.values()].reduce((n, c) => n + Object.values(c.memory).reduce((x, y) => x + y, 0), 0);
    console.error(`db reads: ${k} answered from memory (Postgres ${why}); ${total} so far since the start`);
  }
}

/* ---------- asking ---------- */

export async function ask<K extends QuestionName>(name: K, args: Args<K>, s: State): Promise<Answer<K>> {
  const q = QUESTIONS[name] as unknown as Question<K>;
  const mode = readMode(name);
  // A draft has no version: only memory knows it.
  if (mode === "memory" || versionOf(s) === null) return q.memory(s, args);
  if (!st.timer) start();
  if (mode === "shadow") {
    shadow(name, args);
    return q.memory(s, args);
  }
  try {
    if (st.wrong.has(name)) throw new Missed("differs");
    if (Date.now() < st.restUntil) throw new Missed("resting");
    const t = readTiming();
    const need = mustHold(args.memberId);
    if (!(await whenHeld(need, t.ownWaitMs))) throw new Missed("late");
    const t0 = performance.now();
    const { answer, version } = await fromPostgres(q, args, t.timeoutMs);
    st.failures = 0;
    if (version < need) throw new Missed("late");
    ring(count(name).ms, performance.now() - t0);
    count(name).served++;
    shadow(name, args);
    return answer;
  } catch (e) {
    missed(name, e);
    return q.memory(s, args);
  }
}

/* ---------- shadow reads ---------- */
const WAITING = 100;

/** Compare a sample of this question's reads, after the answer. Nothing with the reads off; never throws, never waited for. */
export function shadow<K extends QuestionName>(name: K, args: Args<K>): void {
  try {
    if (readMode(name) === "memory") return;
    if (!st.timer) start();
    if (Math.random() >= readTiming().sample) return;
    if (st.queue.length >= WAITING) return void count(name).skipped++;
    st.queue.push(() => compareNow(name, args).then(() => {}));
    if (!st.running) {
      st.running = true;
      setTimeout(() => void drain(), 0);
    }
  } catch {
    /* a comparison never fails a request */
  }
}
/** The member's own questions, for a page still built from memory (GET /api/table): each sampled on its own. */
export function shadowMember(memberId: string): void {
  for (const k of ["credits", "follows", "profile", "pipeline", "notifications", "conversations", "unlocks"] as const) shadow(k, { memberId });
}
async function drain() {
  while (st.queue.length) {
    await st.queue.shift()!().catch(() => {});
    await new Promise((r) => setImmediate(r));
  }
  st.running = false;
}

/** JSON with its keys in order: jsonb keeps a document's keys in an order of its own. */
export function canonical(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
}

export type Compared = "match" | "mismatch" | "unpaired" | "skipped";
/** One comparison, now: Postgres's answer against memory's at the version Postgres answered at. */
export async function compareNow<K extends QuestionName>(name: K, args: Args<K>): Promise<Compared> {
  const q = QUESTIONS[name] as unknown as Question<K>;
  const c = count(name);
  if (Date.now() < st.restUntil) return c.skipped++, "skipped";
  // Written to Postgres first (lib/db/writes.ts): its row is ahead of the mirror's version, and the match check compares it.
  if (owned(({ follows: "follows", profile: "profiles", pipeline: "pipeline", notifications: "inbox" } as Record<string, string>)[name] ?? "")) return c.skipped++, "skipped";
  for (let i = 0; i < 3; i++) {
    const top = newest();
    if (!top) break;
    const t0 = performance.now();
    if (!(await whenHeld(top.version, 5_000))) return c.skipped++, "skipped";
    ring(c.lag, performance.now() - t0);
    let got: { answer: Answer<K>; version: number };
    try {
      const t1 = performance.now();
      got = await fromPostgres(q, args, 2_000);
      ring(c.ms, performance.now() - t1);
    } catch {
      return c.skipped++, "skipped";
    }
    const s = stateAt(got.version);
    if (!s) continue;
    const want = q.memory(s, args);
    if (canonical(want) === canonical(got.answer)) return c.match++, "match";
    c.mismatch++;
    const ids = [q.ids(want), q.ids(got.answer)].map((x) => new Set(x));
    const missing = [...ids[0]].filter((x) => !ids[1].has(x)).length;
    const extra = [...ids[1]].filter((x) => !ids[0].has(x)).length;
    c.lastMismatch = `${new Date().toISOString()}: memory ${ids[0].size} ids, Postgres ${ids[1].size}, ${missing} missing, ${extra} extra${missing || extra ? "" : "; same ids, the contents differ"}`;
    if (readMode(name) === "postgres" && !st.wrong.has(name)) {
      st.wrong.add(name);
      console.error(`db reads: ${name} goes back to memory until the next start`);
    }
    if (Date.now() - (st.loggedMismatch.get(name) ?? 0) >= 60_000) {
      st.loggedMismatch.set(name, Date.now());
      console.error(`db reads: MISMATCH in ${name} (${c.mismatch} so far): ${c.lastMismatch.slice(26)}`);
    }
    return "mismatch";
  }
  return c.unpaired++, "unpaired";
}
/** Tests: start the counts again. */
export function resetReads(): void {
  if (st.timer) clearInterval(st.timer);
  Object.assign(st, { by: new Map(), failures: 0, restUntil: 0, queue: [], running: false, timer: null, wrong: new Set(), loggedMiss: 0, loggedMismatch: new Map(), lastLine: "" });
}
