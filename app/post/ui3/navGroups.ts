/**
 * The new design's navigation as data (no styles, no components), so the checks read it: each
 * item's label, the page each synthetic item opens, and which group holds which item. Shell.tsx
 * draws the sidebar, the gear's menu and the phone's More sheet from these.
 */
/**
 * Each item's label is the page's own title (the breadcrumb and the browser tab say the same):
 * Workflows is ?p=alerts, Your seats ?p=seats, Plan and billing ?p=billing.
 */
export const UI3_LABEL: Record<string, string> = {
  network: "My Network", radar: "Crystal Ball", companies: "Target Companies", warm: "Warm Paths", alerts: "Workflows", people: "People", engagements: "Seats", find: "Find",
  hiring: "Hiring now", rates: "Rate benchmarks", yourseats: "Your seats", billing: "Plan and billing", credits: "Credits and usage",
};
/** Pages the new design lists that the new look's rail has no item of its own for: the page each opens. */
export const SYNTH_PAGE: Record<string, string> = { network: "network", warm: "warm", yourseats: "seats", billing: "billing" };
/** Where each item sits: Find holds the data (Seats, Hiring now, People, Rate benchmarks with it), Work holds the member's own (Your seats). */
export const UI3_GROUP_KEYS = {
  top: ["today", "radar"],
  find: ["network", "companies", "warm", "people", "engagements", "hiring", "rates"],
  // Contracts is no top-level item (features audit 2026-12-06: reposition behind the pipeline): a deal at Meeting or
  // Proposal sends its contract from its drawer, and the page stays one tap away under More (the gear's menu, the phone's More).
  work: ["pipeline", "yourseats", "alerts", "proposals", "evidence"],
  community: ["fractionals", "messages"],
  more: ["find", "contracts", "settings", "billing", "credits", "agent", "metrics"],
} as const;

/**
 * A nav count that holds still (owner audit 2026-12-03: Warm Paths read 1, then 7, then 1). The count
 * shows only once everything it is worked out from has loaded (`ready`); until then the last value
 * shown stays, or none on a fresh page. It changes only when the loaded data changes.
 */
export const holdCount = (shown: number | null, ready: boolean, value: number | null): number | null => (ready ? value : shown);

/**
 * Pages marked Coming soon leave the sidebar's groups for one "Coming soon" line at the foot of the nav
 * (owner audit 2026-12-03, fix 15): two slots that lead to nothing are not two choices. Their pages
 * stay reachable from that line.
 */
export const SOON_PILL = "Coming soon";
export function splitSoon<T extends { pill?: string | null }>(items: T[]): { live: T[]; soon: T[] } {
  return { live: items.filter((x) => x.pill !== SOON_PILL), soon: items.filter((x) => x.pill === SOON_PILL) };
}

/**
 * The breadcrumb's parents. Home shows no breadcrumb at all (owner audit 2026-12-03, fix 14), and a
 * parent that has no room is left out whole, never cut to one letter ("C.", "W.").
 */
export const crumbParents = <C extends { label: string }>(crumbs: C[], title: string, room: boolean): C[] => (title === "Home" || !room ? [] : crumbs.filter((c) => c.label !== title));
export const showCrumb = (crumbs: unknown[], title: string) => !(title === "Home" && !crumbs.length);
