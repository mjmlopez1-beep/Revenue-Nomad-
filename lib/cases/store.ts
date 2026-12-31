/**
 * The two-page case studies on the server (RN_CASES; the rules are in ./types.ts and lib/evidence/types.ts). A case is an Evidence
 * Bank case (State.evidence[memberId]) with a `page`, changed only through lib/table.ts mutate. Internal ids and the client's
 * name leave only for the case's own member.
 *
 * Plans: Pro, Ultra and the trial make as many as the bank holds. Free makes one, by answering the questions or from its Revenue Nomad profile: the first case
 * they made is theirs to change, look at and download. The others wait for Pro.
 *
 *   listCases    the member's cases as the bank draws them, past clients with none, and what they can use
 *   saveStudy    a new case (no id) or changes to one: only what was sent
 *   readyStudy   the member checked it: only then can it be used anywhere
 *   nameClient   the client shows by name, as every new one does (their website is read for a color and a logo), or is hidden
 *   removeStudy  gone, with its links
 *   setBooking   where "Talk to <first name>" goes. Empty: an email to the member. And the email their pages show
 *   pdfOf        the case as a PDF
 */
import { casePagesFor, caseTalkFor, loadSeed, loadState, tableInternals as T, type Member, type Seed, type State } from "../table";
import { createHash } from "node:crypto";
import { isDriveDraft } from "../gdrive/drop";
import { rnLinkOn } from "../rnlink/client";
import { coFold } from "../rnlink/model";
import { covered } from "../policy/agree";
import { FUNCTIONS, currentValue } from "../tableFields";
import { EvidenceProblem, LABEL_NAMES, asReviewed, caseParts, companyIdOf, evidenceOpen, forgetRead, reviewOf, usable } from "../evidence/store";
import { clientLabelOf } from "../evidence/draft";
import { labelNames } from "../evidence/scrub";
import { asPrinted, printer } from "../evidence/printed";
import { EVIDENCE_LIMITS, FULL, NOT_YOURS, type EvidenceCase } from "../evidence/types";
import { domainOf, readBrand } from "../proposals/p3/brand";
import { askSame, clientChanged, hideOne, linkView, ownerOf, stillSame } from "../caseShare/store";
import { closeTierName } from "../billing/rules";
import { photoPath } from "../pictureCore";
import { publicBase } from "../links";
import { upgradeUrl } from "../plan";
import { cleanStudy, month, prose, quoteOf, words } from "./clean";
import { blankOf, type Blank } from "./blank";
import { compose, gapsOf } from "./compose";
import { hideInDrafts } from "./hide";
import { keepWas } from "../evidence/scrub";
import { nameTyped, readyToName } from "./named";
import { dropPub, hidePub, renamePub } from "../proof/core";
import { numsOf, ownHead, paperOf, type PaperBlockData, type PaperDoc, type PaperIn, type PaperMe } from "./paper";
import type { CaseStudy, Gap } from "./types";

const iso = (ms: number) => new Date(ms).toISOString();
const base = (origin?: string) => (publicBase() ?? origin ?? "").replace(/\/$/, "");
/** The biggest logo kept in a case, in letters of its data link (24 KB of picture). */
const LOGO_KEEP = 33_000;
const WEEK = 7 * 86_400_000;

export const FREE_ONE = () => `Free members make one case study. Make more on ${closeTierName()}.`;

/* ---------- who may ---------- */

/** "all" with Evidence Bank open, "one" on Free. */
export const planOf = (s: State, memberId: string, nowMs: number): "all" | "one" => (evidenceOpen(s, memberId, nowMs) ? "all" : "one");
export const mineOf = (s: State, memberId: string): EvidenceCase[] => s.evidence?.[memberId] ?? [];
/** The one case a Free member works on: the first they made. */
export const freeCase = (mine: EvidenceCase[]) => [...mine].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
function gate(s: State, memberId: string, id: string, nowMs: number, origin?: string): void {
  if (planOf(s, memberId, nowMs) === "all") return;
  const mine = mineOf(s, memberId);
  if (id ? freeCase(mine)?.id === id : !mine.length) return;
  throw new EvidenceProblem(FREE_ONE(), 403, upgradeUrl(base(origin), "evidence"));
}

/** The member as their pages show them. */
export function meOn(s: State, m: Member): PaperMe & { email: string; title: string; pic: string | null } {
  const p = s.profiles[m.id] ?? {};
  const pic = p.picture?.kind === "photo" ? photoPath(T.pubId(m.id), p.picture.v) : null;
  return { name: words(p.displayName || m.name, 60), email: p.caseEmail || m.email || "", title: words(p.title || m.title || "", 80), pic, ...(pic ? { photo: pic } : {}) };
}
/** Whether this plan makes one more: throws what Free is told when it doesn't. */
export const mayMake = (s: State, memberId: string, nowMs: number, origin?: string) => gate(s, memberId, "", nowMs, origin);
/** How many this plan holds. */
export const roomOf = (s: State, memberId: string, nowMs: number) => (planOf(s, memberId, nowMs) === "all" ? EVIDENCE_LIMITS.cases : 1);
/** The member's own Revenue Nomad profile (their sign-in email's), while it shows a client or a review Merlin has not used. */
export interface RnOffer {
  /** Merlin has not looked for a profile, and looks only when they tap (a member from before Privacy 1.8). */
  ask?: true;
  /** How many reviews are on it. Null: not known. */
  reviews: number | null;
  clients: string[];
}
/** A client's name as State.rnlink keeps it: scrambled, enough to know it again. */
export const clientKey = (name: string) => createHash("sha256").update(`rn-client:${coFold(name)}`).digest("base64url").slice(0, 16);
function rnOffer(s: State, memberId: string): RnOffer | "look" | null {
  if (!rnLinkOn()) return null;
  const r = s.rnlink?.[memberId];
  if (!r?.at) return covered(s, memberId) ? "look" : { ask: true, reviews: null, clients: [] };
  if (!r.found || r.mine || !r.data?.profileUrl) return null;
  const had = new Set([...(r.read?.seen ?? []), ...mineOf(s, memberId).map((c) => clientKey(c.clientName ?? ""))]);
  const on = r.data.engagements.filter((e) => !e.anon && !!e.company);
  const clients = [...new Map(on.filter((e) => !had.has(clientKey(e.company!))).map((e) => [coFold(e.company!), e.company!])).values()];
  const reviews = r.data.reviews ?? null;
  const more = !!on.length && r.read?.reviews !== undefined && (reviews ?? 0) > r.read.reviews;
  return clients.length || more ? { reviews, clients } : null;
}
export const bookingOf = (s: State, memberId: string): string => s.profiles[memberId]?.booking ?? "";

/* ---------- what the member's own page reads ---------- */

export interface CaseRow {
  id: string;
  /** going: the interview is not done. check: their app saved it. ready: usable. */
  at: "going" | "check" | "ready";
  from: string | null;
  createdAt: string;
  updatedAt: string;
  /** The case's own facts, for paperOf in the browser. The client's name is in here: this is the member's own page. */
  c: PaperIn & { fn: string; page: CaseStudy };
  gaps: Gap[];
  /** A line still has a blank to fill ("[add your own part]"): the case waits in "check" until it is. */
  blank: Blank | null;
  /** The member approved the page, or already gave someone a link to it. */
  approved: boolean;
  checks: string[];
  /** The company's id on Merlin as the app knows it, for its logo. */
  co: string | null;
  locked: boolean;
  /** Shown on their Fractionals card. */
  card: boolean;
  used: { opened: { name: string; opens: number; asked: boolean } | null; links: number; proposals: number; drafts: number };
}
export interface PastClient {
  seatId: string;
  co: string;
  name: string;
  role: string;
  fn: string;
  start: string;
  end: string;
  site: string;
  /** Its case, when there is one. */
  caseId: string | null;
}
export interface CasesView {
  can: "all" | "one";
  /** Free: what one case study means, and the way to more. */
  plan?: { line: string; href: string };
  cases: CaseRow[];
  clients: PastClient[];
  me: PaperMe & { email: string; title: string };
  booking: string;
  /** The email they sign in with: the one Merlin asks Revenue Nomad about. */
  signIn: string;
  /** "Use my Revenue Nomad reviews" (lib/evidence/fromRn.ts). Absent: nothing there to use. */
  rn?: RnOffer;
  /** Merlin has not looked for their profile yet: a member Privacy 1.8 covers, so the page asks (GET /api/rnlink). */
  rnAsk?: true;
  /** Talk to them on a private link opens Merlin's own form (RN_CASE_TALK). */
  talk?: true;
  /** They can make case studies public (lib/proof, RN_CASE_PAGES). */
  pages?: true;
  limit: number;
  now: string;
}

export const approvedIn = (c: Pick<EvidenceCase, "approved">, links: number): boolean => !!c.approved || links > 0;
/** An old case has no page: its look is drawn from its own fields, and it gets one when the member first changes it. */
/** Its page. A case from before the two pages has none: this one lays it out just as a link does (./paper.ts), so the member approves what a buyer reads. */
const pageOf = (c: EvidenceCase): CaseStudy => c.page ?? ((head) => (head ? { head } : {}))(ownHead(c));
/** Gives an old case its page. Its title on file stays: only a change to the words gives it another (put). */
function opened(c: EvidenceCase, work: (page: CaseStudy) => void): void {
  const title = c.title;
  work((c.page ??= pageOf(c)));
  if (title) c.title = title;
}

export function rowOf(s: State, memberId: string, c: EvidenceCase, locked: boolean, nowMs: number): CaseRow {
  const links = (s.caseShare?.[memberId] ?? []).filter((l) => l.caseId === c.id);
  const seen = links.map((l) => ({ l, v: linkView(l, undefined, undefined, true) })).filter((x) => x.v.lastAt).sort((a, b) => b.v.lastAt!.localeCompare(a.v.lastAt!))[0];
  const page = pageOf(c);
  const blank = blankOf(c);
  // Finished before, and only a blank in it stops it now: that one line is all Merlin asks for.
  const oneLine = !!blank && !c.review && c.status === "ready";
  return {
    id: c.id,
    at: usable(c) ? "ready" : c.review || oneLine ? "check" : "going",
    from: c.from ?? null,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    c: {
      clientNamed: c.clientNamed, clientName: c.clientName, clientSite: c.clientSite, ...(c.clientWas ? { clientWas: c.clientWas.map((x) => ({ ...x })) } : {}), clientLabel: c.clientLabel, title: c.title, role: c.role, fn: c.fn, start: c.start, end: c.end,
      industry: c.industry, revenue: c.revenue, size: c.size, answers: { ...c.answers }, outcomes: c.outcomes.map((o) => ({ ...o })), took: c.took, ...(c.quote ? { quote: { ...c.quote } } : {}), page: structuredClone(page),
    },
    gaps: oneLine ? [] : gapsOf(c),
    blank,
    approved: approvedIn(c, links.length),
    checks: [...(c.checks ?? [])],
    co: c.companyId ? T.pubId(c.companyId) : null,
    locked,
    card: c.showOnCard,
    used: { opened: seen ? { name: seen.l.to.name, opens: seen.v.opens, asked: !!seen.v.askedAt } : null, links: links.filter((l) => l.on).length, proposals: c.usedIn.length, drafts: (c.drafted ?? []).filter((d) => Date.parse(d.at) >= nowMs - WEEK).length },
  };
}

function clientsIn(seed: Seed, s: State, me: Member): PastClient[] {
  const mine = mineOf(s, me.id);
  const out: PastClient[] = [];
  for (const x of caseParts.seatRecordsIn(seed, s, me.id)) {
    if (!x.name || out.some((y) => y.name === x.name)) continue;
    const had = mine.find((c) => c.seatId === x.seatId || c.companyId === x.companyId);
    out.push({ seatId: T.pubId(x.seatId), co: T.pubId(x.companyId), name: x.name, role: x.role, fn: x.fn, start: x.start, end: x.end, site: x.site, caseId: had?.id ?? null });
  }
  const last = (x: PastClient) => (/^ongoing$/i.test(x.end) ? "9999" : x.end || x.start);
  return out.sort((a, b) => last(b).localeCompare(last(a)));
}

export async function listCases(token: string | null, o: { origin?: string } = {}, nowMs = Date.now()): Promise<CasesView> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = caseParts.meOf(seed, s, token);
  const can = planOf(s, me.id, nowMs);
  const mine = mineOf(s, me.id);
  const one = can === "one" ? freeCase(mine)?.id : null;
  const { pic: _p, ...who } = meOn(s, me);
  const offer = rnOffer(s, me.id);
  return {
    can,
    ...(can === "one" ? { plan: { line: FREE_ONE(), href: upgradeUrl(base(o.origin), "evidence") } } : {}),
    cases: [...mine].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((c) => rowOf(s, me.id, c, can === "one" && c.id !== one, nowMs)),
    clients: clientsIn(seed, s, me),
    me: who,
    booking: bookingOf(s, me.id),
    signIn: me.email ?? "",
    ...(offer === "look" ? { rnAsk: true as const } : offer && (can === "all" || !mine.length) ? { rn: offer } : {}),
    ...(caseTalkFor(s, me.id) ? { talk: true as const } : {}),
    ...(casePagesFor(s, me.id, nowMs) ? { pages: true as const } : {}),
    limit: EVIDENCE_LIMITS.cases,
    now: iso(nowMs),
  };
}

/* ---------- making and changing one ---------- */

/** What the client's own site says it does, as Merlin's shared record has it: one short sentence, or nothing. */
function doesOf(seed: Seed, s: State, companyId: string): string {
  const c = T.graph(seed, s).companies.get(companyId);
  const about = c ? T.live(c, s, "about") : null;
  const t = about ? String(currentValue("about", about)).split(/(?<=[.!?])\s/)[0].replace(/[.!?]+$/, "").trim() : "";
  return t.length > 12 && t.length <= 120 ? t : "";
}

/** The client: a seat the member held, a company they picked, or words they typed. A new client drops what was read from the old one. */
function putClient(seed: Seed, s: State, me: Member, c: EvidenceCase, raw: unknown, said: unknown): void {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const seats = caseParts.seatRecordsIn(seed, s, me.id);
  const seat = typeof o.seatId === "string" && o.seatId ? seats.find((x) => T.pubId(x.seatId) === o.seatId) : undefined;
  const typed = words(o.name, EVIDENCE_LIMITS.clientName);
  if (!seat && !typed) throw new EvidenceProblem("Pick a client or type their name.");
  const old = { ...c };
  const was = c.clientName;
  const auto = c.clientLabel === clientLabelOf(c) || c.clientLabel === "A client company";
  delete c.seatId;
  delete c.companyId;
  delete c.clientSite;
  const at = seat ?? caseParts.seatFor({ clientName: typed, clientSite: typeof o.site === "string" ? o.site : undefined }, seats);
  if (at) {
    Object.assign(c, { seatId: at.seatId, companyId: at.companyId, clientName: at.name, role: at.role || c.role, start: at.start || c.start, end: at.end || c.end, fn: FUNCTIONS.includes(at.fn) ? at.fn : c.fn, industry: at.industry, size: at.size, revenue: at.revenue });
    if (at.site) c.clientSite = at.site;
  } else {
    c.clientName = typed;
    const site = domainOf(typeof o.site === "string" && o.site ? o.site : typed);
    if (site) c.clientSite = site;
    const id = companyIdOf(seed, s, o.companyId);
    if (id) c.companyId = id;
    // Their name spelled right is no new client: what is on file about them stays.
    if (stillSame(old, c, said)) (c.clientSite ??= old.clientSite), !c.clientSite && delete c.clientSite, !id && old.companyId && (c.companyId = old.companyId);
    else Object.assign(c, { industry: "", size: "", revenue: "" });
  }
  if (was && was !== c.clientName && !stillSame(old, c, said)) {
    if (c.page) for (const k of ["brand", "asked", "does"] as const) delete c.page[k];
    // A review of the work at the old client says nothing about this one.
    if (reviewOf(c)) (delete c.quote, c.page && delete c.page.qsrc);
    if (c.rn) delete c.rn.review;
  }
  if (c.companyId && c.page && !c.page.does) {
    const d = doesOf(seed, s, c.companyId);
    if (d) c.page.does = d;
  }
  if (auto) c.clientLabel = clientLabelOf(c);
  if (!c.fn) c.fn = ((f) => (f && FUNCTIONS.includes(f) ? f : ""))(s.profiles[me.id]?.function);
}

const has = (p: Record<string, unknown>, k: string) => Object.prototype.hasOwnProperty.call(p, k) && p[k] !== undefined;

/** A Revenue Nomad review is used as it stands there: words of it, never new ones under the reviewer's name. */
function reviewed<Q extends { text: string; by: string; title: string }>(c: EvidenceCase, q: Q | null | undefined): Q | null {
  if (!q) return null;
  const r = asReviewed(c, q);
  if (!r) throw new EvidenceProblem(`Use ${c.rn!.review!.by}’s own words from their Revenue Nomad review.`);
  return r;
}

/** Fields sent, put on a copy of the case. */
function put(seed: Seed, s: State, me: Member, c: EvidenceCase, p: Record<string, unknown>, nowMs: number): void {
  // A case made before this gets its page from its own numbers the first time it changes.
  if (!c.page) {
    const [nums, head] = [c.outcomes.length ? numsOf(c) : [], ownHead(c)];
    c.page = { ...(nums.length ? { nums } : {}), ...(head ? { head } : {}) };
  }
  if (has(p, "client")) putClient(seed, s, me, c, p.client, p.sameClient);
  if (has(p, "role")) {
    c.role = words(p.role, EVIDENCE_LIMITS.short);
    // Theirs, as they wrote it: a name in it is there on purpose.
    if (p.titled === true) c.page.titled = true;
    else delete c.page.titled;
  }
  if (has(p, "fn") && (FUNCTIONS.includes(String(p.fn)) || p.fn === "")) c.fn = String(p.fn);
  if (has(p, "start")) c.start = month(p.start);
  if (has(p, "end")) c.end = p.end === "Ongoing" ? "Ongoing" : month(p.end);
  if (c.start && c.end && c.end !== "Ongoing" && c.end.slice(0, Math.min(c.start.length, c.end.length)) < c.start.slice(0, Math.min(c.start.length, c.end.length))) throw new EvidenceProblem("The end is before the start. Change one of them.");
  const { set, off } = cleanStudy(p);
  Object.assign(c.page, set);
  for (const k of off) delete c.page[k];
  // Written as prose: the picks behind it are gone, and the words are the member's.
  // An old case may hold more than a new one: changing one word of it cuts nothing.
  if (has(p, "sit")) (c.answers.problem = prose(p.sit, Math.max(600, c.answers.problem.length))), delete c.page.wrong;
  if (has(p, "built")) (c.answers.did = prose(p.built, Math.max(600, c.answers.did.length))), delete c.page.did;
  if (off.includes("wrong")) c.answers.problem = "";
  if (off.includes("did")) c.answers.did = "";
  if (has(p, "quote")) {
    const q = reviewed(c, quoteOf(p.quote));
    if (q) {
      c.quote = { text: q.text, by: q.by, title: q.title, where: q.where ?? c.quote?.where ?? "" };
      if (q.src) c.page.qsrc = q.src;
    } else {
      delete c.quote;
      delete c.page.qsrc;
    }
  }
  if (has(p, "quote2") && c.page.quote2) c.page.quote2 = reviewed(c, c.page.quote2) ?? undefined;
  if (has(p, "label")) {
    const l = words(p.label, EVIDENCE_LIMITS.label);
    c.clientLabel = l || clientLabelOf(c);
    if (labelNames(c.clientLabel, c)) throw new EvidenceProblem(LABEL_NAMES);
  } else if (labelNames(c.clientLabel, c)) c.clientLabel = clientLabelOf(c);
  compose(c);
  c.updatedAt = iso(nowMs);
}

/** Changes one case on a copy, so a refusal leaves it as it was. */
function change(s: State, memberId: string, id: string, work: (c: EvidenceCase) => void): EvidenceCase {
  const mine = (caseParts.allOf(s)[memberId] ??= []);
  const k = mine.findIndex((x) => x.id === id);
  if (k < 0) throw new EvidenceProblem(NOT_YOURS, 404);
  const c = structuredClone(mine[k]);
  work(c);
  mine[k] = c;
  return c;
}

export async function saveStudy(token: string | null, p: Record<string, unknown>, o: { origin?: string } = {}, nowMs = Date.now()): Promise<CaseRow> {
  const id = typeof p.id === "string" ? p.id : "";
  await readyToName();
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    gate(s, me.id, id, nowMs, o.origin);
    if (id) {
      const was = mineOf(s, me.id).find((x) => x.id === id);
      const c = change(s, me.id, id, (x) => {
        const old = { ...x };
        put(seed, s, me, x, p, nowMs);
        askSame(s, me.id, old, x, p.sameClient);
        keepWas(old, x);
      });
      if (was) clientChanged(s, me.id, was, c, nowMs, false, p.sameClient);
      if (was && was.clientName !== c.clientName) stillSame(was, c, p.sameClient) ? renamePub(s, me.id, id, c.clientName!) : dropPub(s, me.id, id);
      nameTyped(seed, s, me.id, was, c, nowMs);
      return rowOf(s, me.id, c, false, nowMs);
    }
    const mine = (caseParts.allOf(s)[me.id] ??= []);
    if (mine.length >= EVIDENCE_LIMITS.cases) throw new EvidenceProblem(FULL, 409);
    const c = caseParts.blank(caseParts.newId(), iso(nowMs));
    c.page = {};
    // The client shows by name unless the member hides it (owner, Dec 29, 2026).
    c.clientNamed = true;
    if (typeof p.draft === "string" && isDriveDraft(s, me.id, p.draft)) c.drive = true;
    put(seed, s, me, c, p, nowMs);
    mine.push(c);
    return rowOf(s, me.id, c, false, nowMs);
  });
}

const BLANK_LEFT = "One line still has a blank in brackets. Finish that line first.";
/** The member approves the page, or takes that back. A page with a blank or a missing part can't be. It is no key to anything: a link always asked only that the case is ready. */
export async function approveStudy(token: string | null, idRaw: unknown, on: boolean, o: { origin?: string } = {}, nowMs = Date.now()): Promise<CaseRow> {
  const id = typeof idRaw === "string" ? idRaw : "";
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    gate(s, me.id, id, nowMs, o.origin);
    const c = change(s, me.id, id, (x) => {
      if (on && !usable(x)) throw new EvidenceProblem(blankOf(x) ? BLANK_LEFT : "Finish this case study to approve it.", 409);
      if (on) x.approved ??= iso(nowMs);
      else delete x.approved;
    });
    return rowOf(s, me.id, c, false, nowMs);
  });
}

/** Looks right, or the interview's last button: the member has read it. Anything Merlin must know is asked first. */
export async function readyStudy(token: string | null, idRaw: unknown, o: { origin?: string } = {}, nowMs = Date.now()): Promise<CaseRow> {
  const id = typeof idRaw === "string" ? idRaw : "";
  await readyToName();
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    gate(s, me.id, id, nowMs, o.origin);
    const was = mineOf(s, me.id).find((x) => x.id === id);
    const c = change(s, me.id, id, (x) => {
      const g = gapsOf(x);
      if (g.length) throw new EvidenceProblem(g.length === 1 ? "One question is left on this case study." : `${g.length} questions are left on this case study.`, 409);
      if (blankOf(x)) throw new EvidenceProblem(BLANK_LEFT, 409);
      opened(x, (page) => {
        delete page.at;
        compose(x);
      });
      delete x.review;
      delete x.checks;
      x.status = "ready";
      x.updatedAt = iso(nowMs);
    });
    nameTyped(seed, s, me.id, was, c, nowMs);
    return rowOf(s, me.id, c, false, nowMs);
  });
}

/**
 * The client named or hidden, everywhere at once. Named (every new client is, until the member hides it): the
 * client's website is read once for its color and its logo, when the member finishes the page or opens it to check. Hidden: the color and the logo go, and every link hides the client
 * too (a link whose address names them gets a new address, lib/caseShare/store.ts).
 */
export async function nameClient(token: string | null, idRaw: unknown, named: boolean, o: { origin?: string } = {}, nowMs = Date.now()): Promise<CaseRow> {
  const id = typeof idRaw === "string" ? idRaw : "";
  if (named) await readyToName();
  const row = await T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    gate(s, me.id, id, nowMs, o.origin);
    let was = false;
    const old = mineOf(s, me.id).find((x) => x.id === id);
    const c = change(s, me.id, id, (x) => {
      was = x.clientNamed;
      if (named && !x.clientName) throw new EvidenceProblem("Pick the client first.");
      opened(x, (page) => {
        page.asked = true;
        x.clientNamed = named;
        if (!named) delete page.brand;
        compose(x);
      });
      x.updatedAt = iso(nowMs);
    });
    if (!named) for (const l of s.caseShare?.[me.id] ?? []) if (l.caseId === id) hideOne(s, l, c.clientName, was, nowMs);
    if (!named) hideInDrafts(s.proposals, me.id, id, c);
    if (!named) hidePub(s, me.id, id);
    nameTyped(seed, s, me.id, old, c, nowMs);
    return { row: rowOf(s, me.id, c, false, nowMs), site: named && !c.page?.brand ? domainOf(c.clientSite ?? "") : null };
  });
  if (!row.site) return row.row;
  const b = await readBrand(row.site, nowMs);
  // As the case is now: the member may have approved or changed it while the site was read.
  if (b.source !== "site" && !b.logo) return T.mutate((s, seed) => ((me, c) => (c ? rowOf(s, me.id, c, false, nowMs) : row.row))(caseParts.meOf(seed, s, token), mineOf(s, caseParts.meOf(seed, s, token).id).find((x) => x.id === id)));
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const c = change(s, me.id, id, (x) => {
      // Hidden again while the site was read: nothing of theirs is kept.
      if (!x.clientNamed || domainOf(x.clientSite ?? "") !== row.site) return;
      x.page ??= pageOf(x);
      x.page.brand = { domain: row.site!, c: b.source === "site" ? b.cover : "", a: b.source === "site" ? b.accent : "", logo: b.logo && b.logo.length <= LOGO_KEEP ? b.logo : null, at: iso(nowMs) };
    });
    return rowOf(s, me.id, c, false, nowMs);
  });
}
export async function removeStudy(token: string | null, idRaw: unknown): Promise<{ ok: true }> {
  const gone = await T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    // Taking something of theirs away works on every plan.
    const mine = s.evidence?.[me.id] ?? [];
    const k = mine.findIndex((x) => x.id === idRaw);
    if (k < 0) throw new EvidenceProblem(NOT_YOURS, 404);
    mine.splice(k, 1);
    if (!mine.length) delete s.evidence![me.id];
    if (s.caseShare?.[me.id]) s.caseShare[me.id] = s.caseShare[me.id].filter((l) => l.caseId !== idRaw);
    dropPub(s, me.id, String(idRaw));
    return { ok: true as const, me: me.id };
  });
  return forgetRead(gone, String(idRaw));
}

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;
/**
 * Where Talk to <first name> goes. Any web address of theirs, or nothing (then it opens an email to them). `mail`, when sent:
 * the email their pages show. Empty, or the one they sign in with: that one.
 */
export async function setBooking(token: string | null, raw: unknown, mail?: unknown): Promise<{ booking: string; email: string }> {
  const email = mail === undefined ? undefined : String(mail ?? "").trim();
  if (email && (email.length > 120 || !EMAIL.test(email))) throw new EvidenceProblem("Type an email like you@yourcompany.com.");
  const t = String(raw ?? "").trim();
  let url = "";
  if (t) {
    try {
      const u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`);
      if (!/^https?:$/.test(u.protocol) || !/\.[a-z]{2,}$/i.test(u.hostname) || u.username || u.href.length > 300) throw new Error();
      u.protocol = "https:";
      url = u.href;
    } catch {
      throw new EvidenceProblem("Paste the link people book you with, like calendly.com/yourname.");
    }
  }
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const p = (s.profiles[me.id] ??= {});
    if (url) p.booking = url;
    else delete p.booking;
    if (email !== undefined) {
      if (email && email.toLowerCase() !== (me.email ?? "").toLowerCase()) p.caseEmail = email;
      else delete p.caseEmail;
    }
    return { booking: url, email: meOn(s, me).email };
  });
}

/* ---------- the page for others ---------- */

/** The page as a reader may see it. `hide`: this link hides the client. Committed state only (../evidence/printed.ts). */
export function paperFor(seed: Seed, s: State, m: Member, c: EvidenceCase, hide = false, photo?: string): PaperDoc {
  const say = printer(seed, s, c);
  const { pic, ...me } = meOn(s, m);
  const shown = photo ?? pic;
  return paperOf(asPrinted(seed, s, c), { me: { ...me, ...(shown ? { photo: shown } : {}) }, named: c.clientNamed && !hide, say: say.t, off: say.off });
}

/** One ready case as a block in this member's proposal (lib/proposals/p3/server.ts), or nothing. */
export function blockFor(seed: Seed, s: State, memberId: string, id: string): PaperBlockData | null {
  const c = mineOf(s, memberId).find((x) => x.id === id);
  const m = c && usable(c) ? ownerOf(seed, s, memberId) : null;
  if (!c || !m) return null;
  const d = paperFor(seed, s, m, c);
  return { client: d.client, logo: d.logo, role: d.role, head: d.head, nums: d.nums, quote: d.quote, colors: d.colors };
}

/** A picture the member's own browser made as a PNG, at most 400 KB, or nothing. */
export function pngOf(x: unknown): Uint8Array | null {
  const m = typeof x === "string" && x.length < 560_000 ? /^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/.exec(x) : null;
  const b = m ? Buffer.from(m[1], "base64") : null;
  return b && b.length > 60 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(16) <= 1200 && b.readUInt32BE(20) <= 1200 ? new Uint8Array(b) : null;
}

/** Its PDF, for its own member: only a case they checked. */
export async function pdfOf(token: string | null, idRaw: unknown, o: { origin?: string; photo?: unknown; logo?: unknown } = {}, nowMs = Date.now()): Promise<{ bytes: Uint8Array; name: string }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = caseParts.meOf(seed, s, token);
  const id = typeof idRaw === "string" ? idRaw : "";
  const c = mineOf(s, me.id).find((x) => x.id === id);
  if (!c) throw new EvidenceProblem(NOT_YOURS, 404);
  gate(s, me.id, id, nowMs, o.origin);
  if (!usable(c)) throw new EvidenceProblem("Finish this case study to download it.", 409);
  const doc = paperFor(seed, s, me, c);
  const { drawPaper } = await import("./pdf");
  const bytes = await drawPaper(doc, { photo: s.profiles[me.id]?.picture?.kind === "photo" ? pngOf(o.photo) : null, logo: doc.logo ? pngOf(o.logo) : null });
  const slug = (doc.named ? doc.client : `${doc.me.name} case study`).normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "Case-study";
  return { bytes, name: doc.named ? `${slug}-case-study.pdf` : `${slug}.pdf` };
}
