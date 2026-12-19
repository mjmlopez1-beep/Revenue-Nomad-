/**
 * Seller counts and department headcount, as the signals read them (pure: no network, no store). The headcount read
 * itself is lib/enrich/deptHeadcount.ts. Member-facing words never name where the read comes from: DEPT_SAY.
 */
import type { State } from "../table";

export const DEPT_SOURCE = "headcount provider" as const;
export type DeptKey = "sales" | "service" | "marketing" | "finance" | "operations" | "it" | "hr";

/** State.deptHeadcount[companyId]. */
export interface DeptHeadcount {
  dept: Partial<Record<DeptKey, number>>;
  total: number | null;
  /** People who started in the last 90 days, by department. */
  recentHiresByDept: Partial<Record<DeptKey, number>>;
  readAt: string;
  source: typeof DEPT_SOURCE;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Merlin's headcount read, Dec 2026": the only way member-facing text names this source. */
export const DEPT_SAY = (readAt: string) => `Merlin's headcount read, ${MON[Number(readAt.slice(5, 7)) - 1] ?? ""} ${readAt.slice(0, 4)}`.replace(/\s+/g, " ");
/** "About 6 people in sales". */
export const sellersWords = (n: number) => `About ${n} ${n === 1 ? "person" : "people"} in sales`;

/**
 * The seller count Merlin can stand behind, newest first: a member's "sales team size" fact (s.values, field salesTeam),
 * the headcount read, or State.sellers. Null when none says.
 */
export function sellerCount(s: State, companyId: string): { n: number; at: string; src: "member" | "headcount" | "other"; say: string } | null {
  const out: { n: number; at: string; src: "member" | "headcount" | "other"; say: string }[] = [];
  const fact = s.values[`${companyId}.salesTeam`];
  const fn = fact?.status === "live" ? Number(fact.value) : NaN;
  if (fact && Number.isFinite(fn) && fn >= 0) out.push({ n: Math.round(fn), at: fact.at, src: "member", say: "a member's fact" });
  const h = s.deptHeadcount?.[companyId];
  if (h && typeof h.dept.sales === "number") out.push({ n: h.dept.sales, at: h.readAt, src: "headcount", say: DEPT_SAY(h.readAt) });
  const o = s.sellers?.[companyId];
  if (o) out.push({ n: o.n, at: o.at, src: "other", say: o.src === "member" ? "a member's fact" : o.src === "team-page" ? "their team page" : o.src === "careers" ? "their careers page" : o.src === "press" ? "their newsroom" : "your own connections, as a count" });
  return out.sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
}

