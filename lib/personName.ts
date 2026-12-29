/**
 * Seat-holder names from public profiles (scripts/add-seat-names.mjs): how a display name becomes
 * the name a seat stores, and when two names are the same person (the claim rule in lib/table.ts).
 * Pure, no Node imports.
 *
 * Cleaning keeps the person's name and drops what people put around it:
 *  - pronouns and other bracketed notes: "(she/her)", "[He/Him]", "(Bob)";
 *  - nicknames in quotes: "Robert “Bob” Smith";
 *  - everything after a comma ("Jane Doe, MBA, CPA") or a separator (" - Fractional CMO", " | ");
 *  - credentials and suffixes after the name without a comma ("Jane Doe MBA", "Jane Doe Jr.");
 *  - a title or a tagline word after the name ("Jane Doe Fractional CMO");
 *  - honorifics before it ("Dr. Jane Doe");
 *  - emoji, symbols, decoration (fancy letters become plain ones) and extra spaces.
 * An all-caps or all-lowercase name is written the usual way ("JANE DOE" is Jane Doe).
 *
 * What is left must read as a person's name: two or more words of letters, the first and the last
 * written out. A last name given only as an initial ("Jane D.") is the person's own choice on their
 * profile, so it is skipped, and so is a first name given only as an initial with nothing else
 * ("J. Smith"). The result always passes PERSON_NAME_RE (lib/tableFields.ts), the seat holder rule,
 * and holds no greeting or page word (lib/nameWords.ts: "Welcome Read" is a page, not a person).
 */
import { PERSON_NAME_RE } from "./tableFields";
import { NEVER_NAME, neverAName } from "./nameWords";

/** Credentials and degrees people write after their name, compared lower case without dots, ® or ™. */
const CREDENTIALS = new Set(
  (
    "mba emba cpa cma cfa caia cfp chfc clu cima crpc ricp cdfa aif ea cgfm cgap cgma fcca aca acca cia cfe crisc cisa cism cgeit cissp ccsp csslp cciso c-ciso " +
    "hcispp cdpse cipp cipt cipm fip ceh oscp itil pmp pgmp pmi-acp pmi-rmp csm cspo a-cspo psm pspo spc rte safe cbap ccba lssbb lssgb cssgb cssbb " +
    "sphr phr gphr sphri shrm shrm-cp shrm-scp scp cp phrca cpp cpt cpc cpcc pcc acc mcc acpec ctp cpm cpim cscp cpsm cpcm cppm ccmp cams cams-rm " +
    "phd dba edd psyd dsc drph md do dnp np rn bsn msn aprn fnp pa-c crna rd ldn rph lcsw lmsw lpc lmft msw jd llm esq " +
    "ms msc ma mfa mpa mph mha msf msml msba mst mstm mstod msph mse mis mist mps mot mol mim mm msm mda mboe med hrd bfa ba bs bsc bba " +
    "fache facp facr chcio cphims chc ccep chcqm chqp ccsfp ccm cnp cnap cedc ceds cepa ceas cecp cfre fsmps aicp leed ap pe frm prm fsa cera maaa " +
    "aigp caio c.aio caip cude ccufc ccta clfp cva cal crc sde cms cfm ncce pahm ccc oly ams pcam cic cmmc rp lcam qte bcps rodc actc cpw cpe " +
    "hhe splp atc itat aair sm cxo cmo cfo coo cto cio ceo cro cco cpo chro csco c-cco c-cmo eli-mp aip-hc gdpr ccpa ii iii iv"
  ).split(/\s+/),
);
/** Said before a name. */
const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "mx", "miss", "prof", "rev", "sir", "dame"]);
/** Said after a name, in any case ("Jr.", "Sr", "Esq."). */
const SUFFIXES = new Set(["jr", "sr", "esq", "ii", "iii", "iv"]);
/** Words of a title or a tagline that are never a surname: a name ends before the first of these after its first word. */
const TITLE_WORDS = new Set(
  (
    "fractional interim advisor adviser consultant consulting founder cofounder co-founder strategist executive exec expert helping gtm revops " +
    "cmo cfo cro coo cto ceo cxo vp svp evp"
  ).split(/\s+/),
);
/** Title words that are also surnames (Head, Coach): a name ends before one only when more follows it ("Jane Doe Head of Growth"). */
const TITLE_WORDS_THEN = new Set("head chief director board leader coach author speaker mentor investor the sales marketing growth revenue".split(/\s+/));
/** Lower-case name particles that stay lower case ("Jan van der Berg"). */
const PARTICLES = new Set(["van", "von", "der", "den", "de", "da", "di", "del", "della", "du", "la", "le", "bin", "al", "dos", "das", "ter", "ten"]);

/** Why a name was not kept, as the script counts it. */
export type NameSkip = "no name" | "one word" | "last name is only an initial" | "first name is only an initial" | "not a person's name" | "a greeting or page words";

const key = (w: string) => w.toLowerCase().replace(/[.®™]/g, "");
const letters = (w: string) => (w.match(/\p{L}/gu) ?? []).length;
/** "J", "J." or "J.R.": initials, not a name written out. */
const isInitials = (w: string) => /^\p{L}\.?$/u.test(w) || /^(\p{L}\.){2,}$/u.test(w);
/** A credential as people write one: in capitals ("MBA", "PhD", "MSc"), never a surname like "Ma". */
function isCredential(w: string): boolean {
  if ((w.match(/\p{Lu}/gu) ?? []).length < 2) return false;
  const k = key(w);
  if (CREDENTIALS.has(k)) return true;
  // "MBA/PhD", "MBA & CPA".
  const parts = k.split(/[/&+]/).filter(Boolean);
  return parts.length > 1 && parts.every((p) => CREDENTIALS.has(p));
}
/** "JANE" -> "Jane", "o'brien" -> "O'Brien", "smith-jones" -> "Smith-Jones". */
const titleCase = (w: string) => w.toLowerCase().replace(/(^|['’\-.])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());

/** A display name as the name a seat keeps, with the first name for a greeting, or why it was skipped. */
export function cleanPersonName(raw: unknown): { name: string; first: string } | { skip: NameSkip } {
  // The same spelling reads the same every time, and a member's contacts are read on every load: kept by spelling.
  const key = String(raw ?? "");
  const hit = cleaned.get(key);
  if (hit) return { ...hit };
  const out = cleanPersonNameNow(key);
  if (cleaned.size >= CLEANED_MAX) cleaned.clear();
  cleaned.set(key, out);
  return { ...out };
}
const CLEANED_MAX = 60_000;
const cleaned = new Map<string, { name: string; first: string } | { skip: NameSkip }>();
function cleanPersonNameNow(raw: string): { name: string; first: string } | { skip: NameSkip } {
  let s = raw.normalize("NFKC");
  // Emoji, flags, symbols and invisible characters (fancy letters already became plain ones above).
  s = s.replace(/[\p{Extended_Pictographic}\p{So}\p{Sm}\p{Sk}\p{Cc}\p{Cf}\u{1F1E6}-\u{1F1FF}⃣︎️]/gu, " ");
  // Bracketed notes (pronouns, nicknames, maiden names), an unclosed one to the end.
  s = s.replace(/\([^)]*\)?|\[[^\]]*\]?|\{[^}]*\}?/g, " ");
  // Nicknames in quotes. An apostrophe inside a name (O'Brien, D'Angelo) stays.
  s = s.replace(/["“”„«»][^"“”„«»]*["“”„«»]?/g, " ").replace(/(^|\s)['‘][^'‘’\s][^'‘’]*['’](?=\s|$)/g, "$1 ");
  // Everything after a comma or a separator is a credential, a title or a tagline.
  s = s.split(",")[0].split(/\s[-–—|/·•:]\s|[|•·]/)[0];
  if (!s.trim()) return { skip: "no name" };
  const caps = !/\p{Ll}/u.test(s);
  let ws = s
    .split(/\s+/)
    // Stray punctuation around a word goes (".Jane", "Doe;"). A dot after a word stays for now (an initial, "Jr.").
    .map((w) => w.replace(/^[^\p{L}]+/u, "").replace(/[^\p{L}.]+$/u, ""))
    .filter(Boolean);
  while (ws.length && HONORIFICS.has(key(ws[0]))) ws.shift();
  // A title or a tagline after the name ("Jane Doe Fractional CMO"): the name ends before it. "Jane Fractional CMO" has no surname left.
  const cut = ws.findIndex((w, i) => i >= 1 && (TITLE_WORDS.has(key(w)) || (TITLE_WORDS_THEN.has(key(w)) && i < ws.length - 1)));
  if (cut > 0) ws = ws.slice(0, cut);
  // A page's word after a whole name ("Jane Doe Growth Leader"): the name ends before it. One before the name refuses it below.
  const pageCut = ws.findIndex((w, i) => i >= 2 && NEVER_NAME.has(key(w)));
  if (pageCut > 0) ws = ws.slice(0, pageCut);
  // Credentials and suffixes at the end ("Jane Doe MBA", "Jane Doe Jr."). In an all-caps name they can't be told from a surname, so they stay.
  while (ws.length > 1 && (SUFFIXES.has(key(ws[ws.length - 1])) || (!caps && isCredential(ws[ws.length - 1])))) ws.pop();
  if (!ws.length) return { skip: "no name" };
  // A trailing dot on a last name written out ("Doe.").
  const lastW = ws[ws.length - 1];
  if (!isInitials(lastW) && letters(lastW) >= 2) ws[ws.length - 1] = lastW.replace(/\.+$/, "");
  // Written the usual way: an all-caps or all-lowercase word takes capitals. Name particles in the middle stay lower case ("Jan van der Berg").
  ws = ws.map((w, i) => {
    if (isInitials(w)) return w.toUpperCase();
    if (caps || (/^[\p{Lu}'’.-]+$/u.test(w) && letters(w) >= 3)) return titleCase(w);
    if (/^\p{Ll}[\p{Ll}'’.-]*$/u.test(w) && (i === 0 || i === ws.length - 1 || !PARTICLES.has(w))) return titleCase(w);
    return w;
  });
  if (ws.length < 2) return { skip: "one word" };
  if (!ws.every((w) => /^\p{L}[\p{L}'’.-]*$/u.test(w))) return { skip: "not a person's name" };
  const last = ws[ws.length - 1];
  if (isInitials(last) || letters(last) < 2) return { skip: "last name is only an initial" };
  const first = ws.slice(0, -1).find((w) => !isInitials(w) && letters(w) >= 2);
  if (!first) return { skip: "first name is only an initial" };
  const name = ws.join(" ");
  if (!PERSON_NAME_RE.test(name)) return { skip: "not a person's name" };
  // The shape of a name is not enough: "Welcome Read" and "Meet Our Team" came from a page (lib/nameWords.ts).
  if (neverAName(name)) return { skip: "a greeting or page words" };
  return { name, first };
}

/** Name words as they compare: no accents, case or punctuation, and no initials. */
function nameWords(n: string): string[] {
  return String(n ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^['-]+|['-]+$/g, ""))
    .filter((w) => w.replace(/[^a-z]/g, "").length >= 2);
}

/**
 * Two names are the same person when their first and last names match, without accents, case,
 * punctuation, middle names or initials: "Jane Q. Doe" and "jane doe" are, "Jane Doe" and "Jane
 * Dole" are not. Each needs a first and a last name.
 */
export function sameName(a: string, b: string): boolean {
  const x = nameWords(a);
  const y = nameWords(b);
  if (x.length < 2 || y.length < 2) return false;
  return x[0] === y[0] && x[x.length - 1] === y[y.length - 1];
}

/** A name as sameName compares it: "jane doe" (first and last name words), or "" when it has no first and last name. Two names are the same person when their keys match. */
export function nameKey(n: string): string {
  const w = nameWords(n);
  return w.length < 2 ? "" : `${w[0]} ${w[w.length - 1]}`;
}

/* ---------- the plain name: what a removal holds on to ---------- */

/** Said before a name only when it has its dot: without one it can be a first name ("Gen", "Col"). */
const DOTTED_TITLES = new Set("hon capt col gen lt maj sgt cmdr adm amb gov sen rep fr msgr ing dipl-ing med phil rer nat dame".split(" "));
/** Titles written out, and what a family says after a name: they can be names too, so only the loose reading drops them. */
const TITLES_OR_NAMES = new Set("dame captain colonel general lieutenant commander admiral ambassador governor senator judge father sister brother pastor rabbi coach chef".split(" "));
const AFTER_OR_NAMES = new Set("junior senior filho neto".split(" "));
/** Degrees CREDENTIALS doesn't hold: that list cleans the names Merlin keeps, and stays as it is. */
const MORE_DEGREES = new Set("dds dmd dvm vmd od dpt pharmd mbbs mbchb llb beng meng mdiv mtech btech bcom mcom mphil bphil dphil scd thd dmin mls mlis mpp mres aia faia frcs facs dpm ccim cpcu esquire".split(" "));
/** Degrees nobody has as a surname, whatever the case. "Mba", "Ma" and "Do" are surnames too. */
const NEVER_SURNAMES = new Set("phd md jd cpa cfa msc bsc llm llb mph msw rn pharmd dphil mphil emba pmp cissp".split(" "));
/** Two capitals that can be a surname in capitals ("Dana Renee MA"). With a small letter in it ("Ma") it is one. */
const SURNAMES_IN_CAPITALS = new Set(["ma", "do", "ba", "pe"]);
/** The first half of a degree written as two words ("Ph. D."). */
const HALF_DEGREE = new Set(["ph", "ed", "psy", "pharm", "sc", "th"]);

/** A word after a name that is a degree, a certificate or letters. `mixed`: the name has capitals and small letters, so capitals say something. */
function lettersAfter(w: string, mixed: boolean, loose: boolean): boolean {
  const k = key(w);
  const capitals = (w.match(/\p{Lu}/gu) ?? []).length;
  // "MBA/PhD", "MBA&CPA": each of them.
  if (/\p{L}/u.test(w) && !/\p{Script=Latin}/u.test(w)) return false;
  const parts = k.split(/[/&+]/).filter(Boolean);
  if (parts.length && parts.every((p) => CREDENTIALS.has(p) || MORE_DEGREES.has(p))) {
    if (/\p{L}\.\p{L}/u.test(w) || parts.every((p) => NEVER_SURNAMES.has(p))) return true;
    if (mixed && capitals >= 2 && !SURNAMES_IN_CAPITALS.has(k)) return true;
    // What may be a surname as well: "Mba" anywhere, "MA" in capitals, "ma" in a name typed all small.
    return loose && !(mixed && capitals === 1 && letters(w) === 2);
  }
  // Letters no list knows: three or more capitals and no vowel among them ("CFRM").
  return mixed && capitals >= 3 && capitals === letters(w) && !/[AEIOUY]/.test(w.normalize("NFD"));
}

/** The words before the name that say who they are ("Dr.", "Prof."): gone from the front. */
function untitled(words: string[], loose: boolean): string[] {
  const isTitle = (w: string) => {
    const k = key(w);
    // "Dame" is a first name too.
    return (HONORIFICS.has(k) && k !== "dame") || /^(?:professor|doctor|reverend)$/.test(k) || (w.endsWith(".") && DOTTED_TITLES.has(k)) || (loose && TITLES_OR_NAMES.has(k));
  };
  const from = words.findIndex((w) => !isTitle(w));
  return from < 0 ? [] : words.slice(from);
}
/** One word, or one with small words before it or "Jr." behind it: a last name and no first ("Bell", "van der Berg", "Bell Jr."). */
const lastNameAlone = (ws: string[]) => {
  const own = ws.filter((w) => !SUFFIXES.has(key(w)));
  return own.length > 0 && own.slice(0, -1).every((w) => PARTICLES.has(w));
};
const plainWords = (x: string) =>
  x
    .split(/[\s,]+/)
    .map((w) => w.replace(/^[^\p{L}\d]+|[^\p{L}\d.]+$/gu, ""))
    .filter(Boolean);

/**
 * A name's key (nameKey) without what stands around the name: a title before it ("Dr."), and after it degrees, letters,
 * "Jr.", "Sr.", "II", "III", a note in brackets, or anything past a comma. "Dr. Marcus Bell", "Marcus Bell, MBA",
 * "Marcus Bell Ph.D." and "Marcus Bell Jr." are all "marcus bell". "" when no first and last name is left ("Dr. Bell").
 *
 * A page changes these from one month to the next, so whoever asked to be taken off is known by this key. It only ever
 * hides a name. Whether two records are one person is sameName's to say: a father and a son share this key.
 *
 * Read twice: surely (what is a surname too stays: "Marcus Bell Mba"), and `loose` (it goes).
 */
export function plainNameKey(n: string, loose = false): string {
  const ws = plainNameWords(n, loose);
  return keyOfWords(ws);
}
/** First and last name of these words. A name in another script than a to z has no such key and is matched as it is written, all of it. */
const keyOfWords = (ws: string[]): string => {
  const said = ws.join(" ");
  return OTHER_SCRIPT.test(said) ? said.toLowerCase() : nameKey(said);
};
/** A letter of another script ("Марк", "佐藤"). "Ø" and "ł" are Latin. */
const OTHER_SCRIPT = /(?!\p{Script=Latin})\p{L}/u;
function plainNameWords(n: string, loose: boolean): string[] {
  const s = String(n ?? "")
    .slice(0, 200)
    .normalize("NFKC")
    // What nobody sees in the middle of a word (a soft hyphen), and an apostrophe a page curls.
    .replace(/\p{Cf}/gu, "")
    .replace(/[’‘ʼ`´]/g, "'")
    .replace(/\([^)]*\)?|\[[^\]]*\]?|\{[^}]*\}?/g, " ")
    .replace(/["“”„«»][^"“”„«»]*["“”„«»]?/g, " ")
    .replace(/\b(?:he|she|they)\s?\/\s?\w+/gi, " ")
    // The dot between the names of a name in another script is a space ("マーカス・ベル"), never the start of a note.
    .replace(/((?!\p{Script=Latin})\p{L}\p{M}*)[·・‧](?=\p{L})/gu, "$1 ")
    // "Dr.Marcus Bell": the space is missing.
    .replace(/^\s*((?:dr|mr|mrs|ms|mx|prof|rev)\.)(?=\p{L}\p{L})/iu, "$1 ");
  // A whole name before the first comma or separator: what follows is about them. A last name alone there comes first ("Bell, Marcus, MBA").
  const parts = s.split(/,|\s[-–—|/·•:]\s|[|•·]/).map((x) => untitled(plainWords(x), loose));
  const head = parts[0];
  const lastFirst = s.includes(",") && lastNameAlone(head) && parts[1]?.length && parts[1].some((w) => letters(w) >= 2 && !lettersAfter(w, true, true) && !SUFFIXES.has(key(w)));
  const ws = lastFirst ? [...parts[1], ...head] : keyOfWords(head) ? head : untitled(plainWords(s), loose);
  const mixed = /\p{Ll}/u.test(ws.join("")) && /\p{Lu}/u.test(ws.join(""));
  while (ws.length > 1) {
    const w = ws[ws.length - 1];
    const k = key(w);
    if (k === "d" && HALF_DEGREE.has(key(ws[ws.length - 2]))) ws.splice(-2);
    // An initial or a sign at the end says nothing (nameKey reads none), and hides what stands before it.
    else if ((letters(w) < 2 && !OTHER_SCRIPT.test(w)) || SUFFIXES.has(k) || k === "the" || /^\d+(?:st|nd|rd|th)$/i.test(w) || (loose && AFTER_OR_NAMES.has(k)) || lettersAfter(w, mixed, loose)) ws.pop();
    else break;
  }
  return ws;
}

const distinct = (xs: string[]) => [...new Set(xs.filter(Boolean))];
/**
 * A key no removal had before Dec 25, 2026, and nobody else's: the old "marcus mba" is any Marcus with an MBA and "dr bell"
 * any Dr. Bell, so a surname that is a degree too, and a name with nothing plain left, are kept with this sign.
 */
const alone = (k: string) => (k ? `${k} =` : "");
const isDegree = (w: string) => CREDENTIALS.has(w) || MORE_DEGREES.has(w);
const plainKept = (k: string) => (isDegree(k.slice(k.lastIndexOf(" ") + 1)) ? alone(k) : k);
/** Every word of the name by the sure reading: "marcus bell mba" typed all small, where Mba may be the surname. Never Marcus Mba. */
const allWords = (n: string) => {
  const said = plainNameWords(n, false).join(" ");
  return OTHER_SCRIPT.test(said) ? said.toLowerCase() : nameWords(said).join(" ");
};
const KEYS_KEPT = 60_000;
const keysOf = new Map<string, readonly string[]>();
/**
 * Every key a name is looked up under when Merlin asks "did they ask to be taken off?" and only leaves a name unsaid: as
 * it is written (how all removals were kept before Dec 25, 2026), and plain, by both readings. An old mark typed with a
 * degree or a title fits somebody else too, so nothing of a person goes for good by these: that is ownKeys'.
 * Kept by spelling: every name on a page is asked.
 */
export function nameKeys(n: string): readonly string[] {
  const hit = keysOf.get(n);
  if (hit) return hit;
  const out = distinct([nameKey(n), plainNameKey(n), plainNameKey(n, true), ...ownKeys(n)]);
  if (keysOf.size >= KEYS_KEPT) keysOf.clear();
  keysOf.set(n, out);
  return out;
}
/** The keys a removal is kept under: the plain name, by both readings where they differ. As it is written when nothing plain is left ("Dr. Bell"). */
export function removalKeys(n: string): string[] {
  const [sure, loose] = [plainNameKey(n), plainNameKey(n, true)];
  if (!sure) return distinct([loose ? plainKept(loose) : alone(nameKey(n))]);
  return sure === loose || !loose ? [plainKept(sure)] : distinct([alone(allWords(n)), plainKept(loose)]);
}
/** The keys that are this person's alone: what a removal of their own name is kept under, never one another person's degree or title fits. */
export function ownKeys(n: string): readonly string[] {
  const hit = ownKeysOf.get(n);
  if (hit) return hit;
  const out = distinct([...removalKeys(n), alone(plainNameKey(n) && allWords(n))]);
  if (ownKeysOf.size >= KEYS_KEPT) ownKeysOf.clear();
  ownKeysOf.set(n, out);
  return out;
}
/** Kept by spelling: a graph asks it of everyone at a company with someone in California. */
const ownKeysOf = new Map<string, readonly string[]>();
/** The one person a name on file is, whatever stands around it: "Marcus Bell MBA" and "MARCUS BELL" are one. */
export const plainPerson = (n: string): string => plainNameKey(n, true) || plainNameKey(n) || nameKey(n);
/** The name is its first and last word and no more ("Marcus Ma"): an old removal's mark for it says all of it. */
export const isAllOfKey = (n: string): boolean => nameWords(n).length === 2;
/** Whether a removal asked for under one name takes off another: "Marcus Bell, MBA" takes off "Dr. Marcus Bell", and never "Marcus Green, MBA". */
export function removalCovers(asked: string, onFile: string): boolean {
  const keys = ownKeys(onFile);
  return removalKeys(asked).some((k) => keys.includes(k));
}

/** The names in a text that may not be printed: any run of two to four capitalized words that `off` says yes to. */
export function namesOff(text: string, off: (name: string) => boolean): string[] {
  const gone = new Set<string>();
  for (const run of text.matchAll(/\p{Lu}[\p{L}\p{M}'’.-]*(?:[ \t]+\p{Lu}[\p{L}\p{M}'’.-]*)+/gu)) {
    const ws = run[0].split(/[ \t]+/).slice(0, 40);
    for (let i = 0; i < ws.length; i++)
      for (let n = Math.min(4, ws.length - i); n > 1; n--) {
        const name = ws.slice(i, i + n).join(" ").replace(/['’]s$|[.'’-]+$/u, "");
        if (off(name)) gone.add(name);
      }
  }
  return [...gone];
}

/** Who said something ("Renee Oduya, COO"), as it may be printed: the title only ("The COO") when their name may not be, or nothing. */
export function whoOut(by: string, off: (name: string) => boolean): string {
  const [name, ...rest] = by.split(",");
  if (!off(name.trim())) return by;
  const title = rest.join(",").trim();
  return title ? `The ${title.replace(/^the\s+/i, "")}` : "";
}

/** Text with those names taken out, and the first name alone of each of them and of `known` (names already found to be off): "someone there". `whole`: the whole names only. */
export function withoutNames(text: string, off: (name: string) => boolean, known: readonly string[] = [], whole = false): string {
  const gone = new Set([...known.map((n) => n.trim()).filter(Boolean), ...namesOff(text, off)]);
  if (!gone.size) return text;
  const all = [...gone, ...(whole ? [] : [...gone]).map(firstNameOf).filter((n) => n.length > 1)].sort((a, b) => b.length - a.length);
  const any = all.map((n) => n.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+")).join("|");
  return text.replace(new RegExp(`(?<![\\p{L}\\p{M}])(?:${any})(?![\\p{L}\\p{M}])`, "gu"), (_m, at: number) => (/(^|[.!?]\s+)$/.test(text.slice(0, at)) ? "Someone there" : "someone there"));
}

/** The first name of a stored name, for a greeting ("Hi Jane"). */
export function firstNameOf(name: string): string {
  const ws = String(name ?? "").trim().split(/\s+/);
  return ws.find((w) => !isInitials(w) && letters(w) >= 2) ?? ws[0] ?? "";
}
