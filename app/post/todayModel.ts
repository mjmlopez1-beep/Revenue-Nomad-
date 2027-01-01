/**
 * Today's data, the pure parts (app/post/Today.tsx draws it), so scripts/test-model.mts checks
 * them with no browser: which answer to GET ?today=1 is the small one, the Crystal Ball's companies
 * since the last visit, the roles opened since, and "Since Tuesday".
 */
import { companiesIn, heldWords } from "@/lib/radar/types";
import { trialEnd } from "@/lib/trialEnd";
import type { Me, PlanView } from "@/lib/tableTypes";
import type { RadarRow, RadarView } from "@/lib/radar/types";
import { CRYSTAL_OPEN_ONE, FEATURE_NAME } from "@/lib/radar/types";
import { COMPANY_PRICE, TRIAL_OPENS_DAILY } from "@/lib/tableFields";
import { hoursOf } from "@/lib/facts/words";
import { CAPPED_SHORT } from "@/lib/priceWords";
import { TRIAL_DAYS, TRIAL_NAME, closeHidden } from "@/lib/billing/rules";
import type { MovesWire } from "@/lib/moves";
import { isFirm, namedFn, shown, type CoInfo, isDemandRole } from "./model";

/** GET /api/table?today=1 (BUILD-LIST contract, WS2). */
export interface TodayAnswer {
  me: Me;
  plan?: PlanView;
  freeCompany?: boolean;
  radar: { day: string; fn: string | null; rows: RadarRow[]; newCount: number; predicted?: number; hiring?: number; total?: number; listed?: number; fresh?: number; ready?: boolean };
  /** Your three moves today (lib/moves.ts). Left out by a server from before them. */
  moves?: MovesWire;
  since?: { radar: number; roles: number; follows: number; sinceIso: string };
}
/** What Today draws from, whichever way it came. */
export interface TodayData {
  day: string | null;
  rows: RadarRow[];
  /** Companies new in the Crystal Ball since the last visit (or on its latest day, on a first visit). */
  newCount: number;
  /**
   * Of newCount, the companies with an early signal (Home's Crystal Ball card) and those with only a posted role (Hiring
   * now): lib/radar/types.ts homeCounts, so Home's heading and its card read one count.
   */
  predicted: number;
  hiring: number;
  /** With none new in the last week: the companies Crystal Ball holds in its own range (TodayView radar.total), else 0. */
  total: number;
  /** Crystal Ball's page count in its default range (TodayView radar.listed): the nav's number. Null when not known. */
  listed?: number | null;
  /** Of `listed`, the companies new this week (TodayView radar.fresh). Null when not known. */
  fresh?: number | null;
  since: { radar: number; roles: number; follows: number; sinceIso: string } | null;
  from: "today" | "radar";
  /** Today's moves as the server picked them. Null from a server without them: Home makes them of the top rows, with no way in from a network. */
  moves: MovesWire | null;
  /**
   * Crystal Ball's latest day with companies and how many it has: the count of new companies on
   * its menu item and in the bar (useRadarNew in TopBar.tsx). Null when it has none, or isn't
   * ready (no function yet).
   */
  latest: { day: string; n: number } | null;
}
/** Crystal Ball holds companies but none is new this week (TodayData.total): "Your Crystal Ball has 3 companies. Open one to start." */
export const crystalLine = (n: number) => `Your ${FEATURE_NAME} has ${n === 1 ? "1 company" : `${n.toLocaleString("en-US")} companies`}. Open one to start.`;
/** The rows Today keeps from the radar. */
export const TODAY_ROWS = 4;
/** An answer bigger than this to ?today=1 is a full view (a server without the endpoint): it isn't read. */
export const TODAY_MAX_BYTES = 200_000;

const dayOf = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 10) : null);

/**
 * The answer is the small one the contract describes, not a full view or an error. It carries its
 * rows' companies (TodayView in lib/viewWire.ts); a view carries its stats, and never a radar.
 */
export function isTodayAnswer(j: unknown): j is TodayAnswer {
  const x = j as Partial<TodayAnswer> & { stats?: unknown };
  return !!x && typeof x === "object" && !x.stats && !!x.radar && Array.isArray(x.radar.rows) && typeof x.radar.newCount === "number";
}

/** Companies in the radar's days after the last visit (the latest day with any, on a first visit). */
export function radarSince(v: Pick<RadarView, "days">, sinceIso: string | null): number {
  const after = dayOf(sinceIso);
  if (!after) return v.days.find((d) => d.companies > 0)?.companies ?? 0;
  return companiesIn(v.days, (d) => d > after);
}

/** Open roles in the member's function that opened since the last visit (never a fractional firm's). */
export function rolesSince(infos: CoInfo[], fn: string | null, sinceIso: string | null): number {
  const own = namedFn(fn);
  const at = Date.parse(sinceIso ?? "");
  if (!own || !Number.isFinite(at)) return 0;
  let n = 0;
  for (const i of infos)
    for (const e of i.engs) {
      if (e.earlier || isFirm(i.c) || !isDemandRole(e) || shown(e.cells.function) !== own) continue;
      const opened = Date.parse(e.openedAt ?? (e.opened ? `${e.opened}T00:00:00Z` : ""));
      if (Number.isFinite(opened) && opened > at) n++;
    }
  return n;
}

/** "Since Tuesday", "Since earlier today", "Since Nov 12" (a week or more ago). */
export function sinceWords(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "Since your last visit";
  const days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (days <= 0) return "Since earlier today";
  if (days === 1) return "Since yesterday";
  if (days < 7) return `Since ${d.toLocaleDateString("en-US", { weekday: "long" })}`;
  return `Since ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

/* ---------- the first session: pure words and choices (scripts/test-today.mts checks them) ---------- */

/**
 * The one button on a locked Crystal Ball company, by plan (Me.crystal) and balance:
 *   "crystal"  Trial and Pro "Open", Free "Open it free": the free open of today's first move;
 *   "unlock"   Free at any other company, or once the first move is open: the company's ordinary unlock, "Unlock · 3 credits" (the free
 *              company of the day first, where one is left), with "Pro opens all of these free" beside it;
 *   "wall"     the same, short of credits: the same words, and a click shows the zero-credit wall;
 *   "later"    today's unlock limit binds: "Unlocks again tomorrow", nothing to click.
 * Null: billing is off (the record's own Unlock company, as anywhere).
 */
export type CrystalButton = { kind: "crystal" | "unlock" | "wall" | "later"; label: string; pro: boolean };
export const CRYSTAL_PRO_LINK = "Pro opens all of these free";
export function crystalButton(
  me: Pick<Me, "crystal" | "credits" | "freeCompany" | "unlocksLeft"> & Partial<Pick<Me, "proOpens" | "freeMove">>,
  price = COMPANY_PRICE,
  id?: string,
): CrystalButton | null {
  const mode = crystalHere(me, id);
  if (!mode) return null;
  // The trial's companies for today are used: its Crystal Ball companies count toward them (lib/table.ts), so none opens
  // and none is quoted. The button says when they open, nothing to click.
  if (mode === "all" && me.proOpens && me.proOpens.left <= 0) return { kind: "later", label: CAPPED_SHORT, pro: true };
  if (mode === "all") return { kind: "crystal", label: "Open", pro: false };
  if (mode === "one") return { kind: "crystal", label: CRYSTAL_OPEN_ONE, pro: false };
  const free = !!me.freeCompany && (me.unlocksLeft ?? Infinity) >= price;
  if ((me.unlocksLeft ?? Infinity) < price && (me.credits >= price || !!me.freeCompany)) return { kind: "later", label: "Unlocks again tomorrow", pro: true };
  if (free) return { kind: "unlock", label: "Unlock free · your company of the day", pro: true };
  return { kind: me.credits >= price ? "unlock" : "wall", label: `Unlock · ${price} credits`, pro: true };
}
/**
 * The plan's Crystal Ball mode at one company. Free's "one" is today's first move only (Me.freeMove, lib/movesView.ts):
 * any other company reads as "used", its ordinary unlock. Before the first move is pinned the server pins it on the
 * first free open and refuses any other company with words (lib/table.ts CRYSTAL_NOT_FIRST).
 */
export function crystalHere(me: Pick<Me, "crystal"> & Partial<Pick<Me, "freeMove">>, id?: string): Me["crystal"] | null {
  const mode = me.crystal ?? null;
  if (mode === "one" && id && me.freeMove && id !== me.freeMove) return "used";
  return mode;
}
/**
 * Before the page knows today's free move (Me.freeMove comes with the next read), a Crystal Ball row on Free opens free only where it
 * is Today's move 1: the server opens no other.
 */
export const firstMoveHere = (me: Pick<Me, "crystal"> & Partial<Pick<Me, "freeMove">>, move?: number | null) => me.crystal !== "one" || !!me.freeMove || move === 1;
/** A click anywhere on a locked Crystal Ball company opens it free first where the plan does (Trial, Pro, Free's first move); else it only opens the record, whose unlock states its cost. */
export const rowOpensFree = (me: Pick<Me, "crystal"> & Partial<Pick<Me, "proOpens" | "freeMove">>, id?: string) => {
  const mode = crystalHere(me, id);
  return (mode === "all" && !(me.proOpens && me.proOpens.left <= 0)) || (mode === "one" && !!id && (!me.freeMove || me.freeMove === id));
};
/**
 * A locked Crystal Ball row can go into the pipeline in one tap (it opens first, then goes in) only where that open is
 * free: the trial below its daily cap, Pro, or Free's first move. Elsewhere the row's Explore opens the company,
 * whose page has Add to pipeline once it is open. Never a tap that spends a credit unasked.
 */
export const pipeAddable = (me: Pick<Me, "crystal"> & Partial<Pick<Me, "proOpens" | "freeMove">>, id?: string) => rowOpensFree(me, id);
/** Free, at a company other than today's first move: the line under a move's or a card's button. */
export const CRYSTAL_USED_UNLOCK = `Only your first move opens free today. This company unlocks for ${COMPANY_PRICE} credits.`;

/**
 * An open role's posted terms, as the member can see them once its company is open: "$150/hr · 20
 * hours a week", "No rate posted · 10 hours a week". Null while the rate is still locked (the
 * posting's unlock opens it with the posting).
 */
export function roleTermsLine(cells: Record<string, { s: string; v?: unknown } | undefined>): string | null {
  const rate = cells.rate;
  if (rate?.s === "locked") return null;
  const r = rate?.s === "value" && typeof rate.v === "string" && rate.v.trim() ? rate.v.trim() : null;
  const h = cells.hours?.s === "value" && Number(cells.hours.v) > 0 ? Number(cells.hours.v) : null;
  const range = cells.hours?.s === "value" && h === null ? hoursOf(cells.hours.v) : null;
  return [r ?? "No rate posted", h ? `${h} ${h === 1 ? "hour" : "hours"} a week` : range ? `${range.lo} to ${range.hi} hours a week` : null].filter(Boolean).join(" · ");
}

/**
 * Home's one-time card when the trial starts, in the words of the journey (owner beta feedback: no
 * talk of credits here): "Identify up to 40 target companies a day. Crystal Ball has found 18 target
 * companies for you." `opens` is Me.proOpens (left out: no count; said only once some are used);
 * `crystal` the companies in the member's Crystal Ball, said in its own sentence so the two numbers
 * never read as one. The plans' full sentence (OPENS_RULE) stays under the plans.
 */
/**
 * Crystal Ball's two honest numbers for the nav badge and the trial card (data audit 2026-12-12): `fresh`, the companies
 * new this week (TodayView radar.fresh), and `held`, everything in the page's default range when none of it is new, so
 * the card says "holds 3 from the last month" rather than "has found 3".
 */
export function crystalFresh(d: Pick<TodayData, "fresh" | "listed" | "total"> | null | undefined): { fresh: number; held: number } {
  const fresh = d?.fresh ?? 0;
  return { fresh, held: fresh > 0 ? 0 : (d?.listed ?? d?.total ?? 0) };
}
export function trialCardLine(daysLeft: number | null, opens: { left: number; of: number } | null | undefined, crystal = 0, endLine?: string | null, held = 0): string {
  const days = daysLeft && daysLeft > 0 ? daysLeft : TRIAL_DAYS;
  const of = opens?.of ?? TRIAL_OPENS_DAILY;
  const left = opens ? (opens.left <= 0 ? ` You have identified today's ${of}. ${of} more tomorrow.` : opens.left < of ? ` ${opens.left} left today.` : "") : "";
  // `crystal` counts only companies new this week (lib/radar/types.ts freshCount); older ones are said as what they are.
  const ball =
    crystal > 0
      ? ` ${FEATURE_NAME} has found ${crystal === 1 ? "1 target company" : `${crystal.toLocaleString("en-US")} target companies`} for you this week.`
      : held > 0
        ? ` ${FEATURE_NAME} holds ${heldWords(held)}. None is new this week.`
        : "";
  // Said once, plainly (the heading says the trial is on): days left only once some have passed.
  // With the trial's own end sentence (lib/trialEnd.ts trialEndLine), the one every screen says.
  const ends = days >= TRIAL_DAYS ? "" : endLine ? `${endLine} ` : days === 1 ? "It ends tomorrow. " : `${days} days left. `;
  return `${ends}Identify up to ${of} target companies a day.${left}${ball}`;
}
/** The trial on Home, for a phone (the top bar's pill is in its More sheet there): "Close trial · 18 days left". Null off the trial. */
export function trialPillWords(plan: (Pick<PlanView, "name" | "trialDaysLeft"> & { trialEndsAt?: string | null }) | null | undefined): string | null {
  const end = trialEnd(plan);
  if (!plan || !end) return null;
  return `${TRIAL_NAME} · ${end.left}`;
}

/** "Show you in the Fractionals directory?" waits on Home until the member has opened something, or comes back for a second visit. */
export const showMeDue = (me: Pick<Me, "fractionals" | "nameHidden" | "unlocked" | "companiesUnlocked" | "holdersUnlocked">, sinceAt: string | null) =>
  me.fractionals == null && !me.nameHidden && (me.unlocked > 0 || (me.companiesUnlocked ?? 0) > 0 || (me.holdersUnlocked ?? 0) > 0 || !!sinceAt);

/** Crystal Ball's Today / 7 days / 30 days: shown only when they list different numbers of companies (three equal counts say nothing). */
export const rangesWorthShowing = (ranges: { companies: number }[] | undefined) => !!ranges && ranges.length > 1 && ranges.some((r) => r.companies !== ranges[0].companies);

/** Home's line under the moves: tomorrow brings three more. */
export const TOMORROW_LINE = "Tomorrow: 3 new moves.";

/**
 * Home's search: companies the member can see by name, and the Crystal Ball companies their plan
 * names (Trial and Pro: RadarRow.name, still locked in the table), matched at the start of a word of
 * the name. At most `max`, names that start with the text first. Nothing under 2 characters.
 */
export function nameMatches<T extends { id: string; name: string }>(q: string, list: T[], max = 4): T[] {
  const k = q.trim().toLowerCase();
  if (k.length < 2) return [];
  const seen = new Set<string>();
  const hits: { x: T; at: number }[] = [];
  for (const x of list) {
    if (!x.name || seen.has(x.id)) continue;
    const n = x.name.toLowerCase();
    const at = n.startsWith(k) ? 0 : n.split(/[^a-z0-9]+/).some((w) => w && w.startsWith(k)) || n.includes(` ${k}`) ? 1 : -1;
    if (at < 0) continue;
    seen.add(x.id);
    hits.push({ x, at });
  }
  return hits.sort((a, b) => a.at - b.at).slice(0, max).map((h) => h.x);
}
/** The Crystal Ball companies Today's answer names for this member (their plan's names), for the search. */
export function crystalNames(data: Pick<TodayData, "rows" | "moves"> | null): { id: string; name: string }[] {
  if (!data) return [];
  const out: { id: string; name: string }[] = [];
  for (const r of [...(data.moves?.list.map((w) => w.row) ?? []), ...data.rows]) if (r.name) out.push({ id: r.id, name: r.name });
  return out;
}

