/**
 * What a company's own pages and its job posting say about the company, read by rules from pages
 * Merlin fetches anyway (RN_SITE_FACTS=1): where its headquarters are, how many people work
 * there, the year it was founded, the money it says it raised, and on a posting the pay, the
 * hours, who the role reports to and where it can be done. Each fact keeps its page and its day.
 * Pure types and switches, no imports, so lib/table.ts and the readers can all use this file.
 *
 * The rules that never bend: a fact a member typed always wins, wrong is worse than missing (a
 * page that can be read two ways gives nothing), no name, email or phone is ever kept here.
 */

/** Everything lib/facts reads and the queue that reads it, off unless RN_SITE_FACTS=1. */
export const siteFactsOn = (env: Record<string, string | undefined> = process.env): boolean => env.RN_SITE_FACTS === "1";
/** The paid page reader (lib/facts/paid.ts), off unless RN_PAID_READER=1 and its key is set. It only ever runs on top of RN_SITE_FACTS. */
export const paidReaderOn = (env: Record<string, string | undefined> = process.env): boolean => siteFactsOn(env) && env.RN_PAID_READER === "1" && !!env.FIRECRAWL_API_KEY;

/** A place as a page gives it: a city with its state or country, a state, or a country alone. `text` is how the record shows it. */
export interface Place {
  text: string;
  city: string | null;
  region: string | null;
  country: string;
}

/**
 * How the page says it is the headquarters, the strongest first: it calls it that ("Headquartered
 * in", "Headquarters: ..."), it says where the company is based, its own data (JSON-LD) gives the
 * organization's address, its footer or its contact page holds the one address there is.
 */
export type PlaceHow = "called" | "based" | "data" | "footer" | "contact" | "nation";

/** One fact with where and when it was read. */
export interface FactAt {
  /** The page it was read on. Never an address that spells a person's name. */
  page: string;
  /** When (ISO). */
  at: string;
  /** Read on a job posting of the company's. Absent: on its own site. */
  from?: "posting";
}
export interface PlaceFact extends FactAt, Place {
  how: PlaceHow;
}
export interface SizeFact extends FactAt {
  /** People, as the page counts them. */
  n: number;
  /** "11 to 50": the page gives a range, from `n` to this. */
  to?: number;
  /** "over 200", "35+", "4,000+": the page gives a floor, not a count. */
  plus?: true;
}
export interface FoundedFact extends FactAt {
  year: number;
}
/** Money the company says it raised: one round ("$12M Series A"), or all of it ("$40M in funding"). */
export interface RaiseFact extends FactAt {
  /** In the page's own currency. */
  amount: number;
  /** "$", "€", "£", "A$", "C$". */
  currency: string;
  /** "Series A", "Seed": as the page names it. */
  round?: string;
  /** Everything raised so far, not one round. */
  total?: true;
  /** "$40M+", "over $40 million". */
  plus?: true;
  /** When, if the page says it beside the round: "2024-11", "2019". */
  on?: string;
}

/** What one company's own pages say (State.siteFacts). */
export interface SiteFacts {
  place?: PlaceFact;
  size?: SizeFact;
  founded?: FoundedFact;
  raise?: RaiseFact;
}
export type SiteFactKey = keyof SiteFacts;
export const SITE_FACT_KEYS: readonly SiteFactKey[] = ["place", "size", "founded", "raise"];

/** What a posting says about the seat and the company behind it, beyond what the scan reads from a board's card. */
export interface PostingFacts {
  /** Where the company is based, by the posting's own words about it. Never the job's city. */
  place?: Place & { how: PlaceHow };
  size?: { n: number; to?: number; plus?: true };
  founded?: number;
  raise?: Omit<RaiseFact, "page" | "at">;
  /** One sentence that says what the company is, its own words. */
  about?: string;
  /** The board's own label for the industry, or the kind of company the sentence names. */
  industry?: string;
  /** One of the ownership choices (lib/tableFields.ts OWNERSHIP_TYPES). */
  ownership?: string;
  /** The title the role reports to. Never a name. */
  reportsTo?: string;
  department?: string;
  /** "$90–$110/hr", "$2,000–$4,000/mo". */
  rate?: string;
  /** "10–20", or "15" for one number. */
  hours?: string;
  /** The posting gives two different weeks, or says the hours are open. */
  hoursOpen?: true;
  /** Where the work can be done: "Canada only", "Remote, USA only". */
  where?: string;
  /** The company's own website, when the posting names it as that. */
  website?: string;
  /** The role is for another company than the one on the listing: "client" (an agency's client) or "other" (the posting's own text is about another company). */
  notTheirs?: "client" | "other";
}

/** What a posting said of the seat itself, kept with the role (lib/table.ts RoleTrack.said). Titles only, never a name. */
export interface PostingSaid extends Pick<PostingFacts, "reportsTo" | "department" | "where" | "notTheirs"> {
  at: string;
  page: string;
}
/** An open posting to read (lib/facts/postings.ts): the role's key, the company and title it is listed under, and its links, best first. */
export interface PostingTarget {
  key: string;
  company: string;
  title: string;
  urls: string[];
}
/** What one posting's read came to: the page it was read on and what it says, or why not. */
export interface PostingOutcome {
  key: string;
  url?: string;
  facts?: PostingFacts;
  why?: string;
}
