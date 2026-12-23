/**
 * How well a member's network and their ways in agree, as numbers for the log: every person My Network places at a company
 * must have a way in there or a question waiting ("Is this your contact?"). What is left is counted by the kind of match that
 * placed them. Counts only: never a name, an address, a company or a member.
 */
import { loadSeed, loadState, tableInternals as T, type Member, type Seed, type State } from "../table";
import { companiesOf, poolOf, seatMatchesOf } from "../google";
import { domainOf, networkOn, type MemberNetwork } from "../google/types";
import { firmSite } from "../firms";
import { asksOf, namesReady } from "./same";
import { personKey } from "./match";
import { foundFor, knowsBy, pathsOn } from "./index";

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

export function gapsOf(seed: Seed, s: State, m: Member, nowMs = Date.now(), into: Gaps = empty()): Gaps {
  const n = (s as WithNetwork).network?.[m.id];
  if (!n) return into;
  into.members++;
  const f = foundFor(seed, s, m, nowMs);
  const by = knowsBy(seed, s, m, nowMs);
  const via = new Map(seatMatchesOf(seed, s, m, n).map((x) => [`${x.company}|${x.p.key}`, x.via]));
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const pool = poolOf(n);
  const asked = new Set<string>();
  for (const a of asksOf(seed, s, m, [...f.contacts.values()], nowMs)) for (const id of a.seats) asked.add(g.engagements.get(id)?.companyId ?? "");
  for (const co of companiesOf(seed, s, n, nowMs, m)) {
    const here = new Set((by.get(co.internal) ?? []).flatMap((x) => [x.key, ...(f.contacts.get(x.key)?.aliases ?? [])]));
    const names = new Set((by.get(co.internal) ?? []).map((x) => f.contacts.get(x.key)?.nameKey).filter(Boolean));
    for (const p of co.people) {
      if (p.hidden) continue;
      into.placed++;
      const v = via.get(`${co.internal}|${p.key}`);
      const seat = v === "email" ? `seat by a member's address, ${T.signedIn(s, idx, idx.all.find((x) => x.email?.trim().toLowerCase() === p.email?.toLowerCase())?.id ?? "") ? "signed in" : "never signed in"}` : v ? `seat by ${v === "said" ? "their yes" : "name and title"}` : null;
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

export const gapsLine = (x: Gaps): string => {
  const kinds = Object.entries(x.kinds).sort((a, b) => b[1].n - a[1].n);
  return `network placements: ${x.members} members, ${x.placed} people placed, ${x.path} with a way in, ${x.question} with a question waiting, ${x.setAside} at a company set aside, ${x.none} with neither${kinds.length ? `. By kind of match: ${kinds.map(([k, v]) => `${k}: ${v.n} placed, ${v.path} with a way in, ${v.question} asked`).join("; ")}` : ""}`;
};

/** Said once after the server starts, one member at a time with the thread given back between them. */
export async function sayGaps(): Promise<void> {
  if (!networkOn() || !pathsOn()) return;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const ids = new Set(Object.keys((s as WithNetwork).network ?? {}));
  const all = empty();
  for (const m of T.memberIndex(seed, s).all) {
    if (!ids.has(m.id)) continue;
    await namesReady(s, m.id);
    gapsOf(seed, s, m, Date.now(), all);
    await new Promise((r) => setTimeout(r, 50));
  }
  if (all.members) console.log(gapsLine(all));
}
