/**
 * Whose names are in an uploaded proposal: the client it was sent to (company, people, addresses) and
 * the member who wrote it. The old client must never reach the next one, so every way a proposal names
 * a client is looked for: the cover, the letter, the agreement's parties, who signs. Pure.
 */
import { words } from "./doc";
import type { Section } from "./sections";

export interface OwnNames {
  /** The member and their firm, as Merlin knows them: never taken for the client. */
  people: string[];
  firms: string[];
}
export interface ClientNames {
  /** The client's company, longest first, with the short names the file uses for it. */
  companies: string[];
  people: string[];
  /** Emails, phones and street addresses that are not the member's own. */
  contacts: string[];
  /** Whoever wrote it, as the file names them. */
  own: OwnNames;
  /** The company names said most, when none is surely the client. */
  maybe: string[];
}

const CAP = "[\\p{Lu}][\\p{L}\\d&'’.-]*";
const NAMEISH = new RegExp(`^${CAP}(?:\\s+(?:${CAP}|of|the|and|for|de|la|&|at|\\+)){0,7}$`, "u");
export const PERSON = /^(?:(?:Mr|Ms|Mrs|Mx|Dr)\.?\s+)?[\p{Lu}][\p{L}'’-]+(?:\s+[\p{Lu}]\.)?(?:\s+[\p{Lu}][\p{L}'’-]+){1,2}$/u;
export const TITLE = /\b(?:CEO|CFO|COO|CTO|CRO|CMO|CPO|CIO|CISO|CHRO|chief|founder|president|partner|principal|owner|director|manager|administrator|officer|controller|superintendent|clerk|mayor|head of|vp|vice president|chair|treasurer|counsel|lead)\b/i;
const FIRM = /\b(?:inc|llc|llp|l\.l\.c|ltd|corp|co|company|group|partners|partnership|associates|holdings|health|labs|systems|solutions|services|consulting|advisors|advisory|schools?|district|academy|university|college|foundation|council|authority|agency|department|city of|town of|village of|county of|county|clinic|hospital|bank|church)\b/i;
/** Words that open a phrase like a name but are never the client's on their own. */
const PLAIN = new Set("the a an our your my this that these those we i you it client company customer consultant contractor provider firm city town village county school district state board council organization agreement proposal services service statement work scope fractional interim outsourced finance financial director officer chief executive marketing sales revenue operations technology information security accounting management project team leadership member members monthly retainer hiring recommendation cover letter agenda item report request action meeting minutes staff subject date page appendix exhibit attachment summary overview introduction january february march april may june july august september october november december monday tuesday wednesday thursday friday".split(" "));
const generic = (s: string) => words(s.toLowerCase().replace(/[^\p{L}\s]/gu, " ")).every((w) => PLAIN.has(w) || w.length < 2 || ["of", "and", "for", "to", "in"].includes(w));

export const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
export const PHONE = /(?<![\d$.,/-])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?![\d-])/g;
export const STREET = /\b\d{1,6}\s+(?:[NSEW]\.?\s+)?(?:[\p{Lu}][\p{L}'’.]+\s+){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct|Place|Pl|Parkway|Pkwy|Highway|Hwy|Circle|Suite|Square)\b\.?(?:,?\s*(?:Suite|Ste|Unit|Floor|#)\.?\s*[\w-]+)?(?:[,\s|]+[\p{Lu}][\p{L}\s]{2,24},?\s+[A-Z]{2}\s+\d{5}(?:-\d{4})?)?/gu;
const CITYLINE = /\b[\p{Lu}][\p{L}.' ]{2,24},\s+[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/gu;

const clean = (s: string) =>
  s
    .replace(/^[\s"“'(\[]+|[\s"”')\].,;:|·–—-]+$/g, "")
    .replace(/^(?:the)\s+(?=[\p{Lu}])/iu, "")
    .replace(/\s+/g, " ")
    // "Juniper Field School. We": the next sentence is not part of the name.
    .replace(/(\p{L}{4,})\.\s.*$/u, "$1")
    .trim();
const okFirm = (s: string) => s.length >= 2 && s.length <= 70 && NAMEISH.test(s) && !generic(s) && !/^\d/.test(s) && !/^\[/.test(s);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
export const timesIn = (text: string, name: string): number => (text.match(new RegExp(`(?<![\\p{L}\\d])${esc(name)}(?![\\p{L}\\d])`, "giu")) ?? []).length;

const PARTY = new RegExp(`\\bbetween\\s+(?:the\\s+)?(${CAP}(?:[\\s,]+(?:${CAP}|of|the|and|&))*?)\\s*(?:,\\s*(?:a|an|the|LLC|Inc)\\b[^("“]{0,120})?[\\s,]*(?:\\((?:the\\s+|hereinafter\\s+)?(?:["“]?([^"”)]{2,40})["”]?)\\))?[^.]{0,80}?\\s+and\\s+(?:the\\s+)?(${CAP}(?:\\s+(?:${CAP}|of|&))*)`, "gu");
const TO = /\b(?:(?:prepared|proposal|presented|submitted|created|written|designed|services?|sow|statement of work|agreement|plan|engagement)\s+(?:for|to)|client|customer|attention|attn|to)\s*:?\s*$/i;
/** Where one label on a line stops because the next one starts ("Prepared for: X Prepared by: Y"). */
const STOP = "(?=\\s+(?:(?:prepared|written|presented|submitted|created|proposed)\\s+(?:by|for|to|on)|date|valid|version|re)\\b|[\\n|·]|$)";
const TO_INLINE = new RegExp(`\\b(?:(?:prepared|presented|submitted|created)\\s+(?:for|to)|proposal\\s+(?:for|to)|client|customer|company)[ \\t]*:[ \\t]*([^\\n|·]{2,80}?)${STOP}`, "gi");
const TO_PLAIN = new RegExp(`\\b(?:prepared|presented|submitted|created)[ \\t]+(?:for|to)[ \\t]+(?:the[ \\t]+)?(${CAP}(?:\\s+(?:${CAP}|of|the|and|&)){0,6})`, "giu");
const BY_INLINE = new RegExp(`\\b(?:prepared|written|presented|submitted|created|proposed)[ \\t]+by[ \\t]*:?[ \\t]*([^\\n|·]{2,80}?)${STOP}`, "gi");
/** A public body says its own name in full. */
const PUBLIC = /\b(?:City|Town|Village|County|Borough|Township|Parish) of [\p{Lu}][\p{L}.'’]+(?: [\p{Lu}][\p{L}.'’]+){0,2}/gu;
/** "Pleased to submit this proposal for finance services to Juniper Field": the letter's first line says who. */
const OFFERED = new RegExp(`\\b(?:submit|present|offer|provide|proposal|opportunity|work|partner)\\w*\\b[^.\\n]{0,110}?\\b(?:to|for|with)\\s+(?:the\\s+)?(${CAP}(?:\\s+(?:${CAP}|of|the|&)){0,5})`, "gu");
const PHRASE = new RegExp(`(?<![\\p{L}\\d.] ?)${CAP}(?:\\s+(?:${CAP}|of|the|&)){0,4}\\s+${CAP}`, "gu");
const TITLED_FOR = /\b(?:proposal|statement of work|sow|agreement|services)\s+(?:for|to)\s+(?:the\s+)?([\p{Lu}][^\n|·,]{2,60})$/imu;

/** The names in a file, sorted into the client's and the writer's. `own` is what Merlin knows of the member. */
export function namesIn(sections: Section[], title: string, own: OwnNames = { people: [], firms: [] }): ClientNames {
  const all = [title, ...sections.map((s) => `${s.title}\n${s.body}`)].join("\n");
  const front = [title, ...sections.filter((s, i) => i < 2 || s.page <= 2).map((s) => `${s.title}\n${s.body}`)].join("\n").replace(/^## /gm, "");
  const mineP = new Set(own.people.map((x) => x.toLowerCase()));
  const firms = new Set(own.firms.map(clean).filter(Boolean));
  const companies = new Map<string, number>();
  const people = new Set<string>();
  const isMine = (s: string) => {
    const l = s.toLowerCase();
    return mineP.has(l) || [...firms].some((f) => f.toLowerCase() === l || (f.length >= 4 && (l.startsWith(f.toLowerCase()) || f.toLowerCase().startsWith(l + " "))));
  };
  // Who wrote it: "About Alderbrook", "Prepared by", the address of their own site or email.
  for (const s of sections) {
    const m = s.title.match(/^(?:about|why(?: partner with| choose| work with)?|meet(?: the)?)\s+([\p{Lu}][\p{L}\d&'’. -]{1,40}?)(?:\s+team)?$/iu);
    const f = m && clean(m[1]);
    if (f && /\p{Lu}/u.test(f[0]) && !generic(f)) firms.add(f);
  }
  const writers = new Set<string>();
  for (const m of all.matchAll(BY_INLINE)) {
    for (const part of m[1].split(/,\s*|\s+[–—-]\s+/).slice(0, 3)) {
      const x = clean(part);
      if (PERSON.test(x) && !FIRM.test(x)) writers.add(x);
      else if (okFirm(x) && !TITLE.test(x)) firms.add(x);
    }
  }
  const domains = [...all.matchAll(EMAIL)].map((m) => m[0].split("@")[1].toLowerCase());
  const byDomain = new Map<string, number>();
  for (const d of domains) byDomain.set(d, (byDomain.get(d) ?? 0) + 1);
  const add = (raw: string, weight: number) => {
    // "Accounting Services for the City of Dunmere November 25": the name, not what comes before or after it.
    const cut = raw.split(/\s+[|·–—]\s+/)[0].replace(/^.*\b(?:for|to)\s+(?:the\s+)?(?=[\p{Lu}])/u, "").replace(/\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\b.*$/, "");
    const x = clean(cut);
    if (!x || isMine(x) || /\.(?:com|org|net|gov|edu|io|co)$/i.test(x)) return;
    if (PERSON.test(x) && !FIRM.test(x) && words(x).some((w) => PLAIN.has(w.toLowerCase()))) {
      // "Dana Whitfield Information" is Dana Whitfield, and the start of a title.
      const w = words(x);
      while (w.length && PLAIN.has(w.at(-1)!.toLowerCase())) w.pop();
      if (w.length >= 2 && w.every((q) => !PLAIN.has(q.toLowerCase()))) people.add(w.join(" "));
      return;
    }
    if (PERSON.test(x) && !FIRM.test(x) && !/ (?:Freight|Energy|Dental|Bank|Software)$/i.test(x)) return void people.add(x.replace(/^(?:Mr|Ms|Mrs|Mx|Dr)\.?\s+/, ""));
    if (okFirm(x) && !TITLE.test(x)) companies.set(x, (companies.get(x) ?? 0) + weight);
  };
  const party = (raw: string, weight: number) => {
    // "Marcus Bell, CEO, Larkfield Energy": a person, a title and a company on one line.
    for (const part of raw.split(/,\s*|\s+at\s+|\s+[–—-]\s+/)) if (!TITLE.test(part) || FIRM.test(part)) add(part, weight);
  };
  for (const m of all.matchAll(TO_INLINE)) party(m[1], 4);
  for (const m of front.matchAll(TO_PLAIN)) if (/^\p{Lu}/u.test(m[1])) add(m[1], 4);
  const rows = front.split("\n");
  rows.forEach((r, i) => {
    // "Submitted to | Submitted by" over the two names.
    const heads = r.split(" | ");
    if (heads.length > 1 && rows[i + 1]) {
      const cells = rows[i + 1].split(" | ");
      heads.forEach((h, k) => {
        if (!cells[k]) return;
        if (TO.test(h)) party(cells[k], 5);
        else if (/\bby\s*:?\s*$|consultant|provider|contractor|vendor/i.test(h) && okFirm(clean(cells[k]))) firms.add(clean(cells[k]));
      });
    }
    if (TO.test(r) && rows[i + 1]) party(rows[i + 1], 5);
    const t = r.match(TITLED_FOR);
    if (t) add(t[1], 4);
    const x = r.match(/^(.{2,40}?)\s+[×x]\s+(.{2,40})$/);
    if (x) add(x[1], 2);
  });
  for (const m of all.matchAll(/\bDear\s+((?:(?:Mr|Ms|Mrs|Mx|Dr)\.?\s+)?[\p{Lu}][\p{L}'’-]+(?:\s+[\p{Lu}][\p{L}'’-]+){0,2})/gu)) {
    const x = m[1].replace(/^(?:Mr|Ms|Mrs|Mx|Dr)\.?\s+/, "");
    if (!generic(x) && !/^(?:Sir|Madam|Members|Council|Board|Selection|Review|Hiring)/.test(x)) people.add(x);
  }
  // The block above "Dear": who it is addressed to.
  const dear = rows.findIndex((r) => /^Dear\s/i.test(r));
  if (dear > 0) for (const r of rows.slice(Math.max(0, dear - 6), dear)) if (!/\d{4}/.test(r)) party(r, 2);
  for (const m of all.matchAll(PARTY)) {
    const [a, alias, b] = [clean(m[1]), m[2] ?? "", clean(m[3])];
    const clientFirst = /client|company|customer|city|town|village|school|district|county/i.test(alias) || [...firms].some((f) => b.toLowerCase().startsWith(f.toLowerCase().split(" ")[0]));
    if (clientFirst) add(a, 5);
    else if ([...firms].some((f) => a.toLowerCase().startsWith(f.toLowerCase().split(" ")[0]))) add(b, 5);
  }
  // Someone with a title beside a company already known as the client's.
  for (const m of all.matchAll(/([\p{Lu}][\p{L}'’-]+(?: [\p{Lu}]\.)?(?: [\p{Lu}][\p{L}'’-]+){1,2}),?\s*(?:[|\n(–—-]\s*)?((?:[\p{Lu}][\p{L}]+ ){0,3}(?:CEO|CFO|COO|CTO|CRO|CMO|President|Founder|Owner|Administrator|Superintendent|Mayor|Director|Manager))[,\s|]+(?:of |at )?([^\n|.]{2,60})/gu)) {
    const co = [...companies.keys()].find((c) => timesIn(m[3], c));
    if (co && !isMine(m[1])) add(m[1], 1);
  }
  for (const w of writers) people.delete(w);
  // Nobody said "prepared for": the body or company the front of the file names most is who it went to.
  if (![...companies.values()].some((w) => w >= 4)) {
    const pick = (found: Iterable<string>, ok: (x: string) => boolean) => {
      const tally = new Map<string, number>();
      for (const f of found) {
        const x = clean(f);
        if (x && !tally.has(x) && ok(x) && !isMine(x)) tally.set(x, timesIn(all, x));
      }
      const best = [...tally].sort((a, b) => b[1] - a[1]);
      return (best.find(([x, c]) => c >= 2 && timesIn(front, x) >= 1) ?? best.find(([, c]) => c >= 6))?.[0];
    };
    const offered = [...front.matchAll(OFFERED)].map((m) => m[1]).find((x) => {
      const w = words(clean(x))[0] ?? "";
      return okFirm(clean(x)) && !PERSON.test(clean(x)) && !isMine(clean(x)) && !generic(w) && !PLAIN.has(w.toLowerCase()) && (all.match(new RegExp(`(?<![\\p{L}\\d])${esc(w)}(?![\\p{L}\\d])`, "gu")) ?? []).length >= 3;
    });
    const top = pick([...all.matchAll(PUBLIC)].map((m) => m[0]), () => true) ?? pick([...front.matchAll(PHRASE)].map((m) => m[0]), (x) => okFirm(x) && FIRM.test(x) && !TITLE.test(x) && !PERSON.test(x));
    if (top ?? offered) companies.set((top ?? clean(offered!))!, 4);
  }
  // A name said once and nowhere else is not enough to call a company the client, unless the file says so outright.
  const sure = [...companies].some(([, w]) => w >= 4);
  const kept = [...companies].filter(([c, w]) => w >= 4 || (!sure && timesIn(all, c) >= 2)).map(([c]) => c);
  // The short name the file goes on to use ("Dunmere" for "City of Dunmere", "Juniper Field" for "Juniper Field School").
  for (const c of [...kept]) {
    const core = c.replace(/^(?:City|Town|Village|County) of\s+/i, "").replace(/,?\s+(?:Inc|LLC|LLP|Ltd|Corp|Co|Company|Group|Holdings)\.?$/i, "").trim();
    let rest = all.replace(new RegExp(esc(c), "giu"), "");
    for (const s of [core, core.split(" ").slice(0, 2).join(" "), core.split(" ")[0]]) if (s !== c && s.length >= 4 && !generic(s) && !isMine(s) && !PLAIN.has(s.toLowerCase()) && !COMMON.has(s.toLowerCase()) && timesIn(rest, s)) {
      kept.push(s);
      rest = rest.replace(new RegExp(esc(s), "giu"), "");
    }
    const initials = words(core).filter((w) => /^\p{Lu}/u.test(w)).map((w) => w[0]).join("");
    if (initials.length >= 3 && (new RegExp(`\\(["“]?${initials}["”]?\\)`).test(all) || (all.match(new RegExp(`(?<![\\p{L}\\d])${initials}(?![\\p{L}\\d])`, "gu")) ?? []).length >= 3)) kept.push(initials);
  }
  for (const p of [...people]) {
    const bits = p.split(/\s+/).filter((w) => w.length >= 3 && !/\./.test(w));
    const rest = all.replace(new RegExp(esc(p), "giu"), "");
    for (const b of bits) if (!PLAIN.has(b.toLowerCase()) && !COMMON.has(b.toLowerCase()) && new RegExp(`(?<![\\p{L}])${esc(b)}(?![\\p{L}])`, "u").test(rest) && ![...writers, ...own.people].some((w) => w.includes(b))) people.add(b);
  }
  const ownDomain = [...byDomain].sort((a, b) => b[1] - a[1]).find(([d]) => [...firms].some((f) => d.replace(/[^a-z]/g, "").includes(f.toLowerCase().replace(/[^a-z]/g, "").slice(0, 5))))?.[0] ?? (byDomain.size === 1 ? domains[0] : "");
  const contacts = [
    ...[...all.matchAll(EMAIL)].map((m) => m[0]).filter((e) => !e.toLowerCase().endsWith(`@${ownDomain}`)),
    ...rows.join("\n").match(STREET) ?? [],
    ...rows.join("\n").match(CITYLINE) ?? [],
  ];
  const said = new Map<string, number>();
  if (!kept.length) for (const m of all.matchAll(PHRASE)) {
    const x = clean(m[0]);
    if (okFirm(x) && !TITLE.test(x) && !isMine(x) && !words(x).every((w) => PLAIN.has(w.toLowerCase()))) said.set(x, (said.get(x) ?? 0) + (FIRM.test(x) ? 2 : 1));
  }
  const maybe = [...said].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([x]) => x);
  const long = (s: Iterable<string>) => [...new Set(s)].sort((a, b) => b.length - a.length);
  return { companies: long(kept).slice(0, 12), people: long(people).slice(0, 16), contacts: long(contacts).slice(0, 20), own: { people: long([...own.people, ...writers]), firms: long(firms) }, maybe };
}
/** Everyday words that also open company names. */
const COMMON = new Set("first new united american north south east west central general national global digital data capital health dental energy community public charter blue green red black white silver golden summit pacific atlantic best smart next open true prime core key bright clear modern advanced premier select total direct grand great high upper lower river lake park hill valley ocean mountain city town village".split(" "));
