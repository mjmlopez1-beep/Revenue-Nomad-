/**
 * What the night reads first (RN_NEED): the companies that are one look away from being a member's whole pick, each before the read
 * that would tell the missing part. It orders lists the readers already make. Which companies are due, how many a day and what a
 * read costs stay each reader's own, so nothing is read twice for this and nothing more is bought.
 *
 * Members seen in ACTIVE_DAYS take turns: each one's best, then each one's second, so nobody's list fills the night. Server only.
 */
import { needFor, loadSeed, loadState, tableInternals as T } from "../table";
import { needEnv } from "../need";
import { ACTIVE_DAYS } from "../worker/tiers";
import type { NearRead } from "./types";

const DAY = 86_400_000;
/** Members whose picks set the night's order at most, the ones seen last first. */
export const NEAR_MEMBERS_MAX = 300;
/** Companies one member puts first for one kind of read. */
export const NEAR_EACH_MAX = 100;
/** A night's jobs ask many times: the order holds for this long. */
const KEEP_MS = 6 * 3_600_000;

export interface NearFirst {
  /** A company's place, by read: 0 is first. */
  at: Record<NearRead, ReadonlyMap<string, number>>;
  /** For "email": the leader the pick writes to, by company. */
  people: ReadonlyMap<string, string>;
}
const none = (): NearFirst => ({ at: { team: new Map(), jobs: new Map(), news: new Map(), site: new Map(), email: new Map() }, people: new Map() });
let kept: { at: number; first: Promise<NearFirst> } | null = null;

/** Empty while RN_NEED is off: every reader keeps its order. */
export function nearFirst(nowMs = Date.now()): Promise<NearFirst> {
  if (!needEnv()) return Promise.resolve(none());
  if (kept && nowMs >= kept.at && nowMs - kept.at < KEEP_MS) return kept.first;
  const first = work(nowMs).catch((e) => {
    console.error("the night's order is not set by the picks", e);
    kept = null;
    return none();
  });
  kept = { at: nowMs, first };
  return first;
}
export const forgetNear = () => void (kept = null);

async function work(nowMs: number): Promise<NearFirst> {
  // Loaded when first needed: lib/table.ts reads this file as it starts.
  const { picksOf } = await import("./engine");
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const seen = (id: string) => Date.parse(s.seen?.[id] ?? "");
  const members = T.memberIndex(seed, s)
    .all.filter((m) => nowMs - seen(m.id) <= ACTIVE_DAYS * DAY && needFor(seed, s, m))
    .sort((a, b) => seen(b.id) - seen(a.id) || a.id.localeCompare(b.id))
    .slice(0, NEAR_MEMBERS_MAX);
  const lists: { read: NearRead; ids: string[] }[] = [];
  const people = new Map<string, string>();
  for (const m of members) {
    // No ways in asked: a night's order does not need each member's network read.
    const p = await picksOf(seed, s, m, nowMs, { ways: false });
    for (const [read, xs] of Map.groupBy(p?.near ?? [], (x) => x.needs)) {
      const few = xs.slice(0, NEAR_EACH_MAX);
      lists.push({ read, ids: few.map((x) => x.read.companyId) });
      if (read === "email") for (const { read: r } of few) if (r.person && !people.has(r.companyId)) people.set(r.companyId, r.person.id);
    }
  }
  const at = none().at as Record<NearRead, Map<string, number>>;
  for (let k = 0; k < NEAR_EACH_MAX; k++) for (const l of lists) if (k < l.ids.length && !at[l.read].has(l.ids[k])) at[l.read].set(l.ids[k], at[l.read].size);
  return { at, people };
}

/** `xs` with the near ones first, in their order, and the others as they were. */
export function putFirst<T>(xs: readonly T[], idOf: (x: T) => string, at: ReadonlyMap<string, number>): T[] {
  if (!at.size) return [...xs];
  return [...xs.filter((x) => at.has(idOf(x))).sort((a, b) => at.get(idOf(a))! - at.get(idOf(b))!), ...xs.filter((x) => !at.has(idOf(x)))];
}
