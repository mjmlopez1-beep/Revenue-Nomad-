/**
 * A member's jobs and reviews on Revenue Nomad (./page.ts), turned into the parts of a case study by fixed rules. Pure.
 *
 *   The member's own words say what was wrong, what they did and what changed. Every number is one of those words.
 *   The reviewer's words are one whole sentence of theirs, character for character, or nothing.
 *   A number is never put in the reviewer's mouth, and a review is joined to its job by the request it answered.
 *
 * What can't be read for certain is left out: a job Merlin doesn't know from the member's own Revenue Nomad answer, a
 * sentence about a plan or a goal, a number with no plain subject.
 */
import { coFold, type RnEngagement } from "./model";
import { reaches, type PageBlock, type PageJob, type PageReview } from "./page";

/** One big number on the page: "20" over "first inbound leads". `from` is the member's sentence it stands in. */
export interface BigNumber {
  n: string;
  k: string;
  from: string;
}
export interface Told {
  /** Before and after, both in the member's sentence. */
  pairs: { k: string; before: string; after: string }[];
  big: BigNumber[];
  /** How each result reads in a headline, best first. `own`: the client is its subject ("got its first 20 inbound leads"). */
  heads: { own: boolean; t: string; score: number }[];
}
export interface Story {
  job: PageJob;
  told: Told;
  problem: string;
  did: string;
  numbers: string;
  title: string;
  review: { text: string; by: string; title: string; on: string; again: boolean } | null;
  /** A review came for this job, whether or not a sentence of it is used. */
  reviewed: boolean;
}

/** Whole sentences, never across a line break, so each one stands in the text as it was written. */
export const sentences = (t: string): string[] =>
  String(t ?? "")
    .split(/\n+/)
    .flatMap((l) => l.replace(/^\s*[-•*]\s+/, "").split(/(?<=[.!?]["”']?)\s+(?=["“'$]?[A-Z0-9])/))
    .map((x) => x.trim())
    .filter(Boolean);
/** The member's words without any sentence that carries an address, a phone number or a link, cut at a sentence. */
export function plainWords(t: string, max: number): string {
  let out = "";
  for (const s of sentences(t)) {
    if (reaches(s)) continue;
    const next = out ? `${out} ${s}` : s;
    if (next.length > max) break;
    out = next;
  }
  return out;
}

const V = String.raw`\$?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|[KMB]\b|x\b|million\b|billion\b))?`;
/** A plan, a goal, a guess or a "not": no result is read from such a sentence. */
const UNSURE = /\b(?:goals?|targets?|targeting|targeted|plans?|planned|aim|aimed|hope|hoped|expects?|expected|projected|would|could|should|will|if|not|never|no longer|almost|nearly|on track)\b|n['’]t\b/i;
/** Words that are no subject of a number. */
const NO_SUBJECT = /\b(?:i|we|he|she|they|you|it|this|that|these|those|which|who|and|but|when|while|after|before|by|with|for|in|from|to|as|then|there|was|were|is|are|had|have|has)\b/i;
const TIME = /^(?:second|minute|hour|day|week|month|quarter|year|time|of|and|the|a|an|or|in|at|per)s?\b/i;
const SMALL = /^(?:the|our|their|its|a|an|average|total)\s+/i;
/** A length of time beside a number ("74 days"). */
const LONG = String.raw`(?:minutes?|hours?|days?|weeks?|months?|years?)`;
/** How long a rise took, kept beside it: "51%" alone would say less than "51% a month". */
const PER = /^\s*(?:,\s*)?((?:a|per|each|every) (?:month|quarter|year|week)|(?:in|over|within) (?:the first |a |an |one |\d{1,2} )(?:months?|quarters?|years?|weeks?|\d{1,3} days)|year over year)\b/i;
const isYear = (t: string) => /^(?:19|20)\d{2}$/.test(t.trim());
const kind = (t: string) => (/^\$/.test(t.trim()) ? "$" : /%$/.test(t.trim()) ? "%" : /x$/i.test(t.trim()) ? "x" : "n");
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** As it reads mid-sentence: "Win rate" is "win rate", "ARR" and "SDR team" stay. */
const low = (t: string) => (/^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
function subject(raw: string | undefined): string {
  let t = String(raw ?? "").replace(/^(?:in|over|within|through|by)\s[^,]{1,40},\s*/i, "").trim();
  for (let i = 0; i < 3 && SMALL.test(t); i++) t = t.replace(SMALL, "");
  t = t.replace(/\s+(?:has|have|had)$/i, "").trim();
  return t && t.length <= 48 && t.split(/\s+/).length <= 5 && /^\p{L}[\p{L}\p{N}\s/&'’-]*$/u.test(t) && !NO_SUBJECT.test(t) ? t : "";
}
const WENT = String.raw`(?:went|ran|grew|rose|increased|improved|climbed|moved|jumped|fell|dropped|shrank|decreased)`;
const wayOf = (verb: string) =>
  /improv/i.test(verb) ? { past: "improved", noun: "improvement in" } : /fell|drop|decreas|cut|reduc|lower/i.test(verb) ? { past: "fell", noun: "drop in" } : { past: "rose", noun: "rise in" };

/** What changed, read from the member's own words: at most one result a sentence. */
export function readResults(text: string): Told {
  const pairs: Told["pairs"] = [];
  const big: BigNumber[] = [];
  const heads: Told["heads"] = [];
  const known = new Set<string>();
  const fresh = (k: string) => !known.has(k.toLowerCase()) && !!known.add(k.toLowerCase());
  for (const s of sentences(text)) {
    if (UNSURE.test(s) || reaches(s) || s.length > 400) continue;
    // Win rate went from 22% to 31%. / Grew the team from 3 to 10 reps.
    let m = new RegExp(String.raw`^(.*?)\bfrom (${V})(?:\s+(${LONG}))?\s+to (${V})(?:\s+(${LONG}))?(.*)$`, "i").exec(s);
    if (m) {
      const unit = m[5] ?? "";
      const [before, after] = [m[2].trim(), m[4].trim()].map((x) => (unit ? `${x} ${unit}` : x));
      const one = !m[3] || m[3].replace(/s$/i, "").toLowerCase() === unit.replace(/s$/i, "").toLowerCase();
      if (one && !(isYear(m[2]) && isYear(m[4])) && kind(m[2]) === kind(m[4]) && before !== after) {
        const lead = m[1].trim();
        const verb = new RegExp(String.raw`^(.+?)\s+${WENT}(?:\s+\w+ly)?$`, "i").exec(lead);
        const did = /^(?:\w+ly\s+)?(?:grew|raised|increased|improved|took|moved|cut|reduced|lifted|scaled|shortened|brought|lowered)\s+(.+)$/i.exec(lead);
        const tail = /^\s+([a-z][a-z-]*(?:\s[a-z][a-z-]*)?)(?=[.,]|$|\s(?:in|within|over|by|across|at|per|a|after)\b)/i.exec(m[6]);
        const k = subject(verb?.[1]) || subject(did?.[1]) || (tail && !TIME.test(tail[1]) ? subject(tail[1]) : "");
        if (k && fresh(k)) {
          pairs.push({ k: cap(k), before, after });
          heads.push({ own: false, t: `${low(k)} went from ${before} to ${after}`, score: 4 });
        }
      }
      continue;
    }
    // Generated the first 20 inbound leads.
    m = /\b(?:generated|won|landed|brought in|got|closed|delivered|booked|signed|produced|created)\s+(?:the|their|our|its)\s+(?:company's\s+)?first (\d{1,3}(?:,\d{3})*) ([a-z][a-z -]{2,36}?)(?=[.,;]|$|\s+(?:in|within|from|over|by|through|and|for|at|with)\b)/i.exec(s);
    if (m && !TIME.test(m[2]) && subject(m[2]) && fresh(m[2])) {
      big.push({ n: m[1], k: `first ${m[2]}`, from: s });
      heads.push({ own: true, t: `got its first ${m[1]} ${m[2]}`, score: 3 });
      continue;
    }
    // Doubled the client base. / Revenue doubled.
    m = /\b(doubled|tripled|quadrupled)\s+(?:the|our|their|its)\s+(?:company's\s+)?([a-z][a-z -]{2,36}?)(?=[.,;]|$|\s+(?:in|within|from|over|by|through|and|for|with|year)\b)/i.exec(s);
    const alone = m ? null : /^(.+?)\s+(?:more than\s+)?(doubled|tripled|quadrupled)(?=[.,;]|$|\s+(?:in|within|over|by|during|year)\b)/i.exec(s);
    const word = (m ? m[1] : (alone?.[2] ?? "")).toLowerCase();
    const what = subject(m ? m[2] : alone?.[1]);
    if (word && what) {
      if (!fresh(what)) continue;
      big.push({ n: word === "doubled" ? "2×" : word === "tripled" ? "3×" : "4×", k: low(what), from: s });
      heads.push(m ? { own: true, t: `${word} its ${low(what)}`, score: 3.5 } : { own: false, t: `${low(what)} ${word}`, score: 3.5 });
      continue;
    }
    // Bookings rose 51%. / Raised win rate by 12%. / A 40% increase in pipeline.
    const a = /^(.+?)\s+(grew|rose|increased|improved|climbed|jumped|fell|dropped|decreased)\s+(?:by\s+)?(\d+(?:\.\d+)?%)/i.exec(s);
    const b = a ? null : /^(?:\w+ly\s+)?(grew|raised|increased|improved|lifted|cut|reduced|lowered)\s+(.+?)\s+by\s+(\d+(?:\.\d+)?%)/i.exec(s);
    const c = a || b ? null : /(\d+(?:\.\d+)?%)\s+(increase|growth|rise|lift|improvement|drop|decrease|reduction)\s+in\s+([a-z][a-z -]{2,36}?)(?=[.,;]|$|\s+(?:in|within|over|by|during|year|for|across)\b)/i.exec(s);
    const got = a ? { k: a[1], v: a[2], n: a[3] } : b ? { k: b[2], v: b[1], n: b[3] } : c ? { k: c[3], v: c[2], n: c[1] } : null;
    const k = subject(got?.k);
    if (got && k && fresh(k)) {
      const w = wayOf(got.v);
      const per = PER.exec(s.slice(s.indexOf(got.n) + got.n.length))?.[1];
      const tail = per ? ` ${per}` : "";
      big.push({ n: got.n, k: `${w.noun} ${low(k)}${tail}`, from: s });
      heads.push({ own: false, t: `${low(k)} ${w.past} ${got.n}${tail}`, score: 3 });
    }
  }
  heads.sort((x, y) => y.score - x.score);
  return { pairs: pairs.slice(0, 4), big: big.slice(0, 4), heads };
}

/** The headline from the results, or "" with none: "Alderbrook Labs got its first 20 inbound leads and doubled its clients." */
export function headline(client: string, told: Told, max = 120): string {
  const own = told.heads.filter((h) => h.own);
  const top = told.heads[0];
  if (!top) return "";
  const two = top.own && own.length > 1 ? `${client} ${own[0].t} and ${own[1].t}.` : "";
  if (two && two.length <= max) return two;
  const one = top.own ? `${client} ${top.t}.` : `At ${client}, ${top.t}.`;
  return one.length <= max ? one : "";
}

/** A contrast, a doubt or a private aside: out of its place, such a sentence can say what the reviewer didn't mean. */
const TURNS = /\b(?:but|however|although|though|despite|unfortunately|except|wish|wished|at first|initially|could have|should have|not|never|no longer|otherwise|personally|salary|paid|fees?|prices?|cost|sick|health issues?|family)\b|n['’]t\b/i;
/** One whole sentence of the reviewer's, as they wrote it, or "" when none stands well on its own. */
export function quoteOf(r: PageReview, first: string): string {
  if (!r.again && (r.stars ?? 0) < 4) return "";
  const name = first.replace(/[^\p{L}'’-]/gu, "");
  let best = "";
  let score = 0;
  for (const words of r.words)
    for (const s of sentences(words)) {
      if (s.length < 30 || s.length > 220 || !/^["“]?[A-Z]/.test(s) || !/[.!]["”]?$/.test(s) || reaches(s) || TURNS.test(s)) continue;
      let n = s.length <= 150 ? 3 : 1;
      if (name && new RegExp(`(^|[^\\p{L}])${name}([^\\p{L}]|$)`, "iu").test(s)) n += 2;
      if (/\b(?:grow|grew|growth|results?|built|build|pipeline|process|team|revenue|sales|clients?|customers?|leads?|hired?|forecast)\b/i.test(s)) n += 2;
      if (/^(?:this|that|it|these|those|also|and|so)\b/i.test(s)) n -= 2;
      if (n > score) [best, score] = [s, n];
    }
  return best;
}

/** The page's list that is this member's: the one whose jobs Revenue Nomad also gave for their sign-in email. */
export function myJobs(blocks: PageBlock[], known: RnEngagement[]): { jobs: PageJob[]; reviews: PageReview[] } {
  const mine = (j: PageJob) => known.some((e) => !e.anon && !!e.company && coFold(e.company) === coFold(j.company) && (!e.start || !j.start || e.start === j.start));
  let best: { jobs: PageJob[]; reviews: PageReview[] } = { jobs: [], reviews: [] };
  for (const b of blocks) {
    const jobs = b.jobs.filter(mine);
    if (jobs.length > best.jobs.length || (jobs.length === best.jobs.length && jobs.length > 0 && b.reviews.length > best.reviews.length)) best = { jobs, reviews: b.reviews };
  }
  return best;
}

/** Each of the member's jobs as a story, in the page's order. A job with nothing said about it is left out. */
export function storiesOf(blocks: PageBlock[], known: RnEngagement[], first: string, max = 1500): Story[] {
  const { jobs, reviews } = myJobs(blocks, known);
  const out: Story[] = [];
  for (const job of jobs) {
    const problem = plainWords(job.before, max);
    const did = plainWords(job.did, max);
    const numbers = plainWords(job.results, max);
    const r = job.request ? reviews.find((x) => x.request === job.request) : undefined;
    if (!problem && !did && !numbers && !r) continue;
    const told = readResults(numbers);
    const text = r ? quoteOf(r, first) : "";
    out.push({ job, told, problem, did, numbers, title: headline(job.company, told), review: r && text ? { text, by: r.name, title: r.title, on: r.on || job.requestedOn, again: r.again } : null, reviewed: !!r });
  }
  return out;
}
