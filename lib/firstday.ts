/**
 * The first day (owner, Dec 30, 2026): set-up's "Unlock company" step, then the first Home (app/post/ui3/firstday).
 * RN_FIRSTDAY: "1" is on for everyone, "owner" for the test members the owner made (and the owner, who only meets it by finishing
 * set-up again). Anything else is off, and set-up, the trial's start and Home are as they were.
 *
 * The order: the member finishes set-up (or puts its questions off, "Not now"), unlocks one company for the ordinary price, earns credits back with up to three
 * facts about their own client, and only then does the trial start. So everyone pays the same and sees what credits do.
 *
 *   new    set-up is theirs to do, and ends with the step
 *   step   set-up is done, the step is open. It closes by itself after STEP_HOURS: then the trial starts and Home is today's
 *   home   the step is done and it is still that day: the first Home. From the next day on, today's Home
 *
 * Pure: the page and the checks read it.
 */
export const firstdayEnv = (): "1" | "owner" | null => (process.env.RN_FIRSTDAY === "1" ? "1" : process.env.RN_FIRSTDAY === "owner" ? "owner" : null);

export interface FirstdayWho {
  /** lib/table.ts isOwner. */
  owner: boolean;
  /** A test member the owner made. */
  ownersTest: boolean;
}
export const firstdayOn = (who: FirstdayWho): boolean => ((v) => v === "1" || (v === "owner" && (who.owner || who.ownersTest)))(firstdayEnv());

/** Kept on the member's profile from the moment set-up is finished. */
export interface Firstday {
  /** Set-up finished. */
  at: string;
  /** The first companies (internal ids), best first, the same all day. */
  picks?: string[];
  /** The one "Unlock company" opened. */
  company?: string;
  /** The facts that earned at once (ledger refs). Only ever added to, so taking a fact back and typing it again earns nothing. */
  earned?: string[];
  /** The step is over: the trial may start and Home opens. */
  done?: string;
  /** The new Home's first card (RN_HOME4) was used or put away. */
  used?: string;
  /** Who its note is to (`co`: internal id): the one person Merlin names there until that note goes out or is put away (lib/company/records.ts). */
  to?: { co: string; name: string };
}

/** Hours the step waits for the member. */
export const STEP_HOURS = 24;
/** A member who finishes late in the evening keeps the first Home this long, past midnight. */
export const HOME_HOURS = 4;
/** Facts that earn at once on the first day, a member. */
export const FIRST_FACTS = 3;
/** How many companies the first Home has, and how many of them the step shows. */
export const FIRST_PICKS = 5;
export const STEP_PICKS = 3;

const H = 3_600_000;
export const stepOpen = (f: Firstday | undefined, nowMs: number): boolean => !!f && !f.done && nowMs - Date.parse(f.at) < STEP_HOURS * H;
/** The trial waits for the step, and for nothing else. */
export const holdsTrial = (f: Firstday | undefined, nowMs: number): boolean => !!firstdayEnv() && stepOpen(f, nowMs);

/** On Me. `day`: a moment as the member's local day. `stays`: the new Home (RN_HOME4) keeps the first card past that day, until it is used or put away. */
export function firstdayOf(on: boolean, p: { onboarded?: boolean; setupLater?: string; firstday?: Firstday }, nowMs: number, day: (ms: number) => string, stays = false): "new" | "step" | "home" | undefined {
  if (!on) return undefined;
  const f = p.firstday;
  // "Not now" on the questions: the step comes all the same (at the moment of it), then Home, and set-up is still there to finish.
  if (!p.onboarded || (p.setupLater && !f)) return "new";
  if (!f) return undefined;
  if (!f.done) return stepOpen(f, nowMs) ? "step" : undefined;
  const done = Date.parse(f.done);
  return day(done) === day(nowMs) || nowMs - done < HOME_HOURS * H || (stays && !f.used) ? "home" : undefined;
}

/** What the step asks about the member's own client, in order: the first three not on file. Each is a pick, one tap. */
export interface FactAsk {
  entity: "company" | "engagement";
  field: string;
  ask: string;
}
export const FACT_ASKS: readonly FactAsk[] = [
  { entity: "company", field: "dealSize", ask: "What's their typical deal size?" },
  { entity: "company", field: "salesCycle", ask: "How long does it take them to close a deal?" },
  { entity: "engagement", field: "sourced", ask: "How did they find you?" },
  { entity: "engagement", field: "reason", ask: "Why did they hire you?" },
  { entity: "company", field: "customerSize", ask: "How big are their customers?" },
  { entity: "company", field: "motion", ask: "How do they sell?" },
];
export const askFor = (entity: string, field: string): FactAsk | undefined => FACT_ASKS.find((x) => x.entity === entity && x.field === field);

/** Said when the page's companies are no longer the member's, so nothing is opened from it. */
export const FIRSTDAY_AGAIN = "Merlin has new companies for you. Try again.";
