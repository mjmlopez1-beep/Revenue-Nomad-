/**
 * The investor graph (owner, Dec 19, 2026): the firm list grows on its own, and every company knows every firm that
 * backs it. Off unless RN_INVESTOR_GRAPH=1; with it off nothing here runs and nothing it would add is kept.
 *
 *  - Firms are found three ways, each kept with where it came from (InvestorRec.source) and when (addedAt):
 *     site       a company's own website names its backers: a "Backed by" or "Our investors" section, or a funding
 *                line ("led by Northfield Capital, with participation from Harbor Pine Partners"). backersOnSite.
 *     portfolio  a firm's own portfolio page says, on a company's card, who it co-invested with. statedCoInvestors.
 *     import     the admin's list (a CSV of firm name and website, parseFirmCsv). The list itself is never in the repo.
 *  - One firm once: by its website's domain, else its name folded (legal words aside). Any reasonable entry is taken.
 *  - The reverse lookup (backerIndex): company -> every firm that backs it, from every firm's portfolio read and every
 *    mention on a company's own site, across rounds and co-investors (a company three firms back lists all three).
 *  - historyFirms: the firms backing a company where the member held a seat. Derived for that member alone, never their
 *    typed list (Profile.investors stays theirs), and never shown to anyone else. sisterCompanies: the other companies
 *    those firms back, a warm path ("Shares a backer").
 *
 * Pure: no I/O. Counts only in anything it logs: never a firm or a company.
 */
import { registrable } from "../about/fetch";
import { cleanText } from "../about/extract";
import { descendants, elKids, parseHtml, textOf, type El } from "./dom";
import { companyOf, firmHost, firmNameFromHost, foldFirm, FIRM_NAME_MAX, type BackerMention, type FirmSource, type InvestorRec, type InvestorsState, type PortfolioCo } from "./types";

/* ---------- switches ---------- */

/** The graph's switch: discovery, the reverse lookup and the counts. Off by default. */
export const investorGraphEnabled = (env: Record<string, string | undefined> = process.env) => env.RN_INVESTOR_GRAPH === "1";
/** Crystal Ball's history signals and the "Shares a backer" warm path. Needs the graph's data; off by default. */
export const investorHistoryEnabled = (env: Record<string, string | undefined> = process.env) => env.RN_INVESTOR_HISTORY === "1";

/** At most this many backers are kept from one company's site read. */
export const SITE_BACKERS_MAX = 25;
/** At most this many firms one import adds. */
export const IMPORT_MAX = 5000;
/** An import file, as uploaded: at most this many characters. */
export const IMPORT_MAX_CHARS = 2 * 1024 * 1024;
/** At most this many co-investors are kept from one card. */
export const CO_INVESTORS_MAX = 6;
/** At most this many backer mentions are kept per company. */
export const MENTIONS_PER_COMPANY_MAX = 40;

/* ---------- names ---------- */

const LEGAL = new Set(["llc", "lp", "l", "p", "inc", "ltd", "limited", "co", "corp", "the", "plc", "gmbh", "sa", "ag"]);
/** A firm's name folded for matching: case, punctuation, "The" and legal words aside. "The Northfield Capital, LLC" -> "northfield capital". */
export const firmNameKey = (name: string) => foldFirm(name).split(" ").filter((w) => w && !LEGAL.has(w)).join(" ");
/** The key one firm is kept by: its website's domain, else its folded name. */
export const firmKey = (f: { name: string; website?: string | null }) => (f.website ? `s:${registrable(f.website)}` : `n:${firmNameKey(f.name)}`);

/** Words a firm's name carries (an unlinked name needs one to count as a firm). */
const FIRM_WORDS = /\b(?:capital|ventures?|partners|equity|vc|fund|funds|investments?|investors|holdings|growth|advisors|advisers|management|group|labs|angels|collective|syndicate|associates)\b/i;
/** Words that are never a firm's name. */
const NOT_FIRM = /^(?:existing|new|other|several|many|leading|top|strategic|angel|individual|private|institutional|notable|prominent|world[- ]class|great|our|their|its|the)\b(?:\s+(?:and|&)\s+\w+)?(?:\s+(?:investors?|backers?|angels?|firms?|partners?|funds?|vcs?))?$|^(?:investors?|backers?|angels?|others?|more|us|you|them|team|customers?|science|data|research|experience|love)$/i;

/** A name worth keeping as a firm's: short, capitalized, not a stock phrase. */
function firmName(raw: string, needWords: boolean): string {
  const t = cleanText(raw)
    .replace(/^(?:the\s+)?(?:existing|new|returning|previous|prior|current)\s+(?:investors?|backers?)\s+(?:including\s+)?/i, "")
    .replace(/^(?:investors?|firms?)\s+(?:such as|including|like)\s+/i, "")
    .replace(/[\s,.;:!]+$/, "")
    .replace(/^[\s,.;:]+/, "")
    .trim();
  if (!t || t.length > FIRM_NAME_MAX || t.split(/\s+/).length > 6) return "";
  if (!/^[A-Z0-9]/.test(t) || NOT_FIRM.test(t)) return "";
  if (/\b(?:series|round|million|billion|funding|seed|raise[ds]?|led|participation|announce[ds]?)\b/i.test(t)) return "";
  if (needWords && !FIRM_WORDS.test(t)) return "";
  return t;
}

/** "Northfield Capital, Harbor Pine Partners and Quill Ventures" -> the three. "&" stays inside a name ("Harbor & Pine"). */
export function splitNames(list: string): string[] {
  return list
    .split(/\s*,\s*(?:and\s+|&\s+)?|\s*;\s*|\s+and\s+(?=[A-Z0-9]|(?:the\s+)?(?:existing|new|returning|previous|prior|current)\s+(?:investors?|backers?)\b)|\s+as well as\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/* ---------- a company's own site ---------- */

/** One backer a company's own site names. */
export interface SiteBacker {
  name: string;
  /** The firm's own website (registrable domain), when the page links it. */
  site?: string;
  /** A backers section, or a funding line. */
  how: "section" | "press";
}

/** Links that are never a firm: social, news wires, the site builder's own. */
const NOT_A_FIRM_SITE = new Set([
  "linkedin.com", "twitter.com", "x.com", "facebook.com", "instagram.com", "youtube.com", "youtu.be", "tiktok.com", "medium.com", "github.com", "google.com",
  "apple.com", "crunchbase.com", "pitchbook.com", "bloomberg.com", "wsj.com", "reuters.com", "prnewswire.com", "businesswire.com", "globenewswire.com",
  "techcrunch.com", "forbes.com", "axios.com", "squarespace.com", "wix.com", "wordpress.com", "webflow.io", "hubspot.com", "vimeo.com", "calendly.com",
]);
/** A heading that opens a backers section: "Backed by", "Our investors", "Investors", "Our backers", "Supported by". Short only. */
const BACKERS_HEADING = /^(?:(?:we(?:'re| are)\s+)?(?:proudly\s+)?backed by(?:\s+(?:the\s+)?(?:best|leading|top|world-class))?(?:\s+investors)?|(?:our\s+)?(?:investors|backers)|(?:supported|funded)\s+by(?:\s+(?:leading\s+)?investors)?|investors\s+(?:who\s+)?back(?:ing)?\s+us)\s*[.:!]?$/i;
/** A funding line's sentence: a round word, and "led by" or "participation from". */
const ROUND_WORDS = /\b(?:series\s+[a-h]\b|seed|pre-seed|round|raise[ds]?|raising|funding|financing|investment|growth equity|recapitali[sz]ation|acquired|acquisition)\b/i;
const LED_BY = /\b(?:co-)?led by\s+(.+?)(?=,?\s+with participation|,?\s+alongside|,?\s+along with|,?\s+joined by|[.;]\s|[.;]?$|\s+to\s+(?:accelerate|expand|fuel|support|help|grow|scale|build)\b)/gi;
const PARTICIPATION = /\b(?:with (?:additional )?participation (?:from|by)|alongside|along with|joined by|participating investors? (?:include|included))\s+(.+?)(?=[.;]\s|[.;]?$|\s+to\s+(?:accelerate|expand|fuel|support|help|grow|scale|build)\b)/gi;
const BACKED_SENTENCE = /\bbacked by\s+(.+?)(?=[.;]\s|[.;]?$)/gi;

/** A section's element: the heading's next siblings up to the next heading, or its container when it has few siblings. */
function sectionAfter(h: El): El[] {
  const parent = h.parent;
  if (!parent) return [];
  const sibs = elKids(parent);
  const at = sibs.indexOf(h);
  const out: El[] = [];
  for (let k = at + 1; k < sibs.length && out.length < 8; k++) {
    if (/^h[1-6]$/.test(sibs[k].tag) && textOf(sibs[k], 80).length) break;
    out.push(sibs[k]);
  }
  // A heading alone in its own wrapper ("<div><h2>Backed by</h2></div><div>logos</div>"): the wrapper's next siblings.
  if (!out.length && parent.parent && elKids(parent).length <= 2) return sectionAfter(parent);
  return out;
}

/** The firms one section lists: each link to another website (named by its words, its logo's alt, else the host), and plain names with a firm word. */
function sectionFirms(els: El[], page: URL, ownSite: string): SiteBacker[] {
  const out: SiteBacker[] = [];
  const all = els.flatMap((e) => [e, ...descendants(e)]);
  const linked = new Set<El>();
  for (const a of all) {
    if (a.tag !== "a") continue;
    let u: URL;
    try {
      u = new URL(a.attrs.href ?? "", page);
    } catch {
      continue;
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") continue;
    const reg = registrable(u.hostname.replace(/^www\./, ""));
    if (!reg || reg === ownSite || NOT_A_FIRM_SITE.has(reg)) continue;
    linked.add(a);
    for (const d of descendants(a)) linked.add(d);
    const img = descendants(a).find((x) => x.tag === "img");
    const words = firmName(textOf(a, 120), false) || firmName(a.attrs.title ?? "", false) || firmName(a.attrs["aria-label"] ?? "", false) || firmName((img?.attrs.alt ?? "").replace(/\s*\blogo\b\s*/gi, " "), false);
    out.push({ name: words || firmNameFromHost(reg), site: reg, how: "section" });
  }
  // Logos with no link: their alt text, when it reads as a firm.
  for (const i of all) {
    if (i.tag !== "img" || linked.has(i)) continue;
    const n = firmName((i.attrs.alt ?? "").replace(/\s*\blogo\b\s*/gi, " "), true);
    if (n) out.push({ name: n, how: "section" });
  }
  // A plain list ("<li>Northfield Capital</li>") or a sentence of names: each with a firm word.
  for (const e of all) {
    if (linked.has(e) || !/^(?:li|p|span|div|h[3-6]|strong|td)$/.test(e.tag) || descendants(e).some((x) => /^(?:li|p|div|a|img)$/.test(x.tag))) continue;
    const t = textOf(e, 300);
    if (!t || t.length > 300) continue;
    for (const part of splitNames(t)) {
      const n = firmName(part, true);
      if (n) out.push({ name: n, how: "section" });
    }
  }
  return out;
}

/** The firms a funding line names: "led by X", "with participation from Y and Z", "backed by X". Only in a sentence with a round word. */
export function pressBackers(text: string): SiteBacker[] {
  const out: SiteBacker[] = [];
  const sentences = cleanText(text).split(/(?<=[.!?])\s+(?=[A-Z])/);
  for (const s of sentences) {
    if (s.length > 600) continue;
    const round = ROUND_WORDS.test(s);
    const take = (re: RegExp, needWords: boolean) => {
      re.lastIndex = 0;
      for (let m: RegExpExecArray | null; (m = re.exec(s)); ) for (const part of splitNames(m[1])) {
        const n = firmName(part, needWords);
        if (n) out.push({ name: n, how: "press" });
      }
    };
    if (round) {
      take(LED_BY, false);
      take(PARTICIPATION, false);
    }
    // "Backed by" outside a funding line: only names with a firm word ("backed by science" never counts).
    take(BACKED_SENTENCE, true);
  }
  return out;
}

/**
 * The backers a company's own page names: its "Backed by" or "Our investors" section (each link to another site, a
 * logo's alt text, a plain name with a firm word), and its funding lines ("led by", "with participation from"). The
 * company itself and its own site are never a backer. Each firm once (by website, else name). Pure.
 */
export function backersOnSite(html: string, base: string, ownSite: string, companyName = ""): SiteBacker[] {
  let page: URL;
  try {
    page = new URL(base);
  } catch {
    return [];
  }
  const own = registrable((ownSite || page.hostname).replace(/^www\./, ""));
  const root = parseHtml(html.slice(0, 1_500_000));
  const skip = (e: El) => /^(?:script|style|noscript|template|svg|nav|footer|form)$/.test(e.tag);
  const found: SiteBacker[] = [];
  for (const h of descendants(root, skip)) {
    const isHeading = /^h[1-6]$/.test(h.tag) || (/^(?:p|div|span|strong)$/.test(h.tag) && /(?:^|[-_\s])(?:title|heading|eyebrow|label)(?:[-_\s]|$)/i.test(h.attrs.class ?? ""));
    if (!isHeading) continue;
    const t = textOf(h, 80);
    if (!t || t.length > 60 || !BACKERS_HEADING.test(t)) continue;
    found.push(...sectionFirms(sectionAfter(h), page, own));
  }
  found.push(...pressBackers(textOf(descendants(root, skip).find((x) => x.tag === "body") ?? root, 200_000)));
  const self = firmNameKey(companyName);
  const out: SiteBacker[] = [];
  const seen = new Set<string>();
  for (const b of found) {
    const k = firmKey({ name: b.name, website: b.site });
    const nk = `n:${firmNameKey(b.name)}`;
    if (!firmNameKey(b.name) || (self && firmNameKey(b.name) === self) || seen.has(k) || seen.has(nk)) continue;
    // A name seen before without its website: the linked one wins.
    const was = out.findIndex((x) => !x.site && firmNameKey(x.name) === firmNameKey(b.name));
    if (was >= 0 && b.site) out[was] = { ...b, name: out[was].name };
    else if (was < 0) out.push(b);
    seen.add(k);
    seen.add(nk);
    if (out.length >= SITE_BACKERS_MAX) break;
  }
  return out;
}

/* ---------- a portfolio card's co-investors ---------- */

/** "Co-invested with X and Y", "Co-investors: X, Y", "Investment partners: X": only when the label says so. Pure. */
/**
 * A card's own short text says the deal was a buyout or control deal ("Buyout", "Majority recapitalization", "Acquired
 * by", "Control investment") or a minority or growth stake ("Minority investment", "Growth equity"). Both or neither:
 * nothing (owner call 5, Dec 19, 2026: the headline says which only when the source does). Pure.
 */
export function statedStake(text: string): "control" | "minority" | undefined {
  const t = String(text ?? "");
  const control = /\b(?:buy-?outs?|leveraged buyout|lbo|majority(?:\s+(?:stake|investment|recapitali[sz]ation|interest|owner(?:ship)?))?|control(?:\s+(?:investment|stake|deal))|recapitali[sz]ation|acquired by|take-private)\b/i.test(t);
  const minority = /\b(?:minority(?:\s+(?:stake|investment|interest|growth))?|growth (?:equity|investment|capital)|non-control)\b/i.test(t);
  return control === minority ? undefined : control ? "control" : "minority";
}

export function statedCoInvestors(label: string): string[] {
  const m = /^\s*(?:co-?invest(?:ed|ment|ing)?(?:\s+(?:with|alongside|partners?))?|co-?investors?|investment partners?|syndicate partners?|in partnership with|partnered with)\s*:?\s+(.{2,200})$/i.exec(cleanText(label));
  if (!m) return [];
  return splitNames(m[1]).map((x) => firmName(x, false)).filter(Boolean).slice(0, CO_INVESTORS_MAX);
}

/* ---------- the admin's import ---------- */

export interface FirmRow {
  name: string;
  website: string | null;
}
export type FirmCsv = { ok: true; rows: FirmRow[]; skipped: number } | { ok: false; error: string };

/** One CSV line's cells: quotes, doubled quotes and commas inside quotes kept right. */
function cells(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') (cur += '"'), i++;
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === "," || ch === "\t" || ch === ";") (out.push(cur), (cur = ""));
    else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

/**
 * The admin's starter list: a CSV of firm name and website (a header row optional, columns in any order: name or firm,
 * website or site or url or domain). A row with only a website is named from it. Each firm once in the file (by
 * domain, else name). Never refused for a missing website. Pure.
 */
export function parseFirmCsv(text: string): FirmCsv {
  if (typeof text !== "string" || !text.trim()) return { ok: false, error: "That file is empty. Add one firm a line: its name, then its website." };
  if (text.length > IMPORT_MAX_CHARS) return { ok: false, error: "That file is over 2 MB. Split it and import each part." };
  const lines = text.replace(/^\ufeff/, "").split(/\r?\n/).filter((l) => l.trim());
  let nameAt = 0;
  let siteAt = 1;
  const head = cells(lines[0]).map((c) => c.toLowerCase());
  const hasHead = head.some((c) => /^(?:name|firm|firm name|investor|website|site|url|domain|web)$/.test(c));
  if (hasHead) {
    const n = head.findIndex((c) => /^(?:name|firm|firm name|investor|investor name)$/.test(c));
    const w = head.findIndex((c) => /^(?:website|site|url|domain|web|homepage)$/.test(c));
    nameAt = n >= 0 ? n : -1;
    siteAt = w >= 0 ? w : -1;
  }
  const rows: FirmRow[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const line of lines.slice(hasHead ? 1 : 0)) {
    const c = cells(line);
    let rawName = nameAt >= 0 ? c[nameAt] ?? "" : "";
    let rawSite = siteAt >= 0 ? c[siteAt] ?? "" : "";
    // No header: a lone website in the first column is the website.
    if (!hasHead && !rawSite && firmHost(rawName) && !/\s/.test(rawName)) (rawSite = rawName), (rawName = "");
    const website = firmHost(rawSite) ?? (firmHost(rawName) && !/\s/.test(rawName) ? firmHost(rawName) : null);
    const name = cleanText(rawName && !(website && firmHost(rawName) === website) ? rawName : website ? firmNameFromHost(website) : "").slice(0, FIRM_NAME_MAX);
    if (!/[a-z0-9]/i.test(name)) {
      skipped++;
      continue;
    }
    const k = firmKey({ name, website });
    const nk = `n:${firmNameKey(name)}`;
    if (seen.has(k) || (!website && seen.has(nk))) {
      skipped++;
      continue;
    }
    seen.add(k);
    seen.add(nk);
    rows.push({ name, website: website ? registrable(website) : null });
    if (rows.length >= IMPORT_MAX) {
      skipped += Math.max(0, lines.length - rows.length - skipped - (hasHead ? 1 : 0));
      break;
    }
  }
  if (!rows.length) return { ok: false, error: "No firm found in that file. Add one a line: its name, then its website." };
  return { ok: true, rows, skipped };
}

/* ---------- keeping a firm ---------- */

/** The firm on file for a name and a website: the same domain (or a subdomain of it), else the same folded name. */
export function findFirm(firms: readonly Pick<InvestorRec, "id" | "name" | "website">[], f: { name: string; website?: string | null }): Pick<InvestorRec, "id" | "name" | "website"> | null {
  const site = f.website ? registrable(f.website) : null;
  if (site) {
    const hit = firms.find((x) => !!x.website && (registrable(x.website) === site || site.endsWith(`.${x.website}`)));
    if (hit) return hit;
  }
  const k = firmNameKey(f.name);
  if (!k) return null;
  // A name meets a firm with no website, or (when this one has none) any firm of that name.
  return firms.find((x) => firmNameKey(x.name) === k && (!site || !x.website)) ?? null;
}

type FirmId = Pick<InvestorRec, "id" | "name" | "website">;
/** findFirm for many asks in one change: the same answer, from the few firms that could match instead of every one for each ask. */
export interface FirmIndex {
  find: (f: { name: string; website?: string | null }) => FirmId | null;
  /** A firm added, or its website filled in: found from then on. */
  put: (x: FirmId) => void;
}
export function firmIndex(firms: readonly FirmId[]): FirmIndex {
  /** Each firm's place in the list (the first that fits is the answer), and the places by website, its domain and name. */
  const place = new Map<string, number>();
  const at: FirmId[] = [];
  const by = new Map<string, number[]>();
  const add = (k: string, n: number) => {
    const l = by.get(k);
    if (!l) by.set(k, [n]);
    else if (!l.includes(n)) l.push(n);
  };
  const put = (x: FirmId) => {
    const n = place.get(x.id) ?? at.length;
    place.set(x.id, n);
    at[n] = { id: x.id, name: x.name, website: x.website };
    add(`n:${firmNameKey(x.name)}`, n);
    if (x.website) (add(`s:${registrable(x.website)}`, n), add(`s:${x.website}`, n));
  };
  firms.forEach(put);
  return {
    put,
    find: (f) => {
      const keys = [`n:${firmNameKey(f.name)}`];
      // The domain itself, and any website it is a part of (findFirm's two ways to meet by website).
      const parts = f.website ? registrable(f.website).split(".") : [];
      for (let i = 0; i < parts.length; i++) keys.push(`s:${parts.slice(i).join(".")}`);
      const near = [...new Set(keys.flatMap((k) => by.get(k) ?? []))].sort((a, b) => a - b);
      return findFirm(near.map((n) => at[n]), f);
    },
  };
}

/**
 * A firm found by the graph, kept once: the one on file (filling its website when it had none), or a new one with its
 * source and when. Never refused for a reasonable name. Returns its id and whether it is new. `ix`: the firms' index, for
 * a change that keeps many (firmIndex).
 */
export function keepFirm(st: InvestorsState, f: { name: string; website?: string | null }, source: FirmSource, nowIso: string, newId: (name: string) => string, ix?: FirmIndex): { id: string; added: boolean } | null {
  const name = cleanText(f.name).slice(0, FIRM_NAME_MAX);
  const website = f.website ? registrable(firmHost(f.website) ?? f.website) : null;
  if (!/[a-z0-9]/i.test(name) && !website) return null;
  const hit = ix ? ix.find({ name, website }) : findFirm(Object.values(st.firms), { name, website });
  if (hit) {
    const rec = st.firms[hit.id];
    if (rec && !rec.website && website) (rec.website = website), ix?.put(rec);
    return { id: hit.id, added: false };
  }
  const id = newId(name || firmNameFromHost(website!));
  st.firms[id] = { id, name: name || firmNameFromHost(website!), website, by: source === "import" ? "import" : "graph", at: nowIso, companies: [], source, addedAt: nowIso };
  ix?.put(st.firms[id]);
  return { id, added: true };
}

/** A backer named outside the firm's own page, kept on the company once per firm (the first sighting stays). */
export function keepMention(st: InvestorsState, companyId: string, m: BackerMention): boolean {
  const all = (st.mentions ??= {});
  const list = (all[companyId] ??= []);
  if (list.some((x) => x.firmId === m.firmId)) return false;
  if (list.length >= MENTIONS_PER_COMPANY_MAX) return false;
  list.push(m);
  return true;
}

/* ---------- the reverse lookup ---------- */

/** One firm behind one company. */
export interface Backer {
  firmId: string;
  /** When Merlin first saw this firm behind the company (ISO). */
  firstSeen: string;
  /** Where: the firm's own portfolio page, a press release, the company's own site, another firm's co-investor line. */
  source: "portfolio" | "press" | "site" | "co-investor";
  /** The deal's date, when a page stated it. */
  dealDate?: string;
  /** An add-on: its platform (internal company id), when stated. */
  platformOf?: string;
  /** The firm's page calls it realized (exited), or it is gone from the page: still a backer once, for history. */
  past?: true;
}

const SOURCE_RANK: Record<Backer["source"], number> = { portfolio: 0, press: 1, "co-investor": 2, site: 3 };

const indexKept = new WeakMap<object, Map<string, Backer[]>>();
/**
 * Company (internal id) -> every firm that backs it, from every firm's portfolio (current and past holdings, each
 * round and co-investor) and every mention on a company's own site or a co-investor line. One entry per firm: its
 * earliest sighting, its strongest source (the firm's own page first), a stated deal date and platform kept. Pure;
 * kept per state object.
 */
export function backerIndex(st: InvestorsState | undefined): Map<string, Backer[]> {
  if (!st) return new Map();
  const hit = indexKept.get(st);
  if (hit) return hit;
  const out = new Map<string, Map<string, Backer>>();
  const put = (heldAs: string, b: Backer) => {
    const companyId = companyOf(st, heldAs);
    if (companyId === null) return;
    let m = out.get(companyId);
    if (!m) out.set(companyId, (m = new Map()));
    const was = m.get(b.firmId);
    if (!was) return void m.set(b.firmId, b);
    if (b.firstSeen < was.firstSeen) was.firstSeen = b.firstSeen;
    if (SOURCE_RANK[b.source] < SOURCE_RANK[was.source]) was.source = b.source;
    was.dealDate ??= b.dealDate;
    was.platformOf ??= b.platformOf;
    if (!b.past) delete was.past;
  };
  for (const f of Object.values(st.firms)) {
    for (const c of f.companies as PortfolioCo[]) {
      if (c.scrap) continue; // a page's words, no company
      put(c.companyId, {
        firmId: f.id,
        firstSeen: c.firstSeen,
        source: c.source.kind === "press" ? "press" : "portfolio",
        ...(c.acquired ? { dealDate: c.acquired } : {}),
        ...(c.platformOf ? { platformOf: c.platformOf } : {}),
        ...(c.goneAt || c.status === "realized" ? { past: true as const } : {}),
      });
    }
  }
  for (const [companyId, list] of Object.entries(st.mentions ?? {})) {
    for (const m of list) if (st.firms[m.firmId]) put(companyId, { firmId: m.firmId, firstSeen: m.at, source: m.source });
  }
  const done = new Map<string, Backer[]>();
  for (const [companyId, m] of out) done.set(companyId, [...m.values()].sort((a, b) => a.firstSeen.localeCompare(b.firstSeen) || a.firmId.localeCompare(b.firmId)));
  indexKept.set(st, done);
  return done;
}

/** Every firm that backs this company (internal id). */
export const backersOf = (st: InvestorsState | undefined, companyId: string): Backer[] => backerIndex(st).get(companyId) ?? [];

/** A firm behind a company where the member held a seat: derived, never the member's typed list. */
export interface HistoryFirm {
  firmId: string;
  /** The member's seat companies it backs (internal ids). */
  via: string[];
  derived: true;
}

/** The firms backing any company where the member held a seat (their own seats, internal ids). Theirs alone. Pure. */
export function historyFirms(st: InvestorsState | undefined, seatCompanyIds: Iterable<string>): HistoryFirm[] {
  const idx = backerIndex(st);
  const by = new Map<string, string[]>();
  for (const companyId of seatCompanyIds) for (const b of idx.get(companyId) ?? []) by.set(b.firmId, [...(by.get(b.firmId) ?? []), companyId]);
  return [...by.entries()].map(([firmId, via]) => ({ firmId, via: [...new Set(via)], derived: true as const })).sort((a, b) => b.via.length - a.via.length || a.firmId.localeCompare(b.firmId));
}

/** A sister company: one a firm behind the member's seat company also backs now. */
export interface SisterCompany {
  companyId: string;
  /** The shared backers (internal firm ids). */
  firmIds: string[];
  /** The member's seat companies each firm also backs. */
  via: string[];
}

/**
 * Companies sharing a backer with one of the member's seat companies: the "Shares a backer" warm path. Current holdings
 * only (a company the firm exited or dropped is no sister now); the seat companies themselves never. Most shared
 * backers first. Pure.
 */
export function sisterCompanies(st: InvestorsState | undefined, seatCompanyIds: Iterable<string>): SisterCompany[] {
  const seats = new Set(seatCompanyIds);
  const idx = backerIndex(st);
  const hist = historyFirms(st, seats);
  const firmVia = new Map(hist.map((h) => [h.firmId, h.via] as const));
  const out = new Map<string, SisterCompany>();
  for (const [companyId, list] of idx) {
    if (seats.has(companyId)) continue;
    for (const b of list) {
      const via = firmVia.get(b.firmId);
      if (!via || b.past) continue;
      const x = out.get(companyId) ?? { companyId, firmIds: [], via: [] };
      if (!x.firmIds.includes(b.firmId)) x.firmIds.push(b.firmId);
      for (const v of via) if (!x.via.includes(v)) x.via.push(v);
      out.set(companyId, x);
    }
  }
  return [...out.values()].sort((a, b) => b.firmIds.length - a.firmIds.length || a.companyId.localeCompare(b.companyId));
}

/* ---------- admin counts ---------- */

export interface GraphAdminStats {
  firms: number;
  bySource: Record<FirmSource, number>;
  /** Firms with a portfolio page found. */
  withPortfolio: number;
  /** Firms with no website yet (nothing to read). */
  noWebsite: number;
  /** Companies with at least one backer, and with two or more. */
  backed: number;
  backedMulti: number;
  lastRunAt: string | null;
}

/** Counts only: never a firm or a company. Pure. */
export function graphAdminStats(st: InvestorsState | undefined): GraphAdminStats {
  const bySource: Record<FirmSource, number> = { member: 0, site: 0, portfolio: 0, import: 0 };
  let withPortfolio = 0;
  let noWebsite = 0;
  const firms = Object.values(st?.firms ?? {});
  for (const f of firms) {
    bySource[f.source ?? "member"]++;
    if (f.portfolioUrl) withPortfolio++;
    if (!f.website) noWebsite++;
  }
  let backed = 0;
  let backedMulti = 0;
  for (const list of backerIndex(st).values()) {
    if (list.length >= 1) backed++;
    if (list.length >= 2) backedMulti++;
  }
  return { firms: firms.length, bySource, withPortfolio, noWebsite, backed, backedMulti, lastRunAt: st?.lastRunAt ?? null };
}

/* ---------- words (for the future cards and the history signal) ---------- */

/** The history's reason: "Northfield backed Quillfeather Analytics, where you held a seat." */
export const historyWords = (firmShort: string, seatCompany: string) => `${firmShort} backed ${seatCompany}, where you held a seat.`;
/** The warm path's label. */
export const SHARES_BACKER = "Shares a backer";

/**
 * A history firm's new company, as a headline (owner call 5, Dec 19, 2026): "just acquired" for a buyout, platform, add-on
 * or control deal, "just invested in" for a minority or growth stake, only when the source says which; otherwise
 * "just added {company} to its portfolio".
 */
export function dealHeadline(firm: string, company: string, inv: { deal?: "platform" | "add-on"; stake?: "control" | "minority" }): string {
  if (inv.stake === "minority") return `${firm} just invested in ${company}.`;
  if (inv.deal || inv.stake === "control") return `${firm} just acquired ${company}.`;
  return `${firm} just added ${company} to its portfolio.`;
}
