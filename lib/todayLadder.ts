/**
 * Home is never empty (owner, Dec 30, 2026): the companies that fill the day up to DAY_PICKS after Crystal Ball's own news
 * (lib/dayList.ts asks, for the page alone: the emails, Slack, Crystal Ball and the connector keep their own rules).
 *
 * The steps, best first. A company stands on the first one it meets:
 *   signs    fits the ideal client and is in set-up's list "Showing signs they may need ..." (app/onboard/firstView.ts, the same rule)
 *   hiring   fits, and is hiring for the member's function or one that usually comes before it
 *   hired    fits, and hired fractionals before in other functions
 *   like     like the member's own clients, most alike first (the rule of set-up's "like your past clients")
 *   fits     fits, with nothing more on file
 *   near 1-5 misses only how it sells; then its size too; its revenue; its industry; its country
 *   led      fits, and a full-time leader holds the member's function: after the near fits that miss least. One that does not
 *            fit either ("taken") comes last of all. The function is never what a near fit gives up
 * Inside a step a company the member can reach (a warm path, someone on file who decides) goes first.
 *
 * Two readings of the same rules. `bookSteps` reads every company once from the state, for everyone, and says where each one
 * likely stands. `standing` reads the member's own record of the few that are looked at, and alone decides the step and
 * writes the words, so a pick says nothing the member's table does not. scripts/test-never-empty.mts checks the two agree.
 *
 * The day's companies are kept with the member's move log (MoveLog.fill): the same all day, and none again until the rest were
 * shown. Server side only.
 */
import { crystalFits, fitParts, icpIsBlank, ICP_KEYS, type FitFacts } from "./idealClient";
import { ENOUGH, FIRST_WINDOW, WIDER_WINDOW } from "@/app/onboard/firstView";
import { fnLeader, hireMonth, monthsAgo } from "./hired";
import { numWord } from "./firstReply";
import { fnWord } from "./read/leaderStatus";
import { companyFacts, isHireRaw, isLeaderRaw } from "./radar/signals";
import { beforeSteps, profileOf as radarProfile } from "./radar/match";
import { isOut } from "./radar/out";
import { runSliced } from "./radar/steps";
import { isFractionalLead, isFullTimeLead } from "./leaders/types";
import { TOP_TITLE } from "./decidesTitle";
import { bestBuyer } from "./moves";
import { STEP_EVERY, type Steps } from "./stepping";
import { loadSeed, loadState, keepFill, memberByToken, moveState, tableInternals as T, viewPatch, type Member, type Seed, type State } from "./table";
import { warmFor } from "./movesView";
import { warmLayersKept } from "./paths/layers";
import type { CompanyRec, Icp, IcpKey, Me } from "./tableTypes";
import { coFitFacts, deriveAll, fullTimeLead, hiresOf, isFirm, isLeaderHire, likeTest, namedFn, rowsFor, shown, toggleTest, type CoInfo } from "@/app/post/model";
import { profileOf as likeProfile, rankLike } from "@/app/post/find/lookalikes";

/** Home shows this many companies a day when Merlin has them. */
export const DAY_PICKS = 5;
/** The records looked at together: enough that the ones to reach first are found in one read. */
const LOOK = 40;
/** Picks with the same kind of reason in one day, while there are others. */
const SAME = 3;
/** Records are read this many times at most for each kind while looking for another reason: a long list never holds Home up. */
const MIX_READS = 2;
/** The rungs that say the same thing to the member: a fractional was hired there. */
const kindOf = (r: Rung) => (r === "signs" ? "hired" : r);
/** What a pick tells the member, whatever its rung: a near fit may have only a hire to tell of, or nothing at all (null). */
const tells = (x: Stand): string | null => (/You haven't added .+ yet\.$/.test(x.head) ? null : / hired /.test(x.head) ? "hired" : / matches your ideal client on /.test(x.head) ? "near" : kindOf(x.rung));
/** A reading of every company serves this long after someone saved something: the member's own record is read fresh each time. */
const BOOK_MS = 300_000;

export type Rung = "signs" | "hiring" | "hired" | "like" | "fits" | "near1" | "near2" | "near3" | "led" | "near4" | "near5" | "taken";
export const RUNGS: readonly Rung[] = ["signs", "hiring", "hired", "like", "fits", "near1", "near2", "near3", "led", "near4", "near5", "taken"];
/** What a near fit may miss, step by step: how it sells first, then size, revenue, industry, and the country last. */
const DROPS: Partial<Record<IcpKey, number>> = { employees: 2, revenue: 3, industries: 4, countries: 5 };
/** 0: it misses nothing the ideal client asks. 1 to 5: the near step that forgives all it misses; 5 too when nothing matches. */
export function nearStep(icp: Icp | null, facts: FitFacts): number {
  const p = fitParts(icp, facts);
  const missed = ICP_KEYS.filter((k) => p[k] === false);
  if (!ICP_KEYS.some((k) => p[k] === true)) return 5;
  return missed.reduce((n, k) => Math.max(n, DROPS[k] ?? 1), 0);
}

/* ---------- every company, read once for everyone ---------- */

interface Co {
  id: string;
  kind: number;
  region: string | null;
  /** Leadership hires still going: function and start month. */
  hires: { fn: string | null; ym: string | null }[];
  /** Functions it hired a fractional in, by seat or on its own site. */
  hired: string[];
  /** Hires of leaders, ended ones too. */
  hiring: string[];
  /** Functions with a seat on file that is neither (a closed posting, a story). */
  story: string[];
  full: string[];
  leaders: boolean;
  /** Someone at the top is on file there. */
  top: boolean;
}
export interface Book {
  at: number;
  seed: Seed;
  cos: Co[];
  /** The facts an ideal client reads, each kind once. */
  kinds: FitFacts[];
  /** What Merlin suggests comes before each function, for a member who did not say (set-up's own list): worked out once while this is kept. */
  before: Map<string, Promise<string[]>>;
}
let book: Book | null = null;
let making: { seed: Seed; v: Promise<Book> } | null = null;
/** For the checks, which change every company at once. */
export const forgetBook = (): void => void ((book = null), (making = null));

export async function bookOf(seed: Seed, s: State, nowMs = Date.now()): Promise<Book> {
  if (book?.seed === seed && Math.abs(nowMs - book.at) < BOOK_MS) return book;
  if (making?.seed === seed) return making.v;
  const v = runSliced(bookSteps(seed, s, nowMs), "home.companies").then((b) => ((book = b), b));
  making = { seed, v };
  return v.finally(() => {
    if (making?.v === v) making = null;
  });
}
export function* bookSteps(seed: Seed, s: State, nowMs: number): Steps<Book> {
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const firms = T.firmsInReview(seed, s);
  const by = new Map<string, Co>();
  const kinds: FitFacts[] = [];
  const kindAt = new Map<string, number>();
  let n = 0;
  for (const c of g.companies.values()) {
    if ((++n & STEP_EVERY) === 0) yield;
    if (firms.has(c.id) || T.isFirmNode(c, s)) continue;
    const f = companyFacts(g, s, c.id);
    if (!f) continue;
    const facts: FitFacts = { ...(f.fit ?? {}) };
    const key = JSON.stringify(facts);
    let kind = kindAt.get(key);
    if (kind === undefined) (kindAt.set(key, (kind = kinds.length)), kinds.push(facts));
    const leads = Object.entries(s.leaders?.[c.id]?.functions ?? {});
    const frac = leads.filter(([, l]) => isFractionalLead(l)).map(([fn]) => fn);
    by.set(c.id, { id: c.id, kind, region: f.region, hires: [], hired: frac, hiring: [], story: [], full: leads.filter(([, l]) => isFullTimeLead(l)).map(([fn]) => fn), leaders: false, top: false });
  }
  const add = (xs: string[], fn: string | null) => void (fn && !xs.includes(fn) && xs.push(fn));
  for (const e of g.engagements.values()) {
    if ((++n & STEP_EVERY) === 0) yield;
    const c = by.get(e.companyId);
    if (!c) continue;
    const fn = T.fnOf(e, s) || null;
    if (isHireRaw(e, s, tracks)) {
      add(c.hired, fn);
      if (isLeaderRaw(e, s, tracks)) {
        c.leaders = true;
        if (T.live(e, s, "status") !== "Ended") c.hires.push({ fn, ym: hireMonth(T.live(e, s, "start")) });
      }
    } else if (T.hiringRole(g, e, s, tracks)) add(c.hiring, fn);
    else add(c.story, fn);
  }
  for (const p of g.contacts.values()) {
    if ((++n & STEP_EVERY) === 0) yield;
    const c = by.get(p.companyId);
    if (c && !c.top && TOP_TITLE.test(T.live(p, s, "title") ?? "")) c.top = true;
  }
  return { at: nowMs, seed, cos: [...by.values()], kinds, before: new Map() };
}

/* ---------- where each one stands for one member ---------- */

export interface Who {
  fn: string | null;
  icp: Icp | null;
  /** The functions that usually come before theirs: their own answer, else Merlin's suggestion. */
  before: readonly string[];
}
/** Set-up's first view, as wide as it had to go inside the ideal client. */
export interface Signs {
  within: number;
  /** No fractional in their function yet. */
  open: boolean;
}
export interface Places {
  signs: Signs;
  by: Map<Exclude<Rung, "like">, Co[]>;
  /** How much of the ideal client each kind of company meets (Book.kinds). */
  met: Int8Array;
}
const inWindow = (c: Co, before: readonly string[], within: number, nowMs: number) => c.hires.some((h) => !!h.fn && before.includes(h.fn) && !!h.ym && monthsAgo(h.ym, nowMs) <= within);
const openTo = (c: Co, fn: string) => c.hired.length > 0 && !c.hired.includes(fn) && !c.hiring.includes(fn) && !c.story.includes(fn);
const takenAt = (c: Co, fn: string | null) => !!fn && c.full.includes(fn);

export function* placesSteps(b: Book, w: Who, nowMs: number): Steps<Places> {
  const mine = namedFn(w.fn);
  const steps = new Uint8Array(b.kinds.length);
  const fits = new Uint8Array(b.kinds.length);
  const met = new Int8Array(b.kinds.length);
  for (let k = 0; k < b.kinds.length; k++) {
    if ((k & STEP_EVERY) === STEP_EVERY) yield;
    steps[k] = nearStep(w.icp, b.kinds[k]);
    fits[k] = crystalFits(w.icp, b.kinds[k]) ? 1 : 0;
    met[k] = metOf(w.icp, b.kinds[k]);
  }
  yield;
  const inside = b.cos.filter((c) => fits[c.kind]);
  // The same widening as set-up's list (firstView): 24 months, then companies with one in the function already.
  const count = (x: Signs) => inside.filter((c) => inWindow(c, w.before, x.within, nowMs) && (!x.open || !mine || openTo(c, mine))).length;
  let signs: Signs = { within: FIRST_WINDOW, open: !!mine };
  let n = count(signs);
  for (const next of [(x: Signs) => ({ ...x, within: WIDER_WINDOW }), (x: Signs) => ({ ...x, open: false })]) {
    if (n >= ENOUGH) break;
    const to = next(signs);
    const m = count(to);
    if (m > n) (signs = to), (n = m);
  }
  yield;
  const by: Places["by"] = new Map(RUNGS.filter((r): r is Exclude<Rung, "like"> => r !== "like").map((r) => [r, []]));
  for (const c of b.cos) {
    const r: Exclude<Rung, "like"> = !fits[c.kind]
      ? takenAt(c, mine) ? "taken" : (`near${steps[c.kind] || 5}` as Rung as Exclude<Rung, "like">)
      : inWindow(c, w.before, signs.within, nowMs) && (!signs.open || !mine || openTo(c, mine)) ? "signs"
      : takenAt(c, mine) && !(mine && c.hiring.includes(mine)) ? "led"
      : c.hiring.some((f) => f === w.fn || w.before.includes(f)) ? "hiring"
      : c.leaders && c.hired.some((f) => f !== w.fn) ? "hired"
      : "fits";
    by.get(r)!.push(c);
  }
  return { signs, by, met };
}

/* ---------- one company, from the member's own record ---------- */

export interface Look extends Who {
  signs: Signs;
  me: Me;
  nowMs: number;
  /** The member's own clients, for "like". */
  like: { tokens: string[]; seeds: CoInfo[]; test: (i: CoInfo) => boolean } | null;
}
export interface Stand {
  rung: Rung;
  /** It meets everything the ideal client asks that is on file. */
  fits: boolean;
  head: string;
  line: string | null;
}
const join = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0] ?? "");
const an = (v: string) => (/^[aeiou]/i.test(v) ? "an" : "a");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const inMonth = (ym: string | null, nowMs: number) => (ym ? ` in ${MONTHS[Number(ym.slice(5, 7)) - 1]}${ym.slice(0, 4) === new Date(nowMs).toISOString().slice(0, 4) ? "" : ` ${ym.slice(0, 4)}`}` : "");
/** What a near fit matches, the parts a member thinks of first. */
const MATCH_WORDS: [IcpKey, string][] = [["industries", "industry"], ["employees", "size"], ["revenue", "revenue"], ["sellsTo", "customers"], ["businessModel", "business model"], ["customerSize", "customer size"], ["motion", "sales motion"], ["dealSize", "deal size"], ["salesCycle", "sales cycle"], ["countries", "country"]];

/** Who holds the member's function there, from the record alone. `taken`: a full-time leader does. */
function seatOf(i: CoInfo, fn: string | null): { line: string | null; taken: boolean } {
  if (!fn) return { line: null, taken: false };
  const full = fullTimeLead(i, fn);
  if (full) return { line: `They have a full-time ${fnWord(fn)} leader.`, taken: true };
  if (i.fnState.hired.includes(fn)) return { line: `They've hired a fractional ${fnWord(fn)} leader before.`, taken: false };
  if (i.leads.some((l) => l.fn === fn && isFractionalLead(l))) return { line: `They have a fractional ${fnWord(fn)} leader now.`, taken: false };
  if (i.hiringFns.includes(fn)) return { line: `Hiring for ${fn} now`, taken: false };
  return { line: null, taken: false };
}

export function standing(i: CoInfo, x: Look): Stand {
  const who = (i.c.hidden ? i.c.shownName : i.c.name) || "This company";
  const mine = namedFn(x.fn);
  const seat = seatOf(i, mine);
  const facts = coFitFacts(i.c);
  const fits = crystalFits(x.icp, facts);
  const row = rowsFor("companies", [i])[0];
  if (fits) {
    const signs = hiresOf(i, [...x.before], x.signs.within, x.nowMs)[0];
    if (signs && x.before.length && (!x.signs.open || !mine || toggleTest("notMine", { ...x.me, function: mine })(row)))
      return { rung: "signs", fits, head: `${who} hired ${fnLeader([shown(signs.cells.function)])}${inMonth(hireMonth(shown(signs.cells.start)), x.nowMs)}.`, line: seat.line };
    const open = i.hiringFns.find((f) => f === x.fn) ?? (seat.taken ? undefined : x.before.find((f) => i.hiringFns.includes(f)));
    if (open) return { rung: "hiring", fits, head: `${who} is hiring for ${open}.`, line: open === mine ? null : seat.line };
    const past = i.engs.filter((e) => isLeaderHire(e) && !e.yours && shown(e.cells.function) !== x.fn && !!shown(e.cells.function));
    if (past.length && !seat.taken) return { rung: "hired", fits, head: past.length === 1 ? `${who} has hired ${fnLeader([namedFn(shown(past[0].cells.function))])}.` : `${who} has hired ${numWord(past.length).toLowerCase()} fractional leaders.`, line: mine && seat.line === `They've hired a fractional ${fnWord(mine)} leader before.` ? `They've hired a fractional ${fnWord(mine)} leader too.` : seat.line };
  }
  if (x.like && row && !seat.taken && x.like.test(i)) {
    const r = rankLike([row], x.like.tokens, x.like.seeds, !!x.me.like2)[0];
    if (r?.like) return { rung: "like", fits, head: `${who} is similar to your client ${r.like}.`, line: /^Same /.test(r.why) && r.why.length <= 60 ? `${r.why}.` : seat.line };
  }
  if (fits) return { rung: seat.taken ? "led" : "fits", fits, head: `${who} fits your ideal client.`, line: seat.line };
  const p = fitParts(x.icp, facts);
  const met = MATCH_WORDS.filter(([k]) => p[k] === true).map(([, v]) => v).slice(0, 2);
  const near = seat.taken ? "taken" : (`near${nearStep(x.icp, facts) || 5}` as Rung);
  if (met.length) return { rung: near, fits, head: `${who} matches your ideal client on ${join(met)}.`, line: seat.line };
  const hires = i.fnState.hired.filter((f) => !!namedFn(f));
  if (hires.length) return { rung: near, fits, head: `${who} has hired ${fnLeader([hires[0]])}.`, line: seat.line === `They've had ${fnLeader([hires[0]])} before.` ? null : seat.line };
  // Nothing to say of it but that it is new to them.
  const bare = `You haven't added ${who === "This company" ? "this company" : who} yet.`;
  return { rung: near, fits, head: mine ? (seat.taken ? `${who} has a full-time ${fnWord(mine)} leader.` : i.hiringFns.includes(mine) ? `${who} is hiring for ${mine}.` : bare) : bare, line: null };
}

/* ---------- the day's companies ---------- */

export interface Fill {
  id: string;
  rec: CompanyRec;
  stand: Stand;
  warm: boolean;
}
export interface FillAsk {
  me: Me;
  tz: string;
  today: string;
  nowMs: number;
  /** Shown today already (public ids): Crystal Ball's own. */
  shown: readonly string[];
  /** The member added these today: they keep their places. */
  added: ReadonlySet<string>;
  /** How many in all. Left out: DAY_PICKS. */
  most?: number;
}

/** The day's companies after the news, in order, and whether they are new to the member's log (then `keep` saves them). */
export async function fillsFor(token: string, x: FillAsk): Promise<{ fills: Fill[]; keep: (() => Promise<void>) | null }> {
  const none = { fills: [], keep: null };
  const need = (x.most ?? DAY_PICKS) - x.shown.length;
  if (need <= 0 || !x.me.function || icpIsBlank(x.me.icp ?? null)) return none;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  const st = m && (await moveState(token, x.nowMs, x.tz));
  if (!m || !st) return none;
  const g = T.graph(seed, s);
  const log = s.moves?.[m.id]?.fill;
  const pub = (id: string) => T.pubId(id);
  const outs = s.radar?.members?.[m.id]?.out ?? {};
  const gone = new Set([...(x.me.ui3Hidden ?? []), ...Object.keys(outs).filter((id) => isOut(outs[id], null)).map(pub), ...x.shown]);
  // Theirs to add still, or added from here today.
  const may = (id: string) => !gone.has(id) && (!st.hidden.has(id) || x.added.has(id));
  const same = log?.day === x.today;
  const kept = same ? log.ids.map(pub).filter((id) => may(id)) : [];
  const p = radarProfile(seed, s, m.id, x.me.function, { suggest: false });
  const who: Who = { fn: x.me.function, icp: x.me.icp ?? null, before: p.before.length ? p.before : await suggestedOf(seed, s, x.me.function, x.nowMs) };
  const places = await placesFor(seed, s, who, x.nowMs);
  const look: Look = { ...who, signs: places.signs, me: x.me, nowMs: x.nowMs, like: null };
  const read = async (ids: string[]) => new Map(ids.length ? deriveAll((await viewPatch(token, ids, { max: ids.length }))?.companies ?? []).map((i) => [i.c.id, i] as const) : []);
  /** Their clients, read once and only when a step asks who is like them. */
  const likes = async () => {
    const mine = (x.me.clients ?? []).map((c) => c.id);
    if (look.like || !mine.length) return;
    const seeds = [...(await read(mine.slice(0, LOOK))).values()].filter((i) => !i.c.hidden);
    const tokens = likeProfile(seeds, x.me.ideal?.dropped, !!x.me.like2);
    const test = likeTest(tokens, x.me.icp?.countries ?? [], !!x.me.like2);
    if (seeds.length && tokens.length) look.like = { tokens, seeds, test: (i) => rowsFor("companies", [i]).some(test) };
  };
  const out: Fill[] = [];
  const had = new Set<string>();
  const take = (i: CoInfo, stand: Stand, warm: boolean) => void (had.add(i.c.id), out.push({ id: i.c.id, rec: i.c, stand, warm }));

  if (kept.length) {
    if (log!.like) await likes();
    const recs = await read(kept);
    const warm = await warmFor(token, kept, x.nowMs);
    for (const id of kept) if (out.length < need || x.added.has(id)) ((i) => i && !isFirm(i.c) && take(i, standing(i, look), warm.has(id)))(recs.get(id));
  }
  if (out.length < need) {
    const seen = same ? log.seen : [...(log?.seen ?? []), ...(log?.ids ?? [])].filter((id, k, xs) => xs.lastIndexOf(id) === k);
    const again = new Map(seen.map((id, k) => [pub(id), k] as const));
    const ways = warmLayersKept(seed, s, m, x.nowMs)?.cos;
    const near = (c: Co) => (ways?.has(c.id) ? 2 : 0) + (c.top ? 1 : 0);
    const first = (c: Co) => near(c) * 100 + places.met[c.kind] - (takenAt(c, namedFn(x.me.function)) ? 1000 : 0);
    /** Looks at the companies of one step in turn. A company its record puts lower waits there. */
    const wait = new Map<Rung, Set<string>>();
    const looked = new Set<string>([...had, ...kept]);
    const infos = new Map<string, CoInfo>();
    let mix = true;
    /** How many places this turn may fill, and the reason it must not give again. */
    let upTo = need;
    let not: string | null = null;
    const full = (rung: Rung) => out.filter((f) => kindOf(f.stand.rung) === kindOf(rung)).length >= SAME;
    const from = async (rung: Rung, all: readonly { id: string; first: number }[]) => {
      const mine = [...(wait.get(rung) ?? [])].filter((id) => !had.has(id));
      const line = [...all].sort((a, b) => b.first - a.first || (a.id < b.id ? -1 : 1));
      for (let at = 0, reads = 0; out.length < upTo && !(mix && full(rung)) && !((mix || not) && reads >= MIX_READS) && (at < line.length || mine.length); reads++) {
        const ids: string[] = [];
        for (; at < line.length && ids.length < LOOK; at++) {
          const id = pub(line[at].id);
          if (!looked.has(id) && may(id) && !again.has(id)) (looked.add(id), ids.push(id));
        }
        for (const [id, i] of await read(ids)) infos.set(id, i);
        const cands = [...mine.splice(0), ...ids].flatMap((id) => {
          const i = infos.get(id);
          if (!i || isFirm(i.c)) return [];
          const stand = standing(i, look);
          if (RUNGS.indexOf(stand.rung) > RUNGS.indexOf(rung)) return (wait.set(stand.rung, (wait.get(stand.rung) ?? new Set()).add(id)), []);
          return [{ id, i, stand }];
        });
        const warm = await warmFor(token, cands.map((c) => c.id), x.nowMs);
        const reach = (c: (typeof cands)[number]) => (warm.has(c.id) ? 2 : bestBuyer(c.i.c, x.me.function) ? 1 : 0);
        const order = cands.map((c, k) => ({ c, k, reach: reach(c), sure: seatOf(c.i, namedFn(x.me.function)).taken ? 0 : 1, met: metOf(look.icp, coFitFacts(c.i.c)) })).sort((a, b) => b.sure - a.sure || b.reach - a.reach || b.met - a.met || a.k - b.k);
        for (const { c } of order) {
          if (out.length >= upTo || (mix && full(c.stand.rung)) || (not && [not, null].includes(tells(c.stand)))) wait.set(c.stand.rung, (wait.get(c.stand.rung) ?? new Set()).add(c.id));
          else take(c.i, c.stand, warm.has(c.id));
        }
      }
    };
    // The best first, and never one reason all the way down: up to SAME of a kind while a fit has another to give. Then the rest in
    // order, but the last place goes to another reason when the news gave none and every one so far says the same: a near fit's,
    // then, and never a company with a full-time leader in their function while a fit waits.
    const strong = RUNGS.slice(0, RUNGS.indexOf("near1"));
    const walk = async (rungs: readonly Rung[]) => {
      for (const rung of rungs) {
        if (out.length >= upTo) break;
        if (rung === "like") {
          await likes();
          if (look.like) await from(rung, alike(await bookOf(seed, s, x.nowMs), look.like, near));
        } else await from(rung, places.by.get(rung)!.map((c) => ({ id: c.id, first: first(c) })));
      }
    };
    const only = () => ((k) => (x.shown.length || k.size !== 1 ? null : [...k][0]))(new Set(out.map((f) => tells(f.stand))));
    await walk(strong);
    mix = false;
    if (only() && need > 1) {
      upTo = need - 1;
      await walk(RUNGS);
      upTo = need;
      if ((not = only())) await walk(RUNGS.slice(0, RUNGS.indexOf("led")).filter((r) => kindOf(r) !== not));
      not = null;
    }
    await walk(RUNGS);
    // Every company was shown: the one shown longest ago comes back first.
    if (out.length < need) {
      const back = [...again.keys()].filter((id) => !had.has(id) && may(id)).slice(0, LOOK);
      const recs = await read(back);
      const warm = await warmFor(token, back, x.nowMs);
      for (const id of back) ((i) => i && !isFirm(i.c) && out.length < need && take(i, standing(i, look), warm.has(id)))(recs.get(id));
    }
    // One put away today keeps its place: Undo brings it back there.
    const ids = [...new Set([...(same ? log.ids : []), ...out.flatMap((f) => T.companyOf(g, f.id) ?? [])])];
    if (same && ids.length === log.ids.length) return { fills: out, keep: null };
    const news = x.shown.flatMap((id) => T.companyOf(g, id) ?? []);
    const like = !!look.like && out.some((f) => f.stand.rung === "like");
    return { fills: out, keep: () => keepFill(token, { day: x.today, ids, seen: [...new Set([...seen, ...news])], ...(like || (same && log.like) ? { like: true as const } : {}) }) };
  }
  return { fills: out, keep: null };
}
/** What the ladder says of these companies (records the member may see): for a page that keeps its own list (lib/firstdayPage.ts). */
export async function standsOf(token: string, me: Me, recs: readonly CompanyRec[], nowMs: number): Promise<Map<string, Stand>> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m || !me.function || !recs.length) return new Map();
  const p = radarProfile(seed, s, m.id, me.function, { suggest: false });
  const who: Who = { fn: me.function, icp: me.icp ?? null, before: p.before.length ? p.before : await suggestedOf(seed, s, me.function, nowMs) };
  const look: Look = { ...who, signs: (await placesFor(seed, s, who, nowMs)).signs, me, nowMs, like: null };
  const mine = (me.clients ?? []).map((c) => c.id).slice(0, LOOK);
  const seeds = mine.length ? deriveAll((await viewPatch(token, mine, { max: mine.length }))?.companies ?? []).filter((i) => !i.c.hidden) : [];
  const tokens = likeProfile(seeds, me.ideal?.dropped, !!me.like2);
  if (seeds.length && tokens.length) {
    const test = likeTest(tokens, me.icp?.countries ?? [], !!me.like2);
    look.like = { tokens, seeds, test: (i) => rowsFor("companies", [i]).some(test) };
  }
  return new Map(deriveAll([...recs]).map((i) => [i.c.id, standing(i, look)] as const));
}
/** What of the ideal client it meets, less what it misses. */
const metOf = (icp: Icp | null, facts: FitFacts) => ((p) => ICP_KEYS.filter((k) => p[k] === true).length * 2 - ICP_KEYS.filter((k) => p[k] === false).length)(fitParts(icp, facts));

async function suggestedOf(seed: Seed, s: State, fn: string, nowMs: number): Promise<string[]> {
  const { before } = await bookOf(seed, s, nowMs);
  let v = before.get(fn);
  if (!v) before.set(fn, (v = runSliced(beforeSteps(seed, s, fn), "home.before"))), v.catch(() => before.delete(fn));
  return v;
}
/** Where everyone stands for this kind of member, kept while the reading of the companies is. */
const placed = new WeakMap<Book, Map<string, { day: string; v: Places }>>();
async function placesFor(seed: Seed, s: State, w: Who, nowMs: number): Promise<Places> {
  const b = await bookOf(seed, s, nowMs);
  let by = placed.get(b);
  if (!by) placed.set(b, (by = new Map()));
  const k = JSON.stringify([w.fn, w.icp, w.before]);
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const hit = by.get(k);
  if (hit?.day === day) return hit.v;
  const v = await runSliced(placesSteps(b, w, nowMs), "home.fill");
  if (by.size >= 50) by.delete(by.keys().next().value!);
  by.set(k, { day, v });
  return v;
}

/** The companies that share the most with the member's clients, by the facts every company has. The rule itself is asked of each record. */
function alike(b: Book, like: NonNullable<Look["like"]>, near: (c: Co) => number): { id: string; first: number }[] {
  const vals = new Map<string, Set<string>>();
  for (const t of like.tokens) ((at) => at > 0 && vals.set(t.slice(0, at), (vals.get(t.slice(0, at)) ?? new Set()).add(t.slice(at + 1))))(t.indexOf(":"));
  const share = (k: string, xs: readonly (string | null)[] | undefined) => (xs?.some((v) => v && vals.get(k)?.has(v)) ? 1 : 0);
  const kinds = b.kinds.map((f) => 2 * share("i", f.industries) + 2 * share("s", f.sellsTo) + share("e", f.employees) + share("r", f.revenue) + share("c", f.customerSize) + share("b", f.businessModel));
  return b.cos.flatMap((c) => {
    const n = kinds[c.kind];
    return n < 2 ? [] : [{ id: c.id, first: 10 * (n + share("g", [c.region]) + share("f", c.hired)) + near(c) }];
  });
}
