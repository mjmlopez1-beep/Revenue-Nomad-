/** What the file process does (child.ts), by name. Everything here is pure: no state, no settings, no network. */
import { Locked, NoText, NotRead, readDoc } from "../proposals/reader";
import { templateOf } from "../proposals/reader/template";
import { firstRead, secondRead } from "../moneySow/open";

export const JOBS = { firstRead, secondRead, readDoc, templateOf };
export type Jobs = typeof JOBS;

/** What the readers say of a file they can't use. Said again on the other side as what it was. */
export const SAID = { Locked, NoText, NotRead };
export type Said = { said: keyof typeof SAID; words: string };
export const saidOf = (e: unknown): Said | null => {
  for (const said of Object.keys(SAID) as (keyof typeof SAID)[]) if (e instanceof SAID[said]) return { said, words: (e as Error).message };
  return null;
};
