/**
 * The day to start looking, on the server (RN_BI=1, on top of RN_PIPE2 and RN_MONEY): lib/moneyAim.ts's Aim inside the member's
 * own Money record, read and changed from their own session only.
 *
 *   aimFor(token)         GET /api/money/aim
 *   aimSet(token, body)   POST /api/money/aim: how long winning takes, a reminder, how far set-up got
 *   aimTick(now)          by the clock (lib/jobs.ts): on the day they asked for, one line in their own bell. It has no amount and
 *                         no name in it, and goes to no email and no Slack.
 *
 * Server only.
 */
import { pushInbox } from "./inbox";
import { localDay } from "./localDay";
import type { Aim, SetupStep, WinMonths } from "./moneyAim";
import { bookIn, bookOf, booksIn } from "./moneyStore";
import * as P from "./pipeline";
import { loadSeed, loadState, memberByToken, tableInternals as T, zoneOf } from "./table";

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

const LOOK_MS = 60 * 60_000;
let lookedAt = 0;
/** At most hourly, and nothing while nobody asked. How many were reminded. */
export async function aimTick(nowMs: number): Promise<number> {
  if (!P.biOn() || !P.moneyOn() || (nowMs >= lookedAt && nowMs - lookedAt < LOOK_MS)) return 0;
  lookedAt = nowMs;
  const s = await loadState();
  const due = (id: string, a: Aim | undefined): boolean => !!a?.remind && !a.rang && a.remind <= localDay(nowMs, zoneOf(s, id));
  const ids = booksIn(s).filter((id) => due(id, bookOf(s, id)?.aim));
  if (!ids.length) return 0;
  await T.mutate((d) => {
    for (const id of ids) {
      const aim = bookOf(d, id)?.aim;
      if (!aim || !due(id, aim)) continue;
      pushInbox(d, id, [{ id: `start:${aim.remind}`, at: new Date(nowMs).toISOString(), kind: "workflow", line: "Start looking for your next client today", sub: "You asked Merlin to remind you", href: "/?p=pipeline" }]);
      aim.rang = true;
    }
  });
  return ids.length;
}
