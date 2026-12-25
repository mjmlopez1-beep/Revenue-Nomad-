/**
 * Merlin's drafting on Merlin's server, in two measures.
 *
 * What members see: new proposals, counted.
 *  - Close (lib/billing/rules.ts canClose, everyone while billing is off) includes CLOSE_PROPOSALS new
 *    proposals a UTC calendar month, starting again on the 1st. An active trial gets TRIAL_PROPOSALS in all.
 *  - A proposal pack adds PACK_PROPOSALS (PRICES.aiPack, once per payment reference). It is used after the
 *    month's allowance and never expires.
 *  - What counts: a NEW proposal Merlin drafts (lib/proposals/draft.ts, the quick start's call reading in
 *    quick.ts, p3's outline from a call), and a new proposal saved through the connector
 *    (create_or_update_proposal, draft_proposal_from_call). A proposal counts once, by its id, however
 *    often its draft is written again. A draft that fails doesn't count.
 *  - Edits, revisions and changes don't count. A quiet cap stops abuse: CHANGES_PER_PROPOSAL changes by
 *    Merlin on one proposal.
 *
 * What members never see: the hidden safety cap, in what calls cost: each call's usage.input_tokens at
 * USD_PER_M_IN and usage.output_tokens at USD_PER_M_OUT, from the API's own answer, kept in
 * micro-dollars (whole numbers). Every use of Merlin's drafting (proposals, changes, call reading,
 * messages, Evidence Bank, onboarding, workflows) is charged to it. MONTH_BUDGET_MICROS a month
 * (TRIAL_BUDGET_MICROS in all for a trial), plus PACK_MICROS for each pack. A call is allowed while any is
 * left. Charged only after a successful call. Its refusal (usedUpWords) names no number and no percentage.
 *
 * Reading an SOW in Money (lib/moneySow/read.ts) is on neither measure: it has its own monthly number (lib/moneySow/reads.ts)
 * and uses none of a member's drafting. Its cost is only kept here, for Health.
 *
 * Pilot metrics' Health sums the month in counts and dollars for the owner (aiUsageTotals).
 * The connector's kit (get_proposal_kit) runs in the member's own assistant: never metered here.
 *
 * State.aiUsage[memberId]. Theirs alone: never in another member's view or the export.
 */
import type { State } from "../table";
import { planOf } from "../plan";
import { CLOSE_PROPOSALS, PACK_BUTTON, PACK_PROPOSALS, PRICES, TRIAL_PROPOSALS, canClose } from "../billing/rules";

/** Dollars per million tokens: what a call is charged at. */
export const USD_PER_M_IN = 4;
export const USD_PER_M_OUT = 20;
/** The hidden safety cap a UTC month, and an active trial's in total. Never shown to members. */
export const MONTH_BUDGET_MICROS = 25_000_000;
export const TRIAL_BUDGET_MICROS = 8_000_000;
/** What one proposal pack adds to the hidden cap. */
export const PACK_MICROS = 5_000_000;
export const PACK_PRICE_USD = PRICES.aiPack;
/** Merlin's changes to one proposal, at most. */
export const CHANGES_PER_PROPOSAL = 30;
/** Where the pack's checkout starts (app/api/billing/ai-pack). */
export const AI_PACK_ROUTE = "/api/billing/ai-pack";
/** Where the used-up words' button goes: Settings, Plan. */
export const AI_PACK_LINK = "/?p=billing&plans=1&from=ai-pack";
export { PACK_BUTTON };
/** A member's log keeps this many calls (newest last). */
export const LOG_KEEP = 200;
/** Proposal ids kept as counted (newest last). */
const COUNTED_KEEP = 2000;

/** What going over one won proposal took (p3/secondLook.ts). Numbers only: never the member, the client or a word of it. */
export interface ReadRun {
  /** Lines it was asked about. */
  lines: number;
  secs: number;
  /** Lines marked as the old client's, lines with words to blank, and lines without an answer that can be used. */
  theirs: number;
  blank: number;
  unread: number;
}
export interface AiUsageLog {
  /** Set on a won proposal read for a template: that is no draft. */
  read?: ReadRun;
  at: string;
  inTok: number;
  outTok: number;
  micros: number;
  /** One SOW read in Money (lib/moneySow/read.ts): not drafting, and never charged to the cap. */
  sow?: SowRun;
}
/** What reading one SOW took. Numbers only: never the client, the member or a word of the file. */
export interface SowRun {
  /** Letters in the file. */
  letters: number;
  secs: number;
  /** Values shown as read, values asked about, and values the check didn't find in the file. */
  stated: number;
  asked: number;
  refused: number;
}
/** State.aiUsage[memberId]. Numbers only, never a word of a call. */
export interface AiUsageRec {
  /** The UTC month ("YYYY-MM") usedMicros and propUsed count. A new month starts them again at 0. */
  month: string;
  usedMicros: number;
  /** The hidden cap's share from packs. Never expires. */
  packMicros: number;
  log: AiUsageLog[];
  /** An active trial's use of the hidden cap, in total. */
  trialMicros?: number;
  /** Packs granted, by payment reference, so a payment grants once. */
  packs?: { ref: string; micros: number; at: string }[];
  /** Old notices (percentages), no longer shown. */
  alerts?: { month: string; fired: number[]; seen: number[] };
  /** New proposals counted this month (`month`). */
  propUsed?: number;
  /** New proposals counted in the trial. */
  propTrial?: number;
  /** Proposals left from packs. Unset on a record from before the count: every pack bought counts as PACK_PROPOSALS. */
  propPack?: number;
  /** The proposals counted, by id: one counts once. */
  counted?: string[];
  /** Merlin's changes, by proposal id. */
  changes?: Record<string, number>;
  /** Won proposals Anthropic may go over for a template (p3/secondReads.ts): when they said yes, and how many were read in `month`. */
  reads?: { agreedAt?: string; month?: string; n?: number };
}

export const monthOf = (ms: number) => new Date(ms).toISOString().slice(0, 7);
/** The day the month starts again: the 1st of next month (UTC), "YYYY-MM-DD". */
export function resetsOn(nowMs: number): string {
  const d = new Date(nowMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
}
/** "December 1". */
export const dayWords = (isoDay: string) => new Date(`${isoDay}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
/** A call's cost in micro-dollars, from the API's usage. */
export const microsOf = (inTok: number, outTok: number) => Math.max(0, Math.round(inTok * USD_PER_M_IN + outTok * USD_PER_M_OUT));

/** The hidden cap's refusal: no number, no percentage. */
export const usedUpWords = (nowMs: number, trial = false) =>
  trial
    ? `Merlin has done a lot of drafting for you in your trial. Add ${PACK_PROPOSALS} proposals for $${PACK_PRICE_USD} to keep going.`
    : `Merlin has done a lot of drafting for you this month. More opens on ${dayWords(resetsOn(nowMs))}.`;
/** No new proposals left: the month's (or the trial's) and the packs' are used. */
export const proposalsUsedUpWords = (nowMs: number, trial = false) =>
  trial
    ? `You've used your trial's ${TRIAL_PROPOSALS} proposals. Add ${PACK_PROPOSALS} more for $${PACK_PRICE_USD}.`
    : `You've used this month's ${CLOSE_PROPOSALS} proposals. Add ${PACK_PROPOSALS} more for $${PACK_PRICE_USD}, or more open on ${dayWords(resetsOn(nowMs))}.`;
/** The quiet cap on changes to one proposal. */
export const CHANGES_CAPPED = "Merlin has made a lot of changes to this proposal. Edit it by hand from here, or start a new one.";

const recOf = (s: Pick<State, "aiUsage">, memberId: string): AiUsageRec | null => s.aiUsage?.[memberId] ?? null;

/** Proposals left from packs: a record from before the count has PACK_PROPOSALS for each pack bought. */
const propPackOf = (rec: AiUsageRec | null): number => {
  if (!rec) return 0;
  if (typeof rec.propPack === "number") return Math.max(0, rec.propPack);
  const bought = rec.packs?.length ?? 0;
  return (bought || (rec.packMicros > 0 ? 1 : 0)) * PACK_PROPOSALS;
};

/** The record to change, made or brought to this month. Inside a mutate. */
export function recToChange(s: State, memberId: string, nowMs: number): AiUsageRec {
  const rec = recOf(s, memberId) ?? { month: monthOf(nowMs), usedMicros: 0, packMicros: 0, log: [] };
  rec.propPack = propPackOf(rec);
  if (rec.month !== monthOf(nowMs)) {
    rec.month = monthOf(nowMs);
    rec.usedMicros = 0;
    rec.propUsed = 0;
  }
  rec.log ??= [];
  (s.aiUsage ??= {})[memberId] = rec;
  return rec;
}

const isTrial = (s: Pick<State, "billing">, memberId: string, nowMs: number) => planOf(s.billing?.members[memberId], nowMs) === "trial";

/* ---------- the hidden safety cap ---------- */

export interface AiBudget {
  trial: boolean;
  /** The month's (or the trial's) budget, and what of it is used. */
  budget: number;
  used: number;
  pack: number;
  /** A call may start: something of the budget or the pack is left. */
  open: boolean;
}

export function budgetOf(s: Pick<State, "aiUsage" | "billing">, memberId: string, nowMs = Date.now()): AiBudget {
  const rec = recOf(s, memberId);
  const trial = isTrial(s, memberId, nowMs);
  const budget = trial ? TRIAL_BUDGET_MICROS : MONTH_BUDGET_MICROS;
  const used = trial ? (rec?.trialMicros ?? 0) : rec && rec.month === monthOf(nowMs) ? rec.usedMicros : 0;
  const pack = Math.max(0, rec?.packMicros ?? 0);
  return { trial, budget, used, pack, open: used < budget || pack > 0 };
}

/** The used share of the hidden cap, in whole percent (the owner's Health only). */
export const pctOf = (b: AiBudget) => (b.budget > 0 ? Math.floor((b.used / b.budget) * 100) : 0);

/**
 * Charges a successful call to the hidden cap: the budget first, then the pack. What neither covers
 * stays on the budget's side. An SOW's reading is only written down: it has a limit of its own. Inside a mutate.
 */
export function chargeIn(s: State, memberId: string, nowMs: number, usage: { inTok: number; outTok: number; sow?: SowRun }): AiUsageLog {
  const before = budgetOf(s, memberId, nowMs);
  const rec = recToChange(s, memberId, nowMs);
  const inTok = Math.max(0, Math.round(Number(usage.inTok) || 0));
  const outTok = Math.max(0, Math.round(Number(usage.outTok) || 0));
  const micros = microsOf(inTok, outTok);
  if (!usage.sow) {
    const roomInBudget = Math.max(0, before.budget - before.used);
    const fromPack = Math.min(Math.max(0, micros - roomInBudget), before.pack);
    const onBudget = micros - fromPack;
    if (before.trial) rec.trialMicros = (rec.trialMicros ?? 0) + onBudget;
    else rec.usedMicros += onBudget;
    rec.packMicros = Math.max(0, rec.packMicros - fromPack);
  }
  const entry: AiUsageLog = { at: new Date(nowMs).toISOString(), inTok, outTok, micros, ...(usage.sow ? { sow: usage.sow } : {}) };
  rec.log.push(entry);
  if (rec.log.length > LOG_KEEP) rec.log.splice(0, rec.log.length - LOG_KEEP);
  return entry;
}

/** Old percentage notices: closing one marks every one seen. Inside a mutate. Kept for old records. */
export function noticeSeenIn(s: State, memberId: string): void {
  const rec = recOf(s, memberId);
  if (!rec?.alerts) return;
  rec.alerts.seen = [...new Set([...rec.alerts.seen, ...rec.alerts.fired])];
}

/* ---------- new proposals, counted ---------- */

export interface ProposalCount {
  trial: boolean;
  /** What the month (or the trial) includes: CLOSE_PROPOSALS, or TRIAL_PROPOSALS. */
  of: number;
  /** Left of those. */
  left: number;
  /** Left from packs. */
  pack: number;
  /** The day the month's start again ("YYYY-MM-DD"), or null on a trial. */
  resetsOn: string | null;
}

export function proposalCountOf(s: Pick<State, "aiUsage" | "billing">, memberId: string, nowMs = Date.now()): ProposalCount {
  const rec = recOf(s, memberId);
  const trial = isTrial(s, memberId, nowMs);
  const of = trial ? TRIAL_PROPOSALS : CLOSE_PROPOSALS;
  const used = trial ? (rec?.propTrial ?? 0) : rec && rec.month === monthOf(nowMs) ? (rec.propUsed ?? 0) : 0;
  return { trial, of, left: Math.max(0, of - used), pack: propPackOf(rec), resetsOn: trial ? null : resetsOn(nowMs) };
}

/** This proposal was counted already (it counts once). */
export const isCounted = (s: Pick<State, "aiUsage">, memberId: string, proposalId: string | null | undefined): boolean => !!proposalId && !!recOf(s, memberId)?.counted?.includes(proposalId);

/**
 * May Merlin start a new proposal for this member now? Null when it may (or `proposalId` was counted
 * already, or the member isn't on Close: the plan gate says that), else the words to say.
 */
export function newProposalGate(s: Pick<State, "aiUsage" | "billing">, memberId: string, nowMs = Date.now(), proposalId?: string | null): string | null {
  if (!canClose(s.billing?.members[memberId], nowMs)) return null;
  if (isCounted(s, memberId, proposalId)) return null;
  const c = proposalCountOf(s, memberId, nowMs);
  return c.left + c.pack > 0 ? null : proposalsUsedUpWords(nowMs, c.trial);
}

/**
 * Counts a new proposal: the month's (or the trial's) first, then a pack. Once per proposal id: false when
 * it was counted already. Inside a mutate.
 */
export function countProposalIn(s: State, memberId: string, proposalId: string, nowMs = Date.now()): boolean {
  if (!proposalId || isCounted(s, memberId, proposalId)) return false;
  const c = proposalCountOf(s, memberId, nowMs);
  const rec = recToChange(s, memberId, nowMs);
  if (c.left > 0 || c.pack <= 0) {
    if (c.trial) rec.propTrial = (rec.propTrial ?? 0) + 1;
    else rec.propUsed = (rec.propUsed ?? 0) + 1;
  } else rec.propPack = Math.max(0, propPackOf(rec) - 1);
  (rec.counted ??= []).push(proposalId);
  if (rec.counted.length > COUNTED_KEEP) rec.counted.splice(0, rec.counted.length - COUNTED_KEEP);
  return true;
}

/** countProposalIn in its own write. */
export async function countProposal(memberId: string, proposalId: string, nowMs = Date.now()): Promise<boolean> {
  const { tableInternals: T } = await import("../table");
  return T.mutate((s) => countProposalIn(s, memberId, proposalId, nowMs));
}

/** Merlin may change this proposal again: null, else the words (CHANGES_PER_PROPOSAL reached). */
export function changeGate(s: Pick<State, "aiUsage">, memberId: string, proposalId: string): string | null {
  return (recOf(s, memberId)?.changes?.[proposalId] ?? 0) >= CHANGES_PER_PROPOSAL ? CHANGES_CAPPED : null;
}
/** One change by Merlin to a proposal. Inside a mutate. */
export function countChangeIn(s: State, memberId: string, proposalId: string, nowMs = Date.now()): number {
  const rec = recToChange(s, memberId, nowMs);
  const ch = (rec.changes ??= {});
  ch[proposalId] = (ch[proposalId] ?? 0) + 1;
  return ch[proposalId];
}

/** "4 of 15 proposals left this month and 10 from packs." Pure. */
export function proposalsLine(c: ProposalCount): string {
  const packs = c.pack > 0 ? ` and ${c.pack} from packs` : "";
  return c.trial ? `${c.left} of ${c.of} proposals left in your trial${packs}.` : `${c.left} of ${c.of} proposals left this month${packs}.`;
}

/** Settings, Plan's meter and the proposals page: a count of new proposals. Never dollars or percentages. */
export interface AiMeter {
  trial: boolean;
  /** CLOSE_PROPOSALS a month, or TRIAL_PROPOSALS for the trial. */
  of: number;
  left: number;
  /** Left from packs. */
  pack: number;
  /** The day the month's start again ("YYYY-MM-DD"), or null on a trial. */
  resetsOn: string | null;
  /** None left: the used-up words, with the pack. */
  usedUp: boolean;
  /** The pack can be added: on Close and the trial (canClose). */
  canAddPack: boolean;
  /** "N of 15 proposals left this month", or the used-up words. */
  line: string;
}

export function aiMeter(s: Pick<State, "aiUsage" | "billing">, memberId: string, nowMs = Date.now()): AiMeter {
  const c = proposalCountOf(s, memberId, nowMs);
  const usedUp = c.left + c.pack <= 0;
  return {
    trial: c.trial,
    of: c.of,
    left: c.left,
    pack: c.pack,
    resetsOn: c.resetsOn,
    usedUp,
    canAddPack: canClose(s.billing?.members[memberId], nowMs),
    line: usedUp ? proposalsUsedUpWords(nowMs, c.trial) : proposalsLine(c),
  };
}

/* ---------- packs ---------- */

/**
 * Adds a proposal pack: PACK_PROPOSALS new proposals and `micros` of the hidden cap, both never expiring.
 * Once per `ref` (the Stripe payment id): the same ref again changes nothing. `granted` is false for a
 * ref already granted.
 */
export async function grantAiPack(memberKey: string, micros: number = PACK_MICROS, ref: string, nowMs = Date.now()): Promise<{ granted: boolean }> {
  checkGrant(memberKey, micros, ref);
  // Loaded here, so the rest of this file stays pure (lib/health.ts and lib/table.ts read it).
  const { tableInternals: T } = await import("../table");
  return T.mutate((s) => ({ granted: grantAiPackIn(s, memberKey, micros, ref, nowMs) }));
}

function checkGrant(memberKey: string, micros: number, ref: string): void {
  if (!String(memberKey ?? "").trim() || !String(ref ?? "").trim()) throw new Error("grantAiPack needs the member and the payment reference");
  if (!Number.isInteger(micros) || micros <= 0 || micros > 1_000_000_000) throw new Error("grantAiPack needs a whole number of micro-dollars");
}

/**
 * grantAiPack inside a mutate already running (the billing webhook: lib/billing/aiPack.ts
 * onAiPackPaid). True when it granted; false for a ref already granted.
 */
export function grantAiPackIn(s: State, memberKey: string, micros: number, ref: string, nowMs = Date.now()): boolean {
  checkGrant(memberKey, micros, ref);
  const key = memberKey.trim();
  const r = ref.trim();
  if (recOf(s, key)?.packs?.some((p) => p.ref === r)) return false;
  const rec = recToChange(s, key, nowMs);
  (rec.packs ??= []).push({ ref: r, micros, at: new Date(nowMs).toISOString() });
  rec.packMicros = Math.max(0, rec.packMicros) + micros;
  rec.propPack = propPackOf(rec) + PACK_PROPOSALS;
  return true;
}

/** Pilot metrics' Health, admin only: the month's Merlin calls in counts and dollars, never whose. */
export interface AiUsageTotals {
  month: string;
  calls: number;
  inTok: number;
  outTok: number;
  /** Estimated cost, micro-dollars. */
  micros: number;
  packsSold: number;
  /** Members past 50%, 90% and 100% of their hidden cap now. */
  past50: number;
  past90: number;
  past100: number;
  /** The SOWs read in Money, as Health says it. Absent: none this month. */
  sow?: { spent: string; each: string };
}

export function aiUsageTotals(s: Pick<State, "aiUsage" | "billing">, nowMs = Date.now()): AiUsageTotals {
  const month = monthOf(nowMs);
  const sows: AiUsageLog[] = [];
  const t: AiUsageTotals = { month, calls: 0, inTok: 0, outTok: 0, micros: 0, packsSold: 0, past50: 0, past90: 0, past100: 0 };
  for (const [id, rec] of Object.entries(s.aiUsage ?? {})) {
    for (const l of rec.log ?? []) {
      if (l.at.slice(0, 7) !== month) continue;
      t.calls += 1;
      t.inTok += l.inTok;
      t.outTok += l.outTok;
      t.micros += l.micros;
      if (l.sow) sows.push(l);
    }
    t.packsSold += (rec.packs ?? []).filter((p) => p.at.slice(0, 7) === month).length;
    const pct = pctOf(budgetOf(s, id, nowMs));
    if (pct >= 50) t.past50 += 1;
    if (pct >= 90) t.past90 += 1;
    if (pct >= 100) t.past100 += 1;
  }
  if (sows.length) t.sow = sowLines(sows);
  return t;
}

/** Health's two lines on reading SOWs: "14 this month, 2.8 cents each, $0.39", and what one of them took. */
function sowLines(runs: AiUsageLog[]): { spent: string; each: string } {
  const sum = (of: (l: AiUsageLog) => number) => runs.reduce((n, l) => n + of(l), 0);
  const micros = sum((l) => l.micros);
  const one = (of: (l: AiUsageLog) => number, digits = 0) => (sum(of) / runs.length).toLocaleString("en-US", { maximumFractionDigits: digits });
  return {
    spent: `${runs.length.toLocaleString("en-US")} this month, ${(micros / runs.length / 10_000).toFixed(1)} cents each, $${(micros / 1_000_000).toFixed(2)}`,
    each: `${one((l) => l.sow!.letters)} letters, ${one((l) => l.inTok)} tokens in, ${one((l) => l.outTok)} out, ${one((l) => l.sow!.secs, 1)} seconds. ${one((l) => l.sow!.stated, 1)} values stated, ${one((l) => l.sow!.asked, 1)} asked, ${one((l) => l.sow!.refused, 1)} not in the file.`,
  };
}
