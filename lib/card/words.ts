/**
 * The card's words (lib/card/types.ts), from what the member's own record and Crystal Ball row already say. The partner
 * shows them exactly as sent, so everything is settled here: the length, and what may never leave Merlin.
 *
 * Never in any text: a person's name, email or phone, what a role pays, who the member knows, an investor they work with,
 * or what another member reported. A signal that rests on one of those is passed over for the company's next one, and a
 * company with no other signal is left off the card. Pure: no I/O.
 */
import type { RadarKind, RadarRow } from "../radar/types";
import { TEXT } from "./types";

/** One line, with no invisible character, no em dash, and "11–50" said as "11 to 50". */
export function plain(raw: unknown): string {
  return String(raw ?? "")
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
    .replace(/\p{Cf}/gu, "")
    .replace(/\s*\u2014\s*/g, ", ")
    .replace(/(?<=[\d+MKB])\s*\u2013\s*(?=[$\d])/g, " to ")
    .replace(/\s*\u2013\s*/g, " - ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Words a cut never ends on: "Makes tools for the…". */
const DANGLING = /\s+(?:a|an|and|as|at|by|for|from|in|into|its|of|on|or|than|that|the|their|to|which|who|with|your)$/i;
/** `text` in at most `max` characters, the mark included: whole, or cut after a word and marked "…". "" when its first word alone is too long. */
export function cutWords(raw: string, max: number): string {
  const text = plain(raw);
  if (text.length <= max) return text;
  const at = text.lastIndexOf(" ", max - 1);
  let cut = at > 0 ? text.slice(0, at) : "";
  for (let was = ""; cut !== was; ) {
    was = cut;
    cut = cut.replace(/[\s,;:.&/(\-·]+$/u, "").replace(DANGLING, "");
  }
  return cut ? `${cut}…` : "";
}

const EMAIL = /[^\s@]+@[^\s@]+/;
const PHONE = /(?:\+|\(|\b)\d[\d\s().-]{7,}\d\b/;
const LINK = /https?:|www\.|\b[a-z0-9-]+\.(?:com|io|ai|co|net|org|app|dev)\b/i;
/** What a role pays: "$200/hr", "$15k per month", "$200 an hour", "salary". */
const PAY = /[$€£]\s?\d[\d,.]*\s*[kK]?(?:\s*(?:-|to)\s*[$€£]?\s?\d[\d,.]*\s*[kK]?)?\s*(?:\/|per\b|an?\b|hourly|monthly|yearly|annual|OTE)|\b(?:hourly rate|salary|compensation|equity)\b/i;
/** "founded by Vera Tran", "CEO Marcus Bell", "Renee Oduya, founder". */
const PERSON = /\b(?:founded|started|created|run|led|owned|built|headed)\s+by\s+(?:\p{Lu}|Dr\b|Mr\b|Ms\b)|\b(?:CEO|CFO|COO|CRO|CMO|CTO|[Cc]o-?founders?|[Ff]ounders?|[Pp]resident|[Oo]wners?)[,:]?\s+\p{Lu}\p{Ll}+|\p{Lu}\p{Ll}+\s+\p{Lu}\p{Ll}+,\s+(?:our |its |the )?(?:CEO|[Cc]o-?founder|[Ff]ounder|[Pp]resident|[Oo]wner)\b/u;

const fold = (v: string) => v.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** One of `names` stands in `text`, whole, however it is written. A person's is asked by two words or more; `one`: a single word counts too. */
export function says(text: string, names: Iterable<string>, one = false): boolean {
  const t = ` ${fold(text)} `;
  for (const n of names) {
    const k = fold(n);
    if ((one ? k.length > 1 : k.includes(" ")) && t.includes(` ${k} `)) return true;
  }
  return false;
}
/** Nothing of a person's in it, and no pay. `people`: everyone on file at the company. */
export const clean = (text: string, people: Iterable<string> = []): boolean => !EMAIL.test(text) && !PHONE.test(text) && !PAY.test(text) && !PERSON.test(text) && !says(text, people);

/* ---------- the free facts ---------- */

const an = (w: string) => (/^(?:[aeio]|u(?!ni|se|ti))/i.test(w) ? "an" : "a");
const THE = /^(?:United |Netherlands|Philippines|Czech Republic|Dominican Republic|Bahamas)/;
const ofPlace = (v: string) => (THE.test(v) ? `the ${v}` : v);
/** An industry that reads as a kind of company ("SaaS"), and not as a list of what it covers ("Oil & Gas", "IT Services"). */
const kindOf = (industry: string) => !/[&,/(]|s$/i.test(industry) || industry === "SaaS";

export interface Free {
  industry: string | null;
  employees: string | null;
  revenue: string | null;
  /** The state or province, else the country. */
  region: string | null;
  country: string | null;
}
export const sizeWords = (v: string | null): string | null => (v ? `${plain(v)} people` : null);
/** Up to 4 short labels: "SaaS", "11 to 50 people", "$5M to $20M revenue", "United States". */
export const factsOf = (f: Free): string[] =>
  [f.industry, sizeWords(f.employees), f.revenue ? (/^pre-revenue$/i.test(f.revenue) ? "Pre-revenue" : `${plain(f.revenue)} revenue`) : null, f.country ?? f.region]
    .map((x) => (x ? cutWords(x, TEXT.fact) : ""))
    .filter(Boolean);
/** A company described by its free facts alone: "A SaaS company in Texas". */
export function describe(f: Free): string {
  const place = f.region ?? f.country;
  const at = place ? ofPlace(plain(place)) : null;
  const ind = f.industry ? plain(f.industry) : null;
  const what = !ind ? "A company that fits your ideal client" : kindOf(ind) ? `${an(ind) === "an" ? "An" : "A"} ${ind} company` : `A company in ${ind}`;
  return cutWords(!ind || !at ? what : kindOf(ind) ? `${what} in ${at}` : `${what}, based in ${at}`, TEXT.description);
}
/** A named company's own About line: its first sentence when that fits, else cut. Null when it holds anything of a person's. */
export function about(raw: string | null, people: Iterable<string>): string | null {
  const text = plain(raw);
  if (!text) return null;
  const first = /^.{20,}?[.!?](?=\s+\p{Lu})/u.exec(text)?.[0] ?? text;
  const out = cutWords(first, TEXT.description);
  return out && clean(first, people) && !LINK.test(first) ? out : null;
}

/* ---------- what just changed ---------- */

/** Signals that rest on who the member knows or works with, or on what another member said. */
const PRIVATE: ReadonlySet<RadarKind> = new Set<RadarKind>(["connection-moved", "member-need", "investor-new-company", "investor-add-on"]);
const PRIVATE_WORDS = /\b(?:you|your|yours|someone|members?)\b|\bportfolio\b|\bunder (?:the same|its) owner\b|\banother company under\b/i;

/** A Crystal Ball line's first part, without the company: "Lists no Sales leader on their team page". "" when it may not leave Merlin. */
function tidy(line: string, people: Iterable<string>): string {
  const t = plain(line.split(" · ").filter((x) => x && x !== "Still a good time")[0]).replace(/\.$/, "").replace(/\bIts\b/g, "Their").replace(/\bits\b/g, "their");
  return t && !PRIVATE_WORDS.test(t) && !LINK.test(t) && clean(t, people) ? t : "";
}
export interface SignalIn {
  row: Pick<RadarRow, "sigs" | "lines" | "kinds">;
  /** An open role in the member's function leads, as on Home. */
  hiring: boolean;
  fn: string | null;
  /** Merlin has not checked that the seat is empty (lib/read/leaderStatus.ts): a gap is then only a maybe. */
  gapUnchecked: boolean;
  people: Iterable<string>;
}
/** The company's first signal that may be said, or null: then the company is left off the card. */
export function signalOf(x: SignalIn): string | null {
  const fn = x.fn && x.fn !== "Other" && x.fn !== "Executive" ? x.fn : null;
  const gap = x.gapUnchecked ? (fn ? `May need ${an(fn)} ${fn} leader` : "May need a leader") : null;
  const sigs = x.row.sigs ?? [];
  if (sigs.length) {
    const led = [...sigs.filter((g) => (g.kind === "role") === x.hiring), ...sigs.filter((g) => (g.kind === "role") !== x.hiring)];
    for (const g of led) {
      if (PRIVATE.has(g.kind)) continue;
      const t = g.kind === "gap" && gap ? gap : tidy(g.line, x.people);
      if (t) return t;
    }
  } else
    for (const l of x.row.lines) {
      const t = tidy(l, x.people);
      if (t) return gap && x.row.kinds.length === 1 && x.row.kinds[0] === "gap" ? gap : t;
    }
  // A role whose title can't be said (it holds a name or its pay) is still an open role.
  return x.row.kinds.includes("role") ? `Has an open${fn ? ` ${fn}` : ""} role` : null;
}
/** Company size and the signal: "51 to 200 people. Posted 3 full-time sales roles." */
export function detailOf(employees: string | null, signal: string): string {
  const size = sizeWords(employees);
  const lead = size ? `${size}. ` : "";
  const room = TEXT.detail - lead.length;
  return `${lead}${signal.length < room ? `${signal}.` : cutWords(signal, room)}`;
}
