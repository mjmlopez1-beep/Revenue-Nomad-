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
  work: ["pipeline", "yourseats", "alerts", "proposals", "contracts", "evidence"],
  community: ["fractionals", "messages"],
  more: ["find", "settings", "billing", "credits", "agent", "metrics"],
} as const;
