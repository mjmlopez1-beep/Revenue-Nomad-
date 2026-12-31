/** The words of Warm Paths (RN_LOOK5): what a way in is, in one line, and only as far as it is known. */
import { coSay, wayStep, type W2Co, type W2Way } from "../paths/warm2Core";

export const cap5 = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/**
 * "Priya can introduce you to Harborline Data." only for someone the member has met or talked with, and whose step is to ask them.
 * Anyone else: where they stand there ("Tom works at Juniper Field."), never a promise of an introduction.
 */
export function waySay(w: W2Way, co: W2Co, google = false): string {
  const f = w.who.first;
  const at = coSay(co);
  const step = wayStep(w, google)?.kind;
  if (w.decides) return `${f} decides at ${at}.`;
  if (w.who.met && !w.peer && !w.hello && (step === "ask" || step === "write" || step === "email")) return `${f} can introduce you to ${at}.`;
  if (w.peer) return w.there === "works there" ? `${f} works with ${at} now.` : `${f} held a seat at ${at}.`;
  return / there$/.test(w.there) ? `${f} ${w.there.replace(/ there$/, "")} at ${at}.` : `${f} is your way into ${at}.`;
}

/** "is hiring a fractional sales leader" as its own line: "Hiring a fractional sales leader". */
export const needSay = (need: string | null): string | null => (need ? cap5(need.replace(/^is (?=hiring\b)/, "")) : null);

/** The note as it is drawn: its lines, without the empty ones. */
export const noteLines = (body: string): string[] => body.split(/\n+/).map((x) => x.trim()).filter(Boolean);
