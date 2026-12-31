/**
 * Names that are likely one person's: "Bob" and "Robert", "Søren" and "Soren", "Kaya Holt" and "Kaya Holt-Mercer", or an
 * address that spells a name when the contact has none. Used only to ask the member "Is this your contact?" (lib/paths/same.ts),
 * never to match anyone: a likely name proves nothing. Pure.
 */

const LETTERS: Record<string, string> = { ø: "o", ł: "l", đ: "d", ð: "d", þ: "th", ß: "ss", æ: "ae", œ: "oe", ı: "i", ħ: "h", ŧ: "t" };
/** Letters no accent rule folds ("ø", "ł", "ß"), as plain ones. */
export const foldLetters = (v: string): string => v.replace(/[øłđðþßæœıħŧ]/g, (c) => LETTERS[c]);

/** Short names and the full ones they stand for, each group one person's first name. */
const GROUPS = [
  "robert bob rob bobby robbie bert", "william will bill billy liam willy", "richard rich rick dick ricky", "james jim jimmy jamie", "john jack johnny jon", "jonathan jon jonny", "michael mike mick mickey",
  "joseph joe joey", "thomas tom tommy", "charles charlie chuck chas", "daniel dan danny", "matthew matt", "anthony tony", "andrew andy drew", "david dave davey", "edward ed eddie ted ned", "edwin ed", "theodore ted theo teddy",
  "christopher chris topher", "christina chris christy tina", "christine chris christy", "steven stephen steve", "kenneth ken kenny", "gregory greg", "ronald ron ronnie", "donald don donnie", "timothy tim", "jeffrey jeff geoffrey geoff",
  "lawrence larry laurence", "gerald gerry jerry", "gerard gerry", "jeremy jerry jeremiah", "raymond ray", "samuel sam sammy", "samantha sam", "benjamin ben benny", "nicholas nick nicolas nico", "alexander alex al sasha xander", "alexandra alex sandra sasha lexi", "alexis alex lexi",
  "albert al bert", "alan al allan allen", "alfred al fred", "frederick fred freddie", "frank francis franklin", "francesca fran", "frances fran", "patrick pat paddy", "patricia pat patty trish tricia", "peter pete", "philip phil phillip", "vincent vince vinny", "walter walt", "leonard len leo lenny",
  "leonardo leo", "zachary zach zack", "joshua josh", "jacob jake", "nathan nate nathaniel", "douglas doug", "dennis denny", "eugene gene", "harold harry hal", "henry hank harry", "russell russ", "stanley stan", "martin marty", "maxwell max maximilian", "gabriel gabe", "abraham abe", "isaac ike", "victor vic", "victoria vicky tori", "mitchell mitch", "bradley brad", "bradford brad", "clifford cliff", "curtis curt", "kurtis kurt", "randall randy", "randolph randy", "terrence terry terence", "theresa terry tess teresa",
  "elizabeth liz beth betsy betty eliza lizzie libby", "katherine kate kathy katie kat catherine cathy kathryn katharine", "margaret maggie meg peggy marge greta", "jennifer jen jenny", "jessica jess", "rebecca becky becca", "susan sue suzanne susie", "deborah deb debbie debra", "barbara barb", "pamela pam", "cynthia cindy", "sandra sandy", "judith judy", "kimberly kim", "stephanie steph", "melissa mel missy", "melanie mel", "michelle shelly", "natalie nat", "natasha tasha", "nicole nikki nicky", "angela angie", "amanda mandy", "abigail abby", "allison ally alison", "caroline carrie", "carolyn carol", "charlotte charlie lottie", "dorothy dot dottie", "eleanor ellie nell", "emily em", "gabrielle gabby", "gwendolyn gwen", "isabella bella izzy", "jacqueline jackie", "josephine josie jo", "joanna jo", "madeline maddie", "marianne mary", "olivia liv", "penelope penny", "rachel rach", "roberta bobbie", "valerie val", "veronica ronnie", "virginia ginny", "vivian viv", "wendy gwendolyn",
];
const FIRSTS = new Map<string, string[]>();
GROUPS.forEach((g, i) => { for (const n of g.split(" ")) FIRSTS.set(n, [...(FIRSTS.get(n) ?? []), `#${i}`]); });

const words = (v: string) => foldLetters(v.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()).split(/[^a-z]+/).filter(Boolean);
/** The words of a surname as written: "Holt-Mercer" is two names, "Holt". */
function parts(name: string): { first: string; lasts: string[] } | null {
  const raw = name.trim().split(/\s+/);
  const w = words(name);
  if (raw.length < 2 || w.length < 2 || w[0].length < 2) return null;
  const lasts = [...new Set([w[w.length - 1], ...words(raw[raw.length - 1])])].filter((x) => x.length > 1);
  return lasts.length ? { first: w[0], lasts } : null;
}
/** Whether a word is a first name with a short form, or the short form. */
export const shortNames = { has: (word: string): boolean => FIRSTS.has(word) };
/** What a name can be looked up by: two names that share one of these are likely one person's. */
export function likelyKeys(name: string | null | undefined): string[] {
  const p = parts(String(name ?? ""));
  if (!p) return [];
  return [p.first, ...(FIRSTS.get(p.first) ?? [])].flatMap((f) => p.lasts.map((l) => `${f} ${l}`));
}
/** The name an address spells, when it plainly spells one: "xena.pell@acme.example" is "xena pell". Null for anything else. */
export function nameInAddress(email: string | null | undefined): string | null {
  const m = /^([a-z]{2,})[._-]([a-z]{2,})@/i.exec(String(email ?? "").trim());
  return m ? `${m[1]} ${m[2]}`.toLowerCase() : null;
}

/** Addresses shared by a team or a system, however a person's name looks: never read as someone's name. */
const SHARED = /^(info|hello|hi|hey|team|sales|support|help|admin|office|contact|billing|accounts?|finance|hr|people|jobs|careers|talent|recruiting|press|media|events?|marketing|legal|security|ops|operations|service|services|customer|success|partners?|partnerships|no|reply|do|not|noreply|calendar|invites?|meet|meetings?|bookings?|scheduling|the|my|web|mail|dev|test)$/;
/** The full name an address spells, as a name: "xena.pell@acme.example" is "Xena Pell". Null for anything less plain, or a team's address. */
export function spelledName(email: string | null | undefined): string | null {
  const n = nameInAddress(email);
  if (!n || n.split(" ").some((w) => SHARED.test(w))) return null;
  return n.split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}
/**
 * At one company: someone with a first name only, or an address with none, reads like this person there ("Xena", "xena@",
 * "xpell@", "xenap@"). Only to ask.
 */
export function readsLike(person: { name?: string | null; email?: string | null }, full: string): boolean {
  const p = parts(full);
  if (!p) return false;
  const firsts = [p.first, ...(FIRSTS.get(p.first) ?? [])];
  const isFirst = (w: string) => firsts.includes(w) || (FIRSTS.get(w) ?? []).some((x) => firsts.includes(x));
  const named = words(person.name ?? "");
  if (named.length) return named.length === 1 && isFirst(named[0]);
  const local = words(String(person.email ?? "").split("@")[0]).join("");
  if (local.length < 2 || SHARED.test(local)) return false;
  return isFirst(local) || p.lasts.some((l) => [l, p.first + l, p.first[0] + l, p.first + l[0]].includes(local));
}
