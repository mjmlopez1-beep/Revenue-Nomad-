/**
 * The top bar's search, one place for what it finds (app/post/search/GlobalSearch.tsx, the
 * dropdown, and SearchResults.tsx, the page Enter opens). It reads every company, seat and person
 * the member can see, whatever the ideal client, the saved view or the table's filters say: a
 * search for a company never comes back empty because of a filter the member set for browsing.
 * Only `icpOnly` (the results page's own switch, off unless the member turns it on) narrows it.
 *
 * Matching is the table's own (model.ts applyFilters with no filters): it reads only what the
 * member can see, never a locked value, so a locked company is found by its visible facts and is
 * described, never named (lockedLabel), unless the member's plan names it in the lists (the
 * trial's shownName). Accents fold on both sides, a near miss (one letter) of a name still finds it,
 * and the best match comes first (model.ts matchTier). Three letters or fewer are never looked for inside a word.
 */
import type { Me } from "@/lib/tableTypes";
import { hostOf, nameFromHost, suggestCompanies } from "@/lib/companyDirectory";
import { EMPTY_FILTERS, applyFilters, insideOnly, rankByQuery, rowsFor, searchWords, shown, type CoInfo, type Row } from "../model";

export type SearchGroups = { companies: Row[]; people: Row[]; seats: Row[] };

/** Every match, grouped. `icpOnly`: only companies that fit the member's ideal client. */
export function searchAll(infos: CoInfo[], q: string, me: Me, icpOnly = false): SearchGroups {
  if (!searchWords(q).length) return { companies: [], people: [], seats: [] };
  const f = icpOnly ? { ...EMPTY_FILTERS, icp: true } : EMPTY_FILTERS;
  const find = (t: "companies" | "people" | "engagements") => rankByQuery(applyFilters(rowsFor(t, infos), f, "all", q, me, true).rows.filter((r) => !insideOnly(r, q)), q);
  return { companies: find("companies"), people: find("people"), seats: find("engagements") };
}

/** A company's name matches the words typed (a locked company has no name to match, unless shownName gives it one). */
export const nameMatches = (i: CoInfo, q: string) => {
  const toks = searchWords(q);
  return toks.length > 0 && toks.every((t) => i.nameHay.includes(t));
};

/**
 * How a company reads in a result: its name, the name the member's plan already shows in the lists
 * for a locked one (the trial's shownName), or else what it is ("A locked SaaS company").
 */
export function companyLabel(i: CoInfo): string {
  if (!i.c.hidden) return i.c.name;
  if (i.c.shownName) return i.c.shownName;
  const ind = shown(i.c.cells.industry);
  return ind ? `A locked ${ind} company` : "A locked company";
}

/** The line under a company: its free facts (a locked one's teaser), else its website. */
export function companySub(i: CoInfo): string {
  if (i.c.hidden) return i.teaser || "Unlock it to see its name";
  return [shown(i.c.cells.industry), shown(i.c.cells.employees), i.domain].filter(Boolean).join(" · ");
}

/** A person: their name where the member can see it, their title, and where they work. */
export function personLine(r: Row): { title: string; sub: string } {
  const p = r.p!;
  const name = shown(p.cells.name);
  const title = shown(p.cells.title);
  return { title: name ?? (title ? `A ${title}` : "A person"), sub: [name ? title : null, companyLabel(r.i)].filter(Boolean).join(" at ") };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-05" as "May 2026", "2024" as "2024"; anything else as it is. */
export const startWords = (v: string) => {
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(v);
  if (!m) return v;
  return m[2] && +m[2] >= 1 && +m[2] <= 12 ? `${MONTHS[+m[2] - 1]} ${m[1]}` : m[1];
};

/** A seat: the role (or the function), where, and who held it when the member can see that. */
export function seatLine(r: Row): { title: string; sub: string } {
  const e = r.e!;
  const role = shown(e.cells.role) ?? (shown(e.cells.function) ? `${shown(e.cells.function)} seat` : "A fractional seat");
  const who = shown(e.cells.operator);
  const start = shown(e.cells.start);
  const status = shown(e.cells.status);
  const ended = /^ended$/i.test(status ?? "");
  return { title: `${role} at ${companyLabel(r.i)}`, sub: [who, start ? `${ended ? "from" : "since"} ${startWords(start)}` : null, status].filter(Boolean).join(" · ") };
}

/* ---------- "Add it to Merlin" from the search (owner, Dec 12, 2026) ---------- */

/** Folds case, accents, a scheme, "www." and punctuation, so "Acme Inc", "acme, inc." and "ACME INC" meet. */
const foldName = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "");

/**
 * The company the text names exactly, among those the member can see: its name (or the name their plan shows), or
 * its website in any form ("www.acme.com", "https://acme.com/about"). A locked company with no name shown never
 * matches by name. Null when none does: the search then offers to add it.
 */
export function exactCompany(infos: CoInfo[], text: string): CoInfo | null {
  const t = text.trim();
  if (!t) return null;
  const host = hostOf(t);
  const key = foldName(t);
  return (
    infos.find((i) => {
      if (host && i.domain && (i.domain === host || host.endsWith(`.${i.domain}`))) return true;
      const names = [i.c.hidden ? null : i.c.name, i.c.shownName ?? null].filter((x): x is string => !!x);
      return !!key && names.some((n) => foldName(n) === key);
    }) ?? null
  );
}

/** The member typed this company themselves, by this very name, its first words or its website (own.ts): it is never offered as new. */
export function exactOwn(own: readonly { name: string; site?: string }[], text: string): boolean {
  const host = hostOf(text.trim());
  const key = foldName(text);
  const starts = (name: string) => {
    const words = name.trim().split(/\s+/);
    return words.some((_, n) => foldName(words.slice(0, n + 1).join(" ")) === key);
  };
  return own.some((o) => (!!key && starts(o.name)) || (!!host && o.site === host));
}

/**
 * What "Add it to Merlin" sends for the text typed: a name, or a website in any form read as its company
 * ("www.salesforce.com" is Salesforce, salesforce.com). Only the bundled directory (lib/companyDirectory.ts) is
 * asked, so nothing typed leaves Merlin. A name nobody lists goes in as typed; the server refuses only an example
 * or placeholder name, and finds a company already on file by its name or website.
 */
export function addTarget(text: string): { company: string; website: string | null } | null {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length < 2) return null;
  const host = hostOf(t);
  const dir = suggestCompanies(t, 1)[0];
  if (host) return dir ? { company: dir.name, website: dir.domain } : { company: nameFromHost(host), website: host };
  if (dir && foldName(dir.name) === foldName(t)) return { company: dir.name, website: dir.domain };
  return { company: t, website: null };
}
