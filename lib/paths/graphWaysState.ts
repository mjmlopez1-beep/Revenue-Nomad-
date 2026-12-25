/**
 * The member's "Shares a backer" and "Someone you worked with works here now" warm paths, read from the table
 * (lib/paths/graphWays.ts). Server only, for the cards still waiting on their mockups and for the connector later.
 * Each type only while its switch is on (RN_INVESTOR_HISTORY=1, RN_PEOPLE_MOVES=1); both off: nothing. The member's own.
 */
import { loadSeed, loadState, tableInternals as T, type Seed, type State } from "../table";
import { companyFacts } from "../radar/signals";
import { inIcp } from "../radar/match";
import { investorHistoryEnabled } from "../investors/graph";
import { peopleMovesEnabled } from "../people/moves";
import { movesOf } from "../people/fromState";
import { graphWays, type GraphWay } from "./graphWays";

/** One member's graph ways, on the state given (never their own companies: a seat, a client, a deal they won). Pure on its inputs. */
export function graphWaysIn(seed: Seed, s: State, memberId: string, nowMs = Date.now()): GraphWay[] {
  const hist = investorHistoryEnabled();
  const moves = peopleMovesEnabled();
  if (!hist && !moves) return [];
  const g = T.graph(seed, s);
  const icp = T.idealIcpOf(seed, s, memberId);
  const own = T.memberOwnCompanyIds(seed, s, memberId);
  const fits = (companyId: string) => {
    const co = companyFacts(g, s, companyId);
    return !!co && inIcp(icp, co);
  };
  return graphWays({ ...(hist ? { sisters: T.sisterCompaniesOf(seed, s, memberId) } : {}), ...(moves ? { moves: movesOf(seed, s, memberId, nowMs) } : {}), inIcp: fits }).filter((w) => !own.has(w.companyId) && g.companies.has(w.companyId));
}

/** The same, on the live table. */
export async function graphWaysFor(memberId: string): Promise<GraphWay[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  return graphWaysIn(seed, s, memberId);
}
