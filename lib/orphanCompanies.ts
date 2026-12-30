/**
 * Companies only one member added (Pilot metrics, Close an account; lib/adminClose.ts): when an admin closes
 * an account, Merlin says how many there are and offers to remove them too, unchecked by default.
 *
 * A company counts only when nothing about it came from anyone or anything else. Foolproof by design: when in
 * doubt, the company stays. It counts when
 *  - the member added the company record (State.companies, `by` them) and it is not in the seed;
 *  - every seat and person at it is a record the member added, and none is in the seed;
 *  - every fact on the company, its seats and its people is the member's own, or one Merlin read from the company's
 *    own website (lib/about, lib/websites); never one from the seed, the scan, the starter set or another member;
 *    and nobody else reported, kept, unlocked, confirmed or fixed one;
 *  - nothing else anywhere in the state names it, other than what belongs to the member (their follows, their
 *    pipeline, their credit history): another member's follow, pipeline deal, note, share, message or open, the
 *    scan, a merge, a radar signal all keep it.
 *
 * Removing takes the records and their facts off Merlin, with the website reads about the company, the member's own
 * follows, pipeline deals and waiting seats there. Their credit history stays as it was. Nothing here logs a name.
 */
import type { Seed, State } from "./table";

/** Fact authors that are automatic reads of the company's own website, removed with the company. */
const SITE_BY = new Set(["website", "found"]);
/** The parts checked one by one below; the walk over the rest of the state skips them. */
const CHECKED = new Set(["companies", "engagements", "contacts", "values", "unlocks", "verifications", "confirms"]);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object";
const entityOf = (key: string) => key.slice(0, key.lastIndexOf("."));

/** The company and every seat and person at it, in the state (internal ids). */
function entitiesOf(s: State, companyId: string): { engagements: string[]; contacts: string[] } {
  const engagements = s.engagements.filter((e) => e.companyId === companyId).map((e) => e.id);
  const eSet = new Set(engagements);
  const contacts = s.contacts.filter((c) => c.companyId === companyId || (c.engagementId && eSet.has(c.engagementId))).map((c) => c.id);
  return { engagements, contacts };
}

/** Does this string name one of the ids (the id itself, or a key of one of its facts)? */
function names(str: string, ids: Set<string>): boolean {
  if (ids.has(str)) return true;
  const dot = str.indexOf(".");
  if (dot < 0) return false;
  // A fact key ("<id>.<field>"); ids never hold a dot.
  return ids.has(str.slice(0, str.lastIndexOf("."))) || ids.has(str.slice(0, dot));
}

/** Somewhere under `v` (keys and string values) one of the ids is named. */
function mentions(v: unknown, ids: Set<string>, depth = 0): boolean {
  if (depth > 40) return true; // unexpectedly deep: say yes, so the company stays
  if (typeof v === "string") return names(v, ids);
  if (!isObj(v)) return false;
  if (Array.isArray(v)) return v.some((x) => mentions(x, ids, depth + 1));
  for (const [k, x] of Object.entries(v)) if (names(k, ids) || mentions(x, ids, depth + 1)) return true;
  return false;
}

/** An item that is the member's own row: their credit line, their signal, their waiting seat. */
const ownRow = (x: unknown, memberId: string) => isObj(x) && (x.memberId === memberId || x.by === memberId);

/**
 * Anything outside the parts checked one by one that names the company, a seat or a person there and is not the
 * member's own. A top-level record keyed by member id is the member's own under their key; a top-level list's row is
 * theirs when it says so (memberId or by). Everything else counts against.
 */
function touchedElsewhere(s: State, memberId: string, ids: Set<string>): boolean {
  for (const [top, part] of Object.entries(s as unknown as Obj)) {
    if (CHECKED.has(top) || !isObj(part)) {
      if (!CHECKED.has(top) && typeof part === "string" && names(part, ids)) return true;
      continue;
    }
    if (Array.isArray(part)) {
      for (const row of part) if (!ownRow(row, memberId) && mentions(row, ids)) return true;
      continue;
    }
    if (top === "about" || top === "websites") {
      // The website reads (lib/about, lib/websites), by company id: removed with it. Anything else in them counts.
      for (const [k, v] of Object.entries(part)) {
        if (k === "companies" && isObj(v)) continue;
        if (names(k, ids) || mentions(v, ids)) return true;
      }
      continue;
    }
    for (const [k, v] of Object.entries(part)) {
      if (k === memberId) continue; // the member's own (follows, pipeline, notes, opens): removed or left with their account
      if (names(k, ids) || mentions(v, ids)) return true;
    }
  }
  return false;
}

/** The internal ids of the companies only this member added, by the rules above. Read only. */
export function orphanCompanies(s: State, seed: Seed, memberId: string): string[] {
  const marks = seedIds(seed);
  return s.companies.filter((c) => c.by === memberId && onlyTheirs(s, seed, memberId, c.id, new Set([memberId]), marks)).map((c) => c.id);
}

/** The seed's own ids, read once for a list of companies. */
const seedIds = (seed: Seed) => ({
  cos: new Set(seed.companies.map((c) => c.id)),
  engs: new Set(seed.engagements.map((e) => e.id)),
  people: new Set((seed.contacts ?? []).map((c) => c.id)),
  at: new Set<string>([...seed.engagements.map((e) => e.companyId), ...(seed.contacts ?? []).map((c) => c.companyId ?? "")]),
});
/** Whether nothing about this company came from, or belongs to, anyone but the member. `by`: whose rows and facts count as theirs. */
export function onlyTheirs(s: State, seed: Seed, memberId: string, id: string, by: ReadonlySet<string>, marks = seedIds(seed)): boolean {
  if (marks.cos.has(id) || marks.at.has(id)) return false;
  const { engagements, contacts } = entitiesOf(s, id);
  const eSet = new Set(engagements);
  const cSet = new Set(contacts);
  if (s.engagements.some((e) => eSet.has(e.id) && (!by.has(e.by) || marks.engs.has(e.id)))) return false;
  if (s.contacts.some((p) => cSet.has(p.id) && (!by.has(p.by) || marks.people.has(p.id)))) return false;
  // A person on one of these seats whose record names another company still counts against.
  if (s.contacts.some((p) => p.engagementId && eSet.has(p.engagementId) && p.companyId && p.companyId !== id)) return false;
  const ids = new Set([id, ...engagements, ...contacts]);
  const others = (list: unknown) => Array.isArray(list) && list.some((x) => x !== memberId);
  for (const [k, v] of Object.entries(s.values)) {
    if (!ids.has(entityOf(k))) continue;
    if ((!by.has(v.by) && !SITE_BY.has(v.by)) || (v.reportedBy && v.reportedBy !== memberId) || others(v.reporters) || others(v.kept) || (v.prev && !by.has(v.prev.by))) return false;
  }
  for (const part of [s.unlocks, s.verifications] as Record<string, string[]>[]) {
    for (const [k, list] of Object.entries(part ?? {})) if (ids.has(entityOf(k)) && others(list)) return false;
  }
  for (const [k, rec] of Object.entries(s.confirms ?? {})) if (ids.has(entityOf(k)) && others(rec.win)) return false;
  return !touchedElsewhere(s, memberId, ids);
}
/** Whether any of these parts names one of the ids. */
export const mentionsAny = (parts: readonly unknown[], ids: Set<string>): boolean => parts.some((x) => mentions(x, ids));

/**
 * Take these companies off Merlin (ids from orphanCompanies on the same state): the records, their facts and what
 * keyed to them, the website reads, and the member's own follows, pipeline deals and waiting seats there.
 */
export function removeOrphans(s: State, memberId: string, companyIds: string[]): number {
  if (!companyIds.length) return 0;
  const ids = new Set<string>(companyIds);
  for (const id of companyIds) {
    const { engagements, contacts } = entitiesOf(s, id);
    for (const x of [...engagements, ...contacts]) ids.add(x);
  }
  const cos = new Set(companyIds);
  s.companies = s.companies.filter((c) => !cos.has(c.id));
  s.engagements = s.engagements.filter((e) => !ids.has(e.id));
  s.contacts = s.contacts.filter((p) => !ids.has(p.id));
  for (const part of [s.values, s.unlocks, s.verifications, s.confirms] as (Record<string, unknown> | undefined)[]) {
    if (!part) continue;
    for (const k of Object.keys(part)) if (ids.has(entityOf(k))) delete part[k];
  }
  for (const id of companyIds) {
    if (s.about?.companies[id]) delete s.about.companies[id];
    if (s.websites?.companies[id]) delete s.websites.companies[id];
  }
  const mine = s.follows[memberId];
  if (mine?.some((x) => cos.has(x))) s.follows[memberId] = mine.filter((x) => !cos.has(x));
  const deals = s.pipeline?.[memberId];
  if (deals?.entries.some((e) => cos.has(e.companyId))) deals.entries = deals.entries.filter((e) => !cos.has(e.companyId));
  if (deals?.opened?.some((o) => cos.has(o.companyId))) deals.opened = deals.opened.filter((o) => !cos.has(o.companyId));
  if (s.pendingSeats?.some((p) => p.memberId === memberId && cos.has(p.companyId))) s.pendingSeats = s.pendingSeats.filter((p) => !(p.memberId === memberId && cos.has(p.companyId)));
  return companyIds.length;
}
