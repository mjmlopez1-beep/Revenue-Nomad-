/**
 * What a way in may say about who knows whom (owner, Dec 23, 2026). One place, so the company page, Home, Warm Paths and the
 * connector never say "knows" or "can introduce you" beyond what is on file.
 *
 *   A link says "knows" only with evidence (RouteLink.knows, set in lib/paths/ways.ts from lib/paths/evidence.ts).
 *   A sentence names the next person on the route, never the one after.
 *   A fractional who is in a seat there now is a peer to catch up with, never someone to ask for an introduction. So is one
 *   whose seat has no dates on file: said as "held a seat there", and they may still be there (lib/seatNow.ts).
 *
 * Pure, relative type imports only: the app and the server read it.
 */
import { firstOrFormer } from "../formerName";
import { shorten } from "../seatTitle";
import type { RouteNode, RouteView } from "./types";

type R = Pick<RouteView, "nodes" | "links" | "between" | "src" | "type" | "way">;
const firstOf = (n: string) => firstOrFormer(n, n);
const low = (v: string) => (/^(Their|The|A|An|Held|Whoever)\b/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v);
const named = (n: RouteNode | undefined): boolean => !!n && !n.locked && !n.company;

/** The member knows the first person themself (their own contacts, files or messages). */
export const youKnowFirst = (r: R): boolean => r.src !== "direct" && r.src !== "fellow" && !r.links[0]?.none;

/** Someone the member is only connected with on LinkedIn, never in touch: said as that, greeted first, and never "you know". */
export const helloRoute = (r: Pick<RouteView, "links" | "between" | "src">): boolean => r.between > 0 && r.src !== "direct" && r.src !== "fellow" && !!r.links[0]?.none;

/** They hold a seat there now, or one with no dates on file: a peer, never asked for an introduction (RouteNode.undated, from lib/seatNow.ts). */
export const peerNode = (n: Pick<RouteNode, "at" | "undated"> | undefined): boolean => n?.at === "holds" || !!n?.undated;
/** The first person is a peer there: the member catches up with them, and never asks them for an introduction. Whether they are there now is `thereNow`. */
export const catchUpRoute = (r: Pick<RouteView, "nodes" | "between">): boolean => r.between === 1 && peerNode(r.nodes[1]);
/** The first person holds a seat there now: the only time a page says "works there now". */
export const thereNow = (r: Pick<RouteView, "nodes">): boolean => r.nodes[1]?.at === "holds";

/**
 * The words for a fractional in their seat now (owner, Dec 23, 2026): "Catch up with Robin" only for someone the member has
 * really been in touch with (RouteNode.met, lib/outreachStory.ts peerTieOf), else "Say hello to Robin". The same tie picks
 * the note, so the button and the note always agree.
 */
export const peerAct = (who: string, met: boolean | undefined): string => `${met ? "Catch up with" : "Say hello to"} ${who}`;
/** The route's first note asks someone in between for an introduction or who to talk to. A catch-up or a hello asks for nothing: it is kept as written to them, never as an ask. */
export const asksFirst = (r: Pick<RouteView, "nodes" | "links" | "between" | "src">): boolean => r.between > 0 && !catchUpRoute(r) && !helloRoute(r);
/** After a note went out: the one button for the person it went to. */
export const followAct = (who: string): string => `Follow up with ${who}`;
/** The member has been in touch with the first person on the route. */
export const metFirst = (r: Pick<RouteView, "nodes">): boolean => !!r.nodes[1]?.met;

/** The first person can introduce the member to the next one: they know each other, on evidence. Never a holder in their seat, never a long shot through two people. */
export const canIntroduce = (r: R): boolean => r.between > 0 && youKnowFirst(r) && !catchUpRoute(r) && !!r.links[1]?.knows && !(r.between > 1 && r.way === "Long shot");

/** A route through two people that Merlin rates a long shot: listed, never a headline. */
export const headlineRoute = (r: R): boolean => !(r.between > 1 && r.way === "Long shot");

/** "works there", "is their Fractional CMO now", or null. */
const whereOf = (n: RouteNode): string | null => {
  if (n.at === "works") return "works there";
  if (n.seat && n.seat !== "Fractional") return n.at === "holds" ? `is their ${n.seat} now` : `was their ${n.seat}`;
  const seat = /^(?:.*· )?(?:Holds|Held) (their .+? seat)/i.exec(n.sub ?? "")?.[1] ?? "a seat there";
  return n.at === "holds" ? `holds ${seat} now` : n.at === "held" ? `held ${seat}` : null;
};

/**
 * The route's first link and the next, in one sentence: "You know Casey, who knows Robin." It says "knows" only when the link
 * has the evidence, else what the first person is there: "You know Robin, who is their Fractional CMO now."
 */
export function wayLine(r: R): string {
  const a = r.nodes[1];
  if (!a) return "";
  const A = named(a) ? firstOf(a.label) : low(a.label);
  // A seat holder never been in touch with is not "known": a bare LinkedIn connection, a row in a file.
  const known = youKnowFirst(r) && (!peerNode(a) || !!a.met);
  const start = known ? `You know ${A}` : helloRoute(r) ? `You're connected with ${A}` : A.charAt(0).toUpperCase() + A.slice(1);
  if (r.between === 0) return youKnowFirst(r) ? `${start}.` : `${start} is the decision maker.`;
  const b = r.nodes[2];
  const where = whereOf(a);
  // A seat of their own there is said by the seat: who they know there is a guess unless it is on file.
  const knows = r.links[1]?.knows && b && !b.company ? `knows ${named(b) ? firstOf(b.label) : low(b.label)}` : null;
  const tail = peerNode(a) ? where : (knows ?? where);
  if (!tail) return `${start}.`;
  return known || helloRoute(r) ? `${start}, who ${tail}.` : `${start} ${tail}.`;
}

/** Letters a line of the route picture holds at 360 wide. */
const PIC_LINE = 13;
/**
 * A title under a face in the route picture: one or two short lines of whole words at phone width. "Co-Founder and Chief
 * Executive Officer" is "Co-Founder and CEO", "Holds their fractional Growth seat" is "Fractional Growth". The full title is
 * on the person's card.
 */
export function picTitle(raw: string | null | undefined): string | null {
  let t = String(raw ?? "").split("·")[0].replace(/\s+/g, " ").trim();
  if (!t) return null;
  const seat = /^(Holds|Held) their (?:fractional )?(.+?) seat$/i.exec(t);
  if (seat) t = /^holds$/i.test(seat[1]) ? `Fractional ${seat[2]}` : `Past ${seat[2]}`;
  t = shorten(t).split(/[,|;(]|\s[-–]\s/)[0].trim();
  const words = t.split(" ");
  const kept: string[] = [];
  let line = 0;
  let len = 0;
  for (const w of words) {
    if (len && len + 1 + w.length > PIC_LINE) {
      if (line === 1) break;
      line = 1;
      len = w.length;
    } else len += (len ? 1 : 0) + w.length;
    kept.push(w);
  }
  while (kept.length < words.length && kept.length > 1 && /^(of|and|for|the|&|to|in|at)$/i.test(kept[kept.length - 1])) kept.pop();
  // A word joiner on each side of a hyphen: "Co-Founder" never breaks in the middle.
  return kept.join(" ").replace(/(\p{L})-(\p{L})/gu, "$1\u2060-\u2060$2") + (kept.length < words.length ? "…" : "");
}

/** The person a way in starts with, as a row names them beside its button (Warm Paths): never someone else than the button's. */
export function wayPerson(w: { kind: string; nodes: readonly { label: string; sub: string | null }[]; catchUp?: true; past?: true }): { name: string; how: string | null } | null {
  const x = w.kind === "know" || w.kind === "intro" || w.kind === "held" ? w.nodes[1] : undefined;
  if (!x || x.label === "Who decides") return null;
  return { name: x.label, how: w.catchUp && !w.past ? "who works there now" : picTitle(x.sub) };
}
