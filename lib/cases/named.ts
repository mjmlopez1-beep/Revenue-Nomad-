/**
 * A client a member typed on a case study, added to Merlin (owner, Dec 29, 2026; CLAUDE.md: a company a member says they worked
 * with is added). Its name and website and nothing else: lib/table.ts nameCompanies adds it by the rules a client named in Money
 * goes by, so the company has no author (to an admin too), the day and no time, no credit and no line in a log, and a name it
 * refuses stays the member's alone.
 *
 * Only once the case is finished and names its client: the member checks each case beside "Hide the client's name", and a hidden
 * one is never added. Read inside a save, on the case before and after it, so a company an admin took off is not put back by
 * the next change of a headline.
 */
import { casesFor, tableInternals as T, type Seed, type State } from "../table";
import type { EvidenceCase } from "../evidence/types";
import { casesOn } from "./flag";
import { siteKey } from "../tableFields";
import { companyKey } from "../scan/clean";

const DAY = 86_400_000;

/**
 * When companies this member named went on Merlin in the last day: times only, never which. One list for every place a member
 * names a client, so a day's limit counts them together: a case study, and Money (lib/moneyStore.ts), which keeps the rest to itself.
 */
const timesOf = (s: State, memberId: string, nowMs: number): string[] => (s.profiles[memberId]?.named ?? []).filter((at) => nowMs - Date.parse(at) < DAY);
export const namedToday = (s: State, memberId: string, nowMs: number): number => timesOf(s, memberId, nowMs).length;
/** `n` more went on now. */
export function tallyNamed(s: State, memberId: string, n: number, nowMs: number): void {
  if (n > 0) (s.profiles[memberId] ??= {}).named = [...timesOf(s, memberId, nowMs), ...Array.from({ length: n }, () => new Date(nowMs).toISOString())];
}
/** Whose times have had their day, and those times gone: nothing on a member says for longer than that when they named a client. */
export const staleNamed = (s: State, nowMs: number): string[] => Object.keys(s.profiles ?? {}).filter((id) => ((n) => !!n && timesOf(s, id, nowMs).length < n.length)(s.profiles[id]?.named));
export function sweepNamed(s: State, members: readonly string[], nowMs: number): void {
  for (const id of members) {
    const p = s.profiles[id];
    if (!p) continue;
    const left = timesOf(s, id, nowMs);
    if (left.length) p.named = left;
    else delete p.named;
  }
}

type Case = Pick<EvidenceCase, "id" | "status" | "review" | "clientNamed" | "clientName" | "clientSite" | "companyId" | "seatId" | "drive">;
/** The client as it may be told: typed, on a finished case that names it. */
const toldOf = (c: Case | null | undefined): string | null => (c && c.status === "ready" && !c.review && c.clientNamed && !c.companyId && !c.seatId && !c.drive && c.clientName?.trim() ? `${c.clientName}|${c.clientSite ?? ""}` : null);

/**
 * Whether a client is one this member's case studies keep hidden, by its name or its website: Merlin never adds it, wherever else
 * they type it (the Privacy Policy). `but`: the case being saved now, which says for itself.
 */
export function hiddenInCases(s: Pick<State, "evidence">, memberId: string, but?: string): (name: string, site?: string | null) => boolean {
  const kept = (s.evidence?.[memberId] ?? []).filter((c) => c.id !== but && !c.clientNamed);
  const names = new Set(kept.flatMap((c) => ((k) => (k ? [k] : []))(companyKey(c.clientName ?? ""))));
  const sites = new Set(kept.flatMap((c) => ((k) => (k ? [k] : []))(siteKey(c.clientSite))));
  return (name, site) => names.has(companyKey(name)) || ((k) => !!k && sites.has(k))(siteKey(site));
}

/** Before a save that may name one: the companies' websites and names, worked out in steps. */
export const readyToName = async (): Promise<void> => (casesOn() ? T.warmSiteNames() : undefined);

/** `was`: the case before this save. Absent: a new one. */
export function nameTyped(seed: Seed, s: State, memberId: string, was: Case | null | undefined, c: Case, nowMs: number): void {
  const now = casesFor(s, memberId) ? toldOf(c) : null;
  if (!now || now === toldOf(was) || !T.namesForReal(seed.members, s, memberId) || hiddenInCases(s, memberId, c.id)(c.clientName!, c.clientSite)) return;
  // Which company it is stays off the case (lib/table.ts caseCompanies works it out for its member).
  tallyNamed(s, memberId, T.nameCompanies(seed, s, memberId, [{ name: c.clientName!, ...(c.clientSite ? { site: c.clientSite } : {}) }], nowMs, namedToday(s, memberId, nowMs)).n, nowMs);
}
