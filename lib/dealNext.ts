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
 * Pure: no I/O, relative imports only.
 */
import type { PipelineRec, Stage } from "./pipeline";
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
  /** The deal's own proposal or contract. `mine`: the client signed, and the member's signature is next. */
  paper?: { kind: "proposal" | "contract"; mine?: boolean } | null;
  /** What goes out after a meeting (sendsNow). Null: neither is open yet, so the next move is a follow-up. */
  sends?: "proposal" | "contract" | null;
  /** The company's own way in, as a button says it ("Ask Priya"), when the reader has it. */
  way?: string | null;
  /** Won: the terms are in, and the member's seat is confirmed. */
  terms?: boolean;
  seat?: boolean;
}
export interface DealNext {
  key: NextKey;
  title: string;
  /** Null at Target with no way in known: the company's own record says who and how. */
  button: string | null;
  /** Null when there is nothing left to do. */
  plain: string | null;
}

/** What goes out after a meeting now: a proposal, a contract, or neither while both are "Coming soon" (lib/soon.ts planShow). */
export const sendsNow = (): "proposal" | "contract" | null => (!planShow().soon.includes("proposals") ? "proposal" : !planShow().soon.includes("contracts") ? "contract" : null);

/**
 * They wrote last: nothing went out from the member since the reply came in. `lastOut`: when the member's last note went out.
 * The pipeline's own view carries the answer (PipelineRec.waits), so a page never has to guess it.
 */
export function waitsOnMember(r: Pick<PipelineRec, "stage" | "dates" | "follow"> & { waits?: boolean }, lastOut: string | null = null): boolean {
  if (r.stage !== "replied") return false;
  return r.waits ?? (!!r.dates.replied && !(r.follow > 0 && !!lastOut && lastOut > r.dates.replied));
}

const withWho = (f: Pick<NextFacts, "who">) => (f.who ? ` with ${f.who}` : "");
const PAPER = { proposal: { sign: "Countersign the proposal", tap: "Countersign it" }, contract: { sign: "Sign the contract: you are next", tap: "Sign the contract" } } as const;

export function dealNext(f: NextFacts): DealNext {
  // Their signature is in and the member's is not: it waits on the member alone, wherever the deal stands.
  if (f.paper?.mine && ["sent", "replied", "meeting", "proposal"].includes(f.stage)) return { key: "sign", title: PAPER[f.paper.kind].sign, button: PAPER[f.paper.kind].tap, plain: PAPER[f.paper.kind].sign };
  const intro = f.stage === "reach" || f.stage === "sent" ? f.intro ?? null : null;
  if (intro?.state === "asked") return { key: "nudge", title: `Nudge ${intro.by}${intro.on ? `, asked ${intro.on}` : ""}`, button: `Nudge ${intro.by}`, plain: "Nudge your introducer" };
  if (intro?.state === "answered") return { key: "answer", title: `Read what ${intro.by} wrote`, button: "Read the answer", plain: "Read what your introducer wrote" };
  if (intro?.state === "back") return { key: "nudge", title: `Follow up with ${intro.by}`, button: "Follow up", plain: "Follow up with your introducer" };
  switch (f.stage) {
    case "reach":
      if (f.route) return { key: "first", title: "Take the first step of your route", button: f.way ?? null, plain: "Take the first step of your route" };
      return { key: "first", title: f.locked ? "Open the company, then write a note" : f.way ?? (f.who && f.named ? `Write to ${f.who}` : "Write a note"), button: f.way ?? null, plain: "Write your note" };
    case "sent":
      if (intro?.state === "yes") return { key: "yes", title: `${intro.by} said yes`, button: "Follow up", plain: "Follow up" };
      if (f.ask) return { key: "ask", title: "No reply seen. Did they reply?", button: "Follow up", plain: "No reply seen. Did they reply?" };
      return { key: "follow", title: `Follow up${withWho(f)}`, button: "Follow up", plain: "Follow up" };
    case "replied":
      // The reply is what gets the meeting booked: one step, said as a line and as a button.
      if (f.waits) return { key: "reply", title: `Book a meeting${withWho(f)} when you write back`, button: f.who && f.named ? `Reply to ${f.who}` : "Write back", plain: "Book a meeting" };
      return { key: "book", title: `Follow up${withWho(f)} to book a meeting`, button: "Follow up", plain: "Book a meeting" };
    case "meeting": {
      const kind = f.paper?.kind ?? f.sends ?? null;
      if (!kind) return { key: "follow", title: `Follow up${withWho(f)}`, button: "Follow up", plain: "Follow up" };
      const what = f.paper ? `Send the ${kind}` : kind === "contract" ? "Send your contract" : "Send a proposal";
      return { key: "send", title: what, button: "Follow up", plain: what };
    }
    case "proposal":
      return { key: "check", title: `Check in on your ${f.paper?.kind ?? "proposal"}`, button: "Follow up", plain: "Check in" };
    case "won":
      if (f.seat) return { key: "client", title: "Your seat here is confirmed", button: "Open the deal", plain: null };
      return { key: "seat", title: f.terms ? "Add it as your seat" : "Add the terms and your seat", button: "Open the deal", plain: "Add it as your seat" };
    case "lost":
      return { key: "closed", title: "Closed. Reopen it any time", button: "Open the deal", plain: null };
    case "notnow":
      return { key: "closed", title: "Not now. Reopen it any time", button: "Open the deal", plain: null };
    default:
      return { key: "closed", title: "No reply after your follow-ups", button: "Open the deal", plain: null };
  }
}

/** The step with its company in it, for an email or a list of what is due: "Book a meeting with Priya at Acme". */
export function nextAt(f: NextFacts, co: string): string {
  const n = dealNext(f);
  switch (n.key) {
    case "nudge":
      return f.intro!.state === "back" ? `${n.title} at ${co}` : `Nudge ${f.intro!.by} about your intro at ${co}`;
    case "answer":
      return `${n.title} about ${co}`;
    case "yes":
      return `${n.title} at ${co}`;
    case "reply":
      return `Book a meeting${withWho(f)} at ${co}`;
    case "book":
      return `Follow up${withWho(f)} at ${co} to book a meeting`;
    case "send":
      return (f.paper?.kind ?? f.sends) === "contract" ? `Send ${co} your contract` : `Send ${co} a proposal`;
    case "sign":
      return f.paper!.kind === "contract" ? `Sign your contract with ${co}` : `Countersign your proposal to ${co}`;
    case "check":
      return f.paper?.kind === "contract" ? `Check in on your contract with ${co}` : `Check in on your proposal to ${co}`;
    default:
      return `Follow up${withWho(f)} at ${co}`;
  }
}

const first = (s: string | null | undefined) => String(s ?? "").trim().split(/\s+/)[0] ?? "";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayWords = (iso: string | null | undefined) => {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${MONTHS[Number(m[1]) - 1]} ${Number(m[2])}` : null;
};

/** A deal of the member's pipeline, as the facts above. `way`: the company's way in, when the page has its record. */
export function factsOf(r: PipelineRec, x: { way?: string | null; lastOut?: string | null } = {}): NextFacts {
  const label = r.to.label && r.to.label !== "nobody yet" && r.to.label !== "them" ? r.to.label : null;
  const asked = r.intro?.status === "asked";
  return {
    stage: r.stage,
    who: r.to.name ? first(r.to.name) : label,
    named: !!r.to.name,
    waits: waitsOnMember(r, x.lastOut ?? null),
    intro: r.intro && (asked || r.intro.yes) ? { by: first(r.intro.by), state: !asked ? "yes" : !r.intro.repliedAt ? "asked" : r.intro.back ? "back" : "answered", on: dayWords(r.intro.askedAt) } : null,
    route: !!r.route,
    locked: r.name === null,
    ask: !!r.ask,
    paper: r.paper ? { kind: r.paper.kind, mine: r.paper.tone === "you" } : null,
    sends: sendsNow(),
    way: x.way ?? null,
    terms: !!r.won,
    seat: !!r.seat,
  };
}
