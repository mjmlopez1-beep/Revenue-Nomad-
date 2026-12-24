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
import { loadSeed, loadState, seatKeepCounts, tableInternals, warmTables, warmedRecords } from "./table";
import { pathsOn } from "./paths/place";
import { directoryOf, worldOf } from "./paths/world";
import { viewsServe } from "./views/web";
import { viewLoad } from "./viewQueue";
import { inWorker } from "./worker/role";

const QUIET_MS = 15_000;
/** How many of the members seen in the last day have their days ready before they ask. */
const RECENT = 12;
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
      const w = [await loadSeed(), await loadState()] as const;
      worldOf(...w);
      directoryOf(...w);
      said.push(`contacts ${at()}`);
    }
    // Those here last come first: they are the ones most likely waiting.
    const day = new Date(Date.now() - 86_400_000).toISOString();
    const last = Object.entries(s.seen ?? {}).filter(([, v]) => typeof v === "string" && v > day).sort((a, b) => (a[1] < b[1] ? 1 : -1)).slice(0, RECENT);
    for (const [id] of last) {
      // A page in line goes first, and works the same thing out for itself.
      if (pagesNow()) break;
      await radar.warmDays(await loadSeed(), await loadState(), id, Date.now());
    }
    said.push(`days ${at()}`);
    await quiet();
    await warmTables();
    const { blocksOf, codecs } = await import("./viewGzip");
    for (const recs of await warmedRecords()) for (const c of codecs()) await blocksOf(recs, c);
    said.push(`tables ${at()}`);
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

/** Start working out what everyone's pages share, once. Never throws, and nothing waits for it. */
export function startWarm(): void {
  if (warm.run || process.env.RN_WARM_TABLE === "off" || inWorker()) return;
  warm.run = run();
}
/** The jobs' own look at what is due waits for it, this long at most: a pass of theirs beside it kept Home waiting. */
export async function afterWarm(max = 30_000): Promise<void> {
  if (process.env.NODE_ENV === "production") startWarm();
  if (warm.run && !warm.done) await Promise.race([warm.run, sleep(max, undefined, { ref: false })]);
}
/** For the checks: whether it is done. */
export const warmedUp = (): boolean => warm.done;
