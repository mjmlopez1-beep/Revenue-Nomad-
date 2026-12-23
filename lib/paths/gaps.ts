/**
 * How well a member's network and their ways in agree, as numbers for the log: every person My Network places at a company
 * must have a way in there or a question waiting ("Is this your contact?"). What is left is counted by the kind of match that
 * placed them. Counts only: never a name, an address, a company or a member.
 *
 * Counted from what a member's own read has just worked out (index.ts foundReady), in steps with the thread given back
 * between them: no pass over the whole table is ever made for the line. A member who has not opened Merlin since the
 * start is not in it, and the line says how many are.
 */
import { tableInternals as T, type Member, type Seed, type State } from "../table";
import { companiesKept, companiesOf, poolOf, seatMatchSteps } from "../google";
import { domainOf, networkOn, type MemberNetwork } from "../google/types";
import { firmSite } from "../firms";
import { asksSteps, namesReady } from "./same";
import { personKey } from "./match";
import { foundFor, foundOn, knowsBy, pathsOn } from "./index";
import { runSliced, runSync, stepAt } from "../radar/steps";

type WithNetwork = State & { network?: Record<string, MemberNetwork> };

export interface Gaps {
  members: number;
  placed: number;
  path: number;
  question: number;
  /** Merlin or the member set the company aside: said so in My Network, and nobody there is a way in. */
  setAside: number;
  /** No way in and no question. */
  none: number;
  /** Everyone placed, by the kind of match: how many, how many have a way in, how many wait for an answer. */
  kinds: Record<string, { n: number; path: number; question: number }>;
}
const empty = (): Gaps => ({ members: 0, placed: 0, path: 0, question: 0, setAside: 0, none: 0, kinds: {} });

export const gapsOf = (seed: Seed, s: State, m: Member, nowMs = Date.now()): Gaps => {
  foundFor(seed, s, m, nowMs);
  return runSync(gapsSteps(seed, s, m, nowMs));
};

function* gapsSteps(seed: Seed, s: State, m: Member, nowMs: number): Generator<void, Gaps> {
  const into = empty();
  const n = (s as WithNetwork).network?.[m.id];
  if (!n) return into;
  into.members++;
  const f = foundFor(seed, s, m, nowMs);
  stepAt("ways");
  const by = knowsBy(seed, s, m, nowMs);
  yield;
  stepAt("seats");
  const via = new Map((yield* seatMatchSteps(seed, s, m, n)).map((x) => [`${x.company}|${x.p.key}`, x.via]));
  yield;
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const emails = new Map(idx.all.map((x) => [x.email?.trim().toLowerCase(), x.id]));
  const pool = poolOf(n);
  yield;
  stepAt("questions");
  const asked = new Set<string>();
  for (const a of yield* asksSteps(seed, s, m, [...f.contacts.values()], nowMs)) for (const id of a.seats) asked.add(g.engagements.get(id)?.companyId ?? "");
  yield;
  stepAt("people");
  for (const co of companiesOf(seed, s, n, nowMs, m)) {
    yield;
    const here = new Set((by.get(co.internal) ?? []).flatMap((x) => [x.key, ...(f.contacts.get(x.key)?.aliases ?? [])]));
    const names = new Set((by.get(co.internal) ?? []).map((x) => f.contacts.get(x.key)?.nameKey).filter(Boolean));
    for (const p of co.people) {
      if (p.hidden) continue;
      into.placed++;
      const v = via.get(`${co.internal}|${p.key}`);
      const seat = v === "email" ? `seat by a member's address, ${T.signedIn(s, idx, emails.get(p.email?.trim().toLowerCase() ?? "") ?? "") ? "signed in" : "never signed in"}` : v ? `seat by ${v === "said" ? "their yes" : "name and title"}` : null;
      const how = seat ?? (p.email && co.site && firmSite(domainOf(p.email) ?? "") === co.site ? "company address" : "company name");
      const raw = pool.get(p.key)?.name?.trim();
      const kind = (into.kinds[`${how}, ${!raw ? "no name" : raw.includes(" ") ? "full name" : "one name"}`] ??= { n: 0, path: 0, question: 0 });
      kind.n++;
      if (here.has(`g:${p.key}`) || (p.name && names.has(personKey(p.name)))) into.path++, kind.path++;
      else if (asked.has(co.internal)) into.question++, kind.question++;
      else if (co.set) into.setAside++;
      else into.none++;
    }
  }
  return into;
}

export const gapsLine = (x: Gaps, of?: number): string => {
  const kinds = Object.entries(x.kinds).sort((a, b) => b[1].n - a[1].n);
  return `network placements: ${x.members}${of === undefined ? "" : ` of ${of}`} members, ${x.placed} people placed, ${x.path} with a way in, ${x.question} with a question waiting, ${x.setAside} at a company set aside, ${x.none} with neither${kinds.length ? `. By kind of match: ${kinds.map(([k, v]) => `${k}: ${v.n} placed, ${v.path} with a way in, ${v.question} asked`).join("; ")}` : ""}`;
};

/** Every copy of this module counts into one tally (a route's modules are its own copy). */
type Tally = { all: Gaps; seen: Set<string>; waiting: number; run: Promise<void>; timer: ReturnType<typeof setTimeout> | null };
const tally: Tally = ((globalThis as { __merlinGaps?: Tally }).__merlinGaps ??= { all: empty(), seen: new Set(), waiting: 0, run: Promise.resolve(), timer: null });
/** Members waiting to be counted hold the state they were read on: a few at a time, the rest at their next read. */
const WAIT_ROOM = 3;
/** The member's page goes first. */
const AFTER_MS = 2_000;
/** The first line 3 minutes after the first count, then one each half hour while more members are counted. */
const SAY_FIRST_MS = 180_000;
const SAY_AGAIN_MS = 1_800_000;

/**
 * A member's ways in were just worked out on this state: count them, once a start. Nothing is worked out for the count
 * alone: with no ways in or no company list kept on this state, the member waits for their next read.
 */
export function noteGaps(seed: Seed, s: State, m: Member, nowMs = Date.now(), afterMs = AFTER_MS): Promise<void> {
  const n = (s as WithNetwork).network?.[m.id];
  if (!n || !networkOn() || !pathsOn() || tally.seen.has(m.id) || tally.waiting >= WAIT_ROOM) return tally.run;
  if (!foundOn(s, m, nowMs) || !companiesKept(seed, s, n, nowMs, m)) return tally.run;
  tally.seen.add(m.id);
  tally.waiting++;
  tally.run = tally.run
    .then(async () => {
      if (afterMs) await new Promise((r) => setTimeout(r, afterMs).unref?.());
      await namesReady(s, m.id);
      if (!foundOn(s, m, nowMs) || !companiesKept(seed, s, n, nowMs, m)) return void tally.seen.delete(m.id);
      const one = await runSliced(gapsSteps(seed, s, m, nowMs), "gaps");
      for (const k of ["members", "placed", "path", "question", "setAside", "none"] as const) tally.all[k] += one[k];
      for (const [k, v] of Object.entries(one.kinds)) {
        const t = (tally.all.kinds[k] ??= { n: 0, path: 0, question: 0 });
        t.n += v.n, (t.path += v.path), (t.question += v.question);
      }
      const of = Object.keys((s as WithNetwork).network ?? {}).length;
      sayLater(of);
    })
    .catch(() => undefined)
    .finally(() => void tally.waiting--);
  return tally.run;
}

let said = false;
function sayLater(of: number): void {
  if (tally.timer) return;
  tally.timer = setTimeout(() => {
    tally.timer = null;
    said = true;
    console.log(gapsLine(tally.all, of));
  }, said ? SAY_AGAIN_MS : SAY_FIRST_MS);
  tally.timer.unref?.();
}
/** For the checks: what has been counted since the start. */
export const gapsSoFar = (): Gaps => tally.all;
