/**
 * The new design's navigation as data (no styles, no components), so the checks read it: each item's label, which place in
 * the menu holds which page, and the views a page shows at its top. Shell.tsx draws the sidebar, the gear's menu and the
 * phone's bar and More from these; ViewBar.tsx the views.
 *
 * Six places (owner, Dec 22, 2026, approved from the experience audit): Home, Crystal Ball, Companies, Warm Paths, Pipeline
 * and Community. Every other page lives in one of them, or behind the gear in Plan and credits or Settings. No page and no
 * address went away: PARENT says where each one is now.
 */
/** Each item's label is the page's own title (the breadcrumb and the browser tab say the same). */
export const UI3_LABEL: Record<string, string> = {
  radar: "Crystal Ball", companies: "Companies", warm: "Warm Paths", pipeline: "Pipeline", community: "Community", alerts: "Workflows", people: "People", engagements: "Seats",
  pods: "Pods", hiring: "Role posted", rates: "Rate benchmarks", yourseats: "Your seats", billing: "Plan and billing", credits: "Credits and usage", plan: "Plan and credits",
  agent: "Agent access", evidence: "Evidence Bank", messages: "Messages", fractionals: "Fractionals", referrals: "Referrals", settings: "Settings",
};
/** Menu items with no page of their own in the new look's rail: the page each opens. */
export const SYNTH_PAGE: Record<string, string> = { warm: "warm", yourseats: "seats", billing: "billing", community: "messages", referrals: "referrals", plan: "billing" };
/** Where each item sits. Proposals and Contracts are listed only once the member can use them (lib/soon.ts). */
export const UI3_GROUP_KEYS = {
  main: ["today", "radar", "companies", "warm", "pipeline", "community"],
  work: ["proposals", "contracts"],
  more: ["plan", "settings", "metrics"],
} as const;
/** The place in the menu that holds a page with no item of its own. */
export const PARENT: Readonly<Record<string, string>> = {
  hiring: "radar",
  people: "companies", engagements: "companies",
  rates: "pipeline",
  messages: "community", fractionals: "community", referrals: "community", pods: "community",
  billing: "plan", credits: "plan",
  yourseats: "settings", evidence: "settings", alerts: "settings", agent: "settings",
};
/** With the two-page case studies on (RN_CASES, Me.cases) Evidence Bank is a place of its own: in the menu after Pipeline on a computer, in More on a phone, and never inside Settings. */
export const mainKeys = (cases = false): readonly string[] => (cases ? UI3_GROUP_KEYS.main.flatMap((k) => (k === "pipeline" ? [k, "evidence"] : [k])) : UI3_GROUP_KEYS.main);
const parentOf = (key: string, cases: boolean): string | undefined => (cases && key === "evidence" ? undefined : PARENT[key]);
/** The menu item to mark for a page: itself, or the place that holds it. */
export const menuKeyOf = (key: string | null, cases = false): string | null => (key ? parentOf(key, cases) ?? key : null);

/** The views at the top of a place's pages, left to right. `label`: shorter than the page's name where the place says the rest. */
export const VIEWS: Readonly<Record<string, readonly { key: string; label: string }[]>> = {
  companies: [{ key: "companies", label: "Companies" }, { key: "people", label: "People" }, { key: "engagements", label: "Seats" }],
  community: [{ key: "messages", label: "Messages" }, { key: "fractionals", label: "Fractionals" }, { key: "referrals", label: "Referrals" }, { key: "pods", label: "Pods" }],
  plan: [{ key: "billing", label: "Plan" }, { key: "credits", label: "Credits and usage" }],
};
/** The views a page shows: its place's, with only the ones the member has; none when there is just one. */
export function viewsFor(key: string | null, has: (k: string) => boolean): { key: string; label: string }[] {
  const place = menuKeyOf(key);
  const xs = (place && (key !== place || place === "companies") ? VIEWS[place] ?? [] : []).filter((v) => has(v.key));
  return xs.length > 1 && xs.some((v) => v.key === key) ? xs : [];
}
/** A page with no view bar that is inside a place: the way back to it ("Settings", "Pipeline"). */
export const backOf = (key: string | null, cases = false): string | null => {
  const up = key && key !== "hiring" ? parentOf(key, cases) : undefined;
  return up && !VIEWS[up] ? up : null;
};

/** The phone's tab bar, left to right, before More (owner, Dec 22, 2026: Pipeline replaces Pods). */
export const PHONE_TABS: readonly string[] = ["today", "radar", "companies", "pipeline"];
/** More on a phone lists what the bar does not reach in two taps, by name (People and Seats are views in Companies, open roles a filter in Crystal Ball). */
export const PHONE_MORE: readonly { title: string; keys: readonly string[] }[] = [
  { title: "Find", keys: ["warm", "rates"] },
  { title: "Community", keys: ["messages", "fractionals", "referrals", "pods"] },
  { title: "Your work", keys: ["yourseats", "evidence", "alerts", "proposals", "contracts"] },
  { title: "Account", keys: ["billing", "credits", "settings", "agent", "metrics"] },
];

/**
 * A nav count that holds still (owner audit 2026-12-03: Warm Paths read 1, then 7, then 1). The count
 * shows only once everything it is worked out from has loaded (`ready`); until then the last value
 * shown stays, or none on a fresh page. It changes only when the loaded data changes.
 */
export const holdCount = (shown: number | null, ready: boolean, value: number | null): number | null => (ready ? value : shown);

/** A page marked Coming soon: it is not in the menu until the member can use it. Its address opens its Coming soon page. */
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

/**
 * The breadcrumb that matches the menu (owner, production audit 2026-12-07): the place that holds the page, then the page,
 * then the view inside it when the page is one (a company, "All people"). A page whose own name differs from its item
 * ("Find fractionals" under Fractionals) shows the item's name. With no item for it, the page's own.
 */
export function menuCrumbs<C extends { label: string }>(current: string | null, crumbs: C[], title: string, label: (k: string) => string | null, cases = false): { crumbs: (C | { label: string })[]; title: string } {
  const item = current ? label(current) : null;
  if (!item) return { crumbs, title };
  const up = parentOf(current!, cases);
  const place = up ? label(up) : null;
  const parents: (C | { label: string })[] = place ? [crumbs.find((c) => c.label === place) ?? { label: place }] : [];
  if (title === item) return { crumbs: parents, title };
  // A view inside the item's page: the item is a parent (with the page's own link when it gave one).
  const own = crumbs.find((c) => c.label === item);
  if (own) return { crumbs: [...parents.filter((p) => p !== own), own], title };
  if (title.startsWith(`${item} `) || title.startsWith(`${item}:`)) return { crumbs: parents, title };
  return { crumbs: parents, title: item };
}
