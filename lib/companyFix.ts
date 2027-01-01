/**
 * "Change company" (owner, Dec 30, 2026): a client or a deal that was put under the wrong name moves to the right company. Its
 * money, dates, terms, history, notes and people stay with it.
 *
 * The wrong company itself: when this member's own tap put it on Merlin and nobody else uses it, it takes the right name, or goes
 * when the right company is on file already. When anything of anyone else's is there it stays as it is, and only this member's own
 * client or deal moves. In doubt it stays. Nothing here logs a name.
 *
 *   ownCompany(...)   whether this member alone put it there and uses it (lib/orphanCompanies.ts has the rules)
 *   nameAnew(...)     it takes the right name
 *   dropWrong(...)    it goes, once nothing of the member's own is left there
 *   putCompany(...)   Undo of either
 */
import { readOf } from "./cow";
import { mentionsAny, onlyTheirs, removeOrphans } from "./orphanCompanies";
import { companyKey } from "./scan/clean";
import { siteKey } from "./tableFields";
import { tableInternals as T, UNNAMED_MEMBER, type CompanyRow, type Seed, type State } from "./table";

type Values = State["values"];
/** A company as it was before a change, and how the change left it. `now` null: it went. */
export interface Fixed {
  row: CompanyRow;
  values: Values;
  now: { name: string; site: string | null } | null;
}

const at = (id: string) => `${id}.`;
/** What a website is known by here: LinkedIn's own, on a host many share, by itself. */
const siteBy = (site: string | null | undefined): string | null => siteKey(site) || site || null;
const siteOf = (s: State, id: string): string | null => siteBy(s.values[`${id}.website`]?.value);
const kept = (s: State, id: string): Fixed | null => {
  const row = s.companies.find((c) => c.id === id);
  return row ? { row: { ...row }, values: Object.fromEntries(Object.entries(s.values).filter(([k]) => k.startsWith(at(id)))), now: null } : null;
};

/** `made`: the member's own Money says this company came from their tap there, where the row itself names nobody. */
export function ownCompany(draft: State, seed: Seed, memberId: string, id: string, made: boolean): boolean {
  const s = readOf(draft);
  const row = s.companies.find((c) => c.id === id);
  if (!row || !(row.by === memberId || (made && row.by === UNNAMED_MEMBER))) return false;
  if (!onlyTheirs(s, seed, memberId, id, new Set([memberId, UNNAMED_MEMBER]))) return false;
  // Somebody else typed the same name in their own Money or on a case: theirs too, though nothing links it.
  const key = companyKey(row.name);
  const same = (name: string | undefined) => !!name && companyKey(name) === key;
  for (const [who, b] of Object.entries(s.money ?? {})) if (who !== memberId && [...b.clients, ...(b.payers ?? [])].some((c) => same(c.name))) return false;
  for (const [who, list] of Object.entries(s.evidence ?? {})) if (who !== memberId && list.some((c) => same(c.clientName))) return false;
  return true;
}

/** The company takes the right name and website. Null: it can't (the name is no company's, or it is on file already). */
export function nameAnew(seed: Seed, s: State, id: string, name: string, site: string | undefined): Fixed | null {
  const was = kept(readOf(s), id);
  const next = was && T.nameToAdd(seed, s, name, site, id);
  if (!was || !next) return null;
  const row = s.companies.find((c) => c.id === id)!;
  row.name = next.name;
  delete row.clean;
  const host = siteBy(next.site);
  // What was read off the wrong company's website is not about this one.
  if (host !== siteBy(was.values[`${id}.website`]?.value)) {
    for (const [k, v] of Object.entries(was.values)) if (["website", "found"].includes(v.by) || k === `${id}.website`) delete s.values[k];
    if (s.about?.companies[id]) delete s.about.companies[id];
    if (s.websites?.companies[id]) delete s.websites.companies[id];
    if (next.site) s.values[`${id}.website`] = { value: next.site, by: was.row.by, at: was.row.at, status: "live" };
  }
  return { ...was, now: { name: next.name, site: host } };
}

/** Whether anything of the member's own is still at this company: a deal, a client, a follow, a note, a case, a paper, a seat or a person. */
function stillTheirs(s: State, memberId: string, id: string): boolean {
  if (s.engagements.some((e) => e.companyId === id) || s.contacts.some((c) => c.companyId === id)) return true;
  const ids = new Set([id, T.pubId(id)]);
  const deals = (s.pipeline?.[memberId]?.entries ?? []).map(({ markUndo: _undo, ...e }) => e);
  const mine = (list: readonly { memberId: string }[] | undefined) => (list ?? []).filter((x) => x.memberId === memberId);
  return mentionsAny([deals, s.money?.[memberId]?.clients, s.follows[memberId], s.companyNotes?.[memberId], s.evidence?.[memberId], mine(s.proposals), mine(s.documents)], ids);
}
/** The wrong company goes, once nothing of the member's own is left there. Null: it stays. */
export function dropWrong(s: State, memberId: string, id: string): Fixed | null {
  const now = readOf(s);
  const was = kept(now, id);
  if (!was || stillTheirs(now, memberId, id)) return null;
  removeOrphans(s, memberId, [id]);
  return was;
}

/** Undo: the company is as it was, unless something changed there since. */
export function putCompany(s: State, x: Fixed): void {
  const row = s.companies.find((c) => c.id === x.row.id);
  if (!row) {
    if (x.now) return;
    s.companies.push({ ...x.row });
  } else {
    if (!x.now || row.name !== x.now.name || siteOf(s, row.id) !== x.now.site) return;
    Object.assign(row, x.row);
    delete s.values[`${row.id}.website`];
  }
  for (const [k, v] of Object.entries(x.values)) s.values[k] ??= v;
}
