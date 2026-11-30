/**
 * Fact-check of Crystal Ball on the real seed (data/intel-seed.json, git-ignored, never committed):
 * for past cutoff months, rebuild only what was knowable then, run the predictor as it is
 * (lib/radar/match.ts scoreFor, lib/radar/predict.ts), and count what happened in the 3, 6 and 12
 * months after. Prints COUNTS AND RATES ONLY: never a company, a person, a title or an id. Writes
 * nothing. Not part of the test run (scripts/test-all.sh): it needs the private seed.
 *
 *   npx tsx scripts/analysis/cb-backtest.mts [--fit best|any] [--lead unknown|none] [--months 24] [--no-dec] [--same-holder]
 *
 * WHAT IT CAN AND CANNOT REBUILD (read this before any number below)
 *   The seed holds seats: a company, a function, a type, a start, an end, a status, and a one-way
 *   key for who held it. Nothing else in Crystal Ball has a history in it:
 *     rebuilt at each cutoff   adjacent (a fractional hire in another function), tenure (an active
 *                              seat 12 to 24 months in), rehire (a seat that ended 3 to 24 months
 *                              ago), seat (a seat in the member's function that just ended).
 *     NOT rebuilt (no history) role, departure, arrival, sales-build, team-build, headcount,
 *                              funding, gap: open roles, team pages, career feeds, size changes and
 *                              filings live in the running state and were never dated back. They
 *                              count 0 here, so this back-test says nothing about them.
 *     leaks from today         a company's size, revenue band (the model's "stage"), industry and
 *                              country are today's values, used at every cutoff. Ownership is not
 *                              on file at all (every company reads as the blend).
 *     hindsight                every seat came into Merlin in November 2026. "Known at the cutoff"
 *                              means "had started by then", not "Merlin had it by then".
 *   Dates: a seat still going has a start month; an ended seat has a start YEAR and an end YEAR
 *   only. So (lib/radar/backtest.ts):
 *     - a seat is known at a cutoff only when it certainly started before it (a year alone: an
 *       earlier year). The predictor then reads a year alone as its December, as production does.
 *     - a hit is a seat that certainly started in the window. A year alone can only be a hit in a
 *       12-month window that starts in January. Monthly cutoffs therefore see only the seats that
 *       are still going today: their hit rates are floors, and comparisons (lift) are fairer than
 *       the rates themselves. The January cutoffs (12 months, every dated seat) are the cleanest.
 *     - seats that could not be placed are counted apart ("unsure") and never used.
 *   A hit is a NEW fractional or interim leadership seat at the company, in the member's function,
 *   held by someone who held no earlier seat there (the same person's second line at a company is
 *   a title change, not new demand; --same-holder counts those too). "A fractional role posted"
 *   cannot be an outcome: the seed has almost no postings.
 *   Every company in the seed hired a fractional at some point (that is how it got in). There is
 *   no list of companies that never did, so the base rate is "among companies already known to
 *   have hired one by the cutoff", not "among all companies". Coverage is by person (the
 *   fractionals whose seats were read), so a company's second seat is on file only when that
 *   second fractional was read too: repeat hiring is undercounted, most at older cutoffs.
 *   Cutoffs overlap (the same seat is scored at many months): n is company-function-months, not
 *   independent trials. Intervals are therefore too narrow; read them as a lower bound on noise.
 */
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const flag = (k: string) => process.argv.includes(k);
const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : d;
};
const FIT = arg("--fit", "best") as "best" | "any";
const LEAD = arg("--lead", "unknown") as "unknown" | "none";
const MONTHS = Number(arg("--months", "24"));
const NO_DEC = flag("--no-dec");
const SAME_HOLDER = flag("--same-holder");
const HORIZONS = [3, 6, 12] as const;

const seedPath = process.env.RN_INTEL_SEED || path.resolve(process.cwd(), "data/intel-seed.json");
if (!existsSync(seedPath)) {
  console.log("No data/intel-seed.json here: the back-test runs on the real seed only.");
  process.exit(0);
}
const dir = mkdtempSync(path.join(tmpdir(), "rn-cbcheck-"));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: {} }));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: seedPath, RN_LOGO_LOOKUP: "off", RN_ID_SECRET: process.env.RN_ID_SECRET || "cbcheck" });
globalThis.fetch = (async () => new Response("no network", { status: 599 })) as typeof fetch;

async function main() {
  const t = await import("../../lib/table");
  const S = await import("../../lib/radar/signals");
  const P = await import("../../lib/radar/predict");
  const M = await import("../../lib/radar/match");
  const B = await import("../../lib/radar/backtest");
  const { FUNCTIONS } = await import("../../lib/tableFields");
  type Tally = import("../../lib/radar/backtest").Tally;
  type Span = import("../../lib/radar/backtest").Span;
  type RawSignal = import("../../lib/radar/signals").RawSignal;
  type Band = "High" | "Medium" | "Low";
  const T = t.tableInternals;
  const seed = await t.loadSeed();
  const s = await t.loadState();
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const firms = T.firmsInReview(seed, s);
  const FNS = FUNCTIONS.filter((f) => f !== "Other");
  const holderKey = new Map<string, string>();
  for (const e of seed.engagements) if ((e as { holderKey?: string }).holderKey) holderKey.set(e.id, (e as { holderKey?: string }).holderKey!);

  /* ---------- the seats, as the predictor reads them ---------- */
  interface Seat {
    id: string;
    co: string;
    fn: string | null;
    lead: boolean;
    start: Span | null;
    startRaw: string | null;
    end: Span | null;
    endRaw: string | null;
    type: string | null;
    holder: string | null;
    source: string | null;
    stage: string | null;
  }
  const seats: Seat[] = [];
  const byCo = new Map<string, Seat[]>();
  const facts = new Map<string, NonNullable<ReturnType<typeof S.companyFacts>>>();
  for (const e of g.engagements.values()) {
    if (firms.has(e.companyId) || !S.isHireRaw(e, s, tracks)) continue;
    const co = facts.get(e.companyId) ?? S.companyFacts(g, s, e.companyId);
    if (!co) continue;
    facts.set(e.companyId, co);
    const fn = T.fnOf(e, s);
    const startRaw = T.live(e, s, "start");
    const endRaw = T.live(e, s, "end");
    const x: Seat = {
      id: e.id,
      co: e.companyId,
      fn: fn && fn !== "Other" ? fn : null,
      lead: S.isLeaderRaw(e, s, tracks),
      start: P.monthSpan(startRaw),
      startRaw,
      end: P.monthSpan(endRaw),
      endRaw,
      type: T.live(e, s, "type"),
      holder: holderKey.get(e.id) ?? null,
      source: (e as { source?: string }).source ?? null,
      stage: S.stageOf(s, e, co.revenue),
    };
    if (NO_DEC && x.startRaw && /^\d{4}-12$/.test(x.startRaw)) continue;
    seats.push(x);
    const l = byCo.get(x.co) ?? [];
    l.push(x);
    byCo.set(x.co, l);
  }
  const built = new Date(seed.builtAt);
  /** The last full month of data: the month before the seed was built. */
  const LAST = built.getUTCFullYear() * 12 + built.getUTCMonth() - 1;
  const monthDated = (x: Seat) => !!x.start && x.start.from === x.start.to;
  const dated = seats.filter((x) => x.lead && x.start);
  console.log("=== 0. What is on file ===");
  console.log(`Companies with a fractional seat: ${byCo.size}. Seats (fractional work, not a firm's service): ${seats.length}; leadership seats with a start: ${dated.length} (${dated.filter(monthDated).length} with a month, ${dated.filter((x) => !monthDated(x)).length} with a year alone).`);
  console.log(`Seed built ${seed.builtAt.slice(0, 7)}; last full month ${B.ymOf(LAST)}. Fit: ${FIT}. Leadership: ${LEAD}. ${NO_DEC ? "December-dated starts left out. " : ""}${SAME_HOLDER ? "The same person's later seat counts as a hit." : "A hit is a seat held by someone new to the company."}`);
  console.log(`Open-role tracks in the seed: ${tracks.size}. Ownership on file: ${[...g.companies.values()].filter((c) => T.live(c, s, "ownership")).length} companies. Team pages, career feeds, size history, funding filings: none in the seed.`);
  const perCo = new Map<number, number>();
  for (const l of byCo.values()) {
    const k = Math.min(4, l.filter((x) => x.lead && x.start).length);
    perCo.set(k, (perCo.get(k) ?? 0) + 1);
  }
  console.log(`Dated leadership seats per company: ${[...perCo.entries()].sort((a, b) => a[0] - b[0]).map(([k, n]) => `${k === 4 ? "4+" : k}: ${n}`).join(", ")}.`);
  const decShare = dated.filter(monthDated).filter((x) => x.start!.from % 12 === 11).length / Math.max(1, dated.filter(monthDated).length);
  console.log(`Month-dated starts that fall in December: ${(100 * decShare).toFixed(1)}% (an even spread is 8.3%: some "December" starts are a year alone, read as December upstream).`);

  /* ---------- the predictor at a cutoff ---------- */
  const scoreMemo = new Map<string, { score: number; band: Band; how: string } | null>();
  const icpOf = (co: (typeof facts extends Map<string, infer V> ? V : never)) => {
    const icp = { industries: co.industry ? [co.industry] : [], employees: co.employees ? [co.employees] : [], revenue: co.revenue ? [co.revenue] : [], countries: co.country ? [co.country] : [] };
    return icp.industries.length + icp.employees.length + icp.revenue.length + icp.countries.length ? icp : null;
  };
  interface Pred {
    score: number;
    band: Band;
    kinds: Map<string, Band>;
    how: Set<string>;
  }
  const BAND_RANK: Record<Band, number> = { High: 2, Medium: 1, Low: 0 };

  /** Every signal the seed can rebuild for one company at cutoff month `k`, from seats that had certainly started. */
  function signalsAt(companyId: string, k: number): { sigs: RawSignal[]; known: Seat[] } {
    const all = byCo.get(companyId) ?? [];
    const known = all.filter((x) => B.startedBefore(x.start, k) === "yes");
    if (!known.length) return { sigs: [], known };
    const co = facts.get(companyId)!;
    const nowMs = B.cutoffMs(k);
    const at = new Date(nowMs).toISOString();
    const hiredFns = [...new Set(known.map((x) => x.fn).filter((x): x is string => !!x))];
    const activeFns = [...new Set(known.filter((x) => B.endedBefore(x.end, k) !== "yes").map((x) => x.fn).filter((x): x is string => !!x))];
    const lead = LEAD === "none" ? { teamAt: at, ft: {} } : undefined;
    const base = (x: Seat) => ({ at, atMs: nowMs, companyId, engagementId: x.id, fn: x.fn, title: null, co, hiredFns, activeFns, stage: x.stage, owner: null, ...(lead ? { lead } : {}) });
    const sigs: RawSignal[] = [];
    for (const x of known) {
      if (!x.lead || !x.fn || !x.start) continue;
      // adjacent: a leadership hire whose start (a year alone read as its December, lib/hired.ts hireMonth) is in the last 18 months.
      const ym = B.ymOf(x.start.to);
      const ago = k - x.start.to;
      if (ago >= 0 && ago <= S.HIRE_FRESH_MONTHS) sigs.push({ ...base(x), key: `hire:${x.id}`, kind: "adjacent", ym });
      // tenure: a fractional seat with a start month, still going at the cutoff, 12 to 24 months in.
      const going = B.endedBefore(x.end, k) === "no";
      if (going && monthDated(x) && (!x.type || x.type === "Fractional")) {
        const months = k - x.start.from;
        if (months >= P.TENURE_MARKS[0] && months <= P.TENURE_UNTIL) {
          const mark = [...P.TENURE_MARKS].reverse().find((m) => months >= m)!;
          sigs.push({ ...base(x), key: `tenure:${x.id}`, kind: "tenure", tenure: { start: x.startRaw!, months, mark } });
        }
      }
      // seat and rehire: a seat that had certainly ended (a year alone read as its December, as signals.ts endedSeat does).
      if (x.end && x.endRaw && B.endedBefore(x.end, k) === "yes") {
        const since = k - x.end.to;
        if (since >= 0 && since <= S.END_FRESH_MONTHS) sigs.push({ ...base(x), key: `end:${x.id}`, kind: "seat", endReason: null });
        if (since >= P.REHIRE_MONTHS[0] && k <= x.end.from + P.REHIRE_MONTHS[1]) sigs.push({ ...base(x), key: `rehire:${x.id}`, kind: "rehire", endReason: null, ended: { end: x.endRaw, months: since } });
      }
    }
    return { sigs, known };
  }

  /** The best the predictor says for a member in `fn` about one company at cutoff `k`, or null: not in their ball. */
  function predict(companyId: string, fn: string, sigs: RawSignal[], k: number, counts: import("../../lib/radar/predict").TransitionCounts): Pred | null {
    const co = facts.get(companyId)!;
    const icp = FIT === "best" ? icpOf(co) : null;
    const profile = { memberId: "mem_backtest", fn, icp, before: [], beforeFromMember: false, ...(icp ? {} : { any: true }) };
    let out: Pred | null = null;
    for (const sig of sigs) {
      const key = [k, sig.kind, sig.fn, fn, sig.stage, co.employees, co.model, icp ? 1 : 0, sig.ym, sig.tenure?.start, sig.ended?.end, sig.hiredFns.includes(fn), (sig.activeFns ?? []).includes(fn)].join("|");
      let r = scoreMemo.get(key);
      if (r === undefined) {
        const x = M.scoreFor(sig, profile, { counts, nowMs: B.cutoffMs(k) });
        r = x ? { score: x.score, band: x.band, how: x.kind !== "adjacent" ? (x.kind === "rehire" ? (sig.fn === fn ? "rehire: same function" : "rehire: next function") : x.kind) : /has passed/.test(x.whyNow) ? "adjacent: window passed" : /(usually|sometimes) follows/.test(x.whyNow) ? "adjacent: a research rule" : "adjacent: no rule (matrix)" } : null;
        scoreMemo.set(key, r);
      }
      if (!r) continue;
      out ??= { score: 0, band: "Low", kinds: new Map(), how: new Set() };
      if (r.score > out.score) (out.score = r.score), (out.band = r.band);
      const was = out.kinds.get(sig.kind);
      if (!was || BAND_RANK[r.band] > BAND_RANK[was]) out.kinds.set(sig.kind, r.band);
      out.how.add(`${r.how} · ${r.band}`);
    }
    return out;
  }

  /* ---------- outcomes ---------- */
  /** Seats that started in [k, k + h) at a company, by certainty; `known`: the seats known at the cutoff (their holders are not new). */
  function outcomes(companyId: string, k: number, h: number, known: Seat[]) {
    const holders = new Set(known.map((x) => x.holder).filter(Boolean));
    const knownIds = new Set(known.map((x) => x.id));
    const yes: Seat[] = [];
    let unsure = 0;
    let samePerson = 0;
    for (const x of byCo.get(companyId) ?? []) {
      if (!x.lead || knownIds.has(x.id)) continue;
      const in_ = B.startedIn(x.start, k, h);
      if (in_ === "no") continue;
      if (!SAME_HOLDER && x.holder && holders.has(x.holder)) {
        if (in_ === "yes") samePerson++;
        continue;
      }
      if (in_ === "yes") yes.push(x);
      else unsure++;
    }
    return { yes, unsure, samePerson };
  }

  interface Run {
    base: Tally;
    band: Record<string, Tally>;
    kind: Record<string, Tally>;
    how: Record<string, Tally>;
    /** What the predictor does not read: the function's own history there, and months since the last hire. */
    own: Record<string, Tally>;
    since: Record<string, Tally>;
    naive: Tally;
    /** Company level: any new seat, in any function. */
    coBase: Tally;
    coFlag: Tally;
    coFlagMail: Tally;
    /** Recall over hires (company-function pairs with a new seat). */
    hires: number;
    firstSeat: number;
    knownHires: number;
    flagged: Record<string, number>;
    coFlaggedOther: number;
    missWhy: Record<string, number>;
    unsure: number;
    samePerson: number;
    cutoffs: number;
    hitCos: Set<string>;
  }
  const newRun = (): Run => ({ base: B.tally(), band: {}, kind: {}, how: {}, own: {}, since: {}, naive: B.tally(), coBase: B.tally(), coFlag: B.tally(), coFlagMail: B.tally(), hires: 0, firstSeat: 0, knownHires: 0, flagged: {}, coFlaggedOther: 0, missWhy: {}, unsure: 0, samePerson: 0, cutoffs: 0, hitCos: new Set() });
  const bumpT = (m: Record<string, Tally>, key: string, hit: boolean) => B.add((m[key] ??= B.tally()), hit);
  const bump = (m: Record<string, number>, key: string, n = 1) => (m[key] = (m[key] ?? 0) + n);

  const points = S.seatPoints(seed, s);
  /** Score every known company at cutoff `k` and add the results to `runs` (one per horizon whose window is complete). */
  function scoreCutoff(k: number, runs: Map<number, Run>) {
    const hs = [...runs.keys()].filter((h) => B.windowComplete(k, h, LAST));
    if (!hs.length) return;
    scoreMemo.clear();
    const counts = P.countTransitions(points, k);
    for (const h of hs) runs.get(h)!.cutoffs++;
    for (const companyId of byCo.keys()) {
      const { sigs, known } = signalsAt(companyId, k);
      const outs = new Map(hs.map((h) => [h, outcomes(companyId, k, h, known)]));
      if (!known.length) {
        // Not on file at the cutoff: its first seat cannot be flagged from seats. Counted for recall only.
        for (const h of hs) {
          const o = outs.get(h)!;
          const fns = new Set(o.yes.map((x) => x.fn).filter(Boolean));
          runs.get(h)!.hires += fns.size;
          runs.get(h)!.firstSeat += fns.size;
        }
        continue;
      }
      const hiredFns = new Set(known.map((x) => x.fn).filter(Boolean));
      const recent = known.some((x) => x.lead && x.fn && x.start && k - x.start.to <= S.HIRE_FRESH_MONTHS);
      const preds = new Map<string, Pred | null>(FNS.map((fn) => [fn, sigs.length ? predict(companyId, fn, sigs, k, counts) : null]));
      const anyFlag = [...preds.values()].some((p) => p);
      const anyMail = [...preds.values()].some((p) => p && p.band !== "Low");
      const lastStart = Math.max(...known.filter((x) => x.start).map((x) => x.start!.to));
      const leadKnown = known.filter((x) => x.lead && x.start);
      const lastLead = [...leadKnown].sort((a, b) => b.start!.to - a.start!.to)[0];
      /** The function's own history at the company, in words, and (a new function, last hire month-dated) the months since the last hire. */
      const ownOf = (fn: string) => {
        const mine = leadKnown.filter((x) => x.fn === fn).sort((a, b) => b.start!.to - a.start!.to)[0];
        if (!mine) return `never had it, last hire ${k - lastStart <= 18 ? "0-18m ago" : k - lastStart <= 36 ? "19-36m" : "37m+"}`;
        const ended = B.endedBefore(mine.end, k);
        if (ended === "yes") return `had it, ended ${k - mine.end!.to <= 12 ? "0-12m ago" : k - mine.end!.to <= 24 ? "13-24m ago" : "25m+ ago"}`;
        const m = k - mine.start!.to;
        return `had it, going, began ${m < 12 ? "0-11m ago" : m <= 24 ? "12-24m ago" : "25m+ ago"}`;
      };
      const sinceOf = () => {
        if (!lastLead || !monthDated(lastLead)) return null;
        const m = k - lastLead.start!.from;
        return m <= 3 ? "01 to 03 months" : m <= 6 ? "04 to 06" : m <= 9 ? "07 to 09" : m <= 12 ? "10 to 12" : m <= 18 ? "13 to 18" : m <= 24 ? "19 to 24" : m <= 36 ? "25 to 36" : "37 or more";
      };
      const owns = new Map(FNS.map((fn) => [fn, ownOf(fn)]));
      const sinceKey = sinceOf();
      for (const h of hs) {
        const r = runs.get(h)!;
        const o = outs.get(h)!;
        r.unsure += o.unsure;
        r.samePerson += o.samePerson;
        const hitFns = new Set(o.yes.map((x) => x.fn).filter((x): x is string => !!x));
        B.add(r.coBase, o.yes.length > 0);
        if (anyFlag) B.add(r.coFlag, o.yes.length > 0);
        if (anyMail) B.add(r.coFlagMail, o.yes.length > 0);
        if (o.yes.length) r.hitCos.add(companyId);
        for (const fn of FNS) {
          const hit = hitFns.has(fn);
          const p = preds.get(fn) ?? null;
          B.add(r.base, hit);
          bumpT(r.band, p ? p.band : "Not flagged", hit);
          if (p) {
            for (const [kind, band] of p.kinds) (bumpT(r.kind, `${kind} (any band)`, hit), bumpT(r.kind, `${kind} · ${band}`, hit));
            for (const how of p.how) bumpT(r.how, how, hit);
          }
          if (recent && !hiredFns.has(fn)) B.add(r.naive, hit);
          bumpT(r.own, owns.get(fn)!, hit);
          if (sinceKey && !hiredFns.has(fn)) bumpT(r.since, sinceKey, hit);
          if (hit) {
            r.hires++;
            r.knownHires++;
            bump(r.flagged, p ? p.band : "Not flagged");
            if (!p) {
              if (anyMail) r.coFlaggedOther++;
              const since = k - lastStart;
              bump(r.missWhy, `${hiredFns.has(fn) ? "had this function before" : "new function for them"} · last seat started ${since <= 18 ? "18 months ago or less" : since <= 36 ? "19 to 36 months ago" : "over 36 months ago"}`);
            }
          }
        }
      }
    }
  }

  const pc = (k: number, n: number) => (n ? `${((100 * k) / n).toFixed(1)}%` : "n/a");
  function report(title: string, runs: Map<number, Run>) {
    for (const [h, r] of runs) {
      if (!r.cutoffs) continue;
      console.log(`\n--- ${title} · next ${h} months · ${r.cutoffs} cutoff${r.cutoffs === 1 ? "" : "s"} ---`);
      console.log(`Unit: a company known to have hired a fractional by the cutoff, times a member's function (${FNS.length} functions). Hit: a new leadership seat in that function in the window.`);
      console.log(B.HEADER);
      console.log(B.row("Base: every company x function", r.base));
      for (const b of ["High", "Medium", "Low", "Not flagged"]) if (r.band[b]) console.log(B.row(`Band ${b}`, r.band[b], r.base));
      const mail = B.tally();
      for (const b of ["High", "Medium"]) if (r.band[b]) (mail.n += r.band[b].n), (mail.hits += r.band[b].hits);
      console.log(B.row("High or Medium (email, Slack)", mail, r.base));
      console.log(B.row("No model: any hire <=18m, new fn", r.naive, r.base));
      console.log("By signal kind (a pair counts under each kind that fired):");
      for (const key of Object.keys(r.kind).sort()) console.log(B.row(`  ${key}`, r.kind[key], r.base));
      console.log("By what the signal read:");
      for (const key of Object.keys(r.how).sort()) console.log(B.row(`  ${key}`, r.how[key], r.base));
      console.log("Not read by the predictor today. The function's own history at the company:");
      for (const key of Object.keys(r.own).sort()) console.log(B.row(`  ${key}`, r.own[key], r.base));
      console.log("  (going: no end on file before the cutoff, so it may be ending that year; m: months)");
      console.log("A function new to the company, by months since its last hire (the last hire has a start month; the timing curve's claim):");
      for (const key of Object.keys(r.since).sort()) console.log(B.row(`  ${key}`, r.since[key], r.base));
      console.log("Company level (any new leadership seat, any function):");
      console.log(B.row("  Base: every known company", r.coBase));
      console.log(B.row("  In someone's ball (any band)", r.coFlag, r.coBase));
      console.log(B.row("  In an email (High or Medium)", r.coFlagMail, r.coBase));
      const fl = (b: string) => r.flagged[b] ?? 0;
      console.log(`Recall. New seats in the window (company x function): ${r.hires}.`);
      console.log(`  at a company with no earlier seat on file (seat signals cannot see it): ${r.firstSeat} (${pc(r.firstSeat, r.hires)})`);
      console.log(`  at a known company: ${r.knownHires} (${pc(r.knownHires, r.hires)}); ${r.hitCos.size} distinct known companies had a new seat in any function, "Other" included. Of these, flagged for that function beforehand: High ${fl("High")}, Medium ${fl("Medium")}, Low ${fl("Low")}, not flagged ${fl("Not flagged")}.`);
      console.log(`  recall among known companies: any band ${pc(r.knownHires - fl("Not flagged"), r.knownHires)}, High or Medium ${pc(fl("High") + fl("Medium"), r.knownHires)}. Recall over every new seat: any band ${pc(r.knownHires - fl("Not flagged"), r.hires)}, High or Medium ${pc(fl("High") + fl("Medium"), r.hires)}.`);
      console.log(`  not flagged for that function, but the company was in an email for another: ${r.coFlaggedOther}.`);
      console.log(`  the misses at known companies, by what was knowable: ${Object.entries(r.missWhy).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w}: ${n}`).join("; ") || "none"}.`);
      console.log(`  not counted: ${r.unsure} seats whose year alone straddles the window (unsure), ${r.samePerson} later seats by a person already there.`);
    }
  }

  /* ---------- 1. monthly cutoffs, the last MONTHS months ---------- */
  console.log(`\n=== 1. Monthly cutoffs, ${B.ymOf(LAST - MONTHS + 1)} to ${B.ymOf(LAST)} ===`);
  console.log("Hits here are seats with a start MONTH, which are the seats still going today: rates are floors. A window that runs past the data is not scored.");
  const monthly = new Map<number, Run>(HORIZONS.map((h) => [h, newRun()]));
  for (const k of B.cutoffs(LAST - MONTHS + 1, LAST)) scoreCutoff(k, monthly);
  report("Monthly", monthly);

  /* ---------- 2. January cutoffs: 12 months, every dated seat ---------- */
  console.log("\n=== 2. January cutoffs, the calendar year after, every dated seat (a year alone counts) ===");
  const lastJan = Math.floor((LAST - 11) / 12) * 12;
  const pooled = new Map<number, Run>([[12, newRun()]]);
  for (let jan = lastJan - 36; jan <= lastJan; jan += 12) {
    const one = new Map<number, Run>([[12, newRun()]]);
    scoreCutoff(jan, one);
    scoreCutoff(jan, pooled);
    report(`January ${Math.floor(jan / 12)}`, one);
  }
  report("January cutoffs pooled", pooled);

  /* ---------- 3. what was knowable before a hire: candidate signals ---------- */
  console.log("\n=== 3. Candidate signals, from what the seed holds ===");
  console.log("Unit: a known company at a January cutoff (the four above, pooled). Hit: any new leadership seat by someone new, in the calendar year after.");
  console.log("Size, revenue, industry and country are TODAY'S values (a leak: a company that grew after hiring reads as large beforehand).");
  const feat: Record<string, Record<string, Tally>> = {};
  const coBase = B.tally();
  const holderSeats = new Map<string, number>();
  for (const x of seats) if (x.holder) holderSeats.set(x.holder, (holderSeats.get(x.holder) ?? 0) + 1);
  const pairs: Record<string, Record<string, number>> = {};
  const fromN: Record<string, number> = {};
  const toAll: Record<string, number> = {};
  const hitsByCo: Record<string, number> = {};
  let sameFnHits = 0;
  let newFnHits = 0;
  let bothHits = 0;
  const yearsWord = (n: number) => (n <= 0 ? "the year before" : n === 1 ? "2 years before" : "3+ years before");
  for (let jan = lastJan - 36; jan <= lastJan; jan += 12) {
    for (const [companyId, all] of byCo) {
      const known = all.filter((x) => B.startedBefore(x.start, jan) === "yes");
      if (!known.length) continue;
      const o = outcomes(companyId, jan, 12, known);
      const hit = o.yes.length > 0;
      B.add(coBase, hit);
      const co = facts.get(companyId)!;
      const lead = known.filter((x) => x.lead && x.start);
      const f = (name: string, value: string) => bumpT((feat[name] ??= {}), value, hit);
      const year = Math.floor(jan / 12);
      const last = [...lead].sort((a, b) => b.start!.to - a.start!.to)[0];
      const ended = lead.filter((x) => B.endedBefore(x.end, jan) === "yes");
      const going = lead.filter((x) => B.endedBefore(x.end, jan) === "no");
      const lastEnded = [...ended].sort((a, b) => b.end!.to - a.end!.to)[0];
      const fns = new Set(lead.map((x) => x.fn).filter(Boolean));
      f("Earlier leadership seats on file", lead.length >= 3 ? "3 or more" : String(lead.length));
      f("Functions hired before", fns.size >= 2 ? "2 or more" : String(fns.size));
      f("A seat still going at the cutoff", going.length ? "yes" : "no");
      if (last) {
        f("Last seat started", yearsWord(year - 1 - Math.floor(last.start!.to / 12)));
        f("Last seat's type", last.type === "Interim" ? "Interim" : last.type === "Fractional" ? "Fractional" : "Other or none");
        f("Last seat's function", last.fn ?? "Other");
        f("Last seat's source", last.source ?? "none");
        const hs = last.holder ? holderSeats.get(last.holder) ?? 1 : 0;
        f("Seats on file for the last seat's holder (coverage)", hs === 0 ? "no holder key" : hs === 1 ? "1" : hs <= 4 ? "2 to 4" : "5 or more");
      }
      f("Ever had an interim seat", lead.some((x) => x.type === "Interim") ? "yes" : "no");
      f("A seat ended (rehire cycle)", !lastEnded ? "none ended yet" : `last one ended ${yearsWord(year - 1 - Math.floor(lastEnded.end!.to / 12))}`);
      if (lastEnded && lastEnded.start) {
        const len = Math.floor(lastEnded.end!.to / 12) - Math.floor(lastEnded.start.to / 12);
        f("Length of the last ended seat", len <= 0 ? "inside one calendar year" : len === 1 ? "into a second year" : "into a third year or more");
        if (year - 1 - Math.floor(lastEnded.end!.to / 12) <= 0) f("Ended the year before, by length", len <= 0 ? "inside one calendar year" : len === 1 ? "into a second year" : "into a third year or more");
      }
      f("Everything ended, nothing going", going.length === 0 && ended.length > 0 ? "yes" : "no");
      f("Size today (leak)", co.employees ?? "not on file");
      f("Revenue today (leak)", co.revenue ?? "not on file");
      f("Country today", !co.country ? "not on file" : co.country === "United States" ? "United States" : "elsewhere");
      f("Facts on file", co.employees || co.revenue || co.industry ? "yes" : "none (name only)");
      f("Cutoff year (coverage grows)", String(year));
      f("Industry today (leak)", co.industry ?? "not on file");
      if (hit) bump(hitsByCo, companyId);
      // Function pairs: what they had, what came next.
      const had = new Set(lead.map((x) => x.fn).filter((x): x is string => !!x));
      const next = new Set(o.yes.map((x) => x.fn).filter((x): x is string => !!x));
      for (const a of had) bump(fromN, a);
      bump(fromN, "*");
      for (const b of next) {
        bump(toAll, b);
        for (const a of had) bump((pairs[a] ??= {}), b);
      }
      if (hit) {
        const same = [...next].some((b) => had.has(b));
        const fresh = [...next].some((b) => !had.has(b));
        if (same && fresh) bothHits++;
        else if (same) sameFnHits++;
        else newFnHits++;
      }
    }
  }
  console.log(B.HEADER);
  console.log(B.row("Base: every known company", coBase));
  for (const [name, values] of Object.entries(feat)) {
    console.log(`${name}:`);
    for (const [v, x] of Object.entries(values).sort((a, b) => b[1].n - a[1].n).slice(0, 12)) console.log(B.row(`  ${v}`, x, coBase));
  }
  const hc = Object.values(hitsByCo).sort((a, b) => b - a);
  console.log(`\nConcentration: ${hc.length} distinct companies had a hit year; the 10 with the most account for ${hc.slice(0, 10).reduce((a, b) => a + b, 0)} of ${hc.reduce((a, b) => a + b, 0)} hit company-years.`);
  console.log(`Of the company-years with a new seat: the new seat was in a function they had before ${sameFnHits}, in a new function ${newFnHits}, both ${bothHits}.`);
  console.log("Function pairs (had A by the cutoff, a new B seat the year after), 8 or more hits, by lift over B's rate at every known company:");
  const rows: { a: string; b: string; n: number; k: number; lift: number }[] = [];
  for (const [a, m] of Object.entries(pairs)) for (const [b, k] of Object.entries(m)) if (k >= 8) rows.push({ a, b, n: fromN[a], k, lift: k / fromN[a] / ((toAll[b] ?? 0) / fromN["*"]) });
  for (const x of rows.sort((p, q) => q.lift - p.lift).slice(0, 20)) console.log(`  ${`${x.a} -> ${x.b}`.padEnd(34)} n ${String(x.n).padStart(6)}  hits ${String(x.k).padStart(4)}  rate ${pc(x.k, x.n).padStart(6)}  lift ${x.lift.toFixed(1)}x${x.a === x.b ? "  (same function again)" : ""}`);

  /* ---------- 4. timing: gaps, tenure, seasons ---------- */
  console.log("\n=== 4. Timing ===");
  const gapM: Record<string, number> = {};
  const gapY: Record<string, number> = {};
  for (const all of byCo.values()) {
    const l = all.filter((x) => x.lead && x.start).sort((a, b) => a.start!.to - b.start!.to);
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1];
      const b = l[i];
      if (!SAME_HOLDER && a.holder && a.holder === b.holder) continue;
      const y = Math.floor(b.start!.from / 12) - Math.floor(a.start!.from / 12);
      bump(gapY, y <= 0 ? "same calendar year" : y === 1 ? "the next year" : y === 2 ? "2 years on" : "3+ years on");
      if (monthDated(a) && monthDated(b)) {
        const m = b.start!.from - a.start!.from;
        bump(gapM, m === 0 ? "same month" : m <= 3 ? "1 to 3 months" : m <= 6 ? "4 to 6" : m <= 12 ? "7 to 12" : m <= 24 ? "13 to 24" : "25 or more");
      }
    }
  }
  const dist = (m: Record<string, number>) => {
    const n = Object.values(m).reduce((a, b) => a + b, 0);
    return `${Object.entries(m).map(([k, v]) => `${k}: ${v} (${pc(v, n)})`).join("; ")} · n ${n}`;
  };
  console.log(`Gap from one seat's start to the next seat's start at the same company (someone new), by calendar year: ${dist(gapY)}`);
  console.log(`  the same, where both have a start month (both still going today, so short gaps are overcounted): ${dist(gapM)}`);
  const lenBy: Record<string, Record<string, number>> = {};
  for (const x of seats) {
    if (!x.lead || !x.start || !x.end || !(x.type === "Fractional" || x.type === "Interim")) continue;
    const len = Math.floor(x.end.to / 12) - Math.floor(x.start.to / 12);
    bump((lenBy[x.type!] ??= {}), len <= 0 ? "inside one calendar year" : len === 1 ? "into a second year" : len === 2 ? "into a third" : "longer");
  }
  for (const [type, m] of Object.entries(lenBy)) console.log(`Length of ended ${type} seats (years on file only): ${dist(m)}`);
  // What followed an ended seat, read backwards (not a forecast: at a January cutoff a seat that ends that year has not ended yet).
  const repl = { n: 0, sameYear: 0, nextYear: 0, otherSame: 0, otherNext: 0 };
  const lastYear = Math.floor(LAST / 12) - 1;
  for (const all of byCo.values()) {
    for (const x of all) {
      if (!x.lead || !x.fn || !x.end || !x.start) continue;
      const e = Math.floor(x.end.to / 12);
      if (x.end.from !== x.end.to - 11 || e > lastYear || e < lastYear - 3) continue;
      repl.n++;
      const later = all.filter((y) => y !== x && y.lead && y.start && y.start.from > x.start!.to - 1 && y.id !== x.id && (SAME_HOLDER || !y.holder || y.holder !== x.holder) && Math.floor(y.start.from / 12) > Math.floor(x.start!.from / 12) - 1);
      const inYear = (y: Seat, yr: number) => Math.floor(y.start!.from / 12) === yr && y.start!.to >= x.start!.to;
      if (later.some((y) => y.fn === x.fn && inYear(y, e) && Math.floor(x.start!.from / 12) < e)) repl.sameYear++;
      if (later.some((y) => y.fn === x.fn && inYear(y, e + 1))) repl.nextYear++;
      if (later.some((y) => y.fn !== x.fn && inYear(y, e) && Math.floor(x.start!.from / 12) < e)) repl.otherSame++;
      if (later.some((y) => y.fn !== x.fn && inYear(y, e + 1))) repl.otherNext++;
    }
  }
  console.log(`After a seat ended (${lastYear - 3} to ${lastYear}, ${repl.n} ended leadership seats): a new seat by someone new in the SAME function started the year it ended (and after the ended seat's start year) at ${repl.sameYear} (${pc(repl.sameYear, repl.n)}), the year after at ${repl.nextYear} (${pc(repl.nextYear, repl.n)}); in ANOTHER function the year it ended at ${repl.otherSame} (${pc(repl.otherSame, repl.n)}), the year after at ${repl.otherNext} (${pc(repl.otherNext, repl.n)}).`);
  const byMonth: Record<string, number[]> = {};
  for (const x of dated) {
    if (!monthDated(x)) continue;
    const y = Math.floor(x.start!.from / 12);
    if (y < Math.floor(LAST / 12) - 2 || x.start!.from > LAST) continue;
    (byMonth[y] ??= Array(12).fill(0))[x.start!.from % 12]++;
  }
  console.log("Starts by calendar month, seats still going today (so later months are overcounted, and December holds year-only starts):");
  for (const [y, m] of Object.entries(byMonth)) {
    const n = m.slice(0, 11).reduce((a, b) => a + b, 0);
    console.log(`  ${y}: ${m.map((v, i) => `${i + 1}:${v}`).join(" ")} · Q1 ${pc(m[0] + m[1] + m[2], n)} Q2 ${pc(m[3] + m[4] + m[5], n)} Q3 ${pc(m[6] + m[7] + m[8], n)} Oct-Nov ${pc(m[9] + m[10], n)} of Jan-Nov`);
  }
  const firstByYear: Record<string, { first: number; repeat: number }> = {};
  for (const all of byCo.values()) {
    const l = all.filter((x) => x.lead && x.start).sort((a, b) => a.start!.from - b.start!.from);
    l.forEach((x, i) => {
      const y = String(Math.floor(x.start!.from / 12));
      const r = (firstByYear[y] ??= { first: 0, repeat: 0 });
      if (i === 0 || Math.floor(l[0].start!.from / 12) === Math.floor(x.start!.from / 12)) r.first++;
      else r.repeat++;
    });
  }
  console.log("New leadership seats by start year: at a company with no seat on file in an earlier year / at one with:");
  for (const y of Object.keys(firstByYear).sort().slice(-6)) console.log(`  ${y}: ${firstByYear[y].first} / ${firstByYear[y].repeat} (${pc(firstByYear[y].repeat, firstByYear[y].first + firstByYear[y].repeat)} repeat)`);

  /* ---------- 5. the research matrix against the seats on file ---------- */
  console.log("\n=== 5. Each function's share of fractional leadership seats, by the company's revenue today: seats on file / the research matrix the predictor uses ===");
  console.log("(The gap signal tells members 'about 1 in N fractional seats is <function>' from the matrix. Revenue is today's band, so this is a rough check.)");
  const shareBy: Record<string, Record<string, number>> = {};
  for (const x of dated) {
    if (!x.fn || !P.isStage(x.stage)) continue;
    bump((shareBy[x.stage] ??= {}), x.fn);
    bump(shareBy[x.stage], "*");
  }
  for (const stage of P.STAGES) {
    const m = shareBy[stage];
    if (!m) continue;
    console.log(`  ${stage.padEnd(12)} n ${String(m["*"]).padStart(5)}  ${P.GAP_FUNCTIONS.map((fn) => `${fn} ${pc(m[fn] ?? 0, m["*"])} / ${(100 * P.propensity(fn, stage)).toFixed(0)}%`).join("  ")}`);
  }
}

main()
  .catch((e) => {
    console.error("the back-test threw", e instanceof Error ? e.message : "an error");
    process.exitCode = 1;
  })
  .finally(() => rmSync(dir, { recursive: true, force: true }));
