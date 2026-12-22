/**
 * The builder (lib/views/README.md), in the worker process only: it works out members' finished answers from the state
 * file the web process wrote, and stores them. Never on a request, never in the web process.
 *
 *   look    every RN_VIEWS_SCAN_MS, when the state or the clock moved: every kept answer is judged by the state's own
 *           record of what each commit changed (lib/views/version.ts), and only the ones that no longer hold are queued.
 *           Members on the site first, then the ones seen lately; the rest are built when they ask.
 *   claim   up to RN_VIEWS_BATCH from the queue under a lease, so two workers never build the same one, and one that
 *           died leaves its work to the other.
 *   build   the whole-table passes once for the version (in steps), then each member's own days.
 *   store   never over a newer version. A failed build is tried again after a wait that doubles.
 */
import { randomBytes } from "node:crypto";
import { loadSeed, loadState, loadStateFresh, tableInternals as T, type Seed, type State } from "../table";
import { detectSignalsSliced, type RawSignal } from "../radar/signals";
import type { FundingEvent } from "../radar/sources/funding";
import { functionFor } from "../notify";
import { viewsBuilder, viewsTiming } from "./env";
import { CRYSTAL, CRYSTAL_KINDS, WATCH, buildCrystal, needsBuild, ownOf, schemaOf, warmCrystalModel } from "./kinds";
import { count, measure, startMetrics } from "./metrics";
import { claim, enqueue, finish, giveBack, modelMetas, storeStats, sweep, sweepSchemas, type ModelMeta, type QueueRow } from "./store";
import { compareVersions, versionOf, type Version } from "./version";

const DAY = 86_400_000;
const PRIORITY = { active: 40, idle: 10 } as const;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const breathe = () => new Promise<void>((r) => setImmediate(r));

/** This worker, for its leases. */
export const workerName = `w${process.pid.toString(36)}-${randomBytes(4).toString("hex")}`;

/**
 * The moment the shared passes are worked out for: kept for a version for a few minutes, so every member built on it
 * reads the same passes instead of a new minute working them all out again.
 */
let clock: { key: string; at: number } | null = null;
function clockFor(v: Version, nowMs: number): number {
  const key = `${v.line}:${v.n}`;
  const keep = Math.min(5 * 60_000, viewsTiming().freshMs / 3);
  if (clock && clock.key === key && nowMs >= clock.at && nowMs - clock.at < keep && new Date(clock.at).getUTCDate() === new Date(nowMs).getUTCDate()) return clock.at;
  clock = { key, at: nowMs };
  return nowMs;
}
let passes = 0;
/** For the checks: how many times the whole-table passes were worked out. */
export const passCount = () => passes;
let warmed = "";
async function warm(seed: Seed, s: State, v: Version, at: number): Promise<void> {
  const key = `${v.line}:${v.n}:${at}`;
  if (warmed === key) return;
  const t0 = performance.now();
  await warmCrystalModel(seed, s, at);
  passes++;
  warmed = key;
  measure("passes", performance.now() - t0);
}

const members = (seed: Seed, s: State) => T.memberIndex(seed, s).all.filter((m) => !s.closures?.[m.id]);
const seenMs = (s: State, id: string) => Date.parse(String((s.seen as Record<string, unknown> | undefined)?.[id] ?? "")) || 0;

/** Which kept answers no longer hold, queued. Returns how many. */
export async function look(seed: Seed, s: State, nowMs = Date.now()): Promise<number> {
  const at = versionOf(s);
  if (!at) return 0;
  const t = viewsTiming();
  const schema = schemaOf(seed);
  const { metas: list, asOf } = await modelMetas(schema);
  const metas = new Map<string, ModelMeta[]>();
  for (const m of list) metas.set(m.memberId, [...(metas.get(m.memberId) ?? []), m]);
  const rows: Parameters<typeof enqueue>[0] = [];
  let i = 0;
  for (const m of members(seed, s)) {
    if (++i % 50 === 0) await breathe();
    const mine = (metas.get(m.id) ?? []).filter((x) => (CRYSTAL_KINDS as readonly string[]).includes(x.kind));
    const read = Math.max(0, ...mine.map((x) => x.readMs));
    const active = nowMs - read < t.activeMs;
    // Nobody is here for this one: the next time they ask builds it.
    if (!active && nowMs - Math.max(read, seenMs(s, m.id)) > t.idleDays * DAY) continue;
    if (mine.length < CRYSTAL_KINDS.length) {
      if (functionFor(s, m)) rows.push({ memberId: m.id, kind: CRYSTAL, priority: active ? PRIORITY.active : PRIORITY.idle, want: at });
      continue;
    }
    const oldest = mine.reduce((a, b) => (compareVersions(b.version, a.version) < 0 || b.forMs < a.forMs ? b : a));
    let need: ReturnType<typeof needsBuild>;
    try {
      need = needsBuild(s, { ...oldest.version, forMs: oldest.forMs, own: oldest.own }, ownOf(seed, s, m).own, m.id, nowMs);
    } catch {
      // One member's record that can't be read never stops the look over the others: they take the live path.
      count("look.failed");
      continue;
    }
    if (need === "no") continue;
    const gap = active ? t.activeGapMs : t.idleGapMs;
    if (need === "soon" && nowMs - Math.min(...mine.map((x) => x.builtMs)) < gap) continue;
    rows.push({ memberId: m.id, kind: CRYSTAL, priority: (active ? PRIORITY.active : PRIORITY.idle) + (need === "now" ? 5 : 0), want: at });
  }
  await enqueue(rows, schema, asOf);
  return rows.length;
}

/** One claimed answer, built and stored. */
async function buildOne(q: QueueRow, seed: Seed, s: State, schema: string): Promise<void> {
  const v = versionOf(s)!;
  const t0 = performance.now();
  if (q.kind === WATCH) {
    const a = q.args as { sinceMs: number; nowMs: number; funding: FundingEvent[] };
    const found: RawSignal[] = (await detectSignalsSliced(seed, s, a.sinceMs, a.nowMs, a.funding ?? [])).filter((x) => !x.reopen && !x.standing && WATCHED.has(x.kind));
    await finish(workerName, q, [{ memberId: q.memberId, kind: WATCH, version: v, own: "", forMs: a.nowMs, buildMs: performance.now() - t0, doc: found }], v, schema);
    measure("build.watch", performance.now() - t0);
    return;
  }
  const m = q.kind === CRYSTAL ? T.memberIndex(seed, s).byId.get(q.memberId) : undefined;
  // Nobody any more, or an ask this build does not know: nothing to build.
  if (!m || s.closures?.[m.id]) return void (await finish(workerName, q, [], v, schema));
  const at = clockFor(v, Date.now());
  await warm(seed, s, v, at);
  const t1 = performance.now();
  const models = await buildCrystal(seed, s, m, at, breathe);
  const { stored } = await finish(workerName, q, models, v, schema);
  count("built", models.length);
  if (stored < models.length) count("built.older", models.length - stored);
  measure("build.crystal", performance.now() - t1);
}
/** The kinds the watch and the workflows read (lib/notify/events.ts). */
const WATCHED: ReadonlySet<string> = new Set(["role", "adjacent", "seat", "arrival", "funding"]);

/** Claim and build one batch. Returns how many it claimed. */
export async function work(seed: Seed): Promise<number> {
  const t = viewsTiming();
  const schema = schemaOf(seed);
  const rows = await claim(workerName, t.batch, t.leaseMs, schema);
  if (!rows.length) return 0;
  const want = rows.reduce((a, r) => (compareVersions(r.want, a) > 0 ? r.want : a), rows[0].want);
  let s = await loadState();
  let v = versionOf(s);
  if (!v || compareVersions(v, want) < 0) v = versionOf((s = await loadStateFresh()));
  for (const q of rows) {
    // Asked for on a state the web process has not written to the file yet: back in a moment, no failure.
    if (!v || compareVersions(v, q.want) < 0) {
      await giveBack(workerName, q, 400, false, schema);
      continue;
    }
    try {
      await buildOne(q, seed, s, schema);
    } catch (e) {
      count("build.failed");
      const wait = Math.min(t.backoffMaxMs, t.backoffMs * 2 ** Math.min(20, Math.max(0, q.attempts - 1)));
      if (q.attempts === 1) console.error(`views worker: a build failed (${e instanceof Error ? e.name : "error"}); trying again in ${wait} ms`);
      await giveBack(workerName, q, wait, true, schema);
    }
    await breathe();
  }
  return rows.length;
}

let running: Promise<void> | null = null;
let stopping = false;
/** The builder's loop: one at a time in a process. */
export function startBuilder(): void {
  if (running || !viewsBuilder()) return;
  stopping = false;
  startMetrics("worker", true);
  console.log(`views worker: building the read models (RN_VIEWS=${process.env.RN_VIEWS})`);
  running = loop().finally(() => (running = null));
}
export async function stopBuilder(): Promise<void> {
  stopping = true;
  await running;
}

async function loop(): Promise<void> {
  let lookedAt = 0;
  let sweptAt = 0;
  let failures = 0;
  while (!stopping) {
    const t = viewsTiming();
    try {
      const seed = await loadSeed();
      if (Date.now() - lookedAt >= t.scanMs) {
        const s = await loadStateFresh();
        const t0 = performance.now();
        const n = await look(seed, s);
        lookedAt = Date.now();
        measure("look", performance.now() - t0);
        if (n) count("queued", n);
        if (versionOf(s) && Date.now() - sweptAt > 30_000) {
          sweptAt = Date.now();
          await sweep(members(seed, s).map((m) => m.id));
          await sweepSchemas(schemaOf(seed));
          measure("queue.length", (await storeStats(schemaOf(seed))).queued);
        }
      }
      const n = await work(seed);
      failures = 0;
      if (!n) await sleep(t.tickMs);
    } catch (e) {
      // Postgres away, or the state file not readable yet: wait, longer each time. The app answers the live way meanwhile.
      failures++;
      count("loop.failed");
      if (failures === 1) console.error(`views worker: waiting (${(e as { code?: string })?.code ?? (e instanceof Error ? e.name : "error")})`);
      await sleep(Math.min(t.backoffMaxMs, t.backoffMs * 2 ** Math.min(8, failures - 1)));
    }
  }
}
