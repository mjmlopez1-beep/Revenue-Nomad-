/**
 * The company page's one Refer offer (PMF F4, owner-approved placement, Dec 18, 2026). The "With a peer" card shows the
 * first that applies, or nothing:
 *   partner   two functions hiring there, the member's among them: Bring in a partner (the Team up sheet)
 *   outside   hiring in another function than the member's: Refer it to a fractional
 *   ask       hiring in the member's function, no way in yet, and a member held a seat there: Ask a fractional
 * Never a pop-up. Not now on a company hides it there; twice, and it rests on every company page for 30 days (the
 * server keeps both, lib/peers.ts peer.offerNo). A locked company is described, never named. Pure.
 */
export type ReferOffer =
  | { kind: "partner"; head: string; line: string; fns: [string, string] }
  | { kind: "outside"; head: string; line: string; need: string }
  | { kind: "ask"; head: string; line: string; holder: string };

export interface OfferIn {
  /** The company as the member names it: its name, or "This company" while locked. */
  label: string;
  myFn: string | null;
  /** Functions with an open role there. */
  hiring: string[];
  /** The member has a way in (a warm path or a route). */
  wayIn: boolean;
  /** Still working the way in out: no "no path" offer until it settles. */
  wayWait: boolean;
  /** A member who held a seat there, by first name. */
  holder: string | null;
  /** Not now on this company, or resting. */
  off: boolean;
  /** Locked to the member (Free): only the Refer offer, the company described. */
  locked?: boolean;
}

const a = (w: string) => (/^[aeiou]/i.test(w) ? "an" : "a");

export function referOfferFor(o: OfferIn): ReferOffer | null {
  if (o.off) return null;
  const hiring = [...new Set(o.hiring.filter(Boolean))];
  const mine = !!o.myFn && hiring.includes(o.myFn);
  if (mine && hiring.length >= 2 && !o.locked) {
    const other = hiring.find((f) => f !== o.myFn)!;
    return { kind: "partner", head: `${o.label} is hiring in ${o.myFn} and ${other}`, line: `${a(other).replace(/^a/, "A")} ${other} fractional could pitch it with you.`, fns: [o.myFn!, other] };
  }
  if (!mine && o.myFn && hiring.length) {
    const need = hiring[0];
    return { kind: "outside", head: `${o.label} needs ${a(need)} ${need} leader, not ${a(o.myFn)} ${o.myFn} one`, line: `${a(need).replace(/^a/, "A")} ${need} fractional you know could take it.`, need };
  }
  if (mine && !o.locked && !o.wayIn && !o.wayWait && o.holder) return { kind: "ask", head: `You don't know anyone at ${o.label} yet`, line: `${o.holder} worked there.`, holder: o.holder };
  return null;
}
