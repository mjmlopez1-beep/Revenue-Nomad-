/**
 * The words for how many companies or people a member can reach, picked from the kinds counted, so no page chooses for
 * itself (owner, Dec 23 and Dec 30, 2026). A LinkedIn connection never in touch (find.ts neverInTouch) is a connection:
 * never "someone you know", and never someone who "can introduce you".
 *
 *   every one counted rests on someone the member has been in touch with   "You know people at 3 companies"
 *   some or all rest on connections never in touch                          "You have connections at 3 companies"
 *
 * `touch` is how many of `n` rest on someone they have been in touch with. Left out, it reads as not known, and the words
 * are the ones true of both. A fractional connected with the member on Merlin (both said yes) counts as in touch.
 * Pure: the app, the server and the emails read it.
 */
export interface TieCount {
  n: number;
  touch?: number | null;
}
const whole = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
const say = (x: number) => x.toLocaleString("en-US");
const cos = (k: number, kind = "") => `${say(k)} ${kind}${k === 1 ? "company" : "companies"}`;
/** Everyone counted has been in touch. */
export const allInTouch = (c: TieCount): boolean => whole(c.n) > 0 && whole(c.touch) >= whole(c.n);

/** "You know people at 3 companies" or "You have connections at 3 companies". No full stop: `tail` and the caller end it. */
export const tiesAt = (c: TieCount, tail = "", kind = ""): string => {
  const k = whole(c.n);
  return `${allInTouch(c) ? (k === 1 ? "You know someone" : "You know people") : k === 1 ? "You have a connection" : "You have connections"} at ${cos(k, kind)}${tail}`;
};
/** "You know people at 4 of your targets" or "You have connections at 4 of your targets". */
export const tiesAtTargets = (c: TieCount): string => tiesAt(c).replace(/ (?:company|companies)$/, " of your targets");
/**
 * Where introductions count too: "People you know can introduce you to 3 companies". With a connection never in touch among
 * them it is "Your connections lead to 3 companies": the connection may work somewhere else, so never "at".
 */
export const introsAt = (c: TieCount, tail = "", kind = ""): string => {
  const k = whole(c.n);
  return allInTouch(c) ? `${k === 1 ? "Someone" : "People"} you know can introduce you to ${cos(k, kind)}${tail}` : `Your connections lead to ${cos(k, kind)}${tail}`;
};
/** One company, each person counted once: "3 people to ask" or "3 connections"; with its name, "3 people to ask at Acme" or "3 connections to Acme". */
export const peopleThere = (c: TieCount, at?: string): string => {
  const k = whole(c.n);
  return allInTouch(c) ? `${say(k)} ${k === 1 ? "person" : "people"} to ask${at ? ` at ${at}` : ""}` : `${say(k)} ${k === 1 ? "connection" : "connections"}${at ? ` to ${at}` : ""}`;
};
/** One company, in a sentence: "Someone you know can introduce you", "2 people you know can introduce you" or "You have 2 connections to this company". */
export const introThere = (c: TieCount): string => {
  const k = whole(c.n);
  return allInTouch(c) ? `${k === 1 ? "Someone" : `${say(k)} people`} you know can introduce you` : `You have ${k === 1 ? "a connection" : `${say(k)} connections`} to this company`;
};
/** One company, by whether someone there has been in touch: "You know someone there" or "You're connected with someone there". */
export const someoneThere = (touch: boolean): string => (touch ? "You know someone there" : "You're connected with someone there");
/** One named person who works there: "You know Tom at Acme" or "You're connected with Tom at Acme"; with no name to say, "..., who works there". */
export const personAt = (first: string, at: string | null, touch: boolean): string => `${touch ? "You know" : "You're connected with"} ${first}${at ? ` at ${at}` : ", who works there"}`;
/** A filter, a tick box or a small label over companies of both kinds. */
export const YOUR_CONNECTIONS = "Your connections";
/** The same over a list: "Companies where you have connections". */
export const WITH_CONNECTIONS = "Companies where you have connections";
/** The people on several lists, each once: one person on file at two of a member's past clients is one person. */
export const peopleOnce = (lists: readonly (readonly { id: string }[])[]): number => new Set(lists.flatMap((xs) => xs.map((x) => x.id))).size;
/** Everyone a set of routes starts with, each person once: two routes through Noor are one person. Someone not named is counted by their route. */
export function routePeople(routes: readonly { id: string; nodes: readonly { label: string; locked?: boolean }[]; links: readonly { none?: boolean }[] }[]): TieCount {
  const who = new Map<string, boolean>();
  for (const r of routes) {
    const a = r.nodes[1];
    if (!a) continue;
    const k = a.locked ? r.id : a.label;
    who.set(k, !!who.get(k) || !r.links[0]?.none);
  }
  return { n: who.size, touch: [...who.values()].filter(Boolean).length };
}
