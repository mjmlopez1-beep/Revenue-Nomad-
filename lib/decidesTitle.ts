/**
 * Who decides, by title, for someone the member knows (a contact from their own network, never a
 * record on file): the one rule Warm Paths' routes (lib/paths/find.ts) and the company page
 * (app/post/ui3/coIntel.ts) share, so one page never calls a person the one who decides while
 * another says Merlin doesn't know who hires there (owner release gate 2026-12-04).
 *
 * Someone decides by title only when the company page's hiring-manager logic would pick them:
 * the top of the company (CEO, president, founder, owner, managing director), or the head of
 * the member's own function (a CRO or VP of Sales for a Sales fractional). Any other leader (a Head of
 * Operations, a Director of Software Engineering or a nonprofit's Director of Development, for a Sales
 * fractional) is someone who works there: a way in, not the one who decides. Nor is someone whose title
 * says they lead another company ("CEO, Other Co", lib/titleCompany.ts). Pure string work, no Node imports.
 *
 * The COO (owner, 2026-12-23, replacing that part of the 2026-12-04 gate): at a company of up to 200 people on file the
 * COO decides for every function. Above 200 people, or with no size on file, for RevOps and Operations only. Every caller
 * gives the size on file (sizeOnFile); without one the second rule holds.
 */
import { GTM_FUNCTIONS, clinicalLead, functionOf } from "./tableFields";
import { isSmall } from "./paths/evidence";
import { namesOtherCompany } from "./titleCompany";

/** The top of the company: CEO first, then president, then a founder or owner. */
export const TOP_TITLE = /\b(ceo|chief executive|president|founder|co-?founder|owner|managing director)\b/i;

/**
 * Who heads each function, best first (owner beta 2026-12-04: at a company of 1,000+, a Marketing fractional was told to
 * write to the CTO). A Marketing fractional writes to the CMO, then a VP or head of Marketing, then a Chief Commercial
 * Officer or CRO; a Sales fractional to the CRO, then a VP of Sales; Finance to the CFO; and so on. The CEO comes after
 * these, and first only at a small company (smallCompany). The head of another function is never the one to write to.
 */
export const FN_HEADS: Record<string, RegExp[]> = {
  Sales: [/\b(cro|chief revenue|chief sales)\b/i, /\b((s|e)?vp|vice president),? (of )?(global )?sales\b|\bhead of sales\b|\bsales director\b|\bdirector of sales\b/i, /\bchief commercial\b/i],
  Marketing: [/\b(cmo|chief marketing)\b/i, /\b((s|e)?vp|vice president),? (of )?(global )?marketing\b|\bhead of marketing\b|\bmarketing director\b|\bdirector of marketing\b/i, /\bchief commercial\b/i, /\b(cro|chief revenue)\b/i],
  RevOps: [/\b(cro|chief revenue)\b/i, /\b(coo|chief operating)\b/i, /\b((s|e)?vp|vice president|head),? (of )?(revenue operations|revops|sales operations)\b/i],
  "Customer Success": [/\b(cco|chief customer)\b/i, /\b((s|e)?vp|vice president|head),? (of )?customer (success|experience)\b/i, /\b(cro|chief revenue)\b/i],
  Partnerships: [/\bchief partner/i, /\b((s|e)?vp|vice president|head),? (of )?(partnerships|alliances|business development)\b/i, /\b(cro|chief revenue)\b/i],
  Growth: [/\b(cgo|chief growth)\b/i, /\b(cmo|chief marketing)\b/i, /\b((s|e)?vp|vice president|head),? (of )?growth\b/i],
  "Product Marketing": [/\b(cmo|chief marketing)\b/i, /\b((s|e)?vp|vice president|head),? (of )?(product )?marketing\b/i, /\b(cpo|chief product)\b/i],
  Enablement: [/\b(cro|chief revenue)\b/i, /\b((s|e)?vp|vice president),? (of )?sales\b|\bhead of (sales|enablement)\b/i],
  "AI GTM": [/\b(cro|chief revenue)\b/i, /\b(cmo|chief marketing)\b/i],
  Technology: [/\b(cto|chief technology)\b/i, /\b((s|e)?vp|vice president|head),? (of )?engineering\b/i, /\b(cio|chief information)\b/i],
  Finance: [/\b(cfo|chief financial)\b/i, /\b((s|e)?vp|vice president|head),? (of )?finance\b|\bcontroller\b/i],
  Operations: [/\b(coo|chief operating)\b/i, /\b((s|e)?vp|vice president|head),? (of )?operations\b/i],
  People: [/\b(chro|chief people|chief human)\b/i, /\b((s|e)?vp|vice president|head),? (of )?(people|hr|human resources|talent)\b/i],
  Product: [/\b(cpo|chief product)\b/i, /\b((s|e)?vp|vice president|head),? (of )?product\b/i],
  Legal: [/\b(general counsel|clo|chief legal)\b/i, /\b((s|e)?vp|vice president|head),? (of )?legal\b/i],
};

/** The COO by title. Not someone who works for one ("Chief of Staff to the COO"), nor a deputy or a past one. */
const COO_TITLE = /\b(coo|chief operat(?:ing|ions) officer|chief operating)\b/i;
const NOT_COO = /\b(?:to|for) (?:the |our )?(?:coo|chief operating(?: officer)?)\b|\boffice of (?:the )?(?:coo|chief operating(?: officer)?)\b|\b(?:coo|chief operating officer)['’]s office\b|\b(?:deputy|former|ex)[\s-]+(?:coo|chief operating(?: officer)?)\b/gi;
/** The COO of a company of up to 200 people on file, who decides for every function there. The one size reader is lib/paths/evidence.ts isSmall. */
export const cooDecides = (title: string | null | undefined, size: string | null | undefined): boolean => !!title && isSmall(size) && COO_TITLE.test(title.replace(NOT_COO, "")) && !NOT_DECIDER.test(title);
/** A company's employees on file, as its record shows them to the member. */
export const sizeOnFile = (c: { cells?: unknown } | null | undefined): string | null => {
  const x = (c?.cells as Record<string, { s?: string; v?: unknown } | undefined> | undefined)?.employees;
  return x?.s === "value" && typeof x.v === "string" ? x.v : null;
};

/** The head of each function, by title: any of its FN_HEADS. */
export const HEAD_TITLE: Record<string, RegExp> = Object.fromEntries(Object.entries(FN_HEADS).map(([k, list]) => [k, new RegExp(list.map((r) => `(?:${r.source})`).join("|"), "i")]));

/** Any head of a function or C-level title: someone who decides for their own function. */
const ANY_HEAD = /\b(c[a-z]{1,2}o|chief|(s|e)?vp|vice president|head of|general counsel|controller)\b/i;

/** Part of a function, not the function ("Head of Sales Engineering", "VP Sales Development"): for these seats their head is not the head of Sales or Marketing. */
const PART_OF: Record<string, RegExp> = {
  Sales: /\bsales (engineering|operations|ops|enablement|development|training|strategy|support|recruiting|tax)\b/gi,
  Marketing: /\bmarketing (operations|ops|analytics|technology|automation|science)\b/gi,
};
/** The functions whose people may decide for a seat in another ("a Sales Director, for an Enablement seat"). A seat's own function always may. */
const FAMILY: Record<string, string[]> = {
  Enablement: ["Sales", "RevOps"], "AI GTM": ["Sales", "Marketing", "RevOps", "Growth"], "Product Marketing": ["Marketing", "Product"], Growth: ["Marketing"], Marketing: ["Growth"],
  RevOps: ["Sales", "Operations"], Partnerships: ["Sales"], "Customer Success": ["Sales"],
};
/** A leader's title, whatever they lead. */
const LEADS_SOMETHING = /\b(director|manager|lead|leader|head|supervisor|superintendent|dean|principal|counsel|officer|chair\w*)\b/i;
/** A leader's title with nothing named that they lead ("Director", "Executive Director", "General Manager"): it doesn't say they can't decide. */
const BARE_LEADER = /^\s*(?:the\s+)?(?:(?:executive|senior|sr\.?|general|company)\s+)*(?:director|manager|leader|lead|principal|chair\w*)\s*$/i;

/** Sizes where the CEO hires and manages a fractional directly: up to 50 people ("11-50", "1–10"). "1,000+" is not small. */
export function smallCompany(size: string | null | undefined): boolean {
  const m = /(\d[\d,]*)\s*[–-]\s*(\d[\d,]*)/.exec(size ?? "");
  return !!m && Number(m[2].replace(/,/g, "")) <= 50;
}
/** An enterprise: its size on file starts at 1,000 people or more ("1,000+", "1,001-5,000", "10,001+"), where the CEO is never who a fractional writes to. */
export function largeCompany(size: string | null | undefined): boolean {
  const n = /(\d[\d,]*)/.exec(size ?? "");
  return !!n && Number(n[1].replace(/,/g, "")) >= 1000;
}

/**
 * Where someone on file stands as the person a fractional in `fn` writes to: lower is better, null for the head of another
 * function (the CTO, for a Marketing fractional) who never is. At a small company (up to 50 people) the top of the company
 * first; then the head of the member's function (in FN_HEADS order), then someone on file as deciding with no title that says otherwise, then the top of a
 * mid-size company or one whose size is not on file. The top of a company of 1,000 or more is not who a fractional writes to (null). The COO is a head of RevOps and Operations (FN_HEADS); with `size` up to 200 people, they decide for every other function too, after its head and after the CEO: the owner set who decides, not who goes first (cooDecides). With no function, everyone stands the same (0) and the caller's own order holds.
 *
 * A title that says otherwise: a leader of something else, by the function their title names ("Director, Software
 * Engineering", for Sales) or with one no function holds ("Director of Development").
 */
export function deciderRank(title: string | null | undefined, fn: string | null | undefined, small: boolean, large = false, size?: string | null): number | null {
  const heads = fn ? FN_HEADS[fn] : undefined;
  if (!heads) return 0;
  const t = wholeOf((title ?? "").replace(/\b(fractional|interim)\b/gi, ""), fn);
  if (NOT_DECIDER.test(title ?? "")) return 40;
  const k = GTM_FUNCTIONS.includes(fn!) && clinicalLead(t) ? -1 : heads.findIndex((r) => r.test(t));
  // At a small company the CEO hires and manages the fractional directly: first, then the head of the function.
  if (k >= 0 && !isTopTitle(t)) return small ? k + 1 : k;
  // The CEO first at a small company; at a larger one, never (whoever decides there instead); mid-size or size not on file, after the heads.
  if (isTopTitle(t)) return small ? 0 : large ? null : 30;
  if (cooDecides(title, size)) return 31;
  if (ANY_HEAD.test(t)) return null;
  // They lead a part of the function ("Head of Sales Engineering"), not the function.
  if (PART_OF[fn!] && t !== (title ?? "").replace(/\b(fractional|interim)\b/gi, "")) return null;
  // "Other" is a title no function holds ("Director of Development"): as if it named none.
  const named = functionOf(t);
  const f = named === "Other" ? null : named;
  if (f && f !== "Executive" && f !== "Other") return f === fn || FAMILY[fn!]?.includes(f) ? 20 : null;
  if (!f && LEADS_SOMETHING.test(t) && !BARE_LEADER.test(t)) return null;
  return 20;
}

/**
 * The one to write to among people on file, for a fractional in `fn` at a company of `size`: best deciderRank first, then the
 * caller's own order (who hired most fractionals there, a decision maker on file). Null when only heads of other functions
 * are on file: the route then ends on whoever decides at the company, never on the wrong person.
 */
export function pickDecider<T>(
  list: T[],
  titleOf: (x: T) => string | null | undefined,
  fn: string | null | undefined,
  size: string | null | undefined,
  /** On file as hiring for, or managing, a seat in the member's own function: the strongest sign, whatever their title. */
  ownFnSeat?: (x: T) => boolean,
): T | null {
  if (!list.length) return null;
  const small = smallCompany(size);
  const large = largeCompany(size);
  const ranked = list.map((x, i) => ({ x, i, r: fn && ownFnSeat?.(x) ? -1 : deciderRank(titleOf(x), fn, small, large, size) }));
  const ok = ranked.filter((y) => y.r !== null).sort((a, b) => a.r! - b.r! || a.i - b.i);
  return ok[0]?.x ?? null;
}

/**
 * Whether someone Merlin has on file as deciding at `company` may be offered as who decides for a member in `fn`: the CEO,
 * a founder, whoever leads that function or the COO (cooDecides, by `size`), or someone whose title doesn't say. Never the head of something else,
 * an assistant, or someone whose title says they lead another company.
 */
export function mayDecide(title: string | null | undefined, fn: string | null | undefined, company?: string | null, size?: string | null): boolean {
  if (!title) return true;
  if (namesOtherCompany(title, company) || NOT_DECIDER.test(title)) return false;
  if (NO_LEADER.test(title) && !isTopTitle(title) && !ANY_HEAD.test(title) && !LEADS_SOMETHING.test(title)) return false;
  return deciderRank(title, fn, false, false, size) !== null;
}

/**
 * Whether a person on a company's record may be offered as who decides for a member in `fn`, by the title and relationship
 * the member sees (mayDecide). Someone who hired a fractional there, or had one report to them, may whatever they lead;
 * nobody may whose title says they lead another company.
 */
export function decidesFor(p: { cells: Record<string, unknown> }, fn: string | null | undefined, company?: string | null, size?: string | null): boolean {
  const v = (c: unknown) => {
    const x = c as { s?: string; v?: unknown } | undefined;
    return x?.s === "value" && typeof x.v === "string" ? x.v : null;
  };
  const [rel, title] = [v(p.cells.relationship), v(p.cells.title)];
  if (rel === "Hiring for the seat" || rel === "Reported to") return !namesOtherCompany(title, company);
  return mayDecide(title, fn, company, size);
}

/** Someone who does the work and leads nobody ("Sales Associate", "Account Executive"), unless the title also names something they lead ("Associate Director of Sales"). */
const NO_LEADER = /\b(associate|representative|rep|sdr|bdr|coordinator|specialist|analyst|account executive|clerk|technician)\b/i;
/** Titles that never decide on a hire there, whatever else they say. */
const NOT_DECIDER = /\b(assistant|intern|fractional|interim|advisor|adviser|consultant)\b|\bea to\b/i;

/** A title without the parts of `fn` it names: what is left says whether they head the function itself. */
const wholeOf = (t: string, fn: string | null | undefined) => (fn && PART_OF[fn] ? t.replace(PART_OF[fn], " ") : t);

/** Words that hold a top title without being one: a vice president, a product owner, someone who works for the CEO. */
const NOT_TOP = /\bvice[\s-]+president\b|\b(?:product|process|business|project|service|system|data|platform|risk|account|technical) owner\b|\b(?:to|for) (?:the |our )?(?:ceo|president|founders?|owner|chief executive)\b|\boffice of (?:the )?(?:ceo|president|founders?|chief executive)\b|\b(?:ceo|president|founder)['’]s office\b/gi;
/** The title is the top of the company ("Vice President" is not a president, "Product Owner" owns no company, "Chief of Staff to the CEO" is not the CEO). */
export const isTopTitle = (title: string | null | undefined): boolean => !!title && TOP_TITLE.test(title.replace(NOT_TOP, ""));

/**
 * Someone the member knows decides there, by their title and the member's function (null: the top of the company only).
 * `company`: where they are on file; a title that names another company leads that one, never this one.
 * `size`: its employees on file, for the COO (cooDecides).
 */
export function decidesByTitle(title: string | null | undefined, fn: string | null | undefined, company?: string | null, size?: string | null): boolean {
  if (!title || NOT_DECIDER.test(title) || namesOtherCompany(title, company)) return false;
  if (isTopTitle(title) || cooDecides(title, size)) return true;
  const head = fn ? HEAD_TITLE[fn] : undefined;
  return !!head && head.test(wholeOf(title, fn));
}

/** A title that reads like someone who hires or signs, whatever they lead. Kept to this file: every page asks calledDecider, with the member's function. */
const LEADER_TITLE = /\b(ceo|cfo|coo|cro|cmo|cto|cpo|cio|cco|chief|founder|co-?founder|owner|president|managing (director|partner)|general manager|gm|vp|svp|evp|vice president|head of|partner|principal)\b/i;
const leaderTitle = (title: string | null | undefined): boolean => !!title && LEADER_TITLE.test(title) && !/\bassistant|\bexecutive assistant|\bea to\b|\bintern\b/i.test(title);

/**
 * Who a page may call a decision maker by title alone (My Network's label, its filter and count, a move's way in): the same
 * answer as decidesByTitle, for the member's function. Someone who decides for another function reads by their title only.
 * A member with no function set (or "Other") gets any leader's title; `unset` is a page's own reading of one.
 */
export const calledDecider = (title: string | null | undefined, fn: string | null | undefined, company: string | null | undefined, size: string | null | undefined, unset: (title: string | null | undefined) => boolean = leaderTitle): boolean =>
  fn && fn !== "Other" ? decidesByTitle(title, fn, company, size) : unset(title);
