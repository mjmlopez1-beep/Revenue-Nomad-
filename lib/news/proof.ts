/**
 * Whose work an event at a company makes (lib/news, RN_NEWS=1). An event alone says nothing: each function needs a second
 * sign, on another fact, from the company's own open roles or team page, or from what else the release says. No second sign:
 * no work, and no line. The kinds of help are values, shown nowhere (lib/helpKind.ts). Pure.
 *
 * Never here: money raised, a guess, a project's name or a price.
 */
import type { HelpKind } from "../helpKind";
import type { SigFacts } from "../radar/types";
import type { CareerRole } from "../read/careers";
import { geoKey } from "../geo";
import { placeAt } from "../facts/place";
import { placesIn, samePlace } from "./read";
import { newsFresh, type NewsCue, type NewsEvent, type NewsKind } from "./types";

export interface NewsWork {
  fn: string;
  /** The second sign, as a line says it. */
  why: string;
  /** With a leader in place, and with nobody leading it. */
  led: readonly HelpKind[];
  open: readonly HelpKind[];
}
export interface NewsFacts {
  /** Every event on file at the company. */
  all: readonly NewsEvent[];
  /** Its open roles, when its careers page was read lately. */
  roles: readonly CareerRole[];
  /** Nobody leads the function, by its own team page. */
  nobody: (fn: string) => boolean;
  nowMs: number;
}

const AI_JOB = /\b(?:gtm engineer\w*|go[- ]to[- ]market engineer\w*|ai (?:sdr|bdr)|(?:gtm|revenue|sales) automation|growth engineer|ai (?:engineer|specialist|operations|lead|manager))\b/i;
const CASH_JOB = /\b(?:treasur\w+|turnaround|restructuring|cash (?:management|flow))\b/i;
const SHARED_JOB = /\b(?:shared|central(?:i[sz]ed)?) services\b/i;
const LEADS_THERE = /\b(?:manager|lead|head|director|vp|general manager|country)\b/i;
const SITE_JOB = /\b(?:(?:site|plant|store|branch|location|clinic|facility|warehouse|general|operations|shift) (?:manager|supervisor|lead|director))\b/i;
const LAUNCH_JOB = /\bproduct market\w+|\blaunch\b/i;
const FAMS = [/\bsalesforce\b/i, /\bhubspot\b/i, /\bdynamics\b/i, /\bnetsuite\b/i, /\bsap\b/i, /\bzoho\b/i, /\bpipedrive\b/i, /\bmarketo\b/i, /\bpardot\b/i, /\bworkday\b/i, /\bzendesk\b/i];

export function newsWork(e: NewsEvent, f: NewsFacts): NewsWork[] {
  if (!newsFresh(e, f.nowMs) || e.side === "bought") return [];
  const out = new Map<string, NewsWork>();
  const add = (yes: unknown, fn: string, why: string, led: HelpKind[], open: HelpKind[]) => {
    if (yes && !out.has(fn)) out.set(fn, { fn, why, led, open });
  };
  const says = (c: NewsCue) => !!e.cues?.includes(c);
  // A board Merlin first read after the event says "first seen" of everything on it: only the board's own day dates a role then.
  const readBefore = f.roles.some((r) => r.s < e.on);
  const since = (r: CareerRole) => (r.p ? r.p >= e.on : readBefore && r.s >= e.on);
  const jobs = (fn: string) => f.roles.filter((r) => r.f === fn);
  const there = (r: CareerRole) => {
    if (e.city && new RegExp(`(?:^| )${e.city}(?: |$)`).test(geoKey(r.t))) return true;
    if (!e.place) return false;
    const at = [...placesIn(r.t), ...r.t.split(/[,()/|]|\s-\s|\sin\s/).flatMap((x) => placeAt(x.trim())?.place?.country ?? [])];
    return at.some((p) => samePlace(e.place!, p));
  };
  const abroad = e.k === "market" || (e.k === "site" && !!e.place);
  switch (e.k) {
    case "joined": {
      // A deal that is only signed is a lawyer's work so far: everyone else's starts when it closes.
      if (e.signed) {
        add(jobs("Legal").some(since), "Legal", "it posted a legal role since", ["project"], ["interim"]);
        break;
      }
      add(says("cross"), "Sales", "it says the two will sell to each other's customers", ["project"], ["interim", "fractional"]);
      add(says("cross"), "Enablement", "it says the two will sell to each other's customers", ["project", "coaching"], ["fractional"]);
      add(says("systems") || jobs("RevOps").some((r) => FAMS.filter((x) => x.test(r.t)).length > 1), "RevOps", "it names systems to bring together", ["project"], ["interim", "fractional"]);
      add(says("one-team"), "Customer Success", "it promises customers one team or contract", ["project"], ["interim", "fractional"]);
      add(says("shared") || f.roles.some((r) => since(r) && SHARED_JOB.test(r.t)), "Operations", "it names shared services", ["project"], ["interim"]);
      add(says("one-plan"), "Product", "it promises one product plan", ["project"], ["interim", "fractional"]);
      add(f.all.some((x) => x.k === "ending" && x.on >= e.on), "Technology", "an old product there has an end date", ["project"], ["interim", "fractional"]);
      add(says("shared") && f.all.filter((x) => x.k === "joined" && !x.signed && x.side !== "bought" && newsFresh(x, f.nowMs)).length > 1, "Executive", "it is the second company to join, with shared services named", ["project"], ["interim"]);
      break;
    }
    case "market":
    case "site": {
      if (abroad) {
        add(jobs("Sales").some(there), "Sales", "it has a sales role open there", ["project", "advisory"], ["fractional"]);
        add(jobs("Sales").some(there), "Marketing", "it has a sales role open there", ["project"], ["fractional"]);
        add(jobs("Partnerships").some(there), "Partnerships", "it has a partner role open there", ["project"], ["fractional"]);
        add(f.roles.some((r) => there(r) && LEADS_THERE.test(r.t)), "People", "it is hiring a manager there", ["project"], ["advisory", "fractional"]);
      }
      if (e.k === "site") {
        add(f.roles.some((r) => there(r) && LEADS_THERE.test(r.t)), "Finance", "it is hiring a manager there", ["project"], ["fractional"]);
        const openings = f.all.filter((x) => x.k === "site" && newsFresh(x, f.nowMs)).length;
        add(openings > 1 && f.roles.filter((r) => SITE_JOB.test(r.t)).length > 1, "Operations", "it opened two places and is hiring site managers", ["project"], ["fractional"]);
      }
      break;
    }
    case "launch":
      add(jobs("Sales").some(since), "Sales", "it posted a sales role since", ["project", "coaching"], ["fractional"]);
      add(f.nobody("Product Marketing") || f.roles.some((r) => since(r) && LAUNCH_JOB.test(r.t)), "Marketing", f.nobody("Product Marketing") ? "its team page lists nobody for product marketing" : "it posted a product marketing role since", ["project", "hands-on"], ["fractional"]);
      add(says("price"), "Product", "its price is public", ["project", "advisory"], ["fractional"]);
      break;
    case "ending":
      add(says("must-move"), "Customer Success", "customers have to move by then", ["project", "hands-on"], ["interim"]);
      break;
    case "cut":
      add(jobs("Sales").length, "Sales", "it still has sales roles open", ["project", "advisory"], ["fractional"]);
      add(says("fewer") && f.roles.some((r) => AI_JOB.test(r.t)), "AI GTM", "it is hiring for automation", ["project", "coaching"], ["fractional", "advisory"]);
      add(f.roles.some((r) => CASH_JOB.test(r.t)), "Finance", "it has a treasury or turnaround role open", ["project", "advisory"], ["interim", "fractional"]);
      add(says("moves"), "Operations", "it says the work moves to another place", ["project"], ["interim", "advisory"]);
      break;
  }
  return [...out.values()];
}

const an = (w: string) => `${/^[aeiou]/i.test(w) ? "an" : "a"} ${w}`;
/** Which line it is on the Companies page (words.ts sigHead), with nothing that tells which company. A deal not closed yet or a merger has none, nor has a place that is no office. */
export const newsFacts = (e: NewsEvent): Pick<SigFacts, "news" | "office" | "vague"> => ({
  news: e.k === "site" && e.place ? "market" : e.k,
  ...(e.k === "site" && e.site === "office" ? { office: 1 as const } : {}),
  ...(e.k === "joined" ? (e.side !== "buyer" || e.signed ? { vague: 1 as const } : {}) : e.k === "launch" || e.k === "market" || e.site === "office" ? {} : { vague: 1 as const }),
});
/** What happened, without the company, starting lower case, and the short form. `day`: "Dec 3". */
export function newsSaid(e: NewsEvent, day: string, ends: string): string {
  switch (e.k) {
    case "joined":
      return e.signed ? `signed a deal to join with another company on ${day}` : e.side === "merged" ? `merged with another company on ${day}` : `acquired another company on ${day}`;
    case "market":
      return `said on ${day} that it is opening in ${e.place}`;
    case "site":
      return `said on ${day} that it is opening ${an(`new ${e.site === "site" ? "place" : e.site}`)}${e.place ? ` in ${e.place}` : ""}`;
    case "launch":
      return `launched a new product on ${day}`;
    case "ending":
      return `is ending a product on ${ends}`;
    case "cut":
      return e.site ? `said on ${day} that it is closing ${an(e.site === "site" ? "site" : e.site)}` : `announced job cuts on ${day}`;
  }
}
export const NEWS_MONTHS: Record<NewsKind, [number, number]> = { joined: [0, 9], market: [0, 5], site: [0, 6], launch: [0, 5], ending: [0, 5], cut: [0, 3] };
