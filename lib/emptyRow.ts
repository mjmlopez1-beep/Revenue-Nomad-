/**
 * A company with nothing on file but who it is (owner order, Dec 25, 2026): no seat, no person, no role and no fact, only
 * a name, a website, a LinkedIn page and a logo. Nearly all of them came from an investor's portfolio page. Being listed
 * there is no fact here: that page says no more than the name.
 *
 * Such a company opens for 0 credits, for everyone, and takes none of the trial's opens or the day's unlocks, up to EMPTY_OPENS_DAILY a UTC day (lib/table.ts "unlock"). The lists say
 * so (CompanyRec.empty), and put it last on Free. What members paid for one before is given back (lib/notCompanies.ts).
 * Its first fact gives it a price again, for whoever has not opened it by then.
 */
import { evergreenTitle } from "./openings";
import { partOn } from "./facts/types";
import { teamReadAt } from "./leaders/types";
import { COMPANY_FACTS } from "./tableFields";
import type { State } from "./table";

type Held = Pick<State, "leaders" | "leaderReports" | "needReports" | "careerRoles" | "siteFacts">;

/**
 * No fact of its own is on file at this company: nothing members or Merlin know of it, nobody its website names as
 * leading a function, no fact its own site gives, no role in its career feed. `has`: whether one of its fields holds something. Its seats, people and
 * raises are the caller's to look up, as they are kept by ids of their own.
 */
export function noFacts(s: Held, id: string, has: (field: string) => boolean, nowMs: number): boolean {
  if (COMPANY_FACTS.some(has)) return false;
  // What its own site says of it (lib/facts), while that part is on and shows.
  const said = s.siteFacts?.[id];
  if (said && ((partOn("place") && said.place) || (partOn("size") && (said.size || said.founded || said.raise)))) return false;
  const led = s.leaders?.[id];
  if (led && (Object.keys(led.functions ?? {}).length || led.top || teamReadAt(led, nowMs))) return false;
  const some = (lists: Record<string, readonly unknown[]> | undefined) => !!lists && Object.values(lists).some((l) => l.length);
  if (some(s.leaderReports?.[id]) || some(s.needReports?.[id])) return false;
  return !s.careerRoles?.[id]?.roles.some((r) => !evergreenTitle(r.t));
}
