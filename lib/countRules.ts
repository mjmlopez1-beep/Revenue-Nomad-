/**
 * The four numbers a member sees on many screens, each with one rule (production audit 2026-12-07:
 * people you know read 1,221, 1,209, 1,173 and 11,998; warm paths 48, 300 and 684; companies hiring
 * 10, 12 and 15 roles; seats 21,267 and 1,985). The server works each out once (lib/counts.ts) and
 * ships it with the list it belongs to; every screen, the connector and the emails read that one
 * number. Where two numbers are different things, both are said in plain words at the point shown
 * ("11,998 LinkedIn connections, 1,221 at companies on Merlin").
 *
 *   People you know   everyone the member knows at a company on Merlin, from all their sources merged
 *                     (one entry a person), never the member, never someone set aside as "Not a
 *                     relationship". Those at companies still locked for them count too (never listed).
 *   Warm paths        companies with a warm way in, the one layered number (lib/paths/layers.ts): someone
 *                     the member knows is there, a fractional they are connected with holds or held a
 *                     seat there, or one of those can reach someone there. Open and locked together,
 *                     over every company, whether or not it fits the ideal client. Never a cold note.
 *   Companies hiring  companies that fit the ideal client (any company with none set) with an open
 *                     fractional role in the member's function (any function while they have none),
 *                     never a recruiter's posting, never one they hid, never one of their own (a client,
 *                     a seat that is theirs: ownCompanyIds), as Companies' rows say (hiringNowTest). The ones
 *                     outside the ideal client are counted apart. Roles are counted apart and always
 *                     called roles.
 *   Seats             the seat records on file in the member's table (open roles included, as the
 *                     Seats list holds them). Worked out for the server's own use: never shown, since
 *                     it is the size of the whole table (scopedCount below). A filtered list says its
 *                     own count, never "N of M".
 *
 * Pure and client safe: no state, no environment. lib/counts.ts is the server's side.
 */
import { isRecruiterPosting, openRole } from "@/app/post/ui3/model";
import { coFitFacts, isHiringRole, isFirm, namedFn, shown, type CoInfo, isDemandRole } from "@/app/post/model";
import { crystalFits, icpIsBlank, nearIcp, type FitFacts } from "./idealClient";
import { ownCompanyIds } from "./matchRules";
import { isLeadOpening, roleGeoOk } from "./roleLevel";
import { minFitOk } from "./fitFloor";
import { runSync, STEP_EVERY, type Steps } from "./stepping";
import type { Icp } from "./tableTypes";
import type { PathSource } from "./paths/types";

/* ---------- the counts ---------- */

export interface PeopleCount {
  /** People you know at companies on Merlin, open and locked together: the one number every screen shows. */
  known: number;
  /** Of those, the ones listed (at companies the member can see, or a fellow member). */
  listed: number;
  /** Of those, the ones at companies still locked for the member: counted, never listed. */
  atLocked: number;
  /** Of `known`, how many came from each source (a person from two sources counts under both). */
  bySource: Record<PathSource, number>;
  /** Rows in the member's own files, whether or not they are at a company on Merlin. */
  files: { linkedin: number | null; csv: number | null };
}

export interface WarmCount {
  /** Companies with a warm way in, open and locked together: the one number every screen shows. */
  companies: number;
  /** Of those, the ones the member can see and act on now. */
  open: number;
  /** Of those, the ones at companies still locked for the member. */
  locked: number;
  /** Every company Every way in lists: the ones that fit the member, warm or cold, and the ones with a warm path. */
  fitting: number;
}

export interface HiringCount {
  /**
   * Companies that fit the ideal client with an open fractional role in the member's function now (any company while
   * they have no ideal client, any function while they have none): "fit and hiring a Sales leader now", the one number
   * onboarding, Home, Companies, Hiring now and the connector say (hiringNowTest).
   */
  companies: number;
  /** Those companies' open roles in the function, counted as roles. */
  roles: number;
  /** The function counted, or null for every function. */
  fn: string | null;
  /** Companies hiring in the function outside the ideal client (never in `companies`). */
  outside: number;
  /** Of `outside`, the ones close to the ideal client (lib/idealClient.ts nearIcp): Hiring now's "Close to your ideal client". */
  close: number;
  /** The ideal client was applied (one is set). */
  icp: boolean;
}

export interface SeatCount {
  /** Seat records on file in the member's table, open roles included (the Seats list). */
  onFile: number;
  /** Of those, the open roles. */
  openRoles: number;
}

export interface MemberCounts {
  people: PeopleCount | null;
  warm: WarmCount | null;
  hiring: HiringCount;
  seats: SeatCount;
}

export const EMPTY_SOURCES = (): Record<PathSource, number> => ({ linkedin: 0, csv: 0, google: 0, messages: 0 });

/** A function the counts can name: never "Other" or "Executive" (they name no seat). */
export const countedFn = (fn: string | null | undefined): string | null => namedFn(fn ?? null);

/** Hiring now is scoped by the member's function or ideal client. With neither it counts every open role on Merlin, so no number shows. */
export const hiringScoped = (me: { function?: string | null; icp?: Icp | null }): boolean => !!countedFn(me.function ?? null) || !icpIsBlank(me.icp ?? null);

/** The member as the hiring count reads them. */
export type HiringMe = { function?: string | null; icp?: Icp | null; ui3Hidden?: readonly string[] | null; clients?: readonly { id: string }[] | null };

/**
 * Where a company stands for "hiring now" (data audit 2026-12-12: onboarding said 0 hiring for Sales, Home said ten):
 *   "fit"     an open fractional role in the member's function (any function with none set) at a company that fits the
 *             ideal client by Crystal Ball's rule (lib/idealClient.ts crystalFits), or at any company with no ideal client
 *   "close"   the same role at a company close to the ideal client (nearIcp): listed apart, under its own heading
 *   "outside" the same role at a company outside the ideal client
 *   null      no such role (a recruiter's posting and a full-time job never count), or a fractional firm
 * The one test behind every "hiring now" number and list: onboarding, Home, Companies, Hiring now, the connector.
 */
export function hiringNowTest(i: CoInfo, me: HiringMe): "fit" | "close" | "outside" | null {
  if (isFirm(i.c)) return null;
  if (!hiringRole(i, me)) return null;
  return hiringFit(me.icp, coFitFacts(i.c));
}
/** The role's part of hiringNowTest: a role open for the member's function that is one to count. */
export function hiringRole(i: CoInfo, me: HiringMe): boolean {
  const fn = countedFn(me.function ?? null);
  const r = openRole(i, me.function ?? null);
  // A leader's opening only (lib/roleLevel.ts, owner Dec 21, 2026): r.mine is a lead-level title in the function, still
  // listed. A title that names a place outside the member's countries ("VP Sales, EMEA") is not hiring for them.
  if (!r || (fn && !r.mine)) return false;
  return roleGeoOk(shown(r.e.cells.role), me.icp?.countries);
}
/** The ideal client's part of hiringNowTest: what the company's facts say, whatever its role (lib/list/targets.ts asks it once for facts that read the same). */
export function hiringFit(icp: Icp | null | undefined, facts: FitFacts): "fit" | "close" | "outside" {
  if (icpIsBlank(icp)) return "fit";
  // The first three's minimum fit (lib/firstThree.ts minFitOk): a company where too little of the ideal client is on file
  // to say it fits is close, never counted as a fit.
  if (crystalFits(icp, facts)) return minFitOk(icp, facts) ? "fit" : "close";
  return nearIcp(icp, facts) ? "close" : "outside";
}

/**
 * Companies hiring: "fit and hiring in your function now" (hiringNowTest), with the ones outside the ideal client counted
 * apart. Never a company the member hid from their lists, and never one of their own (ownCompanyIds: a client, a seat on
 * the record that is theirs), so the count agrees with Companies' rows (targetsModel baseRows).
 */
export const hiringOf = (infos: readonly CoInfo[], me: HiringMe): HiringCount => runSync(hiringSteps(infos, me));
/** hiringOf in steps (lib/stepping.ts), for the server: every company of the member's table is read. */
export function* hiringSteps(infos: readonly CoInfo[], me: HiringMe): Steps<HiringCount> {
  const fn = countedFn(me.function ?? null);
  const hidden = new Set(me.ui3Hidden ?? []);
  const own = ownCompanyIds({ clients: me.clients, yours: infos.filter((i) => i.engs.some((e) => e.yours)).map((i) => i.c.id) });
  const nowMs = Date.now();
  let companies = 0;
  let roles = 0;
  let outside = 0;
  let close = 0;
  let at = 0;
  yield;
  for (const i of infos) {
    if ((++at & STEP_EVERY) === 0) yield;
    if (hidden.has(i.c.id) || own.has(i.c.id)) continue;
    const t = hiringNowTest(i, me);
    if (!t) continue;
    if (t !== "fit") {
      outside++;
      if (t === "close") close++;
      continue;
    }
    companies++;
    roles += i.engs.filter((e) => isHiringRole(e) && !isRecruiterPosting(e) && (!fn || (shown(e.cells.function) === fn && isLeadOpening(e, nowMs, me.icp?.countries)))).length;
  }
  return { companies, roles, fn, outside, close, icp: !icpIsBlank(me.icp) };
}

/** Seats: the records the member's Seats list holds, open roles counted apart. */
export function seatsOf(infos: readonly CoInfo[]): SeatCount {
  let onFile = 0;
  let openRoles = 0;
  for (const i of infos) {
    onFile += i.engs.length;
    openRoles += i.engs.filter(isDemandRole).length;
  }
  return { onFile, openRoles };
}

/* ---------- the words, said one way ---------- */

const n = (x: number) => x.toLocaleString("en-US");
/**
 * "1,221 contacts and connections": words true of everyone counted. A LinkedIn connection never in touch is one of them, so
 * no line beside a total says "people you know" or "warm" (owner, Dec 23, 2026).
 */
export const peopleWords = (k: number) => `${n(k)} ${k === 1 ? "contact or connection" : "contacts and connections"}`;
/** "1,221 people you know at companies on Merlin". */
/**
 * People's "People I know" beside the one known count (QA audit DATA-1: 1,221 on Home, 1,209 on People, one label).
 * The page lists a part of everyone the member knows: the people at companies still locked are counted, never listed,
 * and the list in use and its filters can leave some out. Null when the list is all of them.
 *   "18 of the 38 people you know at companies on Merlin are in this list. 14 are at companies still locked for you. 6 are outside the list or filters in use."
 */
export function knownPartWords(listed: number, c: Pick<PeopleCount, "known" | "atLocked">): string | null {
  if (listed >= c.known) return null;
  const locked = Math.min(c.atLocked, c.known - listed);
  const rest = c.known - listed - locked;
  return [
    `${n(listed)} of the ${knownLine(c.known)} ${listed === 1 ? "is" : "are"} in this list.`,
    locked ? `${n(locked)} ${locked === 1 ? "is at a company" : "are at companies"} still locked for you.` : "",
    rest ? `${n(rest)} ${rest === 1 ? "is" : "are"} outside the list or filters in use.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
export const knownLine = (k: number) => `${peopleWords(k)} at companies on Merlin`;
/**
 * A file's own line, its rows and the people from it at companies on Merlin, named apart so the two never read as one
 * count: "11,998 LinkedIn connections, 1,150 at companies on Merlin".
 */
export function fileLine(kind: "linkedin" | "csv", rows: number, atMerlin: number): string {
  const what = kind === "linkedin" ? (rows === 1 ? "LinkedIn connection" : "LinkedIn connections") : rows === 1 ? "contact in your file" : "contacts in your file";
  return `${n(rows)} ${what}, ${n(atMerlin)} at companies on Merlin`;
}
/**
 * "See all" on Warm Paths: every company on the member's warm paths map, warm or not (WarmCount.fitting: their Crystal
 * Ball, saved views and ideal client, plus each warm path). Never read as the warm-path count, and never called "fit":
 * "fit" is the ideal client's count (match all, match most), and this one is wider (outside test 2026-12-12: Warm Paths
 * said "689 fit" beside Targets' "302 match all").
 */
export const everyWayWords = (fitting: number) => fitting === 1 ? "See the company on your map" : `See all ${n(fitting)} companies on your map`;
/**
 * What a warm-path number says (owner, Dec 30, 2026). Three numbers, three sentences, never mixed:
 *   peopleToAsk      people at one company, each counted once however many routes go through them
 *   knowPeopleAt     companies where someone the member knows works today (PathsView.knowAt, W2Home.know...)
 *   introducedAt     companies where people they know can introduce them: every layer together (WarmLayerCounts.paths)
 */
export const peopleToAsk = (k: number) => `${n(k)} ${k === 1 ? "person" : "people"} to ask`;
const cosWords = (k: number) => `${n(k)} ${k === 1 ? "company" : "companies"}`;
export const knowPeopleAt = (k: number, tail = "") => `You know people at ${cosWords(k)}${tail}`;
export const introducedAt = (k: number, tail = "") => `People you know can introduce you at ${cosWords(k)}${tail}`;
export const warmLine = (k: number) => `${n(k)} ${k === 1 ? "company" : "companies"} with a way in`;
/**
 * The words for each fit concept, one set each, so two different numbers never carry the same words (data audit
 * 2026-12-12: "companies fit you" read 302, 2,341, 689 and 6,134):
 *   fit your ideal client         every part of it on file and matching (app/post/model.ts fitsIcp, icpFitCount)
 *   match most of your ideal client  most parts of it, from the facts on file (Companies' tile, isGoodFit)
 *   fit and hiring a Sales leader now  hiringNowTest "fit"
 *   with a warm way in            the warm-path count (WarmCount.companies), fit or not
 */
/** "302 companies fit your ideal client". */
export const idealFitLine = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "company fits" : "companies fit"} your ideal client`;
/** " a Sales leader", " an Operations leader", or "" with no function to name. */
export const leaderWords = (fn: string | null | undefined): string => (fn ? ` ${/^[AEIO]/.test(fn) ? "an" : "a"} ${fn} leader` : "");
/**
 * "12 companies that fit your ideal client are hiring a Sales leader now" (with an ideal client), "12 companies are hiring
 * a Sales leader now" (with none): with a function the count holds leader-level openings only, so the words say so. With no
 * function to name (none set, Executive, Other) it holds every level: "are hiring now". `numWord` writes small numbers in
 * words where a page does ("Ten companies").
 */
export function hiringLine(h: Pick<HiringCount, "companies" | "fn"> & Partial<Pick<HiringCount, "icp">>, numWord: (n: number) => string = n): string {
  const k = h.companies;
  const who = h.icp ? (k === 1 ? "company that fits your ideal client is" : "companies that fit your ideal client are") : k === 1 ? "company is" : "companies are";
  return `${numWord(k)} ${who} hiring${leaderWords(h.fn)} now`;
}
/** The short label beside a big number: "fit and hiring a Sales leader now". */
export const hiringLabel = (h: Pick<HiringCount, "fn"> & Partial<Pick<HiringCount, "icp">>) => `${h.icp ? "fit and " : ""}hiring${leaderWords(h.fn)} now`;
/** "3 more are hiring a Sales leader close to your ideal client". Empty with none. */
export const closeLine = (h: Pick<HiringCount, "close" | "fn">) => (h.close ? `${n(h.close)} more ${h.close === 1 ? "is" : "are"} hiring${leaderWords(h.fn)} close to your ideal client` : "");
/** "15 open Sales roles". */
export const rolesLine = (h: Pick<HiringCount, "roles" | "fn">) => `${n(h.roles)} open ${h.fn ? `${h.fn} ` : ""}${h.roles === 1 ? "role" : "roles"}`;
/**
 * A scoped set of seats in words: "7 seats", "18 seats". Never a count of every seat on Merlin and never "N of M" (owner
 * decision 2026-12-13, lib/countRules.ts scopedCount): call it only for the member's own seats or a filtered list.
 */
export const seatsLine = (k: number) => `${n(k)} ${k === 1 ? "seat" : "seats"}`;

/**
 * Owner decision 2026-12-13: a member never learns how big the whole of Merlin is. No count of every company, seat,
 * fractional, person, open role or rate shows anywhere a member can see it, and no "N of M" over all of them. A count
 * shows only on a scoped set: once the member has added a filter or a search, or on their own things (Yours, their
 * pipeline, saved views, their ideal-client matches). An unfiltered default list ("All") shows no count at all, and its
 * pages move with Show more or next and previous, never "page 3 of 97".
 *
 * scopedCount: the count to show for a list, or null when the list is unscoped (show none).
 */
export const scopedCount = (k: number, scoped: boolean): number | null => (scoped ? k : null);

/**
 * A chip or preset tab (Companies, Seats): its count shows when the list is scoped, or when the chip is narrow. Unscoped,
 * a chip holding over half of everything would all but say how big Merlin is, so it shows none (owner, 2026-12-13).
 */
export const chipCount = (k: number, total: number, scoped: boolean): number | null => (scoped || k * 2 <= total ? k : null);
