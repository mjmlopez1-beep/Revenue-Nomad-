/**
 * The ideal client that learns, and the fit read against it. Pure: no state, no I/O.
 *
 *   An ideal client is two parts kept apart: what the member chose (onboarding, Settings: `stated`,
 *   never changed here) and what their own clients have in common (`learned`: each client's facts
 *   as of when the member worked there, else today's). A learned value says which clients it came
 *   from, and one the member dropped stays dropped (IcpDropped) however often it is learned again.
 *
 *   Fit against it ("Fits your ideal client") counts only what is known: a criterion the ideal client
 *   has and the company's record answers is matched or not; one the record doesn't answer is "Not on
 *   file", left out of the count and never a miss. The band is a word from the share of known
 *   criteria matched. No percentage is ever shown.
 *
 *   A member's own client is never scored: clientWords says "Your client since Feb 2025" or "Past
 *   client, 2022" where a fit would be.
 */
import { BUSINESS_MODELS, CUSTOMER_SIZES, RN_DEAL_SIZES, RN_EMPLOYEES, RN_INDUSTRIES, RN_MOTIONS, RN_REVENUE, RN_SALES_CYCLES } from "./tableFields";
import type { Icp, IcpDropped, IcpKey, IcpLearned, LearnedValue } from "./tableTypes";
import { withCommas } from "./withCommas";

export const ICP_KEYS: readonly IcpKey[] = ["industries", "sellsTo", "customerSize", "businessModel", "motion", "revenue", "employees", "dealSize", "salesCycle", "countries"];
/** The criteria added with the richer fit: optional on a saved ideal client. */
export const ICP_NEW_KEYS: readonly IcpKey[] = ["sellsTo", "customerSize", "businessModel", "motion", "dealSize", "salesCycle"];
/** "Sales-led" is Inside or Enterprise sales (an Evidence Bank case says it this way). */
export const SALES_LED = "Sales-led";
/** The pick list behind each criterion (countries are free text, spelled as the records spell them). */
export const ICP_OPTIONS: Record<IcpKey, readonly string[] | null> = {
  industries: RN_INDUSTRIES,
  sellsTo: RN_INDUSTRIES,
  customerSize: CUSTOMER_SIZES,
  businessModel: BUSINESS_MODELS,
  motion: [...RN_MOTIONS, SALES_LED],
  revenue: RN_REVENUE,
  employees: RN_EMPLOYEES,
  dealSize: RN_DEAL_SIZES,
  salesCycle: RN_SALES_CYCLES,
  countries: null,
};
/** Each criterion as a label, and inside a sentence. */
export const ICP_WORDS: Record<IcpKey, { label: string; say: string }> = {
  industries: { label: "Industry", say: "industry" },
  sellsTo: { label: "Sells to", say: "who it sells to" },
  customerSize: { label: "Customer size", say: "customer size" },
  businessModel: { label: "Business model", say: "business model" },
  motion: { label: "Sales motion", say: "sales motion" },
  revenue: { label: "Revenue", say: "revenue" },
  employees: { label: "Size", say: "size" },
  dealSize: { label: "Deal size", say: "deal size" },
  salesCycle: { label: "Sales cycle", say: "sales cycle" },
  countries: { label: "Country", say: "country" },
};
/** The company fact each criterion reads (GROUPS company fields; the country comes from the HQ). */
export const ICP_FACT: Record<IcpKey, string> = {
  industries: "industry",
  sellsTo: "sellsTo",
  customerSize: "customerSize",
  businessModel: "businessModel",
  motion: "motion",
  revenue: "revenue",
  employees: "employees",
  dealSize: "dealSize",
  salesCycle: "salesCycle",
  countries: "hq",
};

export const icpList = (icp: Icp | null | undefined, k: IcpKey): string[] => (icp ? (icp[k] ?? []) : []);
/** Nothing named at all. */
export const icpIsBlank = (icp: Icp | null | undefined) => !icp || ICP_KEYS.every((k) => !icpList(icp, k).length);
export const EMPTY_ICP: Icp = { industries: [], employees: [], revenue: [], countries: [] };

const lower = (v: string) => v.trim().toLowerCase();
export const countryKey = (v: string) => {
  const k = lower(v).replace(/\./g, "");
  return k === "us" || k === "usa" || k === "united states of america" ? "united states" : k === "uk" ? "united kingdom" : k;
};
const keyOf = (k: IcpKey) => (k === "countries" ? countryKey : lower);

/** A company's facts as the criteria read them: each a list (Sells to holds up to three), empty when not on file. */
export type FitFacts = Partial<Record<IcpKey, string[]>>;

/**
 * One wanted value against one the company has. A B2C ideal client matches a D2C company (D2C is a
 * kind of B2C, never the other way round), and "Sales-led" is Inside or Enterprise sales, read
 * either way round.
 */
/**
 * Industries that count as the same market for an ideal client (owner beta, 2026-12-03: an ideal
 * client of SaaS found almost nothing, because Enterprise Software, Developer Tools and the rest
 * never matched). Matching only: filters and the ideal client keep the values as picked.
 */
export const INDUSTRY_FAMILIES: readonly (readonly string[])[] = [
  ["SaaS", "Enterprise Software", "SMB Software", "Developer Tools", "Data & Analytics", "Cybersecurity", "Deep Tech / AI"],
  ["Fintech", "Payments & Fintech Infrastructure"],
  ["Health Care", "Healthcare Providers & Health Systems", "Pharma & Biotech", "Medical Devices & Diagnostics"],
  ["Education", "EdTech"],
];
export const sameFamily = (a: string, b: string) => INDUSTRY_FAMILIES.some((f) => f.some((x) => lower(x) === lower(a)) && f.some((x) => lower(x) === lower(b)));

function sameValue(k: IcpKey, want: string, have: string): boolean {
  const f = keyOf(k);
  if (f(want) === f(have)) return true;
  if (k === "industries") return sameFamily(want, have);
  if (k === "businessModel") return want === "B2C" && have === "D2C";
  if (k === "motion") {
    const led = ["Inside sales", "Enterprise sales"];
    // How they sell is a multi-pick of PLG and Sales (owner beta, 2026-12-03): a company that is product-led and
    // added a sales team (PLG to sales) fits either pick.
    if ((want === "PLG" || want === SALES_LED) && have === "PLG to sales") return true;
    return (want === SALES_LED && led.includes(have)) || (have === SALES_LED && led.includes(want));
  }
  return false;
}

/**
 * How the company sells, in the words a fit explains itself with (owner beta, 2026-12-03): "B2B",
 * "PLG and sales". A business model reads as it is; a motion in plain words.
 */
export const SELLS_WORDS: Record<string, string> = {
  PLG: "PLG",
  "PLG to sales": "PLG and sales",
  "Inside sales": "sales (inside sales)",
  "Enterprise sales": "sales (enterprise sales)",
  Channel: "sells through partners",
  [SALES_LED]: "sales",
};
/** The criteria a fit names when it says why: who the company sells to (business model) and how (sales motion). */
export const SELLS_KEYS: readonly IcpKey[] = ["businessModel", "motion"];
/**
 * The company's own values that the ideal client's business model and sales motion matched, in
 * words: ["B2B", "PLG and sales"]. Empty when the ideal client asks neither (Any) or the
 * record doesn't say. One function, so Crystal Ball, the record and the connector name the same facts.
 */
export function matchedSellsFacts(icp: Icp | null | undefined, facts: FitFacts): string[] {
  const out: string[] = [];
  for (const k of SELLS_KEYS) {
    const want = icpList(icp, k);
    if (!want.length) continue;
    for (const h of facts[k] ?? []) {
      if (!want.some((w) => sameValue(k, w, h))) continue;
      const w = k === "motion" ? (SELLS_WORDS[h] ?? h.toLowerCase()) : h;
      if (!out.includes(w)) out.push(w);
    }
  }
  return out;
}
/**
 * The plain-word picks for business model and sales motion (owner beta, 2026-12-03: "that needs to be
 * in onboarding"). Each pick stores a value of the record's own pick list (BUSINESS_MODELS, RN_MOTIONS,
 * or Sales-led); none picked is Any, which is the default and changes nothing. `short`: the onboarding
 * step's compact set; the profile editors show every one.
 */
export interface SellsChoice {
  v: string;
  label: string;
  short?: true;
}
export const MODEL_CHOICES: readonly SellsChoice[] = [
  { v: "B2B", label: "Businesses (B2B)", short: true },
  { v: "B2C", label: "Consumers (B2C)", short: true },
  { v: "B2B2C", label: "Both (B2B2C)" },
  { v: "D2C", label: "Own brand, direct to consumers (D2C)" },
  { v: "Marketplace", label: "Marketplace" },
];
export const MOTION_CHOICES: readonly SellsChoice[] = [
  // "PLG" alone told a member nothing (fix3 #9): spelled out, the short form kept beside it like "Businesses (B2B)".
  { v: "PLG", label: "Product-led (PLG)", short: true },
  { v: SALES_LED, label: "Sales", short: true },
  { v: "Channel", label: "Through partners (channel)" },
];
/** A pick turned on or off: Any (null) clears the list. Values keep the choices' order. */
export function toggleSells(list: readonly string[] | undefined, v: string | null, choices: readonly SellsChoice[]): string[] {
  if (v === null) return [];
  const cur = list ?? [];
  const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
  const order = (x: string) => ((i) => (i < 0 ? 99 : i))(choices.findIndex((c) => c.v === x));
  return next.sort((a, b) => order(a) - order(b));
}

/** " (B2B, PLG and sales)", or "" when nothing of how it sells matched. */
export function sellsFitNote(icp: Icp | null | undefined, facts: FitFacts): string {
  const w = matchedSellsFacts(icp, facts);
  return w.length ? ` (${w.join(", ")})` : "";
}

/** One criterion: undefined when the ideal client doesn't have it, null when the company's record doesn't say, else matched or not. */
export function criterion(k: IcpKey, want: readonly string[], have: readonly string[] | null | undefined): boolean | null | undefined {
  if (!want.length) return undefined;
  if (!have || !have.length) return null;
  return want.some((w) => have.some((h) => sameValue(k, w, h)));
}

export type FitParts = Record<IcpKey, boolean | null | undefined>;
export function fitParts(icp: Icp | null | undefined, facts: FitFacts): FitParts {
  const out = {} as FitParts;
  for (const k of ICP_KEYS) out[k] = criterion(k, icpList(icp, k), facts[k]);
  return out;
}

/**
 * Crystal Ball's ideal-client rule (lib/radar/match.ts inIcp): no part of the ideal client the company's
 * record answers says no, and at least one says yes. The four free facts always count; a newer criterion
 * counts only once the record answers it. One rule, so what onboarding promises and what Crystal Ball lists agree.
 * Related industries count as the same market (INDUSTRY_FAMILIES), so a SaaS ideal client meets Enterprise Software.
 */
export function crystalFits(icp: Icp | null | undefined, facts: FitFacts): boolean {
  if (icpIsBlank(icp)) return false;
  const p = fitParts(icp, facts);
  const four: readonly IcpKey[] = ["industries", "employees", "revenue", "countries"];
  const parts = ICP_KEYS.filter((k) => p[k] !== undefined && (four.includes(k) || p[k] !== null)).map((k) => p[k]);
  if (parts.includes(false)) return false;
  return parts.includes(true);
}

/** A band list's place for a value, read the same with a hyphen or an en dash ("51-200" is "51–200"). */
const bandAt = (list: readonly string[], v: string) => {
  const k = (x: string) => x.trim().toLowerCase().replace(/[-—]/g, "–").replace(/\s+/g, "");
  return list.findIndex((x) => k(x) === k(v));
};
/** The company's size or revenue is one band next to a band the ideal client asks for. */
function nextBand(list: readonly string[], want: readonly string[], have: readonly string[] | undefined): boolean {
  const at = (have ?? []).map((h) => bandAt(list, h)).filter((n) => n >= 0);
  const wanted = want.map((w) => bandAt(list, w)).filter((n) => n >= 0);
  return at.some((h) => wanted.some((w) => Math.abs(h - w) === 1));
}
/**
 * Close to the ideal client (Hiring now's own group under the fits, data audit 2026-12-12): not a fit (crystalFits), but
 * nothing known is far off. The industry and country are the member's or not on file, and the size and revenue are the
 * member's, not on file, or one band next to theirs. A 1,001+ company for a 51 to 200 ideal client is never close, and
 * nor is another industry. A company with none of these facts on file yet is close: nothing says it is outside.
 */
export function nearIcp(icp: Icp | null | undefined, facts: FitFacts): boolean {
  if (icpIsBlank(icp) || crystalFits(icp, facts)) return false;
  const p = fitParts(icp, facts);
  if (p.industries === false || p.countries === false) return false;
  if (p.employees === false && !nextBand(RN_EMPLOYEES, icpList(icp, "employees"), facts.employees)) return false;
  if (p.revenue === false && !nextBand(RN_REVENUE, icpList(icp, "revenue"), facts.revenue)) return false;
  // Nothing known is far off. A company Merlin knows nothing about yet (a role just found at a company new to Merlin) is
  // close too: hidden from the default view it would be lost, and the group says "a fact not on file yet".
  return true;
}

/** A company as the day-one count reads it: its facts for the ideal client and the functions of its open roles. */
export interface RoleCo {
  facts: FitFacts;
  openFns: readonly string[];
}
export interface DayOneCounts {
  /** Companies Crystal Ball lists on day one: an open role in the member's function at a company that fits (crystalFits). */
  yours: number;
  /** Companies that fit and are hiring, but only in other functions (never in Crystal Ball for this member). */
  otherFns: number;
  /** Companies hiring in the member's function outside the ideal client (Hiring now lists them, Crystal Ball doesn't). */
  yoursOutside: number;
}
/**
 * The one count of "hiring now" a member is promised before Crystal Ball opens (onboarding's preview and
 * step 1) and the rule Crystal Ball's day-one rows follow (lib/radar/match.ts matchWhy for an open role).
 * With no function nothing is theirs; with no ideal client every company counts as a fit, as Crystal Ball reads any company.
 */
export function dayOneCounts(fn: string | null | undefined, icp: Icp | null | undefined, cos: readonly RoleCo[]): DayOneCounts {
  const out: DayOneCounts = { yours: 0, otherFns: 0, yoursOutside: 0 };
  if (!fn || fn === "Other") return out;
  const any = icpIsBlank(icp);
  for (const c of cos) {
    if (!c.openFns.length) continue;
    const fits = any || crystalFits(icp, c.facts);
    const mine = c.openFns.includes(fn);
    if (mine && fits) out.yours++;
    else if (mine) out.yoursOutside++;
    else if (fits) out.otherFns++;
  }
  return out;
}

export type FitBand = "Strong opportunity" | "Good opportunity" | "Worth watching";
/**
 * The band, read from the same count every screen shows: the parts matched out of every part the ideal client names
 * (`asked`, fitCountWords "4 of 9 parts match"). Owner screenshot audit, 2026-12-11: the label must agree with the count
 * beside it, so a "4 of 9" is never Strong, and a "1 of 9" is never a Good fit because only one part was on file.
 *
 *   Strong   at least three in four of the parts asked match, and at least three do  (3 of 4, 7 of 9, 3 of 3)
 *   Good     at least half of the parts asked match                                   (2 of 4, 5 of 9, 1 of 2)
 *   else     Worth watching, and always while nothing asked is on file
 *
 * `known` (the parts on file) never lifts a band: a part not on file is not a match. Without `asked`, it is `known`.
 */
export function fitBand(matched: number, known: number, asked: number = known): FitBand {
  if (known <= 0) return "Worth watching";
  const of = Math.max(asked, known);
  if (matched >= 3 && matched * 4 >= of * 3) return "Strong opportunity";
  return matched * 2 >= of ? "Good opportunity" : "Worth watching";
}
/**
 * The one wording for a fit's count (DATA-2), used by every list, table, ring, hover text and the connector: the
 * matches out of every part the ideal client names ("4 of 9 parts match"; owner decision, 2026-12-10: the
 * denominator is the parts asked, never the parts on file). A part not on file is neither a match nor a miss:
 * it is named beside the count (fitMissingWords), never counted against the company.
 */
export function fitCountWords(f: { matched: number; known: number; asked: number }): string {
  if (!f.asked) return "Set your ideal client to see fit";
  if (!f.known) return "Nothing on file to compare yet";
  return `${f.matched} of ${f.asked} ${f.asked === 1 ? "part matches" : "parts match"}`;
}
/** The parts not on file, named: "Not on file: revenue, country." Empty when everything asked is on file. */
export const fitMissingWords = (names: readonly string[]): string => (names.length ? `Not on file: ${names.join(", ")}.` : "");
/** The count and the parts not on file together, as the hover text and the fit detail say them: "4 of 9 parts match. Not on file: revenue, country." */
export const fitCountFull = (f: { matched: number; known: number; asked: number }, missing: readonly string[]): string => [`${fitCountWords(f)}.`, f.asked && f.known ? fitMissingWords(missing) : ""].filter(Boolean).join(" ");
export const BAND_RANK: Record<FitBand, number> = { "Strong opportunity": 2, "Good opportunity": 1, "Worth watching": 0 };

export interface PracticeFit {
  /** Criteria matched, of the `known` ones. */
  matched: number;
  /** Criteria the ideal client has that this company's record answers. */
  known: number;
  /** Criteria the ideal client has at all. */
  asked: number;
  /** The asked criteria the record doesn't answer: "Not on file". */
  unknown: IcpKey[];
  band: FitBand;
  parts: FitParts;
}
export function practiceFit(icp: Icp | null | undefined, facts: FitFacts): PracticeFit {
  const parts = fitParts(icp, facts);
  const asked = ICP_KEYS.filter((k) => parts[k] !== undefined);
  const unknown = asked.filter((k) => parts[k] === null);
  const matched = asked.filter((k) => parts[k] === true).length;
  const known = asked.length - unknown.length;
  return { matched, known, asked: asked.length, unknown, band: fitBand(matched, known, asked.length), parts };
}
/** For ordering only (never shown): the band first, then how many criteria match, then fewer misses. */
export const fitOrder = (f: Pick<PracticeFit, "matched" | "known" | "band">) => BAND_RANK[f.band] * 10_000 + f.matched * 100 - (f.known - f.matched);
/** A locked company with nothing on file (CompanyRec.empty) comes after every other one: with nothing known it has no miss, and would stand above each company whose facts don't fit. */
export const EMPTY_ORDER = -1_000_000;

/* ---------- learning from the member's own clients ---------- */

/** One client of the member's: a seat held, a won deal, or an Evidence Bank case. */
export interface ClientFacts {
  /** The company's internal id, when it is a company on file. */
  companyId: string | null;
  name: string;
  /** Still their client. */
  current: boolean;
  /** YYYY or YYYY-MM, when known. */
  start: string | null;
  end: string | null;
  /** The facts as of when the member worked there (revenue and employees then, else today's). */
  facts: FitFacts;
  /** Their client on Money: its id there. */
  money?: string;
  /** Money says more than the rest does. `was`: what the rest says, null when that is nothing. */
  told?: { was: string | null };
}

/** A value as its pick list spells it, or null when it isn't one (learning never invents a value). */
function standard(k: IcpKey, v: string): string | null {
  const list = ICP_OPTIONS[k];
  const t = v.trim();
  if (!t) return null;
  if (!list) return t;
  return list.find((o) => lower(o) === lower(t)) ?? null;
}

/**
 * What the clients have in common: every fact on file at each client, most common first, each with
 * the clients it came from. A value the member dropped is left out.
 */
export function learnIcp(clients: readonly ClientFacts[], dropped: IcpDropped | null | undefined = null): IcpLearned {
  const out: IcpLearned = {};
  for (const k of ICP_KEYS) {
    const off = new Set((dropped?.[k] ?? []).map(keyOf(k)));
    const by = new Map<string, LearnedValue>();
    for (const c of clients) {
      for (const raw of c.facts[k] ?? []) {
        const v = standard(k, raw);
        if (!v || off.has(keyOf(k)(v))) continue;
        const id = keyOf(k)(v);
        const row = by.get(id) ?? { v, from: [] };
        if (c.name && !row.from.includes(c.name)) row.from.push(c.name);
        by.set(id, row);
      }
    }
    const rows = [...by.values()].sort((a, b) => b.from.length - a.from.length);
    if (rows.length) out[k] = rows;
  }
  return out;
}

/** The ideal client as fit reads it: what the member chose, and what was learned, together. Null when neither says anything. */
export function idealIcp(stated: Icp | null | undefined, learned: IcpLearned | null | undefined): Icp | null {
  const out: Icp = { ...EMPTY_ICP };
  for (const k of ICP_KEYS) {
    const f = keyOf(k);
    const seen = new Set<string>();
    const list: string[] = [];
    for (const v of [...icpList(stated, k), ...(learned?.[k] ?? []).map((x) => x.v)]) {
      if (seen.has(f(v))) continue;
      seen.add(f(v));
      list.push(v);
    }
    if (list.length || !ICP_NEW_KEYS.includes(k)) out[k] = list;
  }
  return icpIsBlank(out) ? null : out;
}

/** The learned profile alone (Lookalikes: "clients like my past clients"). */
export const learnedIcp = (learned: IcpLearned | null | undefined): Icp | null => idealIcp(null, learned);

/** Who put a value in the ideal client: the member, or Merlin at set-up. Null: it was saved before Merlin kept that (Profile.icpGuess). */
export type ValueBy = "chosen" | "guessed" | null;

/** The suggested values still in the ideal client, as it spells them: one taken off, or never in it, is not kept. */
export function guessedIn(icp: Icp | null | undefined, guessed: unknown): IcpDropped {
  const out: IcpDropped = {};
  if (!guessed || typeof guessed !== "object") return out;
  for (const k of ICP_KEYS) {
    const raw = (guessed as Record<string, unknown>)[k];
    if (!Array.isArray(raw)) continue;
    const set = new Set(raw.filter((v): v is string => typeof v === "string").map((v) => keyOf(k)(v)));
    const list = icpList(icp, k).filter((v) => set.has(keyOf(k)(v)));
    if (list.length) out[k] = list;
  }
  return out;
}

/** Who put this value there. `guessed` undefined: never kept. */
export function valueBy(guessed: IcpDropped | null | undefined, k: IcpKey, v: string): ValueBy {
  if (!guessed) return null;
  return (guessed[k] ?? []).some((x) => keyOf(k)(x) === keyOf(k)(v)) ? "guessed" : "chosen";
}

/** Where a value of the ideal client comes from: "You chose", "Merlin suggests", "From Clarus, Trialbee", or two of them. */
export function sourceWords(stated: boolean, from: readonly string[] | undefined, by: ValueBy = null): string {
  const names = from?.length ? `From ${from.slice(0, 3).join(", ")}${from.length > 3 ? ` and ${from.length - 3} more` : ""}` : "";
  if (!stated) return names || "From your clients";
  const who = by === "chosen" ? "You chose" : by === "guessed" ? "Merlin suggests" : "";
  return [who, names].filter(Boolean).join(" · ") || "On your profile";
}

/** A dropped value added to the list, or taken back out of it. */
export function dropValue(dropped: IcpDropped | null | undefined, k: IcpKey, v: string, on = true): IcpDropped {
  const f = keyOf(k);
  const out: IcpDropped = { ...(dropped ?? {}) };
  const list = (out[k] ?? []).filter((x) => f(x) !== f(v));
  if (on) list.push(v);
  if (list.length) out[k] = list.slice(-60);
  else delete out[k];
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2025-02" reads "Feb 2025", "2022" reads "2022". Null when it isn't a month or a year. */
export function monthYear(v: string | null | undefined): string | null {
  const m = (v ?? "").match(/^(\d{4})(?:-(\d{2}))?/);
  if (!m) return null;
  const mo = m[2] ? MONTHS[Number(m[2]) - 1] : null;
  return mo ? `${mo} ${m[1]}` : m[1];
}
/** "Your client since Feb 2025", "Your client", "Past client, 2022", "Past client". */
export function clientWords(c: Pick<ClientFacts, "current" | "start" | "end">): string {
  if (c.current) {
    const since = monthYear(c.start);
    return since ? `Your client since ${since}` : "Your client";
  }
  const year = (c.end && /^\d{4}/.test(c.end) ? c.end : c.start)?.slice(0, 4);
  return year && /^\d{4}$/.test(year) ? `Past client, ${year}` : "Past client";
}

/** An ideal client from anything saved or sent: every list cleaned to its pick list, the new ones left out when empty. */
export function cleanNewCriteria(r: Record<string, unknown>): Partial<Icp> {
  const out: Partial<Icp> = {};
  for (const k of ICP_NEW_KEYS) {
    const list = ICP_OPTIONS[k]!;
    const raw = Array.isArray(r[k]) ? (r[k] as unknown[]) : [];
    const picks = [...new Set(raw.slice(0, 40).map((x) => (typeof x === "string" ? standard(k, x) : null)).filter((x): x is string => !!x))];
    const kept = list.filter((o) => picks.includes(o));
    if (kept.length) out[k] = k === "sellsTo" ? kept.slice(0, 12) : kept;
  }
  return out;
}

/**
 * A client Merlin offers as the member's ideal client (Me.icpSuggest), in words: "Merlin noticed your win at Northwind
 * (SaaS, 51-200 people, United States). Use it as your ideal client?" A company the member's table doesn't name is described.
 */
export function icpSuggestWords(x: { name: string | null; kind: "win" | "seat" | "case"; industry: string | null; size: string | null; country: string | null; sells?: string[] }): string {
  const what = x.kind === "win" ? "your win" : x.kind === "case" ? "your case" : "your work";
  const facts = [x.industry, x.size ? `${withCommas(x.size)} people` : null, x.country, ...(x.sells ?? [])].filter(Boolean).join(", ");
  const at = x.name ?? (x.industry ? `a ${x.industry} company` : "a client of yours");
  return `Merlin noticed ${what} at ${at}${facts && x.name ? ` (${facts})` : ""}. Use it as your ideal client?`;
}

/** What a company matches, the parts a member thinks of first. */
const MATCH_WORDS: [IcpKey, string][] = [["industries", "industry"], ["employees", "size"], ["revenue", "revenue"], ["sellsTo", "customers"], ["businessModel", "business model"], ["customerSize", "customer size"], ["motion", "sales motion"], ["dealSize", "deal size"], ["salesCycle", "sales cycle"], ["countries", "country"]];
/** Up to two of them, in words: "industry", "size". */
export const metOn = (icp: Parameters<typeof fitParts>[0], facts: FitFacts): string[] => ((p) => MATCH_WORDS.filter(([k]) => p[k] === true).map(([, v]) => v).slice(0, 2))(fitParts(icp, facts));
