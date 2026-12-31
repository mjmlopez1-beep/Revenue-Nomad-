/**
 * What RN_CASES did for members Privacy 1.12 had not started for: it was on for everyone from Dec 31, 2026, 14:30 UTC, before it went member
 * by member (./who.ts). Numbers for an admin only, never whose. Read from what is saved, so it is a ceiling where the record can't say more:
 *
 *   links, seconds   private links with reading time by part, opened between those times. How a link was read is kept with no date of its
 *                    own, so all of a link's seconds count, and its opens say when.
 *   companies        added by a member's own name for a client, on Dec 31 or Jan 1 (only the day is kept, and Money adds them too), with the
 *                    name of a client on such a member's finished case study.
 */
import { coFold } from "../rnlink/model";
import type { State } from "../table";
import { casesOpen } from "./who";

const [FROM, TO] = ["2026-12-31T14:30:00.000Z", "2027-01-01T12:00:00.000Z"];
export interface EarlyCases {
  links: number;
  seconds: number;
  companies: number;
}
export function earlyCases(s: Pick<State, "grow" | "caseShare" | "evidence" | "companies">, admins: ReadonlySet<string>, unnamed: string): EarlyCases {
  const early = (id: string) => !casesOpen({ admin: admins.has(id), soon: false, agreed: s.grow?.agreed?.[id] }, {}, Date.parse(TO) - 1);
  const out: EarlyCases = { links: 0, seconds: 0, companies: 0 };
  for (const [id, links] of Object.entries(s.caseShare ?? {})) {
    if (!early(id)) continue;
    for (const l of links) {
      const secs = Object.values(l.parts ?? {}).reduce((n, x) => n + x, 0);
      if (!secs || !l.opens.some((o) => o.at >= FROM && o.at < TO)) continue;
      out.links++;
      out.seconds += Math.round(secs);
    }
  }
  const named = new Set(Object.entries(s.evidence ?? {}).flatMap(([id, cs]) => (early(id) ? cs.filter((c) => c.status === "ready" && !c.review && c.clientNamed && !c.companyId && !c.seatId && !c.drive && c.clientName?.trim()).map((c) => coFold(c.clientName!)) : [])));
  for (const c of s.companies ?? []) if (c.by === unnamed && c.at.slice(0, 10) >= FROM.slice(0, 10) && c.at.slice(0, 10) <= TO.slice(0, 10) && named.has(coFold(c.name))) out.companies++;
  return out;
}
