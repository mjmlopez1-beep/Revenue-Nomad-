/**
 * Which of the facts read from a company's own pages or its posting go on the record, and over what (RN_SITE_FACTS=1).
 * Pure rules: lib/table.ts does the writing.
 *
 *   - What a member typed always stands, and so does what an admin took off or somebody reported. A value of ours a member
 *     confirmed, reported or wrote a fix for is theirs from then on: no read changes it (lib/table.ts membersSpoke).
 *   - Nothing on file: the page's fact goes in.
 *   - Our own earlier read gives way to a newer one. The company's own site beats a posting, never the other way round.
 *   - Merlin's starter records stay, with two exceptions for the headquarters: a country or a state alone is made exact by
 *     a place inside it, and a page that calls its place the headquarters of the company, by its name or in its own footer
 *     or contact block, is believed over the records. What they said comes back when the pages stop saying otherwise.
 */
import { normalizeHq, type Geo } from "../geo";
import { bandOf, oneRaise } from "./page";
import { SITE_FACT_KEYS, type FactAt, type FactReader, type FoundedFact, type KeptFacts, type Place, type PlaceFact, type RaiseFact, type SiteFactKey, type SiteFacts, type SiteRead, type SizeFact } from "./types";

/** Who wrote a value: the company's own site, the scan (a posting or a board's card), Merlin's records, or a person. */
export type Writer = "site" | "posting" | "records" | "person";
/** The company's fields a page or a posting may fill. */
export type FactField = "hq" | "employees" | "ownership" | "industry" | "about" | "website";

/** What is on file for a field: the state's own entry (with its status), else the starter record's value. */
export interface OnFile {
  stored?: { value: string; status: string; writer: Writer } | null;
  records?: string | null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Whether `next` names the same place as `on`, only closer: "Texas" or "United States" on file, "Austin, Texas" on the page. */
export function closer(on: string, next: Geo & { city?: string | null }): boolean {
  const have = normalizeHq(on);
  if (!have.country || have.country !== next.country) return false;
  // More than a country and a state on file ("Dallas, Texas"): the records name a place of their own.
  const parts = on.split(",").map((x) => x.trim()).filter(Boolean);
  const bare = parts.every((p) => {
    const g = normalizeHq(p);
    return (g.country === have.country && !g.region) || (!!have.region && g.region === have.region && same(p, have.region));
  });
  if (!bare) return false;
  if (have.region) return have.region === next.region && !!next.city;
  return !!next.region || !!next.city;
}

/** Whether a fact read now may take the field, over what is on file. */
export function mayTake(field: FactField, on: OnFile, next: { value: string; from: "site" | "posting"; place?: Pick<PlaceFact, "how" | "city" | "region" | "country" | "own"> }): boolean {
  const { stored, records } = on;
  if (stored) {
    if (stored.status !== "live" || stored.writer === "person") return false;
    if (stored.writer === "site") return next.from === "site" && !same(stored.value, next.value);
    if (stored.writer === "posting") return !same(stored.value, next.value);
    return overRecords(field, stored.value, next);
  }
  return records ? overRecords(field, records, next) : true;
}

function overRecords(field: FactField, on: string, next: Parameters<typeof mayTake>[2]): boolean {
  if (field !== "hq" || !next.place || same(on, next.value)) return false;
  if (closer(on, next.place)) return true;
  // "Larkfield is headquartered in Denver" on its own site, and another place in the records: the one called headquarters,
  // and only where the words name the company or stand in the page's own footer or contact block.
  return next.from === "site" && next.place.how === "called" && !!next.place.own;
}

/** A fact nobody has seen on a page for this long is let go: old, and nothing says it still holds. */
export const FACT_KEEP_DAYS = 400;

const samePlace = (a: Place, b: Place) => a.country === b.country && (!a.region || !b.region || a.region === b.region) && (!a.city || !b.city || same(a.city, b.city));
/** One fact out of what each reader saw, the company's own site before a posting. Undefined when two readings of the site disagree. */
function agreed<K extends SiteFactKey>(k: K, by: Partial<Record<FactReader, NonNullable<SiteFacts[K]>>>): SiteFacts[K] {
  type F = NonNullable<SiteFacts[K]>;
  const site = [by.leaders, by.about].filter((x): x is F => !!x);
  if (!site.length) return by.posting;
  if (site.length === 1) return site[0];
  // The newer first, so of two that say the same its page and day are kept.
  const [a, b] = site.sort((x, y) => y.at.localeCompare(x.at));
  if (k === "place") {
    const [p, q] = [a, b] as unknown as PlaceFact[];
    if (!samePlace(p, q)) return undefined;
    // The one that says more; of two alike, the one whose words name the company.
    const says = (x: PlaceFact) => (x.city ? 4 : 0) + (x.region ? 2 : 0) + (x.own ? 1 : 0);
    return (says(q) > says(p) ? q : p) as unknown as F;
  }
  if (k === "size") {
    const [p, q] = [a, b] as unknown as SizeFact[];
    return bandOf(p) && bandOf(p) === bandOf(q) ? a : undefined;
  }
  if (k === "founded") return (a as unknown as FoundedFact).year === (b as unknown as FoundedFact).year ? a : undefined;
  const one = oneRaise([a, b] as unknown as RaiseFact[]);
  return one ? ([a, b].find((x) => (x as unknown as RaiseFact).amount === one.amount && (x as unknown as RaiseFact).on === one.on) ?? a) : undefined;
}

/**
 * What a read says now, over what was kept: each reader's own last word per fact. One it saw before on a page it read again
 * and that no longer says it goes at once, so a wrong one never outlives the next good read; one on a page not read this
 * time stays, until FACT_KEEP_DAYS. Two readers that disagree keep nothing, so the record never goes back and forth.
 */
export function mergeFacts(prev: KeptFacts | undefined, read: SiteRead, reader: FactReader, nowMs: number, keys: readonly SiteFactKey[] = SITE_FACT_KEYS): KeptFacts {
  const out: KeptFacts = prev?.put ? { put: prev.put } : {};
  const by: Record<string, Partial<Record<FactReader, FactAt>>> = {};
  const seen = new Set(read.seen ?? []);
  for (const k of SITE_FACT_KEYS) {
    const mine = { ...(prev?.by?.[k] as Partial<Record<FactReader, FactAt>> | undefined) };
    for (const r of Object.keys(mine) as FactReader[]) if (nowMs - Date.parse(mine[r]!.at) > FACT_KEEP_DAYS * 86_400_000) delete mine[r];
    if (keys.includes(k)) {
      const next = read[k] as FactAt | undefined;
      const had = mine[reader];
      // Another posting of the same company that says otherwise: the first stays, until it is read again or grows old.
      if (next && !(reader === "posting" && had && had.page !== next.page)) mine[reader] = next;
      else if (!next && had && seen.has(had.page)) delete mine[reader];
    }
    if (!Object.keys(mine).length) continue;
    by[k] = mine;
    const one = agreed(k, mine as never) as FactAt | undefined;
    if (one) (out as Record<string, unknown>)[k] = one;
  }
  if (Object.keys(by).length) out.by = by as KeptFacts["by"];
  return out;
}
export const noFacts = (f: SiteFacts | undefined | null): boolean => !f || SITE_FACT_KEYS.every((k) => !f[k]);

/**
 * Whether the company's own site puts it outside the United States, whatever Merlin's records say: no names of its people
 * are kept then (names only at companies in the United States). A posting's word counts the same.
 */
export const outsideUs = (f: SiteFacts | undefined | null): boolean => !!f?.place?.own && f.place.country !== "United States";
