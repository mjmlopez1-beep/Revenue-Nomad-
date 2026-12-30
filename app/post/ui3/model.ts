/**
 * What the new design's pages say about a company, from facts the app already has. Nothing here is
 * invented: no odds, no percentages, no timelines.
 *
 *   fitFor       how a company stands for the member, in two separate things. Fits your ideal client:
 *                the criteria of their ideal client it matches, out of the ones its record answers
 *                (a fact not on file is left out, never a miss), with a band in words. Buying
 *                signals: past fractional hires, a hire in their function, a repeat hirer, hiring
 *                now. The member's own client is never scored (Me.clients).
 *   openRole     the open role to show (the member's function first): its title, when it was
 *                listed, and the rate only when the posting gave one and the member can see it.
 *   coName       a company's name, or "Locked company" (Free describes, never names, a locked one).
 *   relBand      a relationship band (Strong, Good, Fading, Cold) only where the app derives one
 *                (mail and calendar, messages on Merlin); null otherwise, and nothing is shown.
 */
import { followAct, peerAct } from "@/lib/paths/ties";
import { fnWord, leadFnOf, leaderStatus, leaderWords, type LeaderIn } from "@/lib/read/leaderStatus";
import { roleAgoWords } from "@/lib/roleDates";
import { initials } from "@/lib/initials";
import { routeLabel } from "@/lib/paths/rank";
import { isRecruiterTitle } from "@/lib/oppKind";
import { roleClass } from "@/lib/roleLevel";
import { byWork, untitledRole, workOfRec, type RoleWork } from "@/lib/roleWork";
import type { ClientMark, IcpKey, Me } from "@/lib/tableTypes";
import { NOTHING_HERE } from "@/lib/priceWords";
import { EMPTY_ORDER, ICP_FACT, ICP_KEYS, ICP_WORDS, fitBand, fitCountFull, fitCountWords, fitOrder, matchedSellsFacts, practiceFit, type FitBand } from "@/lib/idealClient";
import type { Warmth } from "@/lib/google/types";
import { alsoDerive, coFitFacts, icpKeyOf, isFullTimeJob, isHiringRole, namedFn, openSince, regionOf, repeatHirer, shown, type CoInfo } from "../model";
import type { EngagementRec } from "@/lib/tableTypes";
import type { RadarRow } from "@/lib/radar/types";
import { raiseMonth, raisedWithin } from "@/lib/funding/types";
import type { RouteLink, RouteText, WarmRow, WarmView } from "@/lib/paths/types";
import { withCommas } from "@/lib/withCommas";
import type { PeopleCount } from "@/lib/countRules";

export type TraitKey = IcpKey;
export type SignalKey = "fractional" | "yourFn" | "repeat" | "hiringNow" | "raised";
export interface Trait {
  key: TraitKey;
  label: string;
  /** Matched. False for a miss and for a fact not on file: `unknown` tells the two apart. */
  on: boolean;
  /** The company's record doesn't say: "Not on file", left out of the count, never a miss. */
  unknown?: boolean;
  /** The company's value, or "Not on file". */
  value: string;
  /** The company fact to add when it isn't on file (GROUPS company field). */
  fact?: string;
}
/** A buying signal: a fact about the company's hiring, shown beside the fit and never counted in it. */
export interface Signal {
  key: SignalKey;
  label: string;
  on: boolean;
  value: string;
}
export type { FitBand } from "@/lib/idealClient";
/**
 * How a company stands for the member, in two separate things:
 *   Fits your ideal client   `n` of `of`: criteria of their ideal client matched, out of every one their
 *                        ideal client names (owner audit 2026-12-03: out of the ones on file, nearly every
 *                        Crystal Ball company read 3 of 3). A criterion not on file is not matched yet, never
 *                        a miss: the band reads only what is on file. `of` is 0 while nothing asked is on file.
 *                        `traits` lists every criterion the ideal client has (matched, not matched, or not on file).
 *   Buying signals       `signals`: hires fractionals, hired your function, repeat hirer, hiring now,
 *                        raised in the last 12 months (SEC filings, said as a fact: "Raised $4.75M in Oct 2025").
 * `client`: the company is the member's own client, so it is not scored at all (n and of are 0).
 */
export interface Fit {
  n: number;
  of: number;
  /** Criteria the ideal client has at all (`of` once anything asked is on file). */
  asked: number;
  traits: Trait[];
  signals: Signal[];
  band: FitBand;
  /** For ordering only, never shown. */
  order: number;
  client: ClientMark | null;
  /** How it sells, where that matched the ideal client, in words ("B2B", "PLG and sales"): what "why it fits" names. */
  sells?: string[];
}
/** Kept for the pages that still import the older name. */
export type Fit7 = Fit;

export const TRAIT_WORDS: Record<TraitKey, string> = Object.fromEntries(ICP_KEYS.map((k) => [k, ICP_WORDS[k].label])) as Record<TraitKey, string>;
export const SIGNAL_WORDS: Record<SignalKey, string> = { fractional: "Hires fractionals", yourFn: "Hired your function", repeat: "Repeat hirer", hiringNow: "Hiring now", raised: "Raised in the last 12 months" };
export const NOT_ON_FILE = "Not on file";
/** The chip on a fact not on file (owner, 2026-12-01: "Enrich +1", with what it does in its tooltip). */
export const ADD_WHAT_YOU_KNOW = "Enrich +1";
export const ENRICH_TIP = "Add what you know to earn 1 credit";
/** A fact not on file counts as not matched yet, never a miss: said plainly where a check mark would be. */
export const NOT_IN_FIT = "Not matched yet";
/** The fit list's heading: the member's ideal client (they are solo operators, not practices). */
export const FITS_IDEAL = "Fits your ideal client";
/** The Fit header's tooltip: what the count is, what it leaves out, and what it is not. */
export const FIT_TIP = "Fits your ideal client: how many parts of your ideal client this company matches, out of every one your ideal client names (industry, who it sells to, customer size, business model, sales motion, revenue, size, deal size, sales cycle, country). A fact not on file is not matched yet, never a miss, and it is named beside the count. Add it and the count can rise. Buying signals such as past fractional hires are shown apart. Fit is not a chance of winning.";
/** The one line under a fit list. */
export const FIT_FOOT = "Counts the parts of your ideal client matched, out of all it names. A fact not on file is not matched yet. Fit is not a chance of winning.";

/** The band for a count of known criteria (lib/idealClient.ts fitBand). */
export const bandOf = (n: number, of: number): FitBand => fitBand(n, of);
/** The fit ring's class: forest for Strong, gold for Good, quiet below. */
export const fitCls = (band: FitBand | string | undefined) => (band === "Strong opportunity" ? "" : band === "Good opportunity" ? " mid" : " low");
export const isStrong = (f: Pick<Fit, "band" | "client">) => !f.client && f.band === "Strong opportunity";
/** Good or better: the bar a company clears to count as a fit. */
export const isGoodFit = (f: Pick<Fit, "band" | "client">) => !f.client && f.band !== "Worth watching";
/** "It fits your ideal client.", by band. */
export const fitSentence = (f: Pick<Fit, "band" | "of"> & { asked?: number; n?: number }) => (!f.of && f.asked === 0 ? "Set your ideal client to see fit." : !f.of ? "Not enough is on file to say how it fits your ideal client." : f.band === "Strong opportunity" || (f.n != null && f.n >= f.of) ? "It fits your ideal client." : f.band === "Good opportunity" ? "It mostly fits your ideal client." : "It sits outside your sweet spot.");
/** "4 of 5 match", or what to say with nothing to count. */
/** "3 of 4 match (B2B, PLG and sales)": the count, and how it sells where that matched (Fit.sells). */
export const fitCountWhy = (f: Pick<Fit, "n" | "of" | "asked" | "sells">) => `${fitCount(f)}${f.of && f.sells?.length ? ` (${f.sells.join(", ")})` : ""}`;
/** DATA-2: the one wording (lib/idealClient.ts fitCountWords): "4 of 9 parts match". `of` is every part asked, 0 while nothing asked is on file. */
export const fitCount = (f: Pick<Fit, "n" | "of" | "asked">) => fitCountWords({ matched: f.n, known: f.of ? 1 : 0, asked: f.of ? Math.max(f.asked, f.of) : f.asked });
/** The parts of the ideal client this company's record does not answer, by name ("revenue", "country"). */
export const fitMissing = (f: Pick<Fit, "traits">): string[] => f.traits.filter((t) => t.unknown).map((t) => t.label.toLowerCase());
/** The count with the parts not on file named, for hover text and the fit detail: "4 of 9 parts match. Not on file: revenue, country." */
export const fitCountNamed = (f: Pick<Fit, "n" | "of" | "asked" | "traits">) => fitCountFull({ matched: f.n, known: f.of ? 1 : 0, asked: f.of ? Math.max(f.asked, f.of) : f.asked }, fitMissing(f));

/** The member's own client at this company, or null (Me.clients, by the company's public id). */
export const clientAt = (me: Pick<Me, "clients">, companyId: string): ClientMark | null => (me.clients ?? []).find((c) => c.id === companyId) ?? null;

/**
 * The member's function at a company, in the one set of words both views use (the buying signal
 * here, "Why it fits you" on the full record): a hire on file, else an open role, else none.
 */
export function yourFnWords(i: Pick<CoInfo, "fnState"> & { c?: LeaderIn["c"] }, fn: string): string {
  if (i.fnState.hired.includes(fn)) return `Hired a fractional ${fn} before`;
  if (i.fnState.hiring.includes(fn)) return `An open ${fn} role, no ${fn} hire on file yet`;
  // Never "No Sales hire listed": who leads the function here, as far as Merlin has checked (lib/read/leaderStatus.ts).
  return i.c ? leaderWords(leaderStatus({ fn, c: i.c, now: Date.now() })) : `Who leads ${fnWord(leadFnOf(fn))}: not checked yet`;
}

/** The buying signals: facts about the company's fractional hiring, apart from fit. */
export function buyingSignals(i: CoInfo, me: Pick<Me, "function">): Signal[] {
  const fn = namedFn(me.function ?? null);
  const f = i.c.friendly;
  // The same rule as the Hiring now chip (isHiringRole): a posting the last scan did not list, an old one or a role at another company is not hiring now.
  const open = i.engs.filter((e) => isHiringRole(e) && !isFullTimeJob(e) && !e.quiet);
  const mineOpen = !!fn && open.some((e) => shown(e.cells.function) === fn);
  return [
    { key: "fractional", label: SIGNAL_WORDS.fractional, on: f.fractional > 0 || !!f.services, value: f.fractional ? `${f.fractional} fractional ${f.fractional === 1 ? "hire" : "hires"} on file` : f.services ? "A fractional service on file" : "None on file" },
    { key: "yourFn", label: SIGNAL_WORDS.yourFn, on: !!fn && i.fnState.hired.includes(fn), value: !fn ? "Set your function" : yourFnWords(i, fn) },
    { key: "repeat", label: SIGNAL_WORDS.repeat, on: repeatHirer(i), value: repeatHirer(i) ? "2 or more fractional hires" : "Not yet" },
    { key: "hiringNow", label: SIGNAL_WORDS.hiringNow, on: open.length > 0, value: mineOpen ? `An open ${fn} role` : open.length ? `${open.length === 1 ? "An open role" : `${withCommas(open.length)} open roles`} on file` : "No role open now" },
    // A raise from SEC filings: a fact, never a prediction (funding as a predictor is untested).
    ...(i.c.funding?.raises.length ? [{ key: "raised" as const, label: SIGNAL_WORDS.raised, on: raisedWithin(i.c.funding, 12, Date.now()), value: `Raised ${i.c.funding.raises[0].amount} in ${raiseMonth(i.c.funding.raises[0].on)}` }] : []),
  ];
}

/**
 * A company against the member's ideal client (what they chose and what their clients have in
 * common, Me.icp). Their own client is never scored.
 */
export function fitFor(i: CoInfo, me: Pick<Me, "icp" | "function" | "clients">): Fit {
  // One fit per company, ideal client and function, kept with the company's record for the minute (a raise's
  // "in the last 12 months" reads the clock): every list, count and card asks for it, for every company, each time the
  // table changes. A company that did not change is worked out once, and reads as the same object.
  const client = clientAt(me, i.c.id);
  const icp = icpKeyOf(me.icp);
  const fn = me.function ?? null;
  const minute = Math.floor(Date.now() / 60_000);
  const kept = fitKept.get(i);
  if (kept && kept.icp === icp && kept.fn === fn && kept.client === client && kept.minute === minute) return kept.fit;
  const fit = fitNow(i, me, client);
  fitKept.set(i, { icp, fn, client, minute, fit });
  return fit;
}
const fitKept = new WeakMap<CoInfo, { icp: string; fn: string | null; client: ClientMark | null; minute: number; fit: Fit }>();
function fitNow(i: CoInfo, me: Pick<Me, "icp" | "function" | "clients">, client: ClientMark | null): Fit {
  const signals = buyingSignals(i, me);
  if (client) return { n: 0, of: 0, asked: 0, traits: [], signals, band: "Worth watching", order: -1, client };
  const facts = coFitFacts(i.c);
  const p = practiceFit(me.icp, facts);
  const traits: Trait[] = ICP_KEYS.filter((k) => p.parts[k] !== undefined).map((k) => {
    const unknown = p.parts[k] === null;
    return { key: k, label: TRAIT_WORDS[k], on: p.parts[k] === true, ...(unknown ? { unknown: true, fact: ICP_FACT[k] } : {}), value: unknown ? NOT_ON_FILE : (facts[k] ?? []).join(", ") };
  });
  // Out of every criterion asked, once anything asked is on file; the band and the order read what is on file (p.band).
  // DATA-2 (owner decision 2026-12-10): `of` is every part asked. The parts not on file are named beside the count
  // (fitCountNamed), never counted as a miss. The band reads matched, on file and asked (p.band).
  return { n: p.matched, of: p.known ? p.asked : 0, asked: p.asked, traits, signals, band: p.band, order: i.c.empty ? EMPTY_ORDER : fitOrder(p), client: null, sells: matchedSellsFacts(me.icp, facts) };
}
// With the table's first download, a slice at a time (model.ts deriveInSlices): the lists then only read them.
alsoDerive((i, me) => (fitFor(i, me), void openRole(i, me.function ?? null)));
/** The older name, kept so nothing that reads a fit breaks: the same split fit. */
export const fit7 = fitFor;

/** A company's name as the member may see it. */
/**
 * The line under a locked company's title: what opens with it. With its name already shown (Crystal Ball names it free in
 * the trial and on Pro), never "its name ... opens" under that very name (fresh-eyes new-cmo-warm-intro-4).
 */
export const lockedLine = (named: boolean) =>
  named ? "Its website, people and seats open with it." : "Its name, website and people open with it.";
export const coName = (i: CoInfo) => (i.c.hidden ? i.c.shownName ?? "Locked company" : i.c.name);
/**
 * A company's title where a name would go: its name, or for a locked one its free facts ("A Fintech
 * company"), never a bare "Locked company" (Free describes a locked company by what it may see).
 */
export function coTitle(i: CoInfo): string {
  if (!i.c.hidden) return i.c.name;
  if (i.c.shownName) return i.c.shownName;
  const ind = shown(i.c.cells.industry);
  return ind ? `${/^[AEIOU]/i.test(ind) ? "An" : "A"} ${ind} company` : "A locked company";
}
/** A locked company's other free facts: "11–50 people · $5M–$20M · Austin, TX" (each once). Empty when open. */
export function coFacts(i: CoInfo): string {
  if (!i.c.hidden) return "";
  const size = shown(i.c.cells.employees);
  const hq = shown(i.c.cells.hq) ?? regionOf(i.c);
  return [...new Set([size ? `${withCommas(size)} people` : null, shown(i.c.cells.revenue), hq].filter((x): x is string => !!x))].join(" · ");
}

const ROLE_LINE = /^\s*(new open role|open role|role posted)\b/i;
/**
 * Crystal Ball as the purple, predicted feed: its rows without the posted roles. A posted role is
 * confirmed demand, shown in gold as Hiring now (Companies, the company, My Network), never
 * here; a row left with no other signal is not in the feed at all.
 */
export function predicted<R extends Pick<RadarRow, "kinds" | "lines" | "notes" | "sigs" | "h">>(rows: readonly R[]): R[] {
  const out: R[] = [];
  for (const r of rows) {
    if (!r.kinds.includes("role")) {
      out.push(r);
      continue;
    }
    const kinds = r.kinds.filter((k) => k !== "role");
    if (!kinds.length) continue;
    // The role's own lines: by its signals where the row has them (they come strongest first, not in the lines' order), else by their words.
    const roleLines = new Set((r.sigs ?? []).filter((g) => g.kind === "role").map((g) => g.line));
    const keep = r.lines.map((l) => !roleLines.has(l) && !ROLE_LINE.test(l));
    const lines = r.lines.filter((_, n) => keep[n]);
    if (!lines.length) continue;
    const { h: _h, ...rest } = r; // eslint-disable-line @typescript-eslint/no-unused-vars
    out.push({ ...(rest as R), kinds, lines, ...(r.notes ? { notes: r.notes.filter((_, n) => keep[n]) } : {}), ...(r.sigs ? { sigs: r.sigs.filter((g) => g.kind !== "role") } : {}) });
  }
  return out;
}

/** "Industry · City": the strongest line under a name. A locked company says its free facts instead. */
export function coLine(i: CoInfo): string {
  if (i.c.empty) return NOTHING_HERE;
  if (i.c.hidden) return i.teaser || "Details open with the company";
  const ind = shown(i.c.cells.industry);
  const hq = shown(i.c.cells.hq);
  const city = hq ? hq.split(",")[0].trim() : regionOf(i.c);
  return [ind, city].filter(Boolean).join(" · ") || "Details not on file";
}

const DAY = 86_400_000;
export function agoWords(iso: string | null | undefined, now = Date.now()): string | null {
  if (!iso) return null;
  const t = Date.parse(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (!Number.isFinite(t)) return null;
  const d = Math.max(0, Math.floor((now - t) / DAY));
  if (d === 0) return "Today";
  if (d === 1) return "Yesterday";
  if (d < 7) return `${d} days ago`;
  if (d < 14) return "1 week ago";
  if (d < 60) return `${Math.floor(d / 7)} weeks ago`;
  if (d < 365) return `${Math.floor(d / 30)} months ago`;
  return `${Math.floor(d / 365)} ${d < 730 ? "year" : "years"} ago`;
}
/** Listed in the last seven days. */
export const freshIso = (iso: string | null | undefined, now = Date.now()) => {
  const t = iso ? Date.parse(iso.length === 10 ? `${iso}T00:00:00Z` : iso) : NaN;
  return Number.isFinite(t) && now - t <= 7 * DAY;
};

export interface OpenRole {
  e: EngagementRec;
  /** The role's title when the member can see it, else its function ("Fractional RevOps role"). */
  title: string;
  /** Fractional, interim, contract or full-time (lib/roleWork.ts). */
  work: RoleWork | null;
  /** "3 days ago". */
  ago: string | null;
  /** "Posted 3 days ago", or "Seen by Merlin 3 days ago" when the board gave no posting day (lib/roleDates.ts). */
  dated: string | null;
  fresh: boolean;
  /** The posted rate, only when the posting gave one and the member sees it. */
  rate: string | null;
  /** A leadership opening in the member's function, still listed (lib/roleLevel.ts): an AE or SDR posting is never "mine". */
  mine: boolean;
  /** No link to show (lib/noLink.ts). */
  noLink?: true;
}
/**
 * A posting to hire a recruiter ("GTM Recruiter", "Talent Acquisition Partner") is not a fractional GTM seat,
 * whatever function the posting was filed under: never a hiring signal (owner audit 2026-12-03).
 */
export const isRecruiterPosting = (e: Pick<EngagementRec, "cells">) => isRecruiterTitle(shown(e.cells.role));
export function openRole(i: CoInfo, myFn: string | null): OpenRole | null {
  // Kept with the company's record for the minute ("3 days ago" reads the clock), as its fit is (fitFor).
  const minute = Math.floor(Date.now() / 60_000);
  const kept = roleKept.get(i);
  if (kept && kept.fn === myFn && kept.minute === minute) return kept.role;
  const role = openRoleNow(i, myFn);
  roleKept.set(i, { fn: myFn, minute, role });
  return role;
}
const roleKept = new WeakMap<CoInfo, { fn: string | null; minute: number; role: OpenRole | null }>();
function openRoleNow(i: CoInfo, myFn: string | null): OpenRole | null {
  const fn = namedFn(myFn);
  // A full-time job is no fractional match (lib/matchRules.ts): never the role a company is "hiring" for here.
  // A talent network's listing, or one through an intermediary for an unnamed client, is no company hiring: the one rule for hiring now (lib/openNow.ts).
  const open = i.engs.filter((e) => isHiringRole(e) && !isRecruiterPosting(e) && !isFullTimeJob(e));
  if (!open.length) return null;
  const now = Date.now();
  const lead = (e: EngagementRec) => !!fn && shown(e.cells.function) === fn && roleClass(e, now) === "lead";
  const mineFirst = byWork(open).sort((a, b) => Number(lead(b)) - Number(lead(a)) || Number(shown(b.cells.function) === fn) - Number(shown(a.cells.function) === fn) || String(openSince(b) ?? "").localeCompare(String(openSince(a) ?? "")));
  const e = mineFirst[0];
  const f = shown(e.cells.function);
  const role = shown(e.cells.role);
  const since = openSince(e);
  const rate = e.cells.rate && e.cells.rate.s === "value" ? e.cells.rate.v : null;
  return { e, title: role ?? (f ? untitledRole(f, workOfRec(e)) : "An open fractional role"), work: workOfRec(e), ago: agoWords(since), dated: roleAgoWords(e.posted, e.opened), fresh: freshIso(since), rate, mine: lead(e), ...(e.noLink ? { noLink: true as const } : {}) };
}

/** A relationship band, only where the app derives one (Warmth from mail, calendar or messages). */
export type RelBand = "Strong" | "Good" | "Fading" | "Cold";
export const relOfWarmth = (w: Warmth | null | undefined): RelBand | null => (w === "Hot" ? "Strong" : w === "Warm" ? "Good" : w === "Fading" ? "Fading" : w === "Cold" ? "Cold" : null);
export const relCls = (b: RelBand) => b.toLowerCase();

/** "Mara Svensson" to "MS". */
/** The one initials helper (lib/initials), under the name these pages use. */
export const initialsOf = initials;
/** A soft tint for an avatar, steady for a name. */
const TINTS = ["#f1dccb", "#dfe8f6", "#e5f0e8", "#efe4f7", "#f7ecc9", "#f6dfe3", "#dcefee"];
export const tintOf = (name: string) => TINTS[[...name].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) % TINTS.length];

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
export const NUM_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
/** "Eight", or "14" past twelve. */
export const numWord = (n: number) => NUM_WORDS[n] ?? n.toLocaleString("en-US");

/* ---------- Warm paths: one list, one count, one ask ---------- */

/** A warm way in: through someone the member knows or a fellow fractional, not a cold note to the company. */
export const isWarm = (w: WarmRow | null | undefined): w is WarmRow => !!w && !!w.via && w.src !== "direct";
/** The one word for a warm way in, from its route type (lib/paths routeTypeOf): Direct connection with nobody in between, Warm intro only through someone. */
export const routeTypeWord = (w: Pick<WarmRow, "direct" | "wayType" | "level">): string =>
  routeLabel({ between: w.wayType === "Direct connection" || w.wayType === "Direct outreach" || (w.wayType == null && w.direct) ? 0 : 1, level: w.wayType === "Direct outreach" ? "cold" : w.level ?? "warm" });

const ODDS_RANK: Record<string, number> = { High: 2, Medium: 1, Low: 0 };
/**
 * The warm paths the member can act on, best first: the one list behind Home's
 * "warm ways in" and Your next move, My Network's next move and Warm Paths' picker. A locked
 * company's way in is counted apart (lockedWarm), never in this count while the list leaves it out.
 * Companies that need the member come first: an open role, then Crystal Ball's odds, then fit,
 * then how warm the way in is (never a route into a company with no sign of needing them ahead of one that has).
 */
export function warmList(v: WarmView | null | undefined): WarmRow[] {
  return (v?.rows ?? [])
    .filter((r) => isWarm(r) && !r.locked && !!r.name)
    .sort((a, b) => Number(b.hiringNow) - Number(a.hiringNow) || (ODDS_RANK[b.odds] ?? 0) - (ODDS_RANK[a.odds] ?? 0) || (b.fitOrder ?? b.fit) - (a.fitOrder ?? a.fit) || (b.best ?? 0) - (a.best ?? 0) || a.rank - b.rank);
}
/**
 * The path Home calls ready: the first of the warm list (the company Warm Paths opens on), and only when its route is
 * there in words (WarmRow.route: who to go through, how the member knows them, who decides). Warm Paths shows that same
 * text before its drawing, so Home never says a path is ready that Warm Paths can't show.
 */
export function readyPath(v: WarmView | null | undefined): WarmRow | null {
  const r = warmList(v)[0];
  return r && r.route ? r : null;
}
/**
 * How the member knows the first person on a route, in one line: the band only where Merlin derives one, else how the two
 * are connected, and where it comes from when the words don't already say it ("From your LinkedIn since 2023, not met").
 */
export function howWords(l: Pick<RouteLink, "rel" | "words" | "from"> | RouteText["how"] | null | undefined): string | null {
  if (!l) return null;
  const from = l.from ? `${l.from.charAt(0).toLowerCase()}${l.from.slice(1)}` : null;
  const tail = from && !/^from /i.test(l.words) && !(/Merlin/.test(l.words) && /Merlin/.test(from)) ? from : null;
  return l.rel ? `${l.rel} relationship: ${l.words.charAt(0).toLowerCase()}${l.words.slice(1)}${tail ? `, from ${tail}` : ""}.` : `${l.words}${tail ? `. From ${tail}` : ""}.`;
}

/** A route's three lines and its one action, as Warm Paths writes them above the drawing (and when the drawing is slow or fails). */
export function routeLines(t: RouteText, company: string): { who: string; whoSub: string | null; how: string; decider: string; act: string; to: "through" | "decider" } {
  const first = (x: string) => x.trim().split(/\s+/)[0];
  // A decider whose name is locked has the sub "Decides · their name opens on the record": said once, after the line.
  const opens = /^decides · their name opens on the record$/i.test(t.decider.sub ?? "");
  const dSub = t.decider.sub && !opens ? t.decider.sub.replace(/ · decides$/, "").replace(/^decides$/, "") : "";
  const decider = t.decider.company ? `No decision maker listed at ${company} yet.` : `${t.decider.label}${dSub ? `, ${dSub},` : ""} decides at ${company}.${opens ? " Their name opens on the record." : ""}`;
  const howLine = howWords(t.how) ?? "";
  const one = t.through ?? (t.decider.company ? null : t.decider);
  if (t.wrote && one) return { who: `${followAct(one.label)}.`, whoSub: one.sub, how: howLine, decider, act: followAct(one.locked ? "them" : first(one.label)), to: t.through ? "through" : "decider" };
  if (t.through && t.hello && !t.catchUp) return { who: `${peerAct(t.through.label, false)}.`, whoSub: t.through.sub, how: howLine, decider, act: peerAct(t.through.locked ? "them" : first(t.through.label), false), to: "through" };
  if (t.through)
    return { who: t.catchUp ? `${peerAct(t.through.label, t.met)}.` : `Go through ${t.through.label}.`, whoSub: t.through.sub, how: howLine, decider, act: t.catchUp ? peerAct(t.through.locked ? "them" : first(t.through.label), t.met) : t.through.locked ? "Ask for an intro" : `Ask ${first(t.through.label)}`, to: "through" };
  const named = !t.decider.locked && !t.decider.company;
  return { who: t.cold || !named ? `Write to ${named ? t.decider.label : "whoever decides"} directly.` : `Write to ${t.decider.label} yourself.`, whoSub: null, how: howLine, decider, act: named ? `Write to ${first(t.decider.label)}` : "Write a note", to: "decider" };
}

/** Where Warm Paths' drawing is: on its way, slow (past Warm.tsx MAP_SLOW_MS), failed (Try again), off, or drawn. */
export type MapState = "loading" | "slow" | "failed" | "off" | "ready";
export const mapStateOf = (way: { data: unknown; failed: boolean; off: boolean }, slow: boolean): MapState => (way.data ? "ready" : way.failed ? "failed" : way.off ? "off" : slow ? "slow" : "loading");

/** Ways in at companies still locked for the member: a count, said apart ("open the company to see who"). */
/** The server's own count (WarmView.lockedWays) when it is higher: a way in at a locked company outside the ranked rows still counts. */
export const lockedWarm = (v: WarmView | null | undefined) => v?.warmCount ? v.warmCount.locked : Math.max((v?.rows ?? []).filter((r) => isWarm(r) && (r.locked || !r.name)).length, v?.lockedWays ?? 0);
/**
 * Companies with a warm way in, open and locked together: the one count Home and Warm Paths show after a
 * contacts import (features audit F26: three numbers on three screens before).
 */
/** The server's count (WarmView.warmCount, lib/countRules.ts) over every company; an older answer is counted from its rows. */
export const warmTotal = (v: WarmView | null | undefined) => (v?.warmCount ? v.warmCount.companies : warmList(v).length + lockedWarm(v));
/**
 * The warm-path count Home's KPI, My Network, Warm Paths and the import's answer show (the sidebar reads the layered
 * number, lib/paths/types.ts warmPathsTotal): warmTotal of
 * Warm Paths' list once it is in, else the server's own count of locked ways in (the same foundFor count, lib/paths).
 */
export const warmPathCount = (v: WarmView | null | undefined, serverLocked = 0) => (v ? warmTotal(v) : serverLocked);
/** People the member knows at companies on Merlin, those at locked companies counted too (never listed): Home, the nav, My Network. */
/** The server's count (KnownView.count, lib/countRules.ts PeopleCount.known), never only the people the list carries; an older answer is counted from its list. */
export const knownCount = (k: { count?: PeopleCount; people: { away?: boolean }[]; lockedPeople?: number } | null | undefined): number | null =>
  !k ? null : k.count ? k.count.known : k.people.filter((p) => !p.away).length + (k.lockedPeople ?? 0);

/**
 * The button to the last person of a way in: "Write to Dana" for a named person, else "Write to whoever decides" (a
 * decider whose name is still locked, or only the company): never "Write to Their".
 */
export function writeToWords(n: { label: string; locked?: boolean; company?: boolean } | null): string {
  if (!n || n.locked || n.company || /^(their|the|a|an)\b/i.test(n.label.trim())) return "Write to whoever decides";
  return `Write to ${n.label.trim().split(/\s+/)[0]}`;
}

/**
 * The ask on a way in, by who the first person is, in the one set of words (owner's experience audit, Dec 22, 2026): someone
 * in between is "Ask Dana"; whoever decides is "Write to Ana", known or not, never an intro to themself.
 */
export function askOf(w: Pick<WarmRow, "direct" | "hiringNow" | "src"> & Partial<Pick<WarmRow, "route">>, first?: string | null): { k: "intro" | "discuss" | "reconnect" | "write"; l: string } {
  if (w.route?.wrote) return { k: "reconnect", l: followAct(first ?? "them") };
  if (w.route?.hello && !w.route.catchUp) return { k: "write", l: peerAct(first ?? "them", false) };
  if (w.route?.catchUp) return { k: "reconnect", l: peerAct(first ?? "them", w.route.met) };
  if (!w.direct) return { k: "intro", l: first ? `Ask ${first}` : "Ask for an intro" };
  if (w.src === "direct") return { k: "write", l: first ? `Write to ${first}` : "Write to them" };
  return { k: w.hiringNow ? "discuss" : "reconnect", l: first ? `Write to ${first}` : "Write a note" };
}


/**
 * Companies keeps an opened company where it was: `pinned` holds the row index each company
 * had when the member opened it, and the list, sorted again with its name now known, puts it back
 * there (the rest keep their order around it). Pure, so the checks run it.
 */
export function keepPlace<T>(rows: readonly T[], idOf: (r: T) => string, pinned: ReadonlyMap<string, number>): T[] {
  if (!pinned.size) return [...rows];
  // A pinned company no longer in the rows (another filter, range or search) is let go: never a gap or undefined in the list.
  const byId = new Map(rows.map((r) => [idOf(r), r]));
  const held = [...pinned.entries()].flatMap(([id, at]) => (byId.has(id) ? [{ row: byId.get(id) as T, at, id }] : [])).sort((a, b) => a.at - b.at);
  if (!held.length) return [...rows];
  const ids = new Set(held.map((h) => h.id));
  const out = rows.filter((r) => !ids.has(idOf(r)));
  for (const h of held) out.splice(Math.min(h.at, out.length), 0, h.row);
  return out;
}

/**
 * One route a person: with nobody in between, a Direct connection and a Direct outreach to the same
 * person at the company are the same route said twice, so only the first (the warmer, as ranked) is kept.
 */
export function oneRoutePerTarget<R extends { between: number; type?: string | null; nodes: readonly { label: string; locked?: boolean; company?: boolean }[] }>(routes: readonly R[]): R[] {
  const seen = new Set<string>();
  const out: R[] = [];
  for (const r of routes) {
    const t = r.nodes[r.nodes.length - 1];
    const k = r.between === 0 && t ? `${t.company ? "co" : t.locked ? "lk" : "p"}:${t.label.trim().toLowerCase()}` : null;
    if (k && seen.has(k)) continue;
    if (k) seen.add(k);
    out.push(r);
  }
  return out;
}

/** A past client's page, where the person the member knows decides: what its main button does, in its own words (was "Reconnect"). */
export const RECONNECT_SAY = "Write a note";
