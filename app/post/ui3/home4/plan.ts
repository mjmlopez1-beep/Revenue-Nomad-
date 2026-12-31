/**
 * What the new Home (RN_HOME4) leads with, and the words of its four parts. Pure: scripts/test-home4.mts walks every state.
 *
 * The first card is the best thing that is true now, in this order: someone answered or a follow-up is due; a note that is written;
 * a target Merlin has a way into; what happened on a deal; a note that went out today; today's best company; all caught up.
 */
import type { DayFollow, DayNote, DayPick, DayTarget, HomeDay } from "@/lib/dayTypes";
import type { PipelineRec } from "@/lib/pipeline";
import type { WarmRow } from "@/lib/paths/types";
import type { SessionMe } from "@/lib/session";
import type { Journey } from "../../journey";
import { askOf } from "../../stepAsks";
import { firstOrFormer } from "@/lib/formerName";
import { allInTouch, introsAt, tiesAt } from "@/lib/paths/tieWords";

export type Sent = Pick<PipelineRec, "id" | "company" | "name" | "stage" | "dates" | "due" | "to" | "intro">;
export type Lead =
  | { k: "follow"; f: DayFollow }
  | { k: "note"; t: DayTarget; note: DayNote }
  /** Just added: who they know there is on its way. */
  | { k: "adding"; t: DayTarget }
  | { k: "way"; t: DayTarget }
  | { k: "best"; p: DayPick }
  | { k: "sent"; e: Sent }
  | { k: "done"; next: Sent | null }
  /** No function yet, so nothing can be picked. */
  | { k: "fn" }
  | { k: "empty" };

const NOW: ReadonlySet<DayFollow["kind"]> = new Set(["sign", "replied", "intro", "late", "due", "meet"]);
const can = (p: DayPick) => p.can !== "capped";

/** The one of the day's companies to start with: one they can act on now, before one that is locked. */
export function bestOf(ps: readonly DayPick[]): DayPick | undefined {
  const open = ps.filter((p) => p.state === "open");
  return open.find((p) => can(p) && p.can !== "pro" && p.can !== "open-page") ?? open.find(can);
}
/** Someone answered, a follow-up is late or a call is today: it leads above anything Merlin teaches. */
export const isNow = (l: Lead): boolean => l.k === "follow" && NOW.has(l.f.kind);

/** `sentDay`: the member's own day a deal's note went out. */
export function leadOf(d: HomeDay, entries: readonly Sent[], sentDay: (e: Sent) => string | null): Lead {
  const now = d.follow.find((f) => NOW.has(f.kind));
  if (now) return { k: "follow", f: now };
  const waiting = d.targets.filter((t) => !t.later);
  const noted = d.note && waiting.find((t) => t.entry === d.note!.entry);
  // A target added this minute comes first: its note is being written.
  if (waiting[0] && !waiting[0].way && waiting[0].entry.startsWith("new:")) return { k: "adding", t: waiting[0] };
  if (noted) return { k: "note", t: noted, note: d.note! };
  // A locked one waits below: Merlin has nothing to show of it until it is open.
  const way = waiting.find((t) => t.way && !t.co.locked);
  if (way) return { k: "way", t: way };
  if (d.follow[0]) return { k: "follow", f: d.follow[0] };
  const out = entries.filter((e) => e.stage === "sent");
  const today = out.filter((e) => sentDay(e) === d.day).sort((a, b) => (b.dates.sent ?? "").localeCompare(a.dates.sent ?? ""))[0];
  if (today) return { k: "sent", e: today };
  const shut = waiting.find((t) => t.way);
  const next = out.filter((e) => e.due && e.due > d.day).sort((a, b) => a.due!.localeCompare(b.due!))[0] ?? null;
  // Somebody has their note and nothing waits: they are caught up, with the day's companies under it.
  if (next && !shut) return { k: "done", next };
  const best = bestOf(d.picks);
  if (best) return { k: "best", p: best };
  if (shut) return { k: "way", t: shut };
  if (!d.ready) return { k: "fn" };
  return next || d.picks.length || entries.length ? { k: "done", next } : { k: "empty" };
}
/** The company the first card is about: it has no second card. */
export const leadCo = (l: Lead): string | null => (l.k === "follow" ? l.f.co?.id ?? null : l.k === "best" ? l.p.co.id : l.k === "sent" ? l.e.company : l.k === "note" || l.k === "way" || l.k === "adding" ? l.t.co.id : null);

/** Who decides, by first name, as a person says it. */
export const sayWay = (head: string) => head.replace(/^(\S+)(?: .+)? decides there\.$/, "$1 is the decision maker.");

/** What waits for them today past the first card, for "See 4 more for today". One they put away isn't listed. */
export const restOf = (d: HomeDay, l: Lead) => ({
  follow: d.follow.filter((f) => !(l.k === "follow" && l.f.key === f.key)),
  targets: d.targets.filter((t) => !t.later && !((l.k === "note" || l.k === "way" || l.k === "adding") && l.t.entry === t.entry)),
});
export const moreToday = (n: number) => `See ${n} more for today`;

/* ---------- words ---------- */

export const firstOf = (n: string) => firstOrFormer(n, n);
const dot = (s: string) => (/[.?!]$/.test(s) ? s : `${s}.`);
const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function followWords(f: DayFollow): { h: string; p: string } {
  const plain = f.kind === "late" || f.kind === "due";
  // Its company stands above the headline.
  const title = f.co?.name ? f.title.replace(` at ${f.co.name}`, "") : f.title;
  return {
    h: dot(plain && f.act === "note" ? `Follow up with ${title}` : title),
    // Who replied is the headline: the line says when.
    p: /^Replied /.test(f.why) ? up(f.why.slice(8)) : dot(f.why),
  };
}
/** "Mon, Jan 4" in the member's words: "Monday" within a week, else "January 12". */
export function dayName(day: string, today: string): string {
  const at = Date.parse(`${day}T12:00:00Z`);
  const n = Math.round((at - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  const say = (o: Intl.DateTimeFormatOptions) => new Date(at).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
  return `on ${n > 1 && n < 7 ? say({ weekday: "long" }) : say({ month: "long", day: "numeric" })}`;
}
export const whoOf = (e: Pick<Sent, "to" | "name">): string => e.to.name ?? e.name ?? "this company";

/** "SaaS company", from what a locked one may say of itself. Never its name. */
export function kindOf(p: Pick<DayPick, "facts">): string {
  const first = p.facts?.split(" · ")[0] ?? "";
  return first && !/\d|people/.test(first) ? `${first} company` : "Locked company";
}
const FITS = /your ideal client/;
/** What it is, without what stands above it already. */
const bare = (p: DayPick) => (p.co.name ? p.facts : p.facts?.split(" · ").slice(1).join(" · ")) ?? "";
/** One fact is said one way: "Hiring for Sales", never "Hiring for Sales now" on the card beside it. */
const still = (s: string) => s.replace(/^(Hiring for .+) now$/, "$1");
/** Under its name: "Hiring a fractional CRO". The name is above it already. */
export function reasonOf(p: DayPick): string {
  const it = p.co.name ?? "This company";
  // Nothing on file but what it is.
  if (/^You haven't added /.test(p.head)) return bare(p);
  // Fitting is the title of the row they are in: the card says what is on file.
  if (FITS.test(p.head)) return still((p.why ?? bare(p)).replace(/\.$/, ""));
  const cut = p.head.startsWith(`${it} `) ? p.head.slice(it.length + 1).replace(/^is (?=\w+ing\b|similar )/, "") : p.head;
  return still(up(cut).replace(/\.$/, ""));
}
export function cardsHead(ps: readonly Pick<DayPick, "fits">[], more: boolean): string {
  const n = ps.length;
  return `${n} ${more ? "more " : ""}${n === 1 ? "company" : "companies"} ${ps.every((p) => p.fits) ? (n === 1 ? "that fits you" : "that fit you") : "to go after"}`;
}
/** `of` is the whole path from the first day on: it never changes, and the number left never grows. With steps put away, the words count what the mountain draws. */
export function stepsHead(done: number, of: number, left = of - done): string {
  return left <= 3 && left === of - done ? `Only ${left} ${left === 1 ? "step" : "steps"} left.` : done ? `You've done ${done} of ${of} steps.` : "Your path to your first client.";
}

/** The path without the steps they put away. `of` stays the whole path, `left` is what is still open. `next` is null once every step is done or put away. */
export function stepsLeft(j: Pick<Journey, "steps" | "next">, off: readonly string[]): Journey & { left: number } {
  const steps = j.steps.filter((s) => s.done || !off.includes(askOf(s.key))).map((s, k) => ({ ...s, n: k + 1 }));
  const open = steps.filter((s) => !s.done);
  return { steps, done: steps.length - open.length, of: j.steps.length, left: open.length, next: open.find((s) => s.key === j.next?.key) ?? open.find((s) => s.wait !== "waiting") ?? open[0] ?? null, extras: [] };
}
/** From this many open deals on, the way up is their own pipeline and the steps are one small link. */
export const OWN_DEALS = 3;
export const stepsLink = (n: number) => `${n} ${n === 1 ? "step" : "steps"} left`;
/** Their network was put away, or put off today in the guided session: the example map doesn't ask for it. */
export const networkAway = (off: readonly string[], session: Pick<SessionMe, "rest"> | undefined): boolean => off.includes("network") || !!session?.rest?.includes("people");

/* ---------- the map ---------- */

export interface MapSay {
  kind: "known" | "locked" | "example" | "none";
  h: string;
  button: string;
  /** What the button does: the map, or the step that connects their network. */
  go: "map" | "network";
}
/**
 * The owner's rule of Dec 23 (lib/paths/ties.ts): a LinkedIn connection never in touch is never someone they know. "You know people"
 * only when everyone counted has been in touch: a locked one can't be checked here, so with one of those it is a connection.
 */
export function mapWords(x: { rows: readonly Pick<WarmRow, "direct" | "level" | "via">[]; locked: number; total: number; own: { google: boolean; linkedin: boolean; csv: boolean } }): MapSay {
  const n = x.total;
  if (!n) {
    if (!x.own.google) return { kind: "example", h: "See who can introduce you.", button: "Connect Google", go: "network" };
    if (!x.own.linkedin) return { kind: "example", h: "See who can introduce you.", button: "Add LinkedIn", go: "network" };
    return { kind: "none", h: "See your companies on your map.", button: "See your map", go: "map" };
  }
  const warm = x.rows.filter((r) => r.level === "warm").length;
  // How many of the locked ones rest on someone they have been in touch with isn't known here: left out, so the words stay true of both.
  const count = { n, touch: x.locked ? null : warm };
  const all = allInTouch(count);
  // One who works somewhere else is never "at" the company.
  const h = x.rows.some((r) => !r.direct) || (x.locked && !x.rows.length) ? introsAt(count) : tiesAt(count);
  return { kind: x.rows.length ? "known" : "locked", h: `${h}.`, button: all ? "See who you know" : "See your connections", go: "map" };
}
