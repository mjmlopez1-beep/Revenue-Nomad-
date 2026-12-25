/**
 * Clients read from an SOW, or sent by an app, waiting for "Looks right": the three things Money asks of a draft.
 *
 *   freshDrafts   the ones still waiting (14 days), as they read today beside the clients on file
 *   sweepDrafts   takes the old ones out of the book
 *   finishDraft   the agreement, once every question is answered; or the question that is still open
 *
 * A plain version of each, enough for a draft whose questions are answered by its own buttons. The reader has the full ones
 * (lib/moneySow/draft.ts), and this file hands over to them once both are in.
 *
 * Pure: the browser runs the same code.
 */
import type { BookTerm, MoneyBook, SowAnswers, SowDone, SowDraft } from "./moneyTypes";
import { NO } from "./moneyWords";

const KEPT_MS = 14 * 86_400_000;

export const freshDrafts = (book: Pick<MoneyBook, "clients" | "drafts">, nowMs: number): SowDraft[] => (book.drafts ?? []).filter((d) => !(nowMs - Date.parse(d.at) >= KEPT_MS));

/** True when something went. */
export function sweepDrafts(book: MoneyBook, nowMs: number): boolean {
  const left = freshDrafts(book, nowMs);
  if (!book.drafts || left.length === book.drafts.length) return false;
  if (left.length) book.drafts = left;
  else delete book.drafts;
  return true;
}

export function finishDraft(d: SowDraft, answers: SowAnswers, change: { set?: Partial<BookTerm>; name?: string; site?: string } = {}): SowDone {
  let name = change.name ?? d.name;
  let term: Partial<BookTerm> = { ...d.term };
  for (const a of d.asks) {
    if (
      (Array.isArray(a.when) ? a.when : a.when ? [a.when] : []).some((w) => {
        const on = answers[w.k];
        return on ? "pick" in on && w.not?.includes(on.pick) : !w.free;
      })
    )
      continue;
    const v = answers[a.k];
    const said = v && "pick" in v ? a.choices[v.pick]?.set : undefined;
    if (said) {
      const { name: who, ...set } = said;
      if (who && !change.name) name = who;
      term = { ...term, ...set };
    } else if (v && "value" in v && a.type === "name") name = change.name ?? String(v.value);
    else if (!(a.field && change.set && a.field in change.set)) return { ok: false, say: a.q };
  }
  if (!name?.trim()) return { ok: false, say: NO.name };
  term = { ...term, ...change.set };
  return { ok: true, name, ...(change.site ?? d.site ? { site: change.site ?? d.site } : {}), ...(d.companyId ? { companyId: d.companyId } : {}), ...(d.clientId ? { clientId: d.clientId } : {}), term: { kind: "retainer", cents: 0, ...term, id: d.id }, ...(d.also ? { also: { kind: "project", cents: 0, ...d.also, id: `${d.id}_2` } } : {}) };
}
