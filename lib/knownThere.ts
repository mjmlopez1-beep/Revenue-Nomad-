/**
 * The best person a member knows at each company, from their own sources (Google, their LinkedIn file, a contacts file): the guided
 * first session (sessionPage.ts) and the first Home (firstdayPage.ts) name the same one. For that member alone.
 */
import { foundFor, foundReady, hasSources, knowsBy } from "./paths";
import type { Member, Seed, State } from "./table";

export interface KnownOne {
  who: string;
  title: string | null;
  /** "4 meetings, last in October" */
  how: string;
}
/** Null: they brought no sources. `at`: a company, by its own id. `untouched`: nothing passed between them yet. */
export async function knownOf(seed: Seed, s: State, m: Member, nowMs: number) {
  if (!hasSources(s, m.id)) return null;
  await foundReady(seed, s, m, nowMs);
  const f = foundFor(seed, s, m, nowMs);
  const by = knowsBy(seed, s, m, nowMs);
  const at = (id: string): KnownOne | null => {
    const all = (by.get(id) ?? []).flatMap((k) => ((c) => (c ? [{ k, c }] : []))(f.contacts.get(k.key)));
    all.sort((a, b) => Number(a.k.untouched) - Number(b.k.untouched) || Number(b.k.decides) - Number(a.k.decides));
    const x = all[0];
    return x ? { who: x.c.name, title: x.c.title, how: x.c.why } : null;
  };
  return { f, by, at };
}
