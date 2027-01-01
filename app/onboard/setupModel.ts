/**
 * The new look's set-up (Setup.tsx, Onboarding.dc.html), the pure parts, so
 * scripts/test-onboard.mts checks them without a browser:
 *
 *   screens    1 Welcome, 2 Your ideal client, 3 The seats you have held, 4 Like your past clients
 *              (lookalikes), 5 Who you know, 6 Open your first company, 7 Done. Steps 1 to 5 of the
 *              stepper are screens 2 to 6. The answers go to the server after each screen
 *              (OnboardDraft.step is the screen), and the profile goes in as screen 6 opens (that
 *              ends onboarding on the server and starts the trial, so Crystal Ball names its
 *              companies), so a draft never resumes past screen 5.
 *   counts     the ideal client's live count: companies that fit, hiring now, likely to need the
 *              member's function next (the first view before it widens, firstView.ts).
 *   seats      the seats on file under the member's name, where each came from, and what a hand
 *              answer earns (the credit per fact, as on Your seats).
 *   lookalikes the owner's "absolutely necessary" step: lookalikesFor (app/post/find/lookalikes.ts)
 *              with the member's own seats as the seeds, the profile as chips, the ranked companies
 *              with why each matched, a locked company described by its free facts and never named,
 *              and the list it saves as the member's first ("Like your past clients") with its alert
 *              on, inside the plan's gates (lib/hunt.ts alertPlanProblem: weekly, never as it happens).
 *              No seats, or nothing on file to match: the step says so and is skipped.
 *   the rest   the ledger lines, the first company's rows, and the done screen's words.
 */
import type { Icp, IcpKey, LedgerRow, Me, SavedViewCriteria } from "@/lib/tableTypes";
import { ICP_NEW_KEYS, ICP_OPTIONS, dayOneCounts, type DayOneCounts } from "@/lib/idealClient";
import type { ListAlert } from "@/lib/mcp/alerts";
import { EARN_CAP, RN_EMPLOYEES, industryWords } from "@/lib/tableFields";
import { hiringOf } from "@/lib/countRules";

/** The seat scan's source on a seat (lib/table.ts SEAT_SCAN). */
const SEAT_SCAN = "Seat scan";
import { fitsIcp,
  EMPTY_FILTERS, absolutePlace, applyFilters, coFitFacts, isOpenRole, countryOf, criteriaOf, icpEmpty, icpLabel, likeCountryWords, mySeats, namedFn, regionOf, rowsFor, shown,
  type CoInfo, type Filters, type LikeTrait, type Row, isHiringRole,
} from "@/app/post/model";
import { likeCriteria, likeFilters, profileOf, profileWords, rankLike, traitChips, withoutTrait, type LikeRow } from "@/app/post/find/lookalikes";
import { firstView } from "./firstView";
import { EARN_CAP_SAY } from "@/lib/priceWords";

/* ---------- the screens ---------- */

export const SCREENS = ["welcome", "ideal", "seats", "like", "know", "first", "done"] as const;
export type ScreenKey = (typeof SCREENS)[number];
/** Screens are numbered 1 to 7 (OnboardDraft.step). */
export const SCREEN_COUNT = SCREENS.length;

/**
 * Set-up's one earn line (features audit F12): a company's name typed here earns nothing. A seat added here waits for
 * another member to confirm it (lib/table.ts SETUP_PENDING_WHY), then each fact Merlin did not have earns 1 credit,
 * within the daily limit every member has.
 */
export const SETUP_EARN_LINE = `Typing a company's name earns nothing. A seat you add earns once another member confirms it: then 1 credit for each new fact, ${EARN_CAP_SAY}.`;
/** The short form, under a count of credits. */
export const SETUP_EARN_SHORT = "Credits arrive once a seat is confirmed";
export const screenOf = (n: number): ScreenKey => SCREENS[Math.min(Math.max(1, n), SCREEN_COUNT) - 1];
export const screenN = (k: ScreenKey) => SCREENS.indexOf(k) + 1;
/**
 * The manual path's three steps: the ideal client, the seats, the lookalikes (screens 2 to 4), then
 * Home. Welcome is "Set it up for me" now (AutoSetup.tsx). Who you know, the first company and the
 * done screen are no longer in front of Home: they wait in Getting started and Settings, and are
 * reached here only from the done screen (shown to a member who must keep their sign-in link).
 */
export const MANUAL_SCREENS = ["ideal", "seats", "like"] as const;
export const SETUP_STEPS = MANUAL_SCREENS.length;
export const stepOfScreen = (n: number): number | null => (n >= 2 && n <= 1 + SETUP_STEPS ? n - 1 : null);
/**
 * The screen after this one on the manual path, or "end" past its last. The lookalikes need a seat to match on: with
 * none (Skip on the seats step) or nothing on file at them, the step is passed over, never shown empty (stress test,
 * Dec 21, 2026).
 */
export function nextManual(screen: number, a: { likeEmpty: boolean }): number | "end" {
  const n = screen + 1;
  if (n === screenN("like") && a.likeEmpty) return "end";
  return n > 1 + SETUP_STEPS ? "end" : n;
}
/** The manual path's first and last screens. */
export const FIRST_MANUAL = 2;
export const LAST_MANUAL = 1 + SETUP_STEPS;
/** The screen the profile goes in on (onboarding ends on the server there). */
export const PROFILE_SCREEN = screenN("first");
/** "Getting set up · about N minutes left", by screen. */
export const MINUTES_LEFT: Record<ScreenKey, number> = { welcome: 3, ideal: 3, seats: 2, like: 1, know: 1, first: 1, done: 0 };
export const timeLeftWords = (k: ScreenKey) => (k === "done" ? "done" : `about ${MINUTES_LEFT[k]} ${MINUTES_LEFT[k] === 1 ? "minute" : "minutes"}${k === "welcome" ? "" : " left"}`);

/**
 * The screen to open on: the one asked for, inside the manual path's screens (the ideal client to
 * the lookalikes: a draft from before, left on Who you know, picks up on the lookalikes), and never
 * past the function, which every screen after the ideal client needs.
 */
export function resumeScreen(want: number, a: { fn: string | null }): number {
  const s = Math.min(Math.max(FIRST_MANUAL, Math.round(want) || FIRST_MANUAL), LAST_MANUAL);
  if (s > screenN("ideal") && !a.fn) return screenN("ideal");
  return s;
}
/**
 * First run opens on the manual path, not on "Set it up for me": the member is already in it (a
 * draft past its first step, on this device or another, or a history entry of it), or their
 * profile is in and set-up is only held open (a reload on Your first company).
 */
export const startsManual = (a: { onboarded: boolean; draftStep: number | null; entry: number }) => a.onboarded || (a.draftStep ?? 0) >= FIRST_MANUAL || a.entry >= FIRST_MANUAL;

/* ---------- step 1: the ideal client ---------- */

const asMember = (me: Me, fn: string | null, icp: Icp | null): Me => ({ ...me, function: fn, icp });

export interface IdealCounts {
  /** The companies that fit, the best fit first (A first look reads its top rows). */
  rows: Row[];
  /** Of those, the ones hiring now (an open role), by id. */
  hiringIds: Set<string>;
  /** Companies on Merlin (fractional firms aside, as the table counts them). */
  total: number;
  /** Of those, the ones that fit the ideal client (all of them with nothing picked). */
  match: number;
  /** Of those, hiring now (an open role in any function). */
  hiring: number;
  /**
   * Crystal Ball's day-one count (lib/idealClient.ts dayOneCounts, the rule its rows follow): companies that fit with an
   * open role in the member's function, and the nearest sets when there are none. What onboarding promises.
   */
  roles: DayOneCounts;
  /**
   * First win's payoff for "The function you sell" (lib/firstWin.ts stepPayoff "fn"): companies on file that hired that
   * function as a fractional (a seat, never an open role or the member's own), said before the rest is asked. Null with no function.
   */
  fnHired: number | null;
  /** Likely to need the member's function next: the first view before it widens. */
  likely: number;
}

/** The live count beside the ideal client's picks. */
export function idealCounts(infos: CoInfo[], me: Me, a: { fn: string | null; icp: Icp | null; before: string[] | null; suggested: string[] }): IdealCounts {
  const who = asMember(me, a.fn, a.icp);
  const all = rowsFor("companies", infos);
  const f: Filters = { ...EMPTY_FILTERS, icp: !icpEmpty(a.icp) };
  const onFile = applyFilters(all, EMPTY_FILTERS, "all", "", who, true).rows;
  const total = onFile.length;
  // The fit is the one definition (fitsIcp): the "Your ideal client" list's, and Home's, and Settings'.
  const fit = (r: Row) => icpEmpty(a.icp) || fitsIcp(a.icp, r.i.c);
  const rows = applyFilters(all, f, "all", "", who, true).rows.filter(fit).sort((x, y) => y.i.c.friendly.score - x.i.c.friendly.score);
  const hiringIds = new Set(applyFilters(all, f, "hiring", "", who, true).rows.filter(fit).map((r) => r.i.c.id));
  const likely = infos.length ? firstView(infos, me, { fn: a.fn, icp: a.icp, before: a.before ?? a.suggested, suggested: a.suggested }).first : 0;
  const day = dayOneCounts(a.fn, a.icp, onFile.map((r) => ({ facts: coFitFacts(r.i.c), openFns: r.i.engs.filter(isHiringRole).map((e) => shown(e.cells.function) ?? "").filter(Boolean) })));
  // "Fit and hiring for Sales now" is Home's number by the same function (lib/countRules.ts hiringOf), never a second rule.
  const h = namedFn(a.fn) ? hiringOf(onFile.map((r) => r.i), who) : null;
  const roles: DayOneCounts = h ? { ...day, yours: h.companies, yoursOutside: h.outside } : day;
  const nf = namedFn(a.fn);
  const fnHired = nf ? onFile.filter((r) => r.i.engs.some((e) => !isOpenRole(e) && !e.yours && shown(e.cells.function) === nf)).length : null;
  return { rows, hiringIds, total, match: rows.length, hiring: hiringIds.size, likely, roles, fnHired };
}

/**
 * "Use Merlin's suggestion": an ideal client the member can see the reason for. From their own seats
 * (the industries and sizes of the companies they held a seat at), else the industries where most
 * companies on Merlin hired a fractional in their function, with the sizes most of those are.
 * Null when there is nothing to go on.
 */
export function suggestIcp(infos: CoInfo[], me: Me, fn: string | null, base: Icp): { icp: Icp; from: "seats" | "hires" } | null {
  const pick = (cos: CoInfo[], max: number) => {
    const ind = new Map<string, number>();
    const emp = new Map<string, number>();
    for (const i of cos) {
      const x = shown(i.c.cells.industry);
      const y = shown(i.c.cells.employees);
      if (x) ind.set(x, (ind.get(x) ?? 0) + 1);
      if (y) emp.set(y, (emp.get(y) ?? 0) + 1);
    }
    const top = (m: Map<string, number>, k: number) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, k).map(([v]) => v);
    return { industries: top(ind, max), employees: RN_EMPLOYEES.filter((v) => top(emp, 3).includes(v)) };
  };
  const seats = [...new Map(mySeats(infos, me).map((s) => [s.i.c.id, s.i])).values()];
  if (seats.length) {
    const p = pick(seats, 4);
    if (p.industries.length || p.employees.length) return { icp: { ...base, industries: p.industries, employees: p.employees }, from: "seats" };
  }
  const nfn = namedFn(fn);
  if (!nfn) return null;
  const hired = infos.filter((i) => i.fnState.hired.includes(nfn));
  if (hired.length < 3) return null;
  const p = pick(hired, 4);
  return p.industries.length ? { icp: { ...base, industries: p.industries, employees: p.employees }, from: "hires" } : null;
}

/**
 * How the member's claimed seats' companies sell, from the facts on file there: who they sell to,
 * customer size, business model, motion, deal size and sales cycle. What the set-up's "How do your
 * best clients sell?" starts with, so the member only confirms. Empty when nothing is on file.
 */
export function sellFromSeats(seats: { i: CoInfo }[]): Partial<Icp> {
  const f = coFitFactsOf(seats.map((s) => s.i));
  const out: Partial<Icp> = {};
  for (const k of ICP_NEW_KEYS) {
    const list = ICP_OPTIONS[k] ?? [];
    const picks = list.filter((o) => f[k]?.has(o));
    if (picks.length) out[k] = picks;
  }
  return out;
}
function coFitFactsOf(cos: CoInfo[]): Partial<Record<IcpKey, Set<string>>> {
  const out: Partial<Record<IcpKey, Set<string>>> = {};
  for (const i of new Map(cos.map((c) => [c.c.id, c])).values()) {
    const facts = coFitFacts(i.c);
    for (const k of ICP_NEW_KEYS) for (const v of facts[k] ?? []) (out[k] ??= new Set()).add(v);
  }
  return out;
}

/** The ideal client in one line: "Sales · Software, Fintech · 11 to 200 people". */
export function idealLine(fn: string | null, icp: Icp): string {
  const parts = icpLabel(icp).split(" · ").filter(Boolean);
  return [namedFn(fn) ?? fn ?? "", parts.length ? parts.join(" · ") : "any industry, any size"].filter(Boolean).join(" · ");
}

/**
 * A company as the set-up describes it without its name: its free facts ("Software · $5M–$20M ·
 * 51–200 people · Texas"). A locked company is only ever this; one the member can see is named too.
 */
export function factsLine(i: CoInfo): string {
  const c = i.c;
  const emp = shown(c.cells.employees);
  return [shown(c.cells.industry), shown(c.cells.revenue), emp && `${emp} people`, regionOf(c) ?? countryOf(c)].filter(Boolean).join(" · ");
}
/**
 * One row of "A first look", signal first (stress test, Dec 21, 2026: every row opened on the same industry, revenue and
 * size, and the evidence was cut off behind them): the headline is what the company did, the line under it who it is in
 * a few words (the name when the member can see it, else its industry and size).
 */
export function lookRow(i: CoInfo): { head: string; sub: string } {
  const hired = i.fnState.hired.filter((f) => f !== "Other");
  const emp = shown(i.c.cells.employees);
  const who = i.c.hidden ? [shown(i.c.cells.industry) || companyLabel(i), emp && `${emp} people`].filter(Boolean).join(" · ") : [i.c.name, shown(i.c.cells.industry)].filter(Boolean).join(" · ");
  return { head: hired.length ? `Hired fractional ${hired.slice(0, 2).join(" and ")}` : "A company on file that fits", sub: who };
}
/** "A software company" for a locked one, its name for one the member can see. Never the name of a locked company. */
export function companyLabel(i: CoInfo): string {
  if (!i.c.hidden) return i.c.name;
  const ind = shown(i.c.cells.industry);
  if (!ind) return "A locked company";
  // "SaaS", "AI" and the like keep their capitals; other words go lower case after the article.
  const word = (industryWords([ind])[0] ?? ind).replace(" (all)", "").split(" ").map((w) => (/[A-Z].*[A-Z]/.test(w) ? w : w.toLowerCase())).join(" ");
  return `${/^[aeiou]/i.test(word) ? "An" : "A"} ${word} company`;
}

/* ---------- step 2: the seats ---------- */

/** Where a seat under the member's name came from, in their words. */
export function seatSource(e: { source: string; cells: Record<string, { s: string; mine?: boolean; from?: string } | undefined> }): string {
  const op = e.cells.operator;
  if (e.source === "Member added" && op?.mine) return "You added it.";
  if (op?.mine) return "You claimed it.";
  if (e.source === "Published engagement" || e.source === "Member success story") return "From the fractional work you published in the fractional directory.";
  if (e.source === SEAT_SCAN) return "Merlin's seat scan found it with your name.";
  if (op?.from === "records") return "Merlin has your name on this seat, but nobody has checked it yet.";
  return "Another member put your name on this seat.";
}

/** Hours a week, one tap each on a confirmed seat that has none on file. */
export const HOURS_PICKS = ["10", "20", "30", "40"] as const;

/* ---------- step 3: lookalikes ---------- */

/** The list the lookalikes step saves, the member's first. */
export const LIKE_LIST_NAME = "Like your past clients";
/** Ranked companies the step shows. */
export const LIKE_SHOWN = 5;

export interface LikeStep {
  /** The member's seats' companies: the seeds (their own, so named). */
  seeds: CoInfo[];
  /** The profile's trait tokens (lookalikes.ts profileOf), less the chips taken off. */
  tokens: string[];
  chips: { k: LikeTrait; label: string }[];
  words: string;
  ranked: LikeRow[];
  /** "in the US", the country choice the list keeps to (a company with no country on file stays), or "". */
  where: string;
  /** Why the step has nothing to show: no seat yet, or nothing on file at the seeds to match. */
  empty: "noSeats" | "noTraits" | null;
}

/**
 * The lookalikes for the member's seats. `seedIds` default to the companies of every seat under
 * their name (lookalikes.ts defaultSeeds); `off` are the chips the member took off. `icp`: the ideal
 * client as set-up holds it (not saved yet), so the list keeps to the country picked there, the same
 * way Find's lookalikes keep to the saved one (model.ts likeTest). Without it the saved one counts.
 */
export function likeStep(infos: CoInfo[], me0: Me, seedIds: string[], off: LikeTrait[] = [], icp?: Icp | null): LikeStep {
  const me = icp === undefined ? me0 : { ...me0, icp };
  const byId = new Map(infos.map((i) => [i.c.id, i]));
  const seeds = [...new Set(seedIds)].map((id) => byId.get(id)).filter((i): i is CoInfo => !!i);
  const where = likeCountryWords(me.icp?.countries);
  if (!seeds.length) return { seeds, tokens: [], chips: [], words: profileWords([]), ranked: [], where, empty: "noSeats" };
  let tokens = profileOf(seeds, me.ideal?.dropped, !!me.like2);
  for (const k of off) tokens = withoutTrait(tokens, k);
  const chips = traitChips(tokens);
  if (!chips.length) return { seeds, tokens, chips, words: profileWords(tokens), ranked: [], where, empty: "noTraits" };
  const rows = applyFilters(rowsFor("companies", infos), likeFilters(tokens), "all", "", me, true).rows;
  return { seeds, tokens, chips, words: profileWords(tokens), ranked: rankLike(rows, tokens, seeds, !!me.like2), where, empty: null };
}

/** One ranked row as the step shows it: a locked company described by its free facts, never named. */
export function likeRowView(r: LikeRow): { id: string; title: string; meta: string; why: string; hired: string | null; locked: boolean } {
  const i = r.row.i;
  const hired = i.fnState.hired.filter((f) => f !== "Other");
  return {
    id: i.c.id,
    title: companyLabel(i),
    meta: factsLine(i),
    why: r.why || "Shares your past clients' profile",
    hired: hired.length ? `Hired fractional ${hired.slice(0, 3).join(", ")}` : null,
    locked: !!i.c.hidden,
  };
}

/**
 * The alert the lookalikes list is saved with: on, weekly, in the bell. No email: set-up never asks, so none
 * starts (the member turns it on in Settings). Weekly passes every plan's gate (Free has no "as it happens", lib/hunt.ts); the triggers are the list's defaults.
 */
export const LIKE_ALERT: Partial<ListAlert> = { on: true, every: "weekly", email: false, slack: false, bell: true };

/** The savedView action that saves the lookalikes as the member's first list, its alert on or off. */
export function likeListAction(tokens: string[], alertOn: boolean): { type: "savedView"; op: "save"; name: string; place: string; criteria: SavedViewCriteria; email: boolean; list: { kind: "companies"; alert: Partial<ListAlert> } } {
  const f: Filters = { ...EMPTY_FILTERS, like: tokens };
  const place = absolutePlace({ t: "companies", v: "all", s: "best", f, q: "" });
  const criteria = { ...criteriaOf({ ...f, like: [] }, null), ...likeCriteria(tokens) } as SavedViewCriteria;
  return { type: "savedView", op: "save", name: LIKE_LIST_NAME, place, criteria, email: false, list: { kind: "companies", alert: { ...LIKE_ALERT, on: alertOn } } };
}

/* ---------- the credits ---------- */

/** The credits beside every screen: what they started with, earned, spent, and have. */
export function ledgerLines(me: Pick<Me, "credits">, ledger: Pick<LedgerRow, "delta" | "reason">[]): { start: number; earned: number; bonus: number; spent: number; have: number } {
  let earned = 0;
  let spent = 0;
  let bonus = 0;
  for (const l of ledger) {
    if (l.delta > 0 && /invite|referral/i.test(l.reason)) bonus += l.delta;
    else if (l.delta > 0) earned += l.delta;
    else spent -= l.delta;
  }
  return { start: me.credits - earned - bonus + spent, earned, bonus, spent, have: me.credits };
}

/* ---------- step 5: the first company ---------- */

/** One company the first company step offers, from Crystal Ball (or the first view when it is empty). */
export interface FirstRow {
  id: string;
  /** From the member's Crystal Ball (it opens as Crystal Ball opens it), else from their first view (the company's own price). */
  crystal: boolean;
  /** Its name when the member may see it here (Crystal Ball on the trial names them), else null. */
  name: string | null;
  meta: string;
  band: string | null;
  why: string;
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * The done screen's head: what got done. `fn`: the function the member picked. A member who picked it and skipped
 * the rest is told so (fix3 #8: it read "Nothing is set up yet" with their function already saved).
 */
export function doneHead(done: number, of: number, opened: string | null, fn: string | null = null): { label: string; head: string; sub: string } {
  const named = fn && fn !== "Other" ? fn : null;
  return {
    label: done >= of ? `All ${of} done` : `${done} of ${of} done, the rest are waiting`,
    head: opened ? `You are set up, and ${opened} is open` : done ? "You are set up" : named ? `Your function is set: ${named}` : "Nothing is set up yet, and that is fine",
    sub: done
      ? "Here is what Merlin built from your answers and the steps left. The rest happen inside the product, with your own data already in place."
      : `${named ? `Merlin shows you ${named} work first. ` : "Merlin's own data is all there, so Home is not empty. "}Each step below takes about a minute whenever you want it, here or from Getting started in the nav.`,
  };
}

/** "3 seats", "1 seat". */
export const seatsWord = (n: number) => plural(n, "seat", "seats");
export const companiesWord = (n: number) => plural(n, "company", "companies");
export { rowsFor, type Row };
