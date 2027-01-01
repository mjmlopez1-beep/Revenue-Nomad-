/**
 * A deal's one next step, decided once (owner's Pipeline brief, Dec 24, 2026: two places picked their own step, so the same
 * deal read "Book a meeting with Priya" on Pipeline and "Reply to Priya" on the company's page, or "Follow up" where the
 * member had still to answer). Every page, the emails, the connector and the pipeline's own view read dealNext and print
 * one of its forms:
 *
 *   title    the step as a line (a deal's own page, the board, Home's rows)       "Book a meeting with Priya when you write back"
 *   button   the same step on a button, or a card's one line, two to four words   "Reply to Priya"
 *   plain    the same step with nobody named (the connector, the view's `next`)   "Book a meeting"
 *   nextAt   the same step with its company in it (emails, the follow-ups due)    "Book a meeting with Priya at Acme"
 *
 * Readers: app/post/pipeline/model.ts nextOf, app/post/ui3/dealState.ts dealStep, lib/company/record.ts nextStepOf,
 * lib/dayList.ts followOf, lib/pipeline.ts nextStep and followUpWords. None of them picks a step itself, so none can
 * disagree: scripts/test-deal-next.mts walks every stage and every reader.
 *
 * The new Pipeline (RN_PIPE2, owner-approved Dec 24, 2026) knows more about a deal: a call and how it went, a yes that is not
 * signed, a start month that passed. moreFacts reads those off the stored deal or the view alike, so they too are one step
 * everywhere, and stepCard says the step as a sentence for the cards of Today and the deal's own page. With the switch off
 * none of it is on a deal, and every form reads as before.
 *
 * Pure: no I/O, relative imports only.
 */
import type { DealCall, PipelineRec, Stage } from "./pipeline";
import { monthOf, monthsApart } from "./money";
import { planShow } from "./soon";

export type NextKey =
  /** Target: the first note, along the member's way in. */
  | "first"
  /** An intro they asked for: nudge the person asked, read what they wrote, or carry on after a yes. */
  | "nudge"
  | "answer"
  | "yes"
  /** Sent. Merlin can't see replies there and the day has passed: it asks. */
  | "ask"
  | "follow"
  /** Replied: they wrote last. */
  | "reply"
  /** Replied, and the member has written back: get the meeting booked. */
  | "book"
  /** Met: what goes out next. */
  | "send"
  /** A proposal or contract is out: the client signed and the member signs next, or a check-in. */
  | "sign"
  | "check"
  /** RN_PIPE2. A call: ahead, or just past and nobody said how it went. Another one to set up. */
  | "call"
  | "log"
  | "again"
  /** RN_PIPE2. Proposal: they said yes and nothing is signed; the month work was to start has passed. */
  | "signed"
  | "moved"
  /** Won: the terms and the seat, or all in. */
  | "seat"
  | "client"
  | "closed";

/** What decides the step. A reader hands over what it knows about the deal, never a step of its own. */
export interface NextFacts {
  stage: Stage;
  /** Who it went to, as this reader may say it: "Priya", "the CEO". Null when nobody is known. */
  who?: string | null;
  /** `who` is a person's name (a button says "Reply to Priya", never "Reply to the CEO"). */
  named?: boolean;
  /** They wrote last: nothing went out from the member since the reply came in (waitsOnMember). */
  waits?: boolean;
  /** The intro the member asked for. back: they answered, and the member wrote back since. */
  intro?: { by: string; state: "asked" | "answered" | "back" | "yes"; /** The day they were asked, in words. */ on?: string | null } | null;
  /** A route was chosen and not acted on yet. */
  route?: boolean;
  /** The company is still locked for the member. */
  locked?: boolean;
  /** Merlin can't see replies here, and the follow-up day has passed. */
  ask?: boolean;
  /** ...and the page has a "They replied" of its own (RN_PIPE2): the step is said as a step, never as a question with nothing to answer it. */
  askTap?: boolean;
  /** The deal's own proposal or contract. `mine`: the client signed, and the member's signature is next. */
  paper?: { kind: "proposal" | "contract"; mine?: boolean } | null;
  /** What goes out after a meeting (sendsNow). Null: neither is open yet, so the next move is a follow-up. */
  sends?: "proposal" | "contract" | null;
  /** The company's own way in, as a button says it ("Ask Priya"), when the reader has it. */
  way?: string | null;
  /** Won: the terms are in, and the member's seat is confirmed. */
  terms?: boolean;
  seat?: boolean;
  /* RN_PIPE2 (moreFacts). */
  /** `when`: as the member reads it now ("Monday at 2 PM"). `on`: for whoever reads it later ("Dec 28 at 2 PM"). */
  call?: { when: string; on: string; past: boolean } | null;
  /** The last call: they want a proposal, or another call (or did not turn up). */
  wants?: boolean;
  again?: boolean;
  /** How the last call at this stage went, for the words of a note about it. */
  how?: DealCall["how"];
  /** They said yes, and nothing is signed. */
  said?: boolean;
  /** Another call ahead, when the last one already said what comes next: a line under that step, never the step itself, until its own day ("Tuesday at 2 PM"). */
  next?: { when: string } | null;
  /** The start month has passed unsigned: the month it counts from now, and how often it has moved (twice or more: nobody knows whether the deal is still on). */
  slipped?: { to: string; times: number } | null;
  /** The one it is with now became so after the last note went out: nothing was ever sent to them. */
  fresh?: boolean;
}
export interface DealNext {
  key: NextKey;
  title: string;
  /** Null at Target with no way in known: the company's own record says who and how. */
  button: string | null;
  /** Null when there is nothing left to do. */
  plain: string | null;
}

/** The page of a proposal or a contract is open now, not "Coming soon" (lib/soon.ts planShow). No step sends a member to a closed one. */
const opens = (kind: "proposal" | "contract"): boolean => !planShow().soon.includes(kind === "contract" ? "contracts" : "proposals");
/** What goes out after a meeting now: a proposal, a contract, or neither while both are "Coming soon". */
export const sendsNow = (): "proposal" | "contract" | null => (opens("proposal") ? "proposal" : opens("contract") ? "contract" : null);
/** The deal's own proposal or contract, while its page is open: the one a step can sign or send. */
const paperNow = (f: Pick<NextFacts, "paper">) => (f.paper && opens(f.paper.kind) ? f.paper : null);
/** Does a deal's own paper open now? While its page is "Coming soon" it is a fact on the deal, never a button. */
export const paperOpens = (p: { kind: "proposal" | "contract" }): boolean => opens(p.kind);

/**
 * They wrote last: nothing went out from the member since the reply came in. `lastOut`: when the member's last note went out.
 * The pipeline's own view carries the answer (PipelineRec.waits), so a page never has to guess it.
 */
export function waitsOnMember(r: Pick<PipelineRec, "stage" | "dates" | "follow"> & { waits?: boolean }, lastOut: string | null = null): boolean {
  if (r.stage !== "replied") return false;
  return r.waits ?? (!!r.dates.replied && !(r.follow > 0 && !!lastOut && lastOut > r.dates.replied));
}

const withWho = (f: Pick<NextFacts, "who">) => (f.who ? ` with ${f.who}` : "");
/** Nothing was ever sent to the one it is with now: they are written to, never "followed up with". */
const writeTo = (f: Pick<NextFacts, "who" | "named">) => ({ title: f.who ? `Write to ${f.who}` : "Write a note", button: f.who && f.named ? `Write to ${f.who}` : "Write a note" });
/** The month has passed twice or more with nothing signed: whether the deal is still on comes before any new month. */
const doubted = (f: Pick<NextFacts, "slipped">) => (f.slipped?.times ?? 0) >= 2;
const PAPER = { proposal: { sign: "Countersign the proposal", tap: "Countersign it" }, contract: { sign: "Sign the contract: you are next", tap: "Sign the contract" } } as const;

export function dealNext(f: NextFacts): DealNext {
  const paper = paperNow(f);
  // Their signature is in and the member's is not: it waits on the member alone, wherever the deal stands.
  if (paper?.mine && ["sent", "replied", "meeting", "proposal"].includes(f.stage)) return { key: "sign", title: PAPER[paper.kind].sign, button: PAPER[paper.kind].tap, plain: PAPER[paper.kind].sign };
  const intro = f.stage === "reach" || f.stage === "sent" ? f.intro ?? null : null;
  if (intro?.state === "asked") return { key: "nudge", title: `Nudge ${intro.by}${intro.on ? `, asked ${intro.on}` : ""}`, button: `Nudge ${intro.by}`, plain: "Nudge your introducer" };
  if (intro?.state === "answered") return { key: "answer", title: `Read what ${intro.by} wrote`, button: "Read the answer", plain: "Read what your introducer wrote" };
  if (intro?.state === "back") return { key: "nudge", title: `Follow up with ${intro.by}`, button: "Follow up", plain: "Follow up with your introducer" };
  if (f.call && (f.stage === "meeting" || f.stage === "proposal")) {
    if (f.call.past) return { key: "log", title: `How did the call${withWho(f)} go?`, button: "Log the call", plain: "Log how the call went" };
    return { key: "call", title: f.who ? `Call${withWho(f)}, ${f.call.when}` : `Your call is ${f.call.when}`, button: "Open the deal", plain: `Call on ${f.call.on}` };
  }
  switch (f.stage) {
    case "reach":
      if (f.route) return { key: "first", title: "Take the first step of your route", button: f.way ?? null, plain: "Take the first step of your route" };
      return { key: "first", title: f.locked ? "Open the company, then write a note" : f.way ?? (f.who && f.named ? `Write to ${f.who}` : "Write a note"), button: f.way ?? null, plain: "Write your note" };
    case "sent":
      if (intro?.state === "yes") return { key: "yes", title: `${intro.by} said yes`, button: "Follow up", plain: "Follow up" };
      if (f.fresh) return { key: "follow", ...writeTo(f), plain: "Write your note" };
      if (f.ask && f.askTap) return { key: "ask", title: `Follow up${withWho(f)}`, button: "Follow up", plain: "Follow up" };
      if (f.ask) return { key: "ask", title: "No reply seen. Did they reply?", button: "Follow up", plain: "No reply seen. Did they reply?" };
      return { key: "follow", title: `Follow up${withWho(f)}`, button: "Follow up", plain: "Follow up" };
    case "replied":
      // The reply is what gets the meeting booked: one step, said as a line and as a button.
      if (f.waits) return { key: "reply", title: `Book a meeting${withWho(f)} when you write back`, button: f.who && f.named ? `Reply to ${f.who}` : "Write back", plain: "Book a meeting" };
      if (f.fresh) return { key: "book", title: `${writeTo(f).title} to book a meeting`, button: writeTo(f).button, plain: "Book a meeting" };
      return { key: "book", title: `Follow up${withWho(f)} to book a meeting`, button: "Follow up", plain: "Book a meeting" };
    case "meeting": {
      if (f.again) return { key: "again", title: `Set up another call${withWho(f)}`, button: "Follow up", plain: "Set up another call" };
      // They asked for a proposal: that is what goes out, whether or not Merlin can build it yet.
      const kind = paper?.kind ?? f.sends ?? (f.wants ? "proposal" : null);
      if (!kind) return f.fresh ? { key: "follow", ...writeTo(f), plain: "Write your note" } : { key: "follow", title: `Follow up${withWho(f)}`, button: "Follow up", plain: "Follow up" };
      const what = paper ? `Send the ${kind}` : kind === "contract" ? "Send your contract" : "Send a proposal";
      return { key: "send", title: what, button: "Follow up", plain: what };
    }
    case "proposal":
      if (doubted(f)) return { key: "moved", title: "See if this deal is still real", button: "Follow up", plain: "See if this deal is still real" };
      if (f.slipped) return { key: "moved", title: "Ask for a new start month", button: "Follow up", plain: "Ask for a new start month" };
      if (f.said) return { key: "signed", title: "Get the deal signed", button: "Follow up", plain: "Get it signed" };
      // Signed by the client while the page it is signed on is "Coming soon": the line says whose turn it is, and no button leads there.
      return { key: "check", title: f.paper?.mine ? PAPER[f.paper.kind].sign : `Check in on your ${f.paper?.kind ?? "proposal"}`, button: "Follow up", plain: "Check in" };
    case "won":
      if (f.seat) return { key: "client", title: "Your role here is confirmed", button: "Open the deal", plain: null };
      return { key: "seat", title: f.terms ? "Add your role" : "Add the terms and your role", button: "Open the deal", plain: "Add your role" };
    case "lost":
      return { key: "closed", title: "You can reopen this deal any time", button: "Open the deal", plain: null };
    case "notnow":
      return { key: "closed", title: "You can reopen this deal any time", button: "Open the deal", plain: null };
    default:
      return { key: "closed", title: "No reply after your follow-ups", button: "Open the deal", plain: null };
  }
}

/** The step with its company in it, for an email or a list of what is due: "Book a meeting with Priya at Acme". */
export function nextAt(f: NextFacts, co: string): string {
  const n = dealNext(f);
  switch (n.key) {
    case "nudge":
      return f.intro!.state === "back" ? `${n.title} at ${co}` : `Nudge ${f.intro!.by} about your intro to ${co}`;
    case "answer":
      return `${n.title} about ${co}`;
    case "yes":
      return `${n.title} at ${co}`;
    case "reply":
      return `Book a meeting${withWho(f)} at ${co}`;
    case "book":
      return `${f.fresh ? writeTo(f).title : `Follow up${withWho(f)}`} at ${co} to book a meeting`;
    case "send":
      return (paperNow(f)?.kind ?? f.sends) === "contract" ? `Send ${co} your contract` : `Send ${co} a proposal`;
    case "sign":
      return f.paper!.kind === "contract" ? `Sign your contract with ${co}` : `Countersign your proposal to ${co}`;
    case "check":
      return f.paper?.kind === "contract" ? `Check in on your contract with ${co}` : `Check in on your proposal to ${co}`;
    case "call":
      return `Call${withWho(f)} at ${co}, ${f.call!.on}`;
    case "log":
      return `Say how your call${withWho(f)} at ${co} went`;
    case "again":
      return `Set up another call${withWho(f)} at ${co}`;
    case "signed":
      return `Get your deal with ${co} signed`;
    case "moved":
      return doubted(f) ? `See if your deal with ${co} is still real` : `Ask ${co} for a new start month`;
    default:
      return f.fresh ? `${writeTo(f).title} at ${co}` : `Follow up${withWho(f)} at ${co}`;
  }
}

/* ---------- RN_PIPE2: what the new Pipeline knows about a deal ---------- */

const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_MS = 86_400_000;
/** Days from one day to another, YYYY-MM-DD: negative when `to` is earlier. */
export const daysFrom = (from: string, to: string) => Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / DAY_MS);
/** "2 PM", "2:30 PM" from "14:00", "14:30". */
export function timeWords(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}
/** "February 2027". Said on a day (`today`), the year is left out while it is plain which one is meant: "February". */
export function monthLong(month: string, today?: string): string {
  const name = LONG[Number(month.slice(5, 7)) - 1] ?? month;
  const far = today ? Math.abs(monthsApart(monthOf(today), month)) : 99;
  return far <= 10 ? name : `${name} ${month.slice(0, 4)}`;
}
/** A day as a person says it on another: "today", "yesterday", "Monday" in the week ahead, else "Jan 11" (and the year when it is far). */
export function dayNear(day: string, today: string): string {
  const n = daysFrom(today, day);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  if (n > 1 && n < 7) return WEEK[new Date(Date.parse(`${day}T00:00:00Z`)).getUTCDay()];
  return `${dayWords(day)}${Math.abs(n) > 300 ? `, ${day.slice(0, 4)}` : ""}`;
}
/** The same after a verb: "today", "tomorrow", "on Monday", "on Jan 11". */
export const onDay = (day: string, today: string): string => ((w) => (/^(today|tomorrow|yesterday)$/.test(w) ? w : `on ${w}`))(dayNear(day, today));

/** A call is asked about for this many days after it, and then no more. */
export const CALL_ASK_DAYS = 14;
/** A call with a time is over this many minutes after it starts: Merlin asks how it went from then on, not from midnight. */
export const CALL_LASTS_MIN = 60;
/** The day a logged call was on, by the member's own calendar. One logged before that day was kept goes by the day it was typed. */
export const callDay = (c: Pick<DealCall, "at" | "day">): string => c.day ?? c.at.slice(0, 10);
/** The parts of a deal moreFacts reads: the same names on the stored deal (lib/pipeline.ts PipelineEntry) and in the view. `booked`, `met`: the next and last meeting there on the calendar. */
export type DealMore = Pick<PipelineRec, "stage" | "dates"> & Partial<Pick<PipelineRec, "meet" | "booked" | "met" | "calls" | "saidYes" | "start" | "moved">>;
/**
 * The call this deal has, at Meeting or Proposal: the one ahead (typed, else on the calendar), or one just past that nobody has
 * said anything about. `min`: the minutes since midnight on the member's clock, for a call today with a time.
 */
export function callOf(d: DealMore, today: string, min?: number | null): { day: string; time: string | null; past: boolean } | null {
  if (d.stage !== "meeting" && d.stage !== "proposal") return null;
  if (d.meet) {
    const [h, m] = (d.meet.time ?? "").split(":").map(Number);
    const over = d.meet.day === today && !!d.meet.time && min != null && min >= h * 60 + m + CALL_LASTS_MIN;
    return { day: d.meet.day, time: d.meet.time ?? null, past: over || d.meet.day < today };
  }
  const logged = (day: string) => (d.calls ?? []).some((c) => callDay(c) >= day);
  if (d.booked && d.booked >= today && !logged(d.booked)) return { day: d.booked, time: null, past: false };
  const sent = (d.dates.sent ?? d.dates.reach ?? "").slice(0, 10);
  if (d.met && d.met < today && d.met > sent && daysFrom(d.met, today) <= CALL_ASK_DAYS && !logged(d.met)) return { day: d.met, time: null, past: true };
  return null;
}
/** What the new Pipeline adds to a deal's facts, on the member's own day (`min`: and by their own clock). Nothing on a deal without it. */
export function moreFacts(d: DealMore, today: string, min?: number | null): Partial<NextFacts> {
  const call = callOf(d, today, min);
  const last = d.calls?.[d.calls.length - 1];
  const met = d.stage === "meeting" && !!last && last.at >= (d.dates.meeting ?? "");
  const passed = d.stage === "proposal" && d.start ? monthsApart(d.start, monthOf(today)) : 0;
  const at = call?.time ? ` at ${timeWords(call.time)}` : "";
  const when = call ? `${dayNear(call.day, today)}${at}` : "";
  const wants = met && last!.how === "proposal";
  const said = d.stage === "proposal" && !!d.saidYes;
  // They asked for a proposal, or said yes: that comes first. A call further on is a line under it, until the day it is on.
  const later = !!call && !call.past && call.day > today && (wants || said);
  return {
    ...(call && !later ? { call: { when, on: `${dayWords(call.day)}${at}`, past: call.past } } : {}),
    ...(later ? { next: { when } } : {}),
    ...(met ? { how: last!.how } : {}),
    ...(wants ? { wants: true } : {}),
    ...(met && (last!.how === "again" || last!.how === "nocall") ? { again: true } : {}),
    ...(said ? { said: true } : {}),
    ...(passed > 0 ? { slipped: { to: monthLong(monthOf(today), today), times: (d.moved ?? 0) + passed } } : {}),
  };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/**
 * The step as one sentence, for a card: with its company, or without it on the deal's own page, where the company's name is
 * already at the top (`own`). `co` null: still locked for the member. `on`: the day it is for ("on Monday"), left out once that
 * day has come. `short`: the card's label already says when the call is. `button`: what the card's first button does.
 */
export function stepCard(f: NextFacts, co: string | null, o: { own?: boolean; on?: string | null; short?: boolean } = {}): { title: string; button: string } {
  const n = dealNext(f);
  const own = !!o.own;
  const name = co ?? "this company";
  const who = f.who ?? null;
  const at = own ? "" : ` at ${name}`;
  const on = o.on ? ` ${o.on}` : "";
  /** Who acts: the company on a list, the person on the deal's own page. */
  const They = own ? (who ? cap(who) : null) : cap(name);
  const by = f.intro?.by ?? "them";
  switch (n.key) {
    case "first":
      if (f.locked) return { title: "Open this company, then write your first note.", button: "Open the company" };
      return { title: own ? (who && f.named ? `Write your first note to ${who}.` : "Write your first note.") : `Write your first note to ${name}.`, button: f.way ?? "Write a note" };
    case "nudge":
      return f.intro?.state === "back" ? { title: `Follow up with ${by} about your intro${own ? "" : ` to ${name}`}${on}.`, button: "Draft follow-up" } : { title: `Nudge ${by} about your intro${own ? "" : ` to ${name}`}${on}.`, button: `Nudge ${by}` };
    case "answer":
      return { title: `Read what ${by} wrote${own ? "" : ` about ${name}`}.`, button: "Read the answer" };
    case "yes":
      return { title: `Write ${own ? "your first note" : `to ${name}`} now that ${by} said yes.`, button: "Write a note" };
    case "reply":
      return { title: They ? `${They} is waiting for you to write back.` : "They are waiting for you to write back.", button: who && f.named ? `Reply to ${who}` : "Write back" };
    case "book":
      return { title: `${f.fresh ? writeTo(f).title : `Follow up${withWho(f)}`}${at}${on} to book a meeting.`, button: f.fresh ? "Draft a note" : "Draft follow-up" };
    case "send": {
      const paper = paperNow(f);
      const what = (paper?.kind ?? f.sends) === "contract" ? "your contract" : paper ? "your proposal" : "a proposal";
      return { title: `Send ${own ? who ?? "them" : name} ${what}${on}.`, button: "Draft a note" };
    }
    case "sign":
      return { title: f.paper!.kind === "contract" ? `Sign your contract${own ? "" : ` with ${name}`}.` : `Countersign your proposal${own ? "" : ` to ${name}`}.`, button: n.button! };
    case "check":
      return { title: who || !own ? `Check in with ${who ? `${who}${at}` : name}${on}.` : `Check in on your ${f.paper?.kind ?? "proposal"}${on}.`, button: "Write a check-in" };
    case "call":
      return { title: own ? `${n.title}.` : `Call with ${who ? `${who}${at}` : name}${o.short ? "" : `, ${f.call!.when}`}.`, button: co ? `Open ${co}` : "Open the company" };
    case "log":
      return { title: `How did the call${who ? `${withWho(f)}${at}` : own ? "" : ` with ${name}`} go?`, button: "Log the call" };
    case "again":
      return { title: `Set up another call with ${who ? `${who}${at}` : own ? "them" : name}${on}.`, button: "Draft a note" };
    case "signed":
      return { title: They ? `${They} said yes but hasn't signed yet.` : "They said yes but haven't signed yet.", button: "They signed" };
    case "moved":
      if (doubted(f)) return { title: own || !co ? "Is this deal still real?" : `Is the ${co} deal still real?`, button: "Still real" };
      return { title: own ? `The start moved to ${f.slipped!.to}.` : `${cap(name)} moved to ${f.slipped!.to}.`, button: "They signed" };
    case "seat":
      return { title: f.terms ? "Add your role at this client." : "Add the terms and your role.", button: f.terms ? "Add your role" : "Add the terms" };
    case "client":
      return { title: "Your role here is confirmed.", button: co ? `Open ${co}` : "Open the company" };
    case "closed":
      return { title: `${n.title}.`, button: "Reopen" };
    // Whether Merlin can see a reply there or not, the step is the same one: never a question that "Already did it" would seem to answer.
    default:
      if (f.fresh) return { title: `${writeTo(f).title}${at}${on}.`, button: "Draft a note" };
      if (who) return { title: `Follow up with ${who}${at}${on}.`, button: "Draft follow-up" };
      return { title: own ? `Follow up on your ${f.stage === "meeting" ? "call" : "note"}${on}.` : `Follow up with ${name}${on}.`, button: "Draft follow-up" };
  }
}

const first = (s: string | null | undefined) => String(s ?? "").trim().split(/\s+/)[0] ?? "";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayWords = (iso: string | null | undefined) => {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${MONTHS[Number(m[1]) - 1]} ${Number(m[2])}` : null;
};

/**
 * A deal of the member's pipeline, as the facts above. `way`: the company's way in, when the page has its record. `today`: the
 * member's own day, for a call or a start month (RN_PIPE2), and `min` the minutes since midnight there, for a call today.
 */
export function factsOf(r: PipelineRec, x: { way?: string | null; lastOut?: string | null; today?: string; min?: number | null } = {}): NextFacts {
  const label = r.to.label && r.to.label !== "nobody yet" && r.to.label !== "them" ? r.to.label : null;
  const asked = r.intro?.status === "asked";
  const waits = waitsOnMember(r, x.lastOut ?? null);
  // Someone else there wrote back (RN_FIRST_REPLY, PipelineRec.other), or the one it is with now came after that reply: the step names nobody, never someone who did not write.
  const other = !!r.other || (waits && !!r.to.fresh);
  return {
    ...moreFacts(r, x.today ?? new Date().toISOString().slice(0, 10), x.min),
    stage: r.stage,
    who: other ? null : r.to.name ? first(r.to.name) : label,
    named: !!r.to.name && !other,
    ...(r.to.fresh && !waits ? { fresh: true } : {}),
    waits,
    intro: r.intro && (asked || r.intro.yes) ? { by: first(r.intro.by), state: !asked ? "yes" : !r.intro.repliedAt ? "asked" : r.intro.back ? "back" : "answered", on: dayWords(r.intro.askedAt) } : null,
    route: !!r.route,
    locked: r.name === null,
    ask: !!r.ask,
    ...(r.askTap ? { askTap: true } : {}),
    paper: r.paper ? { kind: r.paper.kind, mine: r.paper.tone === "you" } : null,
    sends: sendsNow(),
    way: x.way ?? null,
    terms: !!r.won,
    seat: !!r.seat,
  };
}
