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
  radar: "Crystal Ball", companies: "Companies", warm: "Warm Paths", alerts: "Workflows", people: "People", engagements: "Seats",
  pods: "Pods", hiring: "Hiring now", rates: "Rate benchmarks", yourseats: "Your seats", billing: "Plan and billing", credits: "Credits and usage",
};
/** Pages the new design lists that the new look's rail has no item of its own for: the page each opens. */
export const SYNTH_PAGE: Record<string, string> = { warm: "warm", yourseats: "seats", billing: "billing" };
/** Where each item sits: Home and Crystal Ball at the top (Find was retired on 2026-12-15: its search is Companies' Ask Merlin bar, Lookalikes is in Crystal Ball), the Explore group holds the data (Seats, Hiring now, People, Rate benchmarks with it), Work holds the member's own (Your seats, Contracts), the gear the account. */
export const UI3_GROUP_KEYS = {
  // Contracts is in the main menu; the gear keeps the account's own pages only (owner, production audit 2026-12-07).
  // Find left the menu (owner, 2026-12-15): Companies has its search, Crystal Ball its Lookalikes.
  top: ["today", "radar", "pods"],
  // One Warm Paths (My Network is part of it, owner 2026-12-11: "why are there two pages doing the same thing?").
  find: ["companies", "warm", "people", "engagements", "hiring", "rates"],
  work: ["pipeline", "yourseats", "alerts", "proposals", "contracts", "evidence"],
  community: ["fractionals", "messages"],
  more: ["settings", "billing", "credits", "agent", "metrics"],
} as const;

/**
 * The phone's tab bar, left to right, before More (owner, Dec 15, 2026: Pods replaces Paths). With Pods on, Pods is the
 * fourth tab and Warm Paths moves into More; without it, Paths stays.
 */
export const phoneTabKeys = (pods: boolean): readonly string[] => (pods ? ["today", "radar", "companies", "pods"] : ["today", "radar", "companies", "warm"]);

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

/** The name a menu group's crumb shows (the top group has none: Home and Crystal Ball stand alone). */
export const GROUP_CRUMB: Record<string, string | null> = { top: null, find: "Explore", work: "Work", community: "Community", more: "Account" };
/** The group a menu item sits in, or null for a page with no item. */
export const groupOf = (key: string | null): string | null => (key ? (Object.keys(UI3_GROUP_KEYS) as (keyof typeof UI3_GROUP_KEYS)[]).find((g) => (UI3_GROUP_KEYS[g] as readonly string[]).includes(key)) ?? null : null);

/**
 * The breadcrumb that matches the highlighted menu item (owner, production audit 2026-12-07): the item's group, then the
 * item, then the view inside it when the page is one (a company, "All people"). A page whose own name differs from its
 * menu item ("Find fractionals" under Fractionals) shows the item's name. With no item highlighted, the page's own.
 */
export function menuCrumbs<C extends { label: string }>(current: string | null, crumbs: C[], title: string, label: (k: string) => string | null): { crumbs: (C | { label: string })[]; title: string } {
  const g = groupOf(current);
  const item = current ? label(current) : null;
  if (!g || !item) return { crumbs, title };
  const parents: (C | { label: string })[] = GROUP_CRUMB[g] ? [{ label: GROUP_CRUMB[g]! }] : [];
  if (title === item) return { crumbs: parents, title };
  // A view inside the item's page: the item is a parent (with the page's own link when it gave one).
  const own = crumbs.find((c) => c.label === item);
  if (own) return { crumbs: [...parents, own], title };
  if (title.startsWith(`${item} `) || title.startsWith(`${item}:`)) return { crumbs: parents, title };
  return { crumbs: parents, title: item };
}
