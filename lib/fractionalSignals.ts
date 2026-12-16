/**
 * Who in a member's own sources works as a fractional: the signals and their weights (owner, Dec 16, 2026: "connect
 * the dots" across LinkedIn, Google, calendars, Granola and the member's own Claude or ChatGPT). Pure functions, no
 * imports from the table, for lib/growCandidates.ts and scripts/test-network-mining.mts.
 *
 * One small weight table. A person qualifies at LIKELY (40) or more; STRONG is 80 or more. Weak signals (meetings,
 * a meeting's title) only order people who already qualify: they never make someone a fractional on their own.
 *
 *   record      100  strong  on Merlin's record as a fractional seat holder (profile link, address, firm domain + name)
 *   claude       90  strong  the member's own Claude or ChatGPT saved them as a fractional (save_my_network)
 *   title        80  strong  the title says fractional, interim, part-time, outsourced, on-demand, freelance or
 *                            virtual C-level, "for hire", or a C-level title for several companies
 *   firmDomain   60  likely  an address at a fractional firm or collective (lib/fractionalFirms.ts), or at a seat
 *                            holder's own firm on record
 *   multiC       55  likely  two C-level titles at two companies at once ("CRO at A | CMO at B")
 *   practice     50  likely  founder, principal, owner or partner of a firm named like an advisory practice
 *   cConsult     50  likely  an advisor or consultant with a C-level function ("CFO Consultant", "Revenue Advisor")
 *   advisor      40  likely  an advisor title ("Board Advisor", "Advisor to B2B SaaS founders")
 *   meetTitle     8  weak    a meeting titled fractional, interim, intro or referral (Granola), ordering only
 */
import { FRACTIONAL_FIRM_DOMAINS, PRACTICE_WORDS } from "./fractionalFirms";

export const WEIGHTS = { record: 100, claude: 90, title: 80, firmDomain: 60, multiC: 55, practice: 50, cConsult: 50, advisor: 40, meetTitle: 8 } as const;
export type SignalKind = keyof typeof WEIGHTS;
export const STRONG = 80;
export const LIKELY = 40;
export type Grade = "strong" | "likely";
export const gradeOf = (w: number): Grade | null => (w >= STRONG ? "strong" : w >= LIKELY ? "likely" : null);

export interface Signal {
  kind: SignalKind;
  w: number;
  /** The reason in the member's words: "Title says Interim CFO". */
  why: string;
}

const flat = (v: unknown) =>
  String(v ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** A title as quoted in a reason: short, whole words. */
export function quoteTitle(t: string, max = 36): string {
  const s = flat(t);
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 12)).replace(/[\s|,&/-]+$/, "")}…`;
}

/** A C-level or senior leader title, as written in short or long. */
const C = "(?:c[a-z]{1,2}o|cxo|c-suite|c-level|chief [a-z]+(?: [a-z]+)? officer|vp|svp|evp|vice president|head of [a-z]+|controller|gc|general counsel|exec(?:utive)?s?|leader(?:ship)?)";
const CRE = new RegExp(`\\b${C}\\b`, "i");
const STRONG_RES: RegExp[] = [
  /\bfractional\b/i,
  /\binterim\b/i,
  new RegExp(`\\bpart[- ]?time\\s+(?:[a-z]+\\s+)?${C}\\b`, "i"),
  new RegExp(`\\b${C}\\b[^|,]*\\(?part[- ]?time\\)?`, "i"),
  new RegExp(`\\b(?:outsourced|on[- ]demand|freelance|independent|virtual|time[- ]?share|shared|portfolio|contract)\\s+(?:[a-z]+\\s+)?${C}\\b`, "i"),
  /\bv(?:cfo|cmo|cro|coo|cto|ciso|cpo|chro)\b/i,
  new RegExp(`\\b${C}s?\\s+(?:for|to)\\s+hire\\b`, "i"),
  new RegExp(`\\b${C}\\b[^|]*\\b(?:to|for|at|across|with)\\s+(?:multiple|several|many|various|\\d+)\\s+(?:[a-z0-9-]+\\s+){0,2}(?:companies|startups|brands|businesses|clients|firms|founders|portfolio companies)\\b`, "i"),
];
/** Titles that say advisor but mean money or property, never a fractional. */
const NOT_ADVISOR = /\b(?:financial (?:advisor|adviser|planner)|wealth|investment (?:advisor|adviser)|insurance|mortgage|real estate|realtor|student|academic|admissions|tax (?:advisor|adviser)|benefits)\b/i;
const ADVISE = /\b(?:advis(?:or|er|ors|ers|ory|ing)|consult(?:ant|ants|ing)?)\b/i;
const FUNCTION_WORDS = /\b(?:revenue|gtm|go[- ]to[- ]market|growth|finance|financial|marketing|sales|revops|operations|ops|people|hr|product|technology|security|strategy)\b/i;
const OWNER = /\b(?:founder|co-?founder|principal|owner|managing partner|managing director|president|ceo|partner)\b/i;
const OWNER_SOLO = /\b(?:founder|co-?founder|principal|owner)\b/i;
const PRACTICE_STRONG = /\b(?:advisory|advisors|advisers|consulting|consultants|collective|cfo|cmo|cro|coo|cto|gtm|revops|fractional|interim)\b/i;
const PRACTICE_WEAK = new RegExp(`\\b(?:${PRACTICE_WORDS.filter((w) => !PRACTICE_STRONG.test(w)).join("|")})\\b`, "i");

/** The firm a title names after "at", "@", a comma or a pipe: "Founder, Northbeam Advisory" -> "Northbeam Advisory". */
const firmsInTitle = (t: string) =>
  t
    .split(/\s+(?:at|@)\s+|\s*[,|@·]\s*|\s+-\s+/i)
    .slice(1)
    .map((x) => x.trim())
    .filter(Boolean);

/** What a title (and the company beside it) says about someone working as a fractional. Strongest first. */
export function titleSignals(titleRaw: string | null | undefined, companyRaw?: string | null): Signal[] {
  const t = flat(titleRaw);
  const co = flat(companyRaw);
  const out: Signal[] = [];
  if (!t && !co) return out;
  const q = quoteTitle(t);
  if (t && STRONG_RES.some((r) => r.test(t))) out.push({ kind: "title", w: WEIGHTS.title, why: `Title says ${q}` });
  if (t) {
    // Two C-level titles at two places at once: "CRO at Lumen | CMO at Bolt".
    const parts = t.split(/\s*[|/•·;]\s*|\s+&\s+(?=\S+\s+at\s)/).filter((p) => CRE.test(p) && !ADVISE.test(p));
    if (parts.length >= 2 && (t.match(/\s(?:at|@)\s/gi)?.length ?? 0) >= 2) out.push({ kind: "multiC", w: WEIGHTS.multiC, why: "Holds more than one C-level title" });
    if (!NOT_ADVISOR.test(t) && ADVISE.test(t)) {
      if (CRE.test(t) || FUNCTION_WORDS.test(t)) out.push({ kind: "cConsult", w: WEIGHTS.cConsult, why: `Title says ${q}` });
      else if (/\badvis/i.test(t)) out.push({ kind: "advisor", w: WEIGHTS.advisor, why: `Title says ${q}` });
    }
  }
  // An owner of a firm named like an advisory practice, the firm in the title or beside it.
  const firms = [...firmsInTitle(t), co].filter(Boolean);
  if (OWNER.test(t) && firms.some((f) => PRACTICE_STRONG.test(f) || (OWNER_SOLO.test(t) && PRACTICE_WEAK.test(f)))) {
    const firm = firms.find((f) => PRACTICE_STRONG.test(f) || PRACTICE_WEAK.test(f))!;
    const role = (OWNER.exec(t)?.[0] ?? "Founder").replace(/^\w/, (x) => x.toUpperCase());
    out.push({ kind: "practice", w: WEIGHTS.practice, why: `${role} at ${quoteTitle(firm, 30)}` });
  }
  return out.sort((a, b) => b.w - a.w);
}

const FIRMS = new Set(FRACTIONAL_FIRM_DOMAINS);
/** The domain of an address, lowercase, or null. */
export const domainOfEmail = (e: string | null | undefined) => {
  const m = /@([a-z0-9.-]+\.[a-z]{2,})$/i.exec(String(e ?? "").trim());
  return m ? m[1].toLowerCase() : null;
};
/** An address at a fractional firm: on the list, or among the seat holders' own firms on record (`more`). */
export function domainSignal(email: string | null | undefined, more?: ReadonlySet<string>): Signal | null {
  const d = domainOfEmail(email);
  if (!d) return null;
  const hit = (set: ReadonlySet<string>) => [...domainTails(d)].some((x) => set.has(x));
  if (hit(FIRMS) || (more && hit(more))) return { kind: "firmDomain", w: WEIGHTS.firmDomain, why: "Email at a fractional firm" };
  return null;
}
/** a.b.example.com -> a.b.example.com, b.example.com, example.com */
function* domainTails(d: string) {
  const parts = d.split(".");
  for (let i = 0; i + 2 <= parts.length; i++) yield parts.slice(i).join(".");
}

/** A meeting's title that hints at fractional work (Granola): ordering only, never enough by itself. */
export const meetTitleSignal = (title: string | null | undefined): Signal | null =>
  /\b(?:fractional|interim|intro|introduction|referral)\b/i.test(String(title ?? "")) ? { kind: "meetTitle", w: WEIGHTS.meetTitle, why: "Met on a call about fractional work" } : null;

/**
 * Known to be outside the United States by their address: a country's own domain (co.uk, .de, .ca). Unknown is not
 * outside: most addresses say nothing (owner rule: never invite someone known to be in California or outside the US).
 */
const ABROAD_TLDS = new Set(["uk", "de", "fr", "ca", "au", "nl", "es", "it", "ie", "in", "se", "ch", "nz", "br", "mx", "jp", "sg", "za", "be", "dk", "no", "fi", "pl", "at", "il", "pt", "ar", "cl", "cn", "hk", "kr", "tw", "ph", "my", "ae", "sa", "ng", "ke", "eg", "tr", "gr", "cz", "hu", "ro", "ua", "ru"]);
export const abroadByEmail = (email: string | null | undefined) => {
  const d = domainOfEmail(email);
  return !!d && ABROAD_TLDS.has(d.split(".").pop()!);
};
