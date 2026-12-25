/**
 * A server that has just started has nothing worked out. The one before it has stopped already (a deploy with a volume
 * stops the old server first), so members are waiting from the first moment: GET /api/health says ok as soon as the state
 * is loaded, and what everyone's pages share is worked out from the start (lib/warmStart.ts), in the background,
 * in the order it is needed:
 *
 *  1. the records' graph and Crystal Ball's whole-table passes, which Home, Today and Crystal Ball all read (from the disk
 *     when the last server kept them, lib/radar/passFile.ts);
 *     With the read models on (lib/views) Home needs the graph alone, and the passes follow the first pages;
 *     Then the companies and people a member's contacts are matched against (lib/paths/world.ts);
 *  2. the days of the members seen last;
 *  3. once no page is being drawn (or after QUIET_MS): the shared table, the open one, and their compressed blocks.
 *
 * Meanwhile a page waits in its line (lib/readShare.ts) or is told to come back and keeps its loading screen; it is never
 * given an empty answer. RN_WARM_TABLE=off: nothing is built ahead.
 */
import { setTimeout as sleep } from "node:timers/promises";
import { heavyLoad } from "./readShare";
import { accessesOf, keepParts, loadSeed, loadState, memberById, seatKeepCounts, stateVersion, tableInternals, warmTables, warmedRecords } from "./table";
import { pathsOn } from "./paths/place";
import { worldReady } from "./paths/world";
import { viewsServe } from "./views/web";
import { timed } from "./slow";
import { viewLoad } from "./viewQueue";
import { inWorker } from "./worker/role";

const QUIET_MS = 15_000;
/** How many of the members seen in the last day have their days ready before they ask. */
const RECENT = 12;
/** And how many have their Companies lists ready (RN_WARM_LISTS). */
const RECENT_LISTS = () => ((n) => (process.env.RN_WARM_LISTS && Number.isFinite(n) && n >= 0 ? n : 40))(Number(process.env.RN_WARM_LISTS));
const g = globalThis as { __merlinWarm?: { run: Promise<void> | null; done: boolean } };
const warm = (g.__merlinWarm ??= { run: null, done: false });

const pagesNow = () => heavyLoad() + viewLoad() > 0;
/** Until nothing has been asked for for half a second, or `max`. */
async function quiet(max = QUIET_MS): Promise<void> {
  const until = Date.now() + max;
  let still = 0;
  while (Date.now() < until && still < 5) {
    still = pagesNow() ? 0 : still + 1;
    await sleep(100, undefined, { ref: false });
  }
}

/** Lists nobody has come for by now are left to the member's own first ask. */
const LISTS_FOR_MS = 10 * 60_000;
/**
 * Pieces of work one at a time, none started while a page is being drawn or within `still` ms of one: pages always go first
 * (Dec 23, 2026: a page that came while a list was being made took about twice as long). Stops after `max` ms, how many
 * pieces were done. A piece that fails is the page's to say.
 */
export async function behindPages(pieces: readonly (() => Promise<unknown>)[], busy: () => boolean, still = 300, max = LISTS_FOR_MS): Promise<number> {
  const until = Date.now() + max;
  let lastPage = Date.now();
  let did = 0;
  for (const work of pieces) {
    for (;;) {
      if (busy()) lastPage = Date.now();
      else if (Date.now() - lastPage >= still) break;
      if (Date.now() >= until) return did;
      await sleep(50, undefined, { ref: false });
    }
    if (Date.now() >= until) return did;
    await work().catch(() => null);
    did++;
    // What came while it ran is seen before the next one starts.
    await sleep(1, undefined, { ref: false });
  }
  return did;
}

async function run(): Promise<void> {
  const t0 = performance.now();
  const at = () => `${((performance.now() - t0) / 1000).toFixed(1)} s`;
  const said: string[] = [];
  try {
    const [radar, signals, file] = await Promise.all([import("./radar"), import("./radar/signals"), import("./radar/passFile")]);
    signals.useQuiet(quiet);
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    said.push(`state ${at()}`);
    // With the read models on, Home needs only the records' graph: the passes wait until the first pages are drawn.
    if (viewsServe()) {
      await tableInternals.prepare(seed, s);
      said.push(`graph ${at()}`);
      await quiet();
    }
    await radar.warmDays(await loadSeed(), await loadState(), null, Date.now());
    said.push(`passes ${at()} (${file.restored ?? "worked out"})`);
    // What a member's contacts are matched against, the same for everyone: Home asks which of its picks they have a way into.
    if (pathsOn()) {
      await worldReady(await loadSeed(), await loadState());
      said.push(`contacts ${at()}`);
    }
    // Those here last come first: they are the ones most likely waiting.
    const lately = seenLately(s.seen).slice(0, Math.max(RECENT, RECENT_LISTS()));
    const last = lately.slice(0, RECENT);
    for (const id of last) {
      // A page in line goes first, and works the same thing out for itself.
      if (pagesNow()) break;
      await radar.warmDays(await loadSeed(), await loadState(), id, Date.now());
    }
    said.push(`days ${at()}`);
    await quiet();
    // For the plans of those here lately alone: each plan's records are a whole table's worth of memory.
    const plans = lately.length ? new Set(await accessesOf(lately)) : undefined;
    await warmTables(plans);
    const { blocksOf, codecs } = await import("./viewGzip");
    for (const recs of await warmedRecords(plans)) for (const c of codecs()) await blocksOf(recs, c);
    said.push(`tables ${at()}`);
    // Companies' lists (lib/list/targets.ts) of those here last, behind any page.
    const [{ targetsPage }, { targetsAsk }] = await Promise.all([import("./targetsPage"), import("@/app/post/ui3/targetsModel")]);
    const now = await loadState();
    const people = (await Promise.all(lately.slice(0, RECENT_LISTS()).map(memberById))).filter((m) => !!m);
    const [{ pathsView }, { warmView }] = await Promise.all([import("./paths"), import("./paths/ways")]);
    // Each member's in three pieces, the parts first: a page that comes meanwhile waits for one of them at most.
    const pieces = people.flatMap((m) => [() => pathsView(m.token, Date.now()), () => warmView(m.token, Date.now()), () => targetsPage(m.token, targetsAsk({ tab: "all" }))]);
    const did = await behindPages(pieces, pagesNow);
    said.push(`lists ${at()}${did < pieces.length ? ` (${Math.floor(did / 3)} of ${people.length})` : ""}`);
    file.startKeeping(() => !pagesNow());
  } catch (e) {
    said.push(`stopped by ${e instanceof Error ? e.name : "an error"}`);
  }
  warm.done = true;
  console.log(`warm: ${said.join(", ")}`);
  // "Are these yours?" (lib/table.ts seatKeepCounts): what it changes for members who joined before it. Counts only, once nothing waits for the start any more.
  try {
    await quiet();
    const k = seatKeepCounts(await loadSeed(), await loadState());
    console.log(`seat claims: ${k.keep} existing members keep their seats (${k.byEmail} by the email on file); ${k.asked} members' name-only seats (${k.askedSeats} seats) go back to being asked`);
  } catch (e) {
    console.log(`seat claims: not counted (${e instanceof Error ? e.name : "an error"})`);
  }
}

/** The members seen in the last day, the latest first. */
const seenLately = (seen: Record<string, unknown> | undefined): string[] => {
  const day = new Date(Date.now() - 86_400_000).toISOString();
  return Object.entries(seen ?? {})
    .filter((x): x is [string, string] => typeof x[1] === "string" && x[1] > day)
    .sort((a, b) => (a[1] < b[1] ? 1 : -1))
    .map(([id]) => id);
};
/** The members' own pages are looked at again this long after the last time, however often a job saves. */
const RECENT_EVERY_MS = 10 * 60_000;
/**
 * The days and warm paths of the members seen last, made again after a change to the table they are read from (Dec 25, 2026: a
 * job had saved, and the first member back waited 2.7 s for their own). What still stands is found at once. Behind any page; how
 * many pieces were done.
 */
export async function keepRecent(busy: () => boolean = pagesNow): Promise<number> {
  if (!pathsOn()) return 0;
  const [s, radar, { freshPasses, passesFresh }, { pathsView }, { warmView }] = await Promise.all([loadState(), import("./radar"), import("./radar/signals"), import("./paths"), import("./paths/ways")]);
  // With the token that works now: the index holds the first one, which stops working when a member gets a new sign-in link.
  const people = (await Promise.all(seenLately(s.seen).slice(0, RECENT).map(memberById))).filter((m) => !!m);
  if (!people.length) return 0;
  // What is read from Crystal Ball's passes of before the change is shown and never kept (passesFresh): this state's own come first.
  const passes = async () => {
    const [seed, s] = [await loadSeed(), await loadState()];
    await radar.warmDays(seed, s, null, Date.now());
    if (!passesFresh(s)) await freshPasses(seed, s, Date.now());
  };
  const own = people.flatMap((m) => [async () => radar.warmDays(await loadSeed(), await loadState(), m.id, Date.now()), () => pathsView(m.token, Date.now()), () => warmView(m.token, Date.now())]);
  return behindPages([passes, ...own], busy, 300, RECENT_EVERY_MS / 2);
}

/** How often keepWarm looks: well inside the minute between a part's refresh and its end (SHARED_REFRESH_MS, SHARED_KEEP_MS). */
export const KEEP_TICK_MS = 20_000;
/**
 * What everyone's pages share, kept ready after the start while nobody is here (Dec 24, 2026: the first member back after a quiet
 * spell waited for it all to be built from nothing): the shared tables, the own pages of
 * the members seen last, and Crystal Ball's passes at each turn of the hour. Behind any page. RN_KEEP_WARM=off: left to the next member who asks.
 */
async function keepWarm(): Promise<void> {
  if (process.env.RN_KEEP_WARM === "off") return;
  const radar = await import("./radar");
  let hour = Math.floor(Date.now() / 3_600_000);
  let made = -1;
  let madeAt = 0;
  for (;;) {
    await sleep(KEEP_TICK_MS, undefined, { ref: false });
    try {
      await quiet();
      await keepParts();
      const v = stateVersion();
      if (v !== made && Date.now() - madeAt >= RECENT_EVERY_MS) {
        madeAt = Date.now();
        await keepRecent();
        made = v;
      }
      const now = Math.floor(Date.now() / 3_600_000);
      if (now === hour) continue;
      await quiet();
      await radar.warmDays(await loadSeed(), await loadState(), null, Date.now());
      hour = now;
    } catch {
      /* looked at again next time */
    }
  }
}

/** What the pages' answers are made with. Read in one after another, the thread given back between. */
const CODE: (() => Promise<unknown>)[] = [
  () => import("./radar"), () => import("./radar/signals"), () => import("./radar/passFile"), () => import("./paths"), () => import("./paths/ways"), () => import("./paths/suggest"),
  () => import("./dayList"), () => import("./firstPage"), () => import("./targetsPage"), () => import("./list/targets"), () => import("./hiringNow"), () => import("./peers"), () => import("./fractionals"),
  () => import("./movesView"), () => import("./today"), () => import("./messages"), () => import("./viewGzip"), () => import("./pipelineActions"),
];
let code: Promise<void> | null = null;
/**
 * The program's code, loaded before the server says it is ready (GET /api/health): loaded on the first page instead, it
 * held that page and everyone's for about 400 ms (measured Dec 23, 2026). Never throws: what fails here fails in the page
 * that needs it, as before.
 */
export function loadCode(): Promise<void> {
  return (code ??= timed("code.load:all", async () => {
    for (const f of CODE) {
      await f().catch(() => {});
      await new Promise<void>((r) => setImmediate(r));
    }
  }));
}

/** Start working out what everyone's pages share, once. Never throws, and nothing waits for it. */
export function startWarm(): void {
  if (warm.run || process.env.RN_WARM_TABLE === "off" || inWorker()) return;
  warm.run = run();
  void warm.run.then(keepWarm).catch(() => undefined);
}
/** The jobs' own look at what is due waits for it, this long at most: a pass of theirs beside it kept Home waiting. */
export async function afterWarm(max = 30_000): Promise<void> {
  if (process.env.NODE_ENV === "production") startWarm();
  if (warm.run && !warm.done) await Promise.race([warm.run, sleep(max, undefined, { ref: false })]);
}
/** For the checks: whether it is done. */
export const warmedUp = (): boolean => warm.done;
