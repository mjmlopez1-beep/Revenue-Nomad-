/**
 * Small rules for what the table, the phone cards and the record show, kept out of the
 * components so the checks (scripts/test-model.mts) run them without a browser:
 *   - which chips fit the Companies table's "Functions hired" cell (fnChipPlan)
 *   - no confirmation mark beside a name nobody verified (marksConfirmed), and how many members
 *     confirmed it, said inside Verify (confirmedWords)
 *   - which job posting a hiring company's record opens once the member unlocked it (postingToOpen)
 *   - the day's unlock limit, where it binds before the balance (unlocksLeft, unlocksLeftWords)
 *   - Recently hired folded to one line on a phone (foldParts)
 */
import type { Cell, EngagementRec, Me } from "@/lib/tableTypes";
import { webLink } from "@/lib/links";
import { COMPANY_PRICE, TRIAL_OPENS_DAILY, trialCapped } from "@/lib/tableFields";
import { CAPPED_SHORT, CONTACT_PRICE, OPEN_EMPTY, isContactDetail } from "@/lib/priceWords";
import type { LeadLine } from "@/lib/leaders/types";
import { fnGap, shown, type CoInfo, type FactRef, isDemandRole } from "./model";
import { withCommas } from "@/lib/withCommas";

/** One chip in a company's functions: hired fractionally, an open role only, or only in member stories. */
export interface FnChip {
  f: string;
  kind: "hired" | "hiring" | "story";
}

/**
 * The functions chips of a company: the ones it hired fractionally (the member's own first), then
 * the ones with an open role and no hire yet, then the ones only member stories mention, at most
 * `max` of them. `rest` is what "+N" stands for. `gap`: the dashed "No fractional Sales yet" shows
 * (they hired other functions and nothing on file names the member's, and the caller wants it).
 * `total` caps every chip in the cell, the dashed one included (the Companies table: 3), so one
 * company with five functions never widens the whole column. The dashed chip always keeps its place.
 */
export function fnChipPlan(
  i: CoInfo,
  mine: string | null,
  opts: { max?: number; total?: number; gap?: boolean } = {},
): { chips: FnChip[]; rest: string[]; gap: boolean; led: LeadLine | null; team: LeadLine | null } {
  const { max = 3, total, gap = true } = opts;
  const { hired, hiring, story } = i.fnState;
  const ordered = mine && hired.includes(mine) ? [mine, ...hired.filter((f) => f !== mine)] : hired;
  const all: FnChip[] = [...ordered.map((f) => ({ f, kind: "hired" as const })), ...hiring.map((f) => ({ f, kind: "hiring" as const })), ...story.map((f) => ({ f, kind: "story" as const }))];
  // From the company's website: a full-time leader of the member's function turns the dashed chip
  // into "FT Sales Leader since 2024" (shown even while the filter is on: it says something
  // the filter doesn't), and a fractional or interim one is "Fractional CMO on the team".
  const g = fnGap(i, mine);
  const showGap = g.gap && (gap || !!g.led);
  const extra = (showGap ? 1 : 0) + (g.team ? 1 : 0);
  const room = Math.max(1, total ? Math.min(max, total - extra) : max);
  return { chips: all.slice(0, room), rest: all.slice(room).map((x) => x.f), gap: showGap, led: showGap ? g.led : null, team: g.team };
}

/**
 * Whether a visible fact may carry a confirmation mark: the tick and count in the record, or the
 * check that flashes after an unlock. Never beside a seat holder's name from public profiles that
 * nobody has verified yet (Cell.unverified): there a tick reads as "verified". Verify says how many
 * members confirmed it instead. A verified name keeps the marks every fact gets.
 */
export const marksConfirmed = (cell: Cell | undefined): boolean => !!cell && cell.s === "value" && !cell.unverified && !cell.likely;

/** Inside Verify, how many members confirmed the name: "1 member confirmed this name." */
export function confirmedWords(n: number): string {
  if (n <= 0) return "No member has confirmed this name yet.";
  return `${n} ${n === 1 ? "member" : "members"} confirmed this name.`;
}

/**
 * The job posting a hiring company's record leads with once the member unlocked the company
 * (CompanyRec.unlocked): the open role the record was opened at, else the newest open role whose
 * posting they can see. Null while the company is hidden, when they see it for another reason
 * (they added to it, or held a seat there), or when no open role has a posting to open.
 */
export function postingToOpen(i: CoInfo, focus: string | null): { e: EngagementRec; href: string } | null {
  if (i.c.hidden || !i.c.unlocked) return null;
  const withPosting = i.engs.filter((e) => isDemandRole(e) && !!webLink(shown(e.cells.posting)));
  const e = withPosting.find((x) => x.id === focus) ?? withPosting[0];
  return e ? { e, href: webLink(shown(e.cells.posting))! } : null;
}

/**
 * Unlocks the member has left today, when the day's limit binds before the balance: Me.unlocksLeft
 * is below their credits (25 on an account's first day, then 100 in any 24 hours; lib/table.ts
 * unlockRoom). Null when the credits run out first, or no limit is in play.
 */
export function unlocksLeft(me: Pick<Me, "credits" | "unlocksLeft"> & Partial<Pick<Me, "openAll" | "proOpens">>): number | null {
  // Pro and Close open everything: no "N unlocks left today" (email and phone keep the day's limit on the server). The
  // trial counts its companies a day instead (trialPillWords), never unlocks.
  if (me.openAll || me.proOpens) return null;
  const left = me.unlocksLeft;
  return left === null || left === undefined || left >= me.credits ? null : left;
}

/** "25 unlocks left today", near the balance and on the record's unlock line. Null when the limit doesn't bind. */
export function unlocksLeftWords(me: Pick<Me, "credits" | "unlocksLeft"> & Partial<Pick<Me, "openAll" | "proOpens">>): string | null {
  const left = unlocksLeft(me);
  if (left === null) return null;
  return left === 0 ? "No unlocks left today" : `${left} ${left === 1 ? "unlock" : "unlocks"} left today`;
}

/**
 * A locked company with nothing on file (CompanyRec.empty, lib/emptyRow.ts) opens for 0 credits on every plan, and takes no
 * free company, trial open or unlock of the day. The helpers below take the company where the page knows it.
 */
export type MaybeEmpty = { empty?: boolean } | null | undefined;

/**
 * The free company of the day can be used now: one is left today (Me.freeCompany) and the day's
 * unlock limit still has room for a company (it counts as COMPANY_PRICE, like a paid one). At the
 * limit, every unlock button says "Unlocks again tomorrow", this one too.
 */
export function freeCompanyNow(me: Pick<Me, "freeCompany" | "unlocksLeft"> & Partial<Pick<Me, "proOpens">>, c?: MaybeEmpty): boolean {
  if (c?.empty) return true;
  // The trial: its opens have their own daily count (TRIAL_OPENS_DAILY), outside the day's unlock limit.
  if (me.proOpens) return me.proOpens.left > 0;
  return !!me.freeCompany && (me.unlocksLeft ?? Infinity) >= COMPANY_PRICE;
}
/**
 * Today's unlocks are used up for a company: its button says "Unlocks again tomorrow" and spends
 * nothing. Never while a free open on Pro is left (those don't count toward the limit).
 */
export function companyLater(me: Pick<Me, "freeCompany" | "unlocksLeft" | "credits"> & Partial<Pick<Me, "proOpens">>, c?: MaybeEmpty): boolean {
  if (c?.empty) return false;
  if (me.proOpens && me.proOpens.left > 0) return false;
  return (me.unlocksLeft ?? Infinity) < COMPANY_PRICE && (me.credits >= COMPANY_PRICE || (!!me.freeCompany && !me.proOpens));
}
/** The unlock button's words while the free company of the day is left. */
export const UNLOCK_FREE = "Unlock free · 1 left today";
/** The same, said once near the balance and on Get started. */
export const FREE_COMPANY_TODAY = "1 free company today";
/** The unlock button's words while a free open is left: the trial's price and its day's allowance, else the free company of the day. */
export const unlockFreeWords = (me: Partial<Pick<Me, "proOpens">>, c?: MaybeEmpty) => (c?.empty ? OPEN_EMPTY : me.proOpens ? `Open company · free in your trial · ${me.proOpens.left} left today` : UNLOCK_FREE);

/**
 * The trial's open button on a company it already names (stress test, Dec 21, 2026: "Unlock" read as if it showed who the
 * company is): it says what opening adds, in the page's own words. What is left of today's opens is the quiet line under it
 * (Dec 22, 2026: in the button it ran to the edges on a phone).
 */
export const TRIAL_OPEN = "See who decides";
export const trialLeftWords = (left: number) => `${left} ${left === 1 ? "company" : "companies"} left today`;

/** A short open button where space is tight (Every way in's side panel): "Open free" in the trial, its allowance said apart (planStateWords). */
export const OPEN_FREE_SHORT = "Open free";
/**
 * The member's plan, in one line beside the companies they can open (owner beta 2026-12-04): "Trial: 38 opens left today",
 * "Trial: today's 40 opens are used. More open tomorrow.", "Pro: every company is open", or the free plan's price and balance.
 */
export function planStateWords(me: Pick<Me, "credits" | "freeCompany" | "unlocksLeft"> & Partial<Pick<Me, "proOpens" | "openAll">>): string {
  if (me.openAll) return "Pro: every company is open";
  if (me.proOpens) return me.proOpens.left > 0 ? `Trial: ${me.proOpens.left} ${me.proOpens.left === 1 ? "open" : "opens"} left today` : `Trial: today's ${me.proOpens.of} opens are used. More open tomorrow.`;
  const bal = `You have ${creditN(Math.max(0, me.credits))}.`;
  return freeCompanyNow(me) ? `Free plan: 1 company opens free today. ${bal}` : `Free plan: a company opens for ${creditN(COMPANY_PRICE)}. ${bal}`;
}

/* ---------- the price at the action (trust audit, 2026-12-04) ---------- */

const creditN = (n: number) => `${n} ${n === 1 ? "credit" : "credits"}`;
/** The header pill: one label, the word credits next to the number. Never the day's companies beside it. */
export const creditsLabel = (credits: number) => creditN(Math.max(0, credits));
/**
 * The price of a paid fact at the action, and the balance it spends from: "1 credit a row · 24 left".
 * `n` is the price of one row. The balance is the member's own (Me.credits), the one the ledger adds up to.
 */
export const rowPriceWords = (me: Pick<Me, "credits">, n = 1) => `${creditN(n)} a row · ${Math.max(0, me.credits)} left`;
/**
 * The price of opening a company at the action, and the allowance it uses: "Free in your trial · 39 left today" while the
 * trial's opens are left, else "3 credits a row · 24 left".
 */
export function companyPriceWords(me: Pick<Me, "credits"> & Partial<Pick<Me, "proOpens">>): { cost: string; free: boolean } {
  if (me.proOpens && me.proOpens.left > 0) return { cost: `Free in your trial · ${me.proOpens.left} left today`, free: true };
  // The trial's companies for today are used: no price (the server would refuse it, nothing is spent).
  if (me.proOpens) return { cost: CAPPED_SHORT, free: false };
  return { cost: rowPriceWords(me, COMPANY_PRICE), free: false };
}
/**
 * The Tools panel's pill (owner, Dec 18, 2026: short cards): the price alone, one line, "1 credit a row", "3 credits a row",
 * "Free". The balance is said once above the list (toolsBalanceWords), never repeated in every pill.
 */
export const rowPriceShort = (n = 1) => `${creditN(n)} a row`;
export function companyPriceShort(me: Pick<Me, "credits"> & Partial<Pick<Me, "proOpens">>): { cost: string; free: boolean } {
  if (me.proOpens && me.proOpens.left > 0) return { cost: "Free", free: true };
  if (me.proOpens) return { cost: CAPPED_SHORT, free: false };
  return { cost: rowPriceShort(COMPANY_PRICE), free: false };
}
/** Above the Tools list, once: "113 credits left", and in the trial "39 free companies left today" with it. */
export function toolsBalanceWords(me: Pick<Me, "credits"> & Partial<Pick<Me, "proOpens">>): string[] {
  const bal = `${creditN(Math.max(0, me.credits))} left`;
  if (!me.proOpens) return [bal];
  return [me.proOpens.left > 0 ? `${me.proOpens.left} free ${me.proOpens.left === 1 ? "company" : "companies"} left today` : CAPPED_SHORT, bal];
}
/** Near the balance and on Get started: the trial's "39 of 40 companies left today", else the free company of the day. */
export const freeTodayWords = (me: Partial<Pick<Me, "proOpens">>) =>
  me.proOpens ? `${me.proOpens.left} of ${withCommas(me.proOpens.of)} companies left today` : FREE_COMPANY_TODAY;
/** The trial's companies are used for today: the line at a company's unlock (TRIAL_OPENS_USED). */
export const proOpensUsed = (me: Partial<Pick<Me, "proOpens">>, c?: MaybeEmpty) => !c?.empty && !!me.proOpens && trialCapped(me.proOpens.left);

/** Why a balance can't all be spent today, for the tooltips beside "25 unlocks left today". */
export const UNLOCKS_LEFT_TIP = "New accounts can unlock 25 facts on their first day, then up to 100 a day. Credits you don't spend stay yours.";

/**
 * Recently hired on a phone, folded to one line once it has done its job: "Finance hires ·
 * 6 mo · in my profile · no Sales yet". Its parts: who was hired, how recently, which
 * companies (`scope`, as the sentence names them), and "no Sales yet" while that switch is on.
 */
export function foldParts(o: { fns: string[]; within: number; scope: string; mine: string | null; notMine: boolean }): string[] {
  const who = !o.fns.length ? "Hires in any function" : o.fns.length <= 2 ? `${o.fns.join(" or ")} hires` : `Hires in ${o.fns.length} functions`;
  const when = o.within > 0 ? `${o.within} mo` : "any time";
  return [who, when, o.scope, ...(o.mine && o.notMine ? [`no ${o.mine} yet`] : [])];
}

/* ---------- one credits story per plan ---------- */

/** The member's plan as its rules read: Free, the trial, Pro, Close, or billing off (the exchange's own rules). */
export type PlanKind = "free" | "trial" | "pro" | "close" | "off";
export function planKind(me: Partial<Pick<Me, "plan" | "openAll" | "proOpens">>): PlanKind {
  const p = me.plan;
  if (!p) return me.openAll ? "pro" : me.proOpens ? "trial" : "off";
  if (p.name === "trial") return "trial";
  if (p.name === "pro") return p.tier === "close" ? "close" : "pro";
  return "free";
}
/** Pro or Close, paid: never shown Free or trial copy. */
export const onPaidPlan = (me: Partial<Pick<Me, "plan" | "openAll" | "proOpens">>) => ((k) => k === "pro" || k === "close")(planKind(me));
/**
 * Find's first-visit strip on what opening a company costs, one branch per plan (audit b10, c1): Pro and Ultra open
 * every company free, the trial opens free up to its daily cap, and only Free pays COMPANY_PRICE credits.
 */
export function findOpenWords(me: Partial<Pick<Me, "plan" | "openAll" | "proOpens">>): string {
  if (me.openAll || onPaidPlan(me)) return "Searching is free. Opening a company is free on your plan.";
  if (me.proOpens) return `Searching is free. Opening a company is free on your plan, up to ${me.proOpens.of} a day.`;
  return `Searching is free. Opening a company is ${COMPANY_PRICE} credits.`;
}

/**
 * What credits are for, on this member's plan only: "On Close everything is open. Credits are only for email and phone
 * numbers." on Close (and Pro), the trial's daily companies on the trial, earning and spending on Free.
 */
export function planRuleLine(me: Partial<Pick<Me, "plan" | "openAll" | "proOpens">> & Pick<Me, "earnCap">): string {
  const k = planKind(me);
  if (k === "close") return "On Ultra everything is open. Credits are only for email and phone numbers, where one is on file.";
  if (k === "pro") return "On Pro everything is open. Credits are only for email and phone numbers, where one is on file.";
  if (k === "trial") return `Your trial opens up to ${TRIAL_OPENS_DAILY} companies a day, each with everything on it. Credits are only for email and phone numbers, where one is on file.`;
  return `Add a fact you know and you earn a credit, up to ${me.earnCap} a day. Spend a credit to see one someone else added.`;
}

/** The trial's header pill: "40 companies left today · 12 credits". Null off the trial. */
export function trialPillWords(me: Partial<Pick<Me, "plan" | "openAll" | "proOpens">> & Pick<Me, "credits">): string | null {
  if (planKind(me) !== "trial" || !me.proOpens) return null;
  return `${me.proOpens.left} ${me.proOpens.left === 1 ? "company" : "companies"} left today · ${me.credits} ${me.credits === 1 ? "credit" : "credits"}`;
}

/** Free's banner on Home, with the member's own numbers: their credits and today's free first move. */
export function freeBannerWords(me: Partial<Pick<Me, "plan" | "openAll" | "proOpens">> & Pick<Me, "credits">, feature: string): string | null {
  if (planKind(me) !== "free") return null;
  const next = me.plan?.hadTrial ? "Upgrade to open everything." : "Start your trial to open everything.";
  return `You're on Free: ${me.credits} ${me.credits === 1 ? "credit" : "credits"}, and today's first move opens free. ${next}`;
}

/** One tile on Home's Free card: a big number and two or three words. `tip` says it in full (the tile's title). */
export type FreeTile = { key: "crystal" | "credits" | "earn"; n: number; label: string; tip: string };

/**
 * Home's Free card (app/post/ui3/HomeMoves.tsx FreeToday), bite-sized (owner, Dec 12, 2026): up to three tiles from the
 * member's own numbers only (today's free first move, their credits, what they can still earn today), one
 * line of what credits buy, and one button to the trial (or, after a trial, Pro). Null on every plan but Free: never on
 * the trial, Pro or Close.
 */
export function freeToday(me: Partial<Pick<Me, "plan" | "openAll" | "proOpens" | "crystal">> & Pick<Me, "credits" | "earned24h" | "earnCap">, feature: string): { tiles: FreeTile[]; buys: string; button: string; tip: string; plans: "trial" | "locked" } | null {
  if (planKind(me) !== "free") return null;
  const tiles: FreeTile[] = [];
  if (me.crystal === "one") tiles.push({ key: "crystal", n: 1, label: "free move today", tip: "Today's first move opens free, with all but rates, emails and phones." });
  else if (me.crystal === "used") tiles.push({ key: "crystal", n: 0, label: "free moves left today", tip: "Today's first move is open. Tomorrow's opens free too." });
  const n = Math.max(0, me.credits);
  tiles.push({ key: "credits", n, label: n === 1 ? "credit" : "credits", tip: `You have ${n} ${n === 1 ? "credit" : "credits"}.` });
  const left = Math.max(0, me.earnCap - me.earned24h);
  tiles.push(
    left > 0
      ? { key: "earn", n: left, label: "to earn today", tip: `Up to ${left} more ${left === 1 ? "credit" : "credits"} to earn today by adding what you know.` }
      : { key: "earn", n: 0, label: "left to earn today", tip: `Today's ${me.earnCap} credits are earned. Earning opens again tomorrow.` },
  );
  const trial = !me.plan?.hadTrial;
  return {
    tiles,
    buys: `A company opens for ${COMPANY_PRICE} credits, an email or phone for ${CONTACT_PRICE}.`,
    button: trial ? "Start your free trial" : "Open every company with Pro",
    tip: trial ? `The trial opens up to ${TRIAL_OPENS_DAILY} companies a day in full, free.` : "Pro opens every company. Only email and phone cost credits.",
    // The plans the button names (button audit #23): the trial, or Pro's "Every company open", never the More credits sheet.
    plans: trial ? "trial" : "locked",
  };
}

/**
 * What "Open all" costs this member, by the server's own rule (lib/table.ts, the unlock action): on the trial a company
 * it opens opens in full for 0 credits, up to the day's opens (Me.proOpens), with everything there but a person's email
 * and phone (CONTACT_PRICE each, as on Pro); with none left today it doesn't open at all ("blocked", TRIAL_OPENS_USED). Every
 * other plan: the plan's own count (Unlock.tsx planOf). `plan.company`: the request opens the company.
 */
export function openAllCost(plan: { items: FactRef[]; cost: number; company: boolean; empty?: boolean }, me: Partial<Pick<Me, "proOpens">>): { cost: number; blocked: boolean } {
  if (!me.proOpens || !plan.company || plan.empty) return { cost: plan.cost, blocked: false };
  if (me.proOpens.left <= 0) return { cost: plan.cost, blocked: true };
  return { cost: plan.items.filter((t) => t.entity === "contact" && isContactDetail(t.field)).length * CONTACT_PRICE, blocked: false };
}
