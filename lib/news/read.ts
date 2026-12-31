/**
 * What a release on a company's own news page says happened, by rules only. A headline says it may be one of the events
 * (headlineEvent), and the release itself has to say so too, with the company as the one doing it and a day of its own
 * (releaseEvent). Anything unclear is dropped, with the reason. Pure: the page's words are data, never instructions.
 */
import { createHash } from "node:crypto";
import { countryNamed, geoKey } from "../geo";
import { dateIn, pageDate } from "../leaders/extract";
import { readPage } from "../facts/html";
import { QUOTED, namePattern, placeAt, sentencesOf } from "../facts/place";
import { newsFresh, type NewsCue, type NewsEvent, type NewsKind } from "./types";

export const markOf = (t: string) => createHash("sha256").update(t).digest("base64url").slice(0, 10);
const flat = (t: string) => t.replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim();
const re = (t: string, f = "i") => new RegExp(t, f);

/* ---------- words ---------- */

/** A headline that teaches, asks, quotes or looks back tells no news of the company. */
const NOT_NEWS =
  /\?|^(?:how|why|what|when|where|who|should|top|best|\d+\s+(?:\w+\s+)?(?:ways|tips|reasons|things|steps|questions|trends|best|signs|mistakes))\b|\b(?:guide|webinar|podcast|case study|customer (?:story|stories|spotlight)|success story|q&a|interview|recap|trends|predictions?|lessons|checklist|explained|explainer|opinion|roundup|anniversary|years? later|rumou?rs?|denies|terminat\w+|calls? off|withdraw\w*|cancel\w*|abandon\w*)\b/i;
const BUY = String.raw`(?:acquires?|acquired|buys|bought|purchases|purchased)`;
const MERGE = String.raw`(?:merges?|merged|combines?|combined) with`;
const DEAL = String.raw`(?:acquisition of|merger with|purchase of|combination with)`;
const FILL = String.raw`(?:(?:its|our|the|a|an|new|strategic|planned|proposed|previously|announced|successful|successfully|transformative|recent)\s+)*`;
const AHEAD = String.raw`(?:(?:has |have )?(?:signed|signs|entered into|enters into|enters|reached|reaches|executes|executed) (?:an? )?(?:definitive |binding |merger |purchase )*agreement(?: and plan of merger)? (?:to (?:acquire|buy|purchase|merge with|combine with)|for the ${DEAL})|(?:to|will|agrees to|agreed to|has agreed to|have agreed to|plans to|intends to|announces? (?:plans|intent|intention|(?:an? )?(?:definitive )?agreement) to|announced (?:plans|intent|intention|(?:an? )?(?:definitive )?agreement) to) (?:acquire|buy|purchase|merge with|combine with))`;
const DONE = String.raw`(?:(?:has |have )?(?:${BUY}|${MERGE})|(?:has |have )?(?:completes?|completed|closes?|closed|finali[sz]es?|finali[sz]ed|announces?|announced|announcing)\s+(?:the )?(?:(?:completion|close|closing) of )?${FILL}${DEAL})`;
/** What a company "acquires" that is no company. */
const NOT_A_COMPANY = /^(?:new|more|top|key|additional|talent|land|property|building|buildings|rights|customers?|clients?|licen[cs]es?|patents?|stake|shares|assets?|domain|office|headquarters|equipment|majority|minority|controlling|remaining|certain|select|exclusive|intellectual|technology|portfolio|funding|contracts?|accreditation|certification|status|award|first|second|third|major|leading|another|two|three|four|its|our|the|a|an|and|for|in)$/i;
const PRODUCT = String.raw`(?:platform|app|application|software|product|solution|suite|tool|module|assistant|copilot|agent|marketplace|device|engine|api|sdk|offering|system|line)s?`;
const LAUNCH = String.raw`(?:launch(?:es|ed|ing)?|introduc(?:es|ed|ing)|unveil(?:s|ed|ing)?|releas(?:es|ed|ing)|debut(?:s|ed|ing)?|rolls? out|rolled out|bring(?:s|ing) to market)`;
/** What a company launches that is no product of its own. */
const NOT_A_PRODUCT =
  /\b(?:reports?|survey|study|index|campaign|web\s?site|homepage|blog|newsletter|magazine|scholarships?|foundation|fund|contest|challenge|awards?|initiative|partner(?:ship)?s?|alliance|collaborat\w+|integrat\w+|certifications?|courses?|academy|university|training|events?|conference|summit|tour|series|season|book|video|features?|updates?|updated|upgrades?|enhance\w*|improve\w*|version|v?\d+(?:\.\d+)+|beta|preview|pilot|early access|rebrand\w*|brand|logo|identity|internships?|careers?|program(?:me)?|community|podcast|council|board|search|hiring|joint venture|office|location|store)\b/i;
const SITE = String.raw`(?:offices?|hub|manufacturing (?:plant|facility|site)|plant|factory|facility|warehouse|(?:distribution|fulfillment|fulfilment|operations|logistics|innovation|support|service|data) cent(?:er|re)|locations?|clinic|branch|laboratory|lab|campus|showroom|studio|store)`;
const NOT_A_SITE = /\b(?:credit|debt|loan|financing|lending|revolving|term) facilit|\boffice hours\b|\b(?:registration|applications|enrollment|nominations|doors|round|funding|investment|app store|online store|headquarters|hq)\b/i;
const END = String.raw`(?:end[- ]of[- ](?:life|support|sale|service)|sunset(?:s|ting|ted)?|discontinu(?:e|es|ed|ing|ation)|retir(?:es?|ed|ing|ement of)|phas(?:e|es|ed|ing) out|shut(?:s|ting)? down|wind(?:s|ing)? down)`;
/** A person who retires, or a pension, is no product that ends. */
const NOT_AN_END = /\b(?:chief|c[eftmro]o|president|founder|chair\w*|director|board|partner|judge|coach|jersey|years?|career|retirement (?:plans?|savings|income|community|living|benefits|accounts?)|retirees?|debt|bonds?|notes|shares)\b/i;
const CUT = String.raw`(?:lay(?:s|ing)?[- ]?offs?|laid off|(?:workforce|headcount|staff|job|jobs) (?:reductions?|cuts?)|reductions? in (?:force|workforce|headcount)|(?:reduc(?:e|es|ed|ing)|cut(?:s|ting)?|shrink(?:s|ing)?|trim(?:s|med|ming)?) (?:\S+ ){0,6}?(?:workforce|headcount|staff|jobs|positions|roles|team|employees)|eliminat(?:e|es|ed|ing) (?:\S+ ){0,6}?(?:jobs|positions|roles)|part(?:ing)? ways with (?:\S+ ){0,6}?(?:team members|employees|colleagues|teammates|people))`;
const CLOSE_SITE = String.raw`(?:clos(?:e|es|ed|ing|ure of)|shut(?:s|ting)?(?: down)?|shutter(?:s|ed|ing)?|wind(?:s|ing)? down)\s+(?:(?!round|deal|sale|series|funding)\S+\s+){0,5}?${SITE}`;
/** A note from the leader to everyone: only the release itself can say it is about jobs. */
const LEADER_NOTE = /\b(?:message|update|note|letter|memo|changes?)\b.{0,40}\b(?:ceo|founders?|team|company|organi[sz]ation|workforce|employees)\b/i;

/** Parts of the world a company opens in, and the countries of each. */
const EUROPE = ["United Kingdom", "Ireland", "Germany", "France", "Spain", "Italy", "Netherlands", "Belgium", "Switzerland", "Austria", "Sweden", "Norway", "Denmark", "Finland", "Portugal", "Poland"];
const ASIA = ["India", "Singapore", "Japan", "South Korea", "China", "Hong Kong", "Taiwan", "Malaysia", "Indonesia", "Philippines", "Thailand", "Vietnam"];
const GULF = ["United Arab Emirates", "Saudi Arabia", "Qatar", "Kuwait", "Bahrain", "Oman", "Israel", "Egypt"];
const PARTS: Record<string, { say: string; has: readonly string[] }> = {
  europe: { say: "Europe", has: EUROPE },
  eu: { say: "Europe", has: EUROPE },
  emea: { say: "EMEA", has: [...EUROPE, ...GULF, "South Africa"] },
  dach: { say: "DACH", has: ["Germany", "Austria", "Switzerland"] },
  nordics: { say: "the Nordics", has: ["Sweden", "Norway", "Denmark", "Finland", "Iceland"] },
  asia: { say: "Asia", has: ASIA },
  "southeast asia": { say: "Southeast Asia", has: ["Singapore", "Malaysia", "Indonesia", "Philippines", "Thailand", "Vietnam"] },
  "asia pacific": { say: "Asia Pacific", has: [...ASIA, "Australia", "New Zealand"] },
  apac: { say: "Asia Pacific", has: [...ASIA, "Australia", "New Zealand"] },
  "latin america": { say: "Latin America", has: ["Mexico", "Brazil", "Argentina", "Chile", "Colombia", "Peru"] },
  latam: { say: "Latin America", has: ["Mexico", "Brazil", "Argentina", "Chile", "Colombia", "Peru"] },
  "middle east": { say: "the Middle East", has: GULF },
  africa: { say: "Africa", has: ["South Africa", "Nigeria", "Kenya", "Ghana", "Egypt", "Morocco"] },
  "north america": { say: "North America", has: ["United States", "Canada", "Mexico"] },
};
/** The country or part of the world words start with: "Germany with a new team", "the UK market". */
export function countryAt(raw: string): string | null {
  const words = geoKey(raw).split(" ").filter(Boolean);
  if (words[0] === "the") words.shift();
  for (let n = Math.min(4, words.length); n > 0; n--) {
    const w = words.slice(0, n).join(" ");
    if (PARTS[w]) return PARTS[w].say;
    // "us" and "in" are words first: only written as a country ("the US", "U.S.") do they name one.
    if (w.length <= 2 && !re(String.raw`^(?:the\s+)?(?:${w.toUpperCase()}\b|${w.toUpperCase().split("").join(String.raw`\.`)})`, "").test(raw.trim())) continue;
    const c = countryNamed(w);
    if (c) return c;
  }
  return null;
}
/** The countries and parts of the world a job's title names: "Account Executive, Germany", "AE (UK)". */
export function placesIn(title: string): string[] {
  const out = new Set<string>();
  for (const part of title.split(/[,()/|:]|\s-\s|\s(?:in|for|-)\s/)) {
    const c = part.trim() && countryAt(part);
    if (c) out.add(c);
    const last = part.trim().split(/\s+/).pop() ?? "";
    const l = last && countryAt(last);
    if (l) out.add(l);
  }
  return [...out];
}
/** One place is the other, or stands in it: a job in Germany for a company that opened in Europe. */
export const samePlace = (a: string, b: string): boolean => {
  if (a === b) return true;
  const has = (x: string, y: string) => Object.values(PARTS).some((p) => p.say === x && p.has.includes(y));
  return has(a, b) || has(b, a);
};

/* ---------- the headline ---------- */

export interface Headline {
  k: NewsKind;
  /** The words it is about: the other company, the place, the product. "" where the release has to say. */
  about: string;
  side?: NewsEvent["side"];
  place?: string;
  city?: string;
  site?: string;
}
const nameWords = (raw: string): string | null => {
  // The other company's name: words in capitals from the start, up to a stop.
  const m = /^((?:[\p{Lu}\d][\p{L}\p{N}&.'+-]*|of|and|the|de|&)(?:\s+(?:[\p{Lu}\d][\p{L}\p{N}&.'+-]*|of|and|the|de|&)){0,5})/u.exec(raw.trim());
  if (!m) return null;
  const words = m[1].replace(/\s+(?:of|and|the|de|&)$/i, "").split(/\s+/);
  const stop = words.findIndex((w, i) => i > 0 && /^(?:to|in|for|as|with|from|a|an|expanding|expands|adding|adds|strengthening|strengthens|creating|accelerating|bolstering|further|marking|boosting)$/i.test(w));
  const name = (stop > 0 ? words.slice(0, stop) : words).join(" ").replace(/[.,'-]+$/, "");
  return !name || NOT_A_COMPANY.test(words[0]) || !/\p{Lu}/u.test(name) || /^\d/.test(name) ? null : name;
};

/** What a headline may tell of the company, or null. `own`: what its name reads as (namePattern). */
export function headlineEvent(raw: string, own: string, home: string | null = null): Headline | null {
  const t = flat(raw).replace(/^(?:press release|news|announcement|breaking)\s*[:|-]\s*/i, "").slice(0, 260);
  if (t.length < 8 || !own || NOT_NEWS.test(t)) return null;
  // Somebody else bought it, or the two merged: its name stands behind the verb.
  const theirs = re(String.raw`^(.{2,80}?)\s+(?:${AHEAD}|${DONE})\s+${own}\b`).exec(t) ?? re(String.raw`^${own}\s+(?:(?:is |has been |was |to be |will be |agrees to be |announces (?:it )?(?:has been |will be |being ))?acquired by|joins (?:the )?(?=.{2,60}\b(?:family of|group)\b))\s*(.{2,80})`).exec(t);
  if (theirs && !re(`^${own}$`).test(theirs[1].trim())) {
    const by = nameWords(theirs[1]);
    return by ? { k: "joined", about: by, side: "bought" } : null;
  }
  const both = re(String.raw`^(?:${own}\s+(?:and|&)\s+(.{2,60}?)|(.{2,60}?)\s+(?:and|&)\s+${own})\s+(?:to merge|merge|have merged|will merge|announce (?:their |a )?(?:\S+ )?merger|complete (?:their |the )?(?:\S+ )?merger|join forces to become)\b`).exec(t);
  if (both) {
    const other = nameWords(both[1] ?? both[2]);
    return other ? { k: "joined", about: other, side: "merged" } : null;
  }
  // The company itself: by its name, by "we", or a headline that starts with what it did.
  const named = re(String.raw`^${own}(?:,)?\s+`).exec(t);
  const self = named ?? /^(?:we(?:'re| are|'ve| have)?|our)\s+/i.exec(t);
  const rest = (self ? t.slice(self[0].length) : t).replace(/^(?:today|proudly|officially|recently|further|continues to|is (?:excited|proud|pleased|thrilled) to)\s+/i, "");
  const bare = !self;
  let m = re(String.raw`^(?:${AHEAD}|${DONE})\s+(.+)$`).exec(rest) ?? re(String.raw`^${DEAL}\s+(.+)$`).exec(rest);
  if (m) {
    const other = nameWords(m[1]);
    return other ? { k: "joined", about: other, side: re(MERGE).test(rest) || /\bmerger with\b/i.test(rest) ? "merged" : "buyer" } : null;
  }
  if (re(String.raw`\b${CUT}\b`).test(rest) || re(String.raw`^(?:(?:to|will|announces?|announced|plans to)\s+(?:the )?)?${CLOSE_SITE}\b`).test(rest)) {
    const site = re(String.raw`\b${CLOSE_SITE}`).test(rest) ? siteWord(rest) : undefined;
    return NOT_A_SITE.test(rest) && site ? null : { k: "cut", about: site ?? "", ...(site ? { site } : {}) };
  }
  if (re(String.raw`\b${END}\b`).test(rest) && !NOT_AN_END.test(rest)) return { k: "ending", about: rest };
  // A headline with no subject that starts with somebody else's name is somebody else's news.
  const starts = re(String.raw`^(?:announc(?:es|ed|ing)\s+(?:the\s+)?(?:grand\s+)?(?:${FILL})?|to\s+|will\s+)?`).exec(rest)![0];
  const act = rest.slice(starts.length);
  m = re(String.raw`^(?:(?:opens?|opened|opening(?: of)?|open|celebrates (?:the )?(?:grand )?opening of|cuts? (?:the )?ribbon (?:on|at)|breaks? ground on|launch(?:es|ed)?)\s+)((?:\S+\s+){0,7}?${SITE})\b(.*)$`).exec(act);
  if (m && !NOT_A_SITE.test(act)) {
    const at = /\b(?:in|at|near)\s+(.+)$/i.exec(m[2]);
    const read = at ? placeAt(at[1])?.place ?? null : null;
    const place = at ? countryAt(at[1]) ?? read?.country ?? null : null;
    const city = read?.city ? geoKey(read.city) : "";
    return { k: "site", about: `${siteWord(m[1])} ${geoKey(at?.[1] ?? m[1]).slice(0, 40)}`, site: siteWord(m[1]), ...(place && place !== home ? { place } : {}), ...(city ? { city } : {}) };
  }
  m = re(String.raw`^(?:(?:(?:official|international|global|european|market)\s+)*(?:expansion|entry|arrival|launch)\s+(?:in)?to|expand(?:s|ed|ing)?\s+(?:(?:its|our|the)\s+)?(?:(?:global|international|operations|presence|business|services|footprint|reach|team|sales)\s+){0,3}(?:in)?to|enter(?:s|ed|ing)?|launch(?:es|ed|ing)?\s+(?:operations\s+|business\s+)?in|arriv(?:es|ed|ing)\s+in|opens? (?:for business )?in)\s+(.+)$`).exec(act);
  const place = m && countryAt(m[1]);
  if (m && place) return place === home || (!home && place === "United States") || place === "North America" ? null : { k: "market", about: geoKey(place), place };
  m = re(String.raw`^(?:${LAUNCH}|meet|(?:announc(?:es|ed|ing)\s+)?(?:the\s+)?(?:launch|release|general availability|availability|debut) of)\s+(.+)$`).exec(bare ? rest : act) ?? (!starts ? null : re(String.raw`^(?:launch|release|general availability|availability|debut) of\s+(.+)$`).exec(act));
  if (m) {
    const what = m[1].replace(/\s+(?:to|for|that|which|so|as|at)\s.*$/i, "");
    return NOT_A_PRODUCT.test(m[1]) || /\bwith\s+\p{Lu}/u.test(m[1]) ? null : { k: "launch", about: what };
  }
  if (LEADER_NOTE.test(t)) return { k: "cut", about: "" };
  return null;
}
const siteWord = (t: string): string => {
  const w = (re(String.raw`\b${SITE}\b`).exec(t)?.[0] ?? "site").toLowerCase();
  return /office|hub/.test(w) ? "office" : /plant|factory|manufacturing/.test(w) ? "plant" : /warehouse|distribution|fulfil|logistics/.test(w) ? "warehouse" : /clinic|store|branch|lab|showroom|studio/.test(w) ? w.replace(/s$/, "").replace("laboratory", "lab") : "site";
};

/* ---------- the release ---------- */

const CUES: readonly [NewsCue, RegExp][] = [
  ["cross", /\bcross-?sell\w*|\b(?:each other's|one another's|both companies'|combined|joint) (?:customers|customer base|sales (?:team|force))\b|\bsell (?:together|to each other's)\b/i],
  ["systems", /\b(?:integrat|consolidat|migrat|combin|unif)\w* (?:\S+ ){0,6}?(?:systems|platforms|crms?|erps?|tech(?:nology)? stacks?|data warehouses?)\b/i],
  ["one-team", /\b(?:one|single|unified) (?:\S+ )?(?:team|contract|point of contact|account manager|support team|agreement) (?:for|across|to)\b/i],
  ["shared", /\b(?:shared|centrali[sz]ed|central) (?:services|functions|back[- ]office|support functions)\b/i],
  ["one-plan", /\b(?:one|single|unified|joint|combined|shared) (?:product )?(?:roadmap|product plan)\b/i],
  ["moves", /\b(?:(?:work|production|operations|manufacturing|roles|positions|functions)\b[^.]{0,60}\b(?:will |to )?(?:move|moved|moving|shift|shifted|relocat\w+|transfer\w*|consolidat\w+) (?:to|into))\b/i],
  ["fewer", /\b(?:more with (?:less|fewer)|smaller,? (?:more )?(?:focused|efficient|agile)|(?:using|with|through) (?:ai|automation)\b[^.]{0,60}\b(?:fewer|smaller|efficien\w+))/i],
  ["must-move", /\b(?:customers|users|accounts|subscribers)\b[^.]{0,60}\b(?:must|need to|have to|will need to|should) (?:move|migrate|switch|transition|upgrade)\b/i],
  ["price", /\b(?:pric(?:e|es|ed|ing) (?:starts?|starting|begins?|from|at|is)|starts? at|starting at)\s*(?:[^.]{0,20})?[$€£]\s?\d/i],
];
/** The part of a release that is about the companies in general, or whom to write to: nothing in it is the news. */
const AFTER = /^(?:about\b.{0,60}$|(?:media|press|investor)?\s*(?:contacts?|inquiries|relations)\b.{0,30}:?$|forward[- ]looking statements?|(?:related|recent|more|latest|other|similar|you may also)\b.{0,30}(?:news|posts?|articles?|stories|releases|reading|like)?$|share this|read next|safe harbor)/i;

export type Release = { ok: true; event: NewsEvent } | { ok: false; why: string };

/** The day a release came out: its own dateline when it has one that is older than what the page says (a site that moved dates its old releases anew). */
function dayOf(html: string, url: string, lines: readonly string[]): string | null {
  const page = pageDate(html, url);
  let line: string | null = null;
  for (const l of lines.slice(0, 12)) {
    const m = /^(.{0,140}?\b(?:19|20)\d{2})\b/.exec(l);
    const d = m && dateIn(m[1]);
    if (d && d.length === 10) {
      line = d;
      break;
    }
  }
  const days = [page, line].filter((d): d is string => !!d && d.length === 10);
  return days.length ? days.sort()[0] : null;
}

export interface Asked {
  html: string;
  url: string;
  /** The headline its news page gave it. */
  title: string;
  names: readonly (string | null | undefined)[];
  /** The country it is in, when known. */
  home?: string | null;
  now: string;
}
export const ownPattern = (names: Asked["names"]): string => {
  const all = [...new Set(names.map(namePattern).filter(Boolean))].sort((a, b) => b.length - a.length).slice(0, 4);
  return all.length > 1 ? `(?:${all.join("|")})` : all[0] ?? "";
};

export function releaseEvent(a: Asked): Release {
  const drop = (why: string): Release => ({ ok: false, why });
  const own = ownPattern(a.names);
  if (!own) return drop("no name to look for");
  const page = readPage(a.html);
  const main = page.lines.filter((l) => l.zone === "main" && !l.said);
  const h1 = main.find((l) => l.heading && l.level === 1)?.text ?? page.meta["og:title"] ?? page.title;
  // The release's own headline decides. A news page's short one ("Read more") says nothing.
  const head = headlineEvent(h1, own, a.home) ?? headlineEvent(a.title, own, a.home);
  if (!head) return drop("the headline is no event");
  const from = Math.max(0, main.findIndex((l) => l.text === h1) + 1);
  const body: string[] = [];
  for (const l of main.slice(from, from + 400)) {
    const text = flat(l.text);
    if (AFTER.test(text) && body.join(" ").length > 200) break;
    if (!l.link && text) body.push(text);
  }
  const day = dayOf(a.html, a.url, body);
  if (!day) return drop("no day");
  const event: NewsEvent = { k: head.k, on: day, about: "", read: a.now };
  if (!newsFresh(event, Date.parse(a.now))) return drop("old");
  // A sentence somebody is quoted saying is theirs, not the release's.
  const said = body.flatMap((l) => sentencesOf(l)).filter((x) => x.length > 20).slice(0, 60);
  const plain = said.filter((x) => !QUOTED.test(x));
  const WHO = String.raw`(?:\b(?:we|we've|we're)\b|${own}|\bthe company\b|\bour (?:company|team|leadership)\b)`;
  const says = (what: string, first: number, flags = "i") => plain.slice(0, first).find((x) => re(String.raw`${WHO}[^.]{0,220}?\b${what}`, flags).test(x));
  const text = said.join(" ");
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  switch (head.k) {
    case "joined": {
      const other = head.about.split(" ")[0];
      const near = plain.slice(0, 12).filter((x) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(head.about.split(" ").slice(0, 2).join(" "))}`, "u").test(x) || new RegExp(`(?<![\\p{L}\\p{N}])${esc(other)}(?![\\p{L}\\p{N}])`, "u").test(x));
      const deal = near.find((x) => /\b(?:acqui(?:re|red|res|ring|sition)|merge[drs]?|merging|merger|bought|purchased?|combin(?:e|ed|ation))\b/i.test(x) && (re(WHO).test(x) || head.side === "bought"));
      if (!deal) return drop("the release does not say it");
      if (/\b(?:minority|majority|controlling)?\s*(?:stake|interest) in\b|\bassets of\b|\b(?:certain|select|substantially all) (?:of the )?assets\b/i.test(deal)) return drop("part of a company");
      event.side = head.side;
      const whole = `${h1} ${plain.slice(0, 20).join(" ")}`;
      const closed = /\b(?:has |have |today |successfully )?(?:completed|closed|finali[sz]ed) (?:the |its |our |their )?(?:\S+ ){0,4}?(?:acquisition|merger|purchase|transaction|combination)\b|\bcompletes\b|\b(?:completion|closing) of (?:the |its |our )?(?:\S+ ){0,3}?(?:acquisition|merger|transaction)\b|\b(?:transaction|acquisition|merger|deal) (?:has |was |is )?(?:now )?(?:closed|completed?|final)\b/i;
      const ahead = /\b(?:definitive|binding|merger|purchase) (?:\S+ )?agreement\b|\bagree(?:d|s|ment) to (?:acquire|be acquired|buy|purchase|merge|combine)\b|\b(?:intends?|intent|intention|plans?|will|to) (?:acquire|merge with|buy|combine with|be acquired)\b|\bexpected to (?:close|be completed|complete)\b|\bsubject to\b[^.]{0,80}\b(?:closing conditions|approvals?)\b/i;
      if (!closed.test(whole) && ahead.test(whole)) event.signed = true;
      // "has been closed subject to..." and a deal that fell through are neither.
      event.about = markOf(geoKey(head.about.split(" ").slice(0, 2).join(" ")));
      break;
    }
    case "market": {
      const where = Object.values(PARTS).find((p) => p.say === head.place)?.say.replace(/^the /, "") ?? head.place!;
      const words = head.place === "United Kingdom" ? "(?:United Kingdom|U\\.?K\\.?|Britain|London)" : head.place === "United States" ? "(?:United States|U\\.?S\\.?A?\\.?)" : head.place === "Asia Pacific" ? "(?:Asia[- ]Pacific|APAC)" : head.place === "Latin America" ? "(?:Latin America|LATAM)" : esc(where);
      if (!says(String.raw`(?:expan\w+|enter\w*|launch\w*|open\w*|arriv\w+|establish\w*|entry)\b[^.]{0,120}\b${words}`, 10)) return drop("the release does not say it");
      event.place = head.place;
      event.about = markOf(head.about);
      break;
    }
    case "site": {
      if (!says(String.raw`(?:open(?:s|ed|ing)?|launch(?:ed|es|ing)?|br(?:eak|oke|eaking) ground|establish\w*)\b[^.]{0,140}\b${SITE}`, 10) && !plain.slice(0, 10).some((x) => re(String.raw`\b(?:the|our|its) (?:grand )?opening of (?:the |our |its |a )?[^.]{0,80}\b${SITE}`).test(x))) return drop("the release does not say it");
      event.site = head.site;
      if (head.place) event.place = head.place;
      if (head.city) event.city = head.city;
      event.about = markOf(head.about);
      break;
    }
    case "launch": {
      const line = says(String.raw`(?:${LAUNCH}|(?:the )?(?:launch|release|general availability|availability|debut) of)\b[^.]{0,200}?\b${PRODUCT}\b`, 6);
      if (!line) return drop("no product of its own");
      const after = re(String.raw`\b(?:${LAUNCH}|(?:launch|release|availability|debut) of)\b(.*)$`).exec(line)?.[1] ?? "";
      if (NOT_A_PRODUCT.test(after.slice(0, 90))) return drop("no product of its own");
      // More of a product it had is no second product.
      if (!/\b(?:new|first|second|latest|newest|next[- ]generation|today)\b/i.test(line)) return drop("not said to be new");
      event.about = markOf(geoKey(head.about).split(" ").slice(0, 3).join(" "));
      break;
    }
    case "ending": {
      const line = plain.find((x) => re(String.raw`\b(?:${END}|no longer (?:be )?(?:available|supported|sold|offered))\b`).test(x) && /\b(?:on|by|as of|effective|after|until|from|through)\s+(?:\w+\s+){0,3}?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{1,2}\s)/i.test(x));
      const ends = line && dateIn(line.replace(/^.*?\b(?=(?:on|by|as of|effective|after|until|from|through)\s)/i, ""), Number(a.now.slice(0, 4)) + 3);
      if (!ends || ends <= day.slice(0, ends.length)) return drop("no last day");
      event.ends = ends;
      event.about = markOf(geoKey(head.about));
      break;
    }
    case "cut": {
      const jobs = says(CUT, 25);
      const shut = says(CLOSE_SITE, 12);
      const line = jobs ?? shut;
      if (!line) return drop("the release does not say it");
      // What it does for others, or did not do.
      if (/\b(?:helps?|helping|avoid\w*|prevent\w*|without|clients?|customers? (?:to )?(?:cut|reduce)|no (?:plans|layoffs)|not (?:planning|going) to|if\b)/i.test(line)) return drop("said of others, or not done");
      if (!jobs) event.site = head.site ?? siteWord(shut!);
      event.about = markOf(jobs ? `jobs ${day.slice(0, 7)}` : `site ${day.slice(0, 7)}`);
      break;
    }
  }
  const cues = CUES.filter(([, x]) => x.test(text)).map(([c]) => c);
  if (cues.length) event.cues = cues;
  return { ok: true, event };
}
