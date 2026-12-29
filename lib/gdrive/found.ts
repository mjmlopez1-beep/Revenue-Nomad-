/**
 * The clients found in a member's agreements and still to be checked, as set-up shows them: who, the member's role, the pay and the
 * months, and what is signed for the next 12 months. Read from their own drafts in Money by Money's own rules, so the two say the
 * same. Nothing is kept here and nothing counts yet. Pure.
 */
import { applyMoney } from "../moneyBook";
import { moneyPage } from "../moneyPage";
import { asksLeft } from "../moneySow/draft";
import { payWords } from "../moneySow/words";
import type { MoneyPage, MoneySource, SowDraft, TermInput } from "../moneyTypes";
import { functionOf } from "../tableFields";
import { signedOf, type SignedPay } from "./signed";

export interface FoundClient {
  /** The draft it is in Money. */
  id: string;
  /** Null: the file does not say who the client is. */
  name: string | null;
  site?: string;
  role?: string;
  /** The function that role is in. */
  fn?: string;
  /** "$6,500 a month". Left out when the file does not say it whole. */
  pays?: string;
  /** "2026-04". `end` left out: it runs on. */
  start?: string;
  end?: string;
  /** What it has signed in each of the next 12 months, in cents. Left out with a question open. */
  months?: number[];
  /** Questions Money asks before it counts. */
  left: number;
  /** From a file in Google Drive, so it goes to the member's Money and nowhere else. */
  drive?: true;
}
export function foundOf(drafts: readonly SowDraft[], roles: ReadonlyMap<string, string>, today: string): { found: FoundClient[]; signed: SignedPay | null } {
  let book: MoneySource = { today, clients: [], deals: [], goal: [], suggestions: [], later: {}, drafts: [...drafts] };
  const pays = new Map<string, string>();
  const each = new Map<string, number[]>();
  for (const d of drafts) {
    if (asksLeft(d)) continue;
    // Each one alone, so a second agreement with a client does not hide the first one's price.
    const one = applyMoney({ ...book, clients: [], drafts: [d] }, { op: "keepDraft", id: d.id }, { id: d.id, at: `${today}T12:00:00.000Z` });
    if (one.ok) {
      const p = moneyPage(one.source);
      const c = p.clients[0] ?? p.past[0];
      if (c?.pays) pays.set(d.id, c.pays);
      each.set(d.id, p.months.map((m) => m.committed + m.once));
    }
    const r = applyMoney(book, { op: "keepDraft", id: d.id }, { id: d.id, at: `${today}T12:00:00.000Z` });
    if (r.ok) book = r.source;
  }
  const found = drafts.map((d): FoundClient => {
    const role = d.role ?? roles.get(d.id);
    const fn = role ? functionOf(role) : null;
    const { kind, cents, every, start, until, unsure } = d.term;
    const whole = pays.get(d.id) ?? (kind === "retainer" && cents && (every ?? 1) === 1 && !unsure?.length && !d.asks.some((a) => a.type === "money") ? payWords(cents, "month") : undefined);
    return { id: d.id, name: d.name, ...(d.site ? { site: d.site } : {}), ...(role ? { role } : {}), ...(fn ? { fn } : {}), ...(whole ? { pays: whole } : {}), ...(start ? { start: start.slice(0, 7) } : {}), ...(until ? { end: until.slice(0, 7) } : {}), ...(each.has(d.id) ? { months: each.get(d.id) } : {}), left: asksLeft(d), ...(d.drive ? { drive: true as const } : {}) };
  });
  if (!book.clients.length) return { found, signed: null };
  const p = moneyPage(book);
  return { found, signed: signedOf(p.months.map((m) => ({ short: m.short, name: m.name, cents: m.committed + m.once }))) };
}

/**
 * The drafts as the chart draws them: a page with a row for each, as it would pay once kept (`set`: what its boxes say now). Each is
 * worked out alone. With a question left, a price and a start the file does give are drawn as read. One with no price has no row.
 * Never the member's own page: nothing here counts.
 */
export function draftsPage(drafts: readonly { d: SowDraft; set?: TermInput }[], today: string): MoneyPage {
  const none: MoneySource = { today, clients: [], deals: [], goal: [], suggestions: [], later: {}, drafts: [] };
  const at = `${today}T12:00:00.000Z`;
  const rows = drafts.flatMap(({ d, set }) => {
    const { cents, start, kind } = d.term;
    const { replaces: _r, clientId: _c, ...own } = d;
    const kept = asksLeft(d) ? null : applyMoney({ ...none, drafts: [own] }, { op: "keepDraft", id: d.id, ...(set ? { set } : {}) }, { id: d.id, at });
    const asRead = cents && start && kind === "retainer" && !d.asks.some((a) => a.type === "money");
    const book: MoneySource | null = kept?.ok ? kept.source : asRead ? { ...none, clients: [{ id: d.id, name: d.name ?? "", from: d.from, at, terms: [{ ...d.term, id: d.id, kind, cents }] }] } : null;
    const row = book && moneyPage(book).rows[0];
    return row ? [{ ...row, id: d.id, face: { ...row.face, short: d.name ?? d.file ?? "This client" } }] : [];
  });
  return { ...moneyPage(none), rows };
}
