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
 *   Companies hiring  companies with an open fractional role in the member's function (any function
 *                     while they have none), never a recruiter's posting, never one they hid. Roles
 *                     are counted apart and always called roles.
 *   Seats             the seat records on file in the member's table (open roles included, as the
 *                     Seats list holds them). A filtered list says "N of M".
 *
 * Pure and client safe: no state, no environment. lib/counts.ts is the server's side.
 */
import { isRecruiterPosting, openRole } from "@/app/post/ui3/model";
import { isOpenRole, namedFn, shown, type CoInfo } from "@/app/post/model";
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
  /** Companies with an open fractional role in the member's function (any while they have none). */
  companies: number;
  /** Those open roles, counted as roles. */
  roles: number;
  /** The function counted, or null for every function. */
  fn: string | null;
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

/**
 * Companies hiring: the one test (Target Companies' "Who's hiring for my expertise?", Home's line, My Network's Hiring
 * now, the connector's my_account). Never a company the member hid from their lists.
 */
export function hiringOf(infos: readonly CoInfo[], me: { function?: string | null; ui3Hidden?: readonly string[] | null }): HiringCount {
  const fn = countedFn(me.function ?? null);
  const hidden = new Set(me.ui3Hidden ?? []);
  let companies = 0;
  let roles = 0;
  for (const i of infos) {
    if (hidden.has(i.c.id)) continue;
    const r = openRole(i, me.function ?? null);
    if (!r || (fn && !r.mine)) continue;
    companies++;
    roles += i.engs.filter((e) => isOpenRole(e) && !isRecruiterPosting(e) && (!fn || shown(e.cells.function) === fn)).length;
  }
  return { companies, roles, fn };
}

/** Seats: the records the member's Seats list holds, open roles counted apart. */
export function seatsOf(infos: readonly CoInfo[]): SeatCount {
  let onFile = 0;
  let openRoles = 0;
  for (const i of infos) {
    onFile += i.engs.length;
    openRoles += i.engs.filter(isOpenRole).length;
  }
  return { onFile, openRoles };
}

/* ---------- the words, said one way ---------- */

const n = (x: number) => x.toLocaleString("en-US");
/** "1,221 people you know". */
export const peopleWords = (k: number) => `${n(k)} ${k === 1 ? "person" : "people"} you know`;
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
/** "48 companies with a warm way in". */
/** Every way in's button: every company that fits the member, warm or not (WarmCount.fitting). Never read as the warm-path count. */
export const everyWayWords = (fitting: number) => `Every way in: ${n(fitting)} ${fitting === 1 ? "company that fits" : "companies that fit"} you, warm or not`;
export const warmLine = (k: number) => `${n(k)} ${k === 1 ? "company" : "companies"} with a warm way in`;
/** "12 companies hiring for Sales now" (or "hiring now" with no function). */
export const hiringLine = (h: Pick<HiringCount, "companies" | "fn">) => `${n(h.companies)} ${h.companies === 1 ? "company" : "companies"} hiring${h.fn ? ` for ${h.fn}` : ""} now`;
/** "15 open Sales roles". */
export const rolesLine = (h: Pick<HiringCount, "roles" | "fn">) => `${n(h.roles)} open ${h.fn ? `${h.fn} ` : ""}${h.roles === 1 ? "role" : "roles"}`;
/** "21,267 seats on file", or with a view "1,985 of 21,267 seats on file". */
export const seatsLine = (onFile: number, inView?: number | null) =>
  inView != null && inView !== onFile ? `${n(inView)} of ${n(onFile)} ${onFile === 1 ? "seat" : "seats"} on file` : `${n(onFile)} ${onFile === 1 ? "seat" : "seats"} on file`;
