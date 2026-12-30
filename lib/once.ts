/**
 * One tap, one run. A tap that costs or sends something carries an id of its own (x-rn-once, app/ui/onceId.ts). Merlin writes the id in the
 * same change that does the work, with its own short answer, so a second tap of the same action, or the page asking whether the first one went
 * through (x-rn-ask), gets the first answer. Nothing runs twice, a restart included: the id is on the disk exactly when the work is.
 *
 *   State.onceDone     per member, the ids of the last day (KEEP_MS, at most KEEP_MAX). Merlin's own words, never what the member typed. Goes
 *                      with the account (lib/table.ts purgeMember).
 *   withOnce           the request (lib/apiGuard.ts guarded)
 *   onceChange         every change to the state (lib/table.ts mutate): the first that returns a `message` keeps the id beside it
 *   onceSave           the same, for a change that returns something else
 *   onceReplay         what the first run answered, for the action to say again. Null: it has not run, go on.
 *
 * All of it with RN_ONCE on (lib/policy/keeps.ts). Off: no id and no answer is written down, on the disk or in memory. Two of the same tap at once
 * still run once, since the second waits for the first one's answer; asked later, Merlin says it isn't sure that went through.
 *
 * Server only.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { tapsKept } from "./policy/keeps";
import type { State } from "./table";

export const ONCE_HEADER = "x-rn-once";
export const ASK_HEADER = "x-rn-ask";
export const KEEP_MS = 86_400_000;
export const KEEP_MAX = 200;
/** How long a second ask waits for the first run of its id to end. */
const WAIT_MS = 20_000;
export const NOT_SAVED = "That didn't save. Try again.";
export const NOT_KNOWN = "Merlin isn't sure that went through. Try again.";

/** Merlin's answer to the first run: its words, and the few ids the page needs with them. */
export interface OnceMark {
  id: string;
  at: string;
  m: string;
  x?: Record<string, string | number | boolean>;
}
interface Ctx {
  id: string;
  by: string;
  was: OnceMark | null;
  /** This request wrote the id, or says the first answer again: its own changes go through. */
  mine: boolean;
}
/** The id ran in another request meanwhile. */
export class OnceDone extends Error {
  constructor(public mark: OnceMark) {
    super("once");
  }
}

const g = globalThis as { __merlinOnce?: AsyncLocalStorage<Ctx>; __merlinOnceNow?: Map<string, Promise<Response>> };
const scope = (g.__merlinOnce ??= new AsyncLocalStorage<Ctx>());
const running = (g.__merlinOnceNow ??= new Map<string, Promise<Response>>());

export const cleanOnceId = (v: unknown): string | null => (typeof v === "string" && /^[A-Za-z0-9_-]{16,40}$/.test(v) ? v : null);
const markOf = (s: State, by: string, id: string): OnceMark | null => (tapsKept() ? (s.onceDone?.[by] ?? []).find((x) => x.id === id && Date.now() - Date.parse(x.at) < KEEP_MS) ?? null : null);

const EXTRA = ["id", "pod", "convId", "fix"] as const;
/** Written on the change's own draft, so it is saved with the work or not at all. */
function keep(s: State, c: Ctx, m: string, x?: OnceMark["x"]): void {
  if (!tapsKept() || markOf(s, c.by, c.id)) return;
  const now = Date.now();
  const list = ((s.onceDone ??= {})[c.by] ?? []).filter((k) => now - Date.parse(k.at) < KEEP_MS);
  list.push({ id: c.id, at: new Date(now).toISOString(), m, ...(x && Object.keys(x).length ? { x } : {}) });
  s.onceDone[c.by] = list.slice(-KEEP_MAX);
}

export function onceChange<S, T>(fn: (s: State, seed: S) => T): (s: State, seed: S) => T {
  const c = scope.getStore();
  if (!c) return fn;
  return (s, seed) => {
    const had = c.mine ? null : markOf(s, c.by, c.id);
    if (had) throw new OnceDone(had);
    const r = scope.run(c, () => fn(s, seed));
    const o = r as Record<string, unknown> | null;
    if (o && typeof o === "object" && typeof o.message === "string") {
      if (!c.mine) keep(s, c, o.message, Object.fromEntries(EXTRA.filter((k) => typeof o[k] === "string" || o[k] === true).map((k) => [k, o[k] as string | boolean])));
      c.mine = true;
    }
    return r;
  };
}
/** Inside a change that returns no `message`. */
export function onceSave(s: State, m: string, x?: OnceMark["x"]): void {
  const c = scope.getStore();
  if (!c || c.was) return;
  keep(s, c, m, x);
  c.mine = true;
}
export function onceReplay(): OnceMark | null {
  const c = scope.getStore();
  if (!c?.was) return null;
  c.mine = true;
  return c.was;
}
/** This tap's id, for a note that already has one of its own (lib/messages.ts cid). */
export const onceId = (): string | null => scope.getStore()?.id ?? null;
/** Work that goes on after the answer is nobody's tap. */
export const notOnce = <T>(fn: () => T): T => (scope.getStore() ? scope.exit(fn) : fn());

const say = (error: string) => Response.json({ error }, { status: 409, headers: { "cache-control": "no-store" } });

/** The request `req` of member `by`, run once for its id. `ask`: the page only asks, so nothing runs. */
export async function withOnce(req: { id: string; by: string; ask: boolean }, run: () => Promise<Response>): Promise<Response> {
  const { loadState, tableInternals } = await import("./table");
  const key = `${req.by} ${req.id}`;
  for (const until = Date.now() + WAIT_MS; running.has(key); ) {
    const left = until - Date.now();
    if (left <= 0) return say(NOT_KNOWN);
    let t: ReturnType<typeof setTimeout> | undefined;
    const first = await Promise.race([running.get(key)!.catch(() => null), new Promise<null>((r) => (t = setTimeout(() => r(null), left)))]);
    clearTimeout(t);
    // Nothing is written down to answer from: the first one's own answer, while it is here.
    if (!tapsKept() && first) return first.clone();
  }
  if (!tapsKept() && req.ask) return say(NOT_KNOWN);
  const work = (async () => {
    for (let n = 0; ; n++) {
      const was = markOf(await loadState(), req.by, req.id);
      if (!was && req.ask) return say(NOT_SAVED);
      const c: Ctx = { id: req.id, by: req.by, was, mine: false };
      try {
        const r = await scope.run(c, run);
        // It was refused after its change (an email the mail service turned down): the page was told so, and the next tap is a new run.
        if (r.status >= 400 && c.mine && !was)
          await tableInternals.mutate((s) => {
            const list = s.onceDone?.[req.by];
            if (list) s.onceDone![req.by] = list.filter((x) => x.id !== req.id);
          });
        return r;
      } catch (e) {
        if (!(e instanceof OnceDone) || n) throw e;
      }
    }
  })();
  running.set(key, work);
  try {
    return (await work).clone();
  } finally {
    running.delete(key);
  }
}

/** An answer goes when its day is over, whether its member taps again or not (lib/jobs.ts). At once with the switch off. */
export async function sweepOnce(nowMs = Date.now()): Promise<void> {
  const { loadState, tableInternals } = await import("./table");
  const over = (k: OnceMark) => !tapsKept() || nowMs - Date.parse(k.at) >= KEEP_MS;
  if (!Object.values((await loadState()).onceDone ?? {}).some((l) => l.some(over))) return;
  await tableInternals.mutate((s) => {
    for (const [by, l] of Object.entries(s.onceDone ?? {})) {
      const left = l.filter((k) => !over(k));
      if (left.length) s.onceDone![by] = left;
      else delete s.onceDone![by];
    }
  });
}
