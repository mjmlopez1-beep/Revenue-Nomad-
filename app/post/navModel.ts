/**
 * The way around the app, as pure data: the sidebar's items (desktop), the phone's tab bar and its
 * More sheet are all drawn from navItems, so scripts/test-nav.mts checks with no browser that every
 * page is one click away, that exactly the page on screen is marked, and that what is an admin's
 * stays an admin's.
 *
 * TradingPost works out the hrefs (its own placeUrl, so a middle-click opens the same place in a
 * new tab) and the counts; this file only decides what is listed, in what order, and which is on.
 */
import { trialEnd } from "@/lib/trialEnd";
import type { PlanView } from "@/lib/tableTypes";
import { FEATURE_NAME } from "@/lib/radar/types";
import { TRIAL_NAME, planName } from "@/lib/billing/rules";
import type { RecordType, Tab } from "./model";
import { SOON_TAG, type SoonKey } from "@/lib/soon";
import { withCommas } from "@/lib/withCommas";

/** Every page TradingPost draws (its Page type). */
export const APP_PAGES = ["today", "table", "credits", "rates", "seats", "metrics", "messages", "integrations", "notifications", "partners", "billing", "radar", "network", "fractionals", "pipeline", "proposals", "peers", "getin"] as const;
export type AppPageKey = (typeof APP_PAGES)[number];

export type NavGroup = "home" | "find" | "community" | "yours" | "earn" | "foot";
export type NavIcon =
  | "home" | "companies" | "seats" | "people" | "radar" | "hiring" | "views" | "view" | "following" | "yourseats" | "messages" | "network"
  | "add" | "partners" | "rates" | "invite" | "integrations" | "notifications" | "billing" | "credits" | "metrics" | "fractionals" | "pipeline" | "proposals" | "getin";

export interface NavItem {
  /** "today", "companies", "radar", "view:<id>" and the rest: data-nav in the page, and the key the tests use. */
  key: string;
  label: string;
  group: NavGroup;
  icon: NavIcon;
  /** A place (a real link). Without one the item is a button that opens a sheet (Add what you know, Invite). */
  href?: string;
  /** The page it opens, when it opens one. */
  page?: AppPageKey;
  /** A small muted number after the label (null: not known yet, so nothing is drawn). */
  count?: number | null;
  /** A count that wants the member (unread, new): drawn as a badge when above 0. */
  badge?: number;
  /** What the badge counts, for screen readers ("3 unread"). */
  badgeOf?: string;
  /** A short note after the label ("2 to fill in", "+10 each"). */
  hint?: string;
  /** The place on screen: drawn with aria-current="page". */
  current: boolean;
  /** Admins only (never listed for a member). */
  admin?: boolean;
}

export interface SavedViewNav {
  id: string;
  name: string;
  href: string;
  /** Matches new since the last visit, null until the whole table is here. */
  fresh: number | null;
}

export interface NavInput {
  page: AppPageKey;
  /** "Coming soon" for the member (Me.soon, lib/soon.ts): Proposals keeps its name with the tag and opens its Coming soon page. */
  soon?: SoonKey[];
  /** The table's place: what it lists and its view, and the saved view it is (null: none). */
  recordType: RecordType;
  tab: Tab;
  currentView: string | null;
  /** A record is open over the table (the table's item stays on). */
  hrefs: {
    today: string;
    companies: string;
    engagements: string;
    people: string;
    hiring: string;
    following: string;
    /** ?p=<page> for each page. */
    page: (p: AppPageKey) => string;
  };
  /** An admin, not seeing the table as a member (Me.admin with View.admin). */
  admin: boolean;
  /** Billing is live (Me.plan): Plan and billing is listed. */
  plan?: PlanView;
  /** Your network is on (RN_GOOGLE). */
  network: boolean;
  networkN?: number | null;
  /** Open deals in Your pipeline (null until known). */
  pipelineN?: number | null;
  unread: number;
  radarNew: number;
  /**
   * Companies, seats and people on file (null while only the first screen is here). Never drawn: the rail and the
   * sidebar never say how big Merlin is (owner decision 2026-12-13, lib/countRules.ts scopedCount).
   */
  totals: Record<RecordType, number> | null;
  hiringN: number | null;
  /** Fractionals in the directory (null until known). */
  fractionalsN?: number | null;
  /** Referrals for the member and team-up asks waiting on them (Peers' badge). */
  peersNew?: number;
  followingN: number | null;
  seatsMissing: number | null;
  credits: number;
  views: SavedViewNav[];
  /** Invite a fractional's bonus, "+10 each". */
  inviteBonus: number;
}

/** "Close trial · 9 days left", "Pro", "Close", "Free": the plan's line in the sidebar's foot. */
export function planLine(plan: PlanView | undefined): string | null {
  if (!plan) return null;
  if (plan.name === "trial") return `${TRIAL_NAME} · ${trialEnd(plan)?.left ?? "last day"}`;
  return planName(plan);
}

/** Which item is on: the page, else on the table the saved view, Hiring now, Following or the list. Referral partners and the Fractionals directory are in Peers now. */
export function currentKey(x: Pick<NavInput, "page" | "recordType" | "tab" | "currentView">): string {
  if (x.page === "partners" || x.page === "fractionals") return "peers";
  if (x.page !== "table") return x.page;
  if (x.currentView) return `view:${x.currentView}`;
  if (x.tab === "hiring") return "hiring";
  if (x.tab === "following") return "following";
  return x.recordType;
}

/** The sidebar, top to bottom: Home, Find, Community (Peers and Messages), Yours, Earn, then the foot. */
export function navItems(x: NavInput): NavItem[] {
  const on = currentKey(x);
  // No count on Companies, Seats or Decision makers: each would be the size of the whole of Merlin (lib/countRules.ts scopedCount).
  const items: Omit<NavItem, "current">[] = [
    { key: "today", label: "Home", group: "home", icon: "home", href: x.hrefs.today, page: "today" },
    { key: "companies", label: "Companies", group: "find", icon: "companies", href: x.hrefs.companies, page: "table" },
    { key: "engagements", label: "Seats", group: "find", icon: "seats", href: x.hrefs.engagements, page: "table" },
    { key: "people", label: "Decision makers", group: "find", icon: "people", href: x.hrefs.people, page: "table" },
    { key: "radar", label: FEATURE_NAME, group: "find", icon: "radar", href: x.hrefs.page("radar"), page: "radar", badge: x.radarNew, badgeOf: "new today" },
    // Where you can get in (network/Ways.tsx): every company that fits, by the member's best way in. With Your network, like the paths it is built from.
    ...(x.network ? [{ key: "getin", label: "Where you can get in", group: "find" as const, icon: "getin" as const, href: x.hrefs.page("getin"), page: "getin" as const }] : []),
    { key: "hiring", label: "Hiring now", group: "find", icon: "hiring", href: x.hrefs.hiring, page: "table", count: x.hiringN },
    // Community: Peers (fellow fractionals to work with; every fractional on file is a tab there), and the conversations with them.
    { key: "peers", label: "Peers", group: "community", icon: "fractionals", href: x.hrefs.page("peers"), page: "peers", badge: x.peersNew ?? 0, badgeOf: "new from your peers" },
    { key: "messages", label: "Messages", group: "community", icon: "messages", href: x.hrefs.page("messages"), page: "messages", badge: x.unread, badgeOf: "unread" },
    ...x.views.map((v) => ({ key: `view:${v.id}`, label: v.name, group: "yours" as const, icon: "view" as const, href: v.href, page: "table" as const, badge: v.fresh ?? 0, badgeOf: "new since your last visit" })),
    // Your pipeline (Pipeline.tsx): the member's deals, moved by what Merlin sees.
    { key: "pipeline", label: "Your pipeline", group: "yours", icon: "pipeline", href: x.hrefs.page("pipeline"), page: "pipeline", count: x.pipelineN ?? null },
    // Proposals (Proposals.tsx): the member's own, written from templates that won and sent for signature. Next to the pipeline.
    // Coming soon (lib/soon.ts): its name with the tag, and it opens its Coming soon page.
    { key: "proposals", label: "Proposals", group: "yours", icon: "proposals", href: x.hrefs.page("proposals"), page: "proposals", ...(x.soon?.includes("proposals") ? { hint: SOON_TAG } : {}) },
    { key: "following", label: "Following", group: "yours", icon: "following", href: x.hrefs.following, page: "table", count: x.followingN },
    { key: "seats", label: "Your seats", group: "yours", icon: "yourseats", href: x.hrefs.page("seats"), page: "seats", hint: x.seatsMissing ? `${x.seatsMissing} to fill in` : undefined },
    ...(x.network ? [{ key: "network", label: "Your network", group: "yours" as const, icon: "network" as const, href: x.hrefs.page("network"), page: "network" as const, count: x.networkN ?? null }] : []),
    { key: "add", label: "Add what you know", group: "earn", icon: "add" },
    { key: "rates", label: "Rate benchmarks", group: "earn", icon: "rates", href: x.hrefs.page("rates"), page: "rates" },
    { key: "invite", label: "Invite a fractional", group: "earn", icon: "invite", hint: `+${x.inviteBonus}` },
    { key: "integrations", label: "Integrations", group: "foot", icon: "integrations", href: x.hrefs.page("integrations"), page: "integrations" },
    // Every email and Slack post, and how often: the account menu and every email's footer open it too.
    { key: "notifications", label: "Notifications", group: "foot", icon: "notifications", href: x.hrefs.page("notifications"), page: "notifications" },
    ...(x.plan ? [{ key: "billing", label: "Plan and billing", group: "foot" as const, icon: "billing" as const, href: x.hrefs.page("billing"), page: "billing" as const, hint: x.plan.name === "pro" ? planName(x.plan) : undefined }] : []),
    { key: "credits", label: "Credits", group: "foot", icon: "credits", href: x.hrefs.page("credits"), page: "credits", count: x.credits },
    ...(x.admin ? [{ key: "metrics", label: "Pilot metrics", group: "foot" as const, icon: "metrics" as const, href: x.hrefs.page("metrics"), page: "metrics" as const, admin: true }] : []),
  ];
  return items.map((it) => ({ ...it, current: it.key === on }));
}

/** The phone's tab bar: these four, then More (the rest of the sidebar, in a sheet). */
export const TAB_KEYS = ["today", "companies", "radar", "messages"] as const;

/** Whether More is the place on screen (none of the four tabs is). */
export const moreOn = (items: NavItem[]) => !items.some((it) => it.current && (TAB_KEYS as readonly string[]).includes(it.key));

/**
 * What Home's search box offers before Enter: the pages whose names start a word the member typed
 * ("rates" finds Rate benchmarks, "crystal" Crystal Ball), at most 3. Enter itself searches the table.
 */
export function navMatches(text: string, items: NavItem[]): NavItem[] {
  const q = text.trim().toLowerCase();
  if (q.length < 3) return [];
  const words = q.split(/\s+/).filter((w) => w.length >= 3);
  return items
    .filter((it) => it.href && !it.key.startsWith("view:") && it.key !== "today")
    .filter((it) => {
      const label = it.label.toLowerCase();
      const parts = label.split(/[\s-]+/);
      return label.startsWith(q) || words.some((w) => parts.some((p) => p.startsWith(w) || (w.length >= 4 && w.startsWith(p) && p.length >= 4)));
    })
    .slice(0, 3);
}

/* ---------- the new look's rail (RN_UI2, Rail.dc.html) ---------- */

/** Every page the new look draws or names: the old pages and its own (place.ts UI2_PAGES). */
export const APP_PAGES2 = [...APP_PAGES, "find", "warm", "evidence", "alerts", "agent", "settings", "contracts", "pods", "referrals"] as const;
export type AppPageKey2 = (typeof APP_PAGES2)[number];

/** The rail's groups, top to bottom: the two at the top, then Data, Signals, Close, Community, Automate, Workspace. */
export const GROUPS2 = [
  { key: "top", label: null },
  { key: "data", label: "Data" },
  { key: "signals", label: "Signals" },
  { key: "close", label: "Win" },
  { key: "community", label: "Community" },
  { key: "automate", label: "Automate" },
  { key: "workspace", label: "Workspace" },
] as const;
export type NavGroup2 = (typeof GROUPS2)[number]["key"];

export type NavIcon2 =
  | "home" | "find" | "companies" | "people" | "seats" | "radar" | "hiring" | "warm" | "pipeline" | "proposals" | "contracts" | "evidence"
  | "fractionals" | "messages" | "alerts" | "agent" | "rates" | "credits" | "settings" | "metrics" | "pods";

export interface NavItem2 {
  /** data-nav in the page, and the key the tests use. */
  key: string;
  label: string;
  group: NavGroup2;
  icon: NavIcon2;
  /** Every item is a place (a real link). */
  href: string;
  /** The page it opens. */
  page: AppPageKey2;
  /** A muted number after the label (null: not known yet, nothing drawn). */
  count?: number | null;
  /** A pill instead of the count: "hot" ember (Hiring now, with open roles), "new" volt (just shipped), "beta" quiet, "plan" the plan it needs (Close). */
  pill?: { text: string; kind: "hot" | "new" | "beta" | "plan" };
  /** The member's plan doesn't include it: a click opens the upgrade path (Evidence Bank without Close). */
  gated?: boolean;
  /** What the count or the pill says, for screen readers ("13 open roles"). */
  spoken?: string;
  current: boolean;
  admin?: boolean;
}

export interface NavInput2 {
  page: AppPageKey2;
  recordType: RecordType;
  tab: Tab;
  /** Proposals is on its Contracts screen (the old look's ?p=proposals&ct=1). The new look's Contracts is its own page ("contracts"). */
  contracts?: boolean;
  hrefs: {
    today: string;
    companies: string;
    engagements: string;
    people: string;
    hiring: string;
    /** Find, while its page is the table's search and filters, is the table's address. */
    find: string;
    contracts: string;
    page: (p: AppPageKey2) => string;
  };
  admin: boolean;
  /** The member has Close (or the Close trial, or billing is off): Evidence Bank is theirs. */
  close: boolean;
  /** "Coming soon" for the member (Me.soon, lib/soon.ts): Proposals, Contracts and Evidence Bank keep their name with the tag and open their Coming soon page. */
  soon?: SoonKey[];
  /** Close is hidden (Me.closeHidden): a gated entry names Pro, not Close. */
  closeHidden?: boolean;
  /** Your network is on (RN_GOOGLE): Warm paths is listed. */
  network: boolean;
  networkN?: number | null;
  /** Pods are on (RN_PODS, Me.pods): Pods is listed under Find. */
  pods?: boolean;
  /** Ways in are on (RN_PATHS, Me.started.filesOn): Warm paths is listed without Google too, the sources being independent. */
  paths?: boolean;
  totals: Record<RecordType, number> | null;
  hiringN: number | null;
  /** Hiring now's count is ember (no more urgent thing has the ember on screen). */
  hiringHot?: boolean;
  /** Companies in the member's Crystal Ball range (null until known). */
  radarN?: number | null;
  pipelineN?: number | null;
  proposalsN?: number | null;
  fractionalsN?: number | null;
  unread: number;
  credits: number;
}

/** The rail item on for a place: exactly one (the tests check every place). */
export function currentKey2(x: Pick<NavInput2, "page" | "recordType" | "tab" | "contracts">): string {
  switch (x.page) {
    case "today":
      return "today";
    case "table":
      if (x.tab === "hiring") return "hiring";
      return x.recordType;
    // Find was retired (owner, 2026-12-15): its key opens Companies.
    case "find":
      return "companies";
    case "seats":
      return "engagements";
    case "getin":
    case "network":
    case "warm":
      return "warm";
    case "proposals":
      return x.contracts ? "contracts" : "proposals";
    case "contracts":
      return "contracts";
    case "peers":
    case "partners":
    case "fractionals":
    // Referrals is a tab of its own in the new design only (ui3/current.ts).
    case "referrals":
      return "fractionals";
    case "notifications":
    case "alerts":
      return "alerts";
    case "integrations":
    case "settings":
      return "settings";
    case "billing":
    case "credits":
      return "credits";
    default:
      return x.page;
  }
}

/**
 * The member's own things (Warm paths, Pipeline, Proposals, Messages) show no count while they have
 * none, as on a first visit in the mockup. Merlin's own data (Companies, People, Seats, Fractionals)
 * never does: each would be the size of the whole of Merlin (owner decision 2026-12-13).
 */
/** The rail, top to bottom (Rail.dc.html). Warm paths needs ways in (Your network, or the files on their own). Evidence Bank is Close's: without it, the item carries the plan's pill and opens the upgrade. */
export function navItems2(x: NavInput2): NavItem2[] {
  const on = currentKey2(x);
  const p = x.hrefs.page;
  const items: Omit<NavItem2, "current">[] = [
    { key: "today", label: "Home", group: "top", icon: "home", href: x.hrefs.today, page: "today" },
    // Find was retired (owner, 2026-12-15): its search is Companies' Ask Merlin bar, Lookalikes is in Crystal Ball.
    ...(x.pods ? [{ key: "pods", label: "Pods", group: "top" as const, icon: "pods" as const, href: p("pods"), page: "pods" as const }] : []),
    { key: "companies", label: "Companies", group: "data", icon: "companies", href: x.hrefs.companies, page: "table" },
    { key: "people", label: "People", group: "data", icon: "people", href: x.hrefs.people, page: "table" },
    { key: "engagements", label: "Seats", group: "data", icon: "seats", href: x.hrefs.engagements, page: "table" },
    { key: "radar", label: FEATURE_NAME, group: "signals", icon: "radar", href: p("radar"), page: "radar", count: x.radarN ?? null, spoken: x.radarN ? `${withCommas(x.radarN)} companies` : undefined },
    {
      key: "hiring", label: "Hiring now", group: "signals", icon: "hiring", href: x.hrefs.hiring, page: "table",
      ...(x.hiringN && x.hiringHot ? { pill: { text: x.hiringN.toLocaleString("en-US"), kind: "hot" as const } } : { count: x.hiringN }),
      spoken: x.hiringN != null ? `${withCommas(x.hiringN)} open roles` : undefined,
    },
    ...(x.network || x.paths ? [{ key: "warm", label: "Warm paths", group: "signals" as const, icon: "warm" as const, href: p("warm"), page: "warm" as const, count: x.networkN || null }] : []),
    { key: "pipeline", label: "Pipeline", group: "close", icon: "pipeline", href: p("pipeline"), page: "pipeline", count: x.pipelineN || null, spoken: x.pipelineN ? `${x.pipelineN} open deals` : undefined },
    // Proposals and Contracts held back (owner, 2026-12-15, lib/soon.ts): the name with a "Coming soon" tag, opening the product's Coming soon page.
    {
      key: "proposals", label: "Proposals", group: "close", icon: "proposals", href: p("proposals"), page: "proposals",
      ...(x.soon?.includes("proposals") ? { pill: { text: SOON_TAG, kind: "beta" as const }, spoken: SOON_TAG.toLowerCase() } : { count: x.proposalsN || null }),
    },
    {
      key: "contracts", label: "Contracts", group: "close", icon: "contracts", href: x.hrefs.contracts, page: "contracts",
      ...(x.soon?.includes("contracts") ? { pill: { text: SOON_TAG, kind: "beta" as const }, spoken: SOON_TAG.toLowerCase() } : { pill: { text: "New", kind: "new" as const } }),
    },
    {
      key: "evidence", label: "Evidence Bank", group: "close", icon: "evidence", href: p("evidence"), page: "evidence",
      ...(x.soon?.includes("evidence")
        ? { pill: { text: SOON_TAG, kind: "beta" as const }, spoken: SOON_TAG.toLowerCase() }
        : { pill: x.close ? { text: "New", kind: "new" as const } : { text: x.closeHidden ? "Pro" : "Ultra", kind: "plan" as const }, ...(x.close ? {} : { gated: true, spoken: x.closeHidden ? "on the Pro plan" : "on the Ultra plan" }) }),
    },
    { key: "fractionals", label: "Fractionals", group: "community", icon: "fractionals", href: p("peers"), page: "peers" },
    { key: "messages", label: "Messages", group: "community", icon: "messages", href: p("messages"), page: "messages", count: x.unread || null, spoken: x.unread ? `${x.unread} unread` : undefined },
    { key: "alerts", label: "Alerts and workflows", group: "automate", icon: "alerts", href: p("alerts"), page: "alerts", pill: { text: "Beta", kind: "beta" } },
    { key: "agent", label: "Agent access", group: "automate", icon: "agent", href: p("agent"), page: "agent" },
    { key: "rates", label: "Rate benchmarks", group: "workspace", icon: "rates", href: p("rates"), page: "rates" },
    { key: "credits", label: "Credits and usage", group: "workspace", icon: "credits", href: p("credits"), page: "credits", count: x.credits, spoken: `${x.credits} credits` },
    { key: "settings", label: "Settings", group: "workspace", icon: "settings", href: p("settings"), page: "settings" },
    ...(x.admin ? [{ key: "metrics", label: "Pilot metrics", group: "workspace" as const, icon: "metrics" as const, href: p("metrics"), page: "metrics" as const, admin: true }] : []),
  ];
  return items.map((it) => ({ ...it, current: it.key === on }));
}

/** The phone's tab bar in the new look: these four, then More (the rest, in its groups). */
export const TAB_KEYS2 = ["today", "companies", "radar", "messages"] as const;
export const moreOn2 = (items: NavItem2[]) => !items.some((it) => it.current && (TAB_KEYS2 as readonly string[]).includes(it.key));
