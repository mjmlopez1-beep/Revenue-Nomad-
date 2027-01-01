/**
 * Words that are never a person's name: greetings and the words of a web page or a profile
 * heading ("Welcome Read", "Meet Our Team", "Learn More", "Contact Sales"). A name that holds one
 * came from a page, not from a person. Pure, no imports, so lib/personName.ts, lib/tableFields.ts,
 * lib/leaders/extract.ts and the seed scripts can all read it.
 *
 *  - NEVER_NAME: never a word of a name, wherever it stands.
 *  - NEVER_FIRST: page words that are also surnames (Read, More, Page, Story, Head, Lead, Home,
 *    Press): never a first name, but "Ashley Read" or "Larry Page" is a person.
 *
 * The leaders reader (lib/leaders/extract.ts NAME_STOP) reads a team page, where any of these is a
 * heading, so it refuses both lists anywhere in a name.
 */

/** Greetings and the words around a name on a page, a profile or a team section. */
export const NEVER_NAME: ReadonlySet<string> = new Set(
  (
    // Greetings.
    "welcome hello hi hey greetings thanks thank congratulations congrats " +
    // A page's words around a name.
    "meet about team our ours your yours the learn view contact click here join login signup subscribe menu search privacy policy terms cookies overview mission values careers blog news email bio profile " +
    // A company's words, never a person's.
    "company inc llc ltd corp services solutions global group agency " +
    // Titles and functions (a name ends before them: lib/personName.ts TITLE_WORDS).
    "sales marketing growth revenue operations finance product customer success leadership management executive executives officer director manager president vp svp evp founder cofounder co-founder partners advisors staff people"
  ).split(/\s+/),
);

/** Page words that are also surnames: never the first word of a name. */
export const NEVER_FIRST: ReadonlySet<string> = new Set("read more page story head lead home press board chief leader vice dear partner advisor".split(/\s+/));

/**
 * Words above that are real names too, in the one place they are read as one:
 *  - Success, Welcome and Meet are first names ("Success Okafor", "Welcome Msomi", "Meet Patel"). Success opens a name before
 *    any word that is not a page's; the other two only before a surname from where they are given, since "Meet Sarah" and
 *    "Welcome Read" are headings.
 *  - Sales and Hey are surnames ("Nathan Sales"), unless the words before them are a company's ("Contact Sales", "Regional Sales").
 */
const GREETING_FIRST: ReadonlySet<string> = new Set(["meet", "welcome"]);
const GIVEN_THERE: ReadonlySet<string> = new Set(
  (
    "patel shah mehta desai joshi trivedi soni parekh parikh modi gandhi vyas bhatt chauhan kumar singh sharma gupta agarwal jain thakkar panchal prajapati solanki parmar rathod dave pandya raval gajjar mistry kothari doshi sheth amin " +
    "msomi dlamini nkosi ndlovu khumalo mthembu zulu sithole mokoena mahlangu ngcobo cele zungu gumede moyo ncube dube sibanda nyathi phiri banda mwale tembo okafor okonkwo adeyemi eze obi nwosu mensah boateng owusu"
  ).split(/\s+/),
);
const ALSO_LAST: ReadonlySet<string> = new Set(["sales", "hey"]);
/** Words that say which sales team, never a first name. */
const WHICH_TEAM: ReadonlySet<string> = new Set("contact talk ask call email chat enterprise regional inside outside field channel direct national corporate commercial technical strategic federal retail wholesale partner business account key head lead pre post total net gross annual quarterly monthly new b2b b2c smb midmarket saas software media digital online event ticket advertising ad the our your with and for to of".split(/\s+/));
const PAGE_AFTER: ReadonlySet<string> = new Set("story stories team teams plan plans center centre manager managers guide guides metrics rate rates path paths kit hub criteria tips coach stage stages factor factors".split(/\s+/));
/** The words an accent makes a different word ("Thế" is a name, "the" is not), by position. */
const accented = (name: string) =>
  String(name ?? "")
    .normalize("NFKD")
    .split(/\s+/)
    .filter((w) => /\p{L}/u.test(w))
    .map((w) => /[\u0300-\u036f]/.test(w));

/** A name's words as they compare: lower case, no accents or punctuation around them. */
export const nameWordsOf = (name: string): string[] =>
  String(name ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""))
    .filter(Boolean);

/**
 * The never-a-name word a name holds ("welcome" in "Welcome Read"), else null: a word of
 * NEVER_NAME anywhere, or a word of NEVER_FIRST first.
 */
export function neverNameWord(name: string): string | null {
  const ws = nameWordsOf(name);
  const own = accented(name);
  const sure = own.length === ws.length;
  for (const [i, w] of ws.entries()) {
    // These are English words: one written with an accent is another word ("Nguyễn Thế Anh").
    if (!NEVER_NAME.has(w) || (sure && own[i])) continue;
    const rest = ws.slice(1);
    if (i === 0 && ws.length > 1) {
      if (GREETING_FIRST.has(w) && ws.length <= 3 && GIVEN_THERE.has(ws[ws.length - 1])) continue;
      if (w === "success" && !rest.some((x) => NEVER_NAME.has(x) || NEVER_FIRST.has(x) || PAGE_AFTER.has(x))) continue;
    }
    if (i > 0 && i === ws.length - 1 && ALSO_LAST.has(w) && !ws.slice(0, -1).some((x) => NEVER_NAME.has(x) || WHICH_TEAM.has(x))) continue;
    return w;
  }
  if (ws.length && NEVER_FIRST.has(ws[0])) return ws[0];
  return null;
}

/** True when the text reads as a greeting or a page's words, not a person's name ("Welcome Read", "Meet Our Team"). */
export const neverAName = (name: string): boolean => neverNameWord(name) !== null;

/** What a member is told when the name they typed holds one of these words. */
export const NEVER_NAME_REFUSED = "That reads like a greeting or a page heading, not a person's name. Use their first and last name, like Jane Smith.";
