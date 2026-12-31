/**
 * The forward test (RN_HISTORY=1): each Monday the companies each function's rule picks are written down, once, and never touched
 * again. Months later it is counted how many of them asked for fractional help, beside how many of all the others did
 * (docs: lib/past/rules.ts holds the rules). Admins only; no member sees a list and nothing is ranked by one.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { parseOwn } from "../ownKeys";
import { raisesInState } from "../funding/raises";
import { raiseDay } from "../funding/types";
import { needEnv } from "../need";
import { newsMode } from "../news/types";
import { runSliced } from "../radar/steps";
import { signalsSteps } from "../radar/match";
import { DETECT_FORMAT, detectSignalsSliced, isHireRaw, observedTransitionsSliced, standingSignalsSliced } from "../radar/signals";
import { companyTiers, loadSeed, loadState, tableInternals as T, type Seed, type State } from "../table";
import { FUNCTIONS } from "../tableFields";
import { timeline } from "./facts";
import { needPick, twoFacts, type Beside, type RuleId } from "./rules";
import { eachPast, pastBegan, pastSafeDir } from "./store";
import { PAST_DAY as DAY, PAST_KEEP_MONTHS } from "./types";

/** Companies one list names, the best first: those are its picks. `n` counts every company the rule fits. */
export const PAST_LIST_MAX = 500;
/** From this hour on Monday (UTC): the week's scan and the night's reads are in. A Monday the server missed is taken later that week, with its real time. */
const LIST_HOUR = 12;

export interface FrozenList {
  rule: RuleId;
  fn: string | null;
  /** How many the rule picked, and the first PAST_LIST_MAX of them by internal id. */
  n: number;
  ids: string[];
}
export interface FrozenWeek {
  /** Its Monday, and when it was made. */
  week: string;
  at: string;
  /** What the rules read that day: the detectors' format, and the switches that add signals. */
  reads: string;
  /** Companies on file, and those whose jobs or team page the history had looked at. */
  of: number;
  seen: number;
  lists: FrozenList[];
}

const dir = () => path.join(pastSafeDir(), "lists");
const file = (week: string) => path.join(dir(), `${week}.json.gz`);
export const mondayOf = (ms: number) => new Date(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
/** A history younger than this has seen too little for a rule to be judged by. */
const LIST_AFTER = 7 * DAY;
export const listDue = (nowMs: number) => nowMs >= Date.parse(`${mondayOf(nowMs)}T00:00:00Z`) + LIST_HOUR * 3_600_000;

async function make(seed: Seed, s: State, nowMs: number): Promise<FrozenWeek> {
  const g = await T.graphSliced(seed, s);
  const tiers = companyTiers(seed, s, g, nowMs);
  const lists: FrozenList[] = [];
  const cut = (rule: RuleId, fn: string | null, ids: string[]) => lists.push({ rule, fn, n: ids.length, ids: ids.slice(0, PAST_LIST_MAX) });

  // need-1: every function's own.
  const raw = [...(await detectSignalsSliced(seed, s, nowMs - 90 * DAY, nowMs)), ...(await standingSignalsSliced(seed, s, nowMs))].filter((x) => !x.onlyFor);
  const counts = await observedTransitionsSliced(seed, s);
  for (const fn of FUNCTIONS) {
    if (fn === "Other") continue;
    const scored = await runSliced(signalsSteps(raw, { memberId: "", fn, icp: null, any: true, before: [], beforeFromMember: false, work: true }, { counts, nowMs }), "lists");
    cut("need-1", fn, [...new Set(scored.filter((x) => needPick(x, fn, nowMs)).map((x) => x.companyId))].filter((id) => g.companies.has(id)));
  }

  // two-1: any company.
  const beside = new Map<string, Beside>();
  const of = (id: string): Beside => {
    let b = beside.get(id);
    if (!b) beside.set(id, (b = { leaders: [], raises: [], hired: false, partLeader: false, employees: null }));
    return b;
  };
  for (const x of [...(s.leaderArrivals ?? []), ...(s.leaderDepartures ?? [])]) of(x.companyId).leaders.push(x.at);
  for (const r of raisesInState(s.funding)) of(r.companyId).raises.push(raiseDay(r));
  for (const [id, r] of Object.entries(s.leaders ?? {})) if (Object.values(r.functions).some((l) => l.kind !== "full-time")) of(id).partLeader = true;
  const tracks = T.tracksOf(seed, s);
  for (const e of g.engagements.values()) if (e.companyId && isHireRaw(e, s, tracks)) of(e.companyId).hired = true;
  const picked: { id: string; changes: number }[] = [];
  let seen = 0;
  const judge = (id: string, xs: ReturnType<typeof timeline>) => {
    const c = g.companies.get(id);
    if (!c) return;
    const size = T.live(c, s, "employees");
    const r = twoFacts(xs, { ...of(id), employees: size ?? null }, nowMs);
    if (r.pick) picked.push({ id, changes: r.changes.length });
  };
  const done = new Set<string>();
  await eachPast((id, c) => {
    done.add(id);
    if (c.looks.job || c.looks.seat) seen++;
    judge(id, timeline(c));
  });
  for (const id of g.companies.keys()) if (!done.has(id)) judge(id, []);
  const tier = (id: string) => tiers.get(id) ?? 9;
  cut("two-1", null, picked.sort((a, b) => b.changes - a.changes || tier(a.id) - tier(b.id) || (a.id < b.id ? -1 : 1)).map((x) => x.id));
  return { week: mondayOf(nowMs), at: new Date(nowMs).toISOString(), reads: `f${DETECT_FORMAT} need:${needEnv() ? 1 : 0} news:${newsMode()}`, of: g.companies.size, seen, lists };
}

/** This week's lists, when they are due and not made yet. Never made twice: the file is written once and is not opened for writing again. */
export async function freezeWeek(nowMs: number): Promise<FrozenWeek | null> {
  if (!listDue(nowMs) || (await fs.access(file(mondayOf(nowMs))).then(() => true, () => false))) return null;
  const began = await pastBegan();
  if (!began || nowMs - Date.parse(began) < LIST_AFTER) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const w = await make(seed, s, nowMs);
  await fs.mkdir(dir(), { recursive: true, mode: 0o700 });
  const tmp = `${file(w.week)}.tmp`;
  await fs.writeFile(tmp, gzipSync(JSON.stringify(w)), { mode: 0o600 });
  // A link fails where the name is taken: whoever was first stays.
  await fs.link(tmp, file(w.week)).catch((e) => ((e as { code?: string }).code === "EEXIST" ? undefined : Promise.reject(e)));
  await fs.rm(tmp, { force: true });
  console.log(`history lists: ${w.week}, ${w.lists.map((l) => `${l.rule}${l.fn ? ` ${l.fn}` : ""} ${l.n}`).join(", ")}, of ${w.of} companies`);
  return w;
}
/** Lists go when the history they were made from does. */
export async function dropOldWeeks(nowMs: number): Promise<number> {
  const cut = new Date(nowMs);
  cut.setUTCMonth(cut.getUTCMonth() - PAST_KEEP_MONTHS);
  let n = 0;
  for (const w of await weeks()) if (w < cut.toISOString().slice(0, 10)) await fs.rm(file(w), { force: true }), n++;
  return n;
}
export async function weeks(): Promise<string[]> {
  return (await fs.readdir(dir()).catch(() => [] as string[])).flatMap((f) => /^(\d{4}-\d{2}-\d{2})\.json\.gz$/.exec(f)?.[1] ?? []).sort();
}
/** Null too for one that can't be read: the others are counted all the same. */
export const readWeek = async (week: string): Promise<FrozenWeek | null> =>
  /^\d{4}-\d{2}-\d{2}$/.test(week) ? fs.readFile(file(week)).then((b) => parseOwn(gunzipSync(b).toString("utf8")) as FrozenWeek).then((w) => (Array.isArray(w.lists) ? w : null)).catch(() => null) : null;

export interface ListCount {
  week: string;
  rule: RuleId;
  fn: string | null;
  /** Companies on the list, and how many of them had an open fractional role in the function already. */
  picked: number;
  already: number;
  /** Of the rest: how many asked for the first time since the list, in the function (any function for a rule per company). */
  asked: number;
  /** The same for every other company on file that wasn't asking then. */
  others: number;
  othersAsked: number;
}
/** How each list did so far. An ask: a fractional role at the company itself that Merlin first saw after the list was made. */
export async function countWeeks(): Promise<ListCount[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = await T.graphSliced(seed, s);
  const asks: { c: string; fn: string | null; from: string; to: string | null }[] = [];
  for (const r of Object.values(s.scan.roles)) {
    // The company's own ask: never a firm's, a network's or a marketplace's listing.
    if (r.kind && r.kind !== "direct" && r.kind !== "project") continue;
    const e = g.engagements.get(r.engagementId);
    asks.push({ c: r.companyId, fn: (e && T.live(e, s, "function")) ?? null, from: r.firstSeen, to: r.closedAt });
  }
  const added = new Map(s.companies.map((c) => [c.id, c.at]));
  const out: ListCount[] = [];
  for (const week of await weeks()) {
    const w = await readWeek(week);
    if (!w) continue;
    for (const l of w.lists) {
      const mine = asks.filter((a) => !l.fn || a.fn === l.fn);
      const open = new Set(mine.filter((a) => a.from <= w.at && (!a.to || a.to > w.at)).map((a) => a.c));
      const later = new Set(mine.filter((a) => a.from > w.at && !open.has(a.c)).map((a) => a.c));
      const on = new Set(l.ids);
      const already = l.ids.filter((id) => open.has(id)).length;
      const asked = l.ids.filter((id) => later.has(id)).length;
      out.push({
        week, rule: l.rule, fn: l.fn, picked: on.size, already, asked,
        others: Math.max(0, w.of - on.size - (open.size - already)),
        // A company added since the list was made is no miss of the list.
        othersAsked: [...later].filter((id) => !on.has(id) && (added.get(id) ?? "") <= w.at).length,
      });
    }
  }
  return out;
}
