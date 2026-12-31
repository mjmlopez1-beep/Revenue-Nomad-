/**
 * Leaders whose title names no function to the leadership reader (extract.ts classifyTitle), told of only when they are gone
 * from the company's own page (RN_NEED, lib/table.ts saveLeaders): the CEO, a head of client services, a chief partner officer.
 * The reader files nobody by these, so what a record shows stays as it is and no site has to be read again. Pure.
 */
import { classifyTitle, topRank } from "./extract";
import type { LeaderFn, LeaderLevel, LeaderKind } from "./types";

const LATE: [string, RegExp][] = [
  ["RevOps", /\b(?:gtm|go[- ]to[- ]market|revenue|sales|commercial)\s*(?:strategy\s*(?:&|\+|\/|and)\s*)?(?:operations|ops)\b/i],
  ["Customer Success", /\b(?:client services|client experience|customer operations|customer care|chief client officer)\b/i],
  ["Partnerships", /\b(?:chief partner officer|(?:vp|svp|vice president|head|director),? (?:of )?(?:the )?(?:partner )?ecosystems?(?!\s+(?!partner)\w))\b/i],
  ["Growth", /\bgrowth marketing\b/i],
  ["Product Marketing", /\b(?:product\s*(?:&|and)\s*(?:customer|solutions?)|solutions?) marketing\b/i],
  ["Enablement", /\b(?:sales|revenue|gtm|field) readiness\b/i],
  ["AI GTM", /\b(?:revenue|sales|gtm) automation\b|\bgrowth engineering\b/i],
];
/** Only the job itself, never someone who works for it. */
const HELPS = /\b(?:assistant|associate director|office of|to the)\b/i;
const levelIn = (t: string): LeaderLevel | null =>
  /\bchief\b/i.test(t) ? "C-level" : /\b(?:[se]?vp|(?:vice|senior vice|executive vice)[\s-]president)\b/i.test(t) ? "VP" : /\bhead\b/i.test(t) ? "Head" : /\bdirector\b/i.test(t) ? "Director" : null;

/** The function such a title leads, or null: one the reader files already, one below a director, or one that names none of these. */
export function lateFn(title: string | undefined): { fn: string; level: LeaderLevel } | null {
  if (!title || HELPS.test(title)) return null;
  if (topRank(title) === 0) return { fn: "Executive", level: "C-level" };
  const level = levelIn(title);
  const fn = level && LATE.find(([, re]) => re.test(title))?.[0];
  return fn && !classifyTitle(title).some((c) => c.fn === fn) ? { fn, level: level! } : null;
}

type Listed = LeaderFn & { name: string };
/**
 * The functions somebody in `now` leads by such a title. A record says so nowhere else, so a departure told before goes by it.
 */
export const lateLed = (now: readonly Pick<LeaderFn, "title">[]): string[] => [...new Set(now.flatMap((l) => lateFn(l.title)?.fn ?? []))];
/**
 * Who of these was read on a page before and is not on it now. Not one who only changed jobs there (`same`: one name twice), and
 * not where somebody else on the page leads the function now, by the reader's rules or these. `cut`: the page lists more people
 * than a record keeps, so one who is not in `now` may still be there: only the CEO, who is read apart from them, can be gone.
 */
export function lateGone(before: readonly Listed[], now: readonly Listed[], led: readonly string[], cut: boolean, samePage: (l: LeaderFn) => boolean, same: (a: string, b: string) => boolean): { fn: string; level: LeaderLevel; kind: LeaderKind; seenAt: string }[] {
  const taken = new Set([...led, ...lateLed(now)]);
  const out = new Map<string, { fn: string; level: LeaderLevel; kind: LeaderKind; seenAt: string }>();
  for (const l of before) {
    const x = l.held || l.how !== "team page" || !samePage(l) ? null : lateFn(l.title);
    if (!x || (cut && x.fn !== "Executive") || taken.has(x.fn) || out.has(x.fn) || now.some((n) => same(n.name, l.name))) continue;
    out.set(x.fn, { ...x, kind: l.kind, seenAt: l.seenAt });
  }
  return [...out.values()];
}
