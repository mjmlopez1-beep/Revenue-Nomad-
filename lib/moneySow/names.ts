/**
 * Whose SOW it is: the client's name, from the places a contract says it ("Client: Norwood Dental", 'Norwood Dental, LLC (the
 * "Client")', "Prepared for Norwood Dental", "Agreed for Norwood Dental"). The member and their own firm are never the client.
 * A name only used a lot is offered, never stated, and "[Client name]" is nobody. Pure.
 */
import { nameOfSite } from "../moneyTyped";
import { nearName, saidName } from "./same";
import { blockAt, isOpen, partAt, sentenceAt, type FileText } from "./text";

export interface Own {
  /** The member's own name, and the names of their firm. */
  people: string[];
  firms: string[];
}
export interface FoundName {
  name: string;
  at: number;
  end: number;
}
export interface Client {
  /** Said outright, once and the same everywhere. */
  sure: FoundName | null;
  /** Names to offer when it is not, the likeliest first. */
  maybe: FoundName[];
}

const CAP = "(?:[\\p{Lu}][\\p{L}\\d&'./+-]*|\\d+[\\p{Lu}][\\p{L}\\d]*|[a-z]{1,2}[\\p{Lu}][\\p{L}\\d]+)";
const MID = "(?:of|the|and|for|de|la|du|von|van|&|at|\\+)";
const LEGAL = "(?:inc(?:orporated)?|l\\.?l\\.?c|l\\.?l\\.?p|ltd|limited|corp(?:oration)?|co|company|plc|pllc|p\\.?c|gmbh|b\\.?v|pty|s\\.?a|ag|lp)";
/** The same as it is written after a name, where capitals matter. */
const ENDING = "(?:Inc(?:orporated)?|L\\.?L\\.?C|L\\.?L\\.?P|LTD|Ltd|Limited|INC|Corp(?:oration)?|CORP|Co|Company|PLC|Plc|plc|PLLC|P\\.?C|LP|GmbH|Pty)";
/** Every match of `re` that has one of the words of `cue` in it or just past it. A name can start at any letter, so `re` only looks near those words: a long file stays fast. */
function* near(text: string, cue: RegExp, re: RegExp): Generator<RegExpExecArray> {
  let done = 0;
  const spans: [number, number][] = [];
  for (const m of text.matchAll(cue)) {
    const [a, b] = [Math.max(0, m.index - 400), Math.min(text.length, m.index + 300)];
    const last = spans[spans.length - 1];
    if (last && a <= last[1]) last[1] = b;
    else spans.push([a, b]);
  }
  for (const [a, b] of spans) {
    const part = text.slice(0, b);
    re.lastIndex = Math.max(a, done);
    for (let m = re.exec(part); m; m = re.exec(part)) {
      done = m.index + m[0].length;
      yield m;
      if (!m[0]) re.lastIndex++;
    }
  }
}
const NAME = `${CAP}(?:[ ]+(?:${MID}[ ]+)*${CAP}|[ ]*,[ ]*(?=${LEGAL}\\b)${LEGAL}\\.?){0,7}`;
const TITLE = /\b(?:ceo|cfo|coo|cto|cro|cmo|cpo|cio|ciso|chro|chief|founder|president|partner|principal|owner|director|manager|administrator|officer|head of|vp|vice president|chair|treasurer|counsel|lead|mr|mrs|ms|dr)\b/i;
const FIRM =
  /\b(?:inc|llc|llp|l\.l\.c|ltd|pllc|corp|corporation|co|company|group|partners|partnership|associates|holdings|enterprises|industries|international|global|trust|association|alliance|cooperative|co-?op|union|foundation|council|agency|institute|academy|university|college|schools?|district|church|ministries|museum|library|theat(?:er|re)|health|healthcare|medical|dental|clinics?|hospitals?|orthopedics|pediatrics|therapeutics|pharma(?:ceuticals?|cy)?|biotech|bio|diagnostics|wellness|veterinary|labs?|laborator(?:y|ies)|systems|solutions|services|software|data|analytics|robotics|networks?|technolog(?:y|ies)|tech|ai|cyber|security|monitoring|controls|electronics|electric(?:al)?|energy|utilities|refrigeration|plumbing|roofing|hvac|engineering|engineers|architects?|architecture|construction|contractors|builders|properties|realty|apartments|manufacturing|machin(?:e|ery|ing)|equipment|materials|plastics|chemicals?|packaging|millwork|metals?|foods?|grocers|grocery|brewing|brewery|bakery|coffee|kitchens?|restaurants?|farms|hotels?|hospitality|resorts?|travel|airlines?|aviation|aerospace|marine|motors|automotive|logistics|freight|shipping|transport(?:ation)?|trucking|supply|distribut(?:ion|ors)|wholesale|retail|outfitters|apparel|clothing|furniture|linens?|laundry|botanicals|cosmetics|toys|games|gaming|sports|fitness|swim|yoga|studios?|media|pictures|entertainment|publishing|press|printing|interactive|creative|design|designs|branding|staffing|recruiting|payroll|insurance|benefits|capital|ventures|equity|financial|bank|credit|payments|consulting|consultants|advisors|advisory|learning|education|administration|works|club)\b/i;
const PERSON = /^(?:(?:Mr|Ms|Mrs|Mx|Dr)\.?\s+)?[\p{Lu}](?:[\p{L}'-]+|\.)(?:\s+[\p{Lu}]\.?)?(?:\s+[\p{Lu}][\p{L}'-]+){1,2}$/u;
/** Words that stand where a name should and are not one: a template's own, a heading, a role. */
const NOBODY = new Set(
  "partnership partnerships utc gmt pm bdr bdrs sdr sdrs ae aes mro cac contractors consultants employees meetings meeting universities test tests testing workstream workstreams workflow validation cost costs check checks solution solutions optimization the a an our your my this that these those we i you it us me client customer company consultant contractor provider advisor vendor firm party parties name names organization business employer statement work sow agreement proposal services service scope fees fee term terms date effective project engagement fractional interim part-time full-time chief executive officer finance financial marketing sales revenue operations technology people product growth security cfo cmo cro coo cto chro ciso cpo monthly retainer hours signature signed title page version confidential attention from to tbd tba n/a na january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday what how when who why where yes no month week day year overview summary background investment pricing deliverables timeline next steps approach goals about included not is state laws law united states exhibit schedule section appendix attachment amendment order form master renewal invoice number address email phone website by between among and with dear hi hello consulting advisory contract letter amended restated its print printed signatory authorized accepted agreed whereas re subject note paid pay payment billing notice after either each both all any if then there here only also at on or of prepared submitted created written presented proposed sent issued draft two three four five six seven eight nine ten eleven twelve phase stage part option package pilot board directors leadership management team teams committee spring summer fall autumn winter season holiday launch strategy planning development coaching mentoring support training hiring recruiting fundraising bookkeeping accounting revops gtm success accounts payable procurement purchasing".split(" "),
);
/** Tools and big names a proposal mentions often. Never the client on frequency alone. */
const TOOLS = new Set("hubspot salesforce stripe slack google meta facebook instagram linkedin quickbooks netsuite excel notion asana jira shopify klaviyo zoom microsoft amazon aws azure github zapier gong outreach apollo figma soc hipaa gdpr crm erp arr mrr kpi kpis okr okrs roi seo ads ceo cfo cmo cro coo cto ai api irs gst vat hr it usd us uk eu q1 q2 q3 q4 granola claude chatgpt merlin docusign".split(" "));

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s/-]/gu, " ").split(/\s+/).filter(Boolean);
const STATE = /^(?:A[LKZR]|C[AOT]|D[EC]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])$/;
/** A state, a deliverable's number ("D1"), a paper's short name ("the MSA") or a side of it ("Supplier"): never a company. */
const PLACE =
  /^(?:(?:the\s+)?(?:state|commonwealth) of\s+)?(?:alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new (?:hampshire|jersey|mexico|york)|north (?:carolina|dakota)|south (?:carolina|dakota)|ohio|oklahoma|oregon|pennsylvania|rhode island|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|district of columbia|united (?:states|kingdom)(?: of america)?|england(?: and wales)?|scotland|wales|ireland|canada|ontario|quebec|new york city|san francisco|los angeles|chicago|boston|austin|denver|seattle|london)$/i;
const CODE = /^(?:[A-Z]{1,4}[-. ]?\d{1,5}[A-Z]?|\d+[A-Z]{0,2}|[A-Z]\d?)$/;
const PAPER = new Set("msa nda sow sla dpa po rfp rfq wo cda baa supplier buyer seller purchaser licensor licensee recipient discloser subcontractor affiliate affiliates parent subsidiary holding exhibit appendix annex schedule attachment addendum amendment section article clause order work master deliverable deliverables milestone milestones signatory representative authorized authorised witness party parties confidential information intellectual property independent personnel portal platform website end prime payer payee principal sponsor owner".split(" "));
export const nobody = (s: string) => STATE.test(s) || PLACE.test(s.trim()) || CODE.test(s.trim()) || words(s).every((w) => PAPER.has(w) || NOBODY.has(w)) || words(s).every((w) => NOBODY.has(w) || w.length < 2 || ["of", "and", "for", "in", "at", "de"].includes(w));
const same = nearName;
const last = (own: Own) => own.people.map((p) => words(p).at(-1) ?? "").filter((w) => w.length >= 4);
/** The member, or their firm: "Whitfield Operations" for Dana Whitfield, dana@whitfieldops.example. */
const mine = (name: string, own: Own) =>
  // One word of the firm's own name: "Operations" of Whitfield Operations.
  own.firms.some((o) => words(o).length > 1 && words(name).length === 1 && words(o).slice(1).includes(words(name)[0])) ||
  [...own.people, ...own.firms].some((o) => o.trim().length > 1 && same(name, o)) || last(own).some((w) => words(name)[0] === w && own.firms.some((o) => o.toLowerCase().startsWith(w)));
/** Their last name is in it, and nothing else says so: "Bell & Oduya Freight" for Marcus Bell. Theirs or the client's: never stated. */
const maybeMine = (name: string, own: Own) => last(own).some((w) => words(name).includes(w));

/** A name stops where its sentence does: "proposal for Norwood Dental. This plan" is Norwood Dental. "St.", "Corp." and "U.S." go on. */
const oneSentence = (s: string): string => s.replace(/(?<![\p{L}.])(?!(?:Corp|Assoc|Dept|Univ|Intl|Bros|Prof|Capt)\.)([\p{L}\d&'-]{4,}|(?!(?:Inc|Ltd|LLC|LLP|Mrs|Ave|Cos|Mfg|Mfr|Gov|Bro|Sen|Rep|Gen|Rev|Fed|Jr|Dev|Mgt|Ind|Rd|Ste|Bld|Pty|Dr)\.)\p{Lu}\p{Ll}{2})\.\s[\s\S]*$/u, "$1");
/** Two people, not a firm: "Dana Whitfield and Marcus Bell". */
const PAIR = /^[\p{Lu}][\p{L}'-]+(?:\s+[\p{Lu}][\p{L}.'-]*){1,2}\s+(?:and|&)\s+[\p{Lu}][\p{L}'-]+(?:\s+[\p{Lu}][\p{L}.'-]*){1,2}$/u;
/** An address block read as one line: "Managing Director Norwood Dental" is Norwood Dental, "Marcus Bell Bell & Oduya Freight" is Bell & Oduya Freight. */
const JOB = /^(?:(?:Managing|Executive|Finance|Financial|Chief|Senior|Vice|Interim|Acting|Group|Head|General|Operations|Operating|Commercial|Marketing|Sales|Medical|Clinical|Technical|Information|Technology|Revenue|People|Product|Practice|Office|Program|Regional|Co|of)[\s-]+)*(?:Director|Officer|Manager|President|Partner|Founder|Principal|Owner|Chair(?:man|woman|person)?|Administrator|Treasurer|CEO|CFO|COO|CTO|CRO|CMO|CPO|CIO|CISO)\s+(?=[\p{Lu}])/u;
const unaddressed = (s: string): string => {
  const job = s.match(JOB)?.[0].length ?? 0;
  const twice = [...s.matchAll(/(?<![\p{L}\d])([\p{Lu}][\p{L}'-]{2,})\s+(?=\1(?![\p{L}\d]))/gu)].at(-1);
  return s.slice(Math.max(job, twice ? twice.index + twice[0].length : 0));
};
/** "Dana at Norwood Dental", "Renee from Kestrel Bio": who they are with. */
const WITH = /^(?:\p{Lu}[\p{L}'-]+\s+){1,3}(?:at|from)\s+(?=\p{Lu})/u;
/** What may stand right after a name. With another small word there ("Accounts payable", "Harborline data") the name is not whole, and neither is one of two ("Norwood Dental / Kestrel Bio"). */
const GOES_ON =
  /^,\s+\p{Lu}[\p{L}]*-\p{L}+\s+(?:and|&)\s+\p{Lu}|^\s*(?:\/|\bor\b|\band\/or\b)\s*(?=\p{Lu})|^ (?!(?:and|or|for|by|at|in|on|is|are|was|were|be|will|shall|would|to|from|with|of|as|has|had|have|pays?|paid|hires?|engages?|agrees?|wants?|needs?|asks?|asked|dated|signed|whose|who|which|that|an?|the|this|can|may|must|should|start\w*|effective|herein\w*|hereafter|hereby|located|based|per|under|team|leads|plan|proposal|project|sow|agreement|contract|retainer|engagement|between|through|until|up|out|about|after|before|while|when|where|if|its?|their|our|your|you|we|i|he|she|they|all|both|each|not|also|then|than|x)\b)\p{Ll}[\p{L}-]+/u;
/** A capital that only starts the sentence: "Between Norwood Dental, LLC". */
const STARTS = /^(?:Between|By|With|For|This|Dear|And|To|From|At|On|If|Then|When|While|As|In|Our|Your|My|Hi|Hello)\s+(?=[\p{Lu}\d])/u;
/** The company in what a label holds: "Marcus Bell, COO, Larkfield Energy" is Larkfield Energy. */
function firmOf(raw: string): { name: string; from: number } | null {
  const bits = [...raw.matchAll(/[^,|(]+(?:,\s*(?:inc|llc|l\.l\.c|ltd|limited|corp|co|company|plc|llp|pllc|gmbh)\b\.?)?/gi)].map((m) => ({ t: m[0], at: m.index }));
  const ok = bits
    .map((b) => {
      const m = b.t.match(new RegExp(`(?<![\\p{L}\\d])${NAME}`, "u"));
      const skip = m?.[0].match(STARTS)?.[0].length ?? 0;
      // "Norwood Dental Inc. IQ": the name ends with its legal ending.
      const first = m && oneSentence(m[0].slice(skip)).replace(/^(\S.*\s(?:Inc|LLC|L\.L\.C|Ltd|Corp|GmbH|PLLC|LLP)\b\.?)\s+(?!(?:of|and|&)\s)\p{Lu}.*$/u, "$1");
      const whole = first && unaddressed(first);
      return m && first && whole ? { name: saidName(whole), whole, from: b.at + m.index! + skip + first.length - whole.length } : null;
    })
    .filter((b): b is { name: string; whole: string; from: number } => !!b && b.name.length > 1 && b.name.length <= 70 && !nobody(b.name) && !(TITLE.test(b.name) && !FIRM.test(b.whole)));
  const firms = ok.filter((b) => FIRM.test(b.whole));
  const best = firms[0] ?? ok.find((b) => !PERSON.test(b.name)) ?? (ok.length === 1 ? ok[0] : null);
  return best && { name: best.name, from: best.from };
}

/** "Birchwell Holdings LLC d/b/a Birchwell Software": the name people use comes after. */
const DBA = new RegExp(`^(?:,?\\s*[A-Za-z.]{2,13}){0,2}[,\\s]*(?:an?\\s[^.;\\n]{3,60}?,?\\s+)?\\(?(?:[dD]/[bB]/[aA]|[dD]\\.[bB]\\.[aA]\\.?|[dD][bB][aA]|[dD]oing [bB]usiness [aA]s|DOING BUSINESS AS|[tT]rading [aA]s)\\s+(?:the\\s+)?["']?(${NAME})`, "u");
const plain = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Every place a file writes a name, in any capitals and across a line break. */
const places = (text: string, name: string) => [...text.matchAll(new RegExp(`(?<![\\p{L}\\d])${name.trim().split(/\s+/).map(plain).join("\\s+")}(?![\\p{L}\\d])`, "giu"))];
const oftenest = (list: string[]): string | undefined => [...list.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0]?.[0];
/** A name set in capitals, as the file writes it in a sentence. Where it never does, a long word keeps one capital, and "TNB FREIGHT" stays as it is. */
export function written(text: string, name: string): string {
  if (/\p{Ll}/u.test(name) || !/\p{Lu}{4}/u.test(name)) return name;
  const as = oftenest(places(text, name).map((m) => m[0].replace(/\s+/g, " ")).filter((x) => /^[\p{Lu}\d]/u.test(x) && /\p{Ll}/u.test(x)));
  if (as) return as;
  const w = name.split(" ");
  const small = /^(?:OF|AND|THE|FOR)$/;
  return w.length > 1 && w.every((x, i) => x === "&" || small.test(x) || (x === "CO" && i === w.length - 1) || (/^\p{Lu}{4,}$/u.test(x) && /[AEIOUY]/.test(x))) ? w.map((x, i) => (i && small.test(x) ? x.toLowerCase() : x[0] + x.slice(1).toLowerCase())).join(" ") : name;
}

/** Words of a file's name that are nobody's: what it is, which copy, whose job. */
const FILE_WORDS = new Set("sow sows msa nda deck pitch quote estimate final signed unsigned executed countersigned copy clean redline rev revised new old latest scan scanned img image photo doc docx file untitled export download print pdf pptx md txt x cover leave seat sprint audit cio ops revops hr vp head finance fd nov dec oct sep sept aug jul jun apr mar feb jan".split(" "));
const MAILBOX = /^(?:gmail|googlemail|outlook|hotmail|live|msn|yahoo|icloud|me|mac|aol|proton|protonmail|hey|fastmail|zoho|linkedin|calendly|docusign|dropbox|google|example|notion|loom|hubspot|adobe|zoom|wa|youtube|github|figma|canva)$/;
/**
 * Who the file's own name ("Birchwell Software SOW v2.pdf") or the one address in it ("ap@birchwellsoftware.com") points at. `at`:
 * the file's words have that name too, as they write it there. Without it, only a guess to check: an address whose words nobody
 * wrote apart stays an address, since "Birchwellsoftware" is nobody's name.
 */
export function guessed(f: FileText, fileName: string | undefined, own: Own): { name: string; at?: number } | null {
  const ours = new Set([...own.people, ...own.firms].flatMap(words).filter((w) => w.length > 2));
  /** As the file writes it: the whole of the name that starts there, in most places. */
  const inFile = (name: string): { name: string; at?: number } | null => {
    const found = places(f.text, name).flatMap((m) => {
      const whole = f.text.slice(m.index, m.index + 90).match(new RegExp(`^${NAME}`, "u"))?.[0];
      return whole && !blockAt(f, m.index)?.order ? [saidName(oneSentence(whole).replace(/['’]s\b[\s\S]*$/, ""))] : [];
    });
    const best = found.find((n) => n.length > name.length && f.blocks.slice(0, 8).some((b) => !b.cells && saidName(f.text.slice(b.at, b.end)) === n)) ?? oftenest(found);
    return best && !nobody(best) && !mine(best, own) ? { name: written(f.text, best), at: places(f.text, best)[0]?.index } : null;
  };
  const base = (fileName ?? "").replace(/^.*[\\/]/, "").replace(/\.[a-z\d]{1,5}$/i, "");
  const runs: string[][] = [[]];
  for (const t of base.split(/[\s_,()[\]+.–—-]+/).filter(Boolean)) {
    const w = t.toLowerCase();
    const run = runs[runs.length - 1];
    if (/^(?:&|and|of)$/.test(w) && run.length) run.push(w);
    else if (/\d/.test(w) || w.length < 3 || NOBODY.has(w) || FILE_WORDS.has(w) || ours.has(w)) runs.push([]);
    else run.push(/\p{Lu}/u.test(t) ? t : t[0].toUpperCase() + t.slice(1));
  }
  for (const run of runs) {
    while (/^(?:&|and|of)$/.test(run[run.length - 1] ?? "")) run.pop();
    const name = run.join(" ");
    if (!name || TOOLS.has(name.toLowerCase()) || mine(name, own)) continue;
    const said = inFile(name) ?? apart(f, name);
    if (said) return said;
    // One long word with no capital inside is several: "birchwellsoftware_sow.pdf" says no name.
    if (run.length > 1 || name.length <= 10) return { name: written(f.text, name) };
  }
  const hosts = new Set([...f.text.matchAll(/(?:@|\bwww\.|\bhttps?:\/\/(?:www\.)?)((?:[a-z0-9-]+\.)+[a-z]{2,})\b/gi)].map((m) => m[1].toLowerCase()));
  const theirs = [...hosts].filter((h) => {
    const label = siteWord(h);
    return !MAILBOX.test(label) && !TOOLS.has(label) && ![...ours].some((o) => o.length > 3 && label.includes(o));
  });
  return theirs.length === 1 ? (apart(f, siteWord(theirs[0])) ?? { name: theirs[0] }) : null;
}
/** "birchwellsoftware", where the file writes Birchwell Software. */
function apart(f: FileText, glued: string): { name: string; at: number } | null {
  const letters = glued.replace(/[^\p{L}\p{N}]/gu, "");
  if (letters.length < 5 || letters.length > 40) return null;
  const m = new RegExp(`(?<![\\p{L}\\d@./-])${[...letters].map(plain).join("[\\s&'-]{0,3}")}(?![\\p{L}\\d.@-])`, "iu").exec(f.text);
  return m && /^[\p{Lu}\d]/u.test(m[0]) && /\s/.test(m[0]) ? { name: written(f.text, m[0].replace(/\s+/g, " ")), at: m.index } : null;
}

/** A label that follows a name on the same line. */
const NEXT_LABEL = /\s+(?:(?:(?:start|end|effective|signing|agreement|contract|sow) )?dates?|(?:start|end)(?:s|ing)?|dated|term|length|duration|fees?|price|rate|budget|retainer|notice|role|position|project(?: name| title)?|title|scope|services?|engagement|agreement|sow|re|subject|reference|address|e-?mail|phone|tel|website|contact(?: name| person)?|attn|attention|signer|signatory|signed(?: by)?|sponsor|owner|lead|(?:prepared |submitted |written )?(?:by|for|from|to)|version|location|client|customer|consultant|contractor|provider|advis[eo]r|vendor|supplier|freelancer|firm|name)$/i;
const CLIENT_LABEL = /^(?:\W|\d)*(?:(?:the )?(?:client|customer|company|organization)(?: name| company)?|(?:prepared|created|written|designed|presented|proposed|submitted|proposal|sow|statement of work|services|agreement) (?:for|to)|for|to|sold to|bill(?:ed)? to)\s*:?\s*$/i;
const INLINE = new RegExp(
  `\\b(?:(?:client|customer)(?: name| company)?\\s*:|(?:prepared|created|written|designed|presented|proposed|submitted)\\s+(?:for|to)\\s*:?|(?:proposal|statement of work|sow|agreement|retainer|services|plan)\\s+(?:for|to|with)\\s*:?|agreed (?:for|by)|accepted (?:for|by)|(?<=\\p{L}, )for|signed (?:for|on behalf of)|on behalf of|(?<=(?:^|\\n)\\s*)for\\s*:?)\\s+(?:the\\s+)?(?=${CAP})`,
  "giu",
);
/** What a defined term is called: ("Client"), (the 'Customer'), (hereinafter Client). */
const ROLE = /\(\s*(?:(?:hereinafter|hereafter|referred to as|collectively|the)\b|[^\p{L}\d()\n])*(client|customer|company|consultant|contractor|provider|service provider|advisor|adviser|vendor|supplier|freelancer|firm)\b[^()\n]{0,40}\)/giu;
const BETWEEN = new RegExp(`\\b(?:[Bb]etween|BETWEEN|[Bb]y and between|[Aa]mong)\\s*:?\\s+(?:the\\s+)?(${NAME})[^\\n]{0,200}?\\s+and\\s+(?:the\\s+)?(${NAME})`, "gu");
const THEIRS = /^(?:client|customer)$/i;
const OURS = /^(?:consultant|contractor|provider|service provider|advisor|adviser|vendor|supplier|freelancer|firm)$/i;

interface Party {
  role: string;
  raw: string;
  at: number;
}
/** 'Norwood Dental, LLC, a Delaware company ("Client")': who each defined term stands for. The words between the last party and the bracket. */
function definedIn(f: FileText): Party[] {
  const out: Party[] = [];
  for (const m of f.text.matchAll(ROLE)) {
    const b = blockAt(f, m.index);
    if (!b || b.order) continue;
    let from = Math.max(b.at, m.index - 240, f.text.lastIndexOf(")", m.index - 1) + 1);
    const cut = (re: RegExp) => {
      for (const x of f.text.slice(from, m.index).matchAll(re)) from += x.index + x[0].length;
    };
    // "1. PARTIES. Dunmere Freight, Inc."
    cut(/^\s*(?:\d+(?:\.\d+)*[.)]?\s*)?(?:the\s+)?part(?:y|ies)\s*[.:]\s+/giu);
    cut(/^[\s\S]*\b(?:between|among|made by|entered into by|by and between|(?:requested|ordered|commissioned|engaged|retained) by)\s*:?\s+(?:the\s+)?/giu);
    // "Vera Tran and Norwood Dental, LLC": two parties. "Smith and Sons, LLC" is one.
    for (const x of [...f.text.slice(from, m.index).matchAll(/\s+(?:and|with|AND|WITH)\s+(?:the\s+|THE\s+)?(?=[\p{Lu}\d"'])/gu)].reverse()) {
      const before = f.text.slice(from, from + x.index).trim();
      if (before && !FIRM.test(before) && !PERSON.test(before.split(",")[0].trim())) continue;
      from += x.index + x[0].length;
      break;
    }
    out.push({ role: m[1], raw: f.text.slice(from, m.index), at: from });
  }
  return out;
}

/** Told of an earlier time: "I wrote the growth plan for Pinecrest Labs last year". */
const BEFORE_NOW = /\b(?:was|were|had|did|ran|led|wrote|built|made|helped|joined|used to|last year|previously|(?:in|since) (?:19|20)\d\d)\b/i;
/** "Last year I wrote the growth plan for Pinecrest Labs": the sentence tells of somebody else's work, up to here. */
const toldOf = (f: FileText, at: number): boolean => { const lead = f.text.slice(sentenceAt(f, at).at, at); return BEFORE_NOW.test(lead) && /\b(?:I|we)\b/i.test(lead); };
/** The name in an address, all in one: "norwood-dental.co.uk" is "norwooddental". */
const siteWord = (host: string): string => nameOfSite(host).replace(/\s+/g, "").toLowerCase();
/** What a title is of when it says who for: "Interim COO for Dunmere Freight", "Year two for Kestrel Bio". */
const TITLED = /\b(?:sow|statement|work|proposal|plan|agreement|retainer|sprint|cover|project|program(?:me)?|audit|engagement|support|services?|leadership|leader|advis\w+|interim|fractional|seat|role|year|months?|weeks?|days?|help|finance|marketing|sales|revenue|revops|operations|people|product|pricing|cfo|cmo|coo|cro|cto|chro|cpo|ciso)\b/i;
/** A paragraph about another company than the client: "Pinecrest Labs. A six month retainer". Never in a table, whose rows hold only a few words. */
export function ofOthers(f: FileText, at: number, own: Own, client: string | null): boolean {
  const b = blockAt(f, at);
  if (!b || b.cells || b.edge || !client) return false;
  const sen = sentenceAt(f, at);
  const s = f.text.slice(Math.max(b.at, sen.at - 240), Math.min(b.end, sen.end + 120));
  const first = words(client).find((w) => w.length >= 4) ?? client.toLowerCase();
  if (words(s).includes(first) || /\b(?:this|our)\s+(?:sow|statement of work|agreement|engagement|contract|proposal)\b/i.test(s)) return false;
  return [...s.matchAll(new RegExp(`(?<![\\p{L}\\d])${NAME}`, "gu"))].some((m) => {
    const n = saidName(oneSentence(m[0]));
    return /\s/.test(n) && FIRM.test(n) && !nobody(n) && !TITLE.test(n) && !mine(n, own) && !maybeMine(n, own) && !same(n, client) && !words(n).some((w) => TOOLS.has(w));
  });
}

/**
 * A name that runs over the end of a line: "Prepared for Norwood Dental" with "The retainer is $4,000" under it is not
 * "Norwood Dental The". The whole of it only where the file writes it whole somewhere, or a legal ending says so. Null: it could be either.
 */
function onLine(f: FileText, name: string, at: number): string | null {
  const end = at + name.length;
  const cut = f.lines.find((l) => l.at > at && l.at < end)?.at;
  if (cut === undefined || f.text.slice(at, end) !== name) return name;
  const [first, rest] = [f.text.slice(at, cut).replace(/[\s,&]+$/, ""), f.text.slice(cut, end)];
  if (nobody(rest) || STARTS.test(`${rest} X`)) return first;
  if (new RegExp(`^,?\\s+${LEGAL}\\b`, "i").test(f.text.slice(end, end + 16))) return name;
  const whole = (n: string) => places(f.text, n).filter((m) => m.index !== at && !f.lines.some((l) => l.at > m.index && l.at < m.index + m[0].length));
  if (whole(name).length) return name;
  // Cut at the same place more than once, and what is left says it is a company: "Harborline Data" over "Studio", twice.
  if (FIRM.test(rest) || (/\s/.test(rest.trim()) && places(f.text, name).length > 1)) return name;
  return whole(first).length ? first : null;
}
/** Nothing else on its line. */
const alone = (f: FileText, n: { name: string; at: number }): boolean => {
  const b = blockAt(f, n.at);
  return !!b && !b.cells && saidName(f.text.slice(b.at, b.end)) === n.name;
};
export const isPerson = (name: string): boolean => !FIRM.test(name) && (PERSON.test(name) || PAIR.test(name) || !/\s/.test(name));
/** The client a file names. */
export function clientIn(f: FileText, own: Own): Client {
  const sure: FoundName[] = [];
  const maybe: FoundName[] = [];
  const ours = new Set<string>();
  // An agency and its client: which of the two pays is asked.
  let unsure = /\b(?:end|agency(?:'s)?)[- ]client\b/i.test(f.text);
  const put = (list: FoundName[], raw: string, at: number): void => {
    // "Signed for the Customer LARKFIELD GROUP, INC.", from two lines: the first word says who they are.
    const role = raw.match(/^(?:Customer|Client|Company|Buyer)\s+(?=\p{Lu}{2})/u)?.[0].length ?? 0;
    if (role) return put(list, raw.slice(role), at + role);
    let got = firmOf(raw);
    if (!got) return;
    // "Client: Norwood Dental Start date: October 1", all on one line: what stands before the second colon is a label, not more of the name.
    // "Agreed for Norwood Dental: ____" is not one of those: no label stands before the name.
    const next = /: ?(?:the )?$/i.test(f.text.slice(Math.max(0, at + got.from - 6), at + got.from)) ? f.text.slice(at + got.from + got.name.length, at + got.from + got.name.length + 40).match(/^((?: [\p{L}-]+){0,2}) ?:/u) : null;
    if (next) {
      const long = got.name + next[1];
      const label = long.match(NEXT_LABEL)?.[0];
      if (label && long.length - label.length < got.name.length) got = { ...got, name: long.slice(0, long.length - label.length) };
      else if (!label && !next[1]) {
        const less = got.name.replace(/\s+\S+$/, "");
        if (less !== got.name && !nobody(less)) (unsure = true), maybe.push({ name: less, at: at + got.from, end: at + got.from + less.length });
        return;
      }
    }
    // "Birchwell Software", with "Vera Tran" right under it: the member is no part of the client's name.
    const us = [...own.people, ...own.firms].map((x) => x.trim()).find((x) => /\s/.test(x) && got!.name.toLowerCase().endsWith(` ${x.toLowerCase()}`));
    if (us && !/\s(?:and|&|x|for|from|at|with|by)$/i.test(got.name.slice(0, -us.length - 1))) got = { ...got, name: got.name.slice(0, -us.length - 1) };
    const line = onLine(f, got.name, at + got.from);
    if (!line) {
      const first = got.name.slice(0, f.lines.find((l) => l.at > at + got!.from)!.at - at - got.from).trim();
      for (const x of [first, got.name]) if (!nobody(x) && !mine(x, own)) (unsure = true), maybe.push({ name: x, at: at + got.from, end: at + got.from + x.length });
      return;
    }
    got = { ...got, name: line };
    const after = at + got.from + got.name.length;
    const alias = f.text.slice(after, after + 170).match(DBA);
    if (alias) got = { name: saidName(oneSentence(alias[1])), from: after + alias[0].length - alias[1].length - at };
    // "Dana at Norwood Dental" is Norwood Dental, and so is "Norwood Dental and Vera Tran".
    const lead = got.name.match(WITH)?.[0].length ?? 0;
    const both = got.name.slice(lead).split(/\s+(?:and|&)\s+/);
    const ourself = (x: string) => mine(x, own) || own.people.some((p) => words(p)[0] === x.toLowerCase());
    const one = both.length === 2 && ourself(both[0]) !== ourself(both[1]) ? both.findIndex((x) => !ourself(x)) : -1;
    const whole = one < 0 ? got.name.slice(lead) : both[one];
    const from = at + got.from + (one === 1 ? got.name.lastIndexOf(whole) : lead);
    const n: FoundName = { name: whole, at: from, end: from + whole.length };
    const b = blockAt(f, from);
    if (!b || b.order || isOpen(f, n.at, n.end) || (list === sure && partAt(f, from)?.part === "proof") || mine(n.name, own) || words(n.name).every((w) => TOOLS.has(w))) return;
    if ([...ours].some((o) => same(o, n.name))) return;
    if (maybeMine(n.name, own)) {
      if (list === sure) (unsure = true), maybe.push(n);
      return;
    }
    // "Marcus at Larkfield", "Help for Larkfield": a name with more than a name in it is only offered.
    const more = (lead > 0 && !FIRM.test(whole)) || (!alias && GOES_ON.test(f.text.slice(n.end, Math.min(b.end, n.end + 40)))) || /\s(?:at|from|for|with|by|to|in|on)\s/i.test(whole);
    (more || (PERSON.test(n.name) && !FIRM.test(raw)) || (PAIR.test(n.name) && !FIRM.test(n.name)) ? maybe : list).push(n);
  };
  // "Vera Tran for Norwood Dental", on the cover or at the foot of each page.
  for (const who of own.people.filter((p) => /\s/.test(p.trim())))
    for (const m of places(f.text, who)) {
      const from = m.index + m[0].length;
      const b = blockAt(f, m.index);
      const then = b && (b.edge || m.index < 2500) ? f.text.slice(from, Math.min(b.end, from + 110)).match(new RegExp(`^,?\\s+for\\s+(?:the\\s+)?(${NAME})`, "u")) : null;
      if (then) put(sure, then[1], from + then[0].length - then[1].length);
    }
  // "Birchwell Software x Vera: RevOps proposal": the other one of the two.
  const me = (x: string) => mine(x, own) || own.people.some((p) => words(p)[0] === x.toLowerCase());
  for (const b of f.blocks.slice(0, 5)) {
    const pair = f.text.slice(b.at, b.end).match(new RegExp(`^(${NAME})\\s+[xX×]\\s+(${NAME})`, "u"));
    if (!pair || me(pair[1]) === me(pair[2])) continue;
    if (me(pair[2])) put(sure, pair[1], b.at);
    else put(sure, pair[2], b.at + pair[0].length - pair[2].length);
  }
  const bare = (x: string) => x.replace(new RegExp(`,?\\s+${LEGAL}\\.?$`, "i"), "");
  const one = (x: string, at: number) => { if (!new RegExp(`^${LEGAL}\\.?$`, "i").test(x.trim())) put(sure, x, at); };
  // "Norwood Dental, LLC engages Vera Tran", "Company: Norwood Dental, Inc." over "Contractor: Vera Tran".
  const mineOf = [...own.people, ...own.firms].map((x) => x.trim()).filter((x) => x.length > 3).map(plain).join("|");
  if (mineOf) {
    for (const m of near(f.text, /\b(?:engages|hires|retains|appoints)\b/g, new RegExp(`(${NAME})(?:,?[ ]+${ENDING}\\.?)?,?\\s*(?:\\([^)]{0,40}\\)\\s*)?(?:hereby\\s+)?(?:engages|hires|retains|appoints)\\s+(?:the services of\\s+)?(?:${mineOf})`, "gu"))) if (!nobody(m[1]) && !mine(m[1], own) && !blockAt(f, m.index)?.order && !/^(?:The|This|Client|Company|Customer)\b/.test(m[1])) one(bare(m[1]), m.index);
    if (new RegExp(`(?:^|\\n)\\W*(?:contractor|consultant|advis[eo]r|provider)(?: name)?\\s*[:|]\\s*(?:${mineOf})`, "i").test(f.text))
      for (const m of f.text.matchAll(new RegExp(`(?:^|\\n)[ ]*(?:Company|COMPANY)(?: name)?[ ]*[:|][ ]*(${NAME})(?=[ ]*(?:,?[ ]*${ENDING}\\.?)?[ ]*(?:\\n|$))`, "gu"))) if (!nobody(m[1]) && !mine(m[1], own)) one(bare(m[1]), m.index + m[0].length - m[1].length);
  }
  // "KESTREL BIO, LLC" with "By:" or "Signature:" right under it: the company that signs.
  f.lines.forEach((l, i) => {
    const next = f.lines[i + 1];
    if (!next || l.at < f.text.length * 0.4 || !/^(?:by|signature|signed|name|\/s\/|its|authori[sz]ed)\b|^\/s\//i.test(f.text.slice(next.at, next.at + 24))) return;
    const t = f.text.slice(l.at, next.at).replace(/^\s*(?:for|client|customer|company)\s*:?\s+/i, "").trim();
    if (t.length > 70 || !FIRM.test(t) || !new RegExp(`^${NAME}(?:,?\\s+${ENDING}\\.?)?$`, "u").test(t)) return;
    one(bare(t), f.text.indexOf(t, l.at));
  });
  // "Harborline Data, a wholly owned subsidiary of Pinecrest Labs": two companies, and which of them pays is not for a rule to say.
  for (const m of near(f.text, /\b(?:affiliate|subsidiary|division|parent)\b/g, new RegExp(`(${NAME})(?:,?\\s+${ENDING}\\.?)?,?\\s+(?:which\\s+)?(?:is\\s+)?(?:an?\\s+|the\\s+)?(?:[a-z-]+\\s+){0,2}(?:affiliate|subsidiary|division|parent(?:\\s+company)?)\\s+of\\s+(${NAME})`, "gu"))) {
    // "Between Vera Tran and Norwood Dental" is one run of capitals: the company is the end of it.
    const lead = m[1].match(/^.*\b(?:between|and|with|for)\s+/i)?.[0] ?? "";
    const child = m[1].slice(lead.length);
    if (blockAt(f, m.index)?.order || mine(child, own) || mine(m[2], own) || nobody(child) || nobody(m[2])) continue;
    // "Between Vera Tran and Norwood Dental, a division of Coppervale Health": the one it is with is named, unless the parent is said to be the client.
    if (!sure.some((n) => same(n.name, saidName(m[2]))) && (lead || /\b(?:between|and|with|client\s*:|for)\s+$/i.test(f.text.slice(Math.max(0, m.index - 24), m.index))) && !new RegExp(`\\b(?:client|customer|prepared for|bill to|pa(?:id|ys?) by|signed (?:for|by))\\b[^.;\\n]{0,40}${plain(m[2])}|${plain(m[2])}[^.;\\n]{0,30}\\b(?:will |shall )?(?:pays?|signs?)\\b`, "i").test(f.text)) continue;
    unsure = true;
    put(maybe, child, m.index + lead.length);
    put(maybe, m[2], m.index + m[0].length - m[2].length);
  }
  const defined = definedIn(f);
  for (const d of defined) if (OURS.test(d.role)) for (const x of [firmOf(d.raw)?.name, ...d.raw.split(",").map((y) => saidName(y))]) if (x && x.length > 3 && x.length < 60 && /^\p{Lu}/u.test(x) && !nobody(x)) ours.add(x);
  for (const d of defined) {
    if (!(THEIRS.test(d.role) || (/^company$/i.test(d.role) && !defined.some((x) => THEIRS.test(x.role))))) continue;
    // "Coppervale Health, Inc. on behalf of its subsidiary Norwood Dental": which of the two is it? Both are offered.
    const two = d.raw.match(/\b(?:on behalf of|(?:parent|subsidiary|affiliate|division) of)\b[^\p{Lu}]*/iu);
    if (two) (unsure = true), put(maybe, d.raw.slice(two.index! + two[0].length), d.at + two.index! + two[0].length), put(maybe, d.raw.slice(0, two.index), d.at);
    else put(sure, d.raw, d.at);
  }
  f.blocks.forEach((b, k) => {
    if (b.order) return;
    const t = f.text.slice(b.at, b.end);
    if (b.cells) {
      const cells = b.cells.map((c) => f.text.slice(c.at, c.end));
      cells.forEach((c, i) => {
        if (!CLIENT_LABEL.test(c)) return;
        // "Client | Norwood Dental", or the heads "Client | Consultant" over the two names.
        const under = f.blocks[k + 1];
        const heads = cells.length > 1 && cells.every((x) => words(x).length <= 3 && nobody(x));
        if (heads && under?.cells?.[i]) put(sure, f.text.slice(under.cells[i].at, under.cells[i].end), under.cells[i].at);
        else if (!heads && b.cells![i + 1]) put(sure, cells[i + 1], b.cells![i + 1].at);
      });
      return;
    }
    const next = f.blocks[k + 1];
    if (t.length < 60 && next && !next.cells && (CLIENT_LABEL.test(t) || /\b(?:proposal|plan|agreement|statement of work|sow|prepared|services)\s+(?:for|to)\s*:?\s*$/i.test(t))) put(sure, f.text.slice(next.at, Math.min(next.end, next.at + 90)), next.at);
  });
  for (const m of f.text.matchAll(INLINE)) {
    let from = m.index + m[0].length;
    const b = blockAt(f, from);
    if (!b || b.order || /\b(?:not|never)\s*$/i.test(f.text.slice(Math.max(b.at, m.index - 6), m.index))) continue;
    // "Prepared for: Renee from Kestrel Bio".
    const who = f.text.slice(from, Math.min(b.end, from + 110)).match(WITH)?.[0].length ?? 0;
    from += who;
    const rest = f.text.slice(from, Math.min(b.end, from + 110)).split(/\s+(?=(?:Prepared|Submitted|Written|Created|Presented|Proposed|From|Date|Version|Valid|By|Re)\b\s*:?)|\s+\|\s+/)[0];
    // "Dana Whitfield, for Coppervale Health": a signature line. Anywhere else the words are only a hint.
    if (/^for\s/i.test(m[0]) && f.text[m.index - 1] === " " && !(partAt(f, from)?.part === "sign" || from > f.text.length * 0.7)) continue;
    // "The proposal with Tran Advisory" can be the client writing about the member.
    // In the middle of a paragraph the words have to be about this paper: "this proposal for", "my plan for". Not "I wrote the plan for".
    const start = Math.max(b.at, f.lines.findLast((l) => l.at <= m.index)?.at ?? 0);
    const lead = f.text.slice(sentenceAt(f, m.index).at, m.index);
    const here = /^(?:client|customer|agreed|accepted|signed|on behalf|for)\b/i.test(m[0]) || (!BEFORE_NOW.test(lead) && !/\b(?:I|we)\s+(?:\w+ly\s+)?$/i.test(lead) && (m.index - start < 16 || (b.end - b.at < 90 && !/\b(?:I|we)\b/i.test(lead)) || /\b(?:this|the|my|our|following|attached|enclosed|here is)\s+(?:[\w-]+\s+){0,4}$|\b(?:submit|present|offer|send|share|enclose|attach)\w*\b[^.;]{0,40}\b(?:proposal|statement of work|sow|plan)\b[^.;]{0,60}$/i.test(lead)));
    const strong = here && !/\bwith\b/i.test(m[0]) && (from < 2500 || /agreed|accepted|signed|behalf|client|customer|^for\s/i.test(m[0]));
    if (!strong && toldOf(f, m.index)) continue;
    put(strong ? sure : maybe, rest.match(new RegExp(`^${NAME}(?:,\\s*[^.;]{0,60})?`, "u"))?.[0] ?? "", from);
  }
  for (const m of f.text.matchAll(BETWEEN)) {
    if (m.index > 6000 || blockAt(f, m.index)?.order) continue;
    // "Between Vera Tran, Norwood Dental and Kestrel Bio": three parties. Which of the two pays is asked.
    const more = m[0].slice(m[0].indexOf(m[1]) + m[1].length).match(new RegExp(`^((?:,\\s*${NAME})+),?\\s+and\\s`, "u"))?.[1].split(/,\s*/).filter((x) => x.trim() && !mine(x, own) && !/^(?:llc|inc|ltd|corp|co|lp|llp|pllc|gmbh|plc)\b/i.test(x)) ?? [];
    if (more.length && /\b(?:agreement|contract|sow|statement of work|order|addendum|amendment|retainer|engagement|made|entered)\b/i.test(f.text.slice(sentenceAt(f, m.index).at, m.index)) && ![m[1], ...more, m[2]].some((x) => TITLE.test(x))) {
      unsure = true;
      for (const x of [m[1], ...more, m[2]]) if (!mine(x, own)) put(maybe, x, m.index + m[0].indexOf(x));
      continue;
    }
    const [a, b] = [m[1], m[2]].map((x) => ({ raw: x, at: m.index + m[0].indexOf(x), me: mine(x, own) || [...ours].some((o) => same(o, x)) }));
    if (a.me !== b.me) put(sure, a.me ? b.raw : a.raw, a.me ? b.at : a.at);
    else if (!a.me) put(maybe, a.raw, a.at), put(maybe, b.raw, b.at);
  }
  // "Dana Whitfield, Chief Executive Officer, Norwood Dental, 410 Harbor Street", over "Dear Dana": who the letter is to.
  const top = f.lines.slice(0, 26).map((l, i) => ({ at: l.at, t: f.text.slice(l.at, Math.min(f.lines[i + 1]?.at ?? f.text.length, l.at + 200)).trim() }));
  const dear = top.map((l) => l.t.match(/^(?:Dear|Hello|Hi)\s+(?:(?:Mr|Ms|Mrs|Mx|Dr)\.?\s+)?(\p{Lu}[\p{L}'-]+)/u)?.[1]).find(Boolean);
  const to = dear && !own.people.some((p) => words(p).includes(dear.toLowerCase())) ? top.findIndex((l) => l.t.length < 60 && PERSON.test(l.t.split(",")[0].trim()) && words(l.t.split(",")[0]).includes(dear.toLowerCase())) : -1;
  if (to >= 0) {
    const firm = top.slice(to + 1, to + 4).findIndex((l) => new RegExp(`^${NAME}$`, "u").test(l.t) && !TITLE.test(l.t) && !nobody(l.t));
    const at = to + 1 + firm;
    // The address or the greeting comes right under it.
    if (firm >= 0 && /^\d+\s+\p{Lu}|^(?:Dear|Hello|Hi)\b|\b(?:street|avenue|road|suite|floor|boulevard|drive|lane|p\.?\s?o\.? box)\b/iu.test(top[at + 1]?.t ?? "")) put(sure, top[at].t, f.text.indexOf(top[at].t, top[at].at));
  }
  // A letter from the client to the member: "Dear Vera", under "Alderbrook Labs, 200 Mill Road", or over "Marcus Bell, Chief Executive Officer, Alderbrook Labs".
  const toUs = dear && own.people.some((p) => words(p)[0] === dear.toLowerCase());
  const whole = new RegExp(`^${NAME}(?:,?\\s+${ENDING}\\.?)?$`, "u");
  if (toUs) {
    const all = f.lines.map((l, i) => ({ at: l.at, t: f.text.slice(l.at, Math.min(f.lines[i + 1]?.at ?? f.text.length, l.at + 200)).trim() }));
    const firm = (l?: { t: string }) => !!l && l.t.length < 60 && whole.test(l.t) && !TITLE.test(l.t) && !nobody(l.t) && !mine(l.t, own);
    const STREET = /^\d+\s+\p{Lu}|\b(?:street|avenue|road|suite|floor|boulevard|drive|lane|p\.?\s?o\.? box)\b/iu;
    const heads = all.slice(0, 6).filter((l, i) => firm(l) && !isPerson(l.t) && STREET.test(all[i + 1]?.t ?? ""));
    const foot = all.filter((l, i) => i > 4 && firm(l) && TITLE.test(all[i - 1].t) && all[i - 1].t.length < 60 && PERSON.test(all[i - 2]?.t ?? ""));
    for (const l of [...heads, ...foot]) put(sure, l.t, f.text.indexOf(l.t, l.at));
  }
  // "I will act as Norwood Dental's fractional CFO", "I'll join Kestrel Bio as your head of people": who the member works for.
  for (const m of near(f.text, /\b(?:as|join|work)\b/g, new RegExp(`(?<=^|[.;,:\\n]\\s*)(?:[^.;\\n]{0,60}\\s)?(?:I|we)\\s*(?:'ll|\\s+will|\\s+shall|'d|\\s+would)\\s+(?:(?:act|serve|work|start)\\s+as|join|work (?:with|for))\\s+(?:the\\s+)?(${NAME})(?='s\\s|\\s+(?:as|from|for|on|starting|beginning)\\b|\\s*[.,])`, "gu"))) {
    const at = m.index + m[0].length - m[1].length;
    const b = blockAt(f, at);
    if (!b || b.order || TITLE.test(m[1].replace(/'s\b[^]*$/, "")) || /\bif\b/i.test(m[0])) continue;
    const raw = m[1].replace(/'s\b[^]*$/, "");
    if (!nobody(raw) && !isPerson(raw)) put(FIRM.test(raw) ? sure : maybe, raw, at);
  }
  // "Millbrook AI", over "Attn: Renee Oduya".
  top.forEach((l, i) => {
    const firm = i > 0 && /^(?:attn|attention)\b/i.test(l.t) ? top[i - 1].t : "";
    if (firm && new RegExp(`^${NAME}$`, "u").test(firm) && !TITLE.test(firm) && !nobody(firm)) put(sure, firm, f.text.indexOf(firm, top[i - 1].at));
  });
  // "Millbrook AI and Tran Advisory", alone on a line at the top.
  for (const b of f.blocks.slice(0, 5)) {
    const pair = b.cells || b.order ? null : f.text.slice(b.at, b.end).match(new RegExp(`^(${NAME}) (?:and|&) (${NAME})$`, "u"));
    if (pair && mine(pair[1], own) !== mine(pair[2], own)) put(maybe, mine(pair[1], own) ? pair[2] : pair[1], b.at + (mine(pair[1], own) ? pair[0].length - pair[2].length : 0));
  }
  // "Birchwell Software and Vera Tran signed an agreement on April 6, 2026".
  for (const m of near(f.text, /\b(?:signed|entered|agree[ds]?|made|extend(?:ed|s)?|renew(?:ed|s)?|amend(?:ed|s)?|continue[ds]?)\b/g, new RegExp(`(?<=^|[.\\n]\\s*)(${NAME})\\s+and\\s+(${NAME})\\s+(?:have\\s+)?(?:signed|entered|agree[ds]?|made|extend(?:ed|s)?|renew(?:ed|s)?|amend(?:ed|s)?|continue[ds]?)\\b`, "gu"))) {
    const [a, b] = [mine(m[1], own), mine(m[2], own)];
    if (a !== b && !blockAt(f, m.index)?.order) put(maybe, a ? m[2] : m[1], m.index + (a ? m[0].indexOf(m[2]) : 0));
  }
  // "Agency: Harbor Street Studio", "Paid by: Larkfield Energy".
  for (const m of f.text.matchAll(new RegExp(`\\b(?:[Aa]gency|[Pp]aid by|[Pp]ayer|[Ii]nvoices? to)\\s*:\\s*(${NAME})`, "gu"))) if (!blockAt(f, m.index)?.order) put(maybe, m[1], m.index + m[0].length - m[1].length);
  // "The Client is Dunmere Freight Company".
  for (const m of f.text.matchAll(new RegExp(`\\b(?:[Cc]lient|[Cc]ustomer)(?:\\s+name)?\\s+is\\s+(?:the\\s+)?(${NAME})`, "gu"))) if (!blockAt(f, m.index)?.order && f.text.slice(sentenceAt(f, m.index).at, m.index).trim().length < 8) put(sure, m[1], m.index + m[0].length - m[1].length);
  // "Juniper Field will pay $225 per hour".
  for (const m of near(f.text, /\bpays?\b/g, new RegExp(`(?<=^|[.\\n]\\s*)(${NAME})\\s+(?:(?:will|shall|agrees to)\\s+pay|pays)\\s+(?:[$€£]|(?:(?:the\\s+)?(?:consultant|contractor|advisor)|me|us)\\b)`, "gu"))) if (!blockAt(f, m.index)?.order) put(maybe, m[1], m.index);
  // "Interim COO for Dunmere Freight", over a file that goes on to speak of Dunmere Freight. Said once, it is only offered.
  for (const b of f.blocks.slice(0, 4)) {
    const t = f.text.slice(b.at, b.end);
    const m = b.cells || t.length > 130 ? null : t.match(new RegExp(`^((?:(?!\\bfor\\b).){3,90}?)\\bfor\\s+(?:the\\s+)?(${NAME})\\s*(?:$|[.,:;(|-])`, "iu"));
    if (!m || !/^[\p{Lu}\d]/u.test(m[2]) || !TITLED.test(m[1]) || BEFORE_NOW.test(m[1])) continue;
    const at = b.at + t.indexOf(m[2], m[1].length);
    const again = places(f.text, saidName(oneSentence(m[2]))).filter((p) => p.index > b.end && partAt(f, p.index)?.part !== "proof" && !blockAt(f, p.index)?.order).length;
    put(again > 1 || (again > 0 && FIRM.test(m[2])) ? sure : maybe, m[2], at);
  }
  // Alone on a line of the cover, and used all through: likely, but it could be the writer's own firm.
  const mails = [...f.text.matchAll(/@([\w.-]+)/g)].map((m) => m[1].toLowerCase().replace(/[^a-z0-9]/g, ""));
  for (const b of f.blocks.slice(0, 5)) {
    const t = f.text.slice(b.at, b.end);
    const x = t.match(new RegExp(`^(${NAME})(?:\\s+[xX×+]\\s+.{2,60})?$`, "u"));
    const key = x && saidName(x[1]).toLowerCase().replace(/[^a-z0-9]/g, "");
    const first = x && saidName(x[1]).split(" ")[0];
    if (!x || !key || !first || mails.some((d) => d.includes(key.slice(0, 12)) || key.includes(d.replace(/(?:com|net|org|co|io|example)$/, "")))) continue;
    if (first.length >= 4 && !nobody(first) && f.text.split(first).length > 3) put(maybe, x[1], b.at);
  }
  // A name used again and again: "a people plan for Coppervale", "Coppervale's team".
  const count = new Map<string, { n: number; at: number; the: number }>();
  for (const m of f.text.matchAll(new RegExp(`(?<=[\\p{Ll}\\d,]\\s)${CAP}(?:\\s${CAP}){0,3}(?=[^\\p{L}]|$)`, "gu"))) {
    const name = saidName(m[0].replace(/'s$/i, ""));
    const w = words(name);
    if (!w.length || nobody(name) || maybeMine(name, own) || /^I'/.test(name) || w.every((x) => TOOLS.has(x) || NOBODY.has(x)) || TITLE.test(name) || mine(name, own) || blockAt(f, m.index)?.order || isOpen(f, m.index, m.index + m[0].length)) continue;
    const was = count.get(name);
    const thing = /\b(?:the|this|that|each|any|an?|its|such)\s$/i.test(f.text.slice(Math.max(0, m.index - 6), m.index)) && !FIRM.test(name);
    count.set(name, { n: (was?.n ?? 0) + 1, at: was?.at ?? m.index, the: (was?.the ?? 0) + Number(thing) });
  }
  const most = Math.max(0, ...[...count.values()].map((c) => c.n));
  for (const [name, c] of [...count].sort((a, b) => b[1].n - a[1].n).slice(0, 4)) if (c.n >= 3 && c.n * 2 > most && c.the * 2 < c.n && !PERSON.test(name)) maybe.push({ name, at: c.at, end: c.at + name.length });
  // One name, however it is written each time: the longest is the whole of it.
  const groups: FoundName[][] = [];
  // Two hundred of them, and no one of them is the client: the rest are not compared with every one before.
  for (const n of sure) if (groups.length < 200) (groups.find((g) => g.some((x) => same(x.name, n.name))) ?? (groups.push([]), groups[groups.length - 1])).push(n);
  const best = groups.map((g) => ({ n: g.length, ...g.reduce((a, b) => (b.name.length > a.name.length ? b : a)) })).sort((a, b) => b.n - a.n);
  const seen: FoundName[] = [];
  // A firm before a person: whoever signs is not who pays.
  const person = (n: { name: string }) => Number(!FIRM.test(n.name) && (PERSON.test(n.name) || PAIR.test(n.name)));
  for (const n of [...best, ...[...maybe].sort((a, b) => person(a) - person(b))]) {
    if (seen.length >= 200) break;
    const had = seen.find((x) => same(x.name, n.name));
    if (!had) seen.push({ name: n.name, at: n.at, end: n.end });
    // "Coppervale", used all through, and "Coppervale Health" alone on the cover: the whole of it is offered.
    else if (!best.length && n.name.length > had.name.length && alone(f, n)) Object.assign(had, { name: n.name, at: n.at, end: n.end });
  }
  // Nobody yet: a company the file names in passing ("I would be glad to help Larkfield Energy"), to tap.
  if (!seen.length)
    for (const m of f.text.slice(0, 6000).matchAll(new RegExp(`(?<![\\p{L}\\d])${NAME}`, "gu"))) {
      const got = firmOf(m[0]);
      const at = m.index + (got?.from ?? 0);
      const b = got && blockAt(f, at);
      if (!got || !b || b.order || b.edge || !/\s/.test(got.name) || !FIRM.test(got.name) || TITLE.test(got.name) || mine(got.name, own) || maybeMine(got.name, own) || partAt(f, at)?.part === "proof" || toldOf(f, at) || isOpen(f, at, at + got.name.length) || words(got.name).some((w) => TOOLS.has(w)) || seen.some((x) => same(x.name, got.name))) continue;
      seen.push({ name: got.name, at, end: at + got.name.length });
    }
  for (const n of seen.slice(0, 3)) n.name = written(f.text, n.name);
  return { sure: best.length === 1 && !unsure ? seen[0] : null, maybe: seen.slice(0, 3) };
}

/** What a holding company has in its name, and the one that gets the work often has not. */
export const HOLDING = /\b(?:holdings?|holdco|group|parent|international|global|capital|ventures|investments?|partners|management)\b/i;
/** The same company, and the same one of its family: "Kestrel Bio Holdings" is not "Kestrel Bio". */
export const oneAndSame = (a: string, b: string): boolean => same(a, b) && (a.match(HOLDING)?.[0] ?? "").toLowerCase() === (b.match(HOLDING)?.[0] ?? "").toLowerCase();
/** The companies in the signature block: over "By:", beside it in a table, or "Signed for Harborline Data by". */
export function signersIn(f: FileText, own: Own): FoundName[] {
  const out: FoundName[] = [];
  const put = (raw: string, at: number, sure: boolean) => {
    // "Signed by Renee Oduya for Norwood Dental": the company is the one after "for". Nothing past the end of the line is its name.
    // Nor is the member's own name, in the column beside it.
    const mark = Math.min(...[...own.people, ...own.firms].map((n) => raw.toLowerCase().indexOf(` ${n.toLowerCase()}`)).filter((i) => i > 0), raw.length);
    const line = raw.slice(0, mark).replace(/\n[^]*$/, "");
    const whom = line.search(/\s(?:for|on behalf of)\s+(?=\p{Lu})/u);
    const t = (whom > 0 ? line.slice(whom) : line).replace(/^\s*(?:(?:for and on behalf of|on behalf of|agreed|accepted|signed|for|by|(?:the\s+)?(?:client|customer|company))\b\s*:?\s*)+/i, "");
    const got = firmOf(t);
    if (!got || nobody(got.name) || mine(got.name, own) || (!sure && !FIRM.test(t)) || isPerson(got.name)) return;
    const from = at + line.length - t.length + got.from;
    if (isOpen(f, from, from + got.name.length) || out.some((n) => oneAndSame(n.name, got.name))) return;
    out.push({ name: got.name, at: from, end: from + got.name.length });
  };
  const SIGN = /^\W*(?:by|signature|signed|sign here|name|print(?:ed)? name|title|its|authori[sz]ed|\/s\/)\b|^\W*\/s\/|^\W*_{4,}/i;
  const low = f.text.length * 0.4;
  f.lines.forEach((l, i) => {
    if (l.at < low) return;
    const end = f.lines[i + 1]?.at ?? f.text.length;
    const t = f.text.slice(l.at, end).trimEnd();
    if (t.length > 90 || SIGN.test(t)) return;
    const next = [f.lines[i + 1], f.lines[i + 2]].map((x, k) => (x ? f.text.slice(x.at, f.lines[i + 2 + k]?.at ?? f.text.length) : ""));
    if (!SIGN.test(next[0]) && !(SIGN.test(next[1]) && next[0].trim().length < 60)) return;
    const b = blockAt(f, l.at);
    if (b?.cells) for (const c of b.cells) put(f.text.slice(c.at, c.end), c.at, false);
    else if (new RegExp(`^\\W*(?:(?:for and on behalf of|on behalf of|agreed|accepted|signed|for|client|customer|company)\\b\\s*:?\\s*)*${NAME}(?:,?\\s+${ENDING}\\.?)?(?:,?\\s+an?\\s[^\\n]*)?\\W*$`, "u").test(t.replace(/^(\W*)(FOR AND ON BEHALF OF|ON BEHALF OF|AGREED|ACCEPTED|SIGNED|FOR|CLIENT|CUSTOMER|COMPANY|For|On|Agreed|Accepted|Signed|Client|Customer|Company)\b/, (_, a, x) => a + x.toLowerCase()))) put(t, l.at, false);
  });
  for (const m of f.text.matchAll(new RegExp(`\\b(?:[Ss]igned|[Aa]greed|[Aa]ccepted|[Ee]xecuted|SIGNED|AGREED|ACCEPTED)\\s*(?:and (?:agreed|accepted)\\s+)?(?:for and on behalf of|on behalf of|for|by)\\s*:?\\s+(${NAME})`, "gu"))) if (m.index > low && !blockAt(f, m.index)?.order) put(m[1], m.index + m[0].length - m[1].length, true);
  return out;
}
/** Every other company the file writes with its legal ending. */
export function companiesIn(f: FileText, own: Own): FoundName[] {
  const out: FoundName[] = [];
  for (const m of f.text.matchAll(new RegExp(`(?<![\\p{L}\\d])(${NAME})(?:,?\\s+${ENDING}\\.?)?`, "gu"))) {
    if (!new RegExp(`\\s${ENDING}\\.?$`, "u").test(m[0]) || blockAt(f, m.index)?.order || partAt(f, m.index)?.part === "proof") continue;
    const got = firmOf(m[0]);
    if (!got || nobody(got.name) || mine(got.name, own) || out.some((n) => oneAndSame(n.name, got.name))) continue;
    out.push({ name: got.name, at: m.index + got.from, end: m.index + got.from + got.name.length });
  }
  return out;
}

/**
 * Other companies of the same family, each written with its own legal ending: "Kestrel Bio Holdings, Inc." beside "Kestrel Bio, LLC".
 * One of them signs and pays, and the name they share doesn't say which.
 */
export function familyOf(f: FileText, name: string): string[] {
  const first = name.split(/\s+/)[0];
  if (first.length < 4) return [];
  const out = new Map<string, string>();
  for (const m of f.text.matchAll(new RegExp(`(?<![\\p{L}\\d])(${plain(first)}(?:[ ]+(?:&[ ]+|of[ ]+)?\\p{Lu}[\\p{L}'&-]*){0,5}?),?[ ]+(?:${LEGAL})(?![\\p{L}])`, "giu"))) {
    if (blockAt(f, m.index)?.order) continue;
    const n = saidName(m[1]);
    // "Marcus Norwood Norwood Dental, LLC": a person's name on the line before.
    if (n.length > name.length && n.toLowerCase().endsWith(` ${name.toLowerCase()}`)) continue;
    out.set(n.toLowerCase(), out.get(n.toLowerCase()) && /\p{Ll}/u.test(out.get(n.toLowerCase())!) ? out.get(n.toLowerCase())! : n);
  }
  return out.size > 1 ? [...out.values()].map((n) => written(f.text, n)) : [];
}

/**
 * "norwooddental.com", when the file has an address there: the client's logo beside their name. Only a site that carries the
 * name itself ("dana@norwooddental.com" for Norwood Dental), never the writer's own or a mailbox anyone can have.
 */
export function siteIn(text: string, name: string): string | undefined {
  const w = saidName(name).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  for (const m of text.matchAll(/(?:@|\bwww\.|\bhttps?:\/\/(?:www\.)?)((?:[a-z0-9-]+\.)+[a-z]{2,})\b/gi)) {
    const host = m[1].toLowerCase();
    const label = siteWord(host);
    if (label.length >= 4 && w.some((_, i) => w.slice(0, i + 1).join("") === label)) return host;
  }
  return undefined;
}
