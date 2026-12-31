/**
 * What the Evidence Bank page, Home, the bell and Slack say of one reader (RN_EVBANK). Pure. A person is named only when the member made
 * the link for them, by the name the member typed, or when they sent the form themselves. "Probably forwarded" is only ever a second
 * reader on a link made for one person (lib/caseShare).
 */
import type { EvidenceCase } from "../evidence/types";
import { howLong } from "../visitors/words";

/** Days the page counts. */
export const EV_DAYS = 30;
/** Read for less than this, once: they left. */
export const LEFT_SECS = 60;

/** Words of a case study as its own member reads them. `out`: as they may leave the app (a bell, Slack), where a hidden client has no name. */
export const clientOn = (c: EvidenceCase, out = false, hide = false): string | null => (out && (hide || !c.clientNamed) ? null : c.clientName || null);
export const firstOf = (name: string): string => name.trim().split(/\s+/)[0] || name;
export const possess = (n: string): string => `${n}’s`;
/** "the Dunmere Freight case study"; "a case study of yours" is never said: with no name it is "your case study". `client`: null while it is hidden there. */
export const theStudy = (client: string | null): string => (client ? `the ${client} case study` : "your case study");
export const yourStudy = (client: string | null): string => (client ? `your ${client} case study` : "your case study");
const times = (n: number) => (n === 2 ? "twice" : `${n} times`);

/** What is known of one link's readers. */
export interface LinkFacts {
  /** The name the member typed. */
  to: string;
  /** The link was made for a company, with nobody's name. */
  co?: boolean;
  opens: number;
  /** Seconds on the page, when one person alone read it. Null: more than one did. */
  secs: number | null;
  /** They are still there, or were a moment ago. */
  now?: boolean;
}
export const whoIs = (x: Pick<LinkFacts, "to" | "co">): string => (x.co ? `Someone at ${x.to}` : firstOf(x.to));
/** "Dana read the Dunmere Freight case study for 4 minutes." */
/** `whole`: their whole name, where the member is not looking at a list of them. */
export function readHead(x: LinkFacts, study: string, whole = false): string {
  const who = whole && !x.co ? x.to : whoIs(x);
  if (x.secs !== null && x.secs >= LEFT_SECS) return `${who} read ${study} for ${howLong(x.secs)}.`;
  if (x.secs !== null && x.secs >= 1 && x.opens === 1 && !x.now) return `${who} left ${study} after ${howLong(x.secs)}.`;
  return `${who} opened ${study}.`;
}
export const readShort = (x: LinkFacts): boolean => x.secs !== null && x.secs >= 1 && x.secs < LEFT_SECS && x.opens === 1 && !x.now;

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** `day` and `today` are the member's own days (YYYY-MM-DD): "today", "yesterday", "Dec 27". */
export function dayIs(day: string, today: string): string {
  const back = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
  return back <= 0 ? "today" : back === 1 ? "yesterday" : `${MON[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;
}
export const up = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1);
/** "Opened 3 times, last today". Once: "Today". */
export const openedLine = (opens: number, day: string, today: string): string => (opens > 1 ? `Opened ${times(opens)}, last ${dayIs(day, today)}` : up(dayIs(day, today)));
export const forwardHead = (x: Pick<LinkFacts, "to" | "co">, n: number): string => `${n === 1 ? "Someone new" : `${n} new people`} opened ${x.co ? `the ${x.to} link` : `${possess(firstOf(x.to))} link`}.`;
export const forwardLine = (x: Pick<LinkFacts, "to" | "co">): string => (x.co ? `Someone at ${x.to} probably forwarded it` : `${firstOf(x.to)} probably forwarded it`);
/** A link for many people: how often, never who. */
export const manyHead = (name: string, opens: number): string => `Your ${manyName(name)} was opened ${opens === 1 ? "once" : times(opens)}.`;
/** "LinkedIn post link", "newsletter link". */
export const manyName = (name: string): string => (/\blink$/i.test(name) ? name : `${name} link`);
export const inPipeline = (company: string): string => `${company} is in your Pipeline.`;

/** Words that say a link is for a post or a list, not for one person. */
const MANY = /\b(linked ?in|posts?|newsletters?|web ?sites?|web ?page|signature|everyone|everybody|many people|groups?|channel|slack|communit(y|ies)|webinars?|events?|podcasts?|campaigns?|sequences?|mailing list|list|blogs?|twitter|threads|instagram|facebook|cold emails?|emails|conference|talk)\b/i;
/** A first guess the member can change: is this link for one person, or for many? */
export const forMany = (typed: string): boolean => MANY.test(typed);
/** "Renee wants to talk.", "Someone new on Dana’s link wants to talk." */
export const wantHead = (w: { name: string; first: string; other?: true }): string => `${w.other ? w.name : w.first} wants to talk.`;
