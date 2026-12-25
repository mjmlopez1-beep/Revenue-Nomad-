/**
 * Which of the facts read from a company's own pages or its posting go on the record, and over what (RN_SITE_FACTS=1).
 * Pure rules: lib/table.ts does the writing.
 *
 *   - What a member typed always stands, and so does what an admin took off or somebody reported.
 *   - Nothing on file: the page's fact goes in.
 *   - Our own earlier read gives way to a newer one. The company's own site beats a posting, never the other way round.
 *   - Merlin's starter records stay, with two exceptions for the headquarters: a country or a state alone is made exact by
 *     a place inside it, and a page that calls its place the headquarters is believed over the records.
 */
import { normalizeHq, type Geo } from "../geo";
import { SITE_FACT_KEYS, type FactAt, type PlaceFact, type SiteFacts } from "./types";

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
export function mayTake(field: FactField, on: OnFile, next: { value: string; from: "site" | "posting"; place?: Pick<PlaceFact, "how" | "city" | "region" | "country"> }): boolean {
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
  // "Headquartered in Denver" on the company's own site, and another place in the records: the one called headquarters.
  return next.from === "site" && next.place.how === "called";
}

/** A fact nobody has seen on a page for this long is let go: old, and nothing says it still holds. */
export const FACT_KEEP_DAYS = 400;

/**
 * What the site says now, over what it said before: a fact read again takes the newer reading and its day, one the pages
 * no longer give stays with its own day until FACT_KEEP_DAYS. A posting never takes the place of the site's own word.
 */
export function mergeFacts(prev: SiteFacts | undefined, next: SiteFacts, nowMs: number): SiteFacts {
  const out: SiteFacts = {};
  for (const k of SITE_FACT_KEYS) {
    const a = prev?.[k] as FactAt | undefined;
    const b = next[k] as FactAt | undefined;
    const fresh = a && nowMs - Date.parse(a.at) <= FACT_KEEP_DAYS * 86_400_000 ? a : undefined;
    const pick = b && fresh && b.from === "posting" && fresh.from !== "posting" ? fresh : (b ?? fresh);
    if (pick) (out as Record<string, FactAt>)[k] = pick;
  }
  return out;
}
export const noFacts = (f: SiteFacts | undefined | null): boolean => !f || SITE_FACT_KEYS.every((k) => !f[k]);

/**
 * Whether the company's own site puts it outside the United States, whatever Merlin's records say: no names of its people
 * are kept then (names only at companies in the United States). A posting's word counts the same.
 */
export const outsideUs = (f: SiteFacts | undefined | null): boolean => !!f?.place && f.place.country !== "United States";
