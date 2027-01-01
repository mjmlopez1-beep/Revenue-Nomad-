/**
 * Investors you work with: the private equity and venture firms a member already works with, the companies each firm
 * holds (read from its own portfolio page, lib/investors/read.ts), and what Crystal Ball makes of a new one
 * (lib/radar/signals.ts "investor-new-company" and "investor-add-on"). Pure: no Node imports and nothing from
 * lib/table.ts, so the table, the page, the job and the tests can all use it.
 *
 * Owner, Dec 18, 2026: when a firm already uses a member (or knows them), every new company that firm buys should
 * reach that member the same day, as a strong opening. It starts with RevOps and works for every function.
 *
 *  - A member's list is theirs alone (Profile.investors): no other member, and no page but their own, ever reads it.
 *  - A firm is kept once for everyone (State.investors.firms), by its website, else its name. A firm a member typed that
 *    Merlin didn't know is added as they typed it (never refused).
 *  - Each portfolio company is a Merlin company (the same company resolution as an Add), first seen on a day, from a
 *    source (the portfolio page, or a press release with its date). The deal's date and whether it is a platform or an
 *    add-on are kept only when the page says so. Nothing is guessed.
 *  - The first read of a firm is its baseline: what it already held is no news, unless the page dates the deal in the
 *    last INVESTOR_NEW_DAYS days. So is the first read by a newer reader (READER_V): names it reads better are no deals.
 */
import { oldPortfolioReader, type ScrapKind } from "../companyNet";

/** How the member knows the firm, in the order the picker shows them. */
export const INVESTOR_RELS = ["placed", "know", "pitched"] as const;
export type InvestorRel = (typeof INVESTOR_RELS)[number];
/** The picker's words: 2 to 4 words each. */
export const INVESTOR_REL_WORDS: Record<InvestorRel, string> = { placed: "Placed me before", know: "I know the team", pitched: "Pitched them" };

/** The section's title, in Set-up and on the profile. */
export const INVESTORS_TITLE = "Investors you work with";
/** Its one line. */
export const INVESTORS_LINE = "Their new companies reach you the day they buy them.";
/** The field's own label and placeholder: name the exact thing. */
export const INVESTOR_FIELD_LABEL = "The firm's name or website";
export const INVESTOR_FIELD_PLACEHOLDER = "Northfield Capital or northfieldcap.com";
/** A member keeps at most this many firms. Said at the moment it applies. */
export const INVESTORS_MAX = 25;
export const INVESTORS_MAX_SAY = `Keep up to ${INVESTORS_MAX} firms. Remove one to add another.`;
/** A firm's name, at most this long. */
export const FIRM_NAME_MAX = 80;

/** A new company counts as new for this many days after its deal (or the day Merlin first saw it). */
export const INVESTOR_NEW_DAYS = 30;
/**
 * A later read that would add more new current companies than this at once (or REBASE_SHARE of those on file, if
 * more) is kept as a new baseline with no news: a redesign or a page that suddenly lists everything, not a buying spree.
 */
export const REBASE_NEW_MAX = 5;
export const REBASE_SHARE = 0.25;
/** At most this many new companies from one read of one firm become news; the rest are kept quiet. */
export const SIGNALS_PER_READ_MAX = 5;
/** A firm any member follows is read each day; any other firm every this many days. */
export const READ_FOLLOWED_DAYS = 1;
export const READ_OTHER_DAYS = 30;
/** A firm behind any member's own seat company (the investor graph, RN_INVESTOR_GRAPH=1) is read every this many days (owner, Dec 19, 2026). */
export const READ_HISTORY_DAYS = 2;
/** At most this many firms are read in one run. */
export const RUN_BATCH = 60;
/**
 * The portfolio reader's version, one more each time it reads names better (2: names settled over the whole page, Dec 25,
 * 2026). A firm an older one read last is due at once, and its first read by a newer one is told to nobody.
 */
export const READER_V = 2;
export const readerV = (env: Record<string, string | undefined> = process.env): number => (oldPortfolioReader(env) ? 1 : READER_V);

/** Who added a firm's portfolio company to Merlin (a value's `by`): the portfolio reader. Never a member. */
export const INVESTOR_BY = "portfolio";
export const INVESTOR_SOURCE = "A portfolio page";

/** Where a portfolio company was seen. */
export interface PortfolioSource {
  kind: "portfolio" | "press";
  url: string;
  /** A press release's own date (YYYY-MM-DD), when it gives one. */
  date?: string;
}

/** One company a firm holds, as Merlin keeps it. */
export interface PortfolioCo {
  /** The Merlin company it is (internal id). */
  companyId: string;
  /** As the firm's page names it. */
  name: string;
  /** The company's own website (bare host), when the page links it. */
  site?: string;
  /** When Merlin first saw it in the firm's portfolio (ISO). */
  firstSeen: string;
  source: PortfolioSource;
  /** The deal's date (YYYY-MM-DD), only when stated. */
  acquired?: string;
  /** Platform or add-on, only when stated. */
  deal?: "platform" | "add-on";
  /** A control deal or a minority stake, only when stated (RN_INVESTOR_GRAPH=1 only). */
  stake?: "control" | "minority";
  /** An add-on: the platform it joined (internal company id), only when stated and that platform is in the same portfolio. */
  platformOf?: string;
  /** Current or realized, only when the page says so. A realized company is never news. */
  status?: "current" | "realized";
  /** Kept quiet: added by a read kept as a new baseline, or past the per-read signal cap. Never news. */
  quiet?: true;
  /** Seen on the firm's first read: its baseline, never news on its own. */
  base?: true;
  /** Gone from the page on a later read (ISO). Kept, never news. */
  goneAt?: string;
  /** A page's words an older reader took for a company (lib/companyNet.ts), and since when it is known. Kept, in no count and never news. */
  scrap?: { at: string; kind: ScrapKind };
  /** Its name as an older reader took it, with the page's words on it. */
  was?: string;
}

/** One firm. */
export interface InvestorRec {
  id: string;
  name: string;
  /** Bare host ("northfieldcap.com"), when known. */
  website: string | null;
  /** Its portfolio page, once found. */
  portfolioUrl?: string | null;
  /** Who added it: a member's internal id, or "seed". */
  by: string;
  at: string;
  /** The last read: when, whether it read a portfolio, and how many companies it listed. */
  /** `rebased`: the read was kept as a new baseline instead of news, and why (a redesign, a page suddenly much longer). */
  /** `v`: the reader's version (READER_V); none for one before Dec 25, 2026. */
  lastRead?: { at: string; ok: boolean; why?: string; n?: number; rebased?: string; v?: number };
  /** The version of the reader whose names are on file here: the last read that gave companies. */
  readBy?: number;
  companies: PortfolioCo[];
  /**
   * How Merlin found the firm (lib/investors/graph.ts, RN_INVESTOR_GRAPH=1): a company's own website, another firm's
   * portfolio page, or the admin's import. Absent: a member typed it (or it predates the graph).
   */
  source?: FirmSource;
  /** When the graph added it (ISO). */
  addedAt?: string;
}

/** Where a firm came from: a member's own list, a company's own site, a portfolio page's co-investor line, the admin's import. */
export type FirmSource = "member" | "site" | "portfolio" | "import";

/** A firm named as a company's backer outside the firm's own portfolio page (State.investors.mentions). */
export interface BackerMention {
  firmId: string;
  /** When Merlin first saw it (ISO). */
  at: string;
  /** The company's own site (a backers section), a funding line there, or another firm's portfolio page naming a co-investor. */
  source: "site" | "press" | "co-investor";
  /** The page it was read on. */
  url?: string;
}

/** State.investors. */
export interface InvestorsState {
  firms: Record<string, InvestorRec>;
  /** The last run of the portfolio reader (ISO) and its counts. */
  lastRunAt?: string;
  last?: { firms: number; read: number; found: number; failed: number; discovered?: number; noSite?: number };
  /** Backers named outside a firm's own portfolio page, by internal company id (RN_INVESTOR_GRAPH=1). */
  mentions?: Record<string, BackerMention[]>;
  /** The hash of the last starter list imported from RN_INVESTOR_IMPORT, so each list goes in once. */
  envImport?: string;
  /**
   * Companies set aside while RN_NAMES_ASIDE=1 (lib/notCompanies.ts), by internal id: the company on file it is a copy of,
   * or null for a text that names none. A portfolio keeps what its page said; companyOf reads it through this.
   */
  aside?: Record<string, string | null>;
}
/** The company a holding is of: its own, the one it is a copy of, or null for no company at all. */
export const companyOf = (st: Pick<InvestorsState, "aside"> | undefined, companyId: string): string | null => {
  const to = st?.aside?.[companyId];
  return to === undefined ? companyId : to;
};

/** One firm on a member's list (Profile.investors). */
export interface MemberInvestor {
  firmId: string;
  rel: InvestorRel;
  at: string;
}

/** A firm as the member's own page and connector read it: never anyone else's list. */
export interface InvestorView {
  id: string;
  name: string;
  website: string | null;
  rel: InvestorRel;
  /** Companies Merlin has found in its portfolio so far (a count only). */
  companies: number;
}

/* ---------- words ---------- */

const GENERIC = new Set(["capital", "partners", "partner", "equity", "ventures", "venture", "group", "holdings", "investments", "investment", "management", "fund", "funds", "advisors", "advisers", "llc", "lp", "inc", "the", "private", "growth", "company", "co"]);
/** "Northfield Capital" -> "Northfield"; "The Harbor Group" -> "Harbor". A firm whose every word is generic keeps its name. */
export function shortFirm(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const own = words.filter((w) => !GENERIC.has(w.toLowerCase().replace(/[^a-z]/g, "")));
  return own.length ? own.slice(0, 2).join(" ") : name.trim();
}
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Dec 12" from "2026-12-12" (or an ISO time). */
export const dayWords = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}` : "");
/** The warm path, in the member's own relationship: "You know Northfield's team." */
export function warmWords(rel: InvestorRel, firm: string): string {
  const f = shortFirm(firm);
  return rel === "placed" ? `${f} placed you before.` : rel === "pitched" ? `You pitched ${f} before.` : `You know ${f}'s team.`;
}
/** Who buys: "Often bought through Northfield's operating team." */
export const whoBuysWords = (firm: string) => `Often bought through ${shortFirm(firm)}'s operating team.`;

/* ---------- typing a firm ---------- */

/** "https://www.Northfieldcap.com/portfolio" -> "northfieldcap.com"; null when it doesn't read as a website. */
export function firmHost(raw: string): string | null {
  const t = String(raw ?? "").trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").split(/[/?#\s]/)[0].replace(/:\d+$/, "").replace(/\.$/, "");
  return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(t) ? t : null;
}
/** Folds case, spacing and punctuation, so "Northfield Capital", "northfield-capital" and "NORTHFIELD CAPITAL" meet. */
export const foldFirm = (s: string) => String(s ?? "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
/** A company's name as two readings of one card compare: folded, or as written when it holds no Latin letter. */
export const sameAs = (name: string) => foldFirm(name) || name.trim().toLowerCase();
/** A name for a website no firm on file has: "northfield-cap.com" -> "Northfield Cap". */
export function firmNameFromHost(host: string): string {
  const label = host.split(".").slice(-2, -1)[0] ?? host;
  return label.split(/[-_]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

/** The firm on file a typed name or website is: same website, else same folded name. */
export function firmFor(firms: readonly Pick<InvestorRec, "id" | "name" | "website">[], typed: string): Pick<InvestorRec, "id" | "name" | "website"> | null {
  const host = firmHost(typed);
  if (host) return firms.find((f) => f.website === host || (!!f.website && host.endsWith(`.${f.website}`))) ?? null;
  const q = foldFirm(typed);
  return q ? firms.find((f) => foldFirm(f.name) === q) ?? null : null;
}

/**
 * The firms on file for what the member is typing, the company field's way: a website meets its firm; a name by its
 * start, a word's start, or (4 letters or more) anywhere in it. Two letters at least. "north" meets Northfield Capital.
 */
export function suggestFirms<F extends Pick<InvestorRec, "name" | "website">>(firms: readonly F[], typed: string, limit = 6): F[] {
  const host = firmHost(typed);
  if (host) return firms.filter((f) => f.website === host || (!!f.website && host.endsWith(`.${f.website}`))).slice(0, limit);
  const q = foldFirm(typed);
  if (q.length < 2) return [];
  const scored: [number, F][] = [];
  for (const f of firms) {
    const n = foldFirm(f.name);
    const d = (f.website ?? "").split(".")[0];
    let s = -1;
    if (n === q) s = 0;
    else if (n.startsWith(q)) s = 1;
    else if (d && d.startsWith(q.replace(/ /g, ""))) s = 2;
    else if (n.split(" ").some((w) => w.startsWith(q))) s = 3;
    else if (q.length >= 4 && n.replace(/ /g, "").includes(q.replace(/ /g, ""))) s = 4;
    if (s >= 0) scored.push([s, f]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).slice(0, limit).map(([, f]) => f);
}

/**
 * What the member typed, made ready to keep: the name (as typed, else read from the website) and the website. Any
 * reasonable entry is taken. Null only for nothing at all, or for words that read as no firm (a lone symbol).
 */
export function cleanFirmInput(raw: { name?: unknown; website?: unknown }): { name: string; website: string | null } | null {
  const typed = String(raw.name ?? "").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202f\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim().slice(0, FIRM_NAME_MAX);
  const site = firmHost(String(raw.website ?? "")) ?? firmHost(typed);
  const name = site && (!typed || firmHost(typed) === site) ? firmNameFromHost(site) : typed;
  if (!/[a-z0-9]/i.test(name)) return null;
  return { name, website: site };
}

/* ---------- reading a portfolio ---------- */

/** One company a portfolio page lists. */
export interface PortfolioItem {
  name: string;
  /** Its own website (bare host), when the page links it. */
  site?: string;
  acquired?: string;
  deal?: "platform" | "add-on";
  /** An add-on's platform, by the name the page gives. */
  addOnTo?: string;
  /** Current or realized (exited, former, prior), only when the card, its data or its tab says so. */
  status?: "current" | "realized";
  /** Co-investors the card names explicitly ("Co-invested with Harbor Pine Partners"), RN_INVESTOR_GRAPH=1 only. */
  coInvestors?: string[];
  /** A buyout or control deal, or a minority or growth stake, only when the card says which (RN_INVESTOR_GRAPH=1 only). */
  stake?: "control" | "minority";
}

/** What one read of a firm changed: the companies new to its portfolio, the ones gone, and the list as it is now. */
export interface PortfolioDiff {
  added: PortfolioItem[];
  gone: string[];
  same: number;
}

/** The key two reads of one portfolio match a company by: its website, else its folded name. */
export const itemKey = (x: { name: string; site?: string }) => (x.site ? `s:${x.site}` : `n:${foldFirm(x.name)}`);

/**
 * The read against what is on file: which companies are new, which are gone. Pure. Nothing on file yet: every
 * company is new (the caller keeps them as the baseline).
 */
export function diffPortfolio(had: readonly Pick<PortfolioCo, "name" | "site" | "goneAt">[], now: readonly PortfolioItem[]): PortfolioDiff {
  const keys = new Set(had.filter((x) => !x.goneAt).flatMap((x) => [itemKey(x), `n:${foldFirm(x.name)}`]));
  const nowKeys = new Set(now.flatMap((x) => [itemKey(x), `n:${foldFirm(x.name)}`]));
  const added: PortfolioItem[] = [];
  let same = 0;
  const seen = new Set<string>();
  for (const x of now) {
    const k = itemKey(x);
    if (seen.has(k)) continue;
    seen.add(k);
    if (keys.has(k) || keys.has(`n:${foldFirm(x.name)}`)) same++;
    else added.push(x);
  }
  const gone = had.filter((x) => !x.goneAt && !nowKeys.has(itemKey(x)) && !nowKeys.has(`n:${foldFirm(x.name)}`)).map((x) => x.name);
  return { added, gone, same };
}

/* ---------- what is news ---------- */

/** The day a portfolio company counts from: its deal's date when stated, else the day Merlin first saw it. */
export const newsDay = (x: Pick<PortfolioCo, "acquired" | "firstSeen">) => (x.acquired && /^\d{4}-\d{2}-\d{2}$/.test(x.acquired) ? x.acquired : x.firstSeen.slice(0, 10));

/**
 * The company is news: added in the last INVESTOR_NEW_DAYS days. A baseline company (the firm's first read) is news
 * only when the page dates its deal inside the window; a company gone from the page, or one the page calls realized
 * (exited, former), never is.
 */
export function isNewHolding(x: Pick<PortfolioCo, "acquired" | "firstSeen" | "base" | "goneAt" | "status" | "quiet" | "scrap">, nowMs: number): boolean {
  if (x.goneAt || x.quiet || x.scrap || x.status === "realized") return false;
  if (x.base && !x.acquired) return false;
  const d = Date.parse(`${newsDay(x)}T12:00:00Z`);
  return Number.isFinite(d) && d <= nowMs + 86_400_000 && nowMs - d <= INVESTOR_NEW_DAYS * 86_400_000;
}

/**
 * Which firms are due a read at `nowMs`: followed ones daily, a firm in any member's history (`history`, the investor
 * graph only) every READ_HISTORY_DAYS, the rest every READ_OTHER_DAYS. Never read yet, or last by an older reader: due.
 */
export function firmDue(f: { lastRead?: { at: string; v?: number } }, followed: boolean, nowMs: number, history = false): boolean {
  const at = Date.parse(f.lastRead?.at ?? "");
  if (!Number.isFinite(at) || (f.lastRead?.v ?? 1) < readerV()) return true;
  const days = followed ? READ_FOLLOWED_DAYS : history ? READ_HISTORY_DAYS : READ_OTHER_DAYS;
  // A little under a day, so the daily run at the same hour always finds it due.
  return nowMs - at >= days * 86_400_000 - 2 * 3_600_000;
}

/** Admin: the firms members follow, and the portfolio companies first seen in the last 7 days. Counts only. */
export interface InvestorAdminStats {
  followed: number;
  newCompanies7: number;
}
export function investorAdminStats(st: InvestorsState | undefined, lists: readonly (readonly MemberInvestor[] | undefined)[], nowMs: number): InvestorAdminStats {
  const followed = new Set<string>();
  for (const l of lists) for (const x of l ?? []) if (st?.firms[x.firmId]) followed.add(x.firmId);
  let n = 0;
  for (const f of Object.values(st?.firms ?? {})) for (const c of f.companies) if (!c.base && !c.scrap && nowMs - Date.parse(c.firstSeen) <= 7 * 86_400_000) n++;
  return { followed: followed.size, newCompanies7: n };
}

/** A member's list, read defensively from what was stored. */
export function memberInvestors(raw: unknown): MemberInvestor[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is MemberInvestor => !!x && typeof x === "object" && typeof (x as MemberInvestor).firmId === "string" && (INVESTOR_RELS as readonly string[]).includes((x as MemberInvestor).rel))
    .slice(0, INVESTORS_MAX);
}

/** The portfolio reader's switch, as every reading job has one: RN_INVESTORS=1 (it reads only firms' own websites, plain fetch, no paid source). */
export const investorsEnabled = (env: Record<string, string | undefined> = process.env) => env.RN_INVESTORS === "1";
/** In this process: a run under way. */
export const investorsProgress: { running: boolean } = { running: false };
