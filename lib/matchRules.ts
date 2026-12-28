/**
 * The rules every match list shares, pure (no I/O, no imports), so the server (Crystal Ball, Act now,
 * today's moves, the connector's find_clients) and the pages (Companies, Hiring now, My
 * Network) read the same ones, and scripts/test-matches.mts checks them with made-up records.
 *
 *   Roles        one row per company and role, never one per contact: two rows at one company whose
 *                titles name the same role (roleKey) are one match. A full-time job is no fractional
 *                match: it is left out of every fractional list, and shows only where the member
 *                filters for Full-time (isFullTimeRole).
 *   Own work     a company where the member holds or held a seat (a client now, a past client, a
 *                former employer), or a deal they won, is never a prospect (notProspect).
 *   Words        list values read as a clean list ("SMB software, SaaS"), never "SMB Software. SaaS";
 *                a line built from a template never reads "undefined", "null", "with them at", a
 *                doubled stop or a space before a stop (tidyLine).
 */

/* ---------- roles ---------- */

/** Words that say how the work is arranged, not what the job is: they never make two titles different. */
const ARRANGEMENT = new Set("fractional interim parttime contract contractor freelance freelancer remote".split(" "));

/**
 * A role's title as two rows of one role are compared: brackets out, then everything after the first
 * " - ", ",", "|" or ":", then the arrangement words (fractional, interim, part-time, contract,
 * remote), case and punctuation. "Fractional VP Sales (Remote)" and "VP Sales - Interim" read "vp sales".
 */
export function roleWords(title: string | null | undefined): string {
  let s = String(title ?? "").normalize("NFKC");
  for (let i = 0; i < 3; i++) s = s.replace(/\s*[([{][^()[\]{}]*[)\]}]/g, " ");
  s = s.split(/\s+[-–—]\s+|[,|:]/)[0] ?? "";
  return s
    .toLowerCase()
    .replace(/part[\s-]*time/g, "parttime")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !ARRANGEMENT.has(w))
    .join(" ");
}

/** One match's key: the company, then the role's title as roleWords reads it, else its function. */
export function roleKey(companyId: string, title: string | null | undefined, fn?: string | null): string {
  const t = roleWords(title);
  return `${companyId}\u0000${t || `fn:${String(fn ?? "").toLowerCase()}`}`;
}

/** The rows with one per key, in their order: the first row of each key stays. */
export function onePerKey<T>(rows: readonly T[], keyOf: (r: T) => string | null): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of rows) {
    const k = keyOf(r);
    if (k !== null) {
      if (seen.has(k)) continue;
      seen.add(k);
    }
    out.push(r);
  }
  return out;
}

/**
 * An advisor seat: the title is Advisor and nothing more ("Advisor", "Advisor, GTM", "Advisor to the CEO"), a board's or a
 * leader's ("Advisory Board Member", "Advisory CFO"), or a GTM word comes right before it ("GTM Advisor"). "Sales Advisor" is a
 * store job, and "Advisory Solution Consultant", "Advisory Manager" and "Advisor Relations Manager" are grades and teams at
 * large employers: full-time jobs (checked against the live list, Dec 24, 2026).
 */
export const ADVISOR_SEAT =
  /^\W*advis(?:or|er)s?\b(?=\s*(?:$|[,:;(|/&–—-]|(?:to|for|on)\b))|^\W*advisory\b(?=\s*(?:$|[,:;(|/&–—-]|(?:board|council|role|seat|position|engagement|capacity|c[a-z]{1,2}o|chief|vp|vice president|head)\b))|\b(?:gtm|go[\s-]to[\s-]market|revenue|growth|board|strategic|startup)\s+advis(?:or|er)s?\b|\b(?:gtm|go[\s-]to[\s-]market|revenue|growth|board|strategic|startup)\s+advisory\b(?=\s*(?:$|[,:;(|/&–—-]|(?:board|role|seat|position|engagement)\b))/i;
const SAYS_ADVISOR = /\badvis(?:or|er|ory)s?\b/i;
/** Work a title calls part of a week, or for a while, in so many words. */
const SAYS_FRACTIONAL = /\b(?:fractional|interim|part[\s-]?time|contract(?:or)?|freelance(?:r)?|1099)\b/i;
/** A full-time job's own name: what "Advisory" or "Advisor" beside it grades. */
const JOB_NAME =
  /\b(?:(?:solutions?|sales|technical|presales|pre-sales|business|systems?|implementation|functional|customer|services?|security|cloud|data|product|software|risk|tax|it)\s+consultants?|architects?|engineers?|developers?|scientists?|programmers?|account (?:executives?|managers?|directors?)|sales (?:executives?|representatives?|specialists?|managers?)|(?:program|project|product|delivery|customer success|success|relationship|partner|engagement) managers?|managers?$|analysts?|specialists?|administrators?|associates?|representatives?|technicians?)\b|^\W*advisory\b.*\bconsultants?\b/i;
/**
 * A large employer's level name (outside test, Dec 27, 2026): "Advisory Presales Solution Consultant" and "Advisor Partner
 * Technical Architect" are full-time jobs whose grade is Advisory, not an advisor's seat. The title says advisor or advisory,
 * is no advisor seat (ADVISOR_SEAT), names a job, and nothing in it says the work is fractional.
 */
export const isLevelTitle = (title: string | null | undefined): boolean => {
  const t = String(title ?? "").replace(/\s+/g, " ").trim();
  return SAYS_ADVISOR.test(t) && !ADVISOR_SEAT.test(t) && !SAYS_FRACTIONAL.test(t) && JOB_NAME.test(t);
};

/**
 * A full-time job, not fractional work: its type says Full-time, or its title does ("Full-time",
 * "Full time", "FTE", "Permanent") while nothing in it says fractional, interim, part-time or contract.
 * A level name (isLevelTitle) is one too, unless its type says Fractional, Interim or Project.
 */
export function isFullTimeRole(x: { type?: string | null; title?: string | null }): boolean {
  const type = String(x.type ?? "").trim().toLowerCase();
  if (type === "full-time" || type === "full time" || type === "fulltime") return true;
  const t = String(x.title ?? "");
  if (!t) return false;
  if ((!type || type === "advisory") && isLevelTitle(t)) return true;
  if (/\b(fractional|interim|part[\s-]?time|contract(or)?|freelance|advisor|advisory)\b/i.test(t)) return false;
  return /(?<!\bnot\s)(?<!\bnon[\s-]?)\bfull[\s-]?time\b|\bftes?\b|\bpermanent\b/i.test(t);
}

/** The member asked for full-time jobs: their Type filter has Full-time in it. */
export const wantsFullTime = (types: readonly string[] | null | undefined) => (types ?? []).some((t) => /^full[\s-]?time$/i.test(t.trim()));

/* ---------- the member's own work ---------- */

/**
 * The companies never offered to a member as a prospect, by id: the ones in their own clients
 * (Me.clients: a seat held now or before, a won deal, an Evidence Bank case), the ones where a seat
 * is theirs on the record (EngagementRec.yours), and the ones in their pipeline at Won.
 */
export function ownCompanyIds(x: {
  clients?: readonly { id: string }[] | null;
  yours?: Iterable<string> | null;
  won?: Iterable<string> | null;
}): Set<string> {
  const out = new Set<string>();
  for (const c of x.clients ?? []) if (c?.id) out.add(c.id);
  for (const id of x.yours ?? []) if (id) out.add(id);
  for (const id of x.won ?? []) if (id) out.add(id);
  return out;
}

/** A company that may be offered as a prospect: none of the member's own (ownCompanyIds). */
export const notProspect = (own: ReadonlySet<string>) => (companyId: string | null | undefined) => !!companyId && !own.has(companyId);

/* ---------- words ---------- */

/**
 * A list value as a sentence says it: a plain capitalised word goes lower case, a word with its own
 * capitals keeps them ("SMB Software" reads "SMB software", "SaaS" stays "SaaS").
 */
export const listValue = (v: string) =>
  v
    .trim()
    .split(/\s+/)
    .map((w, k) => (k > 0 && /^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w))
    .join(" ");

/** Values as one clean list: "SMB software, SaaS". Empty and repeated values go. */
export function cleanList(values: readonly (string | null | undefined)[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const t = String(v ?? "").replace(/[.\s]+$/, "").trim();
    if (!t || /^(undefined|null)$/i.test(t) || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(listValue(t));
  }
  return out.join(", ");
}

/** A part that is a value, not a sentence: a few words, no verb ("SMB Software", "SaaS", "51 to 200 people"). */
const VERBISH = /\b(is|are|was|were|has|have|had|may|might|can|could|should|would|will|usually|means|mean|fits?|needs?|hired|hiring|posted|raised|ended|left|started|joined|lists?|shows?|opens?|comes?|reads?|says?|went|looks?|seems?|like)\b/i;
const isValuePart = (p: string) => !/[.!?]$/.test(p) && p.split(/\s+/).length <= 4 && !VERBISH.test(p);

/**
 * Parts of a line (split on " · ") said as sentences: a run of values reads as one clean list, a
 * sentence stays a sentence. ["SMB Software", "SaaS", "Money in usually means hiring"] reads
 * "SMB software, SaaS. Money in usually means hiring", never "SMB Software. SaaS. Money ...".
 */
export function sentenceParts(parts: readonly string[]): string {
  const out: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length) out.push(run.length > 1 ? cleanList(run) : run[0]);
    run = [];
  };
  for (const raw of parts) {
    const p = String(raw ?? "").trim();
    if (!p) continue;
    if (isValuePart(p)) run.push(p);
    else (flush(), out.push(p.replace(/[.\s]+$/, "")));
  }
  flush();
  return tidyLine(out.join(". "));
}

/**
 * A line built from a template, tidied: no "undefined" or "null" where a value was missing, no
 * doubled stop or comma, no space before a stop, no empty brackets, one space between words, and
 * "with them at X" reads "at X" (a person who isn't known is never "them").
 */
export function tidyLine(s: string): string {
  return String(s ?? "")
    .replace(/\b(undefined|null|NaN)\b/g, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\b(up|in|back) with them at\b/gi, "$1 at")
    .replace(/\b(a meeting|a call|a note|a message|an intro) with them at\b/gi, "$1 at")
    .replace(/[ \t]+([.,;:!?])/g, "$1")
    .replace(/([,;:!?])(?:\s*\1)+/g, "$1")
    .replace(/(?<!\.)\.(?:[ \t]*\.)(?!\.)/g, ".")
    .replace(/\.\s*,/g, ".")
    .replace(/,\s*\./g, ".")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[ \t]+|[ \t]+$/gm, "");
}

/** What tidyLine would change in a line, for the copy suite: the patterns a template must never produce. */
export const UNTIDY = /\b(undefined|null|NaN)\b|\bwith them at\b|(?<!\.)\.\.(?!\.)|,,|[ \t][,;:]|[ \t]\.(?=\s|$)|\(\s*\)/;
