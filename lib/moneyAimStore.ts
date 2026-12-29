/**
 * The plan and its reminder, on the server (RN_BI=1, on top of RN_PIPE2 and RN_MONEY): lib/moneyAim.ts's Aim inside the member's
 * own Money record, read and changed from their own session only.
 *
 *   aimFor(token)         GET /api/money/aim
 *   aimSet(token, body)   POST /api/money/aim: how long winning takes, a reminder, how far set-up got
 *   aimTick(now)          by the clock (lib/jobs.ts): on the day they asked for, one line in their own bell, with the amount
 *                         their chart shows then (toAdd). It names nobody, and goes to no email and no Slack.
 *
 * Server only.
 */
import { pushInbox } from "./inbox";
import { localDay } from "./localDay";
import { addWords, addsWords, startBy, toAdd, winTime, type Aim, type SetupStep, type WinMonths } from "./moneyAim";
import { bookIn, bookOf, booksIn, pageOf } from "./moneyStore";
import { ownerFirst, byTheirRules } from "./ownerFirst";
import * as P from "./pipeline";
import { isOwner, loadSeed, loadState, memberByToken, tableInternals as T, zoneOf } from "./table";

const copy = (a: Aim | undefined): Aim => ({ ...a, ...(a?.setup ? { setup: { ...a.setup } } : {}) });
export async function aimFor(token: string | null): Promise<{ aim: Aim; empty: boolean } | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  // A deal won with its terms is a client in Money too, before anyone has looked at it there.
  const won = s.pipeline?.[me.id]?.entries.some((e) => e.stage === "won" && e.won);
  return { aim: copy(bookOf(s, me.id)?.aim), empty: !bookOf(s, me.id)?.clients.length && !won };
}

const NO_DAY = "Pick a day after today.";
const NO_READ = "That didn't go through. Try again.";
/** How far ahead a reminder can be: the day to start looking is inside the twelve months the page shows. */
const FAR_DAYS = 400;
export async function aimSet(token: string | null, body: unknown): Promise<{ ok: true; aim: Aim } | { ok: false; say: string } | null> {
  const o = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as { win?: unknown; remind?: unknown; setup?: { step?: unknown; done?: unknown } };
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const nowMs = Date.now();
  const set: Partial<Aim> = {};
  if (o.win !== undefined) {
    if (![0, 1, 3, 6].includes(o.win as number)) return { ok: false, say: NO_READ };
    set.win = o.win as WinMonths;
  }
  if (o.remind !== undefined && o.remind !== null) {
    const day = String(o.remind);
    const today = localDay(nowMs, zoneOf(s, me.id));
    const at = Date.parse(`${day}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== day || day <= today || at > nowMs + FAR_DAYS * 86_400_000) return { ok: false, say: NO_DAY };
    set.remind = day;
  }
  if (o.setup !== undefined) {
    const step = o.setup?.step;
    if (![0, 1, 2, 3].includes(step as number)) return { ok: false, say: NO_READ };
    set.setup = { step: step as SetupStep, ...(o.setup?.done === true ? { done: true as const } : {}) };
  }
  const aim = await T.mutate((d) => {
    const book = bookIn(d, me.id);
    const had = copy(book.aim);
    const next: Aim = { ...had, ...set };
    // Another day, or none: the one before it has not rung for this.
    if (o.remind !== undefined) {
      delete next.rang;
      if (o.remind === null) delete next.remind;
    }
    // Set-up that was finished stays finished.
    if (had.setup?.done && next.setup) next.setup.done = true;
    book.aim = next;
    return copy(next);
  });
  return { ok: true, aim };
}

const NO_AMOUNT = "Check your plan for the next 12 months";
/** "Add $15,000/mo to proposal pipeline today", or that enough are out by now. With nothing short any more, the plan itself. */
function lineFor(seed: Awaited<ReturnType<typeof loadSeed>>, s: Awaited<ReturnType<typeof loadState>>, id: string, nowMs: number): string {
  const me = T.memberIndex(seed, s).byId.get(id);
  if (!me) return NO_AMOUNT;
  const page = pageOf(seed, s, me, nowMs);
  const deals = (s.pipeline?.[id]?.entries ?? []).map((e) => ({ stage: e.stage, dates: e.dates, createdAt: e.createdAt }));
  const add = toAdd(page, startBy(page, winTime(bookOf(s, id)?.aim, deals).months));
  return add ? `${addWords({ ...add, day: null }, page.today)}${add.cents ? " today" : ""}` : NO_AMOUNT;
}
const LOOK_MS = 60 * 60_000;
let lookedAt = 0;
/** At most hourly, and nothing while nobody asked. How many were reminded. */
export async function aimTick(nowMs: number): Promise<number> {
  const on = () => P.biOn() && P.moneyOn();
  if ((!on() && !ownerFirst()) || (nowMs >= lookedAt && nowMs - lookedAt < LOOK_MS)) return 0;
  lookedAt = nowMs;
  const s = await loadState();
  const due = (id: string, a: Aim | undefined): boolean => !!a?.remind && !a.rang && a.remind <= localDay(nowMs, zoneOf(s, id));
  const asked = booksIn(s).filter((id) => due(id, bookOf(s, id)?.aim));
  if (!asked.length) return 0;
  const seed = await loadSeed();
  // The clock is nobody's own page: each member's reminder goes by the rules their page has (lib/ownerFirst.ts).
  const as = <V>(id: string, fn: () => V): V => byTheirRules(id, isOwner(T.memberIndex(seed, s).byId.get(id) ?? null), fn);
  const ids = asked.filter((id) => as(id, on));
  if (!ids.length) return 0;
  await T.prepare(seed, s);
  /** What their chart says on the day it rings. */
  const line = new Map(ids.map((id) => [id, as(id, () => lineFor(seed, s, id, nowMs))]));
  await T.mutate((d) => {
    for (const id of ids) {
      const aim = bookOf(d, id)?.aim;
      if (!aim || !due(id, aim)) continue;
      pushInbox(d, id, [{ id: `start:${aim.remind}`, at: new Date(nowMs).toISOString(), kind: "workflow", line: line.get(id)!, sub: "You asked Merlin to remind you", href: "/?p=pipeline" }]);
      aim.rang = true;
    }
  });
  return ids.length;
}

/* ---------- what a saved deal did to the months ahead ---------- */

const PRICED = new Set(["pipeline.deal", "pipeline.terms", "pipeline.value", "pipeline.move"]);
/**
 * A tap on a deal with its answer, and what it did in the member's own Money after it: "Adds $3,000 a month from February.", or
 * what is missing before a proposal can count. Only for the member's own page (app/api/table/route.ts), never the connector.
 */
export async function withAdds<R extends { message: string }>(token: string | null, type: string, run: () => Promise<R>): Promise<R> {
  if (!P.biOn() || !P.moneyOn() || !PRICED.has(type)) return run();
  const now = async () => {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const me = memberByToken(seed, token, s);
    return me ? pageOf(seed, s, me, Date.now()) : null;
  };
  const was = await now();
  const out = await run();
  const is = was && (await now());
  if (!was || !is) return out;
  const adds = addsWords(was, is);
  // A proposal that this tap put in, or changed, and that still counts nowhere.
  const old = new Map(was.source.deals.map((d) => [d.id, JSON.stringify(d)]));
  const blank = adds ? undefined : is.source.deals.find((d) => !d.won && (!d.cents || d.noStart) && old.get(d.id) !== JSON.stringify(d));
  const more = adds ?? (blank ? `Add a ${blank.cents ? "start month" : "price"} to count it in Money.` : null);
  return more ? { ...out, message: `${out.message} ${more}` } : out;
}
