/**
 * Merlin's picks (RN_NEED): a company, for one member, with a reason to write to it now. Pure, no I/O.
 *
 *   A whole pick has six parts, each read from something on file:
 *     fit      it fits their ideal client, and they never put it away
 *     moment   two dated changes there that make one story (lib/picks/rows.ts)
 *     work     the function and the kind of help that story points to (lib/helpKind.ts)
 *     why      their own proof: a case like it, a past client like it, or the buyer they already sell to
 *     person   the leader the row asks for, on the company's team page in the last KNOWN_DAYS
 *     way      somebody they know there, or a work email on file
 *   One part missing: no whole pick. The company can still stand in Opportunities for what is true of it.
 *
 * A row is a rule, never a claim: nothing here is worded for a member, and the kind of help is shown nowhere.
 */
import type { HelpKind } from "../helpKind";

/** Who can tell a sign today. "news" needs RN_NEWS=1, "history" RN_HISTORY=1, "none": nothing reads it, so its rows never fire. */
export type Reader = "today" | "news" | "history" | "none";
/** The kinds of moment. */
export type Situation =
  | "GONE" | "SEARCH" | "BOSS" | "FOUND" | "FIRST" | "SURGE" | "MGR" | "JOIN" | "OWNER" | "RAISE" | "MARKET" | "PROD"
  | "PRICE" | "PART" | "SYS" | "AI" | "CUT" | "SLOW" | "RULE" | "REPORT" | "SITE" | "CUST" | "WORK";
/** Situations that tell one story together: a row with one change of its own takes its second from any row of its function and story. */
export type Story = "seat" | "build" | "deal" | "reach" | "tools" | "rules" | "squeeze";

export type PartKey = "fit" | "moment" | "work" | "why" | "person" | "way";
export const PART_KEYS: readonly PartKey[] = ["fit", "moment", "work", "why", "person", "way"];

/** Something on file about a company. */
export interface PickFact {
  /** The sign (lib/picks/rows.ts SIGNS). */
  k: string;
  fn?: string;
  /** The day it happened (YYYY-MM-DD). A state has the day it was read. */
  on: string;
  state?: true;
  /** The records it was read from. Two facts that share one are one change. */
  src: readonly string[];
}
export interface PickRow {
  id: string;
  fn: string;
  sit: Situation;
  story: Story;
  /** "sign" or "sign:Function". Any one of `first` with any one of `second` is the moment. */
  first: readonly string[];
  second: readonly string[];
  /** Any one must hold too. It supports the story and is never one of its two changes. */
  state: readonly string[];
  /** The help with a full-time leader in place, and with nobody leading. Empty: the row does not hold then. */
  led: readonly HelpKind[];
  open: readonly HelpKind[];
  /** The newer change is at most this old. */
  days: number;
  /** Whose leader decides, first choice first. */
  who: readonly string[];
  /** The problem a case shares with it (lib/evidence/types.ts PROBLEMS). */
  problem: string | null;
}
export interface Moment {
  row: PickRow;
  a: PickFact;
  b: PickFact;
  /** The newer of the two days. */
  on: string;
  kinds: readonly HelpKind[];
}
export type WhyLevel = "same" | "close" | "client" | "buyer";
/** Something that says the company takes help from outside. Kept apart from the need. */
export type Wish = "asked" | "hired" | "long" | "small";
/** The one read that would tell a missing part. */
export type NearRead = "team" | "jobs" | "news" | "site" | "email";

export interface PickRead {
  companyId: string;
  has: readonly PartKey[];
  moment: Moment | null;
  why: WhyLevel | null;
  /** Its leader for this work: the function they lead and their title. The name stays where it is on file. */
  person: { fn: string; title: string; /** Their record. */ id: string } | null;
  way: "know" | "email" | null;
  wish: readonly Wish[];
}
