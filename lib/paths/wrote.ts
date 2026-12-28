/**
 * A note the member already sent someone, from their own open deals (lib/pipeline.ts), an introduction they asked for
 * included: so no page offers a first note, or says "never met", to a person they have written to. Theirs alone, matched
 * by the member, the seat, or the full name. Someone made the main person after the note went out has none yet, and the one it
 * did go to still has (PipelineTo.since, DealPerson.wrote).
 */
import { isOpen, openAsk, wroteToAt, type PipelineEntry, type PipelineLog } from "../pipeline";
import type { State } from "../table";
import type { NetPerson } from "../google/types";
import { foldLetters, likelyKeys, nameInAddress } from "../likelyName";
import { personKey } from "./match";

export interface WroteWho {
  name?: string | null;
  member?: string | null;
  seats?: readonly string[] | null;
}
export interface Wrote {
  /** The day the last note went out (YYYY-MM-DD), or null. */
  at: string | null;
  /** The deal's follow-up day, or null. */
  due: string | null;
  /** They answered, or a meeting or proposal is under way. */
  back: boolean;
  companyId: string;
}
const isTo = (e: PipelineEntry, who: WroteWho): boolean => {
  if (who.member && e.to?.memberId === who.member) return true;
  if (e.to?.seatId && who.seats?.includes(e.to.seatId)) return true;
  const k = personKey(who.name ?? null);
  return !!k && k === personKey(e.to?.name ?? null);
};
/** The open deal in which the member wrote to this person: at one company (internal id), or anywhere with none given. The latest. */
export function noteSentTo(s: State, memberId: string, who: WroteWho, companyId?: string | null): Wrote | null {
  const log = (s as State & { pipeline?: Record<string, PipelineLog> }).pipeline?.[memberId];
  let best: { e: PipelineEntry; at: string } | null = null;
  // Asked for an introduction: the note went to them, and the deal names nobody at the company yet.
  let asked: Wrote | null = null;
  const k = personKey(who.name ?? null);
  for (const e of log?.entries ?? []) {
    if (companyId && e.companyId !== companyId) continue;
    const ask = openAsk(log, e);
    if (ask && ((!!who.member && ask.introducer.memberId === who.member) || (!!k && k === personKey(ask.introducer.name ?? null)))) {
      const at = ask.askedAt.slice(0, 10);
      if (!asked || at > (asked.at ?? "")) asked = { at, due: e.due ?? null, back: !!ask.repliedAt, companyId: e.companyId };
    }
    if (!isOpen(e.stage) || e.stage === "reach") continue;
    const to = isTo(e, who) ? wroteToAt(e) ?? (e.to.since ? null : "") : null;
    const at = to ?? (k ? e.people?.find((p) => p.wrote && personKey(p.name) === k)?.wrote : null) ?? null;
    if (at !== null && (!best || at > best.at)) best = { e, at };
  }
  if (!best) return asked;
  return { at: best.at.slice(0, 10) || null, due: best.e.due ?? null, back: best.e.stage !== "sent" && !otherWrote(s, memberId, best.e, best.e.to?.name ?? who.name ?? null), companyId: best.e.companyId };
}

/** Two names that read like one person's: "Omar" and "Omar Haddad", "Omar H." and "Omar Haddad", "Bob Reyes" and "Robert Reyes". */
function sameName(a: string, b: string): boolean {
  const w = (v: string) => foldLetters(v.toLowerCase()).split(/[^\p{L}]+/u).filter((x) => x.length > 1);
  const [x, y] = [w(a), w(b)];
  if (!x.length || !y.length) return false;
  if (x.length === 1 || y.length === 1) return x[0] === y[0];
  const keys = new Set(likelyKeys(a));
  return x.join(" ") === y.join(" ") || likelyKeys(b).some((k) => keys.has(k));
}
/**
 * The reply on this deal came from someone at the company who is not the one the member wrote to, or Merlin can't say who it
 * came from: then nobody is named as the one who answered, on any page or in any email. `to`: the name the member sees on the
 * deal. Read from the names and days on the member's own emails (lib/google/compute.ts). An answer the member gave
 * themselves, or one on Merlin, is as they said.
 */
export function otherWrote(s: State, memberId: string, e: PipelineEntry, to: string | null = e.to?.name ?? null): boolean {
  if (e.stage === "reach" || e.stage === "sent" || !e.dates.replied || (!to && !e.to?.role)) return false;
  // Google was disconnected: who wrote is not known anymore.
  if (!e.via.replied) return true;
  if (e.via.replied !== "gmail") return false;
  const c = s.network?.[memberId]?.gm?.companies[e.companyId];
  if (!c?.people.length) return false;
  const day = e.dates.replied.slice(0, 10);
  const out = e.dates.sent?.slice(0, 10) ?? "";
  // No name to go by: the one the member's note went to, never one they only wrote back to later.
  const wroteTo = (p: NetPerson) => (p.sent ?? 0) > 0 && (!p.first || p.first <= out || p.first < day);
  const them = (p: NetPerson) => {
    const n = to ? p.name ?? nameInAddress(p.email ?? p.key) : null;
    return n ? sameName(n, to!) : wroteTo(p);
  };
  // Who wrote that very email, where it is kept.
  if (c.inBy !== undefined && c.inAt && Date.parse(c.inAt) === Date.parse(e.dates.replied)) {
    const by = c.people.find((p) => p.key === c.inBy);
    return !by || !them(by);
  }
  // Else everyone who can have written that day has to be them.
  const could = c.people.filter((p) => (p.received ?? 0) > 0 && (!p.first || p.first <= day) && (!p.last || p.last >= day));
  return !!c.more || !could.length || could.some((p) => !them(p));
}
