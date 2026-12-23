/**
 * How well a member's network and their ways in agree, as numbers for the log: every person My Network places at a company
 * must have a way in there or a question waiting ("Is this your contact?"). What is left is counted by the kind of match that
 * placed them. Counts only: never a name, an address, a company or a member.
 */
import { loadSeed, loadState, tableInternals as T, type Member, type Seed, type State } from "../table";
import { companiesOf, seatMatchesOf } from "../google";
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
  /** No way in and no question, by the kind of match. */
  none: Record<string, number>;
}
const empty = (): Gaps => ({ members: 0, placed: 0, path: 0, question: 0, setAside: 0, none: {} });

export function gapsOf(seed: Seed, s: State, m: Member, nowMs = Date.now(), into: Gaps = empty()): Gaps {
  const n = (s as WithNetwork).network?.[m.id];
  if (!n) return into;
  into.members++;
  const f = foundFor(seed, s, m, nowMs);
  const by = knowsBy(seed, s, m, nowMs);
  const via = new Map(seatMatchesOf(seed, s, m, n).map((x) => [`${x.company}|${x.p.key}`, x.via]));
  const g = T.graph(seed, s);
  const asked = new Set<string>();
  for (const a of asksOf(seed, s, m, [...f.contacts.values()], nowMs)) for (const id of a.seats) asked.add(g.engagements.get(id)?.companyId ?? "");
  for (const co of companiesOf(seed, s, n, nowMs, m)) {
    const here = new Set((by.get(co.internal) ?? []).flatMap((x) => [x.key, ...(f.contacts.get(x.key)?.aliases ?? [])]));
    const names = new Set((by.get(co.internal) ?? []).map((x) => f.contacts.get(x.key)?.nameKey).filter(Boolean));
    for (const p of co.people) {
      if (p.hidden) continue;
      into.placed++;
      if (here.has(`g:${p.key}`) || (p.name && names.has(personKey(p.name)))) into.path++;
      else if (asked.has(co.internal)) into.question++;
      else if (co.set) into.setAside++;
      else {
        const v = via.get(`${co.internal}|${p.key}`);
        const how = v ? `seat by ${v === "said" ? "their yes" : v}` : p.email && co.site && firmSite(domainOf(p.email) ?? "") === co.site ? "company address" : "company name";
        const k = `${how}, ${!p.name ? "no name" : p.name.trim().includes(" ") ? "full name" : "one name"}${co.client ? ", their client" : ""}`;
        into.none[k] = (into.none[k] ?? 0) + 1;
      }
    }
  }
  return into;
}

export const gapsLine = (x: Gaps): string => {
  const none = Object.entries(x.none).sort((a, b) => b[1] - a[1]);
  return `network placements: ${x.members} members, ${x.placed} people placed, ${x.path} with a way in, ${x.question} with a question waiting, ${x.setAside} at a company set aside, ${none.reduce((a, [, v]) => a + v, 0)} with neither${none.length ? ` (${none.map(([k, v]) => `${k}: ${v}`).join("; ")})` : ""}`;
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
