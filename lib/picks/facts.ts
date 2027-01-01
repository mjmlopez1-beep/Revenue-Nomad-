/**
 * What is on file about a company, as the rules read it (lib/picks/rows.ts SIGNS): each change with its day and the records it came
 * from, and the states beside them. The readers are Crystal Ball's own (lib/radar/wave1.ts); nothing is looked up here. Pure.
 */
import { FUNCTIONS } from "../tableFields";
import { evergreenTitle } from "../openings";
import { notALeadersSeat } from "../seniority";
import { sellerCount } from "../enrich/sellers";
import { fnKnow, leaderDepartureOk, type FnKnow } from "../leaders/types";
import { NEWS_DAYS, newsOn } from "../news/types";
import { newsWork } from "../news/proof";
import { companyOf } from "../investors/types";
import { raiseDay } from "../funding/types";
import { roleSaysFirst, type CareerRole } from "../read/careers";
import type { PastFact } from "../past/types";
import { ownershipOf } from "../radar/signals";
import { SIZE_BANDS } from "../radar/predict";
import {
  GRC, GTM_AI, MIGRATION_WORD, PARTNER_WORDS, PUSH_SALES, RAPID_SHARE, RAPID_UP, REGIMES, SYSTEMS, careersOf, leadershipByCompany, managerTitle, postingFullTime, raisesByCompany, searchOf, secondRaise, type WaveCtx,
} from "../radar/wave1";
import { seatsAt, tableInternals as T, type State } from "../table";
import type { PickFact } from "./types";

const DAY = 86_400_000;
/** A job makes a change for this long after it was posted. */
export const JOB_DAYS = 90;
/** A posting older than this is no reason for anything, and neither is a search that has gone on for longer. */
export const OLD_POSTING_DAYS = 180;
/** Jobs that make a function's hiring a change of its own. */
export const SURGE_JOBS = 3;
/** Over this many people "its first job in X" is believed only when the posting says so. */
const FIRST_SMALL = SIZE_BANDS.indexOf("51–200");
/** Functions a company hires its first person in, one at a time: the only job there, with nobody leading, counts as a first one for a rule. No line calls it that unless the post does (say.ts). */
const ONE_AT_A_TIME: ReadonlySet<string> = new Set(["RevOps", "Partnerships", "Growth", "Product Marketing", "Enablement", "Finance", "Operations", "People", "Product", "Legal"]);
const CHIEF = /^(?:interim |acting )?(?:ceo\b|chief executive|president\b|(?:regional |division )?general manager\b)/i;
const LEADS_ELSEWHERE = /\b(?:assistant|associate|to the)\b/i;

/** One company's facts for the rules, and what the other parts of a pick read. */
export interface CoFacts {
  facts: PickFact[];
  /** Who leads a function there. */
  know: (fn: string) => FnKnow;
  /** Fractional, interim or part-time work open there now. */
  asked: boolean;
  /** Its careers page was read lately. */
  jobs: boolean;
}
/** `by`: the investor's id. `owns`: its page says it owns the company, not only that it put money in. `into`: the company it joined. */
export interface Deal { on: string; add: boolean; by: string; owns: boolean; into?: string }
export interface FactsCtx extends WaveCtx {
  raises: ReturnType<typeof raisesByCompany>;
  history: ReturnType<typeof leadershipByCompany>;
  /** Deals an investor's own page gives a day for, by company. */
  deals: ReadonlyMap<string, Deal[]>;
  /** Changes from Merlin's own history (RN_HISTORY), by company: a price page's and a menu's are signs, and its software says which system is new (say.ts). */
  past?: ReadonlyMap<string, readonly PastFact[]>;
}

export function factsCtx(c: WaveCtx, past?: FactsCtx["past"]): FactsCtx {
  const deals = new Map<string, Deal[]>();
  for (const f of Object.values(c.s.investors?.firms ?? {}))
    for (const x of f.companies ?? []) {
      if (!x.acquired || !/^\d{4}-\d{2}-\d{2}$/.test(x.acquired) || x.scrap || x.stake === "minority" || x.status === "realized") continue;
      const id = companyOf(c.s.investors!, x.companyId);
      if (!id) continue;
      deals.set(id, [...(deals.get(id) ?? []), { on: x.acquired, add: x.deal === "add-on", by: f.id, owns: !!x.deal || x.stake === "control", ...(x.platformOf ? { into: x.platformOf } : {}) }]);
    }
  return { ...c, raises: raisesByCompany(c.s), history: leadershipByCompany(c.s), deals, ...(past ? { past } : {}) };
}

/** The post itself says it is the first hire, and nothing on file says otherwise (lib/read/careers.ts saysFirst). */
export const postSaysFirst = (c: Pick<FactsCtx, "s" | "nowMs">, id: string, r: CareerRole, fn: string, like?: (r: CareerRole) => boolean): boolean =>
  roleSaysFirst(r, c.s.careerRoles?.[id]?.roles ?? [], fnKnow(c.s.leaders?.[id], c.s.leaderReports?.[id]?.[fn], fn, c.nowMs).s === "full-time", like);

const PARTNER_MENU = /\b(?:partners?|resellers?|marketplace)\b/i;

export function factsOf(c: FactsCtx, companyId: string): CoFacts {
  const { s, nowMs, g } = c;
  const out: PickFact[] = [];
  const ago = (d: string) => (nowMs - Date.parse(`${d.slice(0, 10)}T00:00:00Z`)) / DAY;
  const add = (k: string, on: string, src: readonly string[], fn?: string) => {
    if (/^\d{4}-\d{2}-\d{2}/.test(on) && ago(on) >= 0) out.push({ k: fn ? `${k}:${fn}` : k, ...(fn ? { fn } : {}), on: on.slice(0, 10), src });
  };
  const is = (k: string, fn?: string) => out.push({ k: fn ? `${k}:${fn}` : k, ...(fn ? { fn } : {}), on: "", state: true, src: [] });

  const rec = s.leaders?.[companyId] ?? null;
  const kept = new Map<string, FnKnow>();
  const know = (fn: string): FnKnow => {
    let k = kept.get(fn);
    if (!k) kept.set(fn, (k = fn === "Executive" ? topKnow(rec, nowMs) : fnKnow(rec, s.leaderReports?.[companyId]?.[fn], fn, nowMs)));
    return k;
  };
  const nobody = (fn: string) => know(fn).s === "none";
  const co = g.companies.get(companyId);
  const live = (f: string) => (co ? T.live(co, s, f) : null);
  const size = SIZE_BANDS.indexOf(live("employees") ?? "");

  /* Leaders: gone while nobody has the job, and new. */
  for (const x of c.history.departures.get(companyId) ?? [])
    if (leaderDepartureOk(x) && x.kind === "full-time" && Date.parse(x.at) <= c.hiMs && ago(x.at) <= 180 && (x.fn === "Executive" ? know(x.fn).s !== "full-time" : nobody(x.fn))) add("gone", x.at, [`team:${x.fn}`], x.fn);
  for (const x of c.history.arrivals.get(companyId) ?? []) if (x.kind === "full-time" && Date.parse(x.at) <= c.hiMs && ago(x.at) <= 180) add("boss", x.at, [`team:${x.fn}`], x.fn);

  /* Its own jobs page. */
  const board = careersOf(s, companyId, nowMs);
  const dayOf = (r: CareerRole) => r.p ?? r.s;
  const open = (board?.roles ?? []).filter((r) => !evergreenTitle(r.t) && ago(dayOf(r)) >= 0 && ago(dayOf(r)) <= OLD_POSTING_DAYS);
  const full = open.filter((r) => postingFullTime(r.t));
  const by = Map.groupBy(full.filter((r) => r.f), (r) => r.f!);
  const src = (r: CareerRole) => `job:${r.u}`;
  const oldest = (xs: CareerRole[]) => [...xs].sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
  for (const r of full) {
    const chief = CHIEF.test(r.t) && !LEADS_ELSEWHERE.test(r.t);
    const lead = (!!r.l && !notALeadersSeat(r.t)) || chief;
    const fn = chief && !r.f ? "Executive" : r.f;
    const fresh = ago(dayOf(r)) <= JOB_DAYS;
    if (lead && fn) {
      const st = searchOf(r, nowMs);
      if (st) add("search", new Date(Math.min(st.atMs, nowMs)).toISOString(), [src(r)], fn);
      if (fresh) for (const f of [fn, "any"]) add("leader-job", dayOf(r), [src(r)], f);
      continue;
    }
    if (!fn || !fresh) continue;
    add("job", dayOf(r), [src(r), `jobs:${fn}`], fn);
    const only = by.get(fn)!.length === 1 && ONE_AT_A_TIME.has(fn) && nobody(fn) && size >= 0 && size <= FIRST_SMALL;
    if (postSaysFirst(c, companyId, r, fn) || only) add("first", dayOf(r), [src(r), `jobs:${fn}`], fn);
  }
  for (const r of full) if (ago(dayOf(r)) <= JOB_DAYS) for (const w of r.w ?? []) if (w !== "segment" || r.f === "Sales") add("words", dayOf(r), [src(r)], w);
  for (const [fn, xs] of by) {
    const n = oldest(xs.filter((r) => !r.l && !managerTitle(r.t) && ago(dayOf(r)) <= JOB_DAYS));
    if (n.length >= SURGE_JOBS) add("surge", dayOf(n[SURGE_JOBS - 1]), [...n.map(src), `jobs:${fn}`], fn);
  }
  // Hiring that jumped: ten or more new jobs in 30 days, half again what was there. The jobs it counts are part of it.
  const recent = oldest(open.filter((r) => ago(r.s) <= 30));
  if (board && recent.length >= RAPID_UP && recent.length >= RAPID_SHARE * (open.length - recent.length)) {
    const from = recent.filter((r) => !r.l && !managerTitle(r.t));
    add("hiring", recent[RAPID_UP - 1].s, from.map(src));
    for (const [fn, xs] of Map.groupBy(from.filter((r) => r.f), (r) => r.f!)) if (xs.length >= SURGE_JOBS + 2) add("hiring", oldest(xs)[SURGE_JOBS + 1].s, xs.map(src), fn);
  }
  const mgr = full.filter((r) => managerTitle(r.t));
  const newMgr = oldest(mgr.filter((r) => ago(dayOf(r)) <= JOB_DAYS));
  if (newMgr.length >= 2 && newMgr.length === mgr.length) add("managers", dayOf(newMgr[1]), newMgr.map(src));
  for (const [fn, xs] of Map.groupBy(newMgr.filter((r) => r.f), (r) => r.f!)) if (xs.length === mgr.filter((r) => r.f === fn).length) add("managers", dayOf(xs[0]), xs.map(src), fn);
  for (const sys of SYSTEMS) {
    const xs = oldest(full.filter((r) => sys.re.test(r.t) && ago(dayOf(r)) <= JOB_DAYS));
    if (xs.length >= 2 || xs.some((r) => r.l || MIGRATION_WORD.test(r.t))) add("sys", dayOf(xs[Math.min(1, xs.length - 1)]), xs.map(src), sys.fam);
  }
  for (const [k, re] of [["ai-job", GTM_AI], ["sec-job", GRC]] as const) {
    const xs = oldest(full.filter((r) => re.test(r.t)));
    if (xs.length && ago(dayOf(xs[0])) <= JOB_DAYS) add(k, dayOf(xs[0]), xs.map(src));
  }

  /* Money and owners. */
  const raise = [...(c.raises.get(companyId) ?? [])].filter((x) => Date.parse(x.at) <= c.hiMs).sort((a, b) => raiseDay(b).localeCompare(raiseDay(a)))[0];
  if (raise && ago(raiseDay(raise)) <= 180) add("raise", raiseDay(raise), ["raise"]);
  const again = secondRaise(c.raises, companyId, nowMs, c.hiMs);
  if (again) add("raise-2", again.day, ["raise"]);
  for (const d of c.deals.get(companyId) ?? []) if (ago(d.on) <= 270) add(d.add ? "joined" : "owner", d.on, [`deal:${d.on}`]);

  /* Its website. */
  const about = s.about?.companies?.[companyId];
  if (about?.motionWas && /^PLG/.test(about.motionWas.to) && !/^PLG/.test(about.motionWas.from) && ago(about.motionWas.at) <= 180) add("plg", about.motionWas.at, ["site:motion"]);
  if (about?.diff && ago(about.diff.at) <= 180) {
    // One read of one page: what it found new there is one change.
    if (about.diff.contactSales) add("contact-sales", about.diff.at, ["site:home"]);
    if (about.diff.newNames?.length) add("names", about.diff.at, ["site:home"]);
    if (about.diff.moved) add("moved", about.diff.at, ["site:home"]);
  }

  /* Its news page (RN_NEWS=1). Whose work an event makes is lib/news/proof.ts's to say. */
  if (newsOn())
    for (const e of s.news?.[companyId]?.ev ?? []) {
      if (Date.parse(e.read) > c.hiMs || ago(e.on) > NEWS_DAYS[e.k]) continue;
      const from = [`news:${e.k}:${e.about}`];
      add("news", e.on, from, e.k);
      if (e.k === "joined" && !e.signed && e.side !== "bought") add("joined", e.on, from);
      for (const w of newsWork(e, { all: s.news![companyId].ev!, roles: board?.roles ?? [], nobody, nowMs })) out.push({ k: `worked:${w.fn}`, fn: w.fn, on: "", state: true, src: from });
    }

  /* Its history (RN_HISTORY=1): only what began after the first look is a change. */
  for (const f of c.past?.get(companyId) ?? []) {
    if (f.b || ago(f.f) > 180) continue;
    if (f.k === "price") add("price", f.f, ["site:price"]);
    if (f.k === "menu" && PARTNER_MENU.test(f.t)) add("partner-menu", f.f, ["site:menu"]);
  }

  /* States. */
  const text = live("about") ?? "";
  const toFounder = new Set(full.filter((r) => r.c?.founder).map((r) => r.f));
  for (const fn of FUNCTIONS) {
    if (fn === "Other") continue;
    if (nobody(fn)) is("open", fn);
    if (toFounder.has(fn) && know(fn).s !== "full-time") is("founder", fn);
  }
  const sellers = Math.max(sellerCount(s, companyId)?.n ?? 0, s.salesBuild?.[companyId]?.n ?? 0);
  if (sellers >= PUSH_SALES) is("sellers", "RevOps"), is("sellers", "Enablement");
  if (board && !by.has("RevOps")) is("no-ops", "RevOps");
  if (about?.stack?.tools.some((t) => /hubspot|marketo|pardot|zoho|pipedrive/i.test(t))) is("old-crm", "RevOps");
  if (PARTNER_WORDS.test(text)) is("partner-page", "Partnerships");
  if (/^PLG/.test(live("motion") ?? "")) is("self-serve", "Growth");
  const large = /enterprise/i.test(live("customerSize") ?? "") || !!about?.marks?.contactSales;
  const ruled = REGIMES.some((x) => x.re.test(text));
  for (const fn of ["Technology", "Legal"]) {
    if (large) is("sells-up", fn);
    if (ruled) is("regulated", fn);
  }
  if (size >= SIZE_BANDS.indexOf("51–200")) for (const fn of ["Finance", "Operations", "People"]) is("size50", fn);
  if (/PE-backed|family/i.test(ownershipOf(s, companyId, seatsAt(g, companyId)) ?? "")) is("owned", "Executive");
  if (rec?.top?.kind === "interim") is("stand-in", "Executive");

  return { facts: out, know, asked: open.some((r) => !postingFullTime(r.t)), jobs: !!board };
}

/** Who runs the company: the top leader its team page names. */
function topKnow(rec: NonNullable<State["leaders"]>[string] | null, nowMs: number): FnKnow {
  const t = rec?.top;
  if (t && t.kind === "full-time") return { s: "full-time", how: t.how, level: "C-level", confirmed: true };
  const at = fnKnow(rec, undefined, "Executive", nowMs);
  return t && at.s !== "full-time" && (t.kind === "fractional" || t.kind === "interim") ? { s: "fractional", level: "C-level", kind: t.kind } : at;
}
