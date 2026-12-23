/**
 * Starter emails (lib/starter), the second pass: reading a profile a provider returned. Pure, no network.
 *
 *  - whose it is: the same full name, and a history that shows a client of theirs on file with a fractional, interim,
 *    advisor or consulting role; or that client in any role together with a firm of their own; or their firm on file.
 *    The same name at the client as a regular employee is not enough.
 *  - where they are: California or outside the United States stops everything (lib/clay/rules.ts neverWhy).
 *  - which firm is theirs: a job they hold now as founder, owner, principal, CEO or managing partner, or at a firm named
 *    for them; never a client, never a fractional role's company.
 *  - which address is kept: the rules of lib/starter/types.ts, never looser.
 */
import { neverWhy } from "../clay/rules";
import { normalizeHq } from "../geo";
import { acceptEmail, acceptProfileEmail, firmDomainFrom, isFreeMail, ownSiteOf, plainWords, profileLink, type RejectWhy } from "./types";

export interface ProfileJob {
  company: string;
  domain: string | null;
  title: string;
  current: boolean;
}
export interface Profile {
  name: string;
  link: string | null;
  /** Their own place in words, or null when the provider gives none. */
  place: string | null;
  jobs: ProfileJob[];
}
/** What Merlin knows of the person asked about. */
export interface Known {
  name: string;
  /** Domains and names of every company on file where they hold or held a seat. */
  clients: string[];
  clientNames: string[];
  /** Their own firm's website on file (group fr). */
  site?: string;
}

const US = "United States";
const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const text = (x: unknown): string => (typeof x === "string" ? x.trim().slice(0, 300) : "");
const LEGAL = /\b(llc|l l c|inc|incorporated|ltd|limited|corp|corporation|pllc|lp|llp|co)\b/g;
const firmKey = (x: string) => plainWords(x).replace(LEGAL, " ").replace(/[^a-z0-9]/g, "") || plainWords(x).replace(/[^a-z0-9]/g, "");

export function hostOf(raw: unknown): string | null {
  const v = text(raw).toLowerCase();
  if (!v) return null;
  try {
    const h = new URL(/^[a-z]+:\/\//.test(v) ? v : `https://${v}`).hostname.replace(/^www\./, "");
    return h.includes(".") ? h : null;
  } catch {
    return null;
  }
}
/** One is the other, or a subdomain of it. */
const sameSite = (a: string, b: string) => a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);

/** A country code as its name, so "CA" is Canada and never California. */
function countryOf(l: Record<string, unknown>): string {
  const named = text(l.country) || text(l.country_name);
  const code = (named.length === 2 ? named : named ? "" : text(l.country_code)).toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return named;
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code === "UK" ? "GB" : code) ?? code;
  } catch {
    return code;
  }
}
/** A place as a provider gives it (words, or city, region and country) in words. */
export function placeText(raw: unknown): string | null {
  if (typeof raw === "string") return text(raw) || null;
  const l = obj(raw);
  if (!l) return null;
  const parts = [text(l.city), text(l.region) || text(l.state) || text(l.state_code), countryOf(l)].filter(Boolean);
  return parts.length ? parts.join(", ") : text(l.default) || text(l.short) || null;
}
/** Their own place keeps them in Merlin: California, or outside the United States. No place given is no. */
export function barred(place: string | null | undefined): boolean {
  if (!place) return false;
  if (neverWhy({ location: place, companyCountry: US, companyRegion: null })) return true;
  // "City, Region, Country": a last part that is neither the United States nor one of its states is abroad, known to lib/geo.ts or not.
  const parts = place.split(",").map((x) => x.trim()).filter(Boolean);
  if (parts.length < 3) return false;
  return normalizeHq(place)?.country !== US && normalizeHq(`Town, ${parts[parts.length - 1]}`)?.country !== US;
}

/** A profile link that is a public name, never the coded member id Sales Navigator links carry. */
export function publicLink(raw: unknown): string | null {
  const l = profileLink(raw);
  return l && !/\/in\/(ACwAA|ACoAA|AEMAA)/.test(l) ? l : null;
}

function jobOf(raw: unknown): ProfileJob | null {
  const j = obj(raw);
  if (!j) return null;
  const co = obj(j.company);
  const company = text(co?.name) || text(j.company) || text(j.company_name);
  const title = text(j.title) || text(j.job_title);
  if (!company && !title) return null;
  const now = j.is_current ?? j.job_is_current;
  const end = text(j.end_at) || text(j.job_end_date) || text(j.end_date);
  return { company, domain: hostOf(co?.domain) ?? hostOf(j.company_domain) ?? hostOf(j.domain) ?? hostOf(co?.website), title, current: typeof now === "boolean" ? now : !end };
}
/** One person's record, in either provider's shape (employment.current and all; experiences). */
export function profileOf(raw: unknown): Profile | null {
  const p = obj(raw);
  if (!p) return null;
  const name = text(p.full_name) || text(p.name) || [text(p.first_name), text(p.last_name)].filter(Boolean).join(" ");
  if (!name) return null;
  const emp = obj(p.employment);
  const rows = [...(Array.isArray(emp?.all) ? emp.all : []), ...(emp?.current ? [emp.current] : []), ...(Array.isArray(p.experiences) ? p.experiences : [])];
  const jobs: ProfileJob[] = [];
  const seen = new Set<string>();
  for (const r of rows.slice(0, 80)) {
    const j = jobOf(r);
    const k = j ? `${firmKey(j.company)}|${plainWords(j.title)}|${j.current}` : "";
    if (j && !seen.has(k)) {
      seen.add(k);
      jobs.push(j);
    }
  }
  const net = obj(obj(p.social_profiles)?.professional_network);
  const link = [net?.url, p.linkedin_url, p.person_linkedin_url, p.linkedin].map(publicLink).find(Boolean) ?? null;
  return { name, link, place: placeText(p.location), jobs };
}

/** The same person's name: first and last words the same, a middle name or letters after it allowed. */
export function sameFullName(a: string, b: string): boolean {
  const x = plainWords(a).split(" ");
  const y = plainWords(b).split(" ");
  if (x.length < 2 || y.length < 2 || x[0] !== y[0]) return false;
  return x.join(" ") === y.join(" ") || y.slice(1, 4).includes(x[x.length - 1]) || x.slice(1, 4).includes(y[y.length - 1]);
}

const CLIENT_ROLE = /\b(fractional|interim|advis[oe]r|advisory|consultant|consulting)\b/i;
const FRACTIONAL_ROLE = /\b(fractional|interim|part[- ]time|outsourced)\b/i;
const RUNS = /\b(?:co-?founder|founder|ceo|chief executive officer|managing partner)\b/i;
/** "Owner" and "Principal" on their own, never "Product Owner" or "Principal Engineer". */
const OWNS = /(?:^|[,&/|+(-]\s*|\band\s+|\bbusiness\s+)(?:owner|principal)(?:\s*$|\s*[,&/|+)-]|\s+(?:and|of|at|consultant|advis[oe]r|strategist)\b)/i;
const NOT_RUNS = /\b(assistant|former|to (?:the )?(?:ceo|founder|owner)|office of)\b/i;
const NO_FIRM = /^(self employed|freelance|freelancer|independent|independent consultant|consultant|consulting|various|various companies|multiple|multiple clients|stealth|stealth startup|confidential|retired|n a|none)$/;
const FIRM_WORDS = /\b(the|and|group|partners|consulting|consultants|advisors|advisory|solutions|strategies|strategy|llc|inc|ltd|co|company|associates|ventures|services)\b/g;

/** The job is at a company on file where they hold or held a seat. */
export const isClientJob = (j: ProfileJob, k: Known) => {
  if (j.domain && k.clients.some((c) => sameSite(j.domain!, c.toLowerCase().replace(/^www\./, "")))) return true;
  const n = firmKey(j.company);
  return n.length >= 2 && k.clientNames.some((c) => firmKey(c) === n);
};
/** "Marsh Advisory" for Ava Marsh: a firm named for them. */
function namedForThem(company: string, name: string): boolean {
  const words = plainWords(name).split(" ");
  const last = words[words.length - 1];
  const rest = plainWords(company).replace(/&/g, " ").replace(FIRM_WORDS, " ").replace(/\s+/g, " ").trim();
  if (rest === plainWords(name) || rest === `${words[0]} ${last}`) return true;
  return last.length >= 4 && rest === last && plainWords(company) !== rest;
}

/** The firms of their own they run now. For someone whose firm's website is on file, that firm alone. */
export function ownFirms(p: Profile, k: Known): { company: string; domain: string | null }[] {
  if (k.site) return [{ company: p.jobs.find((j) => j.domain && sameSite(j.domain, k.site!))?.company ?? "", domain: k.site }];
  const out = new Map<string, { company: string; domain: string | null }>();
  for (const j of p.jobs) {
    if (!j.current || !j.company || NO_FIRM.test(plainWords(j.company)) || isClientJob(j, k)) continue;
    const runs = !NOT_RUNS.test(j.title) && !FRACTIONAL_ROLE.test(j.title) && (RUNS.test(j.title) || OWNS.test(j.title));
    if (!runs && !namedForThem(j.company, k.name)) continue;
    const key = firmKey(j.company);
    if (!out.get(key)?.domain) out.set(key, { company: j.company, domain: j.domain && !isFreeMail(j.domain) ? firmSite(j.domain) : null });
  }
  return [...out.values()];
}
/** A firm's domain a provider gave, unless it is a social page, a directory or a site builder. */
const firmSite = (domain: string) => ownSiteOf(`https://${domain}`, []);

/** none: the client is not in their history. weak: it is, as a regular employee. strong: theirs. */
export function matchOf(p: Profile, k: Known): "none" | "weak" | "strong" {
  if (!sameFullName(k.name, p.name)) return "none";
  if (k.site && p.jobs.some((j) => j.domain && sameSite(j.domain, k.site!))) return "strong";
  const at = p.jobs.filter((j) => isClientJob(j, k));
  if (!at.length) return "none";
  if (at.some((j) => CLIENT_ROLE.test(j.title))) return "strong";
  return !k.site && ownFirms(p, k).length ? "strong" : "weak";
}

/** Every domain an address may never be at: clients on file, and companies the profile says they are fractional at. */
export function clientSites(p: Profile, k: Known): string[] {
  const own = ownFirms(p, k).flatMap((f) => (f.domain ? [f.domain] : []));
  const more = p.jobs.filter((j) => j.domain && FRACTIONAL_ROLE.test(j.title) && !own.some((d) => sameSite(d, j.domain!))).map((j) => j.domain!);
  return [...new Set([...k.clients, ...more])];
}

/**
 * Whether a found address is kept. Verified, no role mailbox, never a client's (acceptProfileEmail); then at their own
 * firm's domain or personal. `trusted` is the profile link path's own rule (group fp, the link was on file): any
 * verified address that is not a client's.
 */
export function keepFound(email: unknown, verified: boolean, p: Profile, k: Known, trusted: boolean): { ok: true; email: string } | { ok: false; why: RejectWhy } {
  const clients = clientSites(p, k);
  const b = acceptProfileEmail(email, clients, verified);
  if (!b.ok || trusted) return b;
  const domain = b.email.split("@")[1] ?? "";
  if (isFreeMail(domain)) return b;
  for (const f of ownFirms(p, k)) {
    if (f.domain && acceptEmail(b.email, f.domain, true).ok) return b;
    if (!k.site && f.company && firmDomainFrom(`https://${domain}`, f.company, clients)) return b;
  }
  return { ok: false, why: "not their own firm" };
}
