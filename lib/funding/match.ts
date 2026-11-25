/**
 * Matching a Form D issuer to a company already on Merlin, conservatively. Pure. A wrong company is
 * worse than a missed one, so every rule asks for one company only, and the place and industry
 * must not disagree.
 *
 * Form D gives a legal name (with the issuer's previous names and any "d/b/a" trade name), a city
 * and state or country, never a website, and it lists related persons (never read). Merlin knows a
 * company's name, often its website, sometimes its HQ and industry. The rules, in order
 * (FundingRule, lib/funding/types.ts):
 *   name           the name, normalised, is exactly one company's on Merlin: fundingKey drops legal
 *                  suffixes (Inc, LLC, Corp, Ltd, PBC, LP and the like, via lib/scan/clean.ts
 *                  companyKey), then Holdings, Holding Co, Co and Company, EDGAR's state tags
 *                  ("/DE/") and a "d/b/a" tail, "&" and "and", then case, accents and punctuation;
 *   trade-name     the name after "d/b/a" is exactly one company's (the brand Merlin knows);
 *   previous-name  one of the issuer's previous names is exactly one company's (a company renamed);
 *   name-core      a tail that doesn't change which company it is ("Technologies", "Tech", "Labs",
 *                  "Software", "Systems", "Solutions", "AI", "IO", "HQ", "App", "Group") goes on both
 *                  sides, the rest is one company's on Merlin and one only, at least 5 letters, not a
 *                  common word, AND that company's website is the same name ("Acme" at acme.ai and
 *                  "Acme AI, Inc."; "Acme" at acmetech.com and "Acme Technologies, Inc.");
 *   website        the issuer's name of two words or more, run together, is exactly one company's
 *                  website on Merlin, at least 6 letters ("acmerobotics.com" and "Acme Robotics, Inc.").
 * Then, for every rule:
 *   - the name isn't generic (isGenericName): 4 letters or digits at least, not a placeholder, not
 *     made only of common words ("Summit", "Digital Solutions", "Capital Partners");
 *   - the place agrees when both sides know it: the same country, and for US companies the same
 *     state. A one-word name needs at least the same country on both sides, and 5 letters or more;
 *   - the filing's industry group doesn't clearly contradict the company's industry (a real estate,
 *     oil and gas, banking or fund filing against, say, a SaaS company).
 * The first rule that finds a company decides: when that company fails the place or the industry,
 * no looser rule is tried. The filing's own facts are checked in lib/funding/run.ts and
 * backfill.ts (funds, mergers, nothing sold). Companies are never created from a filing.
 */
import { cleanCompany, companyKey, isPlaceholderCompany, plain } from "../scan/clean";
import { normalizeHq } from "../geo";
import type { FundingRule, FundingSkip } from "./types";

/** A company on Merlin, as matching reads it. `id` is internal. */
export interface FundingTarget {
  id: string;
  name: string;
  country: string | null;
  region: string | null;
  industry: string | null;
  /** The website's host ("acme.ai"), when one is on file. */
  domain?: string | null;
}

/** "/DE/", "/NY", "/ADR/": EDGAR's tags after a conformed name. */
const EDGAR_TAG = /\s*\/[a-z]{2,4}\/?\s*$/i;
/** A trade name after the legal one ("Acme Labs Inc d/b/a Acme"): the legal name is what matches first. */
const DBA = /\s+(?:d\/?b\/?a|f\/?k\/?a|a\/?k\/?a|doing business as)\b.*$/i;
const DBA_NAME = /\s+(?:d\/?b\/?a|doing business as)\b[\s:.,]*(.+)$/i;
/** Words after a name that don't change which company it is. Legal suffixes are cleanCompany's. */
const EXTRA_SUFFIX = /(?:,\s*|\s+)(?:holdings?(?:\s+co(?:mpany)?)?|holding\s+co(?:mpany)?|co|company|&\s*co|and\s+co)\.?$/i;
/** "&" and "and" between words: "Smith & Jones" and "Smith and Jones" are one name. */
const AND = /\s+(?:&|and)\s+|\s*&\s*/gi;

/** The legal name without EDGAR's tag and any d/b/a tail, its suffixes gone. */
function legal(name: unknown): string {
  let s = plain(name).replace(EDGAR_TAG, "").replace(DBA, "");
  for (let i = 0; i < 4; i++) {
    const before = s;
    s = cleanCompany(s).replace(EXTRA_SUFFIX, "").trim();
    if (s === before) break;
  }
  return s;
}

/** The key a Form D issuer and a Merlin company share when they are one company. Empty for no name. */
export function fundingKey(name: unknown): string {
  return companyKey(legal(name).replace(AND, " "));
}

/** The trade name after "d/b/a", when the filing gives one ("Acme Labs Inc d/b/a Zing" -> "Zing"). */
export function tradeName(name: unknown): string | null {
  const m = plain(name).replace(EDGAR_TAG, "").match(DBA_NAME);
  const t = m ? m[1].replace(/^["'“”]+|["'“”]+$/g, "").trim() : "";
  return t && fundingKey(t) ? t : null;
}

/**
 * Words too common to tell companies apart on their own. A name made only of these (after the
 * suffixes go) is generic: "Summit", "Apex Group", "Digital Solutions", "Global Capital Partners".
 */
const COMMON = new Set(
  (
    "a an the and of for to in on at by & " +
    "global international national american united north south east west new first one prime premier pro true " +
    "digital data tech technology technologies software systems solutions services service labs lab group partners partner " +
    "capital ventures venture holdings investments investment management consulting advisors advisory associates enterprises " +
    "industries company companies corporation co media marketing health healthcare medical care energy financial finance " +
    "network networks cloud ai analytics consulting creative design studio studios agency brands brand products " +
    "apex summit atlas nova pulse vertex horizon pinnacle catalyst elevate ignite beacon compass anchor harbor bridge keystone " +
    "cornerstone frontier legacy liberty eagle phoenix titan orion zenith spark bloom evolve insight fusion momentum velocity " +
    "quantum matrix nexus vector echo aurora lumen core edge peak alpha omega delta sigma vista summit north star bright " +
    "blue red green black white gold silver smart next future modern simple clear rapid swift true trust secure"
  ).split(/\s+/)
);

const wordsOf = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** The name tells too little to match on: short, a placeholder, or only common words. */
export function isGenericName(name: unknown): boolean {
  const n = cleanCompany(plain(name).replace(EDGAR_TAG, "").replace(DBA, ""));
  const key = fundingKey(n);
  if (key.length < 4) return true;
  if (isPlaceholderCompany(n)) return true;
  const words = wordsOf(n);
  return words.length > 0 && words.every((w) => COMMON.has(w));
}

/** One word left once the suffixes go ("Clari", "Acme"): such a name needs the place to agree. */
const oneWord = (name: string) => fundingKey(name).length > 0 && legal(name).split(/\s+/).filter(Boolean).length === 1;

/** Tails that don't change which company a name is: "Acme Technologies" and "Acme" and "Acme.io" are one name with its website saying so. */
const TAIL = new Set("technologies technology tech labs lab software systems solutions ai io hq app apps group inc co".split(" "));

const coreWords = (name: unknown) => {
  const w = wordsOf(legal(name).replace(AND, " "));
  if (w[0] === "the") w.shift();
  while (w.length > 1 && TAIL.has(w[w.length - 1])) w.pop();
  return w;
};
/** The name without a leading "The" and its tails ("Acme Technologies" -> "acme"). Empty when nothing is left. */
export const coreKey = (name: unknown): string => coreWords(name).join("");

/**
 * A website's name part: the label before the public suffix ("acme" for acme.co.uk, app.acme.com
 * or www.getacme.com is "getacme"), and that label without a "get", "try" or "use" in front or an
 * "hq", "app", "ai", "io" or "labs" behind ("getacme" -> "acme"). Null for no website or a shared host.
 */
export function siteStems(domain: string | null | undefined): string[] {
  if (!domain || domain.includes("/")) return [];
  const parts = domain.toLowerCase().split(".").filter(Boolean);
  if (parts.length < 2) return [];
  const sld = parts.length >= 3 && parts[parts.length - 1].length === 2 && /^(?:co|com|org|net|ac|gov)$/.test(parts[parts.length - 2]) ? parts[parts.length - 3] : parts[parts.length - 2];
  const raw = (sld ?? "").replace(/[^a-z0-9]/g, "");
  if (!raw) return [];
  const bare = raw.replace(/^(?:get|try|use|join|go|hey|meet)(?=[a-z0-9]{4,}$)/, "").replace(/(?:hq|app|ai|io|labs|inc)$/, (x, at: number) => (at >= 4 ? "" : x));
  return [...new Set([raw, bare])];
}

/* ---------- the index of companies ---------- */

export interface FundingIndex {
  /** Companies by fundingKey(name). */
  byKey: Map<string, FundingTarget[]>;
  /** Companies by coreKey(name). */
  byCore: Map<string, FundingTarget[]>;
  /** Companies by their website's name part (siteStems). */
  bySite: Map<string, FundingTarget[]>;
}

/** Companies by name, by name without its tails, and by website. Placeholder names never go in. */
export function fundingIndex(companies: FundingTarget[]): FundingIndex {
  const idx: FundingIndex = { byKey: new Map(), byCore: new Map(), bySite: new Map() };
  const add = (m: Map<string, FundingTarget[]>, k: string, c: FundingTarget) => {
    if (!k) return;
    const list = m.get(k);
    if (!list) m.set(k, [c]);
    else if (!list.includes(c)) list.push(c);
  };
  for (const c of companies) {
    if (!c.name || isPlaceholderCompany(c.name)) continue;
    const k = fundingKey(c.name);
    if (!k) continue;
    add(idx.byKey, k, c);
    add(idx.byCore, coreKey(c.name), c);
    for (const st of siteStems(c.domain)) add(idx.bySite, st, c);
  }
  return idx;
}

/**
 * The first test, on a name alone (before a filing is fetched): the one company on Merlin whose
 * name it is exactly, or why not. Most filings stop here as "no-company".
 */
export function candidateFor(name: string, idx: FundingIndex): { company: FundingTarget } | { skip: FundingSkip } {
  const list = idx.byKey.get(fundingKey(name));
  if (!list?.length) return { skip: "no-company" };
  if (isGenericName(name) || list.some((c) => isGenericName(c.name))) return { skip: "generic-name" };
  if (list.length > 1) return { skip: "ambiguous" };
  return { company: list[0] };
}

/** What a filing says that matching reads. Never a person. */
export interface IssuerFacts {
  name: string;
  previousNames?: string[];
  stateName: string | null;
  industry: string | null;
}

/**
 * Every rule, on a listing's name (and previous names when the filing gives them): the company and
 * the rule, or why not. The place and industry are not checked here (confirmFor does, once the
 * filing is read); a company a rule found ends the search.
 */
export function candidateRule(f: Pick<IssuerFacts, "name" | "previousNames">, idx: FundingIndex): { company: FundingTarget; rule: FundingRule } | { skip: FundingSkip } {
  const exact = candidateFor(f.name, idx);
  if ("company" in exact) return { company: exact.company, rule: "name" };
  if (exact.skip !== "no-company") return exact;
  const tn = tradeName(f.name);
  if (tn) {
    const r = candidateFor(tn, idx);
    if ("company" in r) return { company: r.company, rule: "trade-name" };
  }
  for (const p of f.previousNames ?? []) {
    const r = candidateFor(p, idx);
    if ("company" in r) return { company: r.company, rule: "previous-name" };
  }
  const key = fundingKey(f.name);
  // name-core: one company with the name once its tails go, and its website says the same name.
  const core = coreKey(f.name);
  if (core.length >= 5 && !isGenericName(core) && !COMMON.has(core)) {
    const list = idx.byCore.get(core) ?? [];
    if (list.length > 1) return { skip: "ambiguous" };
    const c = list[0];
    if (c && !isGenericName(c.name)) {
      const stems = siteStems(c.domain);
      if (stems.includes(core) || stems.includes(key)) return { company: c, rule: "name-core" };
    }
  }
  // website: a name of two words or more, run together, is one company's website.
  if (key.length >= 6 && !isGenericName(f.name) && legal(f.name).replace(AND, " ").split(/\s+/).filter(Boolean).length >= 2) {
    const list = idx.bySite.get(key) ?? [];
    if (list.length > 1) return { skip: "ambiguous" };
    if (list[0] && !isGenericName(list[0].name)) return { company: list[0], rule: "website" };
  }
  return { skip: "no-company" };
}

/** The filing's place: "CALIFORNIA" -> United States, California; "UNITED KINGDOM" -> United Kingdom. */
export function filingPlace(stateName: string | null | undefined): { country: string | null; region: string | null } {
  if (!stateName) return { country: null, region: null };
  const g = normalizeHq(stateName);
  return { country: g.country, region: g.region };
}

/** Whether the places agree: false when they clearly differ; null when either side doesn't know. */
export function placeAgrees(a: { country: string | null; region: string | null }, b: { country: string | null; region: string | null }): boolean | null {
  if (!a.country || !b.country) return null;
  if (a.country !== b.country) return false;
  if (a.region && b.region) return a.region === b.region;
  return a.country === "United States" ? null : true;
}

/** Form D industry groups that name a business unlike most on Merlin, and the company industries they fit. */
const INDUSTRY_FAMILIES: [RegExp, RegExp][] = [
  [/^(?:commercial|construction|reits and finance|reits & finance|residential|other real estate)$/i, /real estate|property|construction|contractor|builder|storage|coworking|rental|architecture/i],
  [/^(?:oil and gas|oil & gas|coal mining)$/i, /oil|gas|energy|utilit/i],
  [/^(?:commercial banking|insurance|investing|investment banking|pooled investment fund)$/i, /bank|fintech|insurance|wealth|equity|venture|lending|mortgage|payment|accounting|financ/i],
];

/** The filing's industry group clearly contradicts the company's industry. Unknown on either side is no clash. */
export function industryClash(group: string | null | undefined, industry: string | null | undefined): boolean {
  if (!group || !industry) return false;
  const g = group.replace(/\s+/g, " ").trim();
  for (const [form, fits] of INDUSTRY_FAMILIES) if (form.test(g)) return !fits.test(industry);
  return false;
}

/**
 * The checks once the filing is read, for a company a rule found: the place and the industry
 * against the company's. Null when it matches, else why not. A one-word company name needs at least
 * the same country on both sides (the state too when both know it), and 5 letters or more.
 */
export function confirmFor(c: FundingTarget, f: Pick<IssuerFacts, "stateName" | "industry">, rule: FundingRule): FundingSkip | null {
  const agrees = placeAgrees(filingPlace(f.stateName), { country: c.country, region: c.region });
  if (agrees === false) return "place";
  // A one-word company found by its own name (exact, trade, previous or its core): the country must agree. The
  // website rule matches a name of two words or more on the issuer's side, so it is no one-word match.
  if (agrees === null && rule !== "website" && (rule === "name-core" ? coreWords(c.name).length === 1 : oneWord(c.name))) {
    const p = filingPlace(f.stateName);
    if (!p.country || p.country !== c.country || fundingKey(c.name).length < 5) return "place";
  }
  if (industryClash(f.industry, c.industry)) return "industry";
  return null;
}

/** confirmFor for the name rule, with the name checked again (the daily run's first test was on the listing's name). */
export function confirmMatch(c: FundingTarget, f: { name: string; stateName: string | null; industry: string | null }): FundingSkip | null {
  if (fundingKey(f.name) !== fundingKey(c.name)) return "no-company";
  return confirmFor(c, f, "name");
}

/** Every rule and its checks, on what a filing says: the company and the rule, or why not. */
export function matchIssuer(f: IssuerFacts, idx: FundingIndex): { company: FundingTarget; rule: FundingRule } | { skip: FundingSkip } {
  const r = candidateRule(f, idx);
  if ("skip" in r) return r;
  const why = confirmFor(r.company, f, r.rule);
  return why ? { skip: why } : r;
}
