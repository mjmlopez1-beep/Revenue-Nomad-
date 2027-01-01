/**
 * The companies a scan brought in get their public facts that day, before anything else waits its turn:
 *
 *   1. Their postings (lib/facts/postings.ts, with RN_SITE_FACTS): what a posting says of the company, its website too.
 *   2. A website for those still without one (lib/websites, with RN_WEBSITES=1).
 *   3. Their websites (lib/about/run.ts, with RN_ABOUT=1): About, industry, how it sells and, with RN_SITE_FACTS, where it
 *      is and how many work there. aboutTargets puts companies hiring now that were never read first; the rest of the
 *      run's limit goes to the backlog, as before.
 *
 * Every page is fetched from the company's own site or the posting, with the same reader, robots.txt and pace as always:
 * no paid credit is spent here, on any company. Each step keeps to its job's own cap for the day. A step that fails costs
 * only itself.
 */
import { postingsReadOn, loadState } from "../table";
import { POSTINGS_NIGHT_MAX, readPostings, type PostingRunOpts } from "../facts/postings";
import { NEW_KEPT } from "../websites/types";
import { settingOf } from "../schedule";
import { aboutRunOver, runAbout, type RunOpts } from "./run";

/** Postings read right after a scan, at most: part of the day's POSTINGS_NIGHT_MAX. */
export const NEW_POSTINGS_MAX = 50;

export async function readAfterScan(limit: number, o: { postings?: PostingRunOpts; websites?: import("../websites/run").RunOpts; about?: RunOpts } = {}): Promise<void> {
  const failed = (what: string) => (e: unknown) => console.error(`after the scan: ${what} failed`, e instanceof Error ? e.message : "error");
  await (async () => {
    const left = Math.min(NEW_POSTINGS_MAX, POSTINGS_NIGHT_MAX - postingsReadOn(await loadState(), Date.now()));
    if (left > 0) await readPostings({ ...o.postings, limit: left, newOnly: true });
  })().catch(failed("reading the new postings"));
  await (async () => {
    const w = await import("../websites/run");
    const s = await loadState();
    // Off, by its switch or on its schedule: no website is looked for.
    if (!w.websitesOn() || settingOf(s.schedule, "websites").every === "off") return;
    await w.runWebsites({ ...o.websites, limit: NEW_KEPT, hiringOnly: true });
  })().catch(failed("looking for websites"));
  // A run already going picked its companies before this scan: this one starts after it.
  await aboutRunOver();
  await runAbout({ ...o.about, limit }).catch(failed("reading the websites"));
}
