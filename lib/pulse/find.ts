/**
 * Which of the member's calls were with a client (RN_PULSE). Pure, on Merlin's server, in memory.
 *
 * About half of real calls carry no invite and a title like "New note", so the invite alone misses them:
 *
 *   sure   someone at the client's website was on the invite; or nobody from outside was, and the client is named in the
 *          title, or twice in the notes
 *   ask    the name once, a name that sounds like it, or another client named beside it: "Was this Coppervale Health?"
 *   no     anything else, a call with another company's people that only mentions this client among them
 *
 * A call that isn't sure is asked about and never read before the member's answer.
 */
import { coFold } from "../rnlink/model";

export interface CallLite {
  title: string;
  notes: string;
  with: { name: string; email: string }[];
}
export interface ClientNames {
  name: string;
  /** Spellings the member said are this client. */
  names: readonly string[];
  /** The client's website, without www. */
  domain: string | null;
}
export type Found = { is: "sure" } | { is: "ask"; heard?: string } | { is: "no" };

const domainOf = (email: string) => email.toLowerCase().split("@")[1] ?? "";
const at = (email: string, domain: string) => domainOf(email) === domain || domainOf(email).endsWith(`.${domain}`);
const MAILBOX = /^(gmail|googlemail|yahoo|hotmail|outlook|live|msn|icloud|me|aol|proton|protonmail|gmx)\./;
/** First words that say nothing on their own: such a client is found by its whole name. */
const PLAIN = new Set("the first best next open blue green red north south east west summit global united general national american advanced premier prime smart modern digital data cloud health energy capital venture ventures growth group partners studio labs west new one bright clear core peak apex".split(" "));
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = (s: string) => s.split(/[^\p{L}\p{N}&']+/u).filter(Boolean);

/** The ways a client is named: the whole name in any case, and its first word when it says enough, as a name (capitalised). */
function namesOf(c: ClientNames): { whole: string[]; word: string[] } {
  const whole = [c.name, ...c.names].map((n) => n.trim()).filter((n) => n.length >= 3);
  const first = words(c.name)[0] ?? "";
  return { whole, word: first.length >= 5 && !PLAIN.has(first.toLowerCase()) ? [first] : [] };
}
const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;
function named(text: string, c: ClientNames): number {
  const n = namesOf(c);
  const whole = n.whole.reduce((k, w) => k + count(text, new RegExp(`(?<![\\p{L}\\p{N}])${esc(w).replace(/\s+/g, "\\s+")}(?![\\p{L}\\p{N}])`, "giu")), 0);
  const cap = (w: string) => `[${w[0].toUpperCase()}]${esc(w.slice(1))}`;
  // The whole name holds the word too: the word's count covers both, unless the name was typed in another case.
  const word = n.word.reduce((k, w) => k + count(text, new RegExp(`(?<![\\p{L}\\p{N}])(?:${cap(w)}|${esc(w.toUpperCase())})(?![\\p{L}\\p{N}])`, "gu")), 0);
  return Math.max(whole, word);
}

/** Edits between two words, given up past `max`. */
export function apart(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...next) > max) return max + 1;
    row = next;
  }
  return row[b.length];
}
/** A name in the text that sounds like the client's: "Copper Vale", "Coopervale". As it was written, or null. */
export function heardLike(text: string, name: string): string | null {
  const first = words(name)[0] ?? "";
  const aims = [first.length >= 6 && !PLAIN.has(first.toLowerCase()) ? first.toLowerCase() : "", coFold(name).replace(/[^a-z0-9]/g, "")].filter((x) => x.length >= 6);
  const w = words(text);
  for (let i = 0; i < w.length; i++) {
    if (!/^\p{Lu}/u.test(w[i])) continue;
    for (const n of [1, 2]) {
      const part = w.slice(i, i + n);
      if (part.length < n) continue;
      const got = part.join("").toLowerCase().replace(/[^a-z0-9]/g, "");
      if (got.length < 5) continue;
      for (const aim of aims) if (got[0] === aim[0] && apart(got, aim, Math.floor(aim.length / 4)) <= Math.floor(aim.length / 4)) return part.join(" ");
    }
  }
  return null;
}

export function whichCall(call: CallLite, c: ClientNames, others: readonly ClientNames[] = []): Found {
  const people = call.with.filter((p) => domainOf(p.email));
  if (c.domain && people.some((p) => at(p.email, c.domain!))) return { is: "sure" };
  const outside = people.some((p) => !MAILBOX.test(`${domainOf(p.email)}`));
  const title = named(call.title, c);
  const notes = named(call.notes, c);
  // With another company's people on the invite, this client is at most a subject of their call.
  if (outside) return title ? { is: "ask" } : { is: "no" };
  const rival = others.some((o) => o.name !== c.name && (named(call.title, o) > 0 || named(call.notes, o) >= 2));
  if (title || notes >= 2) return rival ? { is: "ask" } : { is: "sure" };
  if (notes) return { is: "ask" };
  const heard = heardLike(`${call.title}\n${call.notes}`, c.name);
  return heard ? { is: "ask", heard } : { is: "no" };
}

/** A one-to-one by its title: never read. */
export const isOneToOne = (title: string): boolean => /\b(1\s*[:x/-]\s*1s?|1\s*-?\s*on\s*-?\s*1s?|one\s*[- ]\s*on\s*[- ]\s*ones?|one\s*[- ]\s*to\s*[- ]\s*ones?)\b/i.test(title);
