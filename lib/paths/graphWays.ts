/**
 * Two warm path types from what the member's own seats connect them to (owner, Dec 19, 2026). The logic only: no card
 * shows them yet (the mockups wait for the owner's approval).
 *
 *   backer       "Shares a backer": a firm behind one of the member's own seat companies also backs this company
 *                (lib/investors/graph.ts sisterCompanies). RN_INVESTOR_HISTORY=1.
 *   worked-with  "Someone you worked with works here now": a person the member worked with at a seat moved here
 *                (lib/people/moves.ts). RN_PEOPLE_MOVES=1.
 *
 * Both reach the member even outside their ideal client, tagged `outside`, so a page can say so; a count that promises
 * ideal-client fits counts fitsOnly. The member's own: never shown to anyone else. Pure.
 */
import type { SisterCompany } from "../investors/graph";
import type { PersonMove } from "../people/moves";

export type GraphWayKind = "backer" | "worked-with";
/** Each type's label, 2 to 7 words. */
export const GRAPH_WAY_WORDS: Record<GraphWayKind, string> = { backer: "Shares a backer", "worked-with": "Someone you worked with works here now" };

export interface GraphWay {
  companyId: string;
  kind: GraphWayKind;
  /** Outside the member's ideal client (shown anyway, tagged). */
  outside: boolean;
  /** The member's own seat companies it comes through (internal ids). */
  via: string[];
  /** backer: the shared firms (internal ids). */
  firmIds?: string[];
  /** worked-with: who (null when they may not be named), their title, and when Merlin saw the move. */
  person?: { name: string | null; title?: string; at: string };
}

/**
 * The two types for one member: worked-with first (a person beats a shared owner), then by how many backers are shared.
 * Someone only the member's Google account knows (lib/people/moves.ts googleOnly) has no name and no title here: these are
 * for the connector too.
 */
export function graphWays(x: { sisters?: readonly SisterCompany[]; moves?: readonly PersonMove[]; inIcp: (companyId: string) => boolean }): GraphWay[] {
  const out: GraphWay[] = [];
  for (const m of x.moves ?? []) {
    const named = !m.googleOnly;
    out.push({ companyId: m.toCompanyId, kind: "worked-with", outside: !x.inIcp(m.toCompanyId), via: [m.fromCompanyId], person: { name: named ? m.name : null, ...(named && m.title ? { title: m.title } : {}), at: m.at } });
  }
  for (const c of x.sisters ?? []) out.push({ companyId: c.companyId, kind: "backer", outside: !x.inIcp(c.companyId), via: c.via, firmIds: c.firmIds });
  return out;
}

/** The ways that fit the member's ideal client: what a count of fits may count. */
export const fitsOnly = <X extends { outside: boolean }>(xs: readonly X[]): X[] => xs.filter((x) => !x.outside);
