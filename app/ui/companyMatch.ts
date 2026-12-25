/**
 * The company field's pure parts (CompanyField.tsx draws it; FindSeats and set-up read them too), kept apart so
 * scripts/test-onbfix.mts can check them without a browser: a locked company in words, and what a typed name
 * settles on when the member leaves the field without picking.
 */

/** One company on file for a partial name, as the server gives it (lib/table.ts companyMatches). */
import { hostOf, nameFromHost } from "@/lib/companyDirectory";

export interface OnFile {
  id: string;
  name: string | null;
  website: string | null;
  industry: string | null;
  employees: string | null;
  /** Its whole name starts with what was typed ("quill" is Quill Analytics), not only a later word. */
  starts?: boolean;
  /** Its whole name is what was typed, case, accents and spacing aside. */
  exact?: boolean;
}

/**
 * The companies on file a company field may show for what was typed: only the ones the member can see by name.
 * A locked company comes from the server described, never named (owner decision 2026-12-06 #1), and a row that reads
 * "A company on Merlin" is not something the member can tell is theirs, so the field never offers or picks one.
 * Typing that company's whole name or its website still finds it by name (the lookup by exact name, on the server).
 */
export const namedOnFile = (matches: readonly OnFile[] | null | undefined): OnFile[] => (matches ?? []).filter((m) => !!m.name);

/**
 * What a typed name settles on when the member leaves the field without picking: the one company on file whose whole
 * name is what they typed ("Quill Analytics" is Quill Analytics on file, never a second company). A company whose name
 * only starts with it ("Northpeak" and Northpeak Labs) may be a different client, so the member is asked ("ask"),
 * never guessed for (re-audit R2). None: what they typed is a new company, taken as typed.
 */
export function settleOnFile(matches: readonly OnFile[] | null | undefined): { pick: OnFile } | { ask: true } | null {
  const list = matches ?? [];
  const exact = list.filter((m) => m.exact);
  if (exact.length === 1) return { pick: exact[0] };
  return exact.length > 1 || list.some((m) => m.starts) ? { ask: true } : null;
}

/** One row of a company field's suggestions. */
export interface FieldOption {
  key: string;
  name: string;
  website: string | null;
  /** The company on Merlin it is (its public id), when it is one on file the member can see. */
  id?: string;
  /** What the second line says. */
  sub: string;
}
const foldCo = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * A company field's suggestions for what was typed, best first, every one by name: the companies on Merlin the member
 * can see (the server's matches, then the page's own list), the bundled directory of well-known ones, the website as
 * typed, and last the text itself ("Add it as you typed it"). The first row is what Enter takes, so it is always a
 * company the member can read, or their own words. A locked match is never a row (namedOnFile).
 */
export function fieldOptions(a: {
  text: string;
  host: string | null;
  onFile?: readonly OnFile[] | null;
  known?: readonly { name: string; domain: string | null; hidden?: boolean }[];
  directory?: readonly { name: string; domain: string }[];
  /** The name a website nobody lists gave itself, else one read off its host. */
  siteName?: string | null;
  /**
   * Merlin's answer for what was typed is still on its way: no "add it" row yet, so the field never offers a company
   * on file as new for a moment before the match lands (stress test, Dec 21, 2026).
   */
  waiting?: boolean;
}): FieldOption[] {
  const q = a.text.trim();
  if (q.length < 2) return [];
  const out: FieldOption[] = [];
  const seen = new Set<string>();
  const add = (o: FieldOption) => {
    const keys = [o.id ? `id:${o.id}` : null, o.website, foldCo(o.name)].filter((x): x is string => !!x);
    if (keys.some((k) => seen.has(k))) return;
    for (const k of keys) seen.add(k);
    out.push(o);
  };
  const fq = foldCo(q);
  for (const m of namedOnFile(a.onFile)) add({ key: `m:${m.id}`, id: m.id, name: m.name!, website: m.website, sub: m.website ? `${m.website} · on Merlin` : "On Merlin" });
  let nKnown = 0;
  for (const c of a.known ?? []) {
    if (c.hidden || !c.name) continue;
    if (!(fq && foldCo(c.name).includes(fq)) && !(a.host && c.domain === a.host)) continue;
    add({ key: `k:${c.name}`, name: c.name, website: c.domain, sub: c.domain ? `${c.domain} · on Merlin` : "On Merlin" });
    if (++nKnown >= 3) break;
  }
  for (const c of a.directory ?? []) add({ key: `d:${c.domain}`, name: c.name, website: c.domain, sub: c.domain });
  if (a.waiting) return out.slice(0, 7);
  if (a.host && !out.length) add({ key: `h:${a.host}`, name: a.siteName || a.host, website: a.host, sub: `${a.host} · add it` });
  if (!a.host && !out.some((o) => foldCo(o.name) === fq)) add({ key: `t:${q}`, name: q, website: null, sub: "Add it as you typed it" });
  return out.slice(0, 7);
}
/** Said under the field when a typed name could be a company on file. */
export const PICK_ONE_SAY = "That may be a company already on Merlin. Pick yours from the list, or add it as you typed it.";
/** A locked company in words: "A software company". Never its name. */
export function lockedWords(m: Pick<OnFile, "industry">): string {
  const ind = (m.industry ?? "").replace(" (all)", "").trim();
  if (!ind) return "A company on Merlin";
  const word = ind.split(" ").map((w) => (/[A-Z].*[A-Z]/.test(w) ? w : w.toLowerCase())).join(" ");
  return `${/^[aeiou]/i.test(word) ? "An" : "A"} ${word} company`;
}

/**
 * Words left in a company box, taken as the member typed them (CLAUDE.md: never refuse a reasonable entry): a
 * website reads as the company at that website, anything else as the name. Null under two characters.
 */
export function typedCompany(text: string): { name: string; website: string | null } | null {
  const q = text.trim();
  if (q.length < 2) return null;
  const host = hostOf(q);
  return host ? { name: nameFromHost(host), website: host } : { name: q, website: null };
}
