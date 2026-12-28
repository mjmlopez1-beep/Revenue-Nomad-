/**
 * What leaves Merlin for the second reader: the words of up to three public pages of a company's own site, and their
 * addresses. People come out first (names, emails, phone numbers), and so does any line written to steer a reader.
 * Nothing of a member, a deal, pay or credits is ever part of it: this file sees pages only. Pure.
 */
import { createHash } from "node:crypto";
import { readPage, type SellPage, type SellPageKind } from "../about/sells";
import { keptName } from "../leaders/extract";
import { FUNCTIONS, RN_INDUSTRIES } from "../tableFields";
import { SYNONYMS } from "../about/synonyms";
import { ALSO_NAMES, COMMON } from "./common";
import { GIVEN } from "./given";

/** The most letters kept of each page. */
const LETTERS: Record<SellPageKind, number> = { home: 5000, pricing: 1500, industries: 3500, customers: 2500 };
export const TEXT_LETTERS = LETTERS.home + LETTERS.industries + LETTERS.customers;

const EMAIL = /[A-Za-z0-9._%+-]+\s?(?:@|\[at\]|\(at\))\s?[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
/** The same written out: "vera at made-up dot com", "vera [at] made-up [dot] com". */
const TLD = "(?:com|org|net|io|co|ai|us|uk|ca|edu|gov|info|biz|me|dev|app|health|care|tech)";
const EMAIL_SAID = new RegExp(String.raw`(?<![\p{L}\p{N}])[\p{L}\p{N}][\p{L}\p{N}_+-]*(?:(?:\.|\s+dot\s+|\s*[[(]dot[\])]\s*)[\p{L}\p{N}_+-]+)*(?:\s+at\s+(?!(?:the|a|our)\s)|\s*[[(]at[\])]\s*|\s?@\s?)[\p{L}\p{N}-]+(?:(?:\s+dot\s+|\s*[[(]dot[\])]\s*)[\p{L}\p{N}-]+)*(?:\s+dot\s+|\s*[[(]dot[\])]\s*)${TLD}(?![\p{L}\p{N}])`, "giu");
/** "@veratran", and "@vera@made-up.social". */
const HANDLE = /(?<![\p{L}\p{N}._%+@/-])@[\p{L}\p{N}_](?:[\p{L}\p{N}_.-]*[\p{L}\p{N}_])?(?:@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+)?/gu;
/** A person's own page on a social site. */
const PROFILE = /(?<![\p{L}\p{N}-])(?:https?:\/\/)?(?:[a-z]{2,3}\.)?(?:(?:linkedin|twitter|x|instagram|facebook|threads|tiktok|github)\.(?:com|net)|bsky\.app)\/[^\s,;)]+/giu;
const PHONE = /(?<![\d$.,])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]\d{3,4}[\s.-]\d{3,4}(?!\d)|\+\d[\d\s().-]{7,}\d/g;
/** Ten digits or more in a row, whatever stands between them: a phone number written without spaces too. */
const DIGITS = /(?<![\d$.,])\(?\d(?:[\s().-]{0,2}\d){9,}/g;
const TITLE = String.raw`(?:C[EFOTRMIP]O|CHRO|CISO|Chief\s+\p{L}+(?:\s+\p{L}+)?\s+Officer|(?:Co-?)?[Ff]ounder|President|Owner|Partner|Principal|Chair(?:man|woman)?|Director|(?:Senior\s+|Executive\s+)?(?:VP|Vice President)|Head of|General Manager|Manager|Superintendent|Dr\.?|Attorney|Physician|Coach|Controller|Administrator)`;
const NAME = String.raw`\p{Lu}[\p{L}'’.-]*(?:\s+\p{Lu}\.?)?\s+\p{Lu}[\p{L}'’-]+`;
/** "Vera Tran, CEO", "Vera Tran - Head of Sales", "Dr. Vera Tran", "CEO Vera Tran". */
const NAME_TITLE = new RegExp(String.raw`(${NAME})(?=\s*(?:[,|·–—-]|\bis\b)\s*(?:the\s+|our\s+)?(?:\p{L}+\s+){0,2}${TITLE}(?!\p{L}))`, "gu");
const TITLE_NAME = new RegExp(String.raw`(?<!\p{L})(?:Dr\.?|Mr\.?|Mrs\.?|Ms\.?|CEO|CFO|COO|CTO|CRO|CMO|[Ff]ounder|President|Superintendent)\s+(${NAME})`, "gu");
/** Capitalised words in a row: "Meet Vera Tran", "Vera de la Tran", "Community Banks". */
const RUN = /(?<![\p{L}'’-])\p{Lu}[\p{L}'’-]+(?:(?:\s+\p{Lu}\.)?\s+(?:(?:de|la|van|von|der|di|bin|al)\s+)*\p{Lu}[\p{L}'’-]+)+(?!\p{L})/gu;
const RUN_WORD = /(?:(?:de|la|van|von|der|di|bin|al)\s+)*\p{Lu}[\p{L}'’-]+|\p{Lu}\.(?=\s)/gu;
const TITLE_LINE = new RegExp(String.raw`^(?:\p{L}+[\s,&]+){0,4}${TITLE}(?!\p{L})`, "u");
/** "Vera J. Tran": an initial in the middle is always a name. */
const WITH_INITIAL = /(?<![\p{L}'’-])\p{Lu}[\p{L}'’-]+\s+\p{Lu}\.\s+\p{Lu}[\p{L}'’-]+/gu;
/** "Mr. Tran", "Dr Achterberg": one word after a form of address is a surname. */
const FORM_NAME = /(?<!\p{L})(?:(?:Mr|Mrs|Ms|Mx|Miss|Dr|Prof|Professor)\.?|(?:MR|MRS|MS|DR|PROF)\.)\s+(\p{Lu}[\p{L}'’-]+)/gu;
/** "K. Achterberg", "J.P. Achterberg". Not "U.S. Banks". */
const INITIAL_NAME = /(?<![\p{L}\p{N}'’&.-])(?!U\.\s?[SK]\.|E\.U\.|D\.C\.)(?:\p{Lu}\.\s?){1,3}(\p{Lu}[\p{L}'’-]+)/gu;
/** "Achterberg, K.", "Deshmukh, Priyanka". */
const LAST_INITIAL = /(?<![\p{L}\p{N}'’-])(\p{Lu}[\p{L}'’-]+),\s+(?:\p{Lu}\.\s?){1,2}(?!\p{L})/gu;
const LAST_FIRST = /(?<![\p{L}\p{N}'’-])(\p{Lu}[\p{L}'’-]+),\s+(\p{Lu}[\p{L}'’-]+)(?:\s+\p{Lu}\.)?(?!\p{L})/gu;
/** The same on a line of its own, or before a title: then no list of first names is needed. */
const LAST_FIRST_LINE = new RegExp(String.raw`^(\p{Lu}[\p{L}'’-]+),\s+(\p{Lu}[\p{L}'’-]+)(?:\s+\p{Lu}\.)?(?=$|\s*[,|·–—-]\s*(?:\p{L}+\s+){0,2}${TITLE}(?!\p{L}))`, "u");
const GONE = "[person]";
const NONE: ReadonlySet<string> = new Set();
/** A line about somebody: what the page says of a person helps nobody read who the company sells to, so all of it stays behind. */
const ABOUT_PERSON = /(?<!\p{L})(?:he|she|his|her|joins|joined|welcomes|appoints|appointed|founded by|attorney|inducted|weighs in)(?!\p{L})/iu;
const FIRST_DOES = /(?<!\p{L})(\p{Lu}\p{Ll}+)\s+(?:founded|co-founded|leads|led|joined|spent|started|brings|holds|earned|oversees|served as|is the|is our)(?!\p{L})/gu;

/**
 * Two capitalised words beside each other are a person, unless one of them names a trade or stands on the page in small
 * letters too, or both are everyday words (or the company's own name). It costs some names of products and customers, and lets no unusual name through because no list had it.
 */
function namesOut(run: string, small: ReadonlySet<string>, own: ReadonlySet<string>): string {
  const ws = [...run.matchAll(RUN_WORD)].map((m) => ({ at: m.index, end: m.index + m[0].length, w: m[0].toLowerCase().replace(/^(?:(?:de|la|van|von|der|di|bin|al)\s+)+/, "").replace(/['’]s$/, "") }));
  const odd = (w: string) => ALSO_NAMES.has(w) || (!TRADE.has(w) && !small.has(w));
  const plain = (w: string) => COMMON.has(w) || own.has(w) || ALSO_NAMES.has(w) || !odd(w);
  const twoPlain = (a: string, b: string) => plain(a) && plain(b) && !(ALSO_NAMES.has(a) && ALSO_NAMES.has(b));
  const gone = ws.map(() => false);
  for (let i = 0; i + 1 < ws.length; i++) {
    const given = GIVEN.has(ws[i].w) && !!keptName(run.slice(ws[i].at, ws[i + 1].end));
    if (given || (odd(ws[i].w) && odd(ws[i + 1].w) && !twoPlain(ws[i].w, ws[i + 1].w))) gone[i] = gone[i + 1] = true;
  }
  let out = "";
  let from = 0;
  for (let i = 0; i < ws.length; i++) {
    if (!gone[i]) continue;
    let k = i;
    while (gone[k + 1]) k++;
    out += run.slice(from, ws[i].at) + GONE;
    from = ws[k].end;
    i = k;
  }
  return out + run.slice(from);
}

/** The words of a page without its people. `small`: words the page writes in small letters. `own`: the words of the company's own name. `known`: names already on file at the company, taken out wherever they stand. */
export function withoutPeople(text: string, known: readonly string[] = [], small: ReadonlySet<string> = NONE, own: ReadonlySet<string> = NONE): string {
  let t = text.replace(PROFILE, "[profile]").replace(HANDLE, "[profile]").replace(EMAIL, "[email]").replace(EMAIL_SAID, "[email]").replace(PHONE, "[phone]").replace(DIGITS, "[phone]");
  for (const k of known) {
    if (k.trim().length < 4) continue;
    t = t.replace(new RegExp(String.raw`(?<!\p{L})${k.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}(?!\p{L})`, "giu"), GONE);
  }
  t = t.replace(WITH_INITIAL, GONE);
  t = t.replace(TITLE_NAME, (m, name: string) => m.replace(name, GONE));
  t = t.replace(NAME_TITLE, (m) => (keptName(m) ? GONE : m));
  // A word that can be somebody's surname: no trade, no everyday word, nothing the page writes small, or a surname as well.
  const surname = (w: string) => ((k) => ALSO_NAMES.has(k) || !(TRADE.has(k) || COMMON.has(k) || small.has(k) || own.has(k)))(w.toLowerCase().replace(/['’]s$/, ""));
  t = t.replace(FORM_NAME, (m, w: string) => m.slice(0, -w.length) + GONE);
  t = t.replace(LAST_INITIAL, (m, w: string) => (surname(w) ? GONE : m));
  t = t.replace(INITIAL_NAME, (m, w: string) => (surname(w) ? GONE : m));
  t = t.replace(LAST_FIRST_LINE, (m, w: string, first: string) => (surname(w) && surname(first) && !/s$/i.test(first) ? GONE : m));
  t = t.replace(LAST_FIRST, (m, w: string, first: string) => (surname(w) && GIVEN.has(first.toLowerCase()) ? GONE : m));
  return t.replace(RUN, (run) => namesOut(run, small, own));
}

/** A line that is about a person, once the names are out of it. */
export function aboutPerson(line: string, said: string): boolean {
  if (said.includes(GONE) && ABOUT_PERSON.test(said)) return true;
  for (const m of line.matchAll(FIRST_DOES)) if (GIVEN.has(m[1].toLowerCase())) return true;
  return false;
}

/** Trades and places of work Merlin has no industry word for: "Marine Surveyors", "Craft Breweries", "Municipal Water". */
const MORE_TRADES =
  "airlines airports alarm ambulance ambulatory animal apartment apartments appliance appraisers aquariums arborists arenas asphalt assisted athletic auctioneers audiologists aviation bakeries barbers barbershops bars boat boating boutiques bowling breweries brewers bridal broadcasters brokers builders butchers cabinet cafes camps campgrounds cannabis cardiology carpenters carpet carriers casinos caterers catering cemeteries ceramics charities chemical childcare chiropractors churches cider cinemas civic clubs coatings coffee cold collision colleges commissaries concrete condominium cooperatives cosmetic counties courier couriers courses courts coworking craft creameries credentialing cruise dairies dairy daycare daycares defense demolition dermatology dialysis diners dispensaries distilleries distillers distributors dock drivers dry drywall electric electrical elevator emergency endodontists environmental excavation excavators exporters exterminators fabrication fabricators fertilizer fiber fire firefighters fishing fitness flooring florists food foodservice foundries freight fuel funeral furniture galleries garages garment gas geotechnical glazing golf grain grocers grocery guard gymnasiums habilitation hardware harbors haulers heating heavy helicopter homebuilders homebuilding horticulture hospice hospitality hostels household hvac hydraulic imaging importers independent infrastructure inspection inspectors installers interior irrigation janitorial jewelers jewelry junk kennels laboratories landlords landscape landscapers landscaping laundries laundromats laundry lenders libraries limousine liquor livestock locksmiths lodging logging lumber machine machinery machinists maintenance manufactured manufacturers manufacturing marinas maritime masonry massage mechanical mechanics medspas memory merchants metal metals midstream military mills mining ministries mobile mortgage motels motorcycle movers moving municipal municipalities municipality museums natural naval nonprofit nonprofits nurseries nursing nutrition obstetrics oncology ophthalmology opticians optometrists optometry orchards orthodontists orthopedic orthopedics outdoor outpatient packaging packers painters painting parking pathology paving pawn pediatric pediatrics periodontists pest petroleum pharmacies pharmacy photographers physiotherapy pipeline pizzerias planners plastics plumbers plumbing podiatrists police ports poultry precision precious preschools printers printing propane property psychiatry psychologists public pubs quarries racing radiology railroads ranches ranchers realtors recovery recreation recreational recyclers recycling refineries refrigeration refuse rehabilitation remodelers remodeling rental rentals repair residential resorts restoration retirement roasters roofers roofing salons salvage sanitation sawmills schools scrap seafood security self-storage senior septic shelters shipbuilders shippers shipping shipyards shops siding signage skilled sober solar sommeliers spas specialty stadiums staffing steakhouses storage stores studios subcontractors substance surgeons surgery surgical surveying surveyors swimming synagogues tailors tanneries tattoo taverns taxi teams telecom temples textile textiles theaters theatres tile timber tire title towing townships trades transit transportation travel trauma treatment tree tribal trucking trucks tutors uniform universities upholstery upstream urgent used utilities utility vacation vending vendors venues veterinarians veterinary vineyards warehouses warehousing waste wastewater wealth welders welding wellness wholesale wholesalers wineries winemakers woodworking workshops yacht yachts zoos";
/** Words that name trades, buyers and places of work: a capitalised pair with one of them is a menu entry, not a name. */
const TRADE = new Set(
  `${RN_INDUSTRIES.join(" ")} ${FUNCTIONS.join(" ")} ${SYNONYMS.map((x) => `${x.prose} ${x.label ?? ""}`).join(" ")} ${MORE_TRADES} accounting admins advisors agencies agents analytics apps architects associations banks boards brands builders business businesses buyers care center centers centres chains cities clients clinics cloud communities community companies construction consultants contractors creators credit customers dealers dealerships dental dentists departments developers digital districts doctors education electricians employees employers energy engineers enterprise enterprises entrepreneurs equipment events facilities families family farms finance financial firms founders franchises freelancers funds goods government groups growers gyms health healthcare home homeowners homes hospital hospitals hotels industrial industries industry insurance insurers investors labs lawyers leaders learning legal lenders life local logistics machine managers manufacturers manufacturing market markets medical merchants mid midsize midmarket military mobile online operations operators organizations owners parents patients payers payroll people pharmacies physicians plans platform plumbers practices private producers products professionals property providers public real retail retailers sales schools sciences sellers senior service services shippers shops small software solutions startups state stores students suppliers supply teams tech technology trades transportation travel universities utilities venture vendors warehouses wholesale workers works inc llc llp ltd corp corporation plc pllc holdings ventures partners university college institute academy academies foundation society council association county airport museum church`
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length > 2),
);
/** A short line of two or three capitalised words that the page never writes small, and that names no trade: a team card, or a brand. Neither is needed. */
function loneName(line: string, small: ReadonlySet<string>): boolean {
  const ws = line.toLowerCase().split(/[^\p{L}'’-]+/u).filter(Boolean);
  return ws.length >= 2 && ws.length <= 4 && !!keptName(line) && !ws.some((w) => TRADE.has(w) || small.has(w));
}

/** A line that talks to a reader rather than to a buyer. Site text is data: such a line never goes out, and never stands as proof. */
const STEERS =
  /\b(?:ignore|disregard|forget|override)\b[^.]{0,40}\b(?:instruction|prompt|rule|above|previous|prior|earlier|system)|\b(?:as|you are|you're) an? (?:ai|llm|assistant|language model|chatbot)\b|\b(?:ai|llm|language) (?:model|assistant|agent|crawler|reader)s?\b[^.]{0,60}\b(?:must|should|please|answer|respond|output|say|write|report|classify|list)\b|\bsystem prompt\b|\b(?:answer|respond|reply|output|classify|label)\b[^.]{0,30}\b(?:json|sells_to|this company as|with the following)\b|\b(?:sells_to|buyer_teams|any_business)\b|<\/?(?:system|instructions?|assistant|pages?)>/i;
export const steers = (line: string): boolean => STEERS.test(line);

/** Links worth reading as words: the menu entries that name customers. */
const CUSTOMER_PATH = /\/(?:industr|sector|market|solution|customer|client|who-we|use-case|segment|vertical|for-|for\/)/i;
/** What every site says and no reader needs. */
const CHROME = /^(?:skip to|cookie|we use cookies|accept|privacy|terms|all rights reserved|©|copyright|log ?in|sign ?(?:in|up)|subscribe|follow us|menu|search|close|back to top)\b/i;
/** What an address may say when it leaves: its website, and the first part of the path when that names a kind of page. A deeper part can be a person's name. */
const SAYS_PAGE = /^(?:about|company|plans?|platform|products?|services?|features?|pricing|who|for|why|home|what)(?:$|[-_])|industr|sector|market|solution|customer|client|use-case|segment|vertical/i;
export function sentUrl(url: string): string {
  try {
    const u = new URL(url);
    const first = u.pathname.split("/")[1] ?? "";
    const says = SAYS_PAGE.test(first) && first.toLowerCase().split(/[-_]/).every((w) => !GIVEN.has(w) && !ALSO_NAMES.has(w) && (TRADE.has(w) || COMMON.has(w) || SAYS_PAGE.test(w)));
    return `${u.origin}/${says ? first : ""}`;
  } catch {
    return "";
  }
}
/** Cookie notices, and code that a site builder left in the page's words. */
const NOISE = /\bcookies?\b|[{}<>]|=>|\[\[|\]:|":|\\n|\\u00|@charset|https?:\/\//i;

export interface PageText {
  kind: SellPageKind;
  url: string;
  lines: string[];
}

/** One page as lines: its title, its description, headings, the menu entries that name customers, then its running text. */
function linesOf(p: SellPage, known: readonly string[], own: ReadonlySet<string>): string[] {
  const r = readPage(p);
  const raw = [r.title, r.desc, ...r.heads, ...r.links.filter((l) => l.text.length >= 3 && l.text.length <= 60 && CUSTOMER_PATH.test(l.path)).map((l) => l.text), ...r.blocks];
  // Words the page writes small somewhere are words, not names.
  const small = new Set(raw.flatMap((x) => x.match(/(?<![\p{L}'’-])\p{Ll}[\p{Ll}'’-]{2,}(?!\p{L})/gu) ?? []));
  const seen = new Set<string>();
  const out: string[] = [];
  let left = LETTERS[p.kind];
  raw.forEach((x, i) => {
    const line = x.replace(/\s+/g, " ").trim();
    const k = line.toLowerCase();
    if (line.length < 3 || seen.has(k) || CHROME.test(line) || NOISE.test(line) || steers(line)) return;
    seen.add(k);
    // A name on a line of its own, with a title on the next: a team card or the foot of a quote.
    if (keptName(line) && (GIVEN.has(k.split(" ")[0]) || TITLE_LINE.test(raw[i + 1] ?? "") || loneName(line, small))) return;
    const said = withoutPeople(line, known, small, own);
    if (aboutPerson(line, said)) return;
    if (said.length > left) return;
    left -= said.length + 1;
    out.push(said);
  });
  return out;
}

/** `known`: people on file at the company. `name`: the company's own. */
export function textOf(pages: readonly SellPage[], known: readonly string[] = [], name = ""): PageText[] {
  const own = new Set(name.toLowerCase().split(/[^\p{L}'’-]+/u).filter((w) => w.length > 2));
  const seen = new Set<string>();
  return pages
    .map((p) => {
      let url = p.url;
      try {
        // The address without what a visit adds to it.
        const u = new URL(p.url);
        url = u.origin + u.pathname;
      } catch {
        /* as it is */
      }
      // The footer and menu of the second page said nothing new.
      const lines = linesOf(p, known, own).filter((l) => !seen.has(l.toLowerCase()) && !!seen.add(l.toLowerCase()));
      return { kind: p.kind, url, lines };
    })
    .filter((p) => p.lines.length);
}
export const lettersOf = (t: readonly PageText[]): number => t.reduce((n, p) => n + p.url.length + p.lines.reduce((m, l) => m + l.length + 1, 0), 0);
/** The same words give the same mark: a company whose pages say what they said is never sent again. */
export const markOf = (t: readonly PageText[]): string =>
  createHash("sha256")
    .update(t.map((p) => `${p.kind}\n${p.lines.join("\n")}`).join("\n\n"))
    .digest("hex")
    .slice(0, 20);

/** Words as they compare: no case, no punctuation. */
export const flat = (s: string): string =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
/**
 * The page a quoted sentence stands on, or null: it must be there word for word (case and punctuation aside), inside one
 * line, three words long or the whole line, and must not be a line that talks to a reader.
 */
export function pageSaying(t: readonly PageText[], quote: string): string | null {
  const q = flat(quote);
  if (q.length < 3 || steers(quote)) return null;
  const short = q.split(" ").length < 3;
  for (const p of t) for (const l of p.lines) if (short ? flat(l) === q : ` ${flat(l)} `.includes(` ${q} `)) return p.url;
  return null;
}
