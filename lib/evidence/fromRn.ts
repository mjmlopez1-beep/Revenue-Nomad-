/**
 * Case studies from the member's own Revenue Nomad profile (RN_PULSE_CASE): one tap on Read my profile, and never without it.
 *
 *   whose     only the profile Revenue Nomad gave for the email they sign in with (lib/rnlink). A link from before that rule
 *             (`mine`) is never read.
 *   what      each job becomes a case study in their Evidence Bank, private to them like every other. With a client's review
 *             and a result it is ready; without, a draft. The words are the member's, the quote is the reviewer's.
 *   RN_CASES  each becomes a two-page case study, the client named. What a page still needs is asked before it can be used.
 *             Free makes one.
 *   again     a job read before is left as it is, unless a review came since: then only empty places are filled. A case
 *             study they removed stays removed. A client they wrote about themselves gets the review, never new words.
 */
import { createHash } from "crypto";
import { loadSeed, loadState, memberByToken, tableInternals as T, type State } from "../table";
import { functionOf } from "../tableFields";
import { toStandard } from "../industryMap";
import { pulseCaseOn } from "../pulse/flags";
import { rnLinkFor, rnLinkOn } from "../rnlink";
import { coFold, monthsOverlap } from "../rnlink/model";
import { readProfilePage } from "../rnlink/readPage";
import { storiesOf, type Story } from "../rnlink/stories";
import { caseText, clientLabelOf, draftTitle } from "./draft";
import { caseHasContent } from "./quality";
import { gapsOf } from "../cases/compose";
import { casesOn } from "../cases/flag";
import { clientKey, mayMake, roomOf } from "../cases/store";
import { CASE_LIMITS as N, type CaseNum, type CaseSource } from "../cases/types";
import { bigOf, caseParts as C } from "./store";
import { cleanTags, suggestTags } from "./tags";
import { EVIDENCE_LIMITS as L, EvidenceProblem, blanksIn, caseWords, datesOf, type EvidenceCase } from "./types";

export const RN_READ_WORDS = {
  off: "That didn't go through. Refresh the page and try again.",
  none: "No Revenue Nomad profile has the email you sign in with.",
  nothing: "Merlin found no work on your Revenue Nomad profile to use.",
  later: "Revenue Nomad didn't answer, so try again in a few minutes.",
} as const;

export interface RnReadResult {
  /** Ids of the case studies this read made or added a review to, in the profile's order. */
  ids: string[];
  /** What to say when there are none. */
  line: string | null;
  /** Looked up, and no profile has the email they sign in with. */
  none?: true;
}

const keyOf = (id: string) => createHash("sha256").update(`rn-job:${id}`).digest("base64url").slice(0, 16);
const siteOf = (t: string) => t.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0].toLowerCase().slice(0, 120);
/** Revenue Nomad's own revenue ranges as Merlin's. One that spans two of Merlin's is left out. */
const REVENUE: Record<string, string> = { under_1m: "Under $1M", "1m_5m": "$1M–$5M", "5m_20m": "$5M–$20M", "20m_50m": "$20M–$50M", "50m_100m": "$50M+", over_100m: "$50M+" };

const HERE: CaseSource = { kind: "member", what: "Your Revenue Nomad profile" };
/** The story's results as the two-page case study keeps them, each from the profile: at most 3, as its page holds. */
export function numsFrom(x: Story["told"]): CaseNum[] {
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  return [
    ...x.pairs.map((p) => ({ k: p.k.slice(0, N.numLabel), before: p.before, after: p.after, src: HERE })),
    ...x.big.map((b): CaseNum => {
      const way = /^(rise|drop) in (.+)$/.exec(b.k);
      const times = { "2×": "doubled", "3×": "tripled", "4×": "quadrupled" }[b.n];
      if (way) return { k: cap(way[2]), before: "", after: "", change: `${way[1] === "rise" ? "up" : "down"} ${b.n}`, src: HERE };
      return times ? { k: cap(b.k), before: "", after: "", change: times, src: HERE } : { k: cap(b.k), before: "", after: b.n, noBefore: true, src: HERE };
    }),
  ].slice(0, N.nums);
}

/** Fills a case's empty places from the story. What is there already is never changed. */
function fill(c: EvidenceCase, x: Story, nowIso: string): void {
  const fresh = !c.answers.problem && !c.answers.did && !c.answers.numbers;
  c.rn = { ...(c.rn ?? {}), key: keyOf(x.job.id), readAt: nowIso };
  if (fresh) {
    c.answers = { problem: x.problem, did: x.did, numbers: x.numbers };
    c.outcomes = x.told.pairs.map((p) => ({ k: p.k.slice(0, L.outcomeKey), before: p.before.slice(0, L.outcomeValue), after: p.after.slice(0, L.outcomeValue) }));
    if (x.told.big.length) c.rn.big = x.told.big;
    if (!c.workType.length) c.workType = [...new Set([...cleanTags(x.job.tags), ...suggestTags(x.did).map((t) => t.name)])].slice(0, 6);
    if (!c.title) c.title = x.title;
    if (casesOn() && !c.page) {
      const nums = numsFrom(x.told);
      c.page = { ...(nums.length ? { nums } : {}), ...(x.title ? { head: x.title.replace(/\.$/, "").slice(0, N.head) } : {}) };
    }
  }
  if (x.review && !c.quote?.text) {
    c.quote = { text: x.review.text, by: x.review.by, title: x.review.title, where: "" };
    c.rn.review = { ...x.review };
    if (c.page) c.page.qsrc = { kind: "member", what: "Their Revenue Nomad review", ...(/^\d{4}-\d{2}/.test(x.review.on) ? { when: x.review.on.slice(0, 7) } : {}) };
  }
  if (x.reviewed) c.rn.had = true;
  c.title ||= draftTitle(c.role, datesOf(c.start, c.end)).slice(0, L.title);
  if (c.textBy !== "member") c.text = caseText(c);
  // Ready: a client's review, a result with a number, and words that say something. The member's own draft stays theirs to finish.
  if (fresh && c.status === "draft" && !c.review && c.rn.review && (c.outcomes.length || bigOf(c).length) && c.answers.problem && c.answers.did && caseHasContent(c) && !blanksIn(...caseWords(c)).length && (!casesOn() || !gapsOf(c).length)) c.status = "ready";
  // The rest wait for the member with what is missing, as one their own app saved does.
  if (casesOn() && fresh && c.status === "draft" && !c.page?.at) c.review = true;
  c.updatedAt = nowIso;
}

/** POST op "readRn": read the member's own profile page once, now, because they tapped. */
export async function readFromRn(token: string | null, o: { origin?: string } = {}, nowMs = Date.now()): Promise<RnReadResult> {
  if (!(pulseCaseOn() || casesOn()) || !rnLinkOn()) throw new EvidenceProblem(RN_READ_WORDS.off);
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  const me = C.meOf(seed0, s0, token);
  const gate = (s: State) => (casesOn() ? mayMake : C.gate)(s, me.id, nowMs, o.origin);
  gate(s0);
  // Not looked up yet: their tap asks Revenue Nomad about their sign-in email, as Find my profile does.
  const w = await rnLinkFor(token, { again: !s0.rnlink?.[me.id]?.at, nowMs });
  const s1 = await loadState();
  const rec = s1.rnlink?.[me.id];
  if (!rec?.at) return { ids: [], ...(w?.status === "none" ? { none: true as const } : {}), line: w?.status === "later" || w?.status === "ask" ? RN_READ_WORDS.later : RN_READ_WORDS.none };
  if (!rec.found || rec.mine || !rec.data?.profileUrl) return { ids: [], ...(rec.found ? {} : { none: true as const }), line: RN_READ_WORDS.none };
  const page = await readProfilePage(rec.data.profileUrl);
  if (page.outcome === "later") return { ids: [], line: RN_READ_WORDS.later };
  const first = (s1.profiles[me.id]?.displayName || me.name).trim().split(/\s+/)[0] ?? "";
  const stories = page.outcome === "read" ? storiesOf(page.blocks, rec.data.engagements, first, L.answer) : [];
  const seats = C.seatRecordsIn(await loadSeed(), s1, me.id);
  const nowIso = new Date(nowMs).toISOString();
  const nowMonth = nowIso.slice(0, 7);
  const ids = await T.mutate((s, seed) => {
    // Asked again on the state as it is now: the member may have signed out, closed or left Pro while the page was read.
    const m = memberByToken(seed, token, s);
    if (!m || m.id !== me.id) return [];
    gate(s);
    const room = casesOn() ? roomOf(s, me.id, nowMs) : L.cases;
    const seen = new Set((s.rnlink?.[me.id]?.data?.engagements ?? []).filter((e) => e.company).map((e) => clientKey(e.company!)));
    const r = s.rnlink?.[me.id];
    const read = new Set(r?.read?.keys ?? []);
    const mine = (C.allOf(s)[me.id] ??= []);
    const out: string[] = [];
    // One is all Free holds: the one that says the most.
    const best = (x: Story) => (x.review ? 2 : 0) + (x.told.pairs.length || x.told.big.length ? 1 : 0);
    for (const x of room === 1 ? [...stories].sort((a, b) => best(b) - best(a)) : stories) {
      const key = keyOf(x.job.id);
      const end = x.job.current ? "Ongoing" : (x.job.end ?? "");
      const span = { start: x.job.start, end: x.job.current ? null : x.job.end };
      let c = mine.find((y) => y.rn?.key === key);
      if (!c && read.has(key)) continue;
      read.add(key);
      c ??= mine.find((y) => !y.rn && !!y.clientName && coFold(y.clientName) === coFold(x.job.company) && monthsOverlap({ start: y.start || null, end: /^\d/.test(y.end) ? y.end : null }, span, nowMonth));
      if (c) {
        // A case study they already have changes only where it is empty: a review that wasn't there, or a draft with no words yet.
        const empty = !c.answers.problem && !c.answers.did && !c.answers.numbers;
        if (!empty && (!x.review || c.quote?.text)) continue;
        fill(c, x, nowIso);
        out.push(c.id);
        continue;
      }
      if (mine.length >= room) {
        read.delete(key);
        seen.delete(clientKey(x.job.company));
        continue;
      }
      const n = C.blank(C.newId(), nowIso);
      n.clientName = x.job.company.slice(0, L.clientName);
      // Named, as every new two-page case study is: the profile shows this company to anyone (./rnlink/page.ts leaves a hidden one out).
      if (casesOn()) n.clientNamed = true;
      if (x.job.site) n.clientSite = siteOf(x.job.site);
      n.role = x.job.role.slice(0, L.short);
      n.fn = functionOf(x.job.role) ?? "";
      n.start = x.job.start ?? "";
      n.end = end;
      n.industry = toStandard("industry", x.job.industry) ?? "";
      n.revenue = REVENUE[x.job.revenue] ?? "";
      const seat = C.seatFor(n, seats.filter((y) => monthsOverlap({ start: y.start || null, end: /^\d/.test(y.end) ? y.end : null }, span, nowMonth)));
      if (seat) {
        n.seatId = seat.seatId;
        n.companyId = seat.companyId;
        n.fn ||= seat.fn;
        n.industry ||= seat.industry;
        n.size ||= seat.size;
        n.revenue ||= seat.revenue;
      }
      n.clientLabel = clientLabelOf(n);
      fill(n, x, nowIso);
      mine.push(n);
      out.push(n.id);
    }
    if (!mine.length) delete s.evidence![me.id];
    if (r) r.read = { at: nowIso, keys: [...read].slice(-200), ...(casesOn() && stories.length ? { seen: [...seen], ...(r.data?.reviews !== undefined ? { reviews: r.data.reviews } : {}) } : {}) };
    return out;
  });
  return { ids, line: ids.length ? null : stories.length ? "Your case studies are up to date." : RN_READ_WORDS.nothing };
}
