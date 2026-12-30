/**
 * The new Home (RN_HOME3), worked out from the day (lib/dayList.ts): the one company that leads, what is next under it, and what
 * the two tiles say. Pure: scripts/test-home3.mts walks every kind of day through it.
 *
 *   leads   what needs following up, else the day's first company, else a target still waiting for its first note, else why
 *           there is nothing. A company added to the targets keeps the lead until its note is out or they say Not now.
 */
import { introsAt } from "@/lib/paths/tieWords";
import { inPlay, type DayFollow, type DayPick, type DayTarget, type DayWay, type HomeDay } from "@/lib/dayTypes";
import type { Offer } from "@/lib/visitors/asks";
import { CONTACT_PRICE } from "@/lib/priceWords";
import type { JourneyKey } from "../../journey";

/** "1 target is", "12 targets are". */
const n0Words = (n: number, one: string, many: string): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export type Lead = { is: "follow"; f: DayFollow } | { is: "pick"; p: DayPick; t: DayTarget | null } | { is: "target"; t: DayTarget } | { is: "none" };

const canLead = (p: DayPick) => p.state !== "moved" && p.can !== "pro" && p.can !== "capped";
export function leadOf(day: Pick<HomeDay, "follow" | "picks" | "targets">): Lead {
  if (day.follow[0]) return { is: "follow", f: day.follow[0] };
  const at = (p: DayPick) => day.targets.find((t) => t.co.id === p.co.id) ?? null;
  const p = day.picks.find((x) => canLead(x) && !at(x)?.later);
  if (p) return { is: "pick", p, t: at(p) };
  const t = day.targets.find((x) => !x.later);
  return t ? { is: "target", t } : { is: "none" };
}
/** The day's other companies, two at most. One already in the targets, or whose note is out, is on Pipeline. */
export const nextOf = (day: Pick<HomeDay, "picks">, lead: Lead): DayPick[] => day.picks.filter((p) => p.state === "open" && !(lead.is === "pick" && lead.p === p)).slice(0, 2);

/** The way in as the lead draws it: a pick's own, or the target's it became. */
export const wayOf = (l: Lead): DayWay | null => (l.is === "pick" ? (l.p.way ?? l.t?.way ?? null) : l.is === "target" ? l.t.way : null);
/** Somebody to start with there: a name, never "Who decides". */
export const hasWay = (w: DayWay | null): boolean => !!w && !!(w.route || w.record) && w.nodes.length > 1;

/** Merlin knows who decides, and the member knows nobody on the way. */
export const isCold = (w: DayWay | null): boolean => hasWay(w) && w!.kind === "write" && !w!.linked && !w!.nodes.some((n) => n.role === "via");

/** What the lead's own button already does, so the one ask is another. */
export function skipOf(l: Lead): Offer[] {
  if (l.is === "none") return ["pipeline"];
  if (l.is === "follow") return [];
  return hasWay(wayOf(l)) ? ["pipeline", "draft", "sent"] : ["pipeline"];
}

/**
 * An ask that is done inside Merlin has no Not now (owner, Dec 30, 2026): it stays until it is done, then the next one comes. Not now is for
 * the ones that need an outside account or another person: Google, LinkedIn, Slack, a website, an invite, a note that goes out.
 */
const INSIDE: ReadonlySet<JourneyKey> = new Set<JourneyKey>(["start", "work", "check", "explore", "pipeline", "enrich", "unlock", "draft"]);
export const staysOn = (k: JourneyKey): boolean => INSIDE.has(k);
/** Asks the member can't do at this moment. One that stays would hold every one after it, so an email they can't pay for waits its turn. */
export const cantNow = (me: { credits: number; unlocksLeft?: number | null; plan?: { freeEmails?: number } | null }): Offer[] =>
  me.plan?.freeEmails || (me.credits >= CONTACT_PRICE && me.unlocksLeft !== 0) ? [] : ["unlock"];

/** A role inside a sentence reads one way: "is hiring a fractional CRO", as "a fractional Head of Sales" does. */
export const sayRole = (line: string): string => line.replace(/\b(an?|their|its|new|open|hiring:) Fractional(?= )/g, "$1 fractional");

/** How new the news is, from the day's own words (lib/company/record.ts signalWords). Null: nothing to say of it. */
export function ageLine(signal: string): string | null {
  if (signal === "Signal this week") return "New this week.";
  const ago = /^Signal (\d+ (?:days|months) ago)$/.exec(signal)?.[1];
  if (ago) return `The news is from ${ago}.`;
  const month = /^Signal in (\w+)$/.exec(signal)?.[1];
  return month ? `The news is from ${month}.` : null;
}
export const addedLine = (day: string): string => `You added it on ${new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}.`;
/** One line under a company in Next up: who is there. Null: not opened yet, so nobody has looked. */
export const wayLine = (w: DayWay | undefined): string | null => (!w || w.kind === "locked" ? null : w.kind === "find" ? "You know nobody there yet." : w.head);

/** Pipeline's tile: what waits there beside the lead, else the deals in play. Null: nothing there. */
export function pipeWords(day: Pick<HomeDay, "follow" | "targets" | "pipeline">, lead: Lead): string | null {
  const more = day.follow.length - (lead.is === "follow" ? 1 : 0);
  if (more > 0) return `${n0Words(more, lead.is === "follow" ? "more deal needs" : "deal needs", lead.is === "follow" ? "more deals need" : "deals need")} a follow-up.`;
  // The lead already says its own.
  const own = lead.is === "target" || (lead.is === "pick" && lead.t) ? 1 : 0;
  const wait = day.targets.length - own;
  if (wait > 0) return `${n0Words(wait, own ? "more target is" : "target is", own ? "more targets are" : "targets are")} waiting for a note.`;
  const play = inPlay(day.pipeline);
  return play > own ? `${n0Words(play, "company is", "companies are")} in play.` : null;
}
/** The network's tile: the fractionals the map shows to meet, else the companies the member has a way into. `meet`: how the map opens. */
export function netWords(meet: number, go: number): { say: string; meet: boolean } | null {
  if (meet) return { say: `${n0Words(meet, "fractional serves", "fractionals serve")} your buyers.`, meet: true };
  return go ? { say: `${introsAt({ n: go })}.`, meet: false } : null;
}
/** With no company of the day left to show: Home says what Crystal Ball's own badge says. */
export const newWords = (fresh: number): string => (fresh ? `${n0Words(fresh, "company is", "companies are")} new this week.` : "No new companies today.");
