/**
 * The steps members take (Privacy 1.9), in their own two Postgres tables: `steps`, one row a step, kept 180 days, and
 * `step_weeks`, weekly totals after that, up to 25 months. Off unless RN_EVENTS=1 and DATABASE_URL are set: then nothing here
 * loads `pg`, opens a connection or keeps anything in memory.
 *
 * WHO. A row is written only when all of these hold, read from the state right before the write:
 *   - recordsNow (lib/policy/steps.ts): they joined knowing, or their day has come, and their switch is on;
 *   - the account is open, and is no test or team account.
 * WHAT. Only what lib/steps/spec.ts lists. Never in State, the mirror, the backup download or a member's page.
 * HOW. noteStep puts a row in memory and returns: no request waits for Postgres, a slow one or a dead one. Rows are written
 * together every 5 seconds or at 200. Past 5,000 waiting, or when Postgres does not answer, rows are dropped and counted.
 * SUGGESTIONS. What came of one (countSuggestion) is no row: it goes straight to a weekly total with no member on it.
 * TIME. As rows become weekly totals, the time between them (lib/steps/clock.ts visitTime) becomes one too: `time`, in seconds.
 * GONE. The switch off, or the account closed, deletes that member's rows in both tables at once (wipeSteps). What Postgres
 * being away kept is deleted by the sweep (sweepSteps, the scheduler's look): it goes by the state, so no delete is ever lost,
 * and it runs with RN_EVENTS off too once anything was ever stored (the mark file).
 */
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Pool } from "pg";
import { DATA_DIR, loadSeed, loadState, memberForToken, testAccountIds, type State } from "../table";
import { inForceFor } from "../policy/core";
import { recordsNow, stepsKeptFrom } from "../policy/steps";
import { inWorker } from "../worker/role";
import { CAME, RULE_IDS } from "../picks/ids";
import { APPS, VISIT_QUIET_MS, VISIT_RE, cleanStep, weekWord, type Step } from "./spec";
import { STRETCH_MS } from "./clock";
import { DEFAULT_TZ } from "../cadence/core";
import { stepsOn } from "./env";

export const STEPS_FLUSH_MS = 5_000;
export const STEPS_FLUSH_AT = 200;
export const STEPS_WAITING_MAX = 5_000;
export const STEPS_KEEP_DAYS = 180;
export const STEPS_WEEKS_MONTHS = 25;
const SWEEP_MS = 10 * 60_000;
const DAY = 86_400_000;

interface Row extends Step {
  at: number;
  member: string;
  visit: string;
  app: string;
  /** Stored only while the member has no such step on file since then. */
  once?: number;
}
interface Shared {
  queue: Row[];
  timer: ReturnType<typeof setTimeout> | null;
  due: number;
  /** Writes and deletes go one after another: a delete never runs beside a write that could put rows back. */
  lane: Promise<unknown>;
  ready: Promise<Pool> | null;
  url: string;
  saidAt: number;
  sweptAt: number;
  /** What came of suggestions, waiting for the weekly totals: "2027-01-04|sa04:reply" and how many. Nothing else is kept of one. */
  weeks: Map<string, number>;
  /** The whole picks each member was shown since the server started, by company: the rule it came from, and what was counted of it. In memory alone. */
  shown: Map<string, Map<string, { rule: string; told: Set<string> }>>;
  /** Each member's latest visit, as their page named it. */
  visits: Map<string, { id: string; app: string; at: number }>;
  counts: { written: number; refused: number; notAllowed: number; dropped: number; wiped: number };
}
const g = globalThis as { __merlinSteps?: Shared };
const st: Shared = (g.__merlinSteps ??= {
  queue: [], timer: null, due: Infinity, lane: Promise.resolve(), ready: null, url: "", saidAt: 0, sweptAt: 0, weeks: new Map(), shown: new Map(), visits: new Map(),
  counts: { written: 0, refused: 0, notAllowed: 0, dropped: 0, wiped: 0 },
});

/** Counts only. Null while off. */
export const stepsStatus = () => (stepsOn() ? { waiting: st.queue.length, ...st.counts } : null);

/* ---------- the connection ---------- */
const markFile = () => path.join(DATA_DIR, "steps.on");
const MARK = "The steps members take are kept in Postgres (lib/steps/store.ts). While this file is here, Merlin keeps deleting what must go, with RN_EVENTS off too.\n";
/** Rows may be on file: deletes have work to do. */
const everOn = () => !!process.env.DATABASE_URL && !inWorker() && (stepsOn() || existsSync(markFile()));

async function pool(): Promise<Pool> {
  const url = process.env.DATABASE_URL ?? "";
  if (!st.ready || st.url !== url) {
    st.url = url;
    st.ready = (async () => {
      const [{ getStepsPool }, { migrate, STEPS_MIGRATIONS }] = await Promise.all([import("../db/pool"), import("../db/migrate")]);
      const p = await getStepsPool();
      await migrate(p, STEPS_MIGRATIONS);
      // Before the first row: from here on deletes are owed.
      if (!existsSync(markFile())) writeFileSync(markFile(), MARK);
      return p;
    })();
    st.ready.catch(() => (st.ready = null));
  }
  return st.ready;
}
/** The same connection for the admin's reads (lib/steps/read.ts). Only while steps are on. */
export const stepsPool = pool;
function say(what: string, e: unknown) {
  if (Date.now() - st.saidAt < 60_000) return;
  st.saidAt = Date.now();
  const code = (e as { code?: unknown })?.code;
  console.error(`steps: ${what} (${typeof code === "string" ? code : /timeout/i.test(e instanceof Error ? e.message : "") ? "timeout" : "error"})`);
}
function inLane<R>(f: () => Promise<R>): Promise<R> {
  const run = st.lane.then(f, f);
  st.lane = run.catch(() => undefined);
  return run;
}

/* ---------- writing ---------- */

const appOf = (a: string | undefined) => (a && (APPS as readonly string[]).includes(a) ? a : null);
/**
 * A step a member took. Returns at once and never throws: the row waits in memory, and whether it may be stored is asked when
 * it is written. `visit` and `app` come from the page; a step the server finishes takes the member's own visit of the last 30 minutes.
 * `once`: a step counted once since then, whatever restarted in between.
 */
export function noteStep(member: string | null | undefined, raw: unknown, o: { from?: "page" | "server"; visit?: string; app?: string; at?: number; once?: number } = {}): void {
  try {
    if (!member || !stepsOn()) return;
    const step = cleanStep(raw, o.from ?? "server");
    if (!step) return void st.counts.refused++;
    const at = o.at ?? Date.now();
    let v = st.visits.get(member);
    if (o.visit && VISIT_RE.test(o.visit)) {
      if (st.visits.size >= STEPS_WAITING_MAX) st.visits.clear();
      st.visits.set(member, (v = { id: o.visit, app: appOf(o.app) ?? "computer", at }));
    } else if (v && at - v.at > VISIT_QUIET_MS) v = undefined;
    const app = appOf(o.app) ?? v?.app ?? "";
    if (st.queue.length >= STEPS_WAITING_MAX) return void st.counts.dropped++;
    // One that counts once and waits already is that one.
    if (o.once !== undefined && st.queue.some((r) => r.once === o.once && r.member === member && r.name === step.name && JSON.stringify(r.data) === JSON.stringify(step.data))) return;
    st.queue.push({ ...step, at, member, visit: app === "connector" ? "" : (v?.id ?? ""), app, ...(o.once === undefined ? {} : { once: o.once }) });
    flushIn(st.queue.length >= STEPS_FLUSH_AT ? 0 : STEPS_FLUSH_MS);
  } catch {
    /* a step is never worth an error */
  }
}
/** The same for a request that knows only its sign-in cookie. Nobody waits for it. */
export function noteStepFor(token: string | null | undefined, raw: unknown): void {
  if (!token || !stepsOn()) return;
  void memberForToken(token).then((m) => noteStep(m?.id, raw), () => undefined);
}
/** A connection's outcome word, as its callback says it, as a step. */
export const connectStep = (what: string, outcome: string) => ({
  name: "connect",
  data: outcome === "started" ? { what, result: "started" } : outcome === "connected" || outcome === "gmail" ? { what, result: "done" } : { what, result: "failed", why: outcome === "denied" ? "denied" : outcome === "unavailable" || outcome === "off" ? "unavailable" : "refused" },
});
function flushIn(ms: number): void {
  const when = Date.now() + ms;
  if (st.timer && when >= st.due) return;
  if (st.timer) clearTimeout(st.timer);
  st.due = when;
  st.timer = setTimeout(() => void flushSteps(), ms);
  st.timer.unref?.();
}

/** Whether this member's step of `at` may be stored, or kept, by the state as it is now. */
const mayKeep = (s: State, { members, tests }: { members: ReadonlySet<string>; tests: ReadonlySet<string> }, id: string, at: number): boolean =>
  // Someone on file: everyone is recorded from January 1, 2027, so a deleted account's id has to be refused by name.
  members.has(id) && !s.closures?.[id] && !tests.has(id) && recordsNow(s, id, at) && at >= stepsKeptFrom(s, id);
/* ---------- what came of suggestions (Privacy 1.18) ---------- */
/** The version whose words say suggestions are counted. */
export const SUGGESTIONS_SINCE = "1.18";
/** Only once that version holds for them. */
export const countsSuggestions = (s: Pick<State, "grow">, id: string, at: number): boolean => {
  const a = s.grow?.agreed?.[id];
  return inForceFor(SUGGESTIONS_SINCE, a?.how === "join" ? a.v : undefined, at);
};
/** Members whose shown picks are remembered at most, and picks a member. */
export const SHOWN_MEMBERS_MAX = 2_000;
export const SHOWN_PICKS_MAX = 1_000;
/** May what this member does with a suggestion be counted now? */
export async function maySuggest(member: string, at: number): Promise<boolean> {
  const { s, who } = await stateNow();
  return stepsOn() && mayKeep(s, who, member, at) && countsSuggestions(s, member, at);
}
/** Whole picks this member was shown just now, each with its rule. The rule a company was first shown with stays. */
export function rememberShown(member: string, picks: readonly { companyId: string; rule: string }[]): void {
  let mine = st.shown.get(member);
  if (!mine) {
    if (st.shown.size >= SHOWN_MEMBERS_MAX) st.shown.delete(st.shown.keys().next().value!);
    st.shown.set(member, (mine = new Map()));
  }
  for (const p of picks) if (!mine.has(p.companyId) && mine.size < SHOWN_PICKS_MAX) mine.set(p.companyId, { rule: p.rule, told: new Set() });
}
export const hasShown = (member: string): boolean => st.shown.has(member);
/**
 * One more for the week's total of a rule and what came of it, where the company was a whole pick shown to this member. Once a company
 * and outcome. A total has no time, no visit, no member and no company on it, in memory or in Postgres.
 * So the member's own rules are asked here, at the moment of counting, and only here: "Let Merlin record what I do" is on, their own day
 * for 1.18 has come, the account is open and no test. After that nobody can tell whose a count was, so none can be taken out again
 * when the switch goes off or the account closes. Totals go after STEPS_WEEKS_MONTHS like the others.
 */
export async function countSuggestion(member: string, companyId: string, result: (typeof CAME)[number], at: number): Promise<void> {
  if (!(await maySuggest(member, at))) return;
  const p = st.shown.get(member)?.get(companyId);
  if (!p || p.told.has(result) || !(RULE_IDS as readonly string[]).includes(p.rule) || !CAME.includes(result)) return;
  p.told.add(result);
  const k = `${weekOf(at)}|${p.rule}:${result}`;
  st.weeks.set(k, (st.weeks.get(k) ?? 0) + 1);
}
/** The Monday of a day's week (UTC), as Postgres's date_trunc has it. */
const weekOf = (at: number): string => new Date((Math.floor((at / DAY - 4) / 7) * 7 + 4) * DAY).toISOString().slice(0, 10);
/** The waiting counts into the weekly totals, all at once. The scheduler's look alone writes them, so when it was written says nothing of when it happened. */
async function writeWeeks(p: Pool): Promise<void> {
  if (!st.weeks.size) return;
  const took = [...st.weeks];
  st.weeks.clear();
  if (!stepsOn()) return;
  try {
    await p.query(
      `INSERT INTO step_weeks (member, week, name, place, word, n) SELECT '', w::date, 'suggestion', '', d, n FROM unnest($1::text[], $2::text[], $3::int[]) AS t(w, d, n)
       ON CONFLICT (member, week, name, place, word) DO UPDATE SET n = step_weeks.n + excluded.n`,
      [took.map(([k]) => k.split("|")[0]), took.map(([k]) => k.split("|")[1]), took.map(([, n]) => n)],
    );
  } catch (e) {
    for (const [k, n] of took) st.weeks.set(k, (st.weeks.get(k) ?? 0) + n);
    throw e;
  }
}

const stateNow = async () => {
  const [s, seed] = await Promise.all([loadState(), loadSeed()]);
  return { s, who: { members: new Set([...seed.members, ...s.members].map((m) => m.id)), tests: testAccountIds(seed.members, s) } };
};

let release = "";
const releaseNow = () => (release ||= (process.env.RAILWAY_GIT_COMMIT_SHA ?? "").replace(/[^0-9a-f]/g, "").slice(0, 7) || "local");

/** Write what waits. Never throws. */
export function flushSteps(): Promise<void> {
  if (st.timer) clearTimeout(st.timer);
  st.timer = null;
  st.due = Infinity;
  return inLane(async () => {
    while (st.queue.length) {
      const took = st.queue.splice(0, 500);
      let n = took.length;
      try {
        if (!stepsOn()) {
          st.counts.dropped += n;
          continue;
        }
        const p = await pool();
        // Asked last, right before the write: nothing from before their day, and nothing after the switch went off.
        const { s, who } = await stateNow();
        const rows = took.filter((r) => mayKeep(s, who, r.member, r.at));
        st.counts.notAllowed += took.length - rows.length;
        n = rows.length;
        if (!n) continue;
        const put = await p.query(
          `INSERT INTO steps (at, member, visit, name, place, app, release, word, data)
           SELECT to_timestamp(a / 1000.0), m, v, n, p, d, $9, w, j::jsonb
           FROM unnest($1::float8[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $10::float8[]) AS t(a, m, v, n, p, d, w, j, o)
           WHERE o IS NULL OR NOT EXISTS (SELECT 1 FROM steps x WHERE x.member = m AND x.name = n AND x.data = j::jsonb AND x.at >= to_timestamp(o / 1000.0))`,
          [rows.map((r) => r.at), rows.map((r) => r.member), rows.map((r) => r.visit), rows.map((r) => r.name), rows.map((r) => r.place), rows.map((r) => r.app), rows.map(weekWord), rows.map((r) => JSON.stringify(r.data)), releaseNow(), rows.map((r) => r.once ?? null)],
        );
        st.counts.written += put.rowCount ?? n;
      } catch (e) {
        st.counts.dropped += n;
        say("Postgres did not take the last steps; they are dropped", e);
      }
    }
  });
}

/* ---------- deleting ---------- */

/**
 * Delete everything recorded about a member, weekly totals included, now. True when it is gone. False: Postgres did not
 * answer, and the sweep deletes it.
 */
export async function wipeSteps(member: string): Promise<boolean> {
  st.queue = st.queue.filter((r) => r.member !== member);
  st.visits.delete(member);
  st.shown.delete(member);
  if (!everOn()) return true;
  return inLane(async () => {
    try {
      const r = await (await pool()).query<{ n: string }>(
        "WITH a AS (DELETE FROM steps WHERE member = $1 RETURNING 1), b AS (DELETE FROM step_weeks WHERE member = $1 RETURNING 1) SELECT (SELECT count(*) FROM a) + (SELECT count(*) FROM b) AS n",
        [member],
      );
      st.counts.wiped += Number(r.rows[0]?.n ?? 0);
      return true;
    } catch (e) {
      // The next look of the scheduler, not the one in 10 minutes.
      st.sweptAt = 0;
      say("a member's steps are still to be deleted; the next look does it", e);
      return false;
    }
  });
}

/** The delete, waited for at most `ms`: it goes on by itself after that, and the answer to the member never hangs on Postgres. */
export const wipeStepsSoon = (member: string, ms = 3_000): Promise<boolean> =>
  Promise.race([wipeSteps(member), new Promise<boolean>((r) => void setTimeout(() => r(false), ms).unref?.())]);

/**
 * The scheduler's look: every member with rows is asked about again, and what may not be kept goes; then steps past their time
 * become weekly totals, and totals past theirs go. At most every 10 minutes, sooner after a delete that failed. Never throws.
 */
export async function sweepSteps(nowMs = Date.now(), everyMs = SWEEP_MS): Promise<void> {
  if (!everOn() || nowMs - st.sweptAt < everyMs) return;
  await inLane(async () => {
    try {
      const p = await pool();
      await writeWeeks(p);
      // The counts of suggestions are nobody's: they have no member to ask about.
      const ids = (await p.query<{ member: string }>("SELECT DISTINCT member FROM steps UNION SELECT DISTINCT member FROM step_weeks")).rows.map((r) => r.member).filter(Boolean);
      const { s, who } = await stateNow();
      const gone = ids.filter((id) => !mayKeep(s, who, id, nowMs));
      if (gone.length) await p.query("WITH a AS (DELETE FROM step_weeks WHERE member = ANY($1)) DELETE FROM steps WHERE member = ANY($1)", [gone]);
      // Turned back on since: what was there when it went off was to be deleted then.
      const back = ids.filter((id) => !gone.includes(id) && stepsKeptFrom(s, id) > 0);
      if (back.length)
        await p.query(
          `WITH k AS (SELECT m, to_timestamp(f / 1000.0) AS since FROM unnest($1::text[], $2::float8[]) AS t(m, f)),
                a AS (DELETE FROM step_weeks w USING k WHERE w.member = k.m AND w.week < k.since)
           DELETE FROM steps USING k WHERE steps.member = k.m AND steps.at < k.since`,
          [back, back.map((id) => stepsKeptFrom(s, id))],
        );
      // One statement: a step is a row or part of a total, never both and never neither.
      await p.query(
        // A row takes the stretch to the next one with it, that one kept or not: no stretch is counted twice or lost.
        `WITH old AS (DELETE FROM steps WHERE at < to_timestamp($1 / 1000.0) RETURNING at, member, name, place, word),
         g AS (SELECT member, at, lead(at) OVER w - at AS gap, lead(name) OVER w AS nxt FROM steps
           WHERE app <> 'connector' AND at < to_timestamp($1 / 1000.0) + ${VISIT_QUIET_MS} * interval '1 millisecond' WINDOW w AS (PARTITION BY member ORDER BY at, id)),
         spent AS (SELECT member, date_trunc('week', at AT TIME ZONE '${DEFAULT_TZ}')::date AS week, round(extract(epoch FROM sum(least(gap, ${STRETCH_MS} * interval '1 millisecond'))))::int AS n
           FROM g WHERE at < to_timestamp($1 / 1000.0) AND nxt <> 'session_start' AND gap <= ${VISIT_QUIET_MS} * interval '1 millisecond' GROUP BY 1, 2)
         INSERT INTO step_weeks (member, week, name, place, word, n)
         SELECT member, date_trunc('week', at AT TIME ZONE 'UTC')::date, name, place, word, count(*) FROM old GROUP BY 1, 2, 3, 4, 5
         UNION ALL SELECT member, week, 'time', '', 'seconds', n FROM spent WHERE n > 0
         ON CONFLICT (member, week, name, place, word) DO UPDATE SET n = step_weeks.n + excluded.n`,
        [nowMs - STEPS_KEEP_DAYS * DAY],
      );
      await p.query("DELETE FROM step_weeks WHERE week < (to_timestamp($1 / 1000.0) - make_interval(months => $2))::date", [nowMs, STEPS_WEEKS_MONTHS]);
      st.sweptAt = nowMs;
    } catch (e) {
      say("the clean-up waits for Postgres", e);
    }
  });
}
