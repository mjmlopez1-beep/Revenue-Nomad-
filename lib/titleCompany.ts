/**
 * Whether a title names a company other than the one the person is on file at (live audit, Dec 2026: someone at an
 * acquired company, "CEO and co-founder, <other company>", was offered as who to approach at the parent). Such a person
 * leads the other company, so they are never this company's leader.
 *
 *   namesOtherCompany(title, company)   true for "CEO at Other Co", "Founder of Other Co", "CEO and co-founder, Other Co"
 *                                       and "VP Sales, Other Co Inc"; false for the same company however it is written,
 *                                       and for a region, a division, a function or a degree after the comma.
 *
 * Careful by design: a tail it cannot place counts as another company only after a title of the top of a company (a CEO,
 * a founder, an owner), where a division is rare. After any other title it takes "at", or a tail written as a
 * company ("Inc", "LLC", ".com"). With no company name to compare with, nothing is another company. Pure, no imports.
 */

/** Words after a title that are not a company: other titles, functions, regions, divisions and degrees. */
const NOT_COMPANY = new Set(
  (
    // Titles.
    "ceo coo cfo cro cmo cto cpo cio cco chro clo cso ciso cgo cbo ea chief executive officer operating financial revenue marketing technology technical product people information security legal commercial customer strategy growth " +
    "president vice vp svp evp avp senior junior founder founders cofounder co founding owner co-owner partner managing general manager director head lead leader chair chairman chairwoman chairperson chairs board member trustee principal " +
    "interim acting fractional advisor adviser counsel secretary treasurer controller publisher editor creator inventor architect engineer scientist staff assistant associate deputy emeritus " +
    // Functions and divisions.
    "sales gtm go-to-market market markets operations ops finance accounting hr human resources talent engineering software design data analytics research development r&d it ai ml cloud platform platforms products services solutions success support experience " +
    "enablement partnerships partners alliances channel channels business unit division group brand communications corporate enterprise commercial consumer retail wholesale healthcare health education media digital ecommerce e-commerce industrial energy water aerospace defense automotive manufacturing construction logistics insurance banking payments lending biotech pharma pharmaceuticals chemicals materials food beverage agriculture hospitality travel gaming sports entertainment telecom networks systems instruments devices apparel fashion beauty home lab labs studio studios foundation public private sector government federal state local smb mid-market midmarket strategic special projects programs portfolio " +
    // Regions.
    "north south east west northeast northwest southeast southwest central america americas us usa u.s u.s.a united states canada mexico latam latin emea apac anz asia pacific europe european uk u.k kingdom ireland germany france spain italy nordics benelux dach middle africa india china japan korea singapore australia zealand brazil israel new york jersey hampshire mexico california texas florida illinois pennsylvania ohio georgia carolina dakota michigan virginia washington arizona massachusetts tennessee indiana missouri maryland wisconsin colorado minnesota alabama louisiana kentucky oregon oklahoma connecticut utah iowa nevada arkansas mississippi kansas nebraska idaho hawaii maine montana delaware vermont wyoming alaska rhode island dallas houston austin chicago boston atlanta denver seattle miami phoenix san los angeles francisco diego antonio jose philadelphia london toronto paris berlin dubai hong kong bay area city county ontario quebec global international worldwide regional region territory national " +
    // Degrees and letters.
    "phd ph.d md m.d mba jd j.d cpa cfa esq pe msc ms ma bsc ba rn jr sr ii iii he him his she her hers they them " +
    // Joining words.
    "and of the for at in to our a an & with"
  ).split(/\s+/),
);

const LEGAL_TAIL = /(?:\b(?:inc|incorporated|llc|ltd|limited|corp|corporation|gmbh|plc|llp)\b\.?|\.(?:com|io|ai|co|net|org|app|dev|tech))\s*\)?$/i;
/** Kinds of organization a title names after a bar: "CXO | Marketing Collective" is someone else's, not a department. */
const OUTFIT = /\S\s+(?:collective|agency|consultancy|consulting|associates|ventures|university|college|institute)$/i;
/** A job of its own beside the first ("CEO | Chief Strategy Officer, Parent Group"): a company after it says where that one is. */
const SECOND_HAT = /^(?:global |group |interim |acting )?(?:chief\s+(?!executive)[\p{L}& ]+officer|c[fmorti]o|(?:senior |executive )?vice president|[se]?vp|head of|director of|board member|chair\w*|advis[oe]r)\b/iu;
/** An older post they held elsewhere is not a claim about today ("CEO, previously VP at Other Co"). */
const PAST = /\b(?:former(?:ly)?|ex|previously|past|prior|retired)\b/i;
/** Titles nobody holds of a division: what follows one is a company's name. A president or a managing director may lead a division ("President, Aerospace"). */
const TOP = /\b(?:ceo|chief executive|founder|co-?founder|cofounder|owner)\b/i;

const words = (s: string) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']s\b/gi, "")
    .split(/[^\p{L}\p{N}&.+-]+/u)
    .map((w) => w.replace(/^[.+-]+|[.+-]+$/g, ""))
    .filter(Boolean);
const LEGAL_WORDS = new Set("inc incorporated llc ltd limited corp corporation gmbh plc llp company co the group holdings labs technologies technology software systems solutions".split(" "));
/** A company's name as it compares: its words run together, without "Inc", "the" and the like, or a domain's ending. */
const core = (s: string) => {
  const w = words(s.replace(/^https?:\/\/(?:www\.)?/i, "").replace(/\.(?:com|io|ai|co|net|org|app|dev|tech)\b/gi, "")).map((x) => x.toLowerCase());
  const kept = w.filter((x) => !LEGAL_WORDS.has(x));
  return (kept.length ? kept : w).join("").replace(/[^\p{L}\p{N}]/gu, "");
};
/** The same company: one name holds the other from its start ("Acme" and "Acme Robotics, Inc."), or its initials ("AR"). */
export function sameCompanyName(a: string, company: string): boolean {
  const [x, y] = [core(a), core(company)];
  if (!x || !y) return true;
  if (x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)))) return true;
  const initials = words(company).map((w) => w[0]).join("").toLowerCase();
  return initials.length >= 2 && x === initials;
}
/** The words read as a company's name: starts with a capital (or is a domain), and holds a word that is no title, function, region or degree. */
export const readsAsCompany = (s: string): boolean => {
  const w = words(s);
  if (!w.length || w.length > 7) return false;
  if (LEGAL_TAIL.test(s.trim())) return true;
  if (!/^\p{Lu}|^\p{N}/u.test(w[0])) return /^\p{Ll}+\p{Lu}/u.test(w[0]);
  const known = (x: string) => NOT_COMPANY.has(x) || x.split(/[-.&]/).every((p) => !p || NOT_COMPANY.has(p));
  return w.some((x) => /^[\p{Lu}\p{N}]/u.test(x) && !known(x.toLowerCase()));
};

/**
 * A chair at a school after the job itself, with the school where it is named ("Chief Technology Officer, Assistant Clinical
 * Professor", "CFO, Adjunct Professor at Norwood University"): a second job, which says nothing of where the first one is.
 * Only that and nothing more: ranks before it, "of", "in" or "at" something or a school after it, and then the end or the
 * next part. With any other job or name in it ("CFO, Professor and CEO of Larkfield Energy", "Founder, Professor Plum Games")
 * the words stay, and say where the person leads.
 */
const NO_JOB = String.raw`(?:(?!\b(?:c[a-z]{1,2}o|chief|(?:co-?)?founder|owner|(?:vice[\s-])?president|[se]?vp|partner|director|head|chair\w*|principal|manager|officer)\b|\s[-–—]\s)[^,;|()@])`;
export const AT_SCHOOL = new RegExp(
  String.raw`\s*[,;|]\s*(?:(?:adjunct|assistant|associate|clinical|visiting|research|affiliate|honorary|distinguished|senior|teaching)\s+)*(?:professor|lecturer)(?:\s+(?:of|in|at)\s${NO_JOB}+)?` +
    String.raw`(?:,\s*${NO_JOB}*\b(?:university|college|school|institute)(?:\s+(?:of|for|at|in)\s${NO_JOB}+)?)?(?<!\s)(?=\s*(?:[,;|]|$))`,
  "i",
);

/** The company a title names, when it names one that is not `company`; else null. */
export function otherCompanyIn(title: string | null | undefined, company: string | null | undefined): string | null {
  const t = String(title ?? "").replace(/\s+/g, " ").trim().replace(AT_SCHOOL, "");
  if (!t || !String(company ?? "").trim() || PAST.test(t)) return null;
  const other = (s: string | undefined) => {
    const v = (s ?? "").replace(/^[\s(]+|[\s).]+$/g, "").trim();
    return v && readsAsCompany(v) && !sameCompanyName(v, company!) ? v : null;
  };
  // "CEO at Other Co", "VP Sales @ Other Co", "CEO (Other Co)".
  const at = /(?:\s(?:at|with)\s+|\s*@\s*)([^,;|()]+)/i.exec(t);
  if (at) {
    const o = other(at[1]);
    if (o) return o;
  }
  // "Founder of Other Co", "CEO of Other Co", "President of Other Co".
  const of = /(?<!vice[\s-])\b(?:ceo|chief executive(?: officer)?|founder|cofounder|owner|president|managing director|managing partner)\s+(?:of|for)\s+([^,;|()]+)/i.exec(t);
  if (of) {
    const o = other(of[1]);
    if (o) return o;
  }
  if (!TOP.test(t)) {
    // Any other title: only a tail written as a company ("VP Sales, Other Co Inc").
    const tail = /[,|(]\s*([^,|()]+(?:,\s*(?:inc|llc|ltd)\.?)?)\)?$/i.exec(t)?.[1];
    if (tail && LEGAL_TAIL.test(tail.trim())) return other(tail);
    // After a bar, a kind of organization too. After a comma it may be their own department ("Director, Executive Institute").
    const bar = /\s\|\s*([^|]+)$/.exec(t)?.[1]?.trim();
    return bar && OUTFIT.test(bar) ? other(bar) : null;
  }
  // "CEO and co-founder, Other Co", "CEO | Other Co", "CEO - Other Co", "CEO, Other Co, an Acme company".
  for (const part of t.split(/\s*[,;|()]\s*|\s+[-–—·:]\s+/).slice(1)) {
    if (/^(?:an?|part of|now part of)\s/i.test(part)) continue;
    if (SECOND_HAT.test(part)) break;
    const o = other(part);
    if (o) return o;
  }
  // "Other Co CEO", "Other Co Founder & CEO".
  const lead = /^((?:\p{Lu}[\p{L}\p{N}.&'’-]*\s+){1,4}?)(?:co-?founder|founder|ceo|chief executive)\b/iu.exec(t)?.[1];
  return lead ? other(lead) : null;
}
/** The title names a company that is not the one they are on file at: they lead that one, not this one. */
export const namesOtherCompany = (title: string | null | undefined, company: string | null | undefined): boolean => otherCompanyIn(title, company) !== null;
