/**
 * What others are told: "Fernhill Data looked at 3 or more other CFOs". Worked out once a day, at the scheduler's first look or the
 * day's first page, and saved (visitor_pool): the company, a function or "all", and the last day it shows. Whom it looked at is in no row.
 *
 * SAME DAY. Nothing a member does moves the list before tomorrow: a profile linked, turned on or off, a win, a seat added, an account
 *   closed. What is saved shows until its day, whoever has gone since. Only "Wrong company?" works at once: it is a correction.
 * FLOOR. A list needs POOL_FLOOR other members with a place that counts (core.ts). It is asked when a company is saved: with too few
 *   left later, nothing new is added, and what is there shows until its day.
 * REVENUENOMAD.COM. As a website it is an admin's own (store.ts addWebsite), and whoever reads profiles there opens it too: its days are left out,
 *   so nobody's 3 people, floor or day of a reader (READER_DAILY) moves. An admin is never one of those either (realAccount).
 * WORKS THERE. While a member works at a company, no other fractional of that function is told that it looked.
 */
import { loadSeed, loadState, tableInternals, type Seed, type State } from "../table";
import { ranksNow } from "../seatNow";
import { ALL, POOL_DAYS, RN_HOST, SITE_SETTLE_DAYS, dayOf, dueOf, isDue, listOf, type DayRow, type Due } from "./core";
import { flushVisitors, fnOf, inLane, memberFirms, realAccount, sees, visitorsPool } from "./store";

/** The members with a place that counts, by function and over ALL, as counts of the day (visitor_counts). They are there once the day's list is made. */
const LINKED = "linked:";

/**
 * Which of these companies members work at now, and in which functions ("": not on file). A seat with no dates counts: its holder may still be there.
 * `seats`: only what Merlin has on file. A win in a private pipeline, a case or a seat nobody confirmed never empties another member's own page.
 */
export function workedAt(seed: Seed, s: State, ids: ReadonlySet<string>, but: string | null = null, seats = false): Map<string, Set<string>> {
  const T = tableInternals;
  const g = T.graph(seed, s);
  const out = new Map<string, Set<string>>();
  const put = (id: string, fn: string) => (out.get(id) ?? out.set(id, new Set()).get(id)!).add(fn);
  const waits = new Set(seats ? (s.pendingSeats ?? []).map((x) => x.engagementId) : []);
  if (ids.size)
    for (const m of T.memberIndex(seed, s).byId.values()) {
      if (m.id === but || !sees(seed, s, m.id)) continue;
      const held = T.memberSeatIds(g, s, m.id).flatMap((x) => g.engagements.get(x) ?? []).filter((e) => ids.has(e.companyId) && !waits.has(e.id));
      for (const e of held) if (ranksNow(T.live(e, s, "status"), T.live(e, s, "start"), T.live(e, s, "end"))) put(e.companyId, T.fnOf(e, s) ?? "");
      if (seats) continue;
      // Won in their pipeline, a case still going, or a seat nobody confirmed yet, with none on file there: in their own function.
      const works = [
        ...(s.pipeline?.[m.id]?.entries ?? []).filter((e) => e.stage === "won").map((e) => e.companyId),
        ...(s.evidence?.[m.id] ?? []).filter((c) => c.end === "Ongoing").map((c) => c.companyId),
        ...(s.pendingSeats ?? []).filter((x) => x.memberId === m.id).map((x) => x.companyId),
      ];
      for (const id of works) if (id && ids.has(id) && !held.some((e) => e.companyId === id)) put(id, fnOf(s, m));
    }
  return out;
}
/** Someone of this function works there. A seat of no known function, or a reader with none, is everyone's. */
export const workThere = (fns: { has: (fn: string) => boolean; size: number } | undefined, fn: string): boolean => !!fns?.size && (!fn || fns.has("") || fns.has(fn));

async function linkedOn(day: string): Promise<Map<string, number> | null> {
  const r = await (await visitorsPool()).query<{ what: string; n: number }>(`SELECT what, n FROM visitor_counts WHERE day = $1::date AND what LIKE '${LINKED}%'`, [day]);
  return r.rows.length ? new Map(r.rows.map((x) => [x.what.slice(LINKED.length), x.n])) : null;
}
/** Today's list, made once. Answers with how many members have a place that counts, by function and over ALL. */
export async function makePool(nowMs = Date.now()): Promise<Map<string, number>> {
  const day = dayOf(nowMs);
  const had = await linkedOn(day);
  if (had) return had;
  // Yesterday's last visits first.
  await flushVisitors();
  return inLane(async () => (await linkedOn(day)) ?? make(day, nowMs));
}

type WeekRow = DayRow & { member: string };
const later = (a: string | null, b: string | null) => ((a ?? "") > (b ?? "") ? a : b);
async function make(day: string, nowMs: number): Promise<Map<string, number>> {
  const p = await visitorsPool();
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const T = tableInternals;
  const byId = T.memberIndex(seed, s).byId;
  const settled = dayOf(nowMs, SITE_SETTLE_DAYS);

  const placed = (
    await p.query<{ member: string; fn: string | null }>(
      `SELECT t.member, m.fn FROM (SELECT member FROM visitor_sites WHERE kind = 'website' AND live AND since <= $1::date
         UNION SELECT v.member FROM visitor_pages v JOIN visitor_sites s ON s.key = v.key AND s.live WHERE v.live) t LEFT JOIN visitor_members m ON m.member = t.member`,
      [settled],
    )
  ).rows.filter((x) => realAccount(seed, s, x.member));
  const linked = new Map([[ALL, placed.length]]);
  for (const x of placed) {
    const fn = x.fn ?? fnOf(s, byId.get(x.member)!);
    if (fn) linked.set(fn, (linked.get(fn) ?? 0) + 1);
  }

  const week = (
    await p.query<WeekRow>(
      `SELECT d.day::text AS day, d.company, d.fn, d.page, coalesce(v.member, s.member) AS person,
         s.live AND CASE WHEN d.slug = '' THEN s.since <= $2::date ELSE coalesce(v.live AND d.day >= v.since, false) END AS counts
       FROM visitor_days d JOIN visitor_sites s ON s.key = d.key LEFT JOIN visitor_pages v ON v.key = d.key AND v.slug = d.slug WHERE d.day >= $1::date AND s.kind <> 'proof' AND NOT (s.kind = 'website' AND s.host = $3)`,
      [dayOf(nowMs, POOL_DAYS), settled, RN_HOST],
    )
  ).rows.map((r) => ({ ...r, counts: r.counts && realAccount(seed, s, r.person) }));
  const saved = (await p.query<Due>("SELECT company, fn, until::text AS until, linked::text AS linked, seen::text AS seen FROM visitor_pool WHERE until >= $1::date", [day])).rows;
  const due = new Map<string, Due>();
  for (const d of [...saved, ...dueOf(week, linked, nowMs)]) {
    const k = `${d.company}\n${d.fn}`;
    const had = due.get(k);
    due.set(k, had ? { ...d, until: later(had.until, d.until)!, linked: later(had.linked, d.linked), seen: later(had.seen, d.seen) } : d);
  }

  const { host } = T.sitesAndNames(seed, s);
  const firms = memberFirms(seed, s);
  const works = workedAt(seed, s, new Set([...due.values()].flatMap((d) => host.get(d.company) ?? [])));
  const rows = [...due.values()].map((d) => ({ ...d, held: firms.has(d.company) ? [""] : [...(works.get(host.get(d.company) ?? "") ?? [])] }));
  // One statement, and only by the one that wrote the day's counts: the list is made once, whoever asks at the same moment.
  await p.query(
    `WITH mark AS (INSERT INTO visitor_counts (day, what, n) SELECT $1::date, t.what, t.n FROM unnest($2::text[], $3::int[]) AS t(what, n) ON CONFLICT DO NOTHING RETURNING what)
     INSERT INTO visitor_pool (company, fn, until, linked, seen, held)
     SELECT t.company, t.fn, t.until, t.linked, t.seen, t.held FROM jsonb_to_recordset($4::jsonb) AS t(company text, fn text, until date, linked date, seen date, held text[])
     WHERE EXISTS (SELECT 1 FROM mark WHERE what = '${LINKED}${ALL}')
     ON CONFLICT (company, fn) DO UPDATE SET until = excluded.until, linked = excluded.linked, seen = excluded.seen, held = excluded.held`,
    [day, [...linked.keys()].map((fn) => `${LINKED}${fn}`), [...linked.values()], JSON.stringify(rows)],
  );
  return linked;
}

export interface Reader {
  /** The function they go by here (store.ts settledFns), or "". */
  fn: string;
  /** They have a place, on or off. */
  place: boolean;
  /** The companies at their own places on the last POOL_DAYS finished days. */
  own: ReadonlySet<string>;
  /** The day a place of theirs was taken away with its days, if ever. */
  lost: string | null;
}
/** The companies this reader is told looked at others, and whose list it is: their function's, or null for the one over every function. */
export async function othersFor(r: Reader, nowMs = Date.now()): Promise<{ fn: string | null; companies: string[] }> {
  const list = listOf(r.fn, await makePool(nowMs), r.place);
  const today = dayOf(nowMs);
  const rows = (
    await (await visitorsPool()).query<Due & { held: string[] }>("SELECT company, until::text AS until, linked::text AS linked, seen::text AS seen, held FROM visitor_pool WHERE fn = $1 AND until >= $2::date", [list, today])
  ).rows;
  // Their days went with their place, so nothing says any more which companies looked at them: all of them may have.
  const unsure = !!r.lost && r.lost >= dayOf(nowMs, POOL_DAYS);
  const told = rows.filter((d) => isDue(d, today, { place: r.place, looked: unsure || r.own.has(d.company) }) && !workThere(new Set(d.held), r.fn));
  return { fn: list === ALL ? null : list, companies: told.map((d) => d.company) };
}
