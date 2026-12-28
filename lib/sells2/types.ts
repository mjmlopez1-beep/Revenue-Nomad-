/** What the second reader keeps (lib/sells2). Types and field lists only, so the browser may read it. */

/** One thing a page says, with the words it stands on and the page they are on. */
export interface Said {
  v: string;
  q: string;
  /** Its path on the company's own website. */
  page: string;
}
/** What the pages of one company say of how it sells. Every part may be missing: nothing said is nothing kept. */
export interface Answer {
  sellsTo: Said[];
  /** The page says it sells to businesses of every kind: its own answer, never a blank. */
  any?: Said;
  team: Said[];
  size?: Said;
  model?: Said;
  /** What it sells, in at most 8 words. */
  what?: Said;
}
export const NOTHING: Answer = { sellsTo: [], team: [] };
export const answered = (a: Answer | null | undefined): boolean => !!a && !!(a.sellsTo.length || a.any || a.team.length || a.size || a.model || a.what);

/** Why a company has no new answer: each is tried again later, and what was kept before stays. */
export type NoAnswer = "refused" | "not the asked shape" | "cut off" | "expired" | "errored" | "lost" | "no page";

/** One company's record (State.sells2, by company id). */
export interface Sells2Rec {
  /** When it was last looked at (ISO). */
  at: string;
  /** The mark of the words last answered for (lib/sells2/text.ts markOf). The same words are never sent twice. */
  h?: string;
  got?: Answer;
  /** Set while the last try gave no answer. */
  why?: NoAnswer;
  tries?: number;
}

/** One batch at Anthropic, from before it is sent until its answers are in. */
export interface OpenBatch {
  /** Our own name for it: every request in it starts with this. */
  id: string;
  /** Anthropic's id, once it answered. Without one, nobody knows yet whether the batch was taken. */
  batch?: string;
  at: string;
  model: string;
  n: number;
  /** The most it can cost, held against the run until its real price is counted. */
  holdUsd: number;
  test?: true;
  /** A test's: how many of its companies went to this reader before this batch. */
  from?: number;
  /** Anthropic answered the send with this error of its own. Once its list shows no such batch, nothing ran and nothing is owed. */
  refused?: number;
}
export interface Sells2Run {
  id: string;
  startedAt: string;
  capUsd: number;
  model: string;
  usd: number;
  asked: number;
  answered: number;
  blank: number;
  failed: number;
  /** Pages that said what they said last time, or could not be read: nothing sent. */
  same: number;
  unread: number;
  endedAt?: string;
  why?: string;
}
export interface TestAnswer {
  got?: Answer;
  why?: NoAnswer;
  usd: number;
  /** Values it gave whose sentence is not on the page, or that are on no list: not kept. */
  dropped?: number;
  /** The industry the company itself is in. The test's alone: it is no part of an Answer, so nothing can write it to a company. */
  industry?: Said;
}
export interface Sells2Test {
  id: string;
  startedAt: string;
  models: string[];
  /** The companies, in order. */
  ids: string[];
  usd: Record<string, number>;
  /** By model, then company. Never written to a company. */
  answers: Record<string, Record<string, TestAnswer>>;
  unread: string[];
  /** By model: how many of the readable companies were sent to it. Sent is sent: a lost batch is never bought again. */
  sent?: Record<string, number>;
  /** By model: why it could not be asked at all. The others go on. */
  skipped?: Record<string, string>;
  endedAt?: string;
  why?: string;
  /** Set when the month's brake ended it: what was left for this work, what the next reader needs at most, and where the brake is. */
  brake?: { leftUsd: number; needUsd: number; stopsAtUsd: number; budgetUsd: number };
}
/** What an admin asked for (app/api/admin/sells2). The process that reads websites picks it up. */
export interface Sells2Ask {
  id: string;
  at: string;
  what: "run" | "test" | "stop";
  /** The test's companies. */
  ids?: string[];
  /** Another test on purpose, after one has run. */
  again?: true;
}
/** State.sells2Job. `asked` is written by the admin's request alone, the rest by the reader alone. */
export interface Sells2Job {
  asked?: Sells2Ask;
  /** The last ask acted on. */
  took?: string;
  /** Counts the reader's saves, so an older copy is never taken for a newer one. */
  n?: number;
  open: OpenBatch[];
  run?: Sells2Run;
  test?: Sells2Test;
  /** What every test so far has cost, all together: the test's cap is for good, not for each one. */
  testUsd?: number;
  /** Sends in a row that Anthropic answered with an error of its own, and the last one. */
  errs?: { n: number; status: number };
}
/** What a company's record carries for likeness (CompanyRec.sells2), only while the new matching is on. */
export interface SellsMore {
  any?: true;
  team?: string[];
  what?: string;
}
export function sellsMoreOf(a: Answer | undefined, hidden: boolean): { sellsMore?: SellsMore } {
  if (!a || !(a.any || a.team.length || (a.what && !hidden))) return {};
  return { sellsMore: { ...(a.any ? { any: true as const } : {}), ...(a.team.length ? { team: a.team.map((x) => x.v) } : {}), ...(a.what && !hidden ? { what: a.what.v } : {}) } };
}
