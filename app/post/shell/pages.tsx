"use client";

import "../admin3/place";
import "../gdrive/opened"; // keeps the address the app opened with, before the shell tidies it
import { HiringWait } from "../hiring/HireBones";
import type { BoneShape } from "../bones";
import { Loading } from "../states";
import { PageShell } from "../ui3/frames";

/**
 * The page registry: every page the app draws in place of the table, by its key, and the one
 * context they all read (AppCtx). TradingPost.tsx owns the place (the address, the record, the
 * overlays) and the table; it builds an AppCtx and draws `PAGES[page]`. A new page is a new file
 * and one entry here, so nobody needs to edit TradingPost to add one.
 *
 *   PAGES          key to PageDef: its component, its title (the header and the tab title), where
 *                  it sits in the header's breadcrumb, and how its <main> is styled
 *   AppCtx         what TradingPost hands every page (see the interface for each field)
 *   useApp()       read it in a page
 *   pageDef(k)     the entry for a key, or null (the table and Home are TradingPost's own)
 *
 * Four slots belong to the new look (RN_UI2), each the page that takes an old one's place:
 *
 *   home2       Home in the new look (Home2.tsx), in place of today's Home.
 *   companies2  the Companies workbench (workbench/CompaniesWorkbench.tsx), in place of the
 *               table while it lists companies. It reads and changes the table's place (TableCtx).
 *   (Find, the old page key "find", was retired on 2026-12-15: ?p=find and every way it opened land on
 *   Companies, whose Ask Merlin bar is Find's plain-words search; Lookalikes is in Crystal Ball.)
 *   people2     People (people/People.tsx), in place of the table while it lists people (Data / People).
 *               It reads the table's place (TableCtx) for its filters and the list type.
 *   seats2      Seats (seatsPage/SeatsPage.tsx), in place of the table while it lists seats (not
 *               Hiring now): its tabs All seats and Seats that ended lately. Its third tab, Your
 *               seats, is the page "seats" (today's Seats.tsx inside it), so ?p=seats lands there.
 *
 *   hiring2     Hiring now (hiring/HiringNow.tsx), in place of the table while it lists seats on the
 *               "hiring" view (every old Hiring now address). Its rows come 50 at a time from the
 *               server (GET /api/hiring); the table's functions on the address are its first pick.
 *
 *   company2    the company record (company/CompanyPage.tsx) while one is open (?c=<id>), in place of
 *               the list or page it was opened over, on wider screens (AppCtx.record). Phones keep
 *               the record drawer (Drawer.tsx).
 *
 * tableSlotOf(recordType, tab) (shell/slots.ts) names the slot that takes the table's place, or null.
 *
 * An entry with `placeholder` and no `component` draws today's page instead (TradingPost).
 */
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import { createContext, useContext, type ComponentType, type ReactNode } from "react";
import type { Me, SavedViewRec, View } from "@/lib/tableTypes";
import type { Act } from "../../ui/shared";
import type { RadarRange, RadarView } from "@/lib/radar/types";
import { YOUR_FEATURE } from "@/lib/radar/types";
import type { CoInfo, Facets, Filters, HireCtx, RecordType, Row, SeatInfo, SortKey, Tab } from "../model";
import type { Layout } from "../hooks";
import type { AddOpts } from "../ui";
import type { Ui2Page } from "../place";
import type { SixKey } from "../getStarted";
import type { HomeProps } from "../Home";
import { MyCredits } from "../Credits";
import { MessagesPage } from "../Messages";
import { RadarPage } from "../Radar";
import { BillingPage } from "../Billing";
import { Seats } from "../Seats";
import { PipelinePage } from "../Pipeline";
import { GetInPage, WayInPage } from "../network/Ways";
import { NetworkPage } from "../network/Network"; // [google network]
import { useNetwork } from "../network/useNetwork";
import { useEffect, useState } from "react";
import type { AskPlan } from "@/lib/ask";
import { EMPTY_FILTERS } from "../model";
import { findCompany, looksLikeSite } from "../../ui/find";
import { setCrystalView } from "../ui3/crystalView";
import { setTargetsMode } from "../ui3/targetsMode";
import { setRatesStart } from "../pageStart";
import { firstOf, ownOf } from "../firstVisit";
// Where Settings opens: read from the address as the shell loads, before the app rewrites it (settings/at.ts).
import "../settings/at";

/* ---------- the keys ---------- */

/**
 * Every place the app draws. "today" (Home) and "table" are TradingPost's own; the rest are pages
 * here. The new look adds Ui2Page (place.ts UI2_PAGES: find, warm, alerts, agent, settings).
 */
export type ShellPage =
  | "today" | "table" | "credits" | "rates" | "seats" | "metrics" | "messages" | "integrations" | "notifications" | "partners" | "billing"
  | "radar" | "network" | "fractionals" | "pipeline" | "proposals" | "peers" | "getin" | Ui2Page;

/* ---------- what every page reads ---------- */

/** The table as TradingPost keeps it: the companies workbench (companies2) reads and changes it through these. */
export interface TableCtx {
  /** What it lists: companies, seats (engagements) or people. */
  recordType: RecordType;
  setRecordType: (t: RecordType) => void;
  /** The view: all, hiring, repeat, unlocked, following, needs (model.ts TABS). */
  tab: Tab;
  setTab: (t: Tab) => void;
  /** The sort in use (the member's pick, else the view's default), and the sorts this list offers. null puts the default back. */
  sort: SortKey;
  /** The member's own pick, or null while the view's default applies. */
  sortPicked: SortKey | null;
  setSort: (s: SortKey | null) => void;
  sorts: { key: SortKey; label: string }[];
  /** The filters in play (the onboarding preset and a widened search applied). setFilters keeps the preset's rules (TradingPost setEff). */
  filters: Filters;
  setFilters: (f: Filters) => void;
  clearFilters: () => void;
  /** How many filters are on, and each as a chip that takes it off. */
  nFilters: number;
  chips: { id: string; label: string; clear: () => void }[];
  /** Hiring now: every function's open roles (the address's af=1), not only the member's. Optional: a page without Hiring now ignores it. */
  allFns?: boolean;
  setAllFns?: (on: boolean) => void;
  /** The search typed (the list reads it deferred). */
  query: string;
  setQuery: (q: string) => void;
  /** The list in order (frozen while a record is open, so "3 of 64" holds), the rows drawn so far (Show more), and how many it has in all. */
  rows: Row[];
  shown: Row[];
  total: number;
  /** Draw the next 50. */
  showMore: () => void;
  /** Only the first screen is here: the list waits for the whole table. */
  listWaits: boolean;
  /** Counts per view and per filter value, per list (companies, seats, people), and on file. */
  facets: Facets;
  typeCounts: Record<RecordType, number>;
  totals: Record<RecordType, number>;
  /** Open a row's record (the drawer), and the row whose record is open. */
  openRow: (r: Row) => void;
  openKey: string | null;
  /** The previous visit (ISO), for "new since" marks; null on a first visit. */
  since: string | null;
  /** Recently hired is on: which functions and the window (rows say who was hired and when). */
  hire: HireCtx | null;
  /** Saved views (lists), the one on screen, open one, and "Save this view" (its sheet, or the plans on Free). */
  views: SavedViewRec[];
  currentView: string | null;
  openView: (v: SavedViewRec) => void;
  /** Open a list with these filters and sort (Ask Merlin's answer): Companies in its full table, People or Seats. */
  openList: (x: { type: RecordType; filters: Filters; sort: SortKey | null }) => void;
  askSave: () => void;
  /** The ideal client pill (or Recently hired's sentence) as the old look draws it over the list; null where it doesn't apply. */
  pill: ReactNode;
  /** The filter panel (Filters.tsx) with these filters and counts, under an optional head. */
  filterPanel: (head?: ReactNode) => ReactNode;
  /** A search field bound to `query` (the old top bar's), for a page to place. */
  searchField: ReactNode;
}

/** What the pages that exist today read from the shell (each was a prop TradingPost passed). */
export interface ShellState {
  /** Crystal Ball: the day's or range's data, its rows, and the member as the cells see them. */
  /** `pending`: another range is on its way and `stale` is the last answer (Radar.tsx useRadarDay); `asked`: that range. */
  radar: { data: RadarView | null; failed: string | null; reload: () => void; rows: Row[]; pending?: boolean; stale?: RadarView | null; asked?: import("@/lib/radar/types").RadarRange | null };
  cellMe: Me;
  setRadarRange: (r: RadarRange) => void;
  radarKnow: boolean;
  setRadarKnow: (on: boolean) => void;
  /** Your network at one of its parts ("nw-warm"). */
  openNetwork: (section: string | null) => void;
  netSection: string | null;
  /** Integrations opened at its Claude section (an old "Use it in Claude" link). */
  claudeLink: boolean;
  /** Peers on Every fractional (the directory). */
  peersAll: boolean;
  setPeersAll: (on: boolean) => void;
  /** Your seats: the member's seats, the one to open at, whether its search comes first, and the way back to the fact the zero-credits wall was on. */
  seats: SeatInfo[];
  seatFocus: string | null;
  seatSearch: boolean;
  seatBack: { name: string; go: () => void } | null;
  /** Warm paths: one company's way in (?w=), or none (the list). */
  wayCo: string | null;
  setWayCo: (id: string | null) => void;
}

/** Getting started and first visits (journey.ts, firstVisit.ts). */
export interface StartCtx {
  /** Getting started as every page draws it: the journey (journey.ts journeyCard), one list and one count. */
  card: import("../journey").StartCard;
  /** Run a step's action (the same as its button on Home and the rail card): a journey step, or an older key (the ideal client). */
  run: (key: SixKey | import("../journey").JourneyKey) => void;
  /** The activation journey (app/post/journey.ts): Home leads with it, every page carries its next step. */
  journey: import("../journey").Journey;
  runJourney: (key: import("../journey").JourneyKey) => void;
  /** Getting started is closed (Home's "Hide"), or every step is done. */
  hidden: boolean;
  hide: () => void;
  /** A page's "what this page is for" strip is dismissed (Profile.stripsOff). */
  stripOff: (key: string) => boolean;
  dismissStrip: (key: string) => void;
}

/**
 * The company record open now (TradingPost's record, BUILD_PLAN F0: the record stays ?c=), for the
 * company page (company/CompanyPage.tsx), which the new look draws in place of the list on wider
 * screens. Phones and the old look keep the drawer. Null while no record is open.
 */
export interface RecordCtx {
  info: CoInfo;
  me: Me;
  /** A seat or a person to open at. */
  focus: string | null;
  /** "3 of 64" in the list it was opened from, or null. */
  pos: { n: number; of: number } | null;
  /** Back to the list or the page it was opened from (Esc). */
  onClose: () => void;
  /** The previous or next company in that list (K, J). */
  onStep: (d: 1 | -1) => void;
  /** Opened from Crystal Ball or Home's card at a company it lists. */
  crystal: boolean;
  /** The breadcrumb before the company's name: Companies (or the list), Crystal Ball, Home. */
  crumbs: import("./Header").Crumb[];
}

export interface AppCtx {
  /** The member's whole view, their Me (= view.me), the action call and a refresh of the view. */
  view: View;
  me: Me;
  act: Act;
  refresh: () => Promise<void>;
  /** Every company with its seats and people (model.ts deriveAll), and by id. A company found by exact name is in byId as its named record. */
  infos: CoInfo[];
  byId: Map<string, CoInfo>;
  /** Only the first screen's companies are here; the whole table is on its way. */
  waiting: boolean;
  /** The whole table failed after its retries: a page that waits for it says so, and this tries again. */
  fullFailed: (() => void) | null;
  layout: Layout;
  phone: boolean;
  /** The new look is on (RN_UI2, Me.ui2). */
  ui2: boolean;
  /** Your network is on (RN_GOOGLE) and loaded: the member's contacts are a source. */
  network: boolean;
  /** The page on screen. */
  page: ShellPage;
  /** Open a company's record, at a seat or a person when `focus` is given. Closing it comes back here. */
  openCompany: (id: string, focus?: string) => void;
  /** Open a page (closes the record and any sheet; asks first while a proposal has an unsaved edit). Old keys open their new home under the new look. */
  openPage: (p: ShellPage) => void;
  /** The address of a page, for a real link (middle-click opens a new tab). */
  hrefOf: (p: ShellPage) => string;
  /** Back to Home or the table, whichever this page was opened over. */
  toBase: () => void;
  /** Add what you know (the sheet), optionally on a company or with a query. */
  openAdd: (o?: AddOpts) => void;
  /** Your seats, at one seat when given. */
  openSeats: (engagementId?: string) => void;
  /** Your profile sheet (the ideal client). */
  openProfile: () => void;
  /** The table, for the workbench and Find. */
  table: TableCtx;
  /** What today's pages read from the shell. */
  shell: ShellState;
  /** What the old look draws, for a placeholder to draw until its new page exists. */
  legacy: { home: ReactNode; table: ReactNode; homeProps: HomeProps };
  /** The new header's right side (bell, credits pill, Add what you know), for a page that draws its own header (Home). */
  headerActions: ReactNode;
  start: StartCtx;
  /** The company record open now, for the company page (null without one, and on phones, where the drawer draws it). */
  record?: RecordCtx | null;
}

const Ctx = createContext<AppCtx | null>(null);
export const AppCtxProvider = Ctx.Provider;
/** The shell's context, in any page. */
export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("AppCtx missing");
  return c;
}
/** The same, or null outside the app (a component that also renders elsewhere). */
export const useAppMaybe = () => useContext(Ctx);

/* ---------- the registry ---------- */

export interface PageDef {
  /** The page's name: the header's title or the breadcrumb's last part, and the browser tab's title. */
  title: string;
  /** What to draw. Absent on a placeholder whose old page TradingPost draws. */
  component?: ComponentType;
  /** Not built yet: what stands in (TradingPost draws it). "home" today's Home, "table" today's table. */
  placeholder?: "home" | "table";
  /** The breadcrumb's parts before the title (each a page). Absent: Home, then the title. */
  crumbs?: ShellPage[];
  /** The page draws its own header (Home's greeting). It places ctx.headerActions itself. */
  ownHeader?: boolean;
  /** The page places its own "what this page is for" strip (shell/PageStrip.tsx); else the shell draws it under the header. */
  ownStrip?: boolean;
  /** Classes on its <main> besides "tp-main tp-main-page". */
  mainClass?: string | ((c: AppCtx) => string);
  /** Draw it only when this holds (Pilot metrics for admins, Plan and billing while billing is live); else the table, as before. */
  when?: (c: AppCtx) => boolean;
  /** While the whole table is on its way, this page waits for it ("Loading all companies"); else it shows its own head. */
  needsTable?: boolean;
  /**
   * The page draws from the first screen while the whole table is on its way, instead of a page skeleton (Settings:
   * its own parts load on their own, and the one part that lists every company waits for them itself).
   */
  drawsWhileWaiting?: boolean;
}

/*
 * Pages a member opens now and then load on their own: Home and the table paint without them, and
 * they are fetched once the whole table is here (preloadPages, from TradingPost).
 */
const pageWaitOf = (shape: BoneShape, head: string | boolean = true, pills = false) => {
  const W = () => (
    <div className="tp-allwait">
      <Loading line={typeof head === "string" ? `Loading ${head}` : "Loading the page"} shape={shape} head={head} pills={pills} />
    </div>
  );
  return W;
};
/** A page whose code is on its way: its name where it is known, and its shape in bones (bones.tsx). */
const pageWait = pageWaitOf("list");
const loadIntegrations = () => import("../Integrations");
const loadNotifications = () => import("../Notifications");
const loadBenchmarks = () => import("../Benchmarks");
const loadFractionals = () => import("../Fractionals");
const loadPeers = () => import("../Peers");
const loadAdmin = () => import("../Admin");
const Integrations = onDemand((loading) => dynamic(() => loadIntegrations().then((m) => m.Integrations), { ssr: false, loading }), { wait: pageWait });
const Notifications = onDemand((loading) => dynamic(() => loadNotifications().then((m) => m.Notifications), { ssr: false, loading }), { wait: pageWait });
const Benchmarks = onDemand((loading) => dynamic(() => loadBenchmarks().then((m) => m.Benchmarks), { ssr: false, loading }), { wait: pageWait });
// Peers (Peers.tsx): fellow fractionals to work with; the Fractionals directory is its Every fractional view.
const PeersPage = onDemand((loading) => dynamic(() => loadPeers().then((m) => m.PeersPage), { ssr: false, loading }), { wait: pageWaitOf("table", "Fractionals") });
const Admin = onDemand((loading) => dynamic(() => loadAdmin().then((m) => m.Admin), { ssr: false, loading }), { wait: pageWait });
// Proposals (Proposals.tsx), loaded when opened.
const ProposalsPage = onDemand((loading) => dynamic(() => import("../Proposals").then((m) => m.ProposalsPage), { ssr: false, loading }), { wait: pageWaitOf("list", "Proposals") });
/*
 * The new look's own pages load on their own too, so the old look's first paint carries none of
 * their code. A member in the new look fetches them once the whole table is here (preloadPages).
 */
const loadHome2 = () => import("../Home2");
const loadWorkbench = () => import("./workbenchPage");
const loadPeople = () => import("../people/People");
const loadSeatsPage = () => import("../seatsPage/SeatsPage");
const loadCompany = () => import("../company/CompanyPage");
const loadCrystal = () => import("../crystal/CrystalBall");
const loadHiring = () => import("../hiring/HiringNow");
const loadWarm = () => import("../network/WarmPaths");
const loadContracts = () => import("../contracts/ContractsPage");
const loadEvidence = () => import("../evidence/Evidence");
const loadAlerts = () => import("../alerts/Alerts");
const loadAgent = () => import("../agent/AgentAccess");
const loadSettings = () => import("../settings/SettingsPage");
const Home2 = onDemand((loading) => dynamic(() => loadHome2().then((m) => m.Home2), { ssr: false, loading }), { wait: pageWaitOf("home") });
const WorkbenchPage = onDemand((loading) => dynamic(() => loadWorkbench().then((m) => m.WorkbenchPage), { ssr: false, loading }), { wait: pageWaitOf("table", true, true) });
// The company record as a page (company/CompanyPage.tsx), in place of the list while a record is open.
const CompanyPage = onDemand((loading) => dynamic(() => loadCompany().then((m) => m.CompanyPage), { ssr: false, loading }), { wait: pageWaitOf("record", false) });
const SeatsPage = onDemand((loading) => dynamic(() => loadSeatsPage().then((m) => m.SeatsPage), { ssr: false, loading }), { wait: pageWaitOf("table", "Seats") });
/** People and Seats as a table or cards (RN_TABLES2, Me.tables2). */
const People2 = onDemand((loading) => dynamic(() => import("../ui3/tables2/People2").then((m) => m.People2), { ssr: false, loading }), { wait: pageWaitOf("table", "People") });
const Seats2 = onDemand((loading) => dynamic(() => import("../ui3/tables2/Seats2").then((m) => m.Seats2), { ssr: false, loading }), { wait: pageWaitOf("table", "Seats") });
const PeoplePage = onDemand((loading) => dynamic(() => loadPeople().then((m) => m.PeoplePage), { ssr: false, loading }), { wait: pageWaitOf("table", "People") });
// Crystal Ball in the new look (crystal/CrystalBall.tsx); the old look keeps Radar.tsx.
const CrystalBall = onDemand((loading) => dynamic(() => loadCrystal().then((m) => m.CrystalBallPage), { ssr: false, loading }), { wait: pageWaitOf("list", "Crystal Ball") });
const HiringNowPage = onDemand((loading) => dynamic(() => loadHiring().then((m) => m.HiringNow), { ssr: false, loading }), { wait: HiringWait });
// Warm paths (network/WarmPaths.tsx): the map, the list, the path and the sources.
const WarmPathsPage = onDemand((loading) => dynamic(() => loadWarm().then((m) => m.WarmPaths), { ssr: false, loading }), { wait: pageWaitOf("list", "Warm Paths") });
// Contracts (contracts/ContractsPage.tsx): drop a PDF, the flow, the table and saved contracts.
const ContractsPageL = onDemand((loading) => dynamic(() => loadContracts().then((m) => m.ContractsPage), { ssr: false, loading }), { wait: pageWait });
// Contracts rebuilt (contracts/Contracts2.tsx, RN_CONTRACTS2): the list, the four-step send flow and the detail. Off: the page above, as before.
const Contracts2L = onDemand((loading) => dynamic(() => import("../contracts/Contracts2").then((m) => m.Contracts2Page), { ssr: false, loading }), { wait: pageWait });
/** The address the app opened with, before the shell tidies it (?p=contracts&new=1, &dc=<id>): the rebuilt Contracts reads it once. */
const openedWith = typeof window !== "undefined" ? window.location.search : "";
/** The part of the page that address named (#co-tab-people), before the shell tidied it: the company page reads it once. */
let openedHash = typeof window !== "undefined" ? window.location.hash : "";
export const takeOpenedHash = (): string => {
  const h = openedHash;
  openedHash = "";
  return h;
};
let openedTaken = false;
export const takeOpenedWith = (): string => {
  if (openedTaken) return "";
  openedTaken = true;
  return new URLSearchParams(openedWith).get("p") === "contracts" ? openedWith : "";
};
/**
 * Your map (lib/grow.ts): the app opened from a "you already know each other" email (?p=network&hi=<id> or &seats=<id>),
 * "See your map" in an email or the bell (&map=1), or with Invite the fractionals you know (?invite=known; from the monthly email with
 * &pick=<ids> and &via=monthly, lib/inviteMonthly.ts). Each is read once.
 */
const growTaken = new Set<string>();
export const takeOpenedGrow = (k: "hi" | "seats" | "invite" | "pick" | "via" | "map"): string | null => {
  if (growTaken.has(k)) return null;
  growTaken.add(k);
  return new URLSearchParams(openedWith).get(k);
};
/** Evidence Bank opened at one message from a public page (?p=evidence&lead=<id>), or "1" for all of them. Read once. */
let leadTaken = false;
export const takeOpenedLead = (): string | null => {
  if (leadTaken) return null;
  leadTaken = true;
  const q = new URLSearchParams(openedWith);
  return q.get("p") === "evidence" ? q.get("lead") : null;
};
/** Evidence Bank opened at their website (?p=evidence&site=...): back from a builder's yes page, or from "Merlin can connect it now". Read once. */
let siteTaken = false;
export const takeOpenedSite = (): "open" | "connected" | "denied" | "failed" | "first" | null => {
  if (siteTaken) return null;
  siteTaken = true;
  const q = new URLSearchParams(openedWith);
  const x = q.get("p") === "evidence" ? q.get("site") : null;
  return x === "open" || x === "connected" || x === "denied" || x === "failed" || x === "first" ? x : null;
};
/** Your seats opened at one seat (?p=seats&seat=<id>: a seat just claimed from its email, lib/claimPilot.ts claimPromise). */
export const openedSeat = (): string | null => {
  const q = new URLSearchParams(openedWith);
  return q.get("p") === "seats" ? q.get("seat") : null;
};
/** My signals (RN_SIGNALS): the app opened on Act now (?p=radar&actnow=1, the Monday summary's link). Read once. */
let actNowTaken = false;
export const takeOpenedActNow = (): boolean => {
  if (actNowTaken) return false;
  actNowTaken = true;
  return new URLSearchParams(openedWith).get("actnow") === "1";
};
/** Who's looking (RN_VISITORS): the app opened from its Slack post, ?p=radar&look=<company> (or 1), &write=1 with the note open. It
 * holds through a remount of the page while the app settles, and ends once Who's looking is drawn (lookOpenedDone). */
let lookDone = false;
export const openedLook = (): { id: string | null; write: boolean; /** What the page showed (RN_LOOK2, ui3/look2/model.ts lookCode). */ show: string } | null => {
  const q = new URLSearchParams(lookDone ? "" : openedWith);
  const v = q.get("look");
  return v ? { id: v === "1" ? null : v, write: q.get("write") === "1", show: q.get("show") ?? "" } : null;
};
/** Back from Slack on Who's looking, not connected (?lookSlack=failed). Said once. */
let lookSlackSaid = false;
export const takeLookSlack = (): boolean => {
  const no = !lookSlackSaid && new URLSearchParams(openedWith).get("lookSlack") === "failed";
  lookSlackSaid = true;
  return no;
};
export const lookOpenedDone = () => {
  lookDone = true;
};
/** Is the rebuilt Contracts on (GET /api/contracts?probe=1)? Asked once a page load; anything but a yes is the old page. */
let contracts2Probe: Promise<boolean> | null = null;
let contracts2Known: boolean | null = null;
const probeContracts2 = () =>
  (contracts2Probe ??= fetch("/api/contracts?probe=1", { headers: { accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : { on: false }))
    .then((j: { on?: boolean }) => (contracts2Known = j.on === true))
    .catch(() => (contracts2Known = false)));
// Evidence Bank (evidence/Evidence.tsx): the case library, the build panel, matching; the upgrade screen without Close.
const EvidencePageL = onDemand((loading) => dynamic(() => loadEvidence().then((m) => m.EvidencePage), { ssr: false, loading }), { wait: pageWait });
// Alerts and workflows (alerts/Alerts.tsx): every alert in one table, where they go, the starter gallery. The old look keeps Notifications.
const AlertsPageL = onDemand((loading) => dynamic(() => loadAlerts().then((m) => m.AlertsPage), { ssr: false, loading }), { wait: pageWait });
// Agent access (agent/AgentAccess.tsx): the member's agents, the tools' switches, the daily spend limit and the log.
const AgentAccessL = onDemand((loading) => dynamic(() => loadAgent().then((m) => m.AgentAccess), { ssr: false, loading }), { wait: pageWait });
// Settings (settings/SettingsPage.tsx): the section list with Your setup, Connections, Notifications and the rest.
const SettingsL = onDemand((loading) => dynamic(() => loadSettings().then((m) => m.SettingsPage), { ssr: false, loading }), { wait: pageWaitOf("form", false) });
// Rate benchmarks (rates/RatesPage.tsx) and Credits and usage (credits/CreditsUsage.tsx), each with its tabs. The old look keeps Benchmarks, Your credits and Plan and billing.
const loadRates2 = () => import("../rates/RatesPage");
const loadCredits2 = () => import("../credits/CreditsUsage");
const RatesPageL = onDemand((loading) => dynamic(() => loadRates2().then((m) => m.RatesPage), { ssr: false, loading }), { wait: pageWaitOf("table", "Rate benchmarks") });
const CreditsUsageL = onDemand((loading) => dynamic(() => loadCredits2().then((m) => m.CreditsUsage), { ssr: false, loading }), { wait: pageWait });
/** The new look's pages, fetched while the member reads. */
export const preloadUi2 = () => [loadHome2, loadWorkbench, loadCompany, loadPeople, loadSeatsPage, loadCrystal, loadHiring, loadWarm, loadContracts, loadEvidence, loadRates2, loadCredits2, loadSettings, loadAlerts, loadAgent];
/** Fetch the pages while the member reads: opening one is then instant. */
export const preloadPages = (admin: boolean) => [loadIntegrations, loadBenchmarks, loadFractionals, loadPeers, ...(admin ? [loadAdmin] : [])];

/* Today's pages, each as the shell drew it (the same props, now read from AppCtx). */

function CreditsP() {
  const c = useApp();
  if (c.ui2) return <CreditsUsageL page="credits" />;
  return <MyCredits view={c.view} refresh={c.refresh} onUseInClaude={() => c.openPage(c.ui2 ? "agent" : "integrations")} onNotifications={() => c.openPage("notifications")} />;
}
function IntegrationsP() {
  const c = useApp();
  return (
    <Integrations
      onBack={c.toBase}
      onCredits={() => c.openPage("credits")}
      section={c.shell.claudeLink || c.page === "agent" ? "claude" : undefined}
      onNetwork={() => c.openPage("network")}
      onNotifications={() => c.openPage("notifications")}
      onAgent={c.ui2 ? () => c.openPage("agent") : undefined}
    />
  );
}
function NotificationsP() {
  const c = useApp();
  return <Notifications view={c.view} onIntegrations={() => c.openPage("integrations")} />;
}
/** Alerts and workflows: the new look's page (alerts/Alerts.tsx); the old look keeps Notifications at its own address. */
function AlertsP() {
  const c = useApp();
  if (!c.ui2) return <NotificationsP />;
  return <AlertsPageL />;
}
function RatesP() {
  const c = useApp();
  if (c.ui2) return <RatesPageL />;
  return <Benchmarks view={c.view} refresh={c.refresh} />;
}
function MetricsP() {
  const c = useApp();
  return <Admin view={c.view} refresh={c.refresh} />;
}
function MessagesP() {
  const c = useApp();
  return <MessagesPage onBack={c.toBase} openCompany={(id) => c.openCompany(id)} />;
}
function RadarP() {
  const c = useApp();
  const s = c.shell;
  // The new look: Crystal Ball on the workbench, with its side panel, tuning and Why not (crystal/CrystalBall.tsx).
  if (c.ui2) return <CrystalBall />;
  return (
    <RadarPage
      view={s.radar.data}
      failed={s.radar.failed}
      reload={s.radar.reload}
      rows={s.radar.data ? s.radar.rows : []}
      me={s.cellMe}
      phone={c.phone}
      onBack={c.toBase}
      onProfile={c.openProfile}
      onRange={s.setRadarRange}
      openCompany={c.openCompany}
      know={s.radarKnow}
      onKnow={s.setRadarKnow}
      onWarm={() => s.openNetwork("nw-warm")}
    />
  );
}
function BillingP() {
  const c = useApp();
  // The new look: Plan and billing is its own page, apart from Credits and usage (every email's ?p=billing&plans=1 and Stripe's way back land there).
  if (c.ui2) return <CreditsUsageL page="billing" />;
  return <BillingPage view={c.view} refresh={c.refresh} />;
}
function PeersP() {
  const c = useApp();
  return <PeersPage infos={c.infos} waiting={c.waiting} all={c.shell.peersAll || c.page !== "peers"} onAll={c.shell.setPeersAll} onProfile={c.openProfile} openCompany={c.openCompany} />;
}
/** Your seats. In the new look it is the Seats page's third tab (seatsPage/SeatsPage.tsx), with today's page inside it. */
function SeatsP() {
  const c = useApp();
  if (c.ui2) return <SeatsPage at="mine" />;
  return <Seats seats={c.shell.seats} infos={c.infos} focus={c.shell.seatFocus} search={c.shell.seatSearch} back={c.shell.seatBack} />;
}
/** Seats in place of the table while it lists seats: All seats, or Seats that ended lately. */
function Seats2P() {
  if (useApp().me.tables2) return <Seats2 />;
  return (
    <PageShell template="list" legacy className="wb-host sp-host">
      <SeatsPage at="data" />
    </PageShell>
  );
}
function PipelineP() {
  const c = useApp();
  return <PipelinePage infos={c.infos} openCompany={c.openCompany} onIntegrations={() => c.openPage("integrations")} />;
}
function ProposalsP() {
  const c = useApp();
  return <ProposalsPage view={c.view} infos={c.infos} />;
}
/**
 * Where you can get in, and Your way into one company (network/Ways.tsx). In the new look the list
 * is Warm paths (network/WarmPaths.tsx); one company's way in (?w=) is the same page as before.
 */
function GetInP() {
  const c = useApp();
  return c.shell.wayCo ? (
    <WayInPage company={c.shell.wayCo} phone={c.phone} infos={c.infos} onBack={() => c.shell.setWayCo(null)} />
  ) : c.ui2 ? (
    <WarmPathsPage />
  ) : (
    <GetInPage infos={c.infos} phone={c.phone} openCompany={c.openCompany} />
  );
}
/** [google network] Your network: the member's own, from Google and their own Claude. */
function NetworkP() {
  const c = useApp();
  const off = useNetwork().off;
  // The new look without Google on this Merlin: ?p=network lands on Warm paths, where Bring in who you know is (never the table).
  if (c.ui2 && off) return <WarmPathsPage />;
  return (
    <NetworkPage
      infos={c.infos}
      me={c.me}
      onBack={c.toBase}
      openCompany={c.openCompany}
      onProfile={c.openProfile}
      section={c.shell.netSection}
      onSeats={() => c.openSeats()}
      onClaude={() => (c.openPage("integrations"), setTimeout(() => document.getElementById("claude-network")?.scrollIntoView({ block: "start" }), 400))}
      refresh={c.refresh}
    />
  );
}

/* ---------- the new look's own pages ---------- */

/** A dismissed strip: on the member's profile (Profile.stripsOff), or dismissed in this visit. */
export const stripGone = (c: AppCtx, k: string) => c.start.stripOff(k) || (c.me.stripsOff ?? []).includes(k);

/**
 * Where an Ask Merlin answer lands from Home, Companies or the workbench (Find was retired on 2026-12-15): a list goes to
 * its own page with the filters set (Companies, People, Seats), a company typed by name opens that company, Lookalikes is
 * Crystal Ball's, open roles Hiring now, and a page it names opens.
 */
export function askGo(c: AppCtx, plan: AskPlan, text: string) {
  const hp = c.legacy.homeProps;
  if (plan.company && (plan.page === "lookup" || plan.page === "warm" || plan.page === "find")) return void lookupGo(c, plan.company);
  if (plan.page === "find" || plan.page === "lookup") return listGo(c, plan);
  if (plan.page === "hiring") return hp.roles.go();
  if (plan.page === "radar") return hp.radar.go();
  // "What should I charge …" opens Rate benchmarks with the question asked there (rates/start.ts).
  if (plan.page === "rates" && c.ui2) setRatesStart(text);
  c.openPage(plan.page);
}

/** Ask's filters over the table's empty ones (find/findModel.ts filtersFromAsk, kept here so the shell loads nothing of it). */
const filtersFromAsk = (a: AskPlan["filters"], keepIcp: boolean): Filters => {
  const out: Filters = { ...EMPTY_FILTERS, icp: keepIcp };
  for (const [k, v] of Object.entries(a)) if (v !== undefined && k in out) (out as unknown as Record<string, unknown>)[k] = v;
  return out;
};

/** A list Ask describes, on its own page with its filters set: Companies, People or Seats (the table's own place). */
export function listGo(c: AppCtx, plan: AskPlan) {
  if (plan.kind === "lookalikes") return openLookalikes(c);
  if (plan.kind === "fractionals") return c.openPage("fractionals");
  if (plan.kind === "roles") return c.legacy.homeProps.roles.go();
  // The member's own sets: the companies they have a way into are Warm Paths, the ones in their pipeline the pipeline.
  if (plan.filters.wayIn) return c.openPage("warm");
  if (plan.filters.inPipeline) return c.openPage("pipeline");
  const type = plan.kind === "people" ? "people" : plan.kind === "seats" ? "engagements" : "companies";
  c.table.openList({ type, filters: filtersFromAsk(plan.filters, !!plan.filters.icp), sort: (plan.sort as SortKey | null) ?? null });
}

/** Lookalikes: Crystal Ball's own view (it left Companies and Find on 2026-12-15). */
export function openLookalikes(c: Pick<AppCtx, "openPage">) {
  setCrystalView("lookalikes");
  c.openPage("radar");
}

/** Companies (every old way into Find lands here), on its overview in the new design. */
export function openCompanies(c: Pick<AppCtx, "openPage">) {
  setTargetsMode("list");
  c.openPage("find");
}

const foldName = (s: string) => s.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#].*$/, "").replace(/[^a-z0-9.]+/g, "");
/**
 * A company typed by its name or website: that company opens. One the member sees already opens at once; else Merlin
 * looks it up (the find_company rules, app/ui/find.ts); one Merlin doesn't have yet opens Add a company with what was
 * typed (never refused, CLAUDE.md). A lookup that couldn't run searches Companies for the words instead.
 */
export async function lookupGo(c: AppCtx, text: string) {
  const t = text.trim();
  const k = foldName(t);
  const site = looksLikeSite(t);
  const mine = c.infos.find((i) => !i.c.hidden && (foldName(i.c.name) === k || (site && !!i.domain && foldName(i.domain) === k)));
  if (mine) return c.openCompany(mine.c.id);
  const f = await findCompany(t);
  const r = f?.recs[0];
  if (r) return c.openCompany(r.id);
  if (f?.none || !f) return c.openAdd({ query: t, mode: "company" });
  c.table.setQuery(t);
  openCompanies(c);
}

/** Home in the new look (Home2.tsx): Home's own props, Getting started, the first visit and Ask. */
function Home2P() {
  const c = useApp();
  // Read once when Home opens: what the member does here doesn't swap the page under them.
  const [first] = useState(() => firstOf("home", ownOf("home", c.me)).first);
  const run = (k: import("../journey").JourneyKey) => c.start.runJourney(k);
  return (
    <main className="tp-main tp-main-page td-page hm-page h2-page">
      <Home2
        {...c.legacy.homeProps}
        six={c.start.hidden ? null : c.start.card}
        runSix={run}
        first={first}
        stripOn={!stripGone(c, "home")}
        onStripOff={() => c.start.dismissStrip("home")}
        actions={c.headerActions}
        onAsk={(plan, text) => askGo(c, plan, text)}
        openFind={() => openCompanies(c)}
        openLookalikes={() => openLookalikes(c)}
        openPage={(p) => c.openPage(p)}
        openList={(v) => c.table.openView(v)}
      />
    </main>
  );
}

/**
 * The Companies workbench, in place of the table while it lists companies. Its view, filters and
/** The Companies workbench, in place of the table while it lists companies (shell/workbenchPage.tsx). */
function Companies2P() {
  return <WorkbenchPage />;
}

/** The company record as a page (company/CompanyPage.tsx), drawn while AppCtx.record is set. */
function CompanyP() {
  return <CompanyPage />;
}

/** People (people/People.tsx), in place of the table while it lists people. It draws its own <main>. */
function People2P() {
  return useApp().me.tables2 ? <People2 /> : <PeoplePage />;
}

/** Hiring now (hiring/HiringNow.tsx), in place of the table while it lists open roles: 50 roles at a time from GET /api/hiring. */
function Hiring2P() {
  return <HiringNowPage />;
}

/** Contracts (contracts/ContractsPage.tsx), page key "contracts": it draws its own header (Home / Contracts / the contract) and strip. */
function ContractsP() {
  const [on, setOn] = useState<boolean | null>(contracts2Known);
  useEffect(() => {
    if (on === null) void probeContracts2().then(setOn);
  }, [on]);
  if (on === null) return pageWaitOf("list", "Contracts")();
  return on === false ? <ContractsPageL /> : <Contracts2L />;
}

/** Agent access (agent/AgentAccess.tsx), page key "agent" (and ?p=claude) in the new look; the old look keeps Integrations' Claude section. */
function AgentP() {
  const c = useApp();
  return c.ui2 ? <AgentAccessL /> : <IntegrationsP />;
}

/** Settings (settings/SettingsPage.tsx), page key "settings" (and ?p=integrations, Google's return) in the new look; the old look keeps Integrations. */
function SettingsP() {
  const c = useApp();
  return c.ui2 ? <SettingsL /> : <IntegrationsP />;
}

/** Evidence Bank (evidence/Evidence.tsx), page key "evidence" (Close): its own header (Home / Evidence Bank / Your case library) and strip; on Free and Pro, the upgrade screen. */
// Pods (pods/PodsPage.tsx, RN_PODS): your pods, one pod's page and every screen inside it.
const PodsPageL = onDemand((loading) => dynamic(() => import("../pods/PodsPage").then((m) => m.PodsPage), { ssr: false, loading }), { wait: pageWait });
/** The address the app opened with when it names a pod (?p=pods&pod=<id>&pv=<screen>, or &join=<id>&link=<key>). It holds
 * through a remount of the page while the app settles, and ends with the member's first move inside Pods (podsOpenedDone). */
let podsDone = false;
/** The screen of a pod another page asked for (openPod), until Pods has drawn it and put it in the address. */
let podAsked: URLSearchParams | null = null;
/** Open Pods at one pod, on `pv` (a screen of pods/live.ts screenFromQuery; Overview without one). */
export function openPod(openPage: (p: "pods") => void, id: string, pv?: "board" | "members" | "invite" | "talk" | "settings" | "start") {
  podAsked = new URLSearchParams({ p: "pods", pod: id, ...(pv ? { pv } : {}) });
  openPage("pods");
}
export const podWasAsked = () => !!podAsked;
export const takeOpenedPods = (): URLSearchParams | null => {
  if (podAsked) return podAsked;
  if (podsDone) return null;
  const q = new URLSearchParams(openedWith);
  return q.get("p") === "pods" ? q : null;
};
export const podsOpenedDone = () => {
  podsDone = true;
  podAsked = null;
};
/** Pods in the look of Dec 28, 2026 (RN_COMM3): the same page, on Community's ground. */
const Pods3L = onDemand((loading) => dynamic(() => import("../ui3/work/community/new/Pods3").then((m) => m.Pods3), { ssr: false, loading }), { wait: pageWait });
function PodsP() {
  const c = useApp();
  if (c.me.comm3) return <Pods3L />;
  return <PodsPageL />;
}

function EvidenceP() {
  return <EvidencePageL />;
}

// The new look draws one Fractionals page (fractionals/FractionalsPage.tsx) with its own header and strip, full width.
const peersMain = (c: AppCtx) => (c.ui2 ? "wb-host fy-host" : c.shell.peersAll || c.page !== "peers" ? "fr-main" : "");

/**
 * Every page by key. Old keys keep their pages; the new look's keys open the page that is their
 * home today until their own is built (Warm paths is Where you can get in, Alerts and workflows is
 * Notifications; Settings and Agent access are their own pages in the new look, Integrations in the old).
 */
export const PAGES: Partial<Record<ShellPage | "home2" | "companies2" | "company2" | "people2" | "seats2" | "hiring2", PageDef>> = {
  credits: { title: "Your credits", component: CreditsP, ownStrip: true, mainClass: (c) => (c.ui2 ? "cnu-host" : "") },
  integrations: { title: "Integrations", component: IntegrationsP },
  notifications: { title: "Notifications", component: NotificationsP },
  rates: { title: "Rate benchmarks", component: RatesP, ownStrip: true, mainClass: (c) => (c.ui2 ? "rt-host" : "") },
  metrics: { title: "Pilot metrics", component: MetricsP, when: (c) => !!c.me.admin },
  // The new look draws its three columns full width (messages/Messages2.tsx) with its own first-visit strip.
  messages: { title: "Messages", component: MessagesP, ownStrip: true, mainClass: (c) => (c.ui2 ? "ms2-host" : "") },
  radar: { title: YOUR_FEATURE, component: RadarP, mainClass: (c) => (c.ui2 ? "wb-host cb-host" : "rd-main"), needsTable: true, ownStrip: true },
  billing: { title: "Plan and billing", component: BillingP, when: (c) => !!c.me.plan || c.ui2, ownStrip: true, mainClass: (c) => (c.ui2 ? "cnu-host" : "") },
  peers: { title: "Fractionals", component: PeersP, mainClass: peersMain, ownHeader: true, ownStrip: true },
  fractionals: { title: "Fractionals", component: PeersP, mainClass: peersMain, ownHeader: true, ownStrip: true },
  partners: { title: "Fractionals", component: PeersP, mainClass: peersMain, ownHeader: true, ownStrip: true },
  // Community's Referrals tab (the new design draws it: ui3/work/pages.ts); the look before keeps referrals on Fractionals.
  referrals: { title: "Referrals", component: PeersP, mainClass: peersMain, ownHeader: true, ownStrip: true },
  seats: { title: "Your seats", component: SeatsP, mainClass: (c) => (c.ui2 && !c.phone ? "wb-host sp-host" : "ys-main"), ownStrip: true },
  // The new look draws the board full width (pipeline/Board.tsx) with its own first-visit strip.
  pipeline: { title: "Your pipeline", component: PipelineP, ownStrip: true, mainClass: (c) => (c.ui2 ? "wb-host pl2-host" : "") },
  proposals: { title: "Proposals", component: ProposalsP },
  getin: { title: "Where you can get in", component: GetInP, needsTable: true, ownStrip: true, mainClass: (c) => (c.ui2 && !c.shell.wayCo ? "wp-main" : "") },
  network: { title: "Your network", component: NetworkP },
  // The new look's pages (RN_UI2): each opens its home of today until its own exists.
  warm: { title: "Warm paths", component: GetInP, needsTable: true, ownStrip: true, mainClass: (c) => (c.shell.wayCo ? "" : "wp-main") },
  evidence: { title: "Evidence Bank", component: EvidenceP, ownHeader: true, ownStrip: true, mainClass: (c) => (!c.me.plan || c.me.plan.canClose ? "wb-host ev-host" : "") },
  alerts: { title: "Alerts and workflows", component: AlertsP, ownStrip: true, mainClass: (c) => (c.ui2 ? "al-host" : "") },
  agent: { title: "Agent access", component: AgentP, ownStrip: true, mainClass: (c) => (c.ui2 ? "ag-host" : "") },
  settings: { title: "Settings", component: SettingsP, ownHeader: true, ownStrip: true, drawsWhileWaiting: true, mainClass: (c) => (c.ui2 ? "st-host" : "") },
  contracts: { title: "Contracts", component: ContractsP, ownHeader: true, ownStrip: true, mainClass: "ct-main" },
  pods: { title: "Pods", component: PodsP, ownHeader: true, ownStrip: true, when: (c) => !!c.me.pods, mainClass: (c) => (c.me.comm3 ? "pd-host u3 u3p cx3m" : "pd-host") },
  // Mount points for the new look's own pages (see the top of this file).
  home2: { title: "Home", component: Home2P, ownHeader: true, ownStrip: true },
  companies2: { title: "Companies", component: Companies2P, crumbs: ["today"], ownStrip: true },
  // Find was retired (owner, 2026-12-15): ?p=find and every way it opened land on Companies (the table's place).
  find: { title: "Companies", placeholder: "table" },
  // The company record (?c=<id>) as a page, while one is open on a wider screen: it draws its own header (breadcrumb, 3 of 64) and strip.
  company2: { title: "Company", component: CompanyP, ownHeader: true, ownStrip: true },
  seats2: { title: "Seats", component: Seats2P, crumbs: ["today"], ownStrip: true },
  people2: { title: "People", component: People2P, crumbs: ["today"], ownStrip: true },
  // Signals / Hiring now: the open roles, on the workbench, with the "role posted" list alert.
  hiring2: { title: "Hiring now", component: Hiring2P, crumbs: ["today"], ownHeader: true, ownStrip: true },
};

/** The new look's page in the table's place for a list (shell/slots.ts). */
export { tableSlotOf } from "./slots";

/** The entry for a key, or null. */
export const pageDef = (k: string): PageDef | null => (PAGES as Record<string, PageDef | undefined>)[k] ?? null;
/** A key whose page is a placeholder for the table opens the table (Find, retired: Companies). */
export const opensTable = (k: string) => pageDef(k)?.placeholder === "table" && !pageDef(k)?.component;
