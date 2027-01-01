/**
 * Who reads a picked file: an agreement reader behind this one interface, so lib/gdrive knows none of its rules or words. The
 * reader asks the member's one yes before anything is sent to Anthropic, keeps its own monthly count, and leaves a draft in Money.
 * A test puts a stand-in here (useReader).
 */
import type { NotUsed } from "../moneySow/words";

export type ReadAnswer = { ok: true; id: string; name: string | null; note?: string } | ({ ok: false; agree?: unknown } & Pick<NotUsed, "code"> & Partial<NotUsed>);
export interface AgreementReader {
  on(): boolean;
  /** The one question, while it is still to be asked. Null: answered, or nothing would be sent. */
  ask(token: string | null): Promise<unknown | null>;
  read(token: string | null, file: { name: string; buf: Buffer }, o: { agree?: boolean; rules?: boolean; opened?: () => void; drive?: true }): Promise<ReadAnswer>;
  /** Why a file can't be used, in the member's words. */
  no(code: NotUsed["code"], file?: string): NotUsed;
}
let standIn: AgreementReader | null = null;
/** Tests only. */
export const useReader = (r: AgreementReader | null): void => void (standIn = r);

export async function reader(): Promise<AgreementReader> {
  if (standIn) return standIn;
  const [{ moneySowOn }, R, W] = await Promise.all([import("../moneySow/flag"), import("../moneySow/read"), import("../moneySow/words")]);
  return { on: moneySowOn, ask: async (t) => (await R.sowPage(t))?.agree ?? null, read: (t, f, o) => R.readSow(t, f, o), no: (c, f) => W.notUsed(c, f) };
}
