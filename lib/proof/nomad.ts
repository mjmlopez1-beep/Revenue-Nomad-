/**
 * What clients said about the member on their own Revenue Nomad profile, for their Proof page. Read only when they turn it on, from
 * the profile Revenue Nomad gave for the email they sign in with, then once a day while it is on. Off, the profile gone or a review gone:
 * what was kept goes. The words are the reviewer's own, a whole sentence or nothing (lib/rnlink/stories.ts).
 */
import { rnLinkFor, rnLinkOn } from "../rnlink";
import { readProfilePage } from "../rnlink/readPage";
import { myJobs, storiesOf } from "../rnlink/stories";
import type { RnEngagement } from "../rnlink/model";
import { ownerOf } from "../caseShare/store";
import { loadSeed, loadState, tableInternals as T } from "../table";
import { bookIn } from "./core";
import type { NomadKeep } from "./types";

const DAY = 86_400_000;

/** Null: nothing there to show. "later": Revenue Nomad did not answer. */
export async function readNomad(url: string, jobs: NomadKeep["jobs"], first: string, nowMs: number): Promise<NomadKeep | null | "later"> {
  const p = await readProfilePage(url);
  if (p.outcome === "later") return "later";
  if (p.outcome !== "read") return null;
  const known: RnEngagement[] = jobs.map((j) => ({ ...j, role: null, end: null, current: false, anon: false }));
  const count = myJobs(p.blocks, known).reviews.length;
  if (!count) return null;
  const quotes = storiesOf(p.blocks, known, first, 600).flatMap((x) => (x.review && x.review.text.length <= 170 ? [{ text: x.review.text, by: x.review.by, title: x.review.title, co: x.job.company }] : []));
  return { url, count, quotes, jobs, at: new Date(nowMs).toISOString() };
}
/** The profile their sign-in email has, looked up now when it was not before. */
export async function profileFor(token: string | null, memberId: string, nowMs: number): Promise<{ url: string; jobs: NomadKeep["jobs"] } | null> {
  if (!rnLinkOn()) return null;
  if (!(await loadState()).rnlink?.[memberId]?.at) await rnLinkFor(token, { again: true, nowMs });
  const r = (await loadState()).rnlink?.[memberId];
  return r?.found && !r.mine && r.data?.profileUrl ? { url: r.data.profileUrl, jobs: r.data.engagements.flatMap((e) => (e.company && !e.anon ? [{ company: e.company, start: e.start }] : [])) } : null;
}

/** Once a day for each page that shows them (lib/jobs.ts). A few at a time: the rest wait for the next look. */
export async function nomadTick(nowMs = Date.now()): Promise<void> {
  const s = await loadState();
  if (!Object.keys(s.proof?.by ?? {}).length) return;
  const seed = await loadSeed();
  const due = Object.entries(s.proof?.by ?? {}).filter(([, b]) => b.home?.rn && !(nowMs - Date.parse(b.home.rn.tried ?? b.home.rn.at) < DAY)).slice(0, 5);
  for (const [id, b] of due) {
    const was = b.home!.rn!;
    const m = ownerOf(seed, s, id);
    const got = await readNomad(was.url, was.jobs, (s.profiles[id]?.displayName || m?.name || "").trim().split(/\s+/)[0] ?? "", nowMs);
    await T.mutate((d) => {
      const h = bookIn(d, id)?.home;
      if (!h?.rn || h.rn.url !== was.url) return;
      // No answer today: asked again tomorrow, and after a week without one what was kept goes.
      if (got === "later" && nowMs - Date.parse(h.rn.at) < 7 * DAY) h.rn.tried = new Date(nowMs).toISOString();
      else if (got && got !== "later") h.rn = got;
      else delete h.rn;
    });
  }
}
