/** What the readers say of a file they can't use, and of what an app sent: thrown again on this side as what it was there. Pure. */
import { AppProblem } from "../moneySow/words";
import { Locked, NoText, NotRead } from "../proposals/reader/doc";

const SAID = { Locked, NoText, NotRead, AppProblem };
export type Said = { said: keyof typeof SAID; words: string };
export const saidOf = (e: unknown): Said | null => {
  for (const said of Object.keys(SAID) as (keyof typeof SAID)[]) if (e instanceof SAID[said]) return { said, words: (e as Error).message };
  return null;
};
export const saidAgain = (s: Said): Error => new SAID[s.said](s.words);
