/**
 * My signal engine, the server's half (RN_SIGNALS, lib/signals/flag.ts; the words and rules are in
 * lib/signals/types.ts). Built on Crystal Ball, not beside it: the signals are Crystal Ball's own
 * (lib/radar/signals.ts detectSignals, the SEC filings' funding events), matched to the member the way
 * Crystal Ball matches them (lib/radar/match.ts matchWhy: their function, never their own seat), and
 * the fit is the ideal client's (lib/idealClient.ts practiceFit, the bands everyone sees).
 *
 *   GET  /api/signals                     actNowView: the member's prefs and their Act now list
 *   POST /api/signals { op: "prefs" }     saveSignals: My signals (a preset, each kind's switch and days, the rules)
 *   POST /api/signals { op: "hide" }      Not now (until its signals go stale or a new one comes) or Not a fit
 *   POST /api/signals { op: "back" }      Bring back the companies marked Not a fit
 *   POST /api/signals { op: "draft" }     A note to the company, as a draft for the member to send themselves. Nothing is sent.
 *
 * The tick (lib/jobs.ts, at most hourly): for members with an Act now workflow on or the weekly
 * summary on, Merlin looks at their list and notes who entered. Each entry sets off "A company enters
 * my Act now list" once (lib/workflows WfEvent "actnow"); a company that leaves enters again only
 * with a signal it didn't have before. On Mondays, the weekly summary goes to the bell, and to email
 * and Slack where the member's alerts go.
 *
 * What a member sees follows Crystal Ball's plan rules (lib/radar/present.ts): a company is named only
 * where their plan shows it; a locked one is described by its free facts and its fit read from those
 * alone. No person is ever named here, and nothing about a company list leaves Merlin.
 */
import { isCommittedState, loadSeed, loadState, memberByToken, tableInternals as T, type Member, type Seed, type State } from "../table";
import { companyFacts, detectSignals, detectSignalsSliced, fundingCompanies, passesFresh, type RawSignal } from "../radar/signals";
import { matchWhy, profileOf } from "../radar/match";
import { placeWords } from "../radar/present";
import { fundingSource } from "../radar/sources/funding";
import { functionFor } from "../notify";
import { fitOrder, icpIsBlank, practiceFit, type FitFacts } from "../idealClient";
import type { RadarKind } from "../radar/types";
import { signalsFor, signalsMode } from "./flag";
import {
  ACTNOW_LIMITS, actNowCut, DEFAULT_PREFS, FRESH_MAX, TICK_MS, chipWords, cleanPrefs, freshFor, notNowUntil, ruleMiss, whyLine,
  type ActNowChip, type ActNowCut, type ActNowMember, type ActNowRow, type ActNowState, type ActNowView, type RuleSignal, type SignalPrefs,
} from "./types";

const DAY = 86_400_000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export class SignalsProblem extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
const SIGNED_OUT = "You're signed out. Sign in again.";

/* ---------- the signals, read once per state and hour ---------- */

const rawMemo = new WeakMap<State, Map<string, Promise<RawSignal[]>>>();
/**
 * Crystal Ball's events of the last FRESH_MAX days (the longest any member can keep a kind fresh),
 * with the funding filings' events: no window opening again and no standing state (those are
 * Crystal Ball's own calendar, not something new at the company).
 */
export function signalsIn(seed: Seed, s: State, nowMs: number): Promise<RawSignal[]> {
  let m = rawMemo.get(s);
  if (!m) rawMemo.set(s, (m = new Map()));
  const k = new Date(nowMs).toISOString().slice(0, 13);
  let hit = m.get(k);
  if (!hit) {
    const sinceMs = nowMs - (FRESH_MAX + 1) * DAY;
    hit = (async () => {
      const funding = await fundingSource()
        .events({ sinceMs, nowMs, companies: fundingCompanies(seed, s) })
        .catch(() => []);
      // On a served state, in steps (lib/radar/steps.ts): worked out at once it held the server's thread about 7 s on
      // production's table (2026-12-21, GET /api/signals). The same answer either way.
      if (!isCommittedState(s)) return detectSignals(seed, s, sinceMs, nowMs, funding).filter((x) => !x.reopen && !x.standing);
      await T.prepare(seed, s);
      return (await detectSignalsSliced(seed, s, sinceMs, nowMs, funding)).filter((x) => !x.reopen && !x.standing);
    })();
    if (m.size > 4) m.clear();
    m.set(k, hit);
    // Read from a Crystal Ball pass from before (lib/radar/signals.ts passesFresh): answered, never kept for the state.
    const mine = hit;
    void hit.then(() => {
      if (!passesFresh(s) && m!.get(k) === mine) m!.delete(k);
    }, () => m!.delete(k));
  }
  return hit;
}

/** The day a signal counts from (how fresh it is), and the day and precision its chip says. */
function datesOf(x: RawSignal): { at: string; chip: string; month: boolean } {
  const seen = x.at.slice(0, 10);
  // A mark reached (a seat a year in, a seat ended long enough ago to hire again): fresh from the day it was reached.
  if (x.kind === "tenure" || x.kind === "rehire") return { at: seen, chip: (x.happened ?? seen).slice(0, 10), month: true };
  const day = (x.happened ?? seen).slice(0, 10);
  // A hire's start month, an ended seat's end month, a leader's "since" month: said as a month, never a made-up day.
  const month = (x.kind === "adjacent" || x.kind === "seat" || x.kind === "arrival") && !!x.happened && day !== seen && day.endsWith("-01");
  return { at: day > seen ? seen : day, chip: day, month };
}

/* ---------- one member's list ---------- */

interface Ctx {
  seed: Seed;
  s: State;
  m: Member;
  nowMs: number;
}
export interface Computed {
  rows: ActNowRow[];
  /** Internal company id -> the signal keys it is on the list with (the tick reads it). */
  keys: Map<string, string[]>;
  /** Internal company id -> the public row (the tick's lines). */
  byId: Map<string, ActNowRow>;
  ready: boolean;
  icp: boolean;
  prefs: SignalPrefs;
  /** The trial has opened today's companies: the rest are described until tomorrow (lib/radar crystalNames "capped"). */
  trialCap?: boolean;
  /** How the list was cut (lib/signals/types.ts actNowCut). */
  cut?: ActNowCut;
}

export const prefsOf = (s: State, memberId: string): SignalPrefs => {
  const p = s.actnow?.members?.[memberId]?.prefs;
  return p ? cleanPrefs(p, p) : DEFAULT_PREFS();
};

/** The ways in the member has (lib/paths), by internal company id: counts and the best one's strength. Never a name. */
async function waysOf(c: Ctx): Promise<Map<string, ActNowRow["way"]>> {
  const out = new Map<string, ActNowRow["way"]>();
  try {
    const P = await import("../paths");
    if (!P.pathsOn()) return out;
    await P.foundReady(c.seed, c.s, c.m, c.nowMs, true);
    const f = P.foundFor(c.seed, c.s, c.m, c.nowMs);
    for (const [id, x] of f.byCompany) if (x.n > 0) out.set(id, { n: x.n, first: x.first, strength: x.paths[0]?.strength ?? "Worth a try" });
  } catch {
    /* no ways in on file */
  }
  return out;
}

const aOrAn = (w: string) => (/^[aeiou]/i.test(w) && !/^(one|uni|use|eu)/i.test(w) ? "An" : "A");
/** A locked company in words, from its free facts only: "A SaaS company · 51-200 people · Texas, US". */
function aboutWords(co: NonNullable<ReturnType<typeof companyFacts>>): string {
  const head = co.industry ? `${aOrAn(co.industry)} ${co.industry} company` : "A company";
  return [head, co.employees ? `${co.employees} people` : null, placeWords(co)].filter(Boolean).join(" · ");
}

/** The member's Act now list, by their prefs (or the ones given), from the signals read once. */
export async function computeActNow(c: Ctx, raw: RawSignal[], prefsIn?: SignalPrefs): Promise<Computed> {
  const { seed, s, m, nowMs } = c;
  const prefs = prefsIn ?? prefsOf(s, m.id);
  const today = dayOf(nowMs);
  const p = profileOf(seed, s, m.id, functionFor(s, m));
  const icp = !icpIsBlank(p.icp);
  const empty: Computed = { rows: [], keys: new Map(), byId: new Map(), ready: !!p.fn, icp, prefs };
  if (!p.fn) return empty;
  // Crystal Ball's own match (the member's function, never their own seat), with fit read apart below.
  const pAny = { ...p, icp: null, any: true };
  const fresh = freshFor(prefs, today);
  const by = new Map<string, { x: RawSignal; r: RuleSignal; chip: { at: string; month: boolean } }[]>();
  for (const x of raw) {
    if (!prefs.kinds[x.kind]?.on || !matchWhy(x, pAny)) continue;
    const d = datesOf(x);
    const r: RuleSignal = { key: x.key, kind: x.kind, at: d.at };
    if (!fresh(r)) continue;
    const l = by.get(x.companyId) ?? [];
    if (!l.some((y) => y.x.key === x.key)) l.push({ x, r, chip: { at: d.chip, month: d.month } });
    by.set(x.companyId, l);
  }
  if (!by.size) return empty;
  const { crystalNames } = await import("../radar");
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  // Their own companies: a seat held now or before (a former employer too), a won deal, an Evidence Bank case.
  const clients = T.memberOwnCompanyIds(seed, s, m.id);
  const stage = new Map((s.pipeline?.[m.id]?.entries ?? []).map((e) => [e.companyId, e.stage as string]));
  const hidden = new Set(s.profiles[m.id]?.ui3Hidden ?? []);
  const hides = s.actnow?.members?.[m.id]?.hide ?? {};
  const ways = await waysOf(c);
  // As Crystal Ball names them (lib/radar crystalNames): every company on the trial, Pro and Close; none on Free.
  const names = crystalNames(s, m.id, nowMs);
  const proNames = names === "all";
  const rows: (ActNowRow & { order: number })[] = [];
  const keys = new Map<string, string[]>();
  const byId = new Map<string, ActNowRow>();
  for (const [companyId, list] of by) {
    const node = g.companies.get(companyId);
    const co = companyFacts(g, s, companyId);
    if (!node || !co) continue;
    const locked = T.identityHidden(g, s, idx, tracks, m, companyId, true);
    // A locked company's fit reads its free facts alone (industry, size, revenue, country), as its row shows them.
    const facts: FitFacts = locked
      ? { industries: co.industry ? [co.industry] : [], employees: co.employees ? [co.employees] : [], revenue: co.revenue ? [co.revenue] : [], countries: co.country ? [co.country] : [] }
      : T.fitFactsOf(node, s);
    const fit = practiceFit(p.icp, facts);
    const client = clients.has(companyId);
    const pub = T.pubId(companyId);
    const way = ways.get(companyId) ?? null;
    const miss = ruleMiss(
      { signals: list.map((y) => y.r), band: fit.band, client, stage: stage.get(companyId) ?? null, hiddenByMember: hidden.has(pub), ways: way?.n ?? 0, hide: hides[companyId] ?? null },
      prefs,
      today,
    );
    if (miss) continue;
    list.sort((a, b) => b.r.at.localeCompare(a.r.at) || a.x.key.localeCompare(b.x.key));
    const chips: ActNowChip[] = list.map((y) =>
      ({ kind: y.x.kind, at: y.r.at, words: chipWords({ kind: y.x.kind, fn: y.x.fn, at: y.chip.at, month: y.chip.month, months: y.x.tenure?.months ?? null, sizeTo: y.x.size?.to ?? null }, today) }),
    );
    const name = !locked || proNames ? node.name : undefined;
    const row: ActNowRow = {
      id: pub,
      ...(name ? { name } : {}),
      about: aboutWords(co),
      locked: !name,
      // Out of every criterion the ideal client names, as every page says a fit (app/post/ui3/model.ts fitFor).
      fit: { band: fit.band, n: fit.matched, of: fit.known ? fit.asked : 0 },
      chips,
      way,
      why: whyLine(fit.band, client, chips[0].words, way),
      newest: chips[0].at,
      ...(stage.get(companyId) === "reach" ? { inPipe: true as const } : {}),
    };
    rows.push({ ...row, order: client ? -1 : fitOrder(fit) });
    keys.set(companyId, list.map((y) => y.x.key));
    byId.set(companyId, row);
  }
  // Best fit first (the one fit, out of every criterion the ideal client names), then the newest signal; cut short (actNowCut).
  const cutTo = actNowCut(rows, practiceFit(p.icp, {}).asked, prefs.fit);
  const kept = new Set(cutTo.rows.map((r) => r.id));
  for (const id of [...byId.keys()]) if (!kept.has(byId.get(id)!.id)) (byId.delete(id), keys.delete(id));
  return { rows: cutTo.rows.map(({ order: _o, ...r }) => r), keys, byId, ready: true, icp, prefs, ...(rows.length ? { cut: cutTo.cut } : {}), ...(names === "capped" ? { trialCap: true } : {}) }; // eslint-disable-line @typescript-eslint/no-unused-vars
}

/* ---------- the API ---------- */

async function who(token: string | null) {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m) throw new SignalsProblem(SIGNED_OUT, 401);
  if (!signalsFor(m.email)) throw new SignalsProblem("Not found.", 404);
  return { seed, s, m };
}

function viewOf(seed: Seed, s: State, m: Member, nowMs: number, got: Computed): ActNowView {
  const today = dayOf(nowMs);
  const hides = Object.values(s.actnow?.members?.[m.id]?.hide ?? {});
  return {
    on: true,
    prefs: got.prefs,
    ready: got.ready,
    icp: got.icp,
    rows: got.rows,
    ...(got.trialCap ? { trialCap: true as const } : {}),
    ...(got.cut ? { cut: got.cut } : {}),
    counts: {
      companies: got.rows.length,
      signals: got.rows.reduce((n, r) => n + r.chips.length, 0),
      notFit: hides.filter((h) => h.r === "nofit").length,
      notNow: hides.filter((h) => h.r === "notnow" && (!h.until || h.until >= today)).length,
    },
    today,
  };
}

/** GET /api/signals: the member's My signals and their Act now list. */
export async function actNowView(token: string | null, nowMs = Date.now()): Promise<ActNowView> {
  const { seed, s, m } = await who(token);
  const raw = await signalsIn(seed, s, nowMs);
  return viewOf(seed, s, m, nowMs, await computeActNow({ seed, s, m, nowMs }, raw));
}

const memIn = (d: State, memberId: string): ActNowMember => {
  d.actnow ??= { members: {} } as ActNowState;
  d.actnow.members ??= {};
  return (d.actnow.members[memberId] ??= {});
};

/** Save My signals: checked and cleaned (lib/signals/types.ts cleanPrefs). */
export async function saveSignals(token: string | null, raw: unknown, nowMs = Date.now()): Promise<{ message: string; view: ActNowView }> {
  const { m } = await who(token);
  await T.mutate((d) => {
    const mine = memIn(d, m.id);
    mine.prefs = cleanPrefs(raw, mine.prefs ? cleanPrefs(mine.prefs, mine.prefs) : DEFAULT_PREFS());
  });
  return { message: "Saved. Your Act now list follows your signals from now on.", view: await actNowView(token, nowMs) };
}

/** A company by its public id, as the member's table names it: its internal id, or null. */
function companyByPub(seed: Seed, s: State, pub: unknown): string | null {
  const id = typeof pub === "string" ? pub.slice(0, 80) : "";
  if (!id) return null;
  for (const c of T.graph(seed, s).companies.values()) if (T.pubId(c.id) === id) return c.id;
  return null;
}

/** Not now, or Not a fit, on one company. */
export async function hideCompany(token: string | null, pub: unknown, r: unknown, nowMs = Date.now()): Promise<{ message: string; view: ActNowView }> {
  const { seed, s, m } = await who(token);
  if (r !== "notnow" && r !== "nofit") throw new SignalsProblem("Pick Not now or Not a fit.");
  const companyId = companyByPub(seed, s, pub);
  if (!companyId) throw new SignalsProblem("That company isn't on file any more. Refresh the page.", 404);
  const prefs = prefsOf(s, m.id);
  const today = dayOf(nowMs);
  // Not now lasts while the company's fresh signals stay fresh; a new signal there brings it back sooner.
  const raw = await signalsIn(seed, s, nowMs);
  const pAny = { ...profileOf(seed, s, m.id, functionFor(s, m)), icp: null, any: true };
  const mine = raw.filter((x) => x.companyId === companyId && prefs.kinds[x.kind]?.on && !!matchWhy(x, pAny)).map((x): RuleSignal => ({ key: x.key, kind: x.kind, at: datesOf(x).at }));
  const at = new Date(nowMs).toISOString();
  await T.mutate((d) => {
    const mem = memIn(d, m.id);
    const hide = (mem.hide ??= {});
    hide[companyId] = r === "nofit" ? { r, at } : { r, at, until: notNowUntil(mine, prefs, today), keys: mine.filter(freshFor(prefs, today)).map((x) => x.key) };
    const ks = Object.keys(hide);
    if (ks.length > ACTNOW_LIMITS.hide) for (const k of ks.sort((a, b) => hide[a].at.localeCompare(hide[b].at)).slice(0, ks.length - ACTNOW_LIMITS.hide)) delete hide[k];
  });
  return {
    message: r === "nofit" ? "Marked Not a fit. It stays off your Act now list until you bring it back in My signals." : "Not now. It comes back if something new happens there, or once its signals go stale.",
    view: await actNowView(token, nowMs),
  };
}

/** Bring back every company marked Not a fit (or one, by its public id). */
export async function bringBack(token: string | null, pub: unknown, nowMs = Date.now()): Promise<{ message: string; view: ActNowView }> {
  const { seed, s, m } = await who(token);
  const one = pub ? companyByPub(seed, s, pub) : null;
  await T.mutate((d) => {
    const hide = memIn(d, m.id).hide ?? {};
    for (const [k, h] of Object.entries(hide)) if (one ? k === one : h.r === "nofit") delete hide[k];
  });
  return { message: one ? "It is back on your Act now list when it passes your rules." : "The companies you marked Not a fit are back when they pass your rules.", view: await actNowView(token, nowMs) };
}

/** What happened there, as a note's "I saw" reads it (lib/workflows/types.ts sawOf). */
const SAW: Partial<Record<RadarKind, import("../workflows/types").WfTrigger>> = { role: "role", adjacent: "hire", seat: "seat", arrival: "leader", funding: "funding" };

/**
 * Draft a note: in the member's voice, about the company's newest signal. A draft for the member to
 * read, change and send themselves: nothing is sent and nothing is kept. Only for a company their
 * plan names (a note names it).
 */
export async function draftFor(token: string | null, pub: unknown, nowMs = Date.now()): Promise<{ subject: string; body: string; company: string }> {
  const { seed, s, m } = await who(token);
  const companyId = companyByPub(seed, s, pub);
  if (!companyId) throw new SignalsProblem("That company isn't on file any more. Refresh the page.", 404);
  const got = await computeActNow({ seed, s, m, nowMs }, await signalsIn(seed, s, nowMs));
  const row = got.byId.get(companyId);
  if (!row) throw new SignalsProblem("That company isn't on your Act now list now. Refresh the page.");
  if (!row.name) throw new SignalsProblem("Open the company first: a note names it.");
  const { stepDraft } = await import("../workflows/steps");
  const top = row.chips[0];
  const fn = (await signalsIn(seed, s, nowMs)).find((x) => x.companyId === companyId && x.kind === top.kind)?.fn ?? null;
  const d = await stepDraft(s, m, SAW[top.kind] ?? "actnow", row.name, fn, null, companyId);
  if (!d.body) throw new SignalsProblem(d.gate ?? "Not enough to make this relevant yet.");
  return { subject: d.subject, body: d.body, company: row.name };
}

/* ---------- the tick: who entered, the workflow trigger and the weekly summary ---------- */

/** The UTC Monday of a day (YYYY-MM-DD). */
const mondayOf = (ms: number) => {
  const d = new Date(ms);
  return dayOf(ms - ((d.getUTCDay() + 6) % 7) * DAY);
};

export interface TickResult {
  looked: number;
  entered: number;
  runs: number;
  weekly: number;
}

/**
 * Look at the Act now list of each member who needs it looked at (an Act now workflow on, or the
 * weekly summary on), at most every TICK_MS. Never throws. `force` skips the hour (tests, an admin).
 */
export async function signalsTick(nowMs = Date.now(), origin?: string, force = false): Promise<TickResult> {
  const out: TickResult = { looked: 0, entered: 0, runs: 0, weekly: 0 };
  if (signalsMode() === "off") return out;
  try {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    if (!force && nowMs - (Date.parse(s.actnow?.tickAt ?? "") || 0) < TICK_MS) return out;
    const W = await import("../workflows");
    const watching = W.workflowWatchers(s, seed);
    const idx = T.memberIndex(seed, s);
    const ids = new Set<string>([...[...watching].filter(([, t]) => t.has("actnow")).map(([id]) => id), ...Object.entries(s.actnow?.members ?? {}).filter(([, x]) => x.prefs?.weekly).map(([id]) => id)]);
    const at = new Date(nowMs).toISOString();
    if (!ids.size) {
      await T.mutate((d) => void ((d.actnow ??= { members: {} }).tickAt = at));
      return out;
    }
    const raw = await signalsIn(seed, s, nowMs);
    const events: import("../workflows").WfEvent[] = [];
    const weekly: { m: Member; rows: ActNowRow[] }[] = [];
    const looks: { id: string; got: Computed }[] = [];
    for (const id of ids) {
      const m = idx.byId.get(id);
      if (!m || s.closures?.[id] || !signalsFor(m.email)) continue;
      looks.push({ id, got: await computeActNow({ seed, s, m, nowMs }, raw) });
    }
    const monday = mondayOf(nowMs);
    await T.mutate((d) => {
      (d.actnow ??= { members: {} }).tickAt = at;
      for (const { id, got } of looks) {
        const m = idx.byId.get(id)!;
        const mem = memIn(d, id);
        const first = !mem.lookAt;
        const inList = (mem.inList ??= {});
        const gone = (mem.gone ??= {});
        const entered = (mem.entered ??= []);
        // Left the list: kept with the signals it had, so it enters again only with a new one.
        for (const [c, x] of Object.entries(inList))
          if (!got.keys.has(c)) {
            gone[c] = { at, keys: [...new Set([...(gone[c]?.keys ?? []), ...x.keys])].slice(-50) };
            delete inList[c];
          }
        for (const [c, keys] of got.keys) {
          if (inList[c]) {
            inList[c].keys = [...new Set([...inList[c].keys, ...keys])].slice(-50);
            continue;
          }
          const was = gone[c];
          const isNew = !first && (!was || keys.some((k) => !was.keys.includes(k)));
          inList[c] = { at, keys };
          delete gone[c];
          if (!isNew) continue;
          out.entered++;
          entered.push({ c, at });
          const row = got.byId.get(c)!;
          const fn = raw.find((x) => x.companyId === c && x.kind === row.chips[0].kind)?.fn ?? null;
          events.push({ memberId: id, key: `actnow:${T.pubId(c)}:${at}`, trigger: "actnow", at, companyId: c, line: `${row.name ?? row.about} entered your Act now list: ${row.chips[0].words}`, href: `/?c=${encodeURIComponent(row.id)}`, fn, radar: true });
        }
        mem.lookAt = at;
        // Trim what is kept.
        const cut = new Date(nowMs - ACTNOW_LIMITS.goneDays * DAY).toISOString();
        for (const [c, x] of Object.entries(gone)) if (x.at < cut) delete gone[c];
        const ecut = new Date(nowMs - ACTNOW_LIMITS.enteredDays * DAY).toISOString();
        mem.entered = entered.filter((x) => x.at >= ecut).slice(-ACTNOW_LIMITS.entered);
        // Monday: who entered this week (the seven days before), once a week.
        if (mem.prefs?.weekly && new Date(nowMs).getUTCDay() === 1 && mem.weeklyFor !== monday) {
          mem.weeklyFor = monday;
          const wk = new Date(nowMs - 7 * DAY).toISOString();
          const cos = [...new Set(mem.entered.filter((x) => x.at >= wk).map((x) => x.c))];
          const rows = cos.map((c) => got.byId.get(c)).filter((r): r is ActNowRow => !!r);
          if (rows.length) weekly.push({ m, rows });
        }
      }
    });
    out.looked = looks.length;
    if (events.length) out.runs = await W.runEvents(events, origin, nowMs);
    for (const w of weekly) if (await sendWeekly(w.m, w.rows, nowMs, origin)) out.weekly++;
  } catch (e) {
    console.error("signals tick failed", e instanceof Error ? e.message : "error");
  }
  return out;
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
/** The weekly summary's lines, each company as the member's plan shows it (a locked one described, never named). */
export function weeklyLines(rows: ActNowRow[]): { head: string; lines: string[] } {
  return {
    head: `${plural(rows.length, "company", "companies")} entered your Act now list this week`,
    lines: rows.slice(0, 10).map((r) => `${r.name ?? r.about}: ${r.why}`),
  };
}

/** Every Monday, who entered Act now this week: the bell, and email and Slack where the member's alerts go. */
async function sendWeekly(m: Member, rows: ActNowRow[], nowMs: number, origin?: string): Promise<boolean> {
  const at = new Date(nowMs).toISOString();
  const w = weeklyLines(rows);
  const href = "/?p=radar&actnow=1";
  try {
    const { pushInbox } = await import("../inbox");
    await T.mutate((d) => void pushInbox(d, m.id, [{ id: `actnow-week:${mondayOf(nowMs)}`, at, kind: "radar", line: w.head, sub: w.lines.slice(0, 2).join(" · "), href, alert: "actnow" }]));
    const s = await loadState();
    const n = await import("../notify/index");
    const base = n.baseOf(s) || (origin ?? "").replace(/\/+$/, "");
    if (!T.freeNow(s, m.id, nowMs) && n.connectedFor(s, m.id)) {
      const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      await n.postWatch(m.id, { kind: "watch", count: rows.length, headline: esc(w.head), lines: w.lines.map(esc), url: base ? `${base}${href}` : "", footer: "My signals from Merlin. Change them in Crystal Ball, Act now." }, [{ alert: "actnow", count: rows.length }]);
    }
    const { emailEnabled } = await import("../email");
    if (base && emailEnabled() && /@/.test(m.email ?? "")) {
      const [{ renderAlertEmail }, { emailLinker }, { alertOffUrl }, seed] = await Promise.all([import("../digest"), import("../emailIn"), import("../notify/events"), loadSeed()]);
      const linker = emailLinker(seed, s, m.id, base, nowMs);
      const off = alertOffUrl(base, m.id, ["actnow"]);
      const mail = renderAlertEmail({ name: m.name, every: "weekly", groups: [{ name: "Act now this week", lines: w.lines.map((text) => ({ text, url: linker(href) })), offUrl: off }], alertsUrl: linker(href), appUrl: base, unsubscribeUrl: off, oneRun: true });
      // Through the one gate for Merlin's own emails (lib/grow.ts): past the 3-a-week cap, the bell line above is all they get.
      await (await import("../grow")).sendCapped(m.id, "signals", mail, { unsubscribeUrl: off });
    }
    return true;
  } catch (e) {
    console.error("signals weekly failed", e instanceof Error ? e.message : "error");
    return false;
  }
}

/** Account closure's purge (lib/table.ts): every setting and mark of theirs goes. */
export function forgetSignals(d: { actnow?: ActNowState }, memberId: string): void {
  if (d.actnow?.members) delete d.actnow.members[memberId];
}
