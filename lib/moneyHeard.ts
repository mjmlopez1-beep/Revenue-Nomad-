/**
 * Amounts for Earned that the member's own Claude or ChatGPT sent (draft_my_clients, lib/moneyBuild.ts), waiting for "Use these
 * amounts". Each has where it came from. None is in any number, and none takes the place of what the member typed without a tap.
 *
 *   freshHeard   the ones still waiting (14 days)
 *   sweepHeard   takes the old ones out of the book
 *   rowOf        whose row an amount is for; null: a name that is not on the page, so the member is asked
 *   asksFirst    a matched amount beside one that is there: its own card asks
 *   cellOf       what waits for one month of one row: two amounts, as two names matched to one client have, are one sum
 *
 * Pure: the browser runs the same code.
 */
import type { HeardCell, MoneyBook, MoneySource, ToldAmount } from "./moneyTypes";
import { sameClient } from "./moneySow/same";

const HEARD_DAYS = 14;
/** The most amounts one member can have waiting: two years of months for 25 clients. */
export const HEARD_MAX = 600;
export const freshHeard = (list: readonly ToldAmount[] | undefined, nowMs: number): ToldAmount[] => (list ?? []).filter((x) => nowMs - Date.parse(x.at) < HEARD_DAYS * 86_400_000);
export function sweepHeard(book: Pick<MoneyBook, "heard">, nowMs: number): void {
  if (book.heard) book.heard = freshHeard(book.heard, nowMs).slice(-HEARD_MAX);
}
export const rowOf = (s: Pick<MoneySource, "clients" | "payers">, x: Pick<ToldAmount, "name" | "row">): string | null => {
  const all = [...s.clients, ...(s.payers ?? [])];
  if (x.row === "other" || (x.row && all.some((c) => c.id === x.row))) return x.row;
  return all.find((c) => sameClient(c.name, x.name))?.id ?? null;
};
/** An amount of another name that the member matched to this row, for a month that has one there: is it that money, or more? Only the member knows, so no tap for many takes it. */
export const asksFirst = (list: readonly ToldAmount[], there: number | null): boolean => !!there && list.some((x) => !!x.row);
export function cellOf(list: readonly ToldAmount[]): HeardCell | null {
  if (!list.length) return null;
  return { ...list[0], ids: list.map((x) => x.id), cents: list.reduce((n, x) => n + x.cents, 0), source: [...new Set(list.map((x) => x.source))].join(", ") };
}
