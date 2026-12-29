/**
 * How a conversation reads: its messages under the day they were written, the member's and the other side's grouped when
 * they come within five minutes, and the New line where unread ones start. Pure: no React, no I/O.
 */
import type { MessageRec } from "@/lib/tableTypes";

const TOGETHER_MS = 5 * 60_000;
const TIME = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "long" });
const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const LONG = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric" });
const DAY_YEAR = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export const timeOf = (iso: string) => TIME.format(new Date(iso));
const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** "Today", "Yesterday", "Monday" within the week, then "Dec 2" (with its year when it is another one). */
export function dayOf(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const back = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (back <= 0) return "Today";
  if (back === 1) return "Yesterday";
  if (back < 7) return WEEKDAY.format(d);
  return (d.getFullYear() === now.getFullYear() ? DAY : DAY_YEAR).format(d);
}
/** The new Messages: "Today", "Yesterday", then "Friday, Dec 25" (another year: "Dec 25, 2025"). */
export const longDay = (iso: string, now = new Date()): string => {
  const day = dayOf(iso, now);
  return day === "Today" || day === "Yesterday" ? day : (new Date(iso).getFullYear() === now.getFullYear() ? LONG : DAY_YEAR).format(new Date(iso));
};
/** The list's short time: the hour today, then the day. */
export const shortWhen = (iso: string, now = new Date()): string => {
  const day = dayOf(iso, now);
  return day === "Today" ? timeOf(iso) : day === "Yesterday" ? day : (new Date(iso).getFullYear() === now.getFullYear() ? DAY : DAY_YEAR).format(new Date(iso));
};

export type Line =
  | { is: "day"; key: string; text: string }
  | { is: "new"; key: string }
  | { is: "card"; key: string }
  | { is: "group"; key: string; mine: boolean; /** Who wrote it, to tell people apart (a pod-mate's id). Their name is `first.who`. */ who: string | null; at: string; first: MessageRec; list: MessageRec[] };

/** `newAt`: the first unread message's id. `cardAt`: when the referral card belongs in the conversation. */
export function linesOf(messages: readonly MessageRec[], x: { newAt?: string | null; cardAt?: string | null; now?: Date; long?: boolean } = {}): Line[] {
  const out: Line[] = [];
  const now = x.now ?? new Date();
  let day = "";
  let last = 0;
  let g: Extract<Line, { is: "group" }> | null = null;
  let card = x.cardAt ?? null;
  for (const m of messages) {
    const t = Date.parse(m.at);
    if (card && m.at > card) {
      out.push({ is: "card", key: "card" });
      card = null;
      g = null;
    }
    const d = x.long ? longDay(m.at, now) : dayOf(m.at, now);
    if (d !== day) {
      out.push({ is: "day", key: `d:${m.id}`, text: d });
      day = d;
      g = null;
    }
    if (x.newAt === m.id) {
      out.push({ is: "new", key: "new" });
      g = null;
    }
    // A pod-mate by their id: two people who share a first name never share a group.
    const who = m.mine ? null : m.mate ?? m.who ?? "";
    if (!g || g.mine !== m.mine || g.who !== who || t - last > TOGETHER_MS) {
      g = { is: "group", key: `g:${m.cid ?? m.id}`, mine: m.mine, who, at: m.at, first: m, list: [] };
      out.push(g);
    }
    g.list.push(m);
    last = t;
  }
  if (card) out.push({ is: "card", key: "card" });
  return out;
}

const NUM = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
/** The list's headline: who is waiting for an answer, or nobody. */
export const wroteLine = (unread: number): string => (unread <= 0 ? "You are all caught up." : unread === 1 ? "One person wrote to you." : `${NUM[unread] ?? unread} people wrote to you.`);
