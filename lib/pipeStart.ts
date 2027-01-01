/**
 * How Pipeline and Money begin (owner, Dec 31, 2026). Each opens on a designed page, on every visit and every device, until the member
 * taps something on that page or has a deal, a client or a goal. Then it is the working page for good. What they have not done yet
 * stays as one designed action in its own place, until it is done once or put away. RN_PIPE_START: "1" is on for everyone, "owner"
 * for the owner's own account and the test members the owner made. Anything else is off. It is drawn on the look of Dec 28, 2026
 * (RN_BI), so it needs that one too.
 *
 * What is behind the member is kept in their own pipeline record (PipelineLog.begun): one way, never taken back by an Undo.
 * Closing the account deletes it with the rest.
 */
import type { PipelineEntry, PipelineLog, PipelineRec } from "./pipeline";

export const pipeStartEnv = (): "1" | "owner" | null => (process.env.RN_PIPE_START === "1" ? "1" : process.env.RN_PIPE_START === "owner" ? "owner" : null);
/** `owner`: lib/table.ts isOwner. `ownersTest`: a test member the owner made. */
export const pipeStartOn = (who: { owner: boolean; ownersTest: boolean }): boolean => ((v) => v === "1" || (v === "owner" && (who.owner || who.ownersTest)))(pipeStartEnv());

/** The designed actions on Deals, in the order a deal meets them. "first" is their first company. */
export const DEAL_ACTS = ["first", "note", "follow", "call", "proposal"] as const;
export type DealAct = (typeof DEAL_ACTS)[number];
/** Money's own, in the order it asks for them. */
export const MONEY_ACTS = ["client", "goal", "upload", "build"] as const;
export type MoneyAct = (typeof MONEY_ACTS)[number];
/** What a tap can put behind the member. "deals" and "money" are the two start pages. */
export const BEGUN_KEYS = ["deals", "money", ...DEAL_ACTS, ...MONEY_ACTS] as const;
export type BegunKey = (typeof BEGUN_KEYS)[number];
/** "fresh": their Pipeline began on the start page, so it opens on the board. `want`: what they tapped on Money's, which comes first after it. */
export type Begun = Partial<Record<BegunKey | "fresh", string>> & { want?: MoneyAct };
export const begunKey = (v: unknown): v is BegunKey => BEGUN_KEYS.includes(v as BegunKey);
export const moneyAct = (v: unknown): v is MoneyAct => MONEY_ACTS.includes(v as MoneyAct);

export interface StartView {
  /** Deals opens on its start page. */
  deals?: true;
  /** So does Money, while it has nobody and no goal. */
  money?: true;
  /** Their Pipeline began with this start page. */
  fresh?: true;
  /** The one designed action on Deals, and the deal it is about ("first" has none). */
  act?: { key: DealAct; id: string | null };
  /** Money's designed actions still ahead of them, the next one first. */
  ahead: MoneyAct[];
}

/** What a deal's own record says was done once. */
function doneBy(e: Pick<PipelineEntry, "dates" | "follow" | "stage">): BegunKey[] {
  const d = e.dates;
  const past = !!(d.proposal || d.won);
  return [
    "first",
    ...(d.sent || d.replied || d.meeting || past ? (["note"] as const) : []),
    ...(e.follow > 0 ? (["follow"] as const) : []),
    ...(past ? (["call", "money"] as const) : []),
    ...(d.won || (e.stage === "proposal" && e.follow > 0) ? (["proposal"] as const) : []),
  ];
}

/** After a tap: what is behind the member now. `had`: they had a deal before it. */
export function keepBegun(log: PipelineLog, had: boolean, at: string): void {
  if (!had && !log.entries.length) return;
  const b = (log.begun ??= {});
  if (!b.deals && !had) b.fresh ??= at;
  b.deals ??= at;
  for (const e of log.entries) for (const k of doneBy(e)) b[k] ??= at;
}
/** The member did it, tapped it, or put it away. */
export function passed(log: PipelineLog, key: BegunKey, at: string, want?: unknown): void {
  const b = (log.begun ??= {});
  // Past the start page with no deal yet: the page they come to is their first.
  if (key === "deals" && !b.deals && !log.entries.length) b.fresh ??= at;
  if (key === "money" && !b.money && moneyAct(want)) b.want = want;
  b[key] ??= at;
}

/** What the page shows. `money`: they have a Money record of their own, whatever is in it now. */
export function startOf(log: PipelineLog | undefined, deals: readonly PipelineRec[], today: string, money: boolean): StartView {
  const { want, ...b } = log?.begun ?? {};
  const did = new Set<string>([...Object.keys(b), ...(log?.entries ?? []).flatMap(doneBy)]);
  const start = !b.deals && !log?.entries.length;
  const act = start ? undefined : actOf(deals, did, today);
  const ahead = MONEY_ACTS.filter((k) => !did.has(k));
  return {
    ...(start ? { deals: true as const } : {}),
    ...(!money && !did.has("money") ? { money: true as const } : {}),
    ...(b.fresh ? { fresh: true as const } : {}),
    ...(act ? { act } : {}),
    ahead: want && ahead.includes(want) ? [want, ...ahead.filter((k) => k !== want)] : ahead,
  };
}
/** The next one alone, about the deal it is truest of. */
function actOf(deals: readonly PipelineRec[], did: ReadonlySet<string>, today: string): StartView["act"] {
  if (!deals.length) return did.has("first") ? undefined : { key: "first", id: null };
  const by = (f: (r: PipelineRec) => boolean, at: (r: PipelineRec) => string) => deals.filter((r) => r.name && f(r)).sort((x, y) => at(x).localeCompare(at(y)) || x.id.localeCompare(y.id));
  const next: Record<Exclude<DealAct, "first">, () => PipelineRec | undefined> = {
    // The newest target: the company they just added.
    note: () => by((r) => r.stage === "reach" && !r.intro, (r) => r.createdAt).pop(),
    follow: () => by((r) => r.stage === "sent" && r.intro?.status !== "asked" && !!r.due && r.due <= today, (r) => r.due!)[0],
    call: () => by((r) => r.stage === "meeting" && (callDay(r) ?? "") >= today, (r) => callDay(r)!)[0],
    proposal: () => by((r) => r.stage === "proposal" && !!r.due && r.due <= today, (r) => r.due!)[0],
  };
  for (const key of DEAL_ACTS) {
    const r = key === "first" || did.has(key) ? undefined : next[key]();
    if (r) return { key, id: r.id };
  }
}
/** The day of the call ahead: the one the member set, else their calendar's. */
export const callDay = (r: Pick<PipelineRec, "meet" | "booked">): string | null => r.meet?.day ?? r.booked ?? null;
