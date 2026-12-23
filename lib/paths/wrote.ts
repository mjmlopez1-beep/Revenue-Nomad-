/**
 * A note the member already sent someone, from their own open deals (lib/pipeline.ts), an introduction they asked for
 * included: so no page offers a first note, or says "never met", to a person they have written to. Theirs alone, matched
 * by the member, the seat, or the full name.
 */
import { isOpen, openAsk, type PipelineEntry, type PipelineLog } from "../pipeline";
import type { State } from "../table";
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
  let best: PipelineEntry | null = null;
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
    if (!isOpen(e.stage) || e.stage === "reach" || !isTo(e, who)) continue;
    if (!best || (e.lastOut ?? "") > (best.lastOut ?? "")) best = e;
  }
  if (!best) return asked;
  return { at: (best.lastOut || best.dates.sent || "").slice(0, 10) || null, due: best.due ?? null, back: best.stage !== "sent", companyId: best.companyId };
}
