/**
 * What clients said about the member on their own Revenue Nomad profile, for their Proof page. Read only when they turn it on, from
 * the profile Revenue Nomad gave for the email they sign in with, then once a day while it is on. Off, the profile gone or a review gone:
 * what was kept goes. The words are the reviewer's own, a whole sentence or nothing (lib/rnlink/stories.ts).
 */
import { rnLinkFor, rnLinkOn } from "../rnlink";
import { readProfilePage } from "../rnlink/readPage";
import { myJobs, storiesOf } from "../rnlink/stories";
import type { RnEngagement } from "../rnlink/model";
import { loadState, tableInternals as T } from "../table";
import { bookIn } from "./core";
import { PROOF_LIMITS, type NomadKeep } from "./types";

const DAY = 86_400_000;

/** Null: nothing there to show. "later": Revenue Nomad did not answer. */
export async function readNomad(url: string, known: RnEngagement[], first: string, nowMs: number): Promise<NomadKeep | null | "later"> {
  const p = await readProfilePage(url);
  if (p.outcome === "later") return "later";
  if (p.outcome !== "read") return null;
  const count = myJobs(p.blocks, known).reviews.length;
  if (!count) return null;
  const quotes = storiesOf(p.blocks, known, first, 600).flatMap((x) => (x.review && x.review.text.length <= 170 ? [{ text: x.review.text, by: x.review.by, title: x.review.title, co: x.job.company }] : []));
  return { url, count, quotes, at: new Date(nowMs).toISOString() };
}
/** The profile their sign-in email has, looked up now when it was not before. */
export async function profileFor(token: string | null, memberId: string, nowMs: number): Promise<{ url: string; known: RnEngagement[] } | null> {
  if (!rnLinkOn()) return null;
  if (!(await loadState()).rnlink?.[memberId]?.at) await rnLinkFor(token, { again: true, nowMs });
  const r = (await loadState()).rnlink?.[memberId];
  return r?.found && !r.mine && r.data?.profileUrl ? { url: r.data.profileUrl, known: r.data.engagements } : null;
}

/** Once a day for each page that shows them (lib/jobs.ts). A few at a time: the rest wait for the next look. */
export async function nomadTick(nowMs = Date.now()): Promise<void> {
  const s = await loadState();
  const due = Object.entries(s.proof?.by ?? {}).filter(([, b]) => b.home?.rn && !(nowMs - Date.parse(b.home.rn.at) < DAY)).slice(0, 5);
  for (const [id, b] of due) {
    const was = b.home!.rn!;
    const m = T.memberIn(s, id);
    const got = await readNomad(was.url, s.rnlink?.[id]?.data?.engagements ?? [], (s.profiles[id]?.displayName || m?.name || "").trim().split(/\s+/)[0] ?? "", nowMs);
    await T.mutate((d) => {
      const h = bookIn(d, id)?.home;
      if (!h?.rn || h.rn.url !== was.url) return;
      // No answer today: asked again tomorrow, and after a week without one what was kept goes.
      if (got === "later") h.rn = nowMs - Date.parse(h.rn.at) > 7 * DAY ? undefined : h.rn;
      else h.rn = got ?? undefined;
      if (!h.rn) delete h.rn;
    });
  }
}
export { PROOF_LIMITS };
