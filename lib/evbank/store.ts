/** What the Evidence Bank page, its Share panel and Home read (RN_EVBANK, app/api/evbank/route.ts): the member's own, signed in only. */
import { clientOf, createLink, linkView, shareOpen } from "../caseShare/store";
import { NOT_YOURS_LINK, ShareProblem, type LinkView } from "../caseShare/types";
import { freeCase, paperFor, planOf } from "../cases/store";
import { caseIn, caseParts, usable } from "../evidence/store";
import { EvidenceProblem } from "../evidence/types";
import { upgradeUrl } from "../plan";
import { evbankFor, loadSeed, loadState, tableInternals as T, type Member, type Seed, type State } from "../table";
import { coKey, dealsOf } from "./deals";
import { fitsOf, leadCase, type Fit } from "./match";
import { shareNote } from "./note";
import { gather, type Gathered, type Reader, type Want } from "./readers";
import * as W from "./words";

export interface EvView extends Gathered {
  /** They made a link before, or tapped something on the designed page: no example any more. */
  begun: boolean;
  /** A link of its own for each person is on Pro. */
  links: boolean;
  plans: string;
  /** By case study, the best company first. */
  fits: Record<string, Fit[]>;
  /** The case study to share first: the one most of their companies match. */
  lead: string | null;
  /** How many links each case study has. */
  sent: Record<string, number>;
}
export interface SharePerson extends Fit {
  note: { subject: string; body: string };
}
export interface ShareView {
  caseId: string;
  study: string;
  links: boolean;
  plans: string;
  people: SharePerson[];
}
async function ready(token: string | null): Promise<{ seed: Seed; s: State; me: Member }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  await T.warmSiteNames();
  const me = caseParts.meOf(seed, s, token);
  if (!evbankFor(seed, s, me)) throw new EvidenceProblem("Not found.", 404);
  return { seed, s, me };
}
/** Free: every case study but its one. */
function shut(s: State, me: Member, nowMs: number): Set<string> {
  const mine = s.evidence?.[me.id] ?? [];
  const one = planOf(s, me.id, nowMs) === "one" ? freeCase(mine)?.id : null;
  return new Set(one ? mine.filter((c) => c.id !== one).map((c) => c.id) : []);
}
const plans = () => upgradeUrl("", "case-share");

export async function evView(token: string | null, nowMs = Date.now()): Promise<EvView> {
  const { seed, s, me } = await ready(token);
  const deals = dealsOf(seed, s, me);
  const got = await gather(seed, s, me, nowMs, deals);
  const skip = shut(s, me, nowMs);
  const fits = fitsOf(seed, s, me, deals, skip);
  const links = s.caseShare?.[me.id] ?? [];
  const mine = (s.evidence?.[me.id] ?? []).filter((c) => usable(c) && !skip.has(c.id));
  return {
    ...got,
    begun: !!s.profiles[me.id]?.evBegun || links.length > 0,
    links: shareOpen(s, me.id, nowMs),
    plans: plans(),
    fits: Object.fromEntries(fits),
    lead: leadCase(fits, mine),
    sent: Object.fromEntries(mine.map((c) => [c.id, links.filter((l) => l.caseId === c.id).length])),
  };
}

/** What Home says: whoever asked to talk first, and the newest reader worth a note. */
export interface EvHome {
  want: Want | null;
  reader: Reader | null;
}
export async function evHome(token: string | null, nowMs = Date.now()): Promise<EvHome> {
  const { seed, s, me } = await ready(token);
  const g = await gather(seed, s, me, nowMs);
  return { want: g.wants[0] ?? null, reader: g.readers.find((r) => r.fresh) ?? null };
}

export async function shareView(token: string | null, caseId: string, nowMs = Date.now()): Promise<ShareView> {
  const { seed, s, me } = await ready(token);
  const c = caseIn(s, me.id, caseId);
  if (!c || !usable(c) || shut(s, me, nowMs).has(c.id)) throw new EvidenceProblem("Finish this case study to share it.", 409);
  const links = shareOpen(s, me.id, nowMs);
  const doc = paperFor(seed, s, me, c);
  const fits = fitsOf(seed, s, me, dealsOf(seed, s, me)).get(c.id) ?? [];
  return {
    caseId: c.id, study: W.yourStudy(c.clientName || null), links, plans: plans(),
    people: fits.map((f) => ({ ...f, note: shareNote({ to: f.person?.name ?? null, company: f.company, need: f.need, doc, role: doc.role, end: c.end, me: doc.me.name, ...(links ? {} : { pdf: true }) }, nowMs) })),
  };
}

/** The link in a note to someone on one of the member's deals: the one there is for them already, or a new one. */
export async function dealLink(token: string | null, a: { caseId: string; deal: string }, o: { origin?: string }, nowMs = Date.now()): Promise<LinkView> {
  const { seed, s, me } = await ready(token);
  const deals = dealsOf(seed, s, me);
  const x = deals.open.find((y) => y.e.id === a.deal);
  if (!x) throw new ShareProblem("That deal isn't in your Pipeline any more.", 404);
  const name = x.e.to.name || x.e.people?.find((p) => p.name)?.name || x.name;
  const had = (s.caseShare?.[me.id] ?? []).find((l) => l.on && !l.many && l.caseId === a.caseId && l.to.name === name && coKey(l.to.company ?? "") === coKey(x.name));
  return had ? linkView(had, o.origin, clientOf(s, me.id, had), true) : createLink(token, { caseId: a.caseId, name, company: x.name }, o, nowMs);
}
/** One link of theirs, whole, for the note that follows up on it. */
export async function oneLink(token: string | null, id: string, o: { origin?: string }): Promise<LinkView> {
  const { s, me } = await ready(token);
  const l = (s.caseShare?.[me.id] ?? []).find((y) => y.id === id);
  if (!l) throw new ShareProblem(NOT_YOURS_LINK, 404);
  return linkView(l, o.origin, clientOf(s, me.id, l), true);
}
