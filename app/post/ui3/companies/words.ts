/**
 * Every word the Companies page (RN_NEED) says of its own: the owner's approved wording, in one place so a line is changed here
 * alone. [ ] is filled in from a fact on file; a line whose fact is missing is never said.
 */
import type { RadarSigView } from "@/lib/radar/types";
import type { TabK } from "../targetsModel";
import type { Knows, Order, Sig } from "./filters";

export type CoTab = Exclude<TabK, "saved">;
export const CO_TABS: { k: CoTab; l: string }[] = [
  { k: "opps", l: "Opportunities" },
  { k: "all", l: "All" },
  { k: "friendly", l: "Fractional Friendly" },
  { k: "hiring", l: "Hiring Now" },
  { k: "watching", l: "Watching" },
];
/** The signal chips, each with its one color on the cards and in the table. */
export const SIG_SAY: Record<Sig, { l: string; c: string }> = {
  hiring: { l: "Hiring a leader", c: "#d8edbd" },
  gap: { l: "Leadership gaps", c: "#f7caa9" },
  leader: { l: "New leaders", c: "#f6c6cf" },
  bought: { l: "Acquisitions", c: "#bfe1e6" },
  market: { l: "New markets", c: "#e3d1ea" },
  launch: { l: "New products", c: "#f8d27c" },
  growing: { l: "Growing teams", c: "#bfe3d0" },
  systems: { l: "New systems", c: "#cbd8f3" },
  fit: { l: "Strong fit", c: "#e9f08c" },
};
export const NO_SIG = "#f3e6c4";
export const W = {
  cards: "Cards",
  table: "Table",
  allSigs: "All signals",
  industry: "Industry",
  size: "Company size",
  place: "Location",
  know: "Who you know",
  sort: "Sort",
  columns: "Columns",
  save: "Save view",
  friendly: "Fractional Friendly",
  write: "Write a note",
  writeShort: "Write",
  view: "View company",
  /** A locked company: what it used is said after it opens, never before (owner, Dec 31, 2026). */
  unlock: "Unlock company",
  unlockShort: "Unlock",
  notNow: "Not now",
  repeat: "Repeat hires",
  fn: "Function",
  kind: "Type of work",
  last: "Last hire",
  asking: "Worth asking:",
  clear: "Clear filters",
  seeAll: "See all companies",
  more: "Show 50 more",
  full: "Full table",
  fits: "Strong fit where you know someone",
  /** A way in through somebody who isn't there now. */
  /** The table's own short way to say it: the whole line is its title. */
  matchesShort: (say: string): string => say.replace(/^Matches your ideal client on /, "Matches on "),
  matches: (on: readonly string[]): string => `Matches your ideal client${on.length ? ` on ${on.join(" and ")}` : ""}`,
} as const;
export const KNOW_SAY: Record<Knows, string> = { there: "Someone I know works there", frac: "A fractional I know works there", none: "No one yet" };
export const LAST_SAY: { k: number | null; l: string }[] = [
  { k: 3, l: "Last 3 months" },
  { k: 6, l: "Last 6 months" },
  { k: 12, l: "Last 12 months" },
  { k: null, l: "Any time" },
];
/** What "Sort" offers. The table's headings sort by the rest. */
export const SORT_SAY: { k: Order; l: string }[] = [
  { k: "fit", l: "Best fit" },
  { k: "date", l: "Newest" },
  { k: "name", l: "Company name" },
  { k: "people", l: "Company size" },
];
export const HEADS: { k: string; l: string; sort?: Order }[] = [
  { k: "company", l: "Company", sort: "name" },
  { k: "what", l: "What\u2019s happening" },
  { k: "date", l: "Date", sort: "date" },
  { k: "industry", l: "Industry", sort: "industry" },
  { k: "people", l: "People", sort: "people" },
  { k: "place", l: "Location", sort: "place" },
  { k: "know", l: "You know" },
];
/** An empty tab: its line and its one button. */
export const emptySay = (tab: CoTab, filtered: boolean): { h: string; l: string; act: "all" | "clear" } =>
  filtered || tab === "friendly" || tab === "hiring" || tab === "all"
    ? { h: "No matches with these filters.", l: W.clear, act: "clear" }
    : tab === "watching"
      ? { h: "You aren\u2019t watching any companies yet.", l: W.seeAll, act: "all" }
      : { h: "Nothing new for you today.", l: W.seeAll, act: "all" };

/* ---------- a card's headline ---------- */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY = 86_400_000;
/** "Just" is only for the last 60 days. */
export const JUST_DAYS = 60;
const daysSince = (d: string | null | undefined, nowMs: number): number | null => ((ms) => (Number.isFinite(ms) ? Math.floor((nowMs - ms) / DAY) : null))(Date.parse(`${(d ?? "").slice(0, 10)}T00:00:00Z`));
const just = (d: string | null | undefined, nowMs: number): boolean => ((n) => n !== null && n <= JUST_DAYS)(daysSince(d, nowMs));
/** "October", with the year when it is not this one. */
const monthIn = (d: string, nowMs: number): string => ((y) => `${MONTHS[Number(d.slice(5, 7)) - 1]}${y === new Date(nowMs).getUTCFullYear() ? "" : ` ${y}`}`)(Number(d.slice(0, 4)));
/** "October 2026" from "2026-10". */
export const monthSay = (ym: string | null): string | null => (ym && /^\d{4}-\d{2}/.test(ym) ? `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}` : null);
/** "a VP of Sales", "an Operations leader", "an SVP". */
export const aAn = (t: string): string => `${/^(?:[AEFHLMNRSX][A-Z&]+\b)/.test(t) || (/^[aeiou]/i.test(t) && !/^(?:one|uni|use|eu)/i.test(t)) ? "an" : "a"} ${t}`;
/** A function inside a line: "sales", and "RevOps" as it is. */
const low = (fn: string): string => (/^[A-Z][a-z]+(?: [A-Z][a-z]+)*$/.test(fn) ? fn.toLowerCase() : fn);
/** One person in a function, where there is a natural word. */
const ONE: Record<string, string> = { Sales: "salesperson", Marketing: "marketer", Technology: "engineer" };
const lead = (s: { fn?: string; job?: string }): string | null => s.job ?? (s.fn ? `${s.fn} leader` : null);
const LEADS = /\b(?:lead|leader|head|director|vp|vice president|chief|c[a-z]o|ciso)\b/i;

/** What a job post talks about, by its plain name (lib/read/careers.ts ABOUT). One with no plain name is left out. */
export const HELP_WITH: Readonly<Record<string, string>> = {
  segment: "a new customer segment", launch: "a product launch", board: "board reporting", billing: "billing", contracts: "contracts", bigger: "selling to larger companies",
  retention: "renewals", free: "converting free users", reseller: "reseller training", usage: "usage-based pricing",
};
/** What a signal's card says. "First" only where the job post says so itself (`first`): one job of a kind on a list proves nothing. A kind with no approved line says what Crystal Ball says of it, and an event on its news page or website with nothing to tell says nothing: the card then says what matches. */
export function sigHead(g: RadarSigView, nowMs = Date.now()): string {
  const s = g.say ?? {};
  const line = g.line.split(" \u00b7 ").find((x) => x !== "Still a good time") ?? g.line;
  const who = lead(s);
  switch (g.kind) {
    case "adjacent":
      return s.fn ? `Hired a fractional ${s.fn} leader` : line;
    case "seat":
    case "rehire":
      return !s.fn || !g.at ? line : just(g.at, nowMs) ? `Fractional ${s.fn} role just ended` : `Fractional ${s.fn} role ended in ${monthIn(g.at, nowMs)}`;
    case "departure":
      return who === "CEO" ? "No longer lists its CEO" : who ? `No longer lists ${aAn(who)}` : line;
    case "gap":
      return s.fn ? `No ${low(s.fn)} leader listed` : line;
    case "seat-need":
      // Several signs together: the leader's own fact, else the first of them.
      return s.gone && s.fn ? `No longer lists ${aAn(`${s.fn} leader`)}` : s.none && s.fn ? `No ${low(s.fn)} leader listed` : line.split(/\.\s/)[0].replace(/\.$/, "");
    case "sales-build":
    case "team-build":
      if (s.topic) return HELP_WITH[s.topic] ? `Wants help with ${HELP_WITH[s.topic]}` : line;
      if (s.title) return `Hiring ${aAn(s.title)}`;
      if (!s.fn || !s.n) return g.kind === "sales-build" && /\bits first\b/i.test(line) ? "Hiring salespeople" : line;
      if (s.n === 1) return s.first ? firstHire(s.fn) : ONE[s.fn] ? `Hiring ${aAn(ONE[s.fn])}` : `Hiring in ${s.fn}`;
      return s.fn === "Sales" ? `Hiring ${s.n} salespeople` : `Hiring ${s.n} in ${s.fn}`;
    case "first-seats":
      return s.first && s.fn ? firstHire(s.fn) : s.job ? `Hiring ${aAn(s.job)}` : line;
    case "first-managers":
      return s.n && s.n > 1 ? `Hiring ${s.n} managers` : "Hiring managers";
    case "headcount":
      return s.size ? `Grew to ${s.size} people` : line;
    case "rapid-hiring":
      return s.more ? "Hiring a lot more people" : line;
    case "funding":
    case "second-raise":
      return !g.say ? line : s.again ? "Raised money again" : s.amount ? `Raised ${s.amount}` : "Raised money";
    case "investor-new-company":
      if (!g.say) return line;
      if (s.joined) return s.co ? `Joined ${s.co}` : "Joined a larger company";
      if (s.stake) return g.at && just(g.at, nowMs) ? "An investor just took a stake" : "An investor took a stake";
      return s.by ? `Acquired by ${s.by}` : "Has a new owner";
    case "leader-seat":
      return who === "CEO" ? "Looking for a new CEO" : who ? `Hiring ${aAn(who)}` : line;
    case "stale-seat": {
      const n = daysSince(g.at, nowMs);
      return !who ? line : s.again ? `Reposted its ${who} job` : n === null ? line : `Still hiring ${aAn(who)} after ${n} days`;
    }
    case "arrival":
    case "leader-change":
      return s.fn === "Executive" ? "New CEO" : who ? `New ${who}` : line;
    case "migration":
      return !s.to ? line : s.now ? `Now using ${s.to}` : /^(?:ERP|CRM|data platform)$/.test(s.to) ? `Switching to a new ${s.to}` : `Switching to ${s.to}`;
    case "gtm-ai":
      return s.first ? "Hiring its first GTM engineer" : "Hiring a GTM engineer";
    case "partner-program":
      return s.job && !s.first ? `Hiring ${aAn(s.job)}` : s.job ? (LEADS.test(s.job) ? "Hiring its first partnerships lead" : "Making its first Partnerships hire") : line;
    case "trust": {
      if (!s.job) return line;
      if (!s.first) return `Hiring ${aAn(s.job)}`;
      const security = /security|infosec|ciso/i.test(s.job);
      return LEADS.test(s.job) ? `Hiring its first ${security ? "security" : "compliance"} lead` : `Making its first ${security ? "security" : "compliance"} hire`;
    }
    case "member-need":
      return s.fn ? `Looking for ${aAn(`${s.fn} leader`)}, a member says` : line;
    case "tenure":
      return s.fn ? `Fractional ${s.fn} leader has been there a year` : line;
    case "news":
      switch (s.vague ? null : s.site ?? s.news) {
        case "prices": return "Changed its prices";
        case "partners": return "Added a partner page";
        case "item": return s.item ? `Added ${s.item} to its website` : "";
        case "joined": return `${g.at && just(g.at, nowMs) ? "Just acquired" : "Acquired"} ${s.co ?? "a company"}`;
        case "launch": return "Launched a new product";
        case "market":
        case "site":
          return s.office ? (s.place ? `Opening an office in ${s.place}` : "Opening a new office") : s.news === "market" && s.place ? `Entering ${s.place}` : "";
        default: return g.say ? "" : line;
      }
    default:
      return line;
  }
}
const firstHire = (fn: string): string => (ONE[fn] ? `Hiring its first ${ONE[fn]}` : `Making its first ${fn} hire`);

/* ---------- Fractional Friendly ---------- */
export const hiredSay = (n: number): string => `Hired ${n} ${n === 1 ? "fractional" : "fractionals"}`;
/** The line under it: the functions (the three with the most), and the latest month on file. */
export function hiredLine(h: { n: number; fns: readonly string[]; last: string | null }): string | null {
  const fns = h.fns.slice(0, 3);
  const one = !fns.length ? null : fns.length === 1 ? `${h.n === 1 ? "In" : h.n === 2 ? "Both in" : "All in"} ${fns[0]}.` : `${fns.slice(0, -1).join(", ")} and ${fns[fns.length - 1]}.`;
  const last = monthSay(h.last);
  return [one, last ? `Most recent: ${last}.` : null].filter(Boolean).join(" ") || null;
}
/** Repeat hires' heading. */
export const repeatHead = (n: number): string => `${n.toLocaleString("en-US")} ${n === 1 ? "company has" : "companies have"} hired more than one fractional`;
/** The question worth asking, only where the wording is approved. */
export const ASK_FRACTIONAL = "What would a great first 90 days look like?";
