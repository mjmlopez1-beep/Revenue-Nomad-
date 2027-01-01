/**
 * Money: the exact shape of everything kept, asked and answered (RN_MONEY=1, on top of RN_PIPE2).
 *
 *   MoneyBook     what one member's Money keeps (State.money[memberId]). Theirs alone: never another member's, never in admin,
 *                 an export, an email, Slack or the connector. Closing the account deletes it.
 *   MoneySource   what a page is worked out from, with nothing internal in it. It comes with every page.
 *   MoneyPage     GET /api/money: the whole of Money in one answer. The screens print it and work nothing out themselves.
 *   MoneyRequest  POST /api/money: one tap. MoneyAnswer comes back with the page as it is now, so a save needs no second read.
 *   SowDraft      a client read from an SOW, or sent by Claude or ChatGPT, waiting for "Looks right" (made by lib/moneySow/).
 *
 * Money is whole cents. A day is YYYY-MM-DD and a month YYYY-MM, on the member's own calendar. Every line a screen shows comes
 * ready in the answer (`title`, `line`, `label`, `words`, `amount`), or from a function in lib/moneyWords.ts. The sums are lib/money.ts.
 *
 * The two makers are pure, with no server in them, so the browser runs the very same code the server does:
 *
 *   lib/moneyPage.ts   moneyPage(source) -> MoneyPage
 *   lib/moneyBook.ts   applyMoney(source, op, { id, at }) -> { ok: true, source, say, id } or { ok: false, say, field }
 *
 * So a save shows at once: moneyPage(applyMoney(page.source, op)), then the server's own page takes its place, or the old one
 * comes back with the server's sentence. The same two make every preview ("After they leave", "If they say yes", "Next 12 months").
 *
 * Types only. Nothing here runs.
 */
import type { AfterTerm, GoalStep, MoneyDeal, MoneyHead, MoneyTerm, PayKind } from "./money";

export type { AfterTerm, GoalStep, MoneyDeal, MoneyHead, MoneyTerm, PayKind };

/* ---------- what is kept: State.money[memberId] ---------- */

/** How a client came in: typed by hand (a suggestion from Merlin too), an uploaded SOW, Claude or ChatGPT, or a deal that was won. */
export type ClientFrom = "typed" | "sow" | "app" | "won";

/** A project: "What do you want next?" Absent: a retainer. "nothing" shows no card. */
export type WantNext = "retainer" | "project" | "nothing";
/** One agreement, as kept. `unsure`: what the member answered "Not sure" to. Notice they are not sure of counts as none. */
export interface BookTerm extends MoneyTerm {
  unsure?: TermField[];
  want?: WantNext;
  /** A share of revenue or a bonus, on top of the fee or alone, in plain words, at most 120 letters. It counts only by `shareCents`, and then as forecast. */
  share?: string;
  /** hourly: the hours are the most there can be, not the usual ones. */
  hoursAre?: "most";
  /** "Anything else to remember?", at most 200 letters: one line on the client, counted nowhere. */
  note?: string;
  /** The deal it came with (PipelineEntry.id). It counts while that deal is won, and goes when the win is taken back. */
  deal?: string;
  /** A win exactly as the Pipeline has it, which nobody has looked at in Money yet: "Looks right", or any change to it, takes this off. */
  fresh?: true;
  /** Agreed and not signed: the times its month has passed so far. */
  moved?: number;
  /** Not signed, and the work had begun when that was said: its months stay where they are. */
  begun?: true;
  /** "They renewed": the day that was said. */
  told?: string;
  /**
   * Internal, all four: which signing of its deal it is (PipelineEntry.dates.won), what the deal itself said then, a print of the
   * paper it was read from, and that its signature was taken back: it counts nowhere from then on, also once that deal is gone.
   */
  won?: string;
  saw?: string;
  paper?: string;
  revoked?: true;
}
/** Time off agreed, not paid: from a month, to the last month of it. No `to`: until the member says work is back on. */
export interface Pause {
  from: string;
  to?: string;
  /** The member said work is back on, so nobody asks. */
  back?: true;
}
/** Someone who paid the member and is no client on the list. */
export interface Payer {
  id: string;
  name: string;
  site?: string;
  /** As a client's. It never leaves the server. */
  made?: string;
}
/**
 * What a client paid in a month, as the member's own Claude or ChatGPT sent it (lib/moneyHeard.ts). In no number until the member
 * uses it. `source`: where it came from, in the app's words. `row`: the client it is for, when the member picked one.
 */
export interface ToldAmount {
  id: string;
  at: string;
  app?: string;
  name: string;
  site?: string;
  row?: string;
  month: string;
  cents: number;
  source: string;
}
/** All that waits for one month of one row, as its cell shows it (lib/moneyHeard.ts cellOf). `sum`: the member matched it to a row that has an amount for that month, and this is both together. */
export type HeardCell = ToldAmount & { ids: string[]; sum?: number };
export interface BookClient {
  id: string;
  name: string;
  /** Internal ids: they never leave the server. */
  companyId?: string;
  /** The company the member's own tap here put on Merlin: theirs to open on any plan, and to name again when the name was wrong. */
  made?: string;
  seatId?: string;
  /** The deal it was won with (PipelineEntry.id). */
  dealId?: string;
  /** "norwooddental.com", for the logo. */
  site?: string;
  /** Empty: on the list, no pay yet ("Add pay"). Most have one; a retainer beside a one-time fee has two. */
  terms: BookTerm[];
  /** With no pay yet: the end, the notice and the start that were said already, for the form that asks for the pay. It goes once there is an agreement. */
  said?: Pick<TermInput, "start" | "until" | "notice">;
  /** Their last day of work, ahead or long past. Their agreements stay as they were, so "They are staying" puts back exactly what was there. */
  leaving?: string;
  /** Every pause, the ones behind us too: their months count nothing in the past either. */
  pauses?: Pause[];
  from: ClientFrom;
  /** Kept from a file in the member's Google Drive (lib/gdrive): never named to the rest of Merlin, whatever is changed on it later. */
  drive?: true;
  /** When it was added, and last changed (ISO). */
  at: string;
  changed?: string;
}
export interface MoneyBook {
  clients: BookClient[];
  /** The first day something was kept here. Deals won and over long before it are history, not clients. */
  since?: string;
  goal?: GoalStep[];
  /** Read from a file or sent by an app, not checked yet. Dropped after 14 days. */
  drafts?: SowDraft[];
  /** The one time the member agreed to have their SOWs' words read by Anthropic (ISO). */
  agreedAt?: string;
  /** SOWs read this month. */
  sowReads?: { month: string; n: number };
  /** "Pick a day": a move's id, and the day it comes back. */
  later?: Record<string, string>;
  /** Suggestions the member said are not clients: a seat's Suggestion.id, or a deal with the signing that was meant ("<deal>|<when>"), so a new win counts again. */
  not?: string[];
  /** Deals still open, as they were agreed here ("said yes, not signed", "It's extra work"). What is typed in Money never goes on the deal itself. */
  agreed?: Record<string, Agreed>;
  /** Open deals the member took out of Money (PipelineEntry.id). The deal itself stays as it is in Pipeline. */
  hide?: string[];
  /** What they earned in a year beside the clients on file, by the year: "Other income". Cents. */
  before?: Record<string, number>;
  /** Earned, typed by the member over what the agreement says: "<row>|2026-03" and cents (0 counts). Row: BookClient.id, Payer.id or "other". */
  got?: Record<string, number>;
  /** Who paid this year and is no client: a row on Earned, and in nothing else. */
  payers?: Payer[];
  /** Amounts for Earned from Claude or ChatGPT, not used yet. Dropped after 14 days. */
  heard?: ToldAmount[];
  /** The last taps, for Undo (10 minutes each) and so a tap sent twice is done once. Never shown. */
  taps?: MoneyTap[];
  /** The keys of a day's taps, with no words in them: a request that comes again later is still one. Newest last. */
  keys?: { k: string; at: string; id?: string; drive?: true }[];
}
/** What was agreed about an open deal in Money. `saw`: what the deal itself said then, so what is typed on it later wins. */
export interface Agreed {
  /** Work on top of what this client pays already, not in place of it. */
  extra?: true;
  term?: TermInput;
  saw?: string;
  /** Agreed since a part of a month pays by its days (MoneyTerm.byDays). What was agreed before keeps its full months. */
  days?: true;
}
export interface MoneyTap {
  /** The request's own `key`, when it had one. */
  key?: string;
  id: string;
  at: string;
  say: string;
  /** The parts of the book the tap changed, as they were before it (JSON). Absent: nothing to undo. */
  prev?: string;
  /** What the tap made or changed. */
  made?: string;
  /** Taken back already: asked again, the answer is the same. */
  undone?: true;
  /** About a draft from a file in Google Drive: it goes when Drive is disconnected. */
  drive?: true;
}

/* ---------- one agreement, as a form sends it ---------- */

export type TermField = "kind" | "amount" | "hours" | "minHours" | "every" | "start" | "until" | "months" | "then" | "renewMonths" | "notice" | "early" | "next" | "steps" | "signed" | "unsigned" | "want" | "share" | "shareAbout" | "payments" | "optOut" | "hoursAre" | "hoursPer" | "first" | "cut" | "note";

/**
 * What the member typed or tapped. Send only the parts that were touched: a part left out stays as it is, null clears it. So two
 * tabs on the same client never undo each other. Amounts are dollars, as typed: "$8,500", "8500", "8.5k", 8500.
 */
export interface TermInput {
  kind?: PayKind;
  /** retainer: each billing cycle. project: the whole project. hourly: one hour. */
  amount?: string | number;
  /** hourly: hours in a usual month, and the fewest they pay for. "unsure": not known yet, so they count nothing until they are. */
  hours?: string | number | null;
  minHours?: string | number | null;
  /** hourly: the most there can be ("most"), or the usual ones. Null: usual. */
  hoursAre?: "usual" | "most" | null;
  /** hourly: a month, a week or the whole job. "day": the price is for a day, and `hours` are the days a month. Null: a month. */
  hoursPer?: "month" | "week" | "job" | "day" | null;
  /** retainer: months in a billing cycle. */
  every?: 1 | 3 | 6 | 12 | null;
  /** The first day of work, or its month ("2027-02" is the 1st). Null: before this month. */
  start?: string | null;
  /** "Locked in until when?" A day. Null: month to month. A project: the day it ends. */
  until?: string | null;
  /** "How long?" in months from `start`, in place of `until`: 3, 6 or 12, or as typed: "1 year". Null: Ongoing. */
  months?: string | number | null;
  /** "What happens after March 31?" */
  then?: AfterTerm | null;
  /** "Renews for how long?" in months, or as typed. */
  renewMonths?: string | number | null;
  /** "How much notice to opt out?" in days, any number, or as typed: "2 weeks". 0: None. "unsure": Not sure, which counts as none. */
  notice?: string | number | null;
  /** "Can Coppervale leave before March 31?" No: null. Yes, with notice: the days, or as typed. "unsure": Not sure, which counts as leaving any day, so nothing locked is called committed. */
  early?: string | number | null;
  /** Month to month: the day the next month starts. */
  next?: string | null;
  /** "+ Price changes later": from a month (or a day), what a cycle pays. A month off is 0. */
  steps?: { from: string; amount: string | number }[] | null;
  signed?: string | null;
  /** "Said yes, not signed": all of it stays a forecast. */
  unsigned?: boolean;
  /** A project: "What do you want next?" */
  want?: WantNext;
  /** "Anything on top of the fee?" A share of revenue or a bonus, in their own words. With an amount of 0 it is all they pay. Null clears it. */
  share?: string | null;
  /** "About how much a month?" Forecast only. */
  shareAbout?: string | number | null;
  /** A project: "When do they pay?" On set dates: each day and its amount, and one left blank is the rest. Null: at the end. */
  payments?: "end" | "start" | "half" | { on: string; amount?: string | number | null }[] | null;
  /** The one day they may opt out by, inside a locked time. */
  optOut?: string | null;
  /** Another first payment. `full`: the day the full months start, when it pays for a part of one before them. */
  first?: { amount: string | number; full?: string | null } | null;
  /** They may cut the hours, with this notice, in days or as typed. */
  cut?: string | number | null;
  /** "Anything else to remember?" */
  note?: string | null;
}

/* ---------- what a page is worked out from ---------- */

/** A client as the browser has it: nothing internal, and its company by public id. */
export interface SourceClient extends Omit<BookClient, "companyId" | "seatId" | "made"> {
  /** The company's public id on Merlin, for its page and logo. */
  company?: string;
}
/** A deal at Proposal, from the member's pipeline: a proposal out, or a yes that is not signed. `cents` 0: no price yet. */
export interface SourceDeal extends MoneyDeal {
  company?: string;
  site?: string;
  /** The day they said yes. */
  saidYes?: string;
  /** No start month yet: it is counted nowhere until it has one, and asked for ("Add a start month"). `start` is this month then. */
  noStart?: true;
  /** The client on the list at the same company. `replaces` is the same client, when the deal would take the place of what they pay. */
  client?: string;
  /** The member said it is on top of what this client pays. */
  extra?: true;
  /** Won already, and something is missing before it can count as signed: its price, the month work starts, or a project's last day. */
  won?: true;
  /** Everything that was said about it so far in Money, as the form sends it. */
  term?: TermInput;
  /** What the deal itself says beside its price, start and length (lib/dealMore.ts), the same way. */
  says?: TermInput;
  /** Only inside a tap: the agreement on file it was signed as (its SOW was kept before the deal was moved). Such a deal is on no page: that work is no proposal any more. */
  own?: string;
}
export interface MoneySource {
  /** The member's own day. */
  today: string;
  clients: SourceClient[];
  deals: SourceDeal[];
  /** Open deals taken out of Money, whatever their stage, and the proposals among them, as they would count. */
  hide?: string[];
  hidden?: SourceDeal[];
  /** MoneyBook.before. */
  before?: Record<string, number>;
  /** MoneyBook.got and MoneyBook.payers. */
  got?: Record<string, number>;
  payers?: Payer[];
  /** Only with RN_MONEY_BUILD=1: MoneyBook.heard. */
  heard?: ToldAmount[];
  goal: GoalStep[];
  /** Clients with no pay yet that are not on the list: the member's own current seats, and won deals. */
  suggestions: Suggestion[];
  later: Record<string, string>;
  drafts: SowDraft[];
  /** Only with RN_MONEY_SOW=1. Made by lib/moneySow/reads.ts sowState. */
  sow?: SowState;
  /** Only with RN_MONEY_BUILD=1: "Build it with Claude or ChatGPT". */
  build?: true;
}

/* ---------- POST /api/money ---------- */

/**
 * On every request:
 *   key  a random id for this tap. A tap sent again with the same key (a double tap, a retry on a bad line) is done once, and
 *        gets the first answer again.
 *   dry  nothing is saved: the answer is the page as it would be. The browser can do the same by itself (applyMoney).
 */
export type MoneyRequest = { key?: string; dry?: true } & MoneyOp;

export type MoneyOp =
  /**
   * A client, with what they pay or without it yet. `company`: the public id, when it was picked from the list as they typed.
   * `suggestion`: tapped from page.needPay (their seat or won deal comes with it). Added before under that name: it is that
   * client again, never a second one (`id` in the answer is the one on file).
   *
   * A new agreement by the month takes the place of all they pay by the month, from the month it starts, on every way in
   * (addClient, addTerm, keepDraft, wonTerms). `extra`: "It's extra work", and both count. The words: `replaces` on ClientView,
   * DealView and Suggestion. A one-time project takes the place of nothing.
   */
  | { op: "addClient"; name?: string; site?: string; company?: string; suggestion?: string; term?: TermInput; extra?: boolean }
  /** Several at once by name, no pay yet: "Add another client, name or website". */
  | { op: "addClients"; clients: { name?: string; site?: string; company?: string; suggestion?: string }[] }
  /** Change an agreement: only the parts sent. `term` left out: the client's only one, or their first when they have none. */
  | { op: "setTerm"; client: string; term?: string; set: TermInput }
  /** Another agreement: in place of what they pay by the month, from the month it starts, or on top of it with `extra`. */
  | { op: "addTerm"; client: string; set: TermInput; extra?: boolean }
  | { op: "dropTerm"; client: string; term: string }
  /** "Change company", or its website alone. `company`: the public id of one that was picked. */
  | { op: "rename"; client: string; name?: string; site?: string; company?: string }
  /** Off the list, money and all. The answer has `undo`. */
  | { op: "removeClient"; client: string }
  /**
   * "They are leaving": their last day of work, any day at all: ahead, today, or one long past, also one before the day their pay
   * is committed to. What starts after it leaves every total at once. Said again, the day changes, for a client who is gone too.
   * Null: "They are staying", and what was there before is there again.
   */
  | { op: "leaving"; client: string; day: string | null }
  /** "Are you still working with Harrow Foods?" yes: month to month from here at today's price. No: it ended when the SOW said. */
  | { op: "still"; client: string; yes: boolean }
  /**
   * "They renewed": for this many months (null: month to month), from the day after the last term ended unless `start` says,
   * whatever day it is told. `amount`: at a new price. Someone who left or is leaving stays first. Said twice, it is one renewal.
   */
  | { op: "renewed"; client: string; months: string | number | null; amount?: string | number; start?: string; notice?: string | number; then?: AfterTerm; signed?: string }
  /** "New price", from a month. */
  | { op: "newPrice"; client: string; amount: string | number; from: string; term?: string }
  /**
   * "On pause" from a month to a month, both off. `to` null: not known yet. `was`: "Change the pause", by the first month of the
   * one that changes; without it this is one more. `from` null: "Work is back on".
   */
  | { op: "pause"; client: string; from: string | null; to?: string | null; was?: string }
  /** A month's goal, from a month. `steps`: "+ Raise the goal later in the year". */
  | { op: "setGoal"; amount: string | number; from?: string; steps?: { from: string; amount: string | number }[] }
  | { op: "clearGoal" }
  /**
   * "Looks right". `answers`: what was tapped or typed for each question (SowAsk.k). `set`, `name`, `site`: what was changed
   * under "Change something". One question still open: it is refused in words and the draft stays.
   */
  | { op: "keepDraft"; id: string; answers?: SowAnswers; set?: TermInput; name?: string; site?: string; extra?: boolean }
  | { op: "dropDraft"; id: string }
  /**
   * "Did Larkfield Energy sign?" The won deal becomes a client. `signed` false: said yes, not signed (all forecast). Asked again,
   * it changes that agreement. With no `term` it is "Looks right" on a win: what counts already stays. Signed stays signed: an
   * old page's "not signed" is refused in words. `extra`: on top of what they pay (false: in place of it after all).
   */
  | { op: "wonTerms"; deal: string; signed: boolean; term?: TermInput; extra?: boolean }
  /** "They signed" on a client: every agreement of theirs that waits for a signature has it. */
  | { op: "signed"; client: string }
  /** A proposal to a client they have: "It's extra work" (true), or in place of what they pay (false). The deal itself says nothing of it. */
  | { op: "dealExtra"; deal: string; extra: boolean }
  /**
   * "What will you ask for?" Nothing is sent. `choice` left out: the choices (lib/moneyPlan.ts works out the very same in the
   * browser); with it, the note too, and the card that asked for it is put away: it has done its work. `amount`: the member's own
   * price for that choice.
   */
  | { op: "renewalPlan"; client: string; choice?: PlanChoice; /** Null after a project: a retainer with no end. */ months?: string | number | null; hours?: string | number; amount?: string | number }
  /** "Pick a day" on a move: it comes back that day, or the day before the last one it is any use. The answer names the real one. */
  | { op: "later"; move: string; day: string }
  /** "Not a client anymore" on a suggestion. */
  | { op: "notClient"; suggestion: string }
  /**
   * The deal passed its month twice and is not counted: count it again, from this month. The deal itself keeps it, so
   * Pipeline says the same. `client`: the same for an agreement on file that is not signed.
   */
  | { op: "stillReal"; deal: string }
  | { op: "stillReal"; client: string }
  /** Out of Money's numbers, or back in them (`off`). Nothing about the deal changes in Pipeline. `name`: how the page shows it, for the answer. */
  | { op: "hideDeal"; deal: string; name?: string; off?: true }
  /** "Other income": what they earned beside the clients on file, this year or the one before it (`year`). Null: none of it. */
  | { op: "setBefore"; amount: string | number | null; year?: number }
  /**
   * What was really earned in a month, over what the agreement says: this year or the one before it, never a month to come. `row`:
   * a client, a Payer, or "other". Null or empty: what the agreement says is there again. No agreement and no price changes.
   */
  | { op: "setEarned"; cells: { row: string; month: string; amount: string | number | null }[] }
  /** "+ Add client" on Earned: a row of its own for someone who is no client. Someone on the list already is that row (`id` in the answer). */
  | { op: "addPayer"; name?: string; site?: string; company?: string }
  | { op: "removePayer"; id: string }
  /** Amounts from Claude or ChatGPT (ToldAmount.id) that count from now on, as typed. `over`: also in a month the member typed. */
  | { op: "useHeard"; ids: string[]; over?: true }
  | { op: "dropHeard"; ids: string[] }
  /** Amounts for a name that is not on the page: whose they are. `row`: a client, a Payer or "other". */
  | { op: "matchHeard"; ids: string[]; row: string }
  /** Take back a tap: `undo` from its answer, for 10 minutes. */
  | { op: "undo"; id: string };

export type MoneyOpName = MoneyOp["op"];

/**
 * What comes back. Refused: `say` is a plain sentence to show as it is, `field` the part it is about, and `page` the page as it is
 * now when it changed underneath. (Something broken on the way, or too many taps in a minute: `{ error }` in the same plain words.)
 */
export type MoneyAnswer =
  | {
      ok: true;
      /** One short line for the toast: "Saved.", "Norwood Dental is off your list." */
      say: string;
      page: MoneyPage;
      /** The client or draft it was about. */
      id?: string;
      /** For `{ op: "undo", id }`. Absent when there is nothing to undo. */
      undo?: string;
      /** A deal in the Pipeline changed with it: what shows the Pipeline reads it again. */
      deals?: true;
      /** renewalPlan. */
      plan?: RenewalPlan;
      dry?: true;
    }
  | { ok: false; say: string; field?: TermField | "name" | "goal" | "day" | "from" | "to"; page?: MoneyPage };

export type PlanChoice = "same" | "raise" | "hours";
export interface RenewalPlan {
  client: string;
  /** "What will you ask for?" After a project: "What will you offer?" */
  title: string;
  /** The question over the price box, when the price is the member's to type: "What will the retainer cost each month?" Null: the choices have prices. */
  ask: string | null;
  /** Three. After a project one, with no price until `amount` is typed. */
  choices: {
    id: PlanChoice;
    /** "Same terms", "Raise your rate", "Add hours". */
    title: string;
    /** "6 more months", "10% more", "10 more a month". */
    line: string;
    /** What they would pay each month, and the same as words: "$9,350" ("$28,050 a quarter" where they pay by the quarter). Null for hours until the member says how many they work now. */
    cents: number | null;
    amount: string | null;
    on: boolean;
  }[];
  /** Asked when "Add hours" is tapped and no hours are on file: "How many hours a month now?" */
  needsHours: boolean;
  /** "You started at $6,000", "Now $8,500", "If they say yes $9,350". The first only when an earlier price is on file. After a project only what the offer comes to: "If they say yes $36,000 over 6 months". */
  facts: { label: string; value: string; good?: true }[];
  /** Null: a retainer with no end, after a project. */
  months: number | null;
  /** Once a choice is made: the note, for the member to change and send themselves. */
  note: { to: string | null; subject: string; body: string } | null;
}

/* ---------- GET /api/money ---------- */

/** A company's face: `company` is its public id on Merlin (its page and logo), `site` its website. Both null: the letter tile. */
export interface Face {
  name: string;
  /** "Coppervale", where a question reads better short: "Can Coppervale leave before March 31?" */
  short: string;
  company: string | null;
  site: string | null;
}

/** A row of Earned, January first. `said`: what the agreement says. `typed`: what the member typed over it, which wins. `open`: the agreement does not say when it began. */
export interface EarnedRow {
  id: string;
  /** Null: "Other income". */
  face: Face | null;
  payer?: true;
  open?: true;
  said: (number | null)[];
  typed: (number | null)[];
  cents: number;
  /** Amounts from Claude or ChatGPT to check, January first: in no sum. Only when the row has one. */
  heard?: (HeardCell | null)[];
  /** A name from Claude or ChatGPT that is on no list: nothing but `heard`. */
  unknown?: true;
}
/** One year of the Earned page. `upTo`: how many of its months have begun. `other`: an amount typed for the year before each month had its own. `cents`: all of it. */
export interface EarnedYear {
  year: number;
  cents: number;
  upTo: number;
  other: number;
  rows: EarnedRow[];
  /** Amounts from Claude or ChatGPT to check. `words`: "7 suggested amounts". `use`: the ones one tap takes. */
  heard?: { words: string; app: string | null; use: string[]; all: string[] };
}
export interface MoneyPage {
  /** The member's own day. */
  today: string;
  /** Nothing to count yet: open on the three ways in (page.start). */
  empty: boolean;
  start: {
    /** "See which month your income drops." */
    title: string;
    /** "3 already on Merlin", or null when there are none. */
    already: string | null;
    /** "Pay you add here stays with you." */
    private: string;
    /** The doors that are open: reading a file (RN_MONEY_SOW), and Claude or ChatGPT. */
    ways: { sow: boolean; app: boolean; /** RN_MONEY_BUILD: Claude or ChatGPT asks who pays them, and saves drafts. */ build?: true };
  };
  /** The one headline and the one line under it, the same on a phone and a computer. `gap`: the month that line is about. */
  head: { k: MoneyHead["k"]; title: string; line: string | null; gap: string | null };
  /** What is committed this month: "Committed for January", "$12,500". */
  now: { month: string; label: string; cents: number; amount: string };
  /** The twelve months together. One-time projects are in neither total: `once` signed, `onceMaybe` proposed. */
  sum: { committed: number; renewals: number; pipeline: number; best: number; once: number; onceMaybe: number };
  /**
   * What the agreements say was earned since January 1, up to today, who left since included. `need`: clients whose agreement
   * does not say when it began, so `cents` is the least it can be. `before`: the part the member typed. `last`: the year before.
   * `years`: the page behind it, this year first, then the one before when anything was earned in it.
   */
  earned: { year: number; cents: number; before: number; need: { id: string; term: string; face: Face }[]; last: { cents: number; least: boolean }; years: EarnedYear[] };
  /** Proposals the member took out of these numbers. */
  hidden: { id: string; face: Face }[];
  /** Twelve, this month first. */
  months: MonthView[];
  /** By calendar quarter, in order. Print the `whole` ones: the first and last may hold only part of their months. */
  quarters: { quarter: string; label: string; from: string; to: string; whole: boolean; committed: number; best: number }[];
  /** One row for each client with pay and each proposal: the 12 months by client. Clients first, the largest first; then proposals; then projects. */
  rows: RowView[];
  /** At most 3, soonest first. */
  moves: MoveView[];
  /** The rest, for "See them": "9 more clients can leave by February." Null when three cards hold them all. */
  more: { count: number; words: string; moves: MoveView[] } | null;
  /** Everyone on the list whose work is not over, in the order of the drawings: who pays most first, projects after, no pay last. */
  clients: ClientView[];
  /** "Past clients": everyone who left, or whose project or contract ended, the newest last day first, for good. The same view, `over`, and every change works on them. */
  past: ClientView[];
  /** Clients with no pay yet: on the list already, or suggested from the member's own current seats and won deals. */
  needPay: Suggestion[];
  /** "2 clients need pay": the ones on the list and the ones Merlin only knows of, but not a won deal whose own card asks for it. */
  needPayWords: string | null;
  goal: GoalView;
  /** The computer's four numbers (three until two prices are on file). `line`: small beside the number, "a month". */
  tiles: { id: "committed" | "renewals" | "proposals" | "growth"; label: string; value: string; line: string | null }[];
  /** What current clients pay a month that they could still drop by `month`: "Up for renewal by April". */
  renewals: { month: string; cents: number; clients: string[] };
  /** Proposals out: what they come to a month, and once. One in doubt is out all the same. */
  proposals: { count: number; cents: number; once: number; deals: DealView[] };
  /** This year's change in what the same clients pay a month, up or down: "+$2,500". Null until two prices are on file. */
  growth: { cents: number; words: string } | null;
  /** "1 proposal isn't counted yet. Add a price.", and which. Null when every proposal has one. */
  uncounted: { words: string; deals: { id: string; face: Face }[] } | null;
  /** Each deal whose month passed unsigned, as its own card, the largest first: for "Go one by one", and for the deal by itself. */
  late: MoveView[];
  /** Deals that passed their month twice: not counted until "Still real". "1 deal left out". */
  leftOut: { words: string; deals: DealView[] } | null;
  /** Waiting to be checked, whole, as lib/moneySow/ made them (14 days), nothing internal in them. "3 clients are ready to check." */
  drafts: SowDraft[];
  draftsWords: string | null;
  /** RN_MONEY_BUILD: what the member told their Claude or ChatGPT, to check in the table of clients. In no number until it is kept. */
  told?: { drafts: SowDraft[]; words: string };
  /** Only with RN_MONEY_SOW=1: whether reading was agreed to, and how many are left this month. */
  sow?: SowState;
  /** What all of this was worked out from: moneyPage(source) makes the same page again. */
  source: MoneySource;
}

export interface MonthView {
  month: string;
  /** "January", "Jan", 2027. */
  name: string;
  short: string;
  year: number;
  committed: number;
  renewals: number;
  pipeline: number;
  /** Committed, renewals and pipeline. */
  best: number;
  once: number;
  onceMaybe: number;
  goal: number | null;
  /** Best case less the goal: -750000 is $7,500 short. Null with no goal. */
  over: number | null;
}

export interface RowView {
  /** The client's or the deal's id. */
  id: string;
  kind: "client" | "deal";
  face: Face;
  /**
   * One for each month of page.months. `signs`: what of a client's forecast waits for their signature; the totals count it as
   * Pipeline. `after`: what of all that waits for a signature comes after its locked time. `optOut`: until when they can still drop that very month, "Can opt out until Jul 2".
   */
  cells: { committed: number; forecast: number; once: number; signs?: number; after?: number; optOut?: string }[];
  /** Twelve months: all of it, signed or not, the part of it committed, and projects. */
  sum: number;
  committed: number;
  once: number;
  /** Under the name in a month's list: when that month is committed ("Committed to Mar 31"), a forecast the cell itself says nothing of ("If they renew", "Month to month", "Proposal out") or a project ("Project, not in the totals"). */
  lines: { committed: string; forecast: string; once: string };
  /** Under the name in the list by client: "$25,500 committed", "Nothing committed yet", "One-time project, signed". */
  line: string;
  /** Beside the squares, so a small client and a large one don't look alike: "$12,000 a month, Feb to Jul". */
  words: string;
  /** Marks on the row's own line of time: "Can opt out until Mar 1", "Ends Feb 26". */
  marks: { day: string; text: string }[];
  /** A proposal to a client on the list: what counts is what it brings on top of what they pay now ("$850 more a month if they sign"). */
  more?: true;
  /** Every agreement of theirs is month to month: there is nothing to renew. */
  rolling?: true;
  /** What waits for a signature renews after its locked time. Absent: it would go on month to month. */
  renews?: true;
}

export type MoveKind =
  /** Month to month: "Norwood Dental can opt out of the next month until January 15." */
  | "opt-out"
  /** Four or more who can opt out in one month, by the month or at the end of a term, as one card: "24 clients can opt out in January." `clients` lists them. */
  | "opt-outs"
  /** A term that ends or renews: "Talk to Coppervale Health before March 1." */
  | "renew"
  /** "Turn the Pinecrest Labs project into a retainer." */
  | "project"
  /** Its end date passed: "Are you still working with Harrow Foods?" */
  | "still"
  /** "Larkfield Energy moved to March.", or several, those that moved twice too: "4 deals moved to March." */
  | "moved"
  /** It moved a second time, and is not counted: "Is the Larkfield Energy deal still real?" */
  | "real"
  /** A pause ends this month: "Is work back on at Juniper Field?" */
  | "back"
  /**
   * A deal won on the Pipeline page, counted already: "Larkfield Energy is a client now." With something missing it asks for that
   * one thing instead, and `buttons` has only "changeIt".
   */
  | "won"
  /** More than three of those: "5 won deals are clients now." `clients` lists them. */
  | "wins"
  /** They said yes and nothing is signed: "Did Larkfield Energy sign?" `deal`, or `client` for an agreement on file. */
  | "unsigned";

/**
 * What a button does. The first four open a sheet or page; the rest are one POST or the deal's own.
 *   plan          the renewal helper. `months` starts it on that many ("Ask for 6 months").
 *   retainer      a retainer (or a new project, BookTerm.want) to offer after a project: the renewal helper with a price to type.
 *   pickDay       a day picker, then { op: "later", move, day }.
 *   clients       "See them": the card's own `clients`, one line each. A tap opens the client.
 *   openDeal      the deal's own page in Pipeline (`deal`), or the deals one by one (page.late).
 *   signed        "Did Larkfield Energy sign?" (wonTerms).
 *   month         change the month work starts (Pipeline's own action).
 *   followUp, lost, keep   Pipeline's own actions. `keep` with several `deals`: each one's month becomes this one ("Keep in March").
 *   stillYes, stillNo, stillReal, backOn   { op: "still", yes }, { op: "stillReal", deal }, { op: "pause", from: null }.
 *   notYet        a pause that is over, and work is not back on: { op: "pause", from, to, was: from }, `from` of ClientView.paused
 *                 and `to` this month. This month is off too, and the question is back the next one.
 *                 stillReal with only a `client`: { op: "stillReal", client }.
 *   signed        with only a `client`: { op: "signed", client }, one tap.
 *   looksRight    { op: "wonTerms", deal, signed: true } with no term. `deal` is there on a client's own button too (ClientView.deal).
 *   extra         the same with `extra: true`: "It's extra work".
 *   changeIt      the form for that deal, open at what is missing: its price, then the start, then how long.
 */
export type MoveAct = "plan" | "retainer" | "pickDay" | "clients" | "openDeal" | "signed" | "month" | "followUp" | "lost" | "keep" | "stillYes" | "stillNo" | "stillReal" | "backOn" | "notYet" | "looksRight" | "changeIt" | "extra";

export interface MoveView {
  /** The same move keeps its id from day to day, for { op: "later" }. */
  id: string;
  kind: MoveKind;
  /** One of the two is set; `deals` lists them when a card stands for several. */
  client: string | null;
  deal: string | null;
  deals?: DealView[];
  /** The clients of an "opt-outs" card, soonest first: "$1,900 a month" and "Can opt out until January 6". */
  clients?: { id: string; face: Face; pays: string; day: string; until: string }[];
  face: Face | null;
  /** The color tab: "11 days left", "Project ends Feb 26", "Committed to March 31". `hot`: brown, for something due. */
  label: string;
  hot: boolean;
  title: string;
  line: string | null;
  /** The day that matters; the cards run in this order. */
  day: string;
  /** The last day the card is any use, when it has one: "Pick a day" brings it back the day before at the latest. */
  until: string | null;
  /** The first is the main one. */
  buttons: { label: string; act: MoveAct; months?: number }[];
}

export interface ClientView {
  id: string;
  face: Face;
  from: ClientFrom;
  /** False: no pay on file yet ("Add pay"). */
  pay: boolean;
  /** It is over: they left, or their project or contract ended. Such a client is in page.past. */
  over: boolean;
  /** What they pay a month now, or a project's whole price. */
  cents: number;
  /** "Retainer", "Monthly", "Hourly", or "Project" for one with nothing by the month. */
  type: string;
  /** "$8,500" and "a month"; "$15,000" and "one time". `pays`: both as one. Empty with no pay. */
  amount: string;
  per: string;
  pays: string;
  /** Under the name on Money: "Committed to Mar 31", "Project, ends Feb 26", "Last day Feb 13", "On pause to August". */
  line: string;
  /** Under the name on the client's own page: "$4,000 a month, month to month", "$8,500 a month, locked in to March 31". A project beside pay by the month is not in it. */
  sub: string;
  /** The client's own page: "$25,500 committed, $102,000 best case.", "Nothing committed yet, $24,000 if they sign.", "Norwood Dental has left." */
  title: string;
  /** Twelve months. */
  committed: number;
  best: number;
  once: number;
  /** The rows of the client's own page, in order: { "Last day to opt out", "March 1" }. */
  facts: { label: string; value: string }[];
  /** For the computer's table: "March 31", "January 15" or "None". */
  committedTo: { day: string; words: string } | null;
  optOut: { day: string; words: string } | null;
  /** What to do next, as the table's last column and the page's main button. Null: nothing now. */
  next: { label: string; act: MoveAct; months?: number } | null;
  /**
   * The sheet "When is Norwood Dental's last day?": one or two days ready to tap, then "Pick a day", which takes any day at all.
   * Two when a month became committed by itself: had they told the member in time, and telling them today.
   */
  lastDays: { day: string; words: string; why: string }[];
  /** The day a new term would start, for "They renewed" and "New price". */
  renewsFrom: { day: string; words: string };
  /** What else they pay, that a renewal leaves as it is: "Their $3,000 a month for the other work goes on." Null: nothing. */
  renewsBeside: string | null;
  /** Which of `terms` "They renewed" goes on with: its price and its rhythm fill the sheet. Null: they only ever had a project. */
  renewsTerm: string | null;
  /** Their last day, ahead or past: "February 13". Null: they are staying, or their work ended by its own terms. */
  leaving: { day: string; words: string } | null;
  /** The pause that runs, else the next one, else the last one there was: for "Change the pause". */
  paused: { from: string; to: string | null; words: string } | null;
  /** What a new monthly agreement would take the place of: "Replaces $4,000 a month". Null when nothing monthly runs. */
  replaces: { words: string } | null;
  /** The won deal behind an agreement nobody has looked at yet, for "looksRight", "changeIt" and "extra". */
  deal: string | null;
  terms: TermView[];
}

/** One agreement, as the check screen and the form print it. `value` is what goes back into the form. */
export interface TermView {
  id: string;
  /** Taken over by a later agreement, or over: kept for "You started at $6,000". */
  past: boolean;
  /** "Pays you" and "$8,500 a month", "Locked in until" and "March 31, 2027", ... */
  rows: { field: TermField; label: string; value: string }[];
  value: TermInput & { kind: PayKind; amount: number };
}

/** A client without pay: tapped, it opens "How does Coppervale Health pay you?" with `term` filled in. */
export interface Suggestion {
  /** For `suggestion` in addClient; or the client's own id when `client`. */
  id: string;
  /** Already on the list, waiting for pay: send setTerm, not addClient. */
  client: boolean;
  from: "seat" | "won" | "list";
  face: Face;
  /** "Fractional CRO", "You won this in December", or null. */
  line: string | null;
  /** What Merlin has already: a won deal's terms, or the pay on their own seat. */
  term: TermInput | null;
  /** The pay came from their seat, where members can open it: the form marks it "Shared on Merlin". */
  shared: boolean;
  /** A won deal with a client they have: "Replaces $4,000 a month". Null for a project, and where nothing monthly runs. */
  replaces?: { words: string } | null;
  /** What an accepted proposal had besides its first month's fee: a later fee from a month of the term, and a fee paid once. */
  plan?: { steps?: { month: number; amount: number }[]; once?: number };
}

export interface DealView {
  id: string;
  face: Face;
  /** A month's pay, or a project's when `once`. */
  cents: number;
  once: boolean;
  amount: string;
  /** The month it counts from now, and the last one (null: it runs on). */
  start: string;
  last: string | null;
  /** Times its month passed unsigned. */
  moved: number;
  /** It moved a second time: not counted until "Still real". */
  out: boolean;
  saidYes: boolean;
  /** The client on the list it is with. */
  client: string | null;
  /** What it would take the place of: "Replaces $4,000 a month". Null: new work, a project, or on top of what they pay. */
  replaces: { words: string } | null;
  /** Everything said about it so far, for the form. */
  term: TermInput;
  /** "$12,000 a month, Feb to Jul", "$12,000 a month from February". */
  words: string;
}

export interface GoalView {
  /** This month's goal, or the next to begin. Null: none set ("Set a goal"). */
  cents: number | null;
  /** "$20,000 a month". */
  words: string | null;
  steps: GoalStep[];
  /** The months the goal is missed in the best case, from the first: "From August you are $7,500 short." Null: none. `card`: the same as a headline, "You are $7,500 short of your goal from August." */
  gap: { month: string; by: number; upTo: boolean; words: string; card: string } | null;
  /** What is committed this month, for "Committed today" and "To go" under the box. */
  committed: number;
  /** Round amounts to tap, and months to start in. */
  ideas: { cents: number; words: string }[];
  starts: { month: string; words: string }[];
}

/* ---------- drafts: an SOW that was read, or a client an app sent (made and checked by lib/moneySow/) ---------- */

/** One line of the check card, ready to print. `page` is left out for a Word file with no page marks and for what Claude or ChatGPT sent. */
export interface SowRow {
  k: string;
  /** "Pays you" and "$8,500 a month". */
  label: string;
  value: string;
  page?: number;
  /** The exact words it was read from. */
  words?: string;
}
/** A button under a question. `set` is what it puts on the agreement. */
export interface SowChoice {
  label: string;
  set: Partial<BookTerm> & { name?: string; months?: number; weeks?: number; later?: { month: number; cents: number } };
  page?: number;
  words?: string;
}
/** One question, asked one at a time, in order. `choices` may be empty; `type` is a field to fill in beside them. */
export interface SowAsk {
  k: string;
  /** "What notice must Norwood Dental give to opt out?" */
  q: string;
  /** "Not in the SOW", "Two prices". */
  tab: string;
  choices: SowChoice[];
  type?: "date" | "money" | "name" | "days" | "hours";
  field?: string;
  /** What to fill the field in with, to check: a client only the file's name or an address in it points at. */
  guess?: string;
  /** Asked only once question `k` is answered, and not with one of these buttons. `free`: asked as well when `k` itself isn't. */
  when?: SowWhen | SowWhen[];
  /** What Save says when it is tapped with nothing answered: "Pick a notice first." On the question nextAsk gives. */
  need?: string;
}
export interface SowWhen {
  k: string;
  not?: number[];
  free?: true;
}
/** An answer to each question, by its `k`: the button's place in `choices`, or what was typed. */
export type SowAnswers = Record<string, { pick: number } | { value: string | number }>;
export interface SowDraft {
  id: string;
  /** When it was read (ISO). It goes 14 days later. */
  at: string;
  from: "sow" | "app";
  /** "Claude" or "ChatGPT", when one sent it. */
  app?: string;
  /** The file's own name, as the member has it. */
  file?: string;
  /** The member's own role in it ("Fractional CRO"), when the file names one and only one (lib/gdrive/role.ts, RN_GDRIVE). */
  role?: string;
  /** Read from a file in the member's Google Drive (lib/gdrive). */
  drive?: true;
  /** Null: the file does not say who the client is, and the first question asks. */
  name: string | null;
  site?: string;
  /** Internal, both: left out of the page. `key`: the same file sent twice stays one draft. */
  companyId?: string;
  key?: string;
  /** A client already in Money with this name: the agreement joins it (`term.replaces` says which it takes the place of). */
  clientId?: string;
  /** What was read and checked; whole once every question is answered. */
  term: Partial<BookTerm>;
  /**
   * The member said it to their Claude or ChatGPT (draft_my_clients, lib/moneyBuild.ts): no paper, and no questions. What they did
   * not say is an empty box beside the others, and it can be kept without a price. `monthly`: they said month to month. `source`: where
   * it came from ("Agreement, March 2026"). It goes with the draft: kept or removed, nothing on file has it.
   */
  told?: { monthly?: true; source?: string };
  /** A one-time fee beside the retainer in the same file ("$12,000 in month 1, then $7,000 a month"). */
  also?: Partial<BookTerm>;
  /** The parts that count from the first day, while that day is itself a question ("12 months from signing"). finishDraft turns them into days. */
  rel?: {
    length?: { n: number; unit: "day" | "week" | "month" | "year" };
    steps?: { month: number; cents: number }[];
    earlyAfter?: { n: number; unit: "day" | "week" | "month" | "year" };
    once?: number;
    /** What a project pays on its first day, on its last, and on days between (YYYY-MM-DD). */
    pay?: { at: string; cents: number }[];
  };
  rows: SowRow[];
  asks: SowAsk[];
  /** On the page only: what keeping it takes the place of, "Replaces $4,000 a month", for "It's extra work" (`extra`). Null: nothing. */
  replaces?: { words: string } | null;
}
/** A draft with every question answered (lib/moneySow/draft.ts finishDraft), or what is still missing in words. */
export type SowDone = { ok: true; name: string; site?: string; companyId?: string; clientId?: string; term: BookTerm; also?: BookTerm } | { ok: false; say: string };
/** What the upload screen needs to know before a file is picked. */
export interface SowState {
  /** The member agreed to have their SOWs read. */
  agreed: boolean;
  /** Files left to read this month, of how many, and the day the count starts again ("January 1"). */
  left: number;
  of: number;
  resets: string;
}
