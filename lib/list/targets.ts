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
import { coFitFacts, deriveAll, icpEmpty, icpKeyOf, icpMatch, isFirm, openSince, type CoInfo } from "@/app/post/model";
import { fitOrder, practiceFit } from "../idealClient";
import { freshIso, isGoodFit, isWarm, openRole } from "@/app/post/ui3/model";
import type { QF, TabK, TargetsAsk, TargetsCounts } from "@/app/post/ui3/targetsModel";
import type { WarmRow } from "../paths/types";
import { rankOf } from "./names";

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
/** What the record and the member's profile say; the rest is asked again each time (cheap, and it moves on its own). */
const FROM_RECORD = GOOD | HIRE | ROLE | FITS | CLIENT;

/** What the lists read beside the table: ways in, Warm paths and the pipeline. */
export interface ListInput {
  counts: Record<string, { n: number; first: number }> | null;
  warm: readonly WarmRow[] | null;
  lockedAt: readonly string[] | null;
  inPipe: ReadonlySet<string>;
  open: ReadonlySet<string>;
}
export interface MemberList {
  /** The fields of the member these marks were made from (practiceKey), and the hour (a role's age reads the clock). */
  key: string;
  hour: number;
  companies: readonly CompanyRec[];
  order: Int32Array;
  marks: Uint16Array;
  x: ListInput;
  warmBy: ReadonlyMap<string, WarmRow>;
  lists: Record<TabK, Uint32Array>;
  hiddenN: number;
  /** Each company's words, in this order, once somebody searched. */
  words?: string[];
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
/** The open role a company has for a function: whether, whether it is one of the function's leaders', and since when. Kept for the hour. */
type Role = { hour: number; mine: boolean; since: string | null } | { hour: number; mine: null };
const roles = new WeakMap<CoInfo, Map<string, Role>>();
function roleOf(i: CoInfo, fn: string | null, hour: number): Role {
  let by = roles.get(i);
  if (!by) roles.set(i, (by = new Map()));
  const k = fn ?? "";
  let r = by.get(k);
  if (!r || r.hour !== hour) {
    const o = openRole(i, fn);
    by.set(k, (r = o ? { hour, mine: o.mine, since: openSince(o.e) ?? null } : { hour, mine: null }));
  }
  return r;
}

/* ---------- a member's marks and lists ---------- */
const sorted = (xs: number[], by: (a: number, b: number) => number): Uint32Array => Uint32Array.from(xs.sort((a, b) => by(a, b) || a - b));

/** The member's lists on this view of theirs. `was`: the ones before, whose unchanged companies are not asked again. */
export function memberList(companies: readonly CompanyRec[], me: Me, x: ListInput, was: MemberList | null, nowMs = Date.now()): MemberList {
  const n = companies.length;
  const key = practiceKey(me);
  const hour = Math.floor(nowMs / 3_600_000);
  const order = new Int32Array(n);
  const marks = new Uint16Array(n);
  const infos = deriveAll(companies as CompanyRec[]);
  const same = was && was.key === key && was.hour === hour ? was : null;
  /** Where each record was before, worked out only when some moved. */
  let at: Map<CompanyRec, number> | null = null;
  const before = (k: number): number => {
    if (!same) return -1;
    if (same.companies[k] === companies[k]) return k;
    at ??= new Map(same.companies.map((c, j) => [c, j]));
    return at.get(companies[k]) ?? -1;
  };
  const fits = fitsOf(me);
  const fn = me.function ?? null;
  const counted = countedFn(fn);
  const clients = new Set((me.clients ?? []).map((c) => c.id));
  const own = ownCompanyIds({ clients: me.clients, yours: yoursOf(infos) });
  const hasIcp = !icpEmpty(me.icp);
  const saved = new Set(me.ui3Saved ?? []);
  const hidden = new Set(me.ui3Hidden ?? []);
  const warmBy = new Map((x.warm ?? []).map((r) => [r.id, r]));
  const lockedAt = new Set(x.lockedAt ?? []);
  let hiddenN = 0;
  /** Every company where it was, with the marks, the order, the name and the ways in it had: the lists are the ones before. */
  let unmoved = !!same && same.companies.length === n && same.x.counts === x.counts;
  for (let k = 0; k < n; k++) {
    const c = companies[k];
    const j = before(k);
    let m: number;
    if (j >= 0) {
      order[k] = same!.order[j];
      m = same!.marks[j] & FROM_RECORD;
    } else {
      m = 0;
      const f = factId(c);
      let p = fits.get(f);
      if (!p) {
        const pf = practiceFit(me.icp, coFitFacts(c));
        fits.set(f, (p = { order: fitOrder(pf), good: isGoodFit({ band: pf.band, client: null }), match: hasIcp && icpMatch(me.icp, c) === "match", hiring: hiringFit(me.icp, coFitFacts(c)) === "fit" }));
      }
      const client = clients.has(c.id);
      order[k] = client ? -1 : p.order;
      if (client) m |= CLIENT;
      else if (p.good) m |= GOOD;
      if (p.match && !isFirm(c)) m |= FITS;
      const r = roleOf(infos[k], fn, hour);
      if (r.mine !== null) {
        m |= ROLE;
        // The one test of "hiring for the member" (lib/countRules.ts hiringNowTest), in its two parts: the role's only where there is one to ask about.
        if (p.hiring && (!counted || r.mine) && !isFirm(c) && hiringRole(infos[k], me)) m |= HIRE;
      }
    }
    const id = c.id;
    if (own.has(id)) m |= OWN;
    if (c.following) m |= FOLLOWED;
    if (hidden.has(id)) {
      m |= HIDDEN;
      hiddenN++;
    }
    if (saved.has(id)) m |= SAVED;
    if (x.open.has(id)) m |= OPEN;
    if (x.counts && x.counts[id]?.n) m |= WAYS;
    if (warmBy.size && isWarm(warmBy.get(id))) m |= WARM;
    if (lockedAt.size && c.hidden && lockedAt.has(id)) m |= LOCKED_WAY;
    marks[k] = m;
    if (unmoved && (m !== same!.marks[k] || order[k] !== same!.order[k] || (c !== same!.companies[k] && c.name !== same!.companies[k].name))) unmoved = false;
  }
  if (unmoved) return { key, hour, companies, order, marks, x, warmBy, hiddenN, lists: same!.lists };
  const rank = rankOf(companies);
  const all: number[] = [];
  const opps: number[] = [];
  const mine: number[] = [];
  const watching: number[] = [];
  for (let k = 0; k < n; k++) {
    const m = marks[k];
    if (!(m & HIDDEN)) all.push(k);
    if (isOpp(m)) opps.push(k);
    if (isSaved(m)) mine.push(k);
    if (m & FOLLOWED) watching.push(k);
  }
  const ways = (k: number) => (marks[k] & WAYS ? x.counts![companies[k].id].n : 0);
  return {
    key, hour, companies, order, marks, x, warmBy, hiddenN,
    lists: {
      all: sorted(all, (a, b) => order[b] - order[a] || (marks[b] & ROLE) - (marks[a] & ROLE) || rank[a] - rank[b]),
      opps: sorted(opps, (a, b) => order[b] - order[a] || (marks[b] & HIRE) - (marks[a] & HIRE) || ways(b) - ways(a) || rank[a] - rank[b]),
      saved: Uint32Array.from(mine),
      watching: Uint32Array.from(watching),
    },
  };
}
/** The companies with a seat of the member's own on them, kept with the record's info. */
const yours = new WeakMap<CoInfo, boolean>();
function yoursOf(infos: readonly CoInfo[]): string[] {
  const out: string[] = [];
  for (const i of infos) {
    let y = yours.get(i);
    if (y === undefined) yours.set(i, (y = i.engs.some((e) => e.yours)));
    if (y) out.push(i.c.id);
  }
  return out;
}
/** Hiring for the member's expertise, never at a company of their own (targetsModel baseRows): HIRE alone is the record's. */
const hires = (m: number) => !!(m & HIRE) && !(m & OWN);
/** targetsModel.ts TAB_HAS, on the marks. */
const isOpp = (m: number) => !(m & (HIDDEN | CLIENT | OWN)) && (!!(m & HIRE) || (!!(m & GOOD) && !!(m & (WAYS | WARM | LOCKED_WAY))));
const isSaved = (m: number) => !!(m & OPEN) || (!!(m & SAVED) && !(m & OWN));

/** targetsModel.ts QF_TESTS, on the marks. */
function passes(l: MemberList, fn: string | null, k: number, qf: QF, nowMs: number): boolean {
  const m = l.marks[k];
  switch (qf) {
    case "fit":
      return !!(m & GOOD);
    case "hiring":
      return hires(m);
    case "warm":
      return !!(m & (WARM | LOCKED_WAY));
    case "new": {
      if (!hires(m)) return false;
      const r = roleOf(deriveAll([l.companies[k]])[0], fn, l.hour);
      return r.mine !== null && freshIso(r.since, nowMs);
    }
    case "raised12":
      return raisedWithin(l.companies[k].funding, 12, nowMs);
    case "raised36":
      return raisedWithin(l.companies[k].funding, 36, nowMs);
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

/** The list an ask names (targetsList): its companies' places in `companies`, and every count the page shows (targetsCounts). */
export function listAsk(l: MemberList, me: Me, a: TargetsAsk, nowMs = Date.now()): { rows: Uint32Array; counts: TargetsCounts } {
  const { marks, companies, lists } = l;
  const fn = me.function ?? null;
  let base = lists[a.tab];
  if (a.tile === "hiring") base = base.filter((k) => hires(marks[k]));
  if (a.tile === "ideal") base = base.filter((k) => !!(marks[k] & GOOD) && !(marks[k] & OWN));
  if (a.q) {
    const text = (l.words ??= deriveAll(companies as CompanyRec[]).map(wordsOf));
    base = base.filter((k) => text[k].includes(a.q));
  }
  const rows = a.qf ? base.filter((k) => passes(l, fn, k, a.qf!, nowMs)) : base;
  const qf = Object.fromEntries(CHIPS.map((c) => [c, 0])) as Record<QF, number>;
  for (const k of base) for (const c of CHIPS) if (passes(l, fn, k, c, nowMs)) qf[c]++;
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
      tabs: { opps: lists.opps.length, all: lists.all.length, saved: lists.saved.length, watching: lists.watching.length },
      qf, ideal, fit: icpEmpty(me.icp) ? null : fit, hiring, hiddenN: l.hiddenN, n: rows.length, savedOnly,
    },
  };
}

/**
 * About what a member's ways in and lists hold that nothing else does, in bytes: the arrays to the byte, the rest at what it
 * measured. The most of it is the member's own copies of records (what they opened, follow or added), 36 bytes a company of the
 * table (25 production-shaped members at 24,000 companies: 0.76 MB of the 1 MB each).
 */
export const waysBytes = (x: Pick<ListInput, "counts" | "warm" | "lockedAt">): number =>
  500 + (x.counts ? Object.keys(x.counts).length * 110 : 0) + (x.warm?.length ?? 0) * 900 + (x.lockedAt?.length ?? 0) * 16;
export const listBytes = (l: MemberList): number =>
  2_000 + l.companies.length * 36 + l.order.byteLength + l.marks.byteLength + (l.words?.length ?? 0) * 8 + l.warmBy.size * 48 + (l.x.inPipe.size + l.x.open.size) * 40 +
  Object.values(l.lists).reduce((n, a) => n + a.byteLength, 0);

/** One row beside its company (lib/targetsPage.ts TargetsRowWire). */
export const rowAt = (l: MemberList, k: number) => {
  const c = l.companies[k];
  const m = l.marks[k];
  return { c, wire: { id: c.id, own: !!(m & OWN), ways: l.x.counts?.[c.id] ?? null, warm: l.warmBy.get(c.id) ?? null, lockedWay: !!(m & LOCKED_WAY), inPipe: l.x.inPipe.has(c.id), open: !!(m & OPEN) } };
};
