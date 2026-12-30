/**
 * GET /api/hiring: Hiring now, 50 roles at a time, worked out here and never in the member's browser.
 * GET /api/hiring?company=<public id>: one company's drawer (its role, ways in, hiring history and who decides).
 *
 * The list is the one the page listed before from the member's whole table (app/post/hiring/hireList.ts: today's
 * open-role rules, one row per opening, the six sorts and the quick filters), worked out on the member's own records
 * without building their table (lib/table.ts memberRecs):
 *  - an index of every company's candidate roles is kept per shared part (it is the same Map for every member on the
 *    same part and state, and never changes in place): the records derived (model.ts deriveAll), the rows that pass
 *    the open-role rules, the companies in the table's order;
 *  - per member, only their own companies with an open role on file are built for them (the same records buildView
 *    puts in their table) and put in place of the shared ones;
 *  - the search, the functions, the quick filters and the sort run on those rows, with the same functions as before;
 *  - what is the member's alone (warm paths, the plan) is read for the 50 rows a page carries (the Warm path filter
 *    reads every company's count, kept per state by lib/paths).
 * scripts/test-hiring-paged.mts checks that the pages, put together, are the list worked out from the whole table.
 *
 * Nothing locked leaves here: a locked company has no name, no domain and no logo, its role reads by its function,
 * its rate by its state ("Rates are on Pro"), and its ways in and who decides by their count.
 */
import { firstOrFormer } from "./formerName";
import { functionOf } from "./tableFields";
import { decidesFor, sizeOnFile } from "./decidesTitle";
import { memberRecs, stateVersion, tableInternals as T, zoneOf, type MemberRecs } from "./table";
import type { CompanyRec, EngagementRec } from "./tableTypes";
import { askLine } from "./noLink";
import { lastWrite } from "./readShare";
import { pathsOn } from "./paths/place";
import { foundFor } from "./paths";
import { warmLayersOf } from "./paths/layers";
import { roleDateWords, roleDay } from "./roleDates";
import { packCompany } from "./viewWire";
import {
  applyFilters, deriveAll, isFirm, isFullTimeJob, isOpenRole, newThisWeek, oneRolePerOpening, rowsFor, shown, tabTest, type CoInfo, type Row, isDemandRole,
} from "@/app/post/model";
import type { Me } from "./tableTypes";
import {
  HIRE_FUNCTIONS, HIRE_PAGE, askKey, chipTest, filtersOf, fnOf, hoursWords, lockedName, lockedTitle, postedWords, rateOf, rateWords, sortRoles, workOf,
  type HireAnswer, type HireAsk, type HireRow,
} from "@/app/post/hiring/hireList";

/** The most rows one read may ask for: a page drawn again after a change asks for what it had, up to this. */
export const HIRE_ROWS_MAX = 400;
/** Members whose lists are kept at once (each holds references into the shared records, not copies). */
const KEEP_MEMBERS = 40;
/** Asks kept per member (a search typed letter by letter is many). */
const KEEP_ASKS = 12;

/* ---------- the index, per shared part ---------- */

/** A seat row is a candidate for Hiring now: the open-role rules that never read the member (model.ts clauses on "hiring"). */
const candidate = (r: Row) => tabTest("hiring", r) && (!r.e || !isFullTimeJob(r.e)) && !isFirm(r.i.c);
const candidatesOf = (i: CoInfo): Row[] => rowsFor("engagements", [i]).filter(candidate);
/** A company with an open role on file: its record may hold Hiring now rows, so the member's own is built when it is theirs. */
export const hasOpenRole = (rec: CompanyRec) => rec.engagements.some((e) => isDemandRole(e as EngagementRec));

interface Entry {
  id: string;
  gi: number;
  rec: CompanyRec;
  rows: Row[];
}
/**
 * One search's rows over a set of companies: every clause but the function passed (model.ts applyFilters, "hiring"),
 * then one row per opening over all of them and over each function's rows apart. Both set-level steps (onePerRole and
 * oneRolePerOpening) key by company, so a company's rows here never depend on any other company: the shared part's
 * lists serve every member, with each member's own companies taken out and theirs put in.
 */
interface Lists {
  passed: Row[];
  all: Row[];
  fn: Map<string, Row[]>;
  /** Several functions picked: one row per opening over their rows together, by the functions' key. */
  picked: Map<string, Row[]>;
}
interface Index {
  /** Companies with candidate rows, in the table's order. */
  list: Entry[];
  /** Graph order of every company (ties in the table's order fall to it). */
  gi: Map<string, number>;
  /** A company's place in `list`, by public id. */
  at: Map<string, number>;
  /** Every row of `list`, in order. */
  rows: Row[];
  /** Lists by search (the searches asked on this part, a few kept). */
  lists: Map<string, Lists>;
}
const pubMaps = new WeakMap<ReadonlyMap<string, CompanyRec>, Map<string, string>>();
/** The internal id of the company a public id names, in this part (kept per part). */
function internalOf(base: ReadonlyMap<string, CompanyRec>, pub: string): string | undefined {
  let m = pubMaps.get(base);
  if (!m) {
    m = new Map();
    for (const id of base.keys()) m.set(T.pubId(id), id);
    pubMaps.set(base, m);
  }
  return m.get(pub);
}
const indexes = new WeakMap<ReadonlyMap<string, CompanyRec>, { plain?: Index; named?: Index }>();
/**
 * A shared record's candidate rows, kept by the record itself: a state change keeps the records it did not touch (the
 * same objects in the next part), so a part built after a write derives again only the companies the write changed.
 */
const derived = { plain: new WeakMap<CompanyRec, { rec: CompanyRec; rows: Row[] }>(), named: new WeakMap<CompanyRec, { rec: CompanyRec; rows: Row[] }>() };
let indexBuilds = 0;
export const hiringIndexBuilds = () => indexBuilds;
let derives = 0;
/** Companies derived for the index so far (for the checks: a write derives only what it changed). */
export const hiringIndexDerives = () => derives;
/** Searches kept per part. */
const KEEP_SEARCHES = 24;

function indexOf(R: MemberRecs): Index {
  let per = indexes.get(R.base);
  if (!per) indexes.set(R.base, (per = {}));
  const k = R.named ? "named" : "plain";
  const hit = per[k];
  if (hit) return hit;
  indexBuilds++;
  const gi = new Map<string, number>();
  const list: Entry[] = [];
  const memo = derived[k];
  let n = 0;
  for (const [id, base] of R.base) {
    gi.set(id, n++);
    if (!hasOpenRole(base)) continue;
    let d = memo.get(base);
    if (!d) {
      const rec = R.shown(id, base);
      derives++;
      d = { rec, rows: candidatesOf(deriveAll([rec])[0]) };
      memo.set(base, d);
    }
    if (d.rows.length) list.push({ id, gi: gi.get(id)!, rec: d.rec, rows: d.rows });
  }
  list.sort((a, b) => R.order(a.rec, b.rec) || a.gi - b.gi);
  const at = new Map(list.map((e, x) => [e.rec.id, x]));
  const made: Index = { list, gi, at, rows: list.flatMap((e) => e.rows), lists: new Map() };
  per[k] = made;
  return made;
}

/** The lists for one search over `rows` (kept in `keep`). `me` is never read with the ideal client off. */
function listsOf(keep: Map<string, Lists>, rows: Row[], q: string, me: Me): Lists {
  const hit = keep.get(q);
  if (hit) {
    keep.delete(q);
    keep.set(q, hit);
    return hit;
  }
  const passed = applyFilters(rows, filtersOf({ fns: [] }), "hiring", q, me, true).rows;
  const by = new Map<string, Row[]>();
  for (const r of passed) {
    const f = fnOf(r.e!) ?? "";
    let xs = by.get(f);
    if (!xs) by.set(f, (xs = []));
    xs.push(r);
  }
  const fn = new Map<string, Row[]>();
  for (const [f, xs] of by) fn.set(f, oneRolePerOpening(xs));
  const out: Lists = { passed, all: oneRolePerOpening(passed), fn, picked: new Map() };
  keep.set(q, out);
  while (keep.size > KEEP_SEARCHES) keep.delete(keep.keys().next().value!);
  return out;
}
const pickedOf = (l: Lists, fns: string[]): Row[] => {
  if (fns.length === 1) return l.fn.get(fns[0]) ?? [];
  const key = fns.join("\u0000");
  let xs = l.picked.get(key);
  if (!xs) {
    xs = oneRolePerOpening(l.passed.filter((r) => fns.includes(fnOf(r.e!) ?? "")));
    l.picked.set(key, xs);
    while (l.picked.size > KEEP_SEARCHES) l.picked.delete(l.picked.keys().next().value!);
  }
  return xs;
};

/* ---------- the member's rows, kept a short while ---------- */

type Sorted = { rows: Row[]; total: number; byFn: Record<string, number>; all: number };
interface Kept {
  member: string;
  version: number;
  at: number;
  R: MemberRecs;
  idx: Index;
  /** The member's own companies with candidate rows (public ids), whose shared rows give way to `mine`. */
  own: Set<string>;
  /** Their own rows, in the list's order, and each one's place among the shared companies. */
  mine: Row[];
  pos: Map<Row, number>;
  mineLists: Map<string, Lists>;
  asks: Map<string, Sorted>;
  warm: ((pub: string) => number) | null;
  /** Of them, who may be asked (lib/paths/tieWords.ts). */
  warmAsk?: ReadonlyMap<string, number>;
}
const kept = new Map<string, Kept>();
const flights = new Map<string, Promise<Kept | null>>();

async function build(token: string, asMember: boolean): Promise<Kept | null> {
  const version = stateVersion();
  const at = Date.now();
  const R = await memberRecs(token, { asMember, want: (_id, rec) => hasOpenRole(rec) });
  if (!R) return null;
  const idx = indexOf(R);
  // The member's own companies with candidate rows, in the table's order, each placed among the shared ones.
  const mine: Entry[] = [];
  for (const [id, rec] of R.own) {
    const rows = candidatesOf(deriveAll([rec])[0]);
    if (rows.length) mine.push({ id, gi: idx.gi.get(id) ?? 0, rec, rows });
  }
  mine.sort((a, b) => R.order(a.rec, b.rec) || a.gi - b.gi);
  const cmp = (m: Entry, e: Entry) => R.order(m.rec, e.rec) || m.gi - e.gi;
  const pos = new Map<Row, number>();
  const rows: Row[] = [];
  mine.forEach((m, x) => {
    // The first shared company it sorts before (the list is in this order already).
    let lo = 0;
    let hi = idx.list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cmp(m, idx.list[mid]) < 0) hi = mid;
      else lo = mid + 1;
    }
    for (const r of m.rows) {
      pos.set(r, lo - 0.5 + x / (mine.length + 1) / 2);
      rows.push(r);
    }
  });
  const own = new Set<string>();
  for (const id of R.own.keys()) own.add(T.pubId(id));
  return { member: R.member.id, version, at, R, idx, own, mine: rows, pos, mineLists: new Map(), asks: new Map(), warm: null };
}
async function keptFor(token: string, asMember: boolean): Promise<Kept | null> {
  const key = `${token}${asMember ? "|m" : ""}`;
  const k = kept.get(key);
  if (k && k.version === stateVersion() && lastWrite(k.member) < k.at) {
    kept.delete(key);
    kept.set(key, k);
    return k;
  }
  const fk = `${key}\u0000${stateVersion()}\u0000${k ? lastWrite(k.member) : 0}`;
  let f = flights.get(fk);
  if (!f) {
    f = build(token, asMember).finally(() => flights.delete(fk));
    flights.set(fk, f);
  }
  const got = await f;
  if (!got) return null;
  kept.delete(key);
  kept.set(key, got);
  // One of a state before is never read again, and holds that state.
  for (const [k, x] of kept) if (x.version !== stateVersion()) kept.delete(k);
  while (kept.size > KEEP_MEMBERS) kept.delete(kept.keys().next().value!);
  return got;
}

/* ---------- warm paths, the member's own ---------- */

/** The member's warm paths by company (public id): the people Warm Paths counts there (lib/paths/layers.ts), never who. */
function warmOf(k: Kept, nowMs: number): (pub: string) => number {
  if (k.warm) return k.warm;
  if (!pathsOn()) return (k.warm = () => 0);
  const { seed, s, member } = k.R;
  const L = warmLayersOf(seed, s, member, nowMs);
  const f = foundFor(seed, s, member, nowMs);
  const n = new Map<string, number>();
  const ask = new Map<string, number>();
  for (const [id, x] of L.cos) (n.set(k.R.pub(id), x.people ?? 0), ask.set(k.R.pub(id), x.ask ?? 0));
  // A locked company the member's own file reaches: one warm path, held until it opens (Warm Paths counts it so).
  for (const id of f.lockedWays) if (!n.has(k.R.pub(id))) (n.set(k.R.pub(id), 1), ask.set(k.R.pub(id), f.lockedTouch.has(id) ? 1 : 0));
  k.warmAsk = ask;
  return (k.warm = (pub) => n.get(pub) ?? 0);
}

/* ---------- one ask ---------- */

/** The shared rows (less the member's own companies) and the member's own, in the list's order. */
function mergeRows(k: Kept, shared: Row[], mine: Row[]): Row[] {
  const out: Row[] = [];
  const at = k.idx.at;
  let j = 0;
  for (const r of shared) {
    if (k.own.has(r.i.c.id)) continue;
    const p = at.get(r.i.c.id)!;
    while (j < mine.length && k.pos.get(mine[j])! < p) out.push(mine[j++]);
    out.push(r);
  }
  while (j < mine.length) out.push(mine[j++]);
  return out;
}

function sortedFor(k: Kept, ask: HireAsk, nowMs: number): Sorted {
  const key = askKey(ask);
  const hit = k.asks.get(key);
  if (hit) return hit;
  const me = k.R.me as Me;
  const chips = ask.chips;
  const warm = chips.includes("warm") ? warmOf(k, nowMs) : () => 0;
  const pass = (rows: Row[]) => (chips.length ? rows.filter((r) => chips.every((c) => chipTest(c, r, warm, nowMs))) : rows);
  const shared = listsOf(k.idx.lists, k.idx.rows, ask.q, me);
  const own = listsOf(k.mineLists, k.mine, ask.q, me);
  const byFn: Record<string, number> = {};
  for (const f of HIRE_FUNCTIONS) byFn[f] = pass(mergeRows(k, shared.fn.get(f) ?? [], own.fn.get(f) ?? [])).length;
  const everything = pass(mergeRows(k, shared.all, own.all));
  const picked = ask.fns.length ? pass(mergeRows(k, pickedOf(shared, ask.fns), pickedOf(own, ask.fns))) : everything;
  const rows = sortRoles(picked, ask.sort, me);
  const out = { rows, total: rows.length, byFn, all: everything.length };
  k.asks.set(key, out);
  while (k.asks.size > KEEP_ASKS) k.asks.delete(k.asks.keys().next().value!);
  return out;
}

/* ---------- a row as it goes out ---------- */

const peopleWords = (emp: string | null) => (emp ? `${emp.replace(/\u2013/g, " to ")} people` : null);
/** The company's free facts: industry, size, HQ (a locked company's HQ is its region already, lib/table.ts hideIdentity). */
const factsOf = (c: CompanyRec) => [shown(c.cells.industry), peopleWords(shown(c.cells.employees)), shown(c.cells.hq)].filter((x): x is string => !!x);
/** The company is locked for the member and its name is not theirs to see (on the trial a locked company is named). */
export const lockedCo = (c: CompanyRec) => !!c.hidden && !c.shownName;

/** One row as it leaves. `free`: on Free a rate on file reads by its plan ("Rates are on Pro"), never as on file. */
export function wireRow(r: Row, warm: (pub: string) => number, nowMs = Date.now(), free = false, tz?: string, ask?: (pub: string) => number | undefined): HireRow {
  const c = r.i.c;
  const e = r.e!;
  const locked = lockedCo(c);
  const named = c.hidden ? (c.shownName ?? null) : c.name;
  const fn = fnOf(e);
  const role = e.cells.role?.s === "value" ? String(e.cells.role.v) : null;
  const rs = rateOf(r);
  const rate: HireRow["rate"] = rs === "value" && e.cells.rate?.s === "value" ? { k: "value", text: rateWords(String(e.cells.rate.v), shown(e.cells.pricing)) } : { k: rs === "value" ? "none" : rs === "with" && free ? "pro" : rs };
  return {
    key: e.id,
    co: { id: c.id, name: locked ? null : named, said: locked ? lockedName(shown(c.cells.industry)) : named!, domain: c.hidden ? null : r.i.domain, locked, facts: factsOf(c) },
    title: !locked && role ? role : lockedTitle(fn, workOf(e)),
    fn,
    work: workOf(e),
    hours: hoursWords(e),
    rate,
    posted: postedWords(e, nowMs, tz),
    dated: roleDateWords(e.posted, e.opened, (d) => roleDay(d, nowMs)),
    fresh: newThisWeek(e, nowMs),
    warm: warm(c.id),
    ...(ask?.(c.id) ? { warmAsk: ask(c.id) } : {}),
    posting: !locked && e.cells.posting?.s === "value" ? String(e.cells.posting.v) : null,
    ...(e.noLink ? { noLink: true as const, ask: askLine(e, c) } : {}),
  };
}

/** One page of Hiring now for `token`'s member, or null when the token is nobody's. */
export async function hiringPage(token: string | null, ask: HireAsk, from = 0, n = HIRE_PAGE, opts: { asMember?: boolean; nowMs?: number } = {}): Promise<HireAnswer | null> {
  if (!token) return null;
  const nowMs = opts.nowMs ?? Date.now();
  const k = await keptFor(token, !!opts.asMember);
  if (!k) return null;
  const s = sortedFor(k, ask, nowMs);
  const start = Math.max(0, Math.min(Math.floor(from) || 0, s.rows.length));
  const size = Math.max(0, Math.min(Math.floor(n), HIRE_ROWS_MAX));
  const page = s.rows.slice(start, start + size);
  const warm = page.length ? warmOf(k, nowMs) : () => 0;
  return {
    key: askKey(ask),
    from: start,
    next: start + page.length < s.rows.length ? start + page.length : null,
    total: s.total,
    byFn: s.byFn,
    all: s.all,
    every: ask.q || ask.fns.length || ask.chips.length ? sortedFor(k, { ...ask, q: "", fns: [], chips: [] }, nowMs).all : s.all,
    rows: page.map((r) => wireRow(r, warm, nowMs, k.R.free, zoneOf(k.R.s, k.R.member.id), (pub) => k.warmAsk?.get(pub))),
    free: k.R.free,
    paths: pathsOn(),
    version: k.R.version,
  };
}

/** For the checks: every row of an ask, in order, as the rows the page would get (scripts/test-hiring-paged.mts). */
export async function hiringRowsForTest(token: string, ask: HireAsk, nowMs = Date.now()): Promise<Row[] | null> {
  const k = await keptFor(token, false);
  return k ? sortedFor(k, ask, nowMs).rows : null;
}

/* ---------- one company's drawer ---------- */

export interface HireWay {
  key: string;
  /** Who: a person's name (a fellow fractional who can reach someone there by first name only). */
  name: string;
  /** How: "In your network · VP of Sales", "You emailed 6 times · COO", "Fractional · held a seat here". */
  sub: string;
  /** The member's own Google mail or calendar says so (the row shows Google's mark). */
  google: boolean;
}
export interface HireHire {
  key: string;
  title: string;
  sub: string;
  when: string;
}
export interface HireDecider {
  key: string;
  name: string | null;
  title: string | null;
}
export interface HireCompany {
  id: string;
  name: string | null;
  said: string;
  domain: string | null;
  locked: boolean;
  facts: string[];
  /** Its open roles, as the list draws them. */
  roles: HireRow[];
  /** `n`: people, each once. `ask`: of them, everyone but a connection never in touch. */
  ways: { n: number; ask: number; rows: HireWay[] };
  history: { n: number; since: string | null; rows: HireHire[] };
  decides: { n: number; rows: HireDecider[] };
  /** The company's record as the member's table carries it (packed), for Draft outreach. Null while it is locked. */
  rec: CompanyRec | null;
  version: string;
}

const year = (ym: string | null) => (ym && /^\d{4}/.test(ym) ? ym.slice(0, 4) : null);
function whenOf(e: EngagementRec): string {
  const a = year(shown(e.cells.start));
  const endV = shown(e.cells.end);
  const b = endV && endV !== "Ongoing" ? year(endV) : endV === "Ongoing" ? "now" : null;
  if (a && b && a !== b) return `${a} to ${b}`;
  return a ?? b ?? "";
}
const DECIDE = new Set(["Decision maker", "Hiring for the seat", "Reported to"]);

/** One company's drawer for `token`'s member: undefined when the id names no company, null when the token is nobody's. */
export async function hiringCompany(token: string | null, pub: string, opts: { asMember?: boolean; nowMs?: number } = {}): Promise<HireCompany | null | undefined> {
  if (!token) return null;
  const nowMs = opts.nowMs ?? Date.now();
  const R = await memberRecs(token, { asMember: opts.asMember, want: (x) => T.pubId(x) === pub });
  if (!R) return null;
  const id = internalOf(R.base, pub);
  const base = id ? R.base.get(id) : undefined;
  if (!id || !base) return undefined;
  const rec = R.own.get(id) ?? R.shown(id, base);
  const i = deriveAll([rec])[0];
  const c = i.c;
  const locked = lockedCo(c);
  const named = c.hidden ? (c.shownName ?? null) : c.name;

  // Ways in: the people Warm Paths counts there (the same count as the row), named only at a company the member can see.
  let warmN = 0;
  let warmAsk = 0;
  const ways: HireWay[] = [];
  if (pathsOn()) {
    const L = warmLayersOf(R.seed, R.s, R.member, nowMs);
    const f = foundFor(R.seed, R.s, R.member, nowMs);
    const x = L.cos.get(id);
    if (x) {
      warmN = x.people ?? 0;
      warmAsk = x.ask ?? 0;
      if (!locked) {
        for (const key of x.keys) {
          const p = f.contacts.get(key);
          // Also a fractional connected with the member: listed once, as that.
          if (!p || (p.member && (x.links.includes(p.member) || x.sight.includes(p.member)))) continue;
          const google = (p.emails ?? 0) > 0 || (p.meetings ?? 0) > 0;
          const how = (p.emails ?? 0) > 0 ? `You emailed ${p.emails} ${p.emails === 1 ? "time" : "times"}` : (p.meetings ?? 0) > 0 ? `You met ${p.meetings} ${p.meetings === 1 ? "time" : "times"}` : "In your network";
          ways.push({ key: `k${ways.length}`, name: p.name, sub: [how, p.title].filter(Boolean).join(" \u00b7 "), google });
        }
        for (const mid of x.links) ways.push({ key: `l${ways.length}`, name: T.memberNameById(R.seed, R.s, mid, R.member.id), sub: x.now?.includes(mid) ? "Fractional \u00b7 works here now" : x.seated?.includes(mid) ? "Fractional \u00b7 held a seat here" : "Fractional on Merlin", google: false });
        for (const mid of x.sight) if (!x.links.includes(mid)) ways.push({ key: `s${ways.length}`, name: firstOrFormer(T.memberNameById(R.seed, R.s, mid, R.member.id), "A fractional"), sub: "Fractional \u00b7 knows someone here", google: false });
      }
    } else if (f.lockedWays.has(id)) (warmN = 1), (warmAsk = f.lockedTouch.has(id) ? 1 : 0);
  }

  // Hiring history: the fractional seats on file there, newest first (the open roles are the role card).
  const past = i.engs.filter((e) => !isOpenRole(e));
  const hires: HireHire[] = past.slice(0, 6).map((e, n) => {
    const fn = fnOf(e);
    const title = e.cells.role?.s === "value" ? String(e.cells.role.v) : lockedTitle(fn).replace(/ role$/, " seat");
    const rate = e.cells.rate?.s === "value" ? rateWords(String(e.cells.rate.v), shown(e.cells.pricing)) : null;
    return { key: `h${n}`, title, sub: [fn, rate ?? hoursWords(e)].filter(Boolean).join(" \u00b7 "), when: whenOf(e) };
  });
  const since = past.map((e) => year(shown(e.cells.start))).filter((x): x is string => !!x).sort()[0] ?? null;

  // Who decides: the people on file who decide or hire there, by name and title as the member may see them.
  const people = i.people.map((x) => x.p);
  const prof = R.s.profiles[R.member.id];
  const myFn = prof?.function ?? functionOf(prof?.title || R.member.title);
  const deciders = people.filter((p) => DECIDE.has(shown(p.cells.relationship) ?? "") && decidesFor(p, myFn, c.name, sizeOnFile(c)));
  const list = (deciders.length ? deciders : people).slice(0, 4);
  const decides = {
    n: (deciders.length ? deciders : people).length,
    rows: locked ? [] : list.map((p, n) => ({ key: `d${n}`, name: p.cells.name?.s === "value" ? String(p.cells.name.v) : null, title: shown(p.cells.title) ?? null })),
  };

  const warm = () => warmN;
  return {
    id: c.id,
    name: locked ? null : named,
    said: locked ? lockedName(shown(c.cells.industry)) : named!,
    domain: c.hidden ? null : i.domain,
    locked,
    facts: factsOf(c),
    roles: rowsFor("engagements", [i]).filter(candidate).map((r) => wireRow(r, warm, nowMs, R.free, zoneOf(R.s, R.member.id), () => warmAsk)),
    ways: { n: warmN, ask: warmAsk, rows: ways },
    history: { n: past.length, since, rows: hires },
    decides,
    rec: locked ? null : packCompany(rec),
    version: R.version,
  };
}
