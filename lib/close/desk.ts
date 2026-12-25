/**
 * Deal desk, the reading side (pure: no Node imports, no state): what a client did on a proposal
 * shared from the new Proposals (RN_PROPOSALS3), from the same record the signing page's beacons
 * already keep (lib/close/activity.ts, types.ts ItemActivity). One record, one tracker.
 *
 *   deskEventsOf   after a beacon: the workflow events it sets off (reopened, pricing, newreader, addonoff)
 *   deskTickOf     on the scheduler's tick: not opened since Share, the accept form left unfinished
 *   deskViewOf     the member's Activity panel: facts only, in words (no scores, no odds)
 *   deskLineOf     the list row's one line: the strongest fact
 *
 * The member's own visits, previews and Present never reach the record (the beacon route refuses the
 * member's own session, and the editor's pages don't send beacons). Activity goes to the member only.
 */
import { agoWords, minSentence, ordinal, pricingVisits, timesWords, totalMs, totalVisits, type BeaconEvent, type BeaconResult } from "./activity";
import { CAPS, type ItemActivity } from "./types";
import type { DeskTrigger } from "../workflows/desk";
import { ownOf } from "../ownKeys";

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** What counts before a beacon, to see what it changed. */
export interface DeskSnap {
  visits: number;
  pricing: number;
}
export const snapOf = (a: ItemActivity | null | undefined): DeskSnap => (a ? { visits: totalVisits(a), pricing: pricingVisits(a).n } : { visits: 0, pricing: 0 });

export interface DeskEvent {
  trigger: DeskTrigger;
  /** How far it has got: days, times or hours (1 for the ones without a threshold). */
  n: number;
  /** An add-on's name (addonoff). */
  label?: string;
}

/**
 * The events one beacon sets off, read after it was added. `defaultOn`: add-ons the page shows
 * ticked to begin with (unticking one counts as ticked, then unticked).
 */
export function deskEventsOf(before: DeskSnap, a: ItemActivity, events: BeaconEvent[], r: BeaconResult, defaultOn: Set<string> = new Set()): DeskEvent[] {
  const out: DeskEvent[] = [];
  const visits = totalVisits(a);
  if (r.newVisit && visits > before.visits && visits >= 2) out.push({ trigger: "reopened", n: visits });
  const pv = pricingVisits(a).n;
  if (pv > before.pricing) out.push({ trigger: "pricing", n: pv });
  if (r.newReader && !r.reader.signer) out.push({ trigger: "newreader", n: 1 });
  for (const e of events)
    if (e.t === "addon" && !e.on) {
      const agg = ownOf(a.addons, e.id);
      if (agg && (agg.on > 0 || defaultOn.has(e.id)) && !out.some((x) => x.trigger === "addonoff")) out.push({ trigger: "addonoff", n: 1, label: agg.label });
    }
  return out;
}

/** On the scheduler's tick, for a live link: never opened since it was shared (days), or the accept form left unfinished (hours). */
export function deskTickOf(a: ItemActivity | null | undefined, link: { id: string; sentAt: string; viewedAt?: string | null }, nowMs: number): DeskEvent[] {
  const out: DeskEvent[] = [];
  const opened = !!link.viewedAt || !!a?.readers.some((r) => r.link === link.id);
  const days = Math.floor((nowMs - Date.parse(link.sentAt)) / DAY);
  if (!opened && Number.isFinite(days) && days >= 1) out.push({ trigger: "unopened", n: days });
  const f = a?.form;
  const hours = f ? Math.floor((nowMs - Date.parse(f.at)) / HOUR) : 0;
  if (f && a?.readers.some((r) => r.id === f.r && r.link === link.id) && hours >= 1) out.push({ trigger: "stalled", n: hours });
  return out;
}

/* ---------- what the member reads ---------- */

export interface DeskView {
  /** Opened at all. */
  opened: boolean;
  opens: number;
  readers: { who: string; isNew: boolean; visits: number; time: string; last: string; device: string | null }[];
  lastAt: string | null;
  last: string;
  /** Time per section, the most read first: minutes in words. */
  sections: { label: string; time: string; pricing: boolean }[];
  pricing: string | null;
  plans: { label: string; words: string }[];
  addons: { label: string; words: string }[];
  form: string | null;
  downloads: string | null;
  /** The one line for the list. */
  line: string | null;
}

/** A label the page cut at its limit ends on a whole word, with an ellipsis. */
const cut = (l: string) => (l.length >= CAPS.label ? `${l.replace(/\s+\S*$/, "")}…` : l);
const DEV: Record<string, string> = { phone: "on a phone", tablet: "on a tablet", computer: "on a computer" };

/** The member's Activity panel. `signer`: the signer's name (their first name names the link's first reader); `done`: accepted or declined. */
export function deskViewOf(a: ItemActivity | null | undefined, o: { signer: string; done: boolean; nowMs: number }): DeskView {
  const first = String(o.signer ?? "").trim().split(/\s+/)[0] || "The signer";
  if (!a || !a.readers.length)
    return { opened: false, opens: 0, readers: [], lastAt: null, last: "Not opened yet", sections: [], pricing: null, plans: [], addons: [], form: null, downloads: a?.downloads.length ? downloadWords(a.downloads.length) : null, line: null };
  const others = a.readers.filter((r) => !r.signer);
  const readers = a.readers.map((r) => ({
    who: r.signer ? first : others.length > 1 ? `Someone new, the ${ordinal(others.indexOf(r) + 2)} reader` : "Someone new",
    isNew: !r.signer,
    visits: r.visits,
    time: minSentence(r.ms),
    last: agoWords(r.lastAt, o.nowMs),
    device: r.device ? DEV[r.device] ?? null : null,
  }));
  const lastAt = a.readers.map((r) => r.lastAt).sort().pop() ?? null;
  const sections = Object.values(a.sections)
    .filter((x) => x.ms >= 1000)
    .sort((x, y) => y.ms - x.ms)
    .map((x) => ({ label: cut(x.label), time: minSentence(x.ms), pricing: !!x.pricing }));
  const pv = pricingVisits(a).n;
  const plans = Object.values(a.options)
    .filter((x) => x.picks > 0 || x.ms >= 5_000)
    .sort((x, y) => y.picks - x.picks || y.ms - x.ms)
    .map((x) => ({ label: x.label, words: [x.ms >= 5_000 ? `looked at for ${minSentence(x.ms)}` : "", x.picks ? `picked ${timesWords(x.picks)}` : ""].filter(Boolean).join(", ") }));
  const addons = Object.values(a.addons).map((x) => ({ label: x.label, words: addonWords(x) }));
  const form = a.form && !o.done ? `Accept form opened ${agoWords(a.form.at, o.nowMs)}, not finished` : a.form && o.done ? "Accept form opened and finished" : null;
  return {
    opened: true,
    opens: totalVisits(a),
    readers,
    lastAt,
    last: `Last opened ${agoWords(lastAt, o.nowMs)}`,
    sections,
    pricing: pv ? (pv === 1 ? "On the pricing once" : `Back on the pricing ${timesWords(pv)}`) : null,
    plans,
    addons,
    form,
    downloads: a.downloads.length ? downloadWords(a.downloads.length) : null,
    line: strongest(a, { done: o.done, nowMs: o.nowMs, pv }),
  };
}
const downloadWords = (n: number) => `Signed PDF downloaded ${timesWords(n)}`;
function addonWords(x: { on: number; off: number; now: boolean }): string {
  if (x.on && x.off) return x.now ? "Ticked, unticked, then ticked again" : "Ticked, then unticked";
  if (x.off) return "Unticked";
  return "Ticked";
}

/** The strongest fact, first that holds: the form left unfinished, back on pricing, someone new, an add-on unticked, opened again and again, opened. */
function strongest(a: ItemActivity, o: { done: boolean; nowMs: number; pv: number }): string | null {
  if (a.form && !o.done) return "Opened the accept form, not finished";
  if (o.pv >= 2) return `Back on pricing ${timesWords(o.pv)}`;
  const others = a.readers.filter((r) => !r.signer).length;
  if (others) return others === 1 ? "Opened by someone new" : `Opened by ${others} new people`;
  const off = Object.values(a.addons).find((x) => x.on && x.off && !x.now);
  if (off) return `Unticked ${off.label}`;
  const v = totalVisits(a);
  if (v >= 2) return `Opened ${timesWords(v)}`;
  if (o.pv === 1) return "Read the pricing";
  return totalMs(a) >= 60_000 ? `Read for ${minSentence(totalMs(a))}` : "Opened once";
}

/** The list row: when it was last opened, in words, and the strongest fact. Null before it is opened. */
export function deskLineOf(a: ItemActivity | null | undefined, o: { done: boolean; nowMs: number }): { last: string; line: string | null } | null {
  if (!a || !a.readers.length) return null;
  const lastAt = a.readers.map((r) => r.lastAt).sort().pop() ?? null;
  return { last: `Opened ${agoWords(lastAt, o.nowMs)}`, line: strongest(a, { ...o, pv: pricingVisits(a).n }) };
}
