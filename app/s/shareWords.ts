/**
 * The shared company card's words (/s/<token>): pure, so the checks read them without a server
 * (scripts/test-grow.mts). Only the free facts lib/table.ts sharePage sends: never a name, a person or a rate.
 */
import type { SharePage } from "@/lib/table";

type Co = NonNullable<SharePage["company"]>;
const andList = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0] ?? "");

/** "A SaaS company in Texas". */
export const shareHead = (c: Pick<Co, "industry" | "region">) => `${/^[AEIOU]/i.test(c.industry ?? "") ? "An" : "A"} ${c.industry ?? "growing"} company${c.region ? ` in ${c.region}` : ""}`;

/** One line a fact, each from the server's free facts. */
export function shareFacts(c: Co): string[] {
  return [
    c.employees ? `${c.employees} people` : null,
    c.revenue ? `Revenue ${c.revenue}` : null,
    c.hired.length ? `Hired fractional ${andList(c.hired)}` : null,
    c.openRoles === 0 ? "No open roles now" : `${c.openRoles} open ${c.openRoles === 1 ? "role" : "roles"} now${c.openFns.length ? `: ${andList(c.openFns)}` : ""}`,
  ].filter((x): x is string => !!x);
}
