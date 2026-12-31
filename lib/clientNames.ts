/**
 * What a client's typed name may put on the list of companies everyone sees (lib/table.ts nameCompanies). A member's own Money takes
 * any name. The shared list takes no name without a letter, no start of a web address, no "Client 1", and never a person's name: for
 * those it waits for the website, and takes the name the website gives. Pure.
 */
import { hostOf, nameFromHost } from "./companyDirectory";
import { foldLetters, shortNames } from "./likelyName";

/** First names people here have, beside the ones with a short form (lib/likelyName.ts). One that is as often a company's first word (Grant, Morgan, Chase) is left out. */
const FIRST = new Set(
  (
    "aaron abby abigail adam adrian aisha alberto alejandro alice alicia alina alison allison alyssa amanda amber amelia amir amit amy ana anders andrea andreas andres angela angelica anil anita anja ann anna anne annette antoine antonio anya ariana arjun arun ashley audrey ava ayesha barbara beatriz " +
    "bernard beth bianca brad bradley brandon brenda brendan brent brett brian bridget bruce bruno bryan caitlin camila camille carl carla carlos carmen carol carolina caroline carolyn cecilia cesar charlotte chen chloe cindy claire clara claudia colin connor corey courtney craig cristina curtis cynthia dale damien dana " +
    "danielle daria darren deepak denise derek devon diana diane diego dimitri dmitri dominic donna doris dylan earl eduardo eileen elaine elena eli elias ella ellen emil emily emma eric erica erik erika erin ernest esther ethan eva evan eve evelyn fatima felipe felix fernando fiona gail garrett gary gavin george georgia gina giovanni giulia glenn " +
    "gloria gordon graham gretchen guillermo hannah hans harvey hassan heather heidi helen helena hugo ian ibrahim imran ingrid irene isaac isabel isabella ivan jackie jackson jan jane janet janice jared jasmine jason javier jay jean jenna jerome jesse jill jing joan joanna joanne jocelyn jodi joel johan jordan jorge jose joyce juan judith judy julia " +
    "julian julie justin kara karen karl katrina kay kayla keith kelly kelsey kendra kevin kim kimberly kirsten krista kristen kristin kurt kyle lara lars laura lauren leah leila lena leslie lily linda lindsay lindsey lisa lloyd lois lorenzo loretta lori louise lucas lucia lucy luis luisa luke lydia lynn mahmoud malcolm manuel marcia marco marcus " +
    "maria marie marina mario marion marissa mark marlene marta martha mary mateo maureen megan melanie melissa mercedes meredith miguel miranda miriam mohamed mohammed molly monica monique muhammad nadia nancy naomi natalia natalie natasha neil nicole nina noah nora norma olga oliver olivia omar oscar pablo pamela paola paul paula pauline pedro phyllis " +
    "priya rachel rafael raj rajesh ralph ramon randy raul ravi rebekah regina renata rene renee ricardo riley rita roberto robin rodrigo roger rohan rosa rosemary ross roy ruben ruth ryan sabrina sanjay santiago sara sarah scott sean sebastian sergei sergio seth shane shannon sharon shawn sheila shirley sofia sonia sonya sophia sophie stacey stacy " +
    "stefan stella stuart sunil suresh sylvia tamara tanya tara teresa thea theresa tiffany todd tracey tracy travis trevor troy tyler valentina valerie vanessa vera veronica victor victoria vijay virginia vivian vladimir walter wanda warren wayne wei wendy wesley whitney xavier yasmin yolanda yusuf yuki yvonne zoe"
  ).split(" "),
);
/** A word a company has in its name and a person does not. */
const FIRM =
  /^(?:labs?|health|care|healthcare|dental|medical|clinic|pharma|bio|biotech|software|systems?|tech|technolog(?:y|ies)|data|digital|media|cloud|ai|io|app|apps|energy|solar|power|foods?|farms?|kitchen|coffee|bakery|brewing|wines?|freight|logistics|transport|motors?|auto|air|marine|foundry|steel|works?|manufacturing|industries|industrial|supply|tools?|build(?:ers|ing)?|construction|design|studios?|creative|agency|marketing|advertising|consult(?:ing|ants?)|advis(?:ory|ors?)|partners?|associates|brothers|bros|sons|family|group|holdings?|ventures?|capital|financial|finance|bank|insurance|wealth|invest(?:ments?|ors)?|realty|properties|homes?|hotels?|travel|tours?|school|academy|university|college|institute|foundation|fund|trust|church|center|centre|law|legal|services?|solutions?|network|security|sports?|fitness|beauty|fashion|jewelry|toys|games|pets?|books?|press|music|store|stores|shop|market|co|company|corp|corporation|inc|incorporated|llc|llp|ltd|limited|plc|gmbh|sa|bv|ag|pllc|and|of|the|for)$/;
const TITLE = /^(?:dr|mr|mrs|ms|mx|miss|prof|rev|sir)\.?\s+/i;
const PARTICLE = /^(?:de|da|del|della|di|dos|das|la|le|van|von|der|den|ter|bin|al|el|st)$/;

/** Whether a typed name reads like a person: a first name alone, or with one to three words of letters after it that no company has. Only to ask for the website. */
export function looksLikePerson(raw: string): boolean {
  const name = String(raw ?? "").trim().replace(TITLE, "").replace(/,.*$/, "").trim();
  if (!/^[\p{L}\p{M}'\u2019. -]+$/u.test(name)) return false;
  const words = foldLetters(name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()).split(/\s+/).map((w) => w.replace(/\.$/, "")).filter(Boolean);
  if (!words.length || words.filter((w) => !PARTICLE.test(w)).length > 4) return false;
  const first = words[0].split("-")[0];
  return (FIRST.has(first) || shortNames.has(first)) && !words.some((w) => FIRM.test(w));
}

/** The start of a web address with nothing after it, and words for a place rather than a company. */
const NO_NAME = /^(?:https?|www|web\s?site|web\s?page|home\s?page|url|link|linked\s?in|linkedin\.com)$/;
/** "Client 1", "client #12", "Customer B". */
const NUMBERED = /^(?:clients?|customers?)\s*(?:#|no\.?|number)?\s*(?:\d+|[a-z])$/;
const refused = (name: string): boolean => {
  const n = name.trim().toLowerCase();
  if (!/\p{L}/u.test(n)) return true;
  const bare = n.replace(/^https?:?\/*/, "").replace(/^www\.?/, "").replace(/[\s/:.]+$/, "");
  return !bare || NO_NAME.test(bare) || NUMBERED.test(n);
};
/** Pages about a person or a company on somebody else's website: they name nobody. */
const NOT_THEIRS = /(?:^|\.)(?:linkedin|facebook|instagram|twitter|x|google|youtube|tiktok)\.com$/;
/** "harrowmill.co.uk" is Harrowmill, not Co. */
const hostName = (host: string) => nameFromHost(host.replace(/\.(?:co|com|org|net|ac|gov)(\.[a-z]{2})$/, "$1"));

/** What an add says went on the shared list: the name typed, or the website's when the typed one can't go there. */
export const listedName = (name: string, site: string | null | undefined): string => sharedName(name, site) ?? name;

/** The name for the shared list, or null: it stays the member's own until its website is known. */
export function sharedName(name: string, site: string | null | undefined): string | null {
  if (!refused(name) && !looksLikePerson(name)) return name;
  const host = site ? hostOf(site) : null;
  if (!host || NOT_THEIRS.test(host)) return null;
  const by = hostName(host);
  return refused(by) ? null : by;
}
