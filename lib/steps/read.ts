/**
 * What admins read of the steps members take (lib/steps/store.ts writes them): one person's visits, and the Product page's
 * numbers and problems (app/post/admin3, RN_ADMIN3). Read only.
 *
 * WHO. Every read asks again, from the state as it is now, whose steps may be seen: the same question the writer asks
 * (recordsNow), no closed, test or team account, and nothing from before they turned recording back on. Someone who turned it
 * off is in no list and no number at once, whether their rows are deleted yet or not.
 * WHAT. The fixed words of lib/steps/spec.ts alone: there is no contact, note, message, search word or company in a row.
 * WHEN. Off (no RN_EVENTS) or nothing recorded yet: stepsSince is null, and the pages show nothing about steps at all.
 *
 * Postgres does the counting; a slow or dead one makes these fail alone, and every other admin page stands.
 */
import { PLAN_STEPS, firstReplyOn } from "../firstReplyWords";
import { DEFAULT_TZ } from "../cadence/core";
import { stepsKeptFrom } from "../policy/steps";
import { namedStepsOk } from "../adminPromise";
import { ActionError, isCommittedState, loadSeed, loadState, testAccountIds, tableInternals as T, type Seed, type State } from "../table";
import { PROBLEM_WEEKS, STRETCH_MS, dayKey, dayStart, lastVisitAt, mondayKey, monthStart, stepsFrom, withSeen, type Span, type Spent } from "./clock";
import { VISIT_QUIET_MS } from "./spec";
import { stepsOn } from "./env";
import { stepsPool } from "./store";
import { FEATURES, JUST_OPENED, problemWords, type Problem, type Product, type StepRow, type Visit } from "./words";

const DAY = 86_400_000;
/** A person's latest steps read for their visits. */
const ROWS_MAX = 3_000;
const SETUP_LEFT_MS = DAY;

/** Whose steps may be seen now, by member id: from when. */
function whoNow(seed: Pick<Seed, "members">, s: State, nowMs: number): Map<string, number> {
  const tests = testAccountIds(seed.members, s);
  const out = new Map<string, number>();
  for (const { id } of [...seed.members, ...s.members]) if (!tests.has(id) && !s.closures?.[id] && namedStepsOk(s, id, nowMs)) out.set(id, stepsKeptFrom(s, id));
  return out;
}
const now0 = async () => {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  return { seed, s };
};
/** The rows of these people from `since` on (each from their own day at the earliest), as `r`. Suggestions are never read by person: suggestionCounts alone. $1 ids, $2 from when, in ms. */
const MINE = `r AS (SELECT s.* FROM steps s JOIN unnest($1::text[], $2::float8[]) AS k(m, f) ON s.member = k.m AND s.at >= to_timestamp(k.f / 1000.0) WHERE s.name <> 'suggestion')`;
const args = (who: Map<string, number>, since: number): [string[], number[]] => [[...who.keys()], [...who.values()].map((f) => Math.max(f, since))];
/** problemOf (words.ts), in SQL. scripts/test-admin-steps.mts holds the two together. */
export const problemSql = (r = "r") => `CASE
  WHEN ${r}.name = 'connect' AND ${r}.data->>'result' = 'failed' THEN 'connect:' || (${r}.data->>'what')
  WHEN ${r}.name = 'did' AND ${r}.data->>'ok' = 'false' THEN 'did:' || (${r}.data->>'action')
  WHEN ${r}.name = 'search' AND ${r}.data->>'found' = 'none' THEN 'search'
  WHEN ${r}.name = 'error_shown' AND ${r}.data->>'code' <> 'offline' THEN 'error:' || (${r}.data->>'code')
  WHEN ${r}.name = 'press_twice' THEN 'press:' || ${r}.place
  WHEN ${r}.name = 'form_left' THEN 'form:' || ${r}.place
  WHEN ${r}.name = 'slow' THEN 'slow:' || ${r}.place END`;
const iso = (d: unknown) => new Date(d as string | Date).toISOString();

/* ---------- is there anything ---------- */

let since: { at: number; v: string | null } | null = null;
/** The first step on file that may be seen, or null: off, none yet, or Postgres is away. Never waits long, never throws. */
export async function stepsSince(nowMs = Date.now()): Promise<string | null> {
  if (!stepsOn()) return null;
  if (since && nowMs >= since.at && nowMs - since.at < 60_000) return since.v;
  const ask = (async () => {
    const { seed, s } = await now0();
    const who = whoNow(seed, s, nowMs);
    if (!who.size) return null;
    const r = await (await stepsPool()).query(`WITH ${MINE} SELECT min(at) AS at FROM r`, args(who, 0));
    return r.rows[0]?.at ? iso(r.rows[0].at) : null;
  })();
  const v = await Promise.race([ask.catch(() => undefined), new Promise<undefined>((r) => void setTimeout(() => r(undefined), 1_500).unref?.())]);
  if (v === undefined) return since?.v ?? null;
  // "None yet" is asked again each time: the first step should show at once.
  since = v ? { at: nowMs, v } : null;
  return v;
}

/* ---------- one person ---------- */

/**
 * When the newest visit of each of these people started, and when anything was last recorded: as visitsFrom splits them, in SQL.
 * scripts/test-admin-steps.mts holds the two together.
 */
async function spansOf(who: Map<string, number>): Promise<Map<string, Span>> {
  if (!who.size) return new Map();
  const r = await (await stepsPool()).query(
    `WITH l AS (SELECT k.m, k.f, x.at FROM unnest($1::text[], $2::float8[]) AS k(m, f)
       CROSS JOIN LATERAL (SELECT at FROM steps s WHERE s.member = k.m AND s.at >= to_timestamp(k.f / 1000.0) ORDER BY at DESC LIMIT 1) x),
     w AS (SELECT s.member, s.at, s.visit, s.app FROM l JOIN steps s ON s.member = l.m AND s.at >= greatest(to_timestamp(l.f / 1000.0), l.at - interval '1 day')),
     v AS (SELECT member, min(at) AS at FROM w WHERE visit <> '' GROUP BY member, visit
       UNION ALL SELECT member, at FROM (SELECT member, at, lag(at) OVER (PARTITION BY member, app ORDER BY at) AS p FROM w WHERE visit = '') q WHERE p IS NULL OR at - p > $3 * interval '1 millisecond')
     SELECT v.member, max(v.at) AS f, max(l.at) AS t FROM v JOIN l ON l.m = v.member GROUP BY 1`,
    [[...who.keys()], [...who.values()], VISIT_QUIET_MS],
  );
  return new Map(r.rows.map((x) => [x.member as string, { from: +new Date(x.f), to: +new Date(x.t) }]));
}
/** The newest recorded visit of everyone whose steps may be seen. Never waits long, never throws: without it, "last seen" stands alone. */
export async function newestVisits(nowMs = Date.now()): Promise<Map<string, Span>> {
  if (!stepsOn()) return new Map();
  const ask = (async () => { const { seed, s } = await now0(); return spansOf(whoNow(seed, s, nowMs)); })();
  return Promise.race([ask.catch(() => new Map<string, Span>()), new Promise<Map<string, Span>>((r) => void setTimeout(() => r(new Map()), 1_500).unref?.())]);
}
/** Rows, oldest first, as visits, newest first. Steps with no visit of their own go together until 30 quiet minutes. */
export function visitsFrom(rows: (StepRow & { visit: string; app: string })[]): Visit[] {
  const open = new Map<string, Visit>();
  const out: Visit[] = [];
  for (const { visit, app, ...r } of rows) {
    const k = visit || `-${app}`;
    let v = open.get(k);
    if (!v || (!visit && Date.parse(r.at) - Date.parse(v.to) > VISIT_QUIET_MS)) {
      v = { id: visit || String(Date.parse(r.at)), from: r.at, to: r.at, app, via: null, rows: [] };
      open.set(k, v);
      out.push(v);
    }
    if (r.name === "session_start" && !v.via) v.via = String(r.data.via);
    if (!v.app) v.app = app;
    v.to = r.at;
    v.rows.push(r);
  }
  return out.sort((a, b) => b.from.localeCompare(a.from));
}
/** visitTime (clock.ts), in SQL, over the rows of `r`: each visit's start and its ms. Two tabs at once are one stretch, never two. */
const timeSql = `g AS (SELECT member, id, at, name, at - lag(at) OVER (PARTITION BY member ORDER BY at, id) AS gap FROM r WHERE app <> 'connector'),
  b AS (SELECT member, id, at, gap, (name = 'session_start' OR gap IS NULL OR gap > ${VISIT_QUIET_MS} * interval '1 millisecond')::int AS fresh FROM g),
  c AS (SELECT member, at, gap, fresh, sum(fresh) OVER (PARTITION BY member ORDER BY at, id ROWS UNBOUNDED PRECEDING) AS n FROM b),
  t AS (SELECT member, min(at) AS at, coalesce(extract(epoch FROM sum(least(gap, ${STRETCH_MS} * interval '1 millisecond')) FILTER (WHERE fresh = 0)) * 1000, 0) AS ms FROM c GROUP BY member, n)`;
const ms = (x: unknown) => (x === null ? null : Math.round(Number(x)));
/** Everyone's time today, this week and this month, by the day each visit started. */
async function spentBy(who: Map<string, number>, nowMs: number): Promise<Map<string, Spent>> {
  if (!who.size) return new Map();
  const from = [dayStart(dayKey(nowMs)), dayStart(mondayKey(nowMs)), monthStart(nowMs)];
  // A visit that ran past midnight belongs to the day before: read from half a day earlier, count from the day itself.
  const r = await (await stepsPool()).query(
    `WITH ${MINE}, ${timeSql} SELECT member, sum(ms) FILTER (WHERE at >= to_timestamp($3 / 1000.0)) AS today, sum(ms) FILTER (WHERE at >= to_timestamp($4 / 1000.0)) AS week, sum(ms) FILTER (WHERE at >= to_timestamp($5 / 1000.0)) AS month FROM t GROUP BY 1`,
    [...args(who, Math.min(...from) - DAY / 2), ...from],
  );
  return new Map(r.rows.map((x) => [x.member as string, { today: ms(x.today), week: ms(x.week), month: ms(x.month) }]));
}
/** One person's time: those three, and all of it since the first step on file, the weekly totals of older ones included. */
export interface TimeIn extends Spent { all: number | null; since: string | null }
export async function timeFor(pub: string, nowMs = Date.now()): Promise<TimeIn | null> {
  if (!stepsOn()) return null;
  const { seed, s } = await now0();
  const who = whoNow(seed, s, nowMs);
  const id = [...who.keys()].find((x) => T.pubId(x) === pub);
  if (!id) return null;
  const one = new Map([[id, who.get(id)!]]);
  // The pool first: a wait inside the list below would leave the other question's failure with nobody to hear it.
  const pool = await stepsPool();
  const [near, all] = await Promise.all([
    spentBy(one, nowMs),
    pool.query(
      `WITH ${MINE}, ${timeSql}, w AS (SELECT sum(n) * 1000.0 AS ms, min(week) AS at FROM step_weeks WHERE member = ANY($1) AND name = 'time' AND week >= to_timestamp($2[1] / 1000.0))
       SELECT (SELECT coalesce(sum(ms), 0) FROM t) + (SELECT coalesce(ms, 0) FROM w) AS ms, least((SELECT min(at) FROM r), (SELECT at FROM w)::timestamptz) AS at`,
      args(one, 0),
    ),
  ]);
  const x = all.rows[0];
  return { ...(near.get(id) ?? { today: null, week: null, month: null }), all: Math.round(+x.ms) || null, since: x.at ? iso(x.at) : null };
}
/** One person's visits, by public id. Empty while their steps may not be seen: the page then says nothing about visits. */
export async function visitsFor(pub: string, nowMs = Date.now()): Promise<Visit[]> {
  if (!stepsOn()) return [];
  const { seed, s } = await now0();
  const who = whoNow(seed, s, nowMs);
  const id = [...who.keys()].find((x) => T.pubId(x) === pub);
  if (!id) return [];
  const r = await (await stepsPool()).query(
    "SELECT at, visit, name, place, app, data FROM steps WHERE member = $1 AND name <> 'suggestion' AND at >= to_timestamp($2 / 1000.0) ORDER BY at DESC, id DESC LIMIT $3",
    [id, who.get(id)!, ROWS_MAX],
  );
  const v = visitsFrom(r.rows.reverse().map((x) => ({ at: iso(x.at), visit: x.visit, name: x.name, place: x.place, app: x.app, data: x.data })));
  // The oldest one read may be cut at its start.
  return withSeen(r.rows.length === ROWS_MAX && v.length > 1 ? v.slice(0, -1) : v, s.seen[id]);
}

/* ---------- the product ---------- */

const kept = new WeakMap<State, { at: number; p: Promise<Product> }>();
/** Kept a minute for the state it was read by, so a switch turned off is answered at once. */
export async function productFor(nowMs = Date.now()): Promise<Product> {
  const { seed, s } = await now0();
  const hit = isCommittedState(s) ? kept.get(s) : undefined;
  if (hit && nowMs >= hit.at && nowMs - hit.at < 60_000) return hit.p;
  const p = readProduct(seed, s, nowMs);
  if (isCommittedState(s)) {
    kept.set(s, { at: nowMs, p });
    p.catch(() => kept.get(s)?.p === p && kept.delete(s));
  }
  return p;
}
async function readProduct(seed: Seed, s: State, nowMs: number): Promise<Product> {
  const who = whoNow(seed, s, nowMs);
  const tests = testAccountIds(seed.members, s);
  const all = new Set([...seed.members.filter((m) => s.seen[m.id]), ...s.members].map((m) => m.id).filter((id) => !tests.has(id) && !s.closures?.[id])).size;
  const fixes = s.stepFixes ?? {};
  const out: Product = { since: null, of: { recorded: 0, all }, time: { today: null, week: null, month: null, who: [] }, features: FEATURES.map((f) => ({ key: f.key, found: [], tried: [], again: [] })), opened: [], problems: [], aside: [], trust: [], fixed: Object.entries(fixes).map(([key, at]) => ({ key, at })) };
  if (!stepsOn() || !who.size) return out;
  const p = await stepsPool();
  const a = args(who, stepsFrom(nowMs));
  const pub = (id: string) => T.pubId(id);

  const first = (await p.query(`WITH ${MINE} SELECT min(at) AS at, count(DISTINCT member) AS n FROM r`, a)).rows[0];
  if (!first?.at) return out;
  out.since = iso(first.at);
  out.of.recorded = Number(first.n);

  const spent = await spentBy(who, nowMs);
  const sum = (k: keyof Spent) => [...spent.values()].reduce<number | null>((n, x) => (x[k] === null ? n : (n ?? 0) + x[k]), null);
  out.time = { today: sum("today"), week: sum("week"), month: sum("month"), who: [...spent].filter((x) => x[1].week).map(([m, x]) => ({ id: pub(m), ms: x.week! })).sort((x, y) => y.ms - x.ms) };

  const map: [string, string][] = [
    ...FEATURES.flatMap((f) => [...f.pages.map((w): [string, string] => [f.key, `page_${w}`]), ...f.does.map((w): [string, string] => [f.key, w])]),
    ...JUST_OPENED.map((w): [string, string] => [`only_${w}`, `page_${w}`]),
    ...(["report_fact", "fix_fact"] as const).map((w): [string, string] => [`trust_${w}`, w]),
  ];
  const used = await p.query(
    `WITH ${MINE}, w AS (SELECT member, (at AT TIME ZONE '${DEFAULT_TZ}')::date AS d, CASE
        WHEN name = 'page' THEN 'page_' || place
        WHEN name = 'did' AND data->>'ok' = 'true' THEN data->>'action'
        WHEN name = 'set_aside' THEN 'aside_' || (data->>'from')
        WHEN name = 'connect' AND data->>'result' = 'done' THEN 'connect_' || (data->>'what') END AS word FROM r)
     SELECT f.k, w.member, count(DISTINCT w.d) FILTER (WHERE w.word NOT LIKE 'page\\_%') AS days
     FROM w JOIN unnest($3::text[], $4::text[]) AS f(k, word) ON f.word = w.word GROUP BY 1, 2 ORDER BY 2`,
    [...a, map.map((x) => x[0]), map.map((x) => x[1])],
  );
  const f = new Map(out.features.map((x) => [x.key, x]));
  const opened = new Map<string, string[]>();
  const trust = new Map<string, string[]>();
  for (const x of used.rows) {
    const id = pub(x.member);
    const n = Number(x.days);
    const at = f.get(x.k);
    if (at) {
      at.found.push(id);
      if (n > 0) at.tried.push(id);
      if (n > 1) at.again.push(id);
    } else {
      const m = x.k.startsWith("only_") ? opened : trust;
      const w = x.k.replace(/^(only|trust)_/, "");
      m.set(w, [...(m.get(w) ?? []), id]);
    }
  }
  out.features.sort((x, y) => y.again.length - x.again.length || y.tried.length - x.tried.length || y.found.length - x.found.length);
  out.opened = [...opened].map(([place, ids]) => ({ place, who: ids })).sort((x, y) => y.who.length - x.who.length);
  out.trust = (["report_fact", "fix_fact"] as const).flatMap((key) => (trust.has(key) ? [{ key, who: trust.get(key)! }] : []));

  const bad = await p.query(
    `WITH ${MINE}, b AS (SELECT member, at, ${problemSql()} AS key FROM r)
     SELECT b.key, b.member, count(*) AS n, max(b.at) AS last FROM b LEFT JOIN unnest($3::text[], $4::float8[]) AS x(key, at) ON x.key = b.key
     WHERE b.key IS NOT NULL AND (x.at IS NULL OR b.at > to_timestamp(x.at / 1000.0)) GROUP BY 1, 2`,
    [...a, Object.keys(fixes), Object.values(fixes).map((x) => Date.parse(x))],
  );
  const by = new Map<string, Product["problems"][number]>();
  const tell = (key: string, member: string, n: number) => {
    const x = by.get(key) ?? { key, who: [], times: 0, back: fixes[key] ?? null };
    x.who.push(pub(member));
    x.times += n;
    by.set(key, x);
  };
  for (const x of bad.rows) tell(x.key, x.member, Number(x.n));
  for (const x of await setupLeft(s, a, nowMs)) if (!fixes.setup || x.at > Date.parse(fixes.setup)) tell("setup", x.member, 1);
  out.problems = [...by.values()].sort((x, y) => y.who.length - x.who.length || y.times - x.times || x.key.localeCompare(y.key));
  // Marked fixed and not seen since: listed apart, to undo.
  out.fixed = out.fixed.filter((x) => !by.has(x.key));

  const aside = await p.query(`WITH ${MINE} SELECT data->>'reason' AS reason, count(DISTINCT member) AS n FROM r WHERE name = 'set_aside' AND data ? 'reason' GROUP BY 1 ORDER BY 2 DESC, 1`, a);
  out.aside = aside.rows.map((x) => ({ reason: x.reason, n: Number(x.n) }));
  // Your first reply: the people who reached each step. Someone who got a reply counts at every step the pipeline showed before it.
  if (firstReplyOn()) {
    const plan = await p.query(`WITH ${MINE} SELECT data->>'step' AS step, count(DISTINCT member) AS n FROM r WHERE name = 'first_reply' GROUP BY 1`, a);
    const reached = new Map(plan.rows.map((x) => [x.step as string, Number(x.n)]));
    if (reached.size) out.plan = PLAN_STEPS.map((step) => ({ step, n: reached.get(step) ?? 0 }));
  }
  return out;
}
/** Who started set-up and stopped over a day ago without finishing it: their last set-up step. */
async function setupLeft(s: State, a: [string[], number[]], nowMs: number): Promise<{ member: string; at: number; visit: string; step: string; app: string; release: string }[]> {
  const r = await (await stepsPool()).query(`WITH ${MINE} SELECT DISTINCT ON (member) member, at, visit, app, release, data->>'step' AS step FROM r WHERE name = 'setup' ORDER BY member, at DESC, id DESC`, a);
  return r.rows
    .map((x) => ({ member: x.member as string, at: +new Date(x.at), visit: x.visit as string, step: x.step as string, app: x.app as string, release: x.release as string }))
    .filter((x) => !s.profiles[x.member]?.onboarded && x.step !== "done" && x.step !== "later" && nowMs - x.at > SETUP_LEFT_MS);
}

/** A key the pages may ask about: one the list can hold, nothing else. */
export const isProblemKey = (k: unknown): k is string => typeof k === "string" && /^(setup|search|(connect|did|error|press|form|slow):[a-z0-9_]{0,24})$/.test(k) && !!problemWords(k);
/** One problem: how often, who, what they did after it, where and why. */
export async function problemFor(key: unknown, nowMs = Date.now()): Promise<Problem> {
  if (!isProblemKey(key) || !stepsOn()) throw new ActionError("That problem isn't in the list anymore.");
  const { seed, s } = await now0();
  const who = whoNow(seed, s, nowMs);
  const from = stepsFrom(nowMs);
  const a = args(who, from);
  const p = await stepsPool();
  type Hit = { member: string; at: number; visit: string; place: string; app: string; release: string; why: string | null };
  const hits: Hit[] =
    key === "setup"
      ? (await setupLeft(s, a, nowMs)).map((x) => ({ ...x, place: "setup", why: null }))
      : (await p.query(`WITH ${MINE} SELECT member, at, visit, place, app, release, data->>'why' AS why FROM r WHERE ${problemSql()} = $3 ORDER BY at DESC LIMIT 5000`, [...a, key])).rows.map((x) => ({ ...x, at: +new Date(x.at) }));
  const last = new Map<string, Hit & { n: number }>();
  for (const h of hits) {
    const x = last.get(h.member);
    if (x) x.n++;
    else last.set(h.member, { ...h, n: 1 });
  }
  // What came after each person's last time: the same thing again, or done, or anything more than a look at a page (visitWords says "then left" by the same rule).
  const [kind, word = ""] = key.split(":");
  const same = kind === "connect" ? "r.name = 'connect' AND r.data->>'what' = $5" : kind === "did" ? "r.name = 'did' AND r.data->>'action' = $5" : kind === "search" ? "r.name = 'search' AND $5 = ''" : "false AND $5 = ''";
  const done = kind === "connect" ? "r.data->>'result' = 'done'" : kind === "did" ? "r.data->>'ok' = 'true'" : kind === "search" ? "r.data->>'found' <> 'none'" : "false";
  const L = [...last.values()];
  const after = L.length
    ? (
        await p.query(
          `WITH ${MINE}, l AS (SELECT * FROM unnest($3::text[], $4::float8[], $6::text[]) AS t(m, a, v))
           SELECT l.m, bool_or(${same} AND ${done}) AS through, bool_or(${same} AND r.visit = l.v) AS again, bool_or(r.visit = l.v AND r.name NOT IN ('session_start', 'page')) AS went
           FROM l JOIN r ON r.member = l.m AND r.at > to_timestamp(l.a / 1000.0) + interval '1 millisecond' GROUP BY 1`,
          [...a, L.map((x) => x.member), L.map((x) => x.at), word, L.map((x) => x.visit)],
        )
      ).rows
    : [];
  // Back: a visit that began after the last time, by the same rule as "Last visit".
  const spans = await spansOf(new Map(L.map((x) => [x.member, who.get(x.member)!])));
  const back = (x: Hit) => Date.parse(lastVisitAt(s.seen[x.member], spans.get(x.member)) ?? "") > x.at;
  const next = new Map(after.map((x) => [x.m as string, x]));
  const tally = <K extends string>(f: (h: Hit) => string | null, k: K) => {
    const m = new Map<string, number>();
    for (const h of hits) { const w = f(h); if (w !== null) m.set(w, (m.get(w) ?? 0) + 1); }
    return [...m].sort((x, y) => y[1] - x[1]).map(([w, n]) => ({ [k]: w, n })) as ({ [x in K]: string } & { n: number })[];
  };
  return {
    key,
    since: new Date(hits.length ? Math.min(...hits.map((h) => h.at)) : from).toISOString(),
    times: hits.length,
    who: L.map((x) => { const n = next.get(x.member); return { id: T.pubId(x.member), n: x.n, last: new Date(x.at).toISOString(), visit: x.visit, next: n?.through ? "through" as const : n?.again ? "again" as const : n?.went ? "on" as const : "left" as const, back: back(x) }; }),
    weeks: Array.from({ length: PROBLEM_WEEKS }, (_, i) => PROBLEM_WEEKS - 1 - i).map((i) => ({ week: mondayKey(nowMs, i), n: hits.filter((h) => h.at >= dayStart(mondayKey(nowMs, i)) && (!i || h.at < dayStart(mondayKey(nowMs, i - 1)))).length })),
    places: tally((h) => h.place, "place"),
    whys: tally((h) => h.why, "why"),
    apps: tally((h) => h.app, "app"),
    releases: tally((h) => h.release, "release").map((x) => x.release).slice(0, 5),
    fixedAt: s.stepFixes?.[key] ?? null,
  };
}
/** Mark a problem fixed, or not: it leaves the list, and comes back if it happens again. The caller checked who asks. */
export async function setFixed(key: unknown, fixed: boolean, nowMs = Date.now()): Promise<void> {
  if (!isProblemKey(key)) throw new ActionError("That problem isn't in the list anymore.");
  await T.mutate((s) => {
    if (fixed) (s.stepFixes ??= {})[key] = new Date(nowMs).toISOString();
    else if (s.stepFixes?.[key]) {
      delete s.stepFixes[key];
      if (!Object.keys(s.stepFixes).length) delete s.stepFixes;
    }
  });
}

/* ---------- what came of suggestions ---------- */

/** A count fewer people than this make is not shown. */
export const SUGGESTION_PEOPLE = 20;
/** By rule and what came of it ("sa01", "reply"), rows and weekly totals together: counts, never whose. */
export async function suggestionCounts(nowMs = Date.now()): Promise<{ rule: string; result: string; n: number }[]> {
  if (!stepsOn()) return [];
  const { seed, s } = await now0();
  const who = whoNow(seed, s, nowMs);
  const r = await (await stepsPool()).query(
    `WITH k AS (SELECT m, to_timestamp(f / 1000.0) AS f FROM unnest($1::text[], $2::float8[]) AS t(m, f)),
     x AS (SELECT s.member, s.word, 1 AS n FROM steps s JOIN k ON k.m = s.member AND s.at >= k.f WHERE s.name = 'suggestion'
       UNION ALL SELECT w.member, w.word, w.n FROM step_weeks w JOIN k ON k.m = w.member AND w.week >= k.f WHERE w.name = 'suggestion')
     SELECT word, sum(n)::int AS n FROM x GROUP BY word HAVING count(DISTINCT member) >= $3 ORDER BY 2 DESC, 1`,
    [...args(who, 0), SUGGESTION_PEOPLE],
  );
  return r.rows.map((x) => { const [rule, result] = String(x.word).split(":"); return { rule, result, n: Number(x.n) }; });
}
