/**
 * Companies' lists from an index (GET /api/table?targets=1, lib/targetsPage.ts). Server side only.
 *
 * The lists' rules are the page's own (app/post/ui3/targetsModel.ts): what this gives is what targetLists, targetsList and
 * targetsCounts give on the same view, row for row and count for count (scripts/test-list-index.mts checks it over random
 * members, states and asks). Worked out that way they are an object for every company for every member, a second of the
 * server's one thread each at 24,000 companies, and only six members' could be kept (2026-12-22: 25 members opening
 * Companies at once waited 22 to 29 s). Here:
 *
 *  - what a company's facts say to an ideal client is asked once for all the companies whose facts read the same, and the open role a
 *    company has for a function once for every member with that function;
 *  - a member's lists are two short arrays of numbers (each company's order and marks), so hundreds of members' stay in memory;
 *  - after a change, only the companies whose record is another one are asked again.
 *
 * Nothing here decides what a member may see. Every record comes from buildView for this member, on the state as it is, and
 * only references to those records are kept.
 */
import type { CompanyRec, Me } from "../tableTypes";
import { countedFn, hiringFit, hiringRole } from "../countRules";
import { ownCompanyIds } from "../matchRules";
import { raisedWithin } from "../funding/types";
import { coFitFacts, deriveAll, icpEmpty, icpKeyOf, icpMatch, isFirm, openSince, roleDay, type CoInfo } from "@/app/post/model";
import { EMPTY_ORDER, fitOrder, practiceFit } from "../idealClient";
import { freshIso, isGoodFit, isWarm, openRole } from "@/app/post/ui3/model";
import { OPPS_LEAST, hiredPass, startMs, type QF, type TabK, type TargetsAsk, type TargetsCounts } from "@/app/post/ui3/targetsModel";
import { fracHires } from "../fracHires";
import { byOrder, choicesOf, coFactsOf, dayOf, mixed, passesFacts, SIGS, sigOf, type CoChoices, type Sig } from "@/app/post/ui3/companies/filters";
import type { RadarSigView } from "../radar/types";
import type { WarmRow } from "../paths/types";
import { rankSteps } from "./names";
import { each, runSync, sortSteps, STEP_EVERY, type Steps } from "../stepping";

/** A company's marks for one member. */
const GOOD = 1;
const HIRE = 2;
const OWN = 4;
const CLIENT = 8;
const ROLE = 16;
const FITS = 32;
const FOLLOWED = 64;
const HIDDEN = 128;
const SAVED = 256;
const OPEN = 512;
const WAYS = 1024;
const WARM = 2048;
const LOCKED_WAY = 4096;
const SIGN = 8192;
/** What it says of itself fits the ideal client (countRules hiringFit), and it is no firm that places fractionals: a sign counts there. */
const CLIENTLIKE = 16384;
/** A confirmed fractional hire is on file (lib/fracHires.ts). */
const FRIENDLY = 32768;
/** The member said Not now, and it is not back yet. */
const NOTNOW = 65536;
/** One of the best fits, there because too little else is (targetsModel OPPS_LEAST). */
const FILL = 131072;
/** targetsModel.ts hasWayIn, on the marks: the tab and the "Ways in" filter read the one rule. */
const ANY_WAY = WAYS | WARM | LOCKED_WAY;
/** What the record and the member's profile say; the rest is asked again each time (cheap, and it moves on its own). */
const FROM_RECORD = GOOD | HIRE | ROLE | FITS | CLIENT | CLIENTLIKE | FRIENDLY;

/** What the lists read beside the table: ways in, Warm paths and the pipeline. */
export interface ListInput {
  counts: Record<string, { n: number; first: number; at?: number }> | null;
  warm: readonly WarmRow[] | null;
  lockedAt: readonly string[] | null;
  signs?: readonly string[] | null;
  /** What the sign at each says: read at the ask, so the marks don't hang on it. */
  said?: ReadonlyMap<string, RadarSigView> | null;
  off?: readonly string[] | null;
  /** Where Merlin's picks put a company (targetsModel TargetsInput.picks). */
  picks?: Readonly<Record<string, number>> | null;
  inPipe: ReadonlySet<string>;
  open: ReadonlySet<string>;
}
export interface MemberList {
  /** The fields of the member these marks were made from (practiceKey), and the hour (a role's age reads the clock). */
  key: string;
  hour: number;
  companies: readonly CompanyRec[];
  order: Int32Array;
  marks: Uint32Array;
  x: ListInput;
  warmBy: ReadonlyMap<string, WarmRow>;
  lists: Record<TabK, Uint32Array>;
  hiddenN: number;
  /** What the marks read beside the records, as given: the next list of the same asks only about the records that changed. */
  saved: readonly string[];
  hidden: readonly string[];
  own: ReadonlySet<string>;
  /** Raised lately and new here, for the quick filters: a bit each, worked out when first asked. */
  late?: Uint8Array;
  lateAt?: number;
  /** Each company's words, in this order, once somebody searched. */
  words?: string[];
  /** What each tab's filters offer, once somebody opened the new page on it. */
  choices?: Partial<Record<TabK, CoChoices>>;
}

/**
 * The fields of the member the marks of a record hang on (their own seats and lists are asked again each time). The
 * check reads what the rules read of a member and fails on one that is not here.
 */
export const PRACTICE_FIELDS = ["function", "icp", "clients"] as const satisfies readonly (keyof Me)[];
export const LIST_FIELDS = ["ui3Saved", "ui3Hidden"] as const satisfies readonly (keyof Me)[];
const practiceKey = (me: Me): string => JSON.stringify([me.function ?? null, icpKeyOf(me.icp), (me.clients ?? []).map((c) => c.id)]);

/* ---------- asked once for many companies ---------- */
/** Facts that read the same, as one number. */
const factIds = new Map<string, number>();
const factOf = new WeakMap<CompanyRec, number>();
function factId(c: CompanyRec): number {
  let n = factOf.get(c);
  if (n === undefined) {
    const k = JSON.stringify(coFitFacts(c));
    n = factIds.get(k);
    if (n === undefined) factIds.set(k, (n = factIds.size));
    factOf.set(c, n);
  }
  return n;
}
/** For one ideal client, by facts: the order, a good fit, and every part fits. */
type Fits = Map<number, { order: number; good: boolean; match: boolean; hiring: boolean }>;
const fitsFor = new Map<string, Fits>();
const PRACTICES = 400;
function fitsOf(me: Me): Fits {
  const k = icpKeyOf(me.icp);
  let f = fitsFor.get(k);
  if (f) fitsFor.delete(k);
  else f = new Map();
  fitsFor.set(k, f);
  while (fitsFor.size > PRACTICES) fitsFor.delete(fitsFor.keys().next().value!);
  return f;
}
/** The open role a company has for a function: whether, whether it is one of the function's leaders', since when, and the day a list shows for it. Kept for the hour. */
type Role = { hour: number; mine: boolean; since: string | null; day: string | null } | { hour: number; mine: null };
const roles = new WeakMap<CoInfo, Map<string, Role>>();
function roleOf(i: CoInfo, fn: string | null, hour: number): Role {
  let by = roles.get(i);
  if (!by) roles.set(i, (by = new Map()));
  const k = fn ?? "";
  let r = by.get(k);
  if (!r || r.hour !== hour) {
    const o = openRole(i, fn);
    by.set(k, (r = o ? { hour, mine: o.mine, since: openSince(o.e) ?? null, day: roleDay(o.e) } : { hour, mine: null }));
  }
  return r;
}

/* ---------- a member's marks and lists ---------- */
function* sorted(xs: number[], by: (a: number, b: number) => number): Steps<Uint32Array> {
  return Uint32Array.from(yield* sortSteps(xs, (a, b) => by(a, b) || a - b));
}

const sameIds = (a: readonly string[], b: readonly string[]) => a === b || (a.length === b.length && a.every((x, i) => x === b[i]));
const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a === b || (a.size === b.size && [...a].every((x) => b.has(x)));
/** More changed records than this are asked about with all the others. */
const FEW = 400;

/** The member's lists on this view of theirs. `was`: the ones before, whose unchanged companies are not asked again. */
export const memberList = (companies: readonly CompanyRec[], me: Me, x: ListInput, was: MemberList | null, nowMs = Date.now()): MemberList => runSync(memberListSteps(companies, me, x, was, nowMs));
/** memberList in steps (lib/stepping.ts): the server gives its thread back between them. */
export function* memberListSteps(companies: readonly CompanyRec[], me: Me, x: ListInput, was: MemberList | null, nowMs = Date.now()): Steps<MemberList> {
  const n = companies.length;
  const key = practiceKey(me);
  const hour = Math.floor(nowMs / 3_600_000);
  const saved = me.ui3Saved ?? [];
  const hidden = me.ui3Hidden ?? [];
  const same = was && was.key === key && was.hour === hour ? was : null;
  const fits = fitsOf(me);
  const fn = me.function ?? null;
  const counted = countedFn(fn);
  const clients = new Set((me.clients ?? []).map((c) => c.id));
  const hasIcp = !icpEmpty(me.icp);
  /** The order, and what a record says to this member (FROM_RECORD). */
  const read = (c: CompanyRec, i: CoInfo): [order: number, marks: number] => {
    let m = 0;
    const f = factId(c);
    let p = fits.get(f);
    if (!p) {
      const pf = practiceFit(me.icp, coFitFacts(c));
      fits.set(f, (p = { order: fitOrder(pf), good: isGoodFit({ band: pf.band, client: null }), match: hasIcp && icpMatch(me.icp, c) === "match", hiring: hiringFit(me.icp, coFitFacts(c)) === "fit" }));
    }
    const client = clients.has(c.id);
    if (client) m |= CLIENT;
    else if (p.good) m |= GOOD;
    if (p.match && !isFirm(c)) m |= FITS;
    if (p.hiring && !isFirm(c)) m |= CLIENTLIKE;
    if (fracHires(c, nowMs).n) m |= FRIENDLY;
    const r = roleOf(i, fn, hour);
    if (r.mine !== null) {
      m |= ROLE;
      // The one test of "hiring for the member" (lib/countRules.ts hiringNowTest), in its two parts: the role's only where there is one to ask about.
      if (p.hiring && (!counted || r.mine) && !isFirm(c) && hiringRole(i, me)) m |= HIRE;
    }
    return [client ? -1 : c.empty ? EMPTY_ORDER : p.order, m];
  };

  // Only some records are others, each in its place, and all else is as it was: those are asked about alone.
  if (same && same.companies.length === n && same.x.counts === x.counts && same.x.warm === x.warm && same.x.lockedAt === x.lockedAt && (same.x.signs ?? null) === (x.signs ?? null) && (same.x.off ?? null) === (x.off ?? null) && (same.x.picks ?? null) === (x.picks ?? null) && sameSet(same.x.inPipe, x.inPipe) && sameSet(same.x.open, x.open) && sameIds(same.saved, saved) && sameIds(same.hidden, hidden)) {
    const moved: number[] = [];
    let few = true;
    for (let k = 0; k < n && few; k++) if (companies[k] !== same.companies[k]) few = moved.push(k) <= FEW && companies[k].id === same.companies[k].id;
    if (few) {
      const infos = deriveAll(moved.map((k) => companies[k]));
      const before = deriveAll(moved.map((k) => same.companies[k]));
      const order = same.order.slice();
      const marks = same.marks.slice();
      let stands = true;
      for (let j = 0; j < moved.length && stands; j++) {
        const k = moved[j];
        const c = companies[k];
        const [o, r] = read(c, infos[j]);
        let m = (marks[k] & ~(FROM_RECORD | FOLLOWED | LOCKED_WAY | SIGN)) | r;
        if (c.following) m |= FOLLOWED;
        if (x.lockedAt && c.hidden && x.lockedAt.includes(c.id)) m |= LOCKED_WAY;
        if (r & CLIENTLIKE && x.signs?.includes(c.id)) m |= SIGN;
        // One that would move in a list, or a seat of the member's own that came or went: every list is made again below.
        stands = o === order[k] && m === marks[k] && c.name === same.companies[k].name && isYours(infos[j]) === isYours(before[j]) && sameHires(c, same.companies[k], nowMs);
      }
      if (stands) {
        const next: MemberList = { ...same, companies, x, saved, hidden, order, marks, words: undefined, choices: undefined };
        // The days' bits of the others hold for a minute more; past it they are read again with the clock.
        if (same.late && nowMs - (same.lateAt ?? 0) < LATE_MS && nowMs >= (same.lateAt ?? 0)) {
          next.late = same.late.slice();
          moved.forEach((k, j) => (next.late![k] = lateBits(companies[k], infos[j], marks[k], fn, hour, nowMs)));
        } else next.late = undefined;
        return next;
      }
    }
  }

  yield;
  const order = new Int32Array(n);
  const marks = new Uint32Array(n);
  yield* each(companies, (c) => void isYours(deriveAll([c])[0]));
  const infos = deriveAll(companies as CompanyRec[]);
  /** Where each record was before, worked out only when some moved. */
  let at: Map<CompanyRec, number> | null = null;
  const before = (k: number): number => {
    if (!same) return -1;
    if (same.companies[k] === companies[k]) return k;
    at ??= new Map(same.companies.map((c, j) => [c, j]));
    return at.get(companies[k]) ?? -1;
  };
  const own = ownCompanyIds({ clients: me.clients, yours: yoursOf(infos) });
  const savedSet = new Set(saved);
  const hiddenSet = new Set(hidden);
  const warmBy = new Map((x.warm ?? []).map((r) => [r.id, r]));
  const lockedAt = new Set(x.lockedAt ?? []);
  const signs = new Set(x.signs ?? []);
  const off = new Set(x.off ?? []);
  let hiddenN = 0;
  /** Every company where it was, with the marks, the order, the name and the ways in it had: the lists are the ones before. */
  let unmoved = !!same && same.companies.length === n && same.x.counts === x.counts && (same.x.picks ?? null) === (x.picks ?? null) && sameSet(same.x.inPipe, x.inPipe);
  for (let k = 0; k < n; k++) {
    if ((k & STEP_EVERY) === STEP_EVERY) yield;
    const c = companies[k];
    const j = before(k);
    let m: number;
    if (j >= 0) {
      order[k] = same!.order[j];
      m = same!.marks[j] & FROM_RECORD;
    } else [order[k], m] = read(c, infos[k]);
    const id = c.id;
    if (own.has(id)) m |= OWN;
    if (c.following) m |= FOLLOWED;
    if (hiddenSet.has(id)) {
      m |= HIDDEN;
      hiddenN++;
    }
    if (savedSet.has(id)) m |= SAVED;
    if (x.open.has(id)) m |= OPEN;
    if (x.counts && x.counts[id]?.n) m |= WAYS;
    if (warmBy.size && isWarm(warmBy.get(id))) m |= WARM;
    if (lockedAt.size && c.hidden && lockedAt.has(id)) m |= LOCKED_WAY;
    if (signs.size && m & CLIENTLIKE && signs.has(id)) m |= SIGN;
    if (off.size && off.has(id)) m |= NOTNOW;
    marks[k] = m;
    if (unmoved && (m !== (same!.marks[k] & ~FILL) || order[k] !== same!.order[k] || (c !== same!.companies[k] && (c.name !== same!.companies[k].name || !sameHires(c, same!.companies[k], nowMs))))) unmoved = false;
  }
  if (unmoved) return { key, hour, companies, order, marks: same!.marks, x, warmBy, hiddenN, saved, hidden, own, lists: same!.lists };
  yield;
  const rank = yield* rankSteps(companies);
  yield;
  const pick = (k: number) => x.picks?.[companies[k].id] ?? 0;
  if (x.picks && hasIcp) {
    let have = 0;
    const more: number[] = [];
    for (let k = 0; k < n; k++) {
      if (isOpp(marks[k])) have++;
      else if (marks[k] & CLIENTLIKE && !(marks[k] & (HIDDEN | CLIENT | OWN | NOTNOW)) && pick(k) >= 0 && !x.inPipe.has(companies[k].id)) more.push(k);
    }
    if (have < OPPS_LEAST) for (const k of more.sort((a, b) => order[b] - order[a] || (marks[b] & ROLE) - (marks[a] & ROLE) || rank[a] - rank[b] || a - b).slice(0, OPPS_LEAST - have)) marks[k] |= FILL;
  }
  const all: number[] = [];
  const opps: number[] = [];
  const mine: number[] = [];
  const watching: number[] = [];
  const friendly: number[] = [];
  const hiring: number[] = [];
  for (let k = 0; k < n; k++) {
    const m = marks[k];
    if (!(m & HIDDEN)) all.push(k);
    if (isOpp(m)) opps.push(k);
    if (isSaved(m)) mine.push(k);
    if (m & FOLLOWED) watching.push(k);
    if (isFriendly(m)) friendly.push(k);
    if (!(m & HIDDEN) && hires(m)) hiring.push(k);
  }
  yield;
  const hiredN = (k: number) => fracHires(companies[k], nowMs).n;
  const hiredAt = (k: number) => startMs(fracHires(companies[k], nowMs).last);
  const ways = (k: number) => (marks[k] & WAYS ? x.counts![companies[k].id].n : 0);
  return {
    key, hour, companies, order, marks, x, warmBy, hiddenN, saved, hidden, own,
    lists: {
      all: yield* sorted(all, (a, b) => order[b] - order[a] || (marks[b] & ROLE) - (marks[a] & ROLE) || rank[a] - rank[b]),
      opps: yield* sorted(opps, (a, b) => pick(b) - pick(a) || order[b] - order[a] || (marks[b] & HIRE) - (marks[a] & HIRE) || ways(b) - ways(a) || rank[a] - rank[b]),
      saved: Uint32Array.from(mine),
      watching: Uint32Array.from(watching),
      friendly: yield* sorted(friendly, (a, b) => hiredN(b) - hiredN(a) || hiredAt(b) - hiredAt(a) || rank[a] - rank[b]),
      hiring: yield* sorted(hiring, (a, b) => order[b] - order[a] || ways(b) - ways(a) || rank[a] - rank[b]),
    },
  };
}
/** The same hires, as Fractional Friendly orders them. */
const sameHires = (a: CompanyRec, b: CompanyRec, nowMs: number): boolean => ((x, y) => x.n === y.n && x.last === y.last)(fracHires(a, nowMs), fracHires(b, nowMs));
/** The companies with a seat of the member's own on them, kept with the record's info. */
const yours = new WeakMap<CoInfo, boolean>();
function isYours(i: CoInfo): boolean {
  let y = yours.get(i);
  if (y === undefined) yours.set(i, (y = i.engs.some((e) => e.yours)));
  return y;
}
const yoursOf = (infos: readonly CoInfo[]): string[] => infos.filter(isYours).map((i) => i.c.id);
/** Hiring for the member's expertise, never at a company of their own (targetsModel baseRows): HIRE alone is the record's. */
const hires = (m: number) => !!(m & HIRE) && !(m & OWN);
/** targetsModel.ts TAB_HAS, on the marks. */
const isFriendly = (m: number) => !!(m & FRIENDLY) && !(m & (HIDDEN | CLIENT | OWN));
const isOpp = (m: number) => !(m & (HIDDEN | CLIENT | OWN | NOTNOW)) && (!!(m & (HIRE | SIGN | FILL)) || (!!(m & GOOD) && !!(m & ANY_WAY)));
const isSaved = (m: number) => !!(m & OPEN) || (!!(m & SAVED) && !(m & OWN));

const NEW = 1;
const RAISED12 = 2;
const RAISED36 = 4;
const LATE_MS = 60_000;
/** What the quick filters read of a record's days (they move with the clock). */
function lateBits(c: CompanyRec, i: CoInfo, m: number, fn: string | null, hour: number, nowMs: number): number {
  let b = 0;
  if (m & HIRE) {
    const r = roleOf(i, fn, hour);
    if (r.mine !== null && freshIso(r.since, nowMs)) b |= NEW;
  }
  if (c.funding) {
    if (raisedWithin(c.funding, 12, nowMs)) b |= RAISED12;
    if (raisedWithin(c.funding, 36, nowMs)) b |= RAISED36;
  }
  return b;
}
/** Every record's, once a list, on its first ask. */
function lateOf(l: MemberList, fn: string | null, nowMs: number): Uint8Array {
  if (l.late) return l.late;
  const infos = deriveAll(l.companies as CompanyRec[]);
  l.lateAt = nowMs;
  return (l.late = Uint8Array.from(l.companies, (c, k) => lateBits(c, infos[k], l.marks[k], fn, l.hour, nowMs)));
}
/** What an ask of this list reads of every record and nobody asked for yet, in steps: listAsk then only counts. */
export function* askSteps(l: MemberList, me: Me, a: TargetsAsk, nowMs = Date.now()): Steps<void> {
  if (!l.late) {
    const late = new Uint8Array(l.companies.length);
    for (let k = 0; k < late.length; k++) {
      if ((k & STEP_EVERY) === STEP_EVERY) yield;
      late[k] = lateBits(l.companies[k], deriveAll([l.companies[k]])[0], l.marks[k], me.function ?? null, l.hour, nowMs);
    }
    if (!l.late) {
      l.lateAt = nowMs;
      l.late = late;
    }
  }
  if (a.q && !l.words) {
    const words: string[] = [];
    yield* each(l.companies, (c) => void words.push(wordsOf(deriveAll([c])[0])));
    l.words ??= words;
  }
}
/** targetsModel.ts QF_TESTS, on the marks. */
function passes(m: number, late: number, qf: QF): boolean {
  switch (qf) {
    case "fit":
      return !!(m & GOOD);
    case "hiring":
      return hires(m);
    case "warm":
      return !!(m & ANY_WAY);
    case "new":
      return hires(m) && !!(late & NEW);
    case "raised12":
      return !!(late & RAISED12);
    case "raised36":
      return !!(late & RAISED36);
  }
}
const CHIPS: readonly QF[] = ["fit", "hiring", "warm", "new", "raised12", "raised36"];

/** A company's words in lower case, once a record. */
const words = new WeakMap<CoInfo, string>();
const wordsOf = (i: CoInfo): string => {
  let w = words.get(i);
  if (w === undefined) words.set(i, (w = i.hay.toLowerCase()));
  return w;
};

/** The sign at a company, where it counts for this member (targetsModel targetRows). */
const saidAt = (l: MemberList, k: number) => (l.marks[k] & SIGN && !(l.marks[k] & OWN) ? l.x.said?.get(l.companies[k].id) : null);
/** targetsModel rowSig, on the marks. */
export const sigAt = (l: MemberList, k: number): Sig | null => sigOf(hires(l.marks[k]), saidAt(l, k), isOpp(l.marks[k]));

/** The list an ask names (targetsList): its companies' places in `companies`, and every count the page shows (targetsCounts). */
export function listAsk(l: MemberList, me: Me, a: TargetsAsk, nowMs = Date.now()): { rows: Uint32Array; counts: TargetsCounts } {
  const { marks, companies, lists } = l;
  const fn = me.function ?? null;
  let base = lists[a.tab];
  if (a.hired) base = base.filter((k) => hiredPass(companies[k], a.hired!, nowMs));
  if (a.tile === "hiring") base = base.filter((k) => hires(marks[k]));
  if (a.tile === "ideal") base = base.filter((k) => !!(marks[k] & GOOD) && !(marks[k] & OWN));
  if (a.q) {
    const text = (l.words ??= deriveAll(companies as CompanyRec[]).map(wordsOf));
    base = base.filter((k) => text[k].includes(a.q));
  }
  if (a.f) base = base.filter((k) => passesFacts(a.f!, coFactsOf(companies[k]), !!(marks[k] & ANY_WAY), l.x.counts?.[companies[k].id]?.at ?? 0));
  const late = lateOf(l, fn, nowMs);
  let rows = a.qf ? base.filter((k) => passes(marks[k], late[k], a.qf!)) : base;
  const f = a.f;
  const said = (k: number) => saidAt(l, k);
  const sig = (k: number) => sigAt(l, k);
  if (f?.sig) rows = rows.filter((k) => sig(k) === f.sig);
  if (f?.sort) {
    const turn = f.rev ? -1 : 1;
    const days = new Map<number, string>();
    const since = (k: number) => ((r) => (r.mine === null ? null : r.day))(roleOf(deriveAll([companies[k]])[0], fn, l.hour));
    if (f.sort === "date") for (const k of rows) days.set(k, dayOf({ hire: hires(marks[k]), since: since(k), said: said(k), fits: isOpp(marks[k]) && !!l.x.counts?.[companies[k].id]?.at }));
    const by =
      f.sort === "fit" ? (x: number, y: number) => turn * (l.order[y] - l.order[x])
      : f.sort === "name" ? (x: number, y: number) => turn * companies[x].name.localeCompare(companies[y].name)
      : byOrder<number>(f.sort, !!f.rev, { day: (k) => days.get(k)!, facts: (k) => coFactsOf(companies[k]) })!;
    rows = Uint32Array.from(Array.from(rows).sort(by));
  } else if (f && a.tab === "opps" && !f.sig) rows = Uint32Array.from(mixed(Array.from(rows), sig, (k) => l.order[k], (k) => l.x.picks?.[companies[k].id] ?? 0));
  const sigs = f && (Object.fromEntries(SIGS.map((k) => [k, 0])) as Record<Sig, number>);
  if (sigs)
    for (const k of base) {
      const g = sig(k);
      if (g) sigs[g]++;
    }
  const qf = Object.fromEntries(CHIPS.map((c) => [c, 0])) as Record<QF, number>;
  for (const c of CHIPS) for (const k of base) if (passes(marks[k], late[k], c)) qf[c]++;
  let ideal = 0;
  let fit = 0;
  let hiring = 0;
  for (const k of lists.all) {
    const m = marks[k];
    if (m & GOOD && !(m & OWN)) {
      ideal++;
      if (m & FITS) fit++;
    }
    if (hires(m)) hiring++;
  }
  let savedOnly = 0;
  for (const k of lists.saved) if (!(marks[k] & OPEN)) savedOnly++;
  return {
    rows,
    counts: {
      tabs: { opps: lists.opps.length, all: lists.all.length, saved: lists.saved.length, watching: lists.watching.length, friendly: lists.friendly.length, hiring: lists.hiring.length },
      qf, ideal, fit: icpEmpty(me.icp) ? null : fit, hiring, hiddenN: l.hiddenN, n: rows.length, savedOnly,
      ...(sigs ? { sigs, choices: ((l.choices ??= {})[a.tab] ??= choicesOf(Array.from(lists[a.tab], (k) => coFactsOf(companies[k])))) } : {}),
    },
  };
}

/**
 * About what a member's ways in and lists hold that nothing else does, in bytes: the arrays to the byte, the rest at what it
 * measured. `alone`: the bytes of the records built for this member alone (lib/table.ts recordsAlone: what they opened, follow or
 * added), nearly all of it: about 9 KB each. At 36 bytes a company of the table, whatever was theirs, a member with 80 of them
 * counted for a third of what their lists held, and one with 490 for a tenth (Dec 25, 2026).
 */
export const waysBytes = (x: Pick<ListInput, "counts" | "warm" | "lockedAt" | "signs" | "off" | "picks">): number =>
  500 + (x.picks ? Object.keys(x.picks).length * 60 : 0) + (x.counts ? Object.keys(x.counts).length * 110 : 0) + (x.warm?.length ?? 0) * 900 + ((x.lockedAt?.length ?? 0) + (x.signs?.length ?? 0) + (x.off?.length ?? 0)) * 16;
export const listBytes = (l: MemberList, alone: number): number =>
  2_000 + alone + l.companies.length * 8 + l.order.byteLength + l.marks.byteLength + (l.words?.length ?? 0) * 8 + l.warmBy.size * 48 + (l.x.inPipe.size + l.x.open.size) * 40 +
  Object.values(l.lists).reduce((n, a) => n + a.byteLength, 0);

/** One row beside its company (lib/targetsPage.ts TargetsRowWire). */
export const rowAt = (l: MemberList, k: number) => {
  const c = l.companies[k];
  const m = l.marks[k];
  return { c, wire: { id: c.id, own: !!(m & OWN), ways: l.x.counts?.[c.id] ?? null, warm: l.warmBy.get(c.id) ?? null, lockedWay: !!(m & LOCKED_WAY), inPipe: l.x.inPipe.has(c.id), open: !!(m & OPEN) } };
};
