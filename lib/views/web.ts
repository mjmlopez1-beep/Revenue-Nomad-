/**
 * The web process's side of the read models (lib/views/README.md): read a finished answer, judge it against the state as
 * it is now (lib/views/kinds.ts), serve it, and ask the builder for a newer one. It never builds one. Everything here
 * fails to the live path: no version yet, no Postgres, a slow read, no worker, an answer that may not be used.
 *
 * With RN_VIEWS unset the two checks below are all that runs: no driver, no connection, no other module.
 */
import { inWorker } from "../worker/role";
import type { DayRows, CrystalVariant } from "../radar";
import type { RawSignal } from "../radar/signals";
import type { FundingEvent } from "../radar/sources/funding";
import type { Member, Seed, State } from "../table";
import { viewsMode, viewsTiming } from "./env";
import { count, countAge, startMetrics } from "./metrics";
import { breakLine, compareVersions, versionOf, type Version } from "./version";

export const viewsServe = () => viewsMode() === "on" && !inWorker();
export const viewsShadow = () => viewsMode() === "shadow" && !inWorker();

type Kinds = typeof import("./kinds");
type Store = typeof import("./store");
type Model = import("./store").StoredModel<import("./kinds").CrystalDoc>;
let mods: Promise<{ K: Kinds; S: Store }> | null = null;
const load = () => (mods ??= Promise.all([import("./kinds"), import("./store")]).then(([K, S]) => (startMetrics("web", true), { K, S })));

/* ---------- Postgres, with a way out ---------- */
let downUntil = 0;
/**
 * A read or a write that answers in time, or a throw. One failure stops every other for RN_VIEWS_BREAK_MS.
 *
 * The wait is counted in turns of the thread, each at most TURN_MS of it: when something else holds the thread for a
 * second, the answer is often in already and only waiting to be read, and giving up on it would send every request down
 * the heavy path at the worst moment.
 */
const TURN_MS = 25;
async function withinTime<T>(f: () => Promise<T>, ms = viewsTiming().readMs): Promise<T> {
  if (Date.now() < downUntil) throw new Error("open");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      f(),
      new Promise<never>((_, rej) => {
        let left = Math.max(1, Math.ceil(ms / TURN_MS));
        const turn = () => (left-- > 0 ? (timer = setTimeout(turn, Math.min(ms, TURN_MS))) : rej(new Error("timeout")));
        turn();
      }),
    ]);
  } catch (e) {
    if (Date.now() >= downUntil) {
      downUntil = Date.now() + viewsTiming().breakMs;
      count("db.down");
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- the version ---------- */
let versioning = false;
/** The state has no version (the first time on, or after a restore): one small commit gives it one, so the builder can start. */
function ensureVersion(s: State): Version | null {
  const v = versionOf(s);
  if (v || versioning) return v;
  versioning = true;
  setTimeout(() => {
    void import("../table")
      .then((t) => t.tableInternals.mutate((d) => void (d.rev = { line: 0, n: 0, at: new Date().toISOString(), parts: {} })))
      .catch(() => undefined)
      .finally(() => (versioning = false));
  }, 0).unref?.();
  return null;
}

/**
 * After a start: whether the worker has built the answers of the members seen lately (a new build of the app reads none of
 * the last one's). Asked by lib/warm.ts, which waits for it only so long.
 */
export async function builtOnce(): Promise<boolean> {
  try {
    const { loadSeed, loadState } = await import("../table");
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    if (!ensureVersion(s)) return false;
    const { K, S } = await load();
    const st = await withinTime(() => S.storeStats(K.schemaOf(seed)), 3_000);
    return st.queued === 0 && st.kinds.some((k) => k.kind.startsWith("crystal."));
  } catch {
    return false;
  }
}

/* ---------- asking for a build ---------- */
const PRIORITY_NOW = 100;
const PRIORITY_STALE = 50;
const asks = new Map<string, { memberId: string; kind: string; priority: number; want: Version }>();
const askedAt = new Map<string, number>();
let askTimer: ReturnType<typeof setTimeout> | null = null;
function ask(memberId: string, kind: string, priority: number, want: Version): void {
  const k = `${memberId}\u0000${kind}`;
  // The same ask within a second changes nothing: the row is there.
  if (Date.now() - (askedAt.get(k) ?? 0) < 1_000 && !asks.has(k)) return;
  asks.set(k, { memberId, kind, priority: Math.max(priority, asks.get(k)?.priority ?? 0), want });
  if (askTimer) return;
  askTimer = setTimeout(() => {
    askTimer = null;
    const rows = [...asks.values()];
    asks.clear();
    if (askedAt.size > 2_000) askedAt.clear();
    for (const r of rows) askedAt.set(`${r.memberId}\u0000${r.kind}`, Date.now());
    void load()
      .then(({ K, S }) => import("../table").then(async (t) => withinTime(async () => S.enqueue(rows, K.schemaOf(await t.loadSeed())), 5_000)))
      .catch(() => count("ask.failed"));
  }, 25);
  askTimer.unref?.();
}
/** Members served from the store, told to it now and then: they are on the site, so their answers are built first. */
const served = new Set<string>();
let servedTimer: ReturnType<typeof setTimeout> | null = null;
function noteServed(memberId: string, schema: string): void {
  served.add(memberId);
  if (servedTimer) return;
  servedTimer = setTimeout(() => {
    servedTimer = null;
    const ids = [...served];
    served.clear();
    void load().then(({ S }) => withinTime(() => S.touchRead(ids, schema), 5_000)).catch(() => undefined);
  }, 5_000);
  servedTimer.unref?.();
}

/* ---------- reading ---------- */
/** The last models read, by member and kind: a fresh one needs no second read. Judged against the state every time. */
const kept = new Map<string, { model: Model | null; at: number }>();
const reading = new Map<string, Promise<Model | null>>();
const KEEP = 600;
async function read(S: Store, memberId: string, kind: string, schema: string): Promise<Model | null> {
  const k = `${memberId}\u0000${kind}\u0000${schema}`;
  let p = reading.get(k);
  if (!p) {
    p = withinTime(() => S.readModel(memberId, kind, schema, kept.get(k)?.model ?? null) as Promise<Model | null>).finally(() => reading.delete(k));
    reading.set(k, p);
  }
  const model = await p;
  kept.delete(k);
  kept.set(k, { model, at: Date.now() });
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return model;
}
/** For the checks: nothing kept in this process. */
export function forgetKept(): void {
  kept.clear();
  askedAt.clear();
  downUntil = 0;
}

let aheadAt = 0;
/** The state served now: a request may still be on the one before. */
const loadedNow = async () => (await import("../table")).loadState();
/** The member's Crystal Ball days from the store, judged on `s`; null when the live path must answer. `until`: look again then. */
export async function crystalFromView(seed: Seed, s: State, m: Member, v: CrystalVariant, wanted: string[], nowMs: number): Promise<{ rows: DayRows; until?: number } | null> {
  const name = `crystal.${v}`;
  try {
    const at = ensureVersion(s);
    if (!at) return count(`${name}.miss.version`), null;
    const { K, S } = await load();
    const schema = K.schemaOf(seed);
    const kind = K.kindOf(v);
    const me = K.ownOf(seed, s, m);
    const t = viewsTiming();
    const newest = await loadedNow();
    const had = kept.get(`${m.id}\u0000${kind}\u0000${schema}`);
    let verdict = had ? K.judgeCrystal(seed, s, m, had.model, wanted, nowMs, me, newest) : null;
    if (verdict?.use !== "fresh" && !(had && Date.now() - had.at < Math.min(t.recheckMs, 1_000) && verdict)) verdict = K.judgeCrystal(seed, s, m, await read(S, m.id, kind, schema), wanted, nowMs, me, newest);
    if (verdict!.use === "no") {
      count(`${name}.miss.${verdict!.why}`);
      const model = kept.get(`${m.id}\u0000${kind}\u0000${schema}`)?.model;
      // The store holds a later history than this state: the file was put back by hand. The next commit starts a new line.
      if (model && compareVersions(model.version, versionOf(newest) ?? at) > 0 && Date.now() - aheadAt > 60_000) {
        aheadAt = Date.now();
        breakLine();
      }
      ask(m.id, K.CRYSTAL, PRIORITY_NOW, at);
      return null;
    }
    count(`${name}.${verdict!.use === "fresh" ? "hit" : "stale"}`);
    countAge(verdict!.ageMs);
    noteServed(m.id, schema);
    if (verdict!.use === "fresh") return { rows: verdict!.rows };
    ask(m.id, K.CRYSTAL, PRIORITY_STALE, at);
    return { rows: verdict!.rows, until: Date.now() + t.recheckMs };
  } catch {
    count(`${name}.miss.down`);
    return null;
  }
}

/* ---------- shadow ---------- */
let shadowing = 0;
/**
 * RN_VIEWS=shadow: the live answer went out already; on a sample, the stored one is read and judged after it, and when
 * it would have been served as fresh, compared with it. Counts only.
 */
export function shadowCrystal(seed: Seed, s: State, m: Member, v: CrystalVariant, live: DayRows, nowMs: number): void {
  const name = `crystal.${v}`;
  if (Math.random() >= viewsTiming().sample || shadowing >= 25) return;
  shadowing++;
  setTimeout(() => {
    void (async () => {
      const at = ensureVersion(s);
      if (!at) return count(`${name}.shadow.version`);
      const { K, S } = await load();
      const schema = K.schemaOf(seed);
      const wanted = [...live.byDay.keys()];
      const model = await read(S, m.id, K.kindOf(v), schema);
      const x = K.judgeCrystal(seed, s, m, model, wanted, nowMs, undefined, await loadedNow());
      noteServed(m.id, schema);
      // Built from a commit after this answer's state: nothing to compare.
      if (x.use !== "no" && model && compareVersions(model.version, at) > 0) return count(`${name}.shadow.newer`);
      if (x.use === "no" || x.use === "stale") {
        count(`${name}.shadow.${x.use === "no" ? x.why : "stale"}`);
        ask(m.id, K.CRYSTAL, PRIORITY_STALE, at);
        return;
      }
      count(`${name}.shadow.${sameDays(live, x.rows)}`);
      countAge(x.ageMs);
    })()
      .catch(() => count(`${name}.shadow.down`))
      .finally(() => shadowing--);
  }, 0).unref?.();
}
/**
 * "match": the same days, rows and words. "clock": the same signals on the same days, and only a score, a strength or
 * the words of an age moved in the minutes between the two moments they were worked out for. "mismatch": anything else.
 */
export function sameDays(a: DayRows, b: DayRows): "match" | "clock" | "mismatch" {
  const full = (d: DayRows) => JSON.stringify([d.ready, [...d.byDay]]);
  if (full(a) === full(b)) return "match";
  const keys = (d: DayRows) => JSON.stringify([d.ready, [...d.byDay].map(([day, rows]) => [day, rows.map((x) => `${x.k}|${x.c}`).sort()])]);
  return keys(a) === keys(b) ? "clock" : "mismatch";
}

/* ---------- the watch's signals ---------- */
/**
 * What the alerts' watch reads of the whole-table pass (lib/notify/events.ts), worked out by the worker for exactly this
 * window and at least this state. Null: no worker took it in time, or anything failed; the pass runs here as before.
 */
export const watchFromView = (seed: Seed, s: State, sinceMs: number, nowMs: number, funding: FundingEvent[]): Promise<RawSignal[] | null> =>
  viewsServe() ? askWatch(seed, s, sinceMs, nowMs, funding, "watch") : Promise.resolve(null);
/** RN_VIEWS=shadow: the pass ran here and its signals are in use; the worker's answer for the same window is compared with them, afterwards. */
export function shadowWatch(seed: Seed, s: State, sinceMs: number, nowMs: number, funding: FundingEvent[], live: readonly RawSignal[]): void {
  if (!viewsShadow()) return;
  void (async () => {
    const got = await askWatch(seed, s, sinceMs, nowMs, funding, "watch.shadow.ask");
    if (!got) return;
    const { K } = await load();
    // Built from a later commit (one landed in between), the worker may rightly hold more.
    const mine = JSON.stringify(live.filter((x) => K.WATCHED.has(x.kind)));
    const same = mine === JSON.stringify(got);
    count(same ? "watch.shadow.match" : (await loadedNow()) === s ? "watch.shadow.mismatch" : "watch.shadow.newer");
  })().catch(() => count("watch.shadow.down"));
}
async function askWatch(seed: Seed, s: State, sinceMs: number, nowMs: number, funding: FundingEvent[], name: string): Promise<RawSignal[] | null> {
  try {
    const want = ensureVersion(s);
    if (!want) return null;
    const { K, S } = await load();
    const t = viewsTiming();
    const schema = K.schemaOf(seed);
    const id = `${S.SHARED}watch:${sinceMs}:${nowMs}:${want.line}:${want.n}`;
    const t0 = Date.now();
    await withinTime(() => S.enqueue([{ memberId: id, kind: K.WATCH, priority: 200, want, args: { sinceMs, nowMs, funding } }], schema), 5_000);
    let taken = false;
    let got: RawSignal[] | null = null;
    while (Date.now() - t0 < t.askMs) {
      await new Promise((r) => setTimeout(r, 250));
      const model = await withinTime(() => S.readModel(id, K.WATCH, schema), 5_000);
      if (model && compareVersions(model.version, want) >= 0) {
        got = model.doc as RawSignal[];
        break;
      }
      taken ||= await withinTime(() => S.askTaken(id, K.WATCH, schema), 5_000);
      if (!taken && Date.now() - t0 > t.askTakenMs) break;
    }
    void withinTime(() => S.dropAsk(id, K.WATCH, schema), 5_000).catch(() => undefined);
    count(got ? `${name}.hit` : `${name}.miss.worker`);
    return got;
  } catch {
    count(`${name}.miss.down`);
    return null;
  }
}
