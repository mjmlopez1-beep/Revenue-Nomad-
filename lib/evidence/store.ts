/**
 * Evidence Bank on the server (F8): a member's own cases in State.evidence[memberId], changed only
 * through lib/table.ts mutate (one writer, in order). Close only (lib/billing/rules.ts canClose,
 * the trial counts): without it every write, match and proof is refused with the upgrade link
 * (403), and the list says only how many cases are kept. What a member made stays stored and comes
 * back on Close.
 *
 * The privacy rules are in lib/evidence/types.ts. In short: a case is its member's alone, the
 * client is hidden unless they name it (its name never leaves the server then, and the words are
 * scrubbed of it on the way out), internal ids never leave the server, numbers only as typed.
 *
 * Helpers for the other parts of Merlin (the proposal's Proof part, the Companies column, the
 * company page, Hiring now, the Fractionals card): listCases, matchCompany, proofFor and cardFor
 * (async, by member id), and casesIn, proofIn, matchIn, markUsedIn, cardIn on a state already in
 * hand (inside mutate, say). All of them answer hidden-client-safe.
 */
import { askWords, saidYes, saysWho, yesNow } from "../policy/yeses";
import { randomBytes } from "crypto";
import { asPrinted, whose } from "./printed";
import { forCaller } from "./forCaller";
import { casesFor, loadSeed, loadState, memberByToken, needFor, pulseCaseFor, storyProofOf, tableInternals as T, viewPatch, type Member, type Seed, type State } from "../table";
import { FUNCTIONS, currentValue } from "../tableFields";
import { toStandard } from "../industryMap";
import { PRICES } from "../billing/rules";
import { upgradeUrl } from "../plan";
import { publicBase } from "../links";
import { aiConfigured } from "../proposals/aiConfig";
import { AI_PACK_LINK, budgetOf, chargeIn, usedUpWords } from "../proposals/aiUsage";
import type { Cell } from "../tableTypes";
import { isPlain } from "../mcp/apps";
import { unclearedOn } from "../scan/clearedOnFile";
import { AI_CONSENT_CASE, AiCaseProblem, caseText, clientLabelOf, cleanAnswer, draftTitle, numbersOk, parseOutcomes, scrubClient, whoOf, writeWithAi } from "./draft";
import { FOUNDER_REASON, FOUNDER_WHY, caseMotionOf, rankCases, scoreCase, type CompanyFacts } from "./match";
import { needEnv } from "../need";
import { closestCase, type ClosestProof, type ProofCase } from "./closest";
import { allTags, cleanTags, fitTags, suggestTags } from "./tags";
import { nameMayShow } from "../california";
import { pulseCaseOn, pulseOn, pulseWinsOn } from "../pulse/flags";
import { pulseViewIn } from "../pulse/store";
import { winsViewIn } from "../wins/store";
import { caseDates, plainNumbers, winsOn } from "../wins/caseOf";
import { casesOn } from "../cases/flag";
import { nameTyped, readyToName } from "../cases/named";
import { compose, follow } from "../cases/compose";
import type { CaseStudy } from "../cases/types";
import { clientSpellings, keepWas, peopleOf, spellingsOf } from "./scrub";
import { askSame, clientChanged, stillSame } from "../caseShare/store";
import { dropPub, hidePub, renamePub } from "../proof/core";
import { rnLinkOn } from "../rnlink/client";
import { NEEDS_WORDS, caseHasContent, caseReady, shownStatus } from "./quality";
import { closeTierMonth, closeTierName, closeTierYear } from "../billing/rules";
import {
  CASE_MOTIONS,
  HAS_BLANKS,
  IN_REVIEW,
  agentWord,
  askedIn,
  blanksIn,
  caseWords,
  type CaseQuote,
  EVIDENCE_LIMITS as L,
  EvidenceProblem,
  FULL,
  NOT_READY,
  NOT_YOURS,
  ONLY_READY,
  PROBLEMS,
  SEAT_NOT_YOURS,
  datesOf,
  monthWords,
  outcomeLine,
  type CaseAnswers,
  type CaseMatch,
  type CaseReview,
  type CaseView,
  type EvidenceCase,
  type EvidenceList,
  type EvidenceMatch,
  type EvidenceState,
  type MatchRows,
  type MatchView,
  type Outcome,
  type ProofItem,
} from "./types";

export { EvidenceProblem };

export const CLOSE_EVIDENCE = `Evidence Bank is on ${closeTierName()}: $${closeTierMonth()} a month, or $${closeTierYear()} a year. Your cases come back when you upgrade.`;
export const AI_OFF_CASE = "Writing with Merlin isn't switched on. Merlin joins your answers into the case instead.";
export const AI_BUSY_CASE = "Merlin is still writing your last case.";
export const LABEL_NAMES = "Keep the client's name out of how it reads while hidden.";

const now = (ms: number) => new Date(ms).toISOString();
const newId = () => `ev_${randomBytes(9).toString("base64url")}`;
const base = (origin?: string) => (publicBase() ?? origin ?? "").replace(/\/$/, "");

/* ---------- state and gates ---------- */

const allOf = (s: State): EvidenceState => (s.evidence ??= {});
/** A member's cases as stored (the array itself: change it only inside mutate). */
const mineIn = (s: State, memberId: string): EvidenceCase[] => s.evidence?.[memberId] ?? [];

/** Close features are open to this member now (the trial counts). */
export const evidenceOpen = (s: State, memberId: string, nowMs = Date.now()) => T.closeNow(s, memberId, nowMs);
function gate(s: State, memberId: string, nowMs: number, origin?: string): void {
  if (!T.closeNow(s, memberId, nowMs)) throw new EvidenceProblem(CLOSE_EVIDENCE, 403, upgradeUrl(base(origin), "evidence"));
}
function meOf(seed: Seed, s: State, token: string | null): Member {
  const me = memberByToken(seed, token, s);
  if (!me) throw new EvidenceProblem("You're signed out. Sign in again to see your Evidence Bank.", 401);
  return me;
}

/* ---------- public ids and a company's free facts ---------- */

type Graph = ReturnType<typeof T.graph>;
type Eng = Graph["engagements"] extends Map<string, infer E> ? E : never;
const pubMaps = new WeakMap<Graph, { companies: Map<string, string>; seats: Map<string, string>; engsByCompany: Map<string, Eng[]> }>();
function mapsOf(g: Graph) {
  let m = pubMaps.get(g);
  if (!m) {
    const companies = new Map<string, string>();
    for (const id of g.companies.keys()) companies.set(T.pubId(id), id);
    const seats = new Map<string, string>();
    const engsByCompany = new Map<string, Eng[]>();
    for (const e of g.engagements.values()) {
      seats.set(T.pubId(e.id), e.id);
      const l = engsByCompany.get(e.companyId);
      if (l) l.push(e);
      else engsByCompany.set(e.companyId, [e]);
    }
    m = { companies, seats, engsByCompany };
    pubMaps.set(g, m);
  }
  return m;
}
/** A company's internal id from its public id (what the app and the connector send), or null. */
export function companyIdOf(seed: Seed, s: State, pub: unknown): string | null {
  return typeof pub === "string" && pub ? mapsOf(T.graph(seed, s)).companies.get(pub) ?? null : null;
}

/**
 * A company's free facts and signals, read from the table as every member sees them free
 * (industry, size, revenue, motion; each seat's function, status, why they hired and why now; open
 * roles). Never a name, a rate, a role title or who held a seat. Null for a company not on file.
 */
export function companyFactsIn(seed: Seed, s: State, companyId: string): CompanyFacts | null {
  const g = T.graph(seed, s);
  const c = g.companies.get(companyId);
  if (!c) return null;
  // ChatGPT is not given the open roles whose source is not cleared for it, nor a fact read from a posting where there is one.
  const cut = isPlain() ? unclearedOn(seed, s) : null;
  const v = (f: string) => {
    const x = cut?.companies.has(companyId) && T.valueOf(c, s, f)?.by === "scan" ? null : T.live(c, s, f);
    return x ? currentValue(f, x) : "";
  };
  const tracks = T.tracksOf(seed, s);
  const reasons = new Set<string>();
  const openFns = new Set<string>();
  const endedFns = new Set<string>();
  let founderLed = false;
  for (const e of mapsOf(g).engsByCompany.get(companyId) ?? []) {
    if (cut?.ids.has(e.id) && !T.live(e, s, "operator")) continue;
    const fn = T.live(e, s, "function") ?? "";
    const reason = T.live(e, s, "reason");
    const why = T.live(e, s, "whyNow") ?? "";
    if (reason) reasons.add(reason);
    if (reason === FOUNDER_REASON || why.split(/,\s*/).includes(FOUNDER_WHY)) founderLed = true;
    if (T.isOpenRole(e, s, tracks)) {
      if (cut?.ids.has(e.id)) continue;
      if (fn && T.hiringRole(g, e, s, tracks)) openFns.add(fn);
    } else if (fn && T.live(e, s, "status") === "Ended") endedFns.add(fn);
  }
  return { industry: v("industry"), size: v("employees"), revenue: v("revenue"), motion: v("motion"), founderLed, reasons: [...reasons].sort(), openFns: [...openFns].sort(), endedFns: [...endedFns].sort() };
}

/* ---------- what leaves the server ---------- */

/** A case's words as they may go out: as they are when the client is named, else scrubbed of its name and website. `me`: its member's name, which stays. `near: false`: for words that are saved. */
export const safeText = (c: EvidenceCase, t: string, me = "", near = true) => (c.clientNamed ? t : scrubClient(t, spellingsOf(c), "the client", { near, people: [me, ...peopleOf(c)] }));

/**
 * Who said a case's quote, as others may read it: the person's name and title when the client is
 * named and the person isn't in California by where they're based (lib/california.ts), else their
 * title only ("The CEO"), else nothing.
 */
export function quoteByOut(c: Pick<EvidenceCase, "clientNamed" | "clientName" | "quote">): string {
  const q = c.quote;
  if (!q) return "";
  const title = q.title.trim();
  if (q.by.trim() && c.clientNamed && c.clientName && nameMayShow({ location: q.where })) return title ? `${q.by.trim()}, ${title}` : q.by.trim();
  return title ? `The ${title.replace(/^the\s+/i, "")}` : "";
}
/** A case's quote as it may go out (scrubbed while the client is hidden), or undefined without one. */
export function quoteOut(c: EvidenceCase, me = ""): { text: string; by: string } | undefined {
  if (!c.quote?.text) return undefined;
  return { text: safeText(c, c.quote.text, me), by: safeText(c, quoteByOut(c), me) };
}
/** The client's review behind a case's quote: only while the quote is still theirs, word for word. Edited, it is the member's own quote again. */
export function reviewOf(c: Pick<EvidenceCase, "quote" | "rn">): CaseReview | null {
  const r = c.rn?.review;
  const q = c.quote;
  return r && q && q.text === r.text && q.by === r.by && q.title === r.title ? r : null;
}
/**
 * A quote said by someone who left the member a review on Revenue Nomad holds only what is public there (RN_CASES): words of that
 * review, their name and their title as they stand on it. Null when the words are not in it.
 */
export function asReviewed<Q extends { text: string; by: string; title: string }>(c: Pick<EvidenceCase, "rn">, q: Q): Q | null {
  const r = c.rn?.review;
  const same = (a: string, b: string) => !!a.trim() && a.trim().toLowerCase() === b.trim().toLowerCase();
  if (!r || !(same(q.by, r.by) || q.text === r.text)) return q;
  return r.text.includes(q.text) ? { ...q, by: r.by, title: r.title, where: "" } : null;
}
/** The numbers a Revenue Nomad case shows big: only while the sentence each stands in is still among the member's words. */
export const bigOf = (c: Pick<EvidenceCase, "rn" | "answers">) => (c.rn?.big ?? []).filter((b) => c.answers.numbers.includes(b.from));
/** Usable in proposals, matching and the card: ready, and checked by the member when their agent saved it. */
export const usable = (c: EvidenceCase) => caseReady(c) && !c.review;
/** The same for a page already sent: a blank left in it since asks something of the member, and closes nothing for the reader. */
export const staysSent = (c: EvidenceCase) => c.status === "ready" && caseHasContent(c) && !c.review;

function rnView(c: EvidenceCase): NonNullable<CaseView["rn"]> {
  const r = reviewOf(c);
  const o = c.outcomes[0];
  const b = bigOf(c)[0];
  return {
    readAt: c.rn!.readAt,
    result: o?.before && o.after ? outcomeLine(o) : b ? (b.k.startsWith("first ") ? `First ${b.n} ${b.k.slice(6)}` : `${b.n} ${b.k}`) : "",
    review: r ? { by: r.by, title: r.title, on: r.on, again: r.again } : null,
    had: !!c.rn!.had,
  };
}

/** A case for its own member's page. `reveal`: the client's name too, for the member's own eye (never through the connector). */
export function caseView(c: EvidenceCase, reveal = false): CaseView {
  const safe = (t: string) => safeText(c, t);
  const showName = !!c.clientName && (c.clientNamed || reveal);
  const out = (t: string) => (reveal ? t : safe(t));
  return {
    id: c.id,
    // Ready only with real words in it (lib/evidence/quality.ts): a stored "ready" without them shows as a draft.
    status: shownStatus(c),
    seatId: c.seatId ? T.pubId(c.seatId) : null,
    companyId: c.companyId ? T.pubId(c.companyId) : null,
    client: { named: c.clientNamed, label: c.clientLabel, ...(showName ? { name: c.clientName } : {}) },
    title: out(c.title),
    role: c.role,
    fn: c.fn,
    start: c.start,
    end: c.end,
    dates: caseDates(c),
    hours: c.hours,
    size: c.size,
    revenue: c.revenue,
    motion: c.motion,
    industry: c.industry,
    soldTo: out(c.soldTo),
    problems: c.problems.map(out),
    workType: [...c.workType],
    outcomes: c.outcomes.map((o) => ({ ...o, k: out(o.k) })),
    workedWith: c.workedWith.map((w) => ({ title: out(w.title) })),
    answers: { problem: out(c.answers.problem), did: out(c.answers.did), numbers: out(c.answers.numbers) },
    answered: { problem: !!c.answers.problem, did: !!c.answers.did, numbers: !!c.answers.numbers },
    took: out(c.took ?? ""),
    quote: c.quote ? (reveal ? { ...c.quote } : { text: safe(c.quote.text), by: safe(quoteByOut(c)), title: c.quote.title, where: "" }) : null,
    from: c.from ?? null,
    review: !!c.review,
    blanks: blanksIn(...caseWords(c)),
    checks: [...(c.checks ?? [])],
    ...(reveal && c.rn && pulseCaseOn() ? { rn: rnView(c) } : {}),
    text: out(c.text),
    textBy: c.textBy,
    showOnCard: c.showOnCard,
    usedIn: [...c.usedIn],
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

/** A ready case as it goes into a proposal or onto a card: the client's name only when named, and nobody who took their name off (./printed.ts). Committed state only. */
export function proofItem(seed: Seed, s: State, c0: EvidenceCase, match?: CaseMatch): ProofItem {
  const c = asPrinted(seed, s, forCaller(seed, s, c0));
  const me = whose(seed, s, c0);
  return {
    caseId: c.id,
    title: safeText(c, c.title, me),
    client: whoOf(c),
    named: c.clientNamed && !!c.clientName,
    // A blank someone never filled is not read out to a client: the case is joined from its own answers instead.
    text: safeText(c, askedIn(c.text).length ? caseText(c) : c.text, me),
    outcomes: c.outcomes.map((o) => ({ ...o, k: safeText(c, o.k, me) })),
    workType: [...c.workType],
    ...(quoteOut(c) ? { quote: quoteOut(c, me) } : {}),
    ...(match ? { match } : {}),
  };
}

/* ---------- cleaning what comes in ---------- */

const line = (raw: unknown, max: number) => cleanAnswer(raw, max).replace(/\s*\n\s*/g, " ");
const list = (raw: unknown, max: number = L.list, each: number = L.item): string[] => {
  const out: string[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const t = line(x, each);
    if (t && !out.some((y) => y.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length >= max) break;
  }
  return out;
};
const month = (raw: unknown): string => {
  const t = String(raw ?? "").trim();
  // A blank left to fill ("[add the start month]") is no month yet.
  if (!t || /^\[[^\]]*\]$/.test(t)) return "";
  if (/^ongoing$/i.test(t)) return "Ongoing";
  if (/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(t)) return t;
  throw new EvidenceProblem("Give the month like 2024-02, or Ongoing.");
};
const band = (field: "industry" | "employees" | "revenue", raw: unknown): string => {
  const t = String(raw ?? "").trim();
  if (!t) return "";
  const v = toStandard(field, t);
  if (!v) throw new EvidenceProblem(field === "industry" ? "Pick the industry from the list." : field === "employees" ? "Pick the company size from the list." : "Pick the revenue range from the list.");
  return v;
};
function outcomesOf(raw: unknown): Outcome[] {
  const out: Outcome[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const k = line(o.k, L.outcomeKey);
    const before = line(o.before, L.outcomeValue);
    const after = line(o.after, L.outcomeValue);
    const unit = line(o.unit, 20);
    if (!k && !before && !after) continue;
    if (!k || (!before && !after)) throw new EvidenceProblem("Each number needs what it measured and the before or the after.");
    out.push({ k, before, after, ...(unit ? { unit } : {}) });
    if (out.length >= L.outcomes) break;
  }
  return out;
}
function workedWithOf(raw: unknown): { title: string }[] {
  const out: { title: string }[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const t = line(typeof x === "string" ? x : (x as { title?: unknown })?.title, L.short);
    if (!t) continue;
    if (/@|https?:\/\//i.test(t)) throw new EvidenceProblem("Who you worked with is titles only, like CEO or 4 account executives.");
    out.push({ title: t });
    if (out.length >= L.workedWith) break;
  }
  return out;
}

function quoteOf(raw: unknown): CaseQuote | undefined {
  if (raw === null || raw === "") return undefined;
  const o = (raw && typeof raw === "object" ? raw : { text: raw }) as Record<string, unknown>;
  const text = cleanAnswer(o.text, L.quote).replace(/\s*\n\s*/g, " ");
  const by = line(o.by, L.short);
  const title = line(o.title, L.short);
  const where = line(o.where, L.short);
  if (/@|https?:\/\//i.test(`${by} ${title}`)) throw new EvidenceProblem("Give only a name and a title for who said it.");
  if (!text && !by && !title) return undefined;
  return { text, by, title, where };
}

/** A field that is only a blank left to fill ("[add a quote]"). */
const PURE_BLANK = /^\[[^\[\]\n]{2,80}\]$/;

/** What a save may change. Everything else on a case is Merlin's. */
const PATCH_KEYS = ["title", "clientNamed", "clientName", "clientLabel", "role", "fn", "start", "end", "hours", "size", "revenue", "motion", "industry", "soldTo", "problems", "workType", "outcomes", "workedWith", "answers", "took", "quote", "text", "showOnCard", "status"] as const;

/** Apply a save's fields to a case (in place), keeping the rules. Throws EvidenceProblem. */
function applyPatch(c: EvidenceCase, p: Record<string, unknown>, nowIso: string): void {
  const has = (k: string) => Object.prototype.hasOwnProperty.call(p, k) && p[k] !== undefined;
  const autoLabel = c.clientLabel === clientLabelOf(c);
  const before = { named: c.clientNamed, name: c.clientName, label: c.clientLabel, answers: { ...c.answers }, outcomes: JSON.stringify(c.outcomes), outs: c.outcomes, took: c.took };
  if (has("title")) c.title = line(p.title, L.title);
  if (has("clientNamed")) c.clientNamed = p.clientNamed === true;
  if (has("clientName")) {
    const n = line(p.clientName, L.clientName);
    if (n) c.clientName = n;
    else delete c.clientName;
  }
  if (has("role")) c.role = line(p.role, L.short);
  if (has("fn")) {
    const f = String(p.fn ?? "").trim();
    if (f && !FUNCTIONS.includes(f)) throw new EvidenceProblem("Pick the function from the list.");
    c.fn = f;
  }
  if (has("start")) c.start = month(p.start);
  if (has("end")) c.end = month(p.end);
  if (has("hours")) {
    const h = String(p.hours ?? "").trim();
    if (h && !/^\d{1,2}(\.\d)?$/.test(h)) throw new EvidenceProblem("Give the hours a week as a number, like 12.");
    c.hours = h;
  }
  if (has("industry")) c.industry = band("industry", p.industry);
  if (has("size")) c.size = band("employees", p.size);
  if (has("revenue")) c.revenue = band("revenue", p.revenue);
  if (has("motion")) {
    const m = String(p.motion ?? "").trim();
    if (m && !(CASE_MOTIONS as readonly string[]).includes(m)) throw new EvidenceProblem(`Pick how they sold: ${CASE_MOTIONS.join(", ")}.`);
    c.motion = m;
  }
  if (has("soldTo")) c.soldTo = line(p.soldTo, L.short);
  if (has("problems")) c.problems = list(p.problems);
  if (has("workType")) c.workType = cleanTags(p.workType);
  if (has("workedWith")) c.workedWith = workedWithOf(p.workedWith);
  if (has("answers")) {
    const a = (p.answers && typeof p.answers === "object" ? p.answers : {}) as Record<string, unknown>;
    for (const k of ["problem", "did", "numbers"] as const) if (a[k] !== undefined) c.answers[k] = cleanAnswer(a[k]);
  }
  if (has("took")) c.took = line(p.took, L.short);
  if (has("quote") || p.quote === null) {
    const q = quoteOf(p.quote);
    if (q) c.quote = q;
    else delete c.quote;
  }
  if (has("outcomes")) c.outcomes = outcomesOf(p.outcomes);
  else if (c.answers.numbers !== before.answers.numbers) c.outcomes = parseOutcomes(plainNumbers(c)).outcomes;
  // A win's line the member changed is their own words from now on.
  if (c.wins && !(c.wins = winsOn(c)).length) delete c.wins;
  // How it reads while hidden: Merlin's from the facts until the member writes their own, and never with the name in it.
  if (has("clientLabel")) {
    const l = line(p.clientLabel, L.label);
    c.clientLabel = l || clientLabelOf(c);
  } else if (autoLabel) c.clientLabel = clientLabelOf(c);
  // By the name it has now: an earlier client's ("Tools Company") must not keep a plain label from being saved.
  if (scrubClient(c.clientLabel, clientSpellings(c.clientName, c.clientSite), "the client", { near: false }) !== c.clientLabel) throw new EvidenceProblem(LABEL_NAMES);
  // The text: the member's own words stay; otherwise it follows the answers.
  if (has("text")) {
    const t = cleanAnswer(p.text, L.text);
    c.text = t || caseText(c);
    c.textBy = t ? "member" : "template";
  } else if (
    c.textBy !== "member" &&
    (c.clientNamed !== before.named || c.clientName !== before.name || c.clientLabel !== before.label || JSON.stringify(c.answers) !== JSON.stringify(before.answers) || JSON.stringify(c.outcomes) !== before.outcomes || c.took !== before.took || !c.text)
  ) {
    c.text = caseText(c);
    c.textBy = "template";
  }
  // The two-page case study (RN_CASES) is drawn from the same answers and numbers: a change here shows there.
  if (c.page) follow(c, { answers: before.answers, outcomes: before.outs });
  if (!c.title) c.title = draftTitle(c.role, datesOf(c.start, c.end));
  if (has("status")) {
    if (p.status !== "ready" && p.status !== "draft") throw new EvidenceProblem("A case is a draft or ready.");
    c.status = p.status;
    // Looks right: how long it took and a quote are optional, so a blank left there alone ("[add a quote]") is cleared,
    // never a reason to refuse. A blank in the problem, what they did or the result still has to be filled.
    if (p.status === "ready") {
      if (c.took && PURE_BLANK.test(c.took.trim())) delete c.took;
      if (c.quote && (!c.quote.text.trim() || PURE_BLANK.test(c.quote.text.trim()))) delete c.quote;
    }
  }
  if (c.status === "ready" && (!c.answers.problem || !c.answers.did)) throw new EvidenceProblem(NOT_READY);
  if (c.status === "ready" && has("status") && blanksIn(...caseWords(c)).length) throw new EvidenceProblem(HAS_BLANKS);
  if (c.status === "ready" && has("status") && p.status === "ready" && !caseHasContent(c)) throw new EvidenceProblem(NEEDS_WORDS);
  if (has("showOnCard")) c.showOnCard = p.showOnCard === true;
  if (c.showOnCard && !caseReady(c)) {
    if (has("showOnCard")) throw new EvidenceProblem(ONLY_READY);
    c.showOnCard = false;
  }
  c.updatedAt = nowIso;
}

const blank = (id: string, nowIso: string): EvidenceCase => ({
  id,
  status: "draft",
  clientNamed: false,
  clientLabel: "A client company",
  title: "",
  role: "",
  fn: "",
  start: "",
  end: "",
  hours: "",
  size: "",
  revenue: "",
  motion: "",
  industry: "",
  soldTo: "",
  problems: [],
  workType: [],
  outcomes: [],
  workedWith: [],
  answers: { problem: "", did: "", numbers: "" },
  text: "",
  textBy: "template",
  showOnCard: false,
  usedIn: [],
  createdAt: nowIso,
  updatedAt: nowIso,
});

/* ---------- the member's own: list, save, remove ---------- */

const aiState = (s: State, memberId: string) => ({ on: aiConfigured() && T.closeNow(s, memberId), agreed: saysWho(s.evidenceAi?.[memberId]) });

/** Whether the member's Revenue Nomad profile can be read into case studies (their sign-in email's own, or not looked up yet), and when it last was. */
function rnState(s: State, memberId: string): { can: boolean; readAt: string | null } {
  const r = s.rnlink?.[memberId];
  return { can: rnLinkOn() && (!r?.at || (r.found && !r.mine && !!r.data?.profileUrl)), readAt: r?.read?.at ?? null };
}

/** GET /api/evidence: the member's cases, newest first. Without Close: the words, the link and how many are kept. */
export async function listEvidence(token: string | null, o: { reveal?: boolean; origin?: string } = {}, nowMs = Date.now()): Promise<EvidenceList> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  const mine = mineIn(s, me.id);
  const tags = { categories: fitTags().categories.map((c) => c.name), tags: allTags() };
  const common = { limit: L.cases, tags, problems: [...PROBLEMS], motions: [...CASE_MOTIONS], ai: aiState(s, me.id), ...(pulseCaseFor(s, me.id) ? { kit: { rn: rnState(s, me.id), ...(pulseWinsOn() && T.closeNow(s, me.id, nowMs) ? { wins: winsViewIn(seed, s, me.id), ...(pulseOn() ? { pulse: pulseViewIn(seed, s, me.id) } : {}) } : {}) } } : {}) };
  if (!T.closeNow(s, me.id, nowMs)) return { canUse: false, plan: CLOSE_EVIDENCE, upgrade: upgradeUrl(base(o.origin), "evidence"), kept: mine.length, cases: [], ...common, tags: { categories: tags.categories, tags: [] }, ai: { on: false, agreed: common.ai.agreed } };
  const earns = earnsIn(seed, s, me, nowMs);
  const cases = [...mine].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0)).map((c) => ({ ...caseView(c, !!o.reveal), ...(earns.has(c.id) ? { earns: earns.get(c.id)! } : {}) }));
  return { canUse: true, kept: mine.length, cases, ...common };
}

/* ---------- what a ready case earns ---------- */

const WEEK_MS = 7 * 86_400_000;
/** Each company's free facts as the closest-proof match reads them, kept once per graph. */
const freeFactsKept = new WeakMap<object, { id: string; facts: Pick<CompanyFacts, "industry" | "size" | "revenue" | "motion"> }[]>();
function freeFactsOf(seed: Seed, s: State) {
  const g = T.graph(seed, s);
  let list = freeFactsKept.get(g);
  if (!list) {
    list = [];
    for (const c of g.companies.values()) {
      if (T.isFirmNode(c, s)) continue;
      const v = (f: string) => {
        const x = T.live(c, s, f);
        return x ? currentValue(f, x) : "";
      };
      list.push({ id: c.id, facts: { industry: v("industry"), size: v("employees"), revenue: v("revenue"), motion: v("motion") } });
    }
    freeFactsKept.set(g, list);
  }
  return list;
}

/**
 * What each of the member's ready cases earns, for their own page: how many companies on Merlin it reads Same or Close
 * to (owner, 2026-12-17: every company that fits counts, locked or not), and the outreach drafts it went into in the
 * last 7 days. Only the number leaves here: which companies they are is never said, so a locked company stays locked.
 */
export function earnsIn(seed: Seed, s: State, me: Member, nowMs = Date.now()): Map<string, { matches: number; drafts: number }> {
  const out = new Map<string, { matches: number; drafts: number }>();
  const ready = mineIn(s, me.id).filter(usable);
  if (!ready.length) return out;
  const own = new Set(seatRecordsIn(seed, s, me.id).map((x) => x.companyId));
  const seen = freeFactsOf(seed, s).filter((x) => !own.has(x.id));
  const since = nowMs - WEEK_MS;
  for (const c of ready) {
    let matches = 0;
    for (const x of seen) if (scoreCase(c, { ...x.facts, founderLed: false, reasons: [], openFns: [], endedFns: [] }).match.label !== "Different") matches++;
    const drafts = (c.drafted ?? []).filter((d) => Date.parse(d.at) >= since).length;
    out.set(c.id, { matches, drafts });
  }
  return out;
}

/** Note that these ready cases went into an outreach draft at one company (inside mutate). One a company a UTC day. */
export function noteDraftedIn(s: State, memberId: string, caseIds: readonly string[], co: string, nowMs = Date.now()): number {
  const day = now(nowMs).slice(0, 10);
  let n = 0;
  for (const c of mineIn(s, memberId)) {
    if (!caseIds.includes(c.id) || !usable(c)) continue;
    const list = (c.drafted ??= []);
    if (list.some((d) => d.co === co && d.at.slice(0, 10) === day)) continue;
    list.push({ at: now(nowMs), co });
    if (list.length > L.drafted) list.splice(0, list.length - L.drafted);
    n++;
  }
  return n;
}

/** POST op "drafted": the member's app drafted a note with these cases as its proof, at this company (its public id). Close; nothing on another plan. */
export async function noteDrafted(token: string | null, a: { caseIds?: unknown; companyId?: unknown }, nowMs = Date.now()): Promise<{ ok: true; noted: number }> {
  const ids = (Array.isArray(a.caseIds) ? a.caseIds : []).filter((x): x is string => typeof x === "string").slice(0, 4);
  const co = typeof a.companyId === "string" ? a.companyId.slice(0, 80) : "";
  if (!ids.length || !co) return { ok: true, noted: 0 };
  return T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    if (!T.closeNow(s, me.id, nowMs)) return { ok: true as const, noted: 0 };
    return { ok: true as const, noted: noteDraftedIn(s, me.id, ids, co, nowMs) };
  });
}

/** The same, by member id (the connector's draft_outreach). */
export async function noteDraftedFor(memberId: string, caseIds: readonly string[], co: string, nowMs = Date.now()): Promise<void> {
  if (!caseIds.length || !co) return;
  await T.mutate((s) => {
    if (!T.closeNow(s, memberId, nowMs)) return;
    noteDraftedIn(s, memberId, caseIds, co, nowMs);
  });
}

/** The case ids an outreach draft's facts rest on (lib/outreachStory.ts cites a case as field "evidence:<id>"). */
export const draftCaseIds = (facts: readonly { field?: string | null }[] | null | undefined): string[] => [...new Set((facts ?? []).map((f) => /^evidence:(.+)$/.exec(String(f.field ?? ""))?.[1]).filter((x): x is string => !!x))];

/**
 * The member's closest proof at any company (internal id), on the committed state: the same rule as the read
 * (lib/evidence/closest.ts) over the same proof list (lib/table.ts storyProofOf), from the company's free facts.
 * Crystal Ball's order reads it. Null for every company without Close.
 */
export function proofPickerIn(seed: Seed, s: State, memberId: string, nowMs = Date.now()): (companyId: string) => ClosestProof<ProofCase> | null {
  const cases = storyProofOf(seed, s, memberId, nowMs).cases;
  if (!cases.length) return () => null;
  const facts = new Map(freeFactsOf(seed, s).map((x) => [x.id, x.facts]));
  const kept = new Map<string, ClosestProof<ProofCase> | null>();
  return (companyId) => {
    if (kept.has(companyId)) return kept.get(companyId)!;
    const f = facts.get(companyId);
    const r = f ? closestCase(cases, { ...f, work: () => companyFactsIn(seed, s, companyId)! }) : null;
    kept.set(companyId, r);
    return r;
  };
}

/** The fit tag picker: the categories with their groups and tags (never the taxonomy's sources or role documents). Close, like the page. */
export async function tagPicker(token: string | null, o: { origin?: string } = {}, nowMs = Date.now()) {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  gate(s, meOf(seed, s, token).id, nowMs, o.origin);
  return fitTags();
}
/** The fit tags a "What did you do?" answer names (Merlin's rules, no AI). Close. */
export async function suggestFor(token: string | null, text: unknown, o: { origin?: string } = {}, nowMs = Date.now()) {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  gate(s, meOf(seed, s, token).id, nowMs, o.origin);
  return { tags: suggestTags(typeof text === "string" ? text.slice(0, 4000) : "") };
}

/**
 * Who saved it: the member on their own page (the default), or their agent through the connector (`agent`, its
 * registered name). An agent's save is always a private draft marked Check this (owner, 2026-12-17: no waiting room):
 * it lands in Merlin at once, and is never used in outreach, matching, proposals or the card until the member taps
 * Looks right. The member's save on their page is their check, and takes the mark and the lines to check off, except
 * a one-tap fill on a Check this card (`keepCheck`, while the case is still a draft).
 */
function markWho(c: EvidenceCase, agent: string | undefined, keepCheck = false): void {
  if (agent !== undefined) {
    c.from = agentWord(agent);
    c.review = true;
    c.status = "draft";
    c.showOnCard = false;
  } else if (!(keepCheck && c.review && c.status !== "ready")) {
    // keepCheck: a blank filled with one tap on a Check this card is no check yet; Looks right (ready) always is.
    if (c.review) delete c.review;
    if (c.checks) delete c.checks;
  }
}

/** The member's seat on Merlin's record at the company a case names, as an agent's save is checked against it. */
interface SeatRecord {
  seatId: string;
  companyId: string;
  name: string;
  site: string;
  role: string;
  fn: string;
  start: string;
  end: string;
  industry: string;
  size: string;
  revenue: string;
}
const normName = (x: string) => String(x ?? "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\b(inc|llc|ltd|co|corp|corporation|company)\b\.?/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const hostOf = (x: string) => String(x ?? "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0].trim();
const monthOk = (x: string) => /^\d{4}(-\d{2})?$/.test(x);

/** Every seat the member holds or held on Merlin's record, with its company's name and site (the committed state). */
function seatRecordsIn(seed: Seed, s: State, memberId: string): SeatRecord[] {
  const g = T.graph(seed, s);
  const out: SeatRecord[] = [];
  for (const id of T.memberSeatIds(g, s, memberId)) {
    const e = g.engagements.get(id);
    const c = e ? g.companies.get(e.companyId) : undefined;
    if (!e || !c) continue;
    const v = (n: typeof e | typeof c, f: string) => String(T.live(n, s, f) ?? "").trim();
    const start = v(e, "start");
    const endRaw = v(e, "end");
    const end = /^ongoing$/i.test(endRaw) ? "Ongoing" : monthOk(endRaw) ? endRaw : v(e, "status") === "Active" ? "Ongoing" : "";
    out.push({
      seatId: e.id,
      companyId: c.id,
      name: (c as { name?: string }).name ?? "",
      site: v(c, "website"),
      role: v(e, "role"),
      fn: v(e, "function"),
      start: monthOk(start) ? start : "",
      end,
      industry: toStandard("industry", v(c, "industry")) ?? "",
      size: toStandard("employees", v(e, "employees") || v(c, "employees")) ?? "",
      revenue: toStandard("revenue", v(e, "revenue") || v(c, "revenue")) ?? "",
    });
  }
  return out;
}

/** The member's seat at the case's company: by the case's linked seat or company, else its client's name or website. */
function seatFor(c: Pick<EvidenceCase, "seatId" | "companyId" | "clientName" | "clientSite">, seats: SeatRecord[]): SeatRecord | null {
  if (c.seatId) {
    const x = seats.find((y) => y.seatId === c.seatId);
    if (x) return x;
  }
  if (c.companyId) {
    const x = seats.find((y) => y.companyId === c.companyId);
    if (x) return x;
  }
  const n = normName(c.clientName ?? "");
  const h = hostOf(c.clientSite ?? "") || (/\.[a-z]{2,}$/i.test(c.clientName ?? "") ? hostOf(c.clientName ?? "") : "");
  return seats.find((y) => (n && normName(y.name) === n) || (h && hostOf(y.site) === h) || (n && hostOf(y.site) && normName(hostOf(y.site).replace(/\.[a-z]+$/, "")) === n.replace(/\s+/g, ""))) ?? null;
}

/** Two months the same, or one the year of the other ("2024" and "2024-02" agree). */
const sameMonth = (a: string, b: string) => a === b || (!!a && !!b && (a.startsWith(`${b}-`) || b.startsWith(`${a}-`)));

/**
 * Merlin's record wins (owner, 2026-12-17): an agent's case at a company where the member holds or held a seat takes the
 * seat's title and dates from Merlin's record. Where the agent said something else, a line names the difference for
 * the member to check. What the agent left out is filled from the seat with no line. Changes the case in place.
 */
function applySeatRecord(c: EvidenceCase, seat: SeatRecord): void {
  const checks: string[] = [];
  // The title the template wrote from the agent's own role and dates, to follow the record below.
  const madeTitle = draftTitle(c.role, datesOf(c.start, c.end));
  c.seatId = seat.seatId;
  c.companyId = seat.companyId;
  if (!c.clientName && seat.name) c.clientName = seat.name;
  if (!c.clientSite && seat.site) c.clientSite = seat.site;
  if (seat.role) {
    if (c.role && normName(c.role) !== normName(seat.role)) checks.push(`Title on record: ${seat.role} (you gave ${c.role})`);
    c.role = seat.role;
  }
  // One short line each (a card's line is 12 words or fewer): "Start on record: Feb 2024, not Jan 2024".
  const mw = (m: string) => (m === "Ongoing" ? "ongoing" : monthWords(m));
  if (seat.start && c.start && !sameMonth(c.start, seat.start)) checks.push(`Start on record: ${mw(seat.start)} (you gave ${mw(c.start)})`);
  if (seat.end && c.end && !sameMonth(c.end, seat.end)) checks.push(`End on record: ${mw(seat.end)} (you gave ${mw(c.end)})`);
  if (seat.start) c.start = seat.start;
  if (seat.end) c.end = seat.end;
  if (!c.fn && FUNCTIONS.includes(seat.fn)) c.fn = seat.fn;
  if (!c.industry && seat.industry) c.industry = seat.industry;
  if (!c.size && seat.size) c.size = seat.size;
  if (!c.revenue && seat.revenue) c.revenue = seat.revenue;
  // The title the template wrote from the agent's role and dates follows the record too.
  if (!c.title || /^\[/.test(c.title) || c.title === madeTitle) c.title = draftTitle(c.role, datesOf(c.start, c.end));
  if (c.textBy !== "member") c.text = caseText(c);
  c.clientLabel = c.clientLabel === "A client company" || !c.clientLabel ? clientLabelOf(c) : c.clientLabel;
  if (checks.length) c.checks = checks.slice(0, L.checks);
  else delete c.checks;
}

/** A save's fields. An agent never sets ready, or puts a case on the card: only the member does, on their page. */
function patchOf(input: Record<string, unknown>, agent: string | undefined): { patch: Record<string, unknown> } {
  const patch: Record<string, unknown> = Object.fromEntries(PATCH_KEYS.filter((k) => k in input).map((k) => [k, input[k]]));
  if (agent !== undefined) {
    delete patch.status;
    delete patch.showOnCard;
  }
  return { patch };
}

/** Save a case: a new one (no id), or changes to one of theirs. Close. `agent`: saved by the member's agent (the connector). */
export async function saveCase(token: string | null, input: Record<string, unknown>, o: { origin?: string; agent?: string; keepCheck?: boolean; /** The parts of the two-page case study the member's app gave, already checked (lib/cases/intake.ts, RN_CASES). */ page?: Partial<CaseStudy> } = {}, nowMs = Date.now()): Promise<CaseView> {
  const id = typeof input.id === "string" ? input.id : "";
  const { patch } = patchOf(input, o.agent);
  // An agent's save is checked against the member's seats on Merlin's record (read on the committed state).
  let seats: SeatRecord[] = [];
  if (o.agent !== undefined) {
    const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
    const me0 = memberByToken(seed0, token, s0);
    if (me0) seats = seatRecordsIn(seed0, s0, me0.id);
  }
  const settle = (work: EvidenceCase, two: boolean) => {
    if (o.page && two) work.page = { ...work.page, ...o.page };
    const seat = o.agent === undefined ? undefined : seatFor(work, seats);
    if (seat) applySeatRecord(work, seat);
    if (two && work.quote) work.quote = asReviewed(work, work.quote) ?? { text: work.rn!.review!.text, by: work.rn!.review!.by, title: work.rn!.review!.title, where: "" };
    if (o.page && two) compose(work);
  };
  await readyToName();
  return T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    gate(s, me.id, nowMs, o.origin);
    const all = allOf(s);
    const mine = (all[me.id] ??= []);
    let c = id ? mine.find((x) => x.id === id) : undefined;
    if (id && !c) throw new EvidenceProblem(NOT_YOURS, 404);
    if (!c) {
      if (mine.length >= L.cases) throw new EvidenceProblem(FULL, 409);
      c = blank(newId(), now(nowMs));
      const work = structuredClone(c);
      applyPatch(work, patch, now(nowMs));
      settle(work, casesFor(s, me.id));
      markWho(work, o.agent, o.keepCheck);
      mine.push(work);
      nameTyped(seed, s, me.id, null, work, nowMs);
      return caseView(work, o.agent === undefined);
    }
    // Changed on a copy: a refusal leaves the stored case as it was.
    const work = structuredClone(c);
    applyPatch(work, patch, now(nowMs));
    settle(work, casesFor(s, me.id));
    markWho(work, o.agent, o.keepCheck);
    if (casesOn()) askSame(s, me.id, c, work, input.sameClient, true);
    nameTyped(seed, s, me.id, c, work, nowMs);
    if (!work.quote) delete c.quote;
    if (!work.took) delete c.took;
    if (!work.review) delete c.review;
    if (!work.checks) delete c.checks;
    if (!work.wins) delete c.wins;
    if (!work.page) delete c.page;
    keepWas(c, work);
    const was = { ...c };
    Object.assign(c, work);
    if (c.clientName !== was.clientName) casesOn() && c.clientName && stillSame(was, c, input.sameClient, true) ? renamePub(s, me.id, c.id, c.clientName) : dropPub(s, me.id, c.id);
    else if (was.clientNamed && !c.clientNamed) hidePub(s, me.id, c.id);
    // Only hides, so it is casesOn, never casesFor: a hidden name waits for no member's date.
    if (casesOn()) clientChanged(s, me.id, was, c, nowMs, true, input.sameClient);
    return caseView(c, o.agent === undefined);
  });
}

/**
 * What a save would make, without saving: the case as it would read. The same checks as saveCase. Close.
 */
export async function previewCase(token: string | null, input: Record<string, unknown>, o: { origin?: string; agent?: string } = {}, nowMs = Date.now()): Promise<{ case: EvidenceCase; isNew: boolean }> {
  const id = typeof input.id === "string" ? input.id : "";
  const { patch } = patchOf(input, o.agent);
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  gate(s, me.id, nowMs, o.origin);
  const mine = mineIn(s, me.id);
  const c = id ? mine.find((x) => x.id === id) : undefined;
  if (id && !c) throw new EvidenceProblem(NOT_YOURS, 404);
  if (!c && mine.length >= L.cases) throw new EvidenceProblem(FULL, 409);
  const work = structuredClone(c ?? blank("ev_new", now(nowMs)));
  applyPatch(work, patch, now(nowMs));
  if (o.agent !== undefined) {
    const seat = seatFor(work, seatRecordsIn(seed, s, me.id));
    if (seat) applySeatRecord(work, seat);
  }
  markWho(work, o.agent);
  return { case: work, isNew: !c };
}

/** A member's case by id, as stored, on a state in hand (the connector's projection reads it). */
export const caseIn = (s: State, memberId: string, id: string): EvidenceCase | null => mineIn(s, memberId).find((c) => c.id === id) ?? null;

/** What companies read of it is deleted too (lib/visitors, RN_PROOF_TRACK). The case study is gone either way. */
export const forgetRead = async (gone: { ok: true; me: string }, id: string): Promise<{ ok: true }> => {
  await import("../visitors/store").then((v) => v.forgetReads(gone.me, id)).catch((e: Error) => console.error("visitors: what was read of a case study is still to be deleted:", e.name));
  return { ok: true };
};
/** Remove one of their cases. */
export async function removeCase(token: string | null, id: unknown, o: { origin?: string } = {}, nowMs = Date.now()): Promise<{ ok: true }> {
  const gone = await T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    gate(s, me.id, nowMs, o.origin);
    const mine = mineIn(s, me.id);
    const k = mine.findIndex((x) => x.id === id);
    if (k < 0) throw new EvidenceProblem(NOT_YOURS, 404);
    mine.splice(k, 1);
    if (!mine.length) delete s.evidence![me.id];
    dropPub(s, me.id, String(id));
    return { ok: true as const, me: me.id };
  });
  return forgetRead(gone, String(id));
}

/* ---------- a draft from a seat they held ---------- */

const cellText = (c: Cell | undefined) => (c?.s === "value" ? String((c as { v: unknown }).v ?? "").trim() : "");

/**
 * A draft case from a seat the member held ("yours" on their table): the company's size, revenue,
 * industry and motion, the role, function, dates, hours and why they hired, filled from the seat.
 * The same seat twice gives the draft already made. Close.
 */
export async function draftFromSeat(token: string | null, seatId: unknown, o: { origin?: string } = {}, nowMs = Date.now()): Promise<CaseView> {
  const pub = typeof seatId === "string" ? seatId : "";
  const [seed, s0] = await Promise.all([loadSeed(), loadState()]);
  const me0 = meOf(seed, s0, token);
  gate(s0, me0.id, nowMs, o.origin);
  const engId = pub ? mapsOf(T.graph(seed, s0)).seats.get(pub) : undefined;
  if (!engId) throw new EvidenceProblem(SEAT_NOT_YOURS, 404);
  const had = mineIn(s0, me0.id).find((x) => x.seatId === engId);
  if (had) return caseView(had, true);
  // The seat as the member's own table shows it: only a seat that is theirs.
  const patch = await viewPatch(token, [pub], { asMember: true });
  const co = patch?.companies?.find((x) => x.engagements.some((e) => e.id === pub));
  const e = co?.engagements.find((x) => x.id === pub);
  if (!co || !e?.yours) throw new EvidenceProblem(SEAT_NOT_YOURS, 404);
  const companyId = T.graph(seed, s0).engagements.get(engId)?.companyId;
  const facts = companyId ? companyFactsIn(seed, s0, companyId) : null;
  const pick = (k: string) => cellText(e.cells[k]);
  const ind = cellText(co.cells.industry) || facts?.industry || "";
  const size = cellText(co.cells.employees) || pick("employees") || facts?.size || "";
  const rev = cellText(co.cells.revenue) || pick("revenue") || facts?.revenue || "";
  const motion = cellText(co.cells.motion) || facts?.motion || "";
  const reason = pick("reason");
  const why = pick("whyNow");
  const founder = reason === FOUNDER_REASON || why.split(/,\s*/).includes(FOUNDER_WHY);
  const caseMotion = founder ? "Founder-led" : caseMotionOf(motion);
  const role = pick("role");
  const fn = pick("function");
  const start = /^\d{4}(-\d{2})?$/.test(pick("start")) ? pick("start") : "";
  const endRaw = pick("end");
  const end = /^ongoing$/i.test(endRaw) ? "Ongoing" : /^\d{4}(-\d{2})?$/.test(endRaw) ? endRaw : pick("status") === "Active" ? "Ongoing" : "";
  const hours = /^\d{1,2}(\.\d)?$/.test(pick("hours")) ? pick("hours") : "";
  const name = co.hidden ? "" : co.name;
  const site = cellText(co.cells.website);
  return T.mutate((s, seedNow) => {
    const me = meOf(seedNow, s, token);
    gate(s, me.id, nowMs, o.origin);
    const mine = (allOf(s)[me.id] ??= []);
    const again = mine.find((x) => x.seatId === engId);
    if (again) return caseView(again, true);
    if (mine.length >= L.cases) throw new EvidenceProblem(FULL, 409);
    const c = blank(newId(), now(nowMs));
    Object.assign(c, {
      seatId: engId,
      ...(companyId ? { companyId } : {}),
      ...(name ? { clientName: name } : {}),
      ...(site ? { clientSite: site } : {}),
      role,
      fn: FUNCTIONS.includes(fn) ? fn : "",
      start,
      end,
      hours,
      industry: toStandard("industry", ind) ?? "",
      size: toStandard("employees", size) ?? "",
      revenue: toStandard("revenue", rev) ?? "",
      motion: caseMotion,
      problems: reason ? [reason] : [],
    });
    c.clientLabel = clientLabelOf(c);
    c.title = draftTitle(role, datesOf(start, end));
    // The first answer, seeded from why they hired, as the mockup's builder does; the member changes it.
    if (reason) c.answers.problem = `They brought me in to ${reason.charAt(0).toLowerCase()}${reason.slice(1)}.`;
    c.text = caseText(c);
    mine.push(c);
    // Its own member's page asked: the client's name shows to them.
    return caseView(c, true);
  });
}

/* ---------- matching ---------- */

/** "Same" needs two facts that match for this member (RN_NEED, lib/evidence/match.ts `strict`). */
const strictFor = (seed: Seed, s: State, memberId: string): boolean => !!needEnv() && needFor(seed, s, T.memberIndex(seed, s).byId.get(memberId) ?? null);

/** The member's cases that may go out: ready, and checked when their agent saved them. */
const readyOf = (s: State, memberId: string) => mineIn(s, memberId).filter(usable);

/** Ranked cases for one company (internal id), on a state in hand. Null when the company isn't on file. */
export function matchIn(seed: Seed, s: State, memberId: string, companyId: string): MatchView | null {
  const facts = companyFactsIn(seed, s, companyId);
  if (!facts) return null;
  const all = mineIn(s, memberId);
  const ready = all.filter(usable).map((c) => forCaller(seed, s, c));
  return { companyId: T.pubId(companyId), cases: rankCases(ready, facts, strictFor(seed, s, memberId)).map((r) => ({ ...r, title: safeText(ready.find((c) => c.id === r.caseId)!, r.title) })), skipped: all.length - ready.length };
}

/** The closest ready case for each company (public ids), for a list's column. A company not on file is null. */
export function matchRowsIn(seed: Seed, s: State, memberId: string, pubs: string[]): MatchRows {
  const ready = readyOf(s, memberId);
  const out: MatchRows = {};
  const strict = strictFor(seed, s, memberId);
  for (const pub of pubs.slice(0, L.matchRows)) {
    const id = companyIdOf(seed, s, pub);
    const facts = id ? companyFactsIn(seed, s, id) : null;
    const top = facts && ready.length ? rankCases(ready, facts, strict)[0] : null;
    const c = top ? ready.find((x) => x.id === top.caseId)! : null;
    const first = c?.outcomes[0];
    out[pub] = top && c ? { caseId: top.caseId, title: safeText(c, top.title), label: top.label, same: top.same, diff: top.diff, ...(first ? { outcome: outcomeLine({ ...first, k: safeText(c, first.k) }) } : {}) } : null;
  }
  return out;
}

/** match: one company ({ companyId }) or a list's rows ({ companyIds }), by public id. Close; never costs a credit. */
export async function matchEvidence(token: string | null, a: { companyId?: unknown; companyIds?: unknown }, o: { origin?: string } = {}, nowMs = Date.now()): Promise<MatchView | { rows: MatchRows }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  gate(s, me.id, nowMs, o.origin);
  // Every company and seat on file, made in steps where nobody has asked for them since the last change (lib/table.ts prepare).
  await T.prepare(seed, s);
  if (Array.isArray(a.companyIds)) return { rows: matchRowsIn(seed, s, me.id, a.companyIds.filter((x): x is string => typeof x === "string")) };
  const id = companyIdOf(seed, s, a.companyId);
  const m = id ? matchIn(seed, s, me.id, id) : null;
  if (!m) throw new EvidenceProblem("That company isn't on Merlin.", 404);
  return m;
}

/* ---------- the Proof part, and the card ---------- */

/**
 * The closest one or two ready cases for a company (internal id), as they go into a proposal's
 * Proof part: hidden-client-safe. Without a company, the newest ready ones. A Different case is
 * never offered for a company. Empty without Close. Call it on the committed state (loadState()),
 * not a draft inside mutate: it reads the table's graph, which is built once for the committed state.
 */
export function proofIn(seed: Seed, s: State, memberId: string, companyId: string | null | undefined, n = 2, nowMs = Date.now()): ProofItem[] {
  if (!T.closeNow(s, memberId, nowMs)) return [];
  const ready = readyOf(s, memberId);
  if (!ready.length) return [];
  const facts = companyId ? companyFactsIn(seed, s, companyId) : null;
  if (!facts) return [...ready].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, n).map((c) => proofItem(seed, s, c));
  return rankCases(ready, facts, strictFor(seed, s, memberId))
    .filter((r) => r.label !== "Different")
    .slice(0, n)
    .map((r) => proofItem(seed, s, ready.find((c) => c.id === r.caseId)!, { label: r.label, same: r.same, diff: r.diff }));
}

/** Note that these cases went into one of the member's proposals (call it inside mutate, with the proposal checked as theirs). */
export function markUsedIn(s: State, memberId: string, caseIds: string[], proposalId: string): void {
  for (const c of mineIn(s, memberId))
    if (caseIds.includes(c.id) && !c.usedIn.includes(proposalId)) {
      c.usedIn.push(proposalId);
      if (c.usedIn.length > L.usedIn) c.usedIn.splice(0, c.usedIn.length - L.usedIn);
    }
}
/**
 * These of the member's cases as they go into a proposal's Proof part (the member's pick: Swap
 * case, Use in a proposal), in the order asked. Throws NOT_YOURS for one that isn't theirs and
 * ONLY_READY for a draft. Hidden-client-safe.
 */
export function readyItemsIn(seed: Seed, s: State, memberId: string, ids: string[]): ProofItem[] {
  const cases = ids.map((id) => mineIn(s, memberId).find((c) => c.id === id));
  if (cases.some((c) => !c)) throw new EvidenceProblem(NOT_YOURS, 404);
  if (cases.some((c) => !caseReady(c!))) throw new EvidenceProblem(ONLY_READY);
  if (cases.some((c) => c!.review)) throw new EvidenceProblem(IN_REVIEW);
  return cases.map((c) => proofItem(seed, s, c!));
}
/** Every ready case of the member's as it would go into Proof, newest first (no company to match). Hidden-client-safe. */
export const readyAllIn = (seed: Seed, s: State, memberId: string): ProofItem[] => [...readyOf(s, memberId)].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).map((c) => proofItem(seed, s, c));

/** A proposal deleted: it leaves the cases' Used in. */
export function forgetProposalIn(s: State, memberId: string, proposalId: string): void {
  for (const c of mineIn(s, memberId)) c.usedIn = c.usedIn.filter((x) => x !== proposalId);
}

/**
 * toProof: the cases for a proposal's Proof part. caseIds: these (ready ones only); else the
 * closest one or two for companyId (public id). proposalId: one of theirs, and the cases are noted
 * as used in it. Close.
 */
export async function toProof(token: string | null, a: { companyId?: unknown; caseIds?: unknown; proposalId?: unknown }, o: { origin?: string } = {}, nowMs = Date.now()): Promise<{ items: ProofItem[] }> {
  // Read on the committed state (the table's graph is built once there), then only the note of use is written.
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  gate(s, me.id, nowMs, o.origin);
  let items: ProofItem[];
  if (Array.isArray(a.caseIds)) {
    items = readyItemsIn(seed, s, me.id, a.caseIds.filter((x): x is string => typeof x === "string").slice(0, 6));
  } else {
    const id = a.companyId == null || a.companyId === "" ? null : companyIdOf(seed, s, a.companyId);
    if (a.companyId && !id) throw new EvidenceProblem("That company isn't on Merlin.", 404);
    items = proofIn(seed, s, me.id, id, 2, nowMs);
  }
  const proposalId = typeof a.proposalId === "string" ? a.proposalId : "";
  if (proposalId)
    await T.mutate((st, sd) => {
      const meNow = meOf(sd, st, token);
      if (!(st.proposals ?? []).some((p) => p.id === proposalId && p.memberId === meNow.id)) throw new EvidenceProblem("That proposal isn't one of yours.", 404);
      markUsedIn(st, meNow.id, items.map((x) => x.caseId), proposalId);
    });
  return { items };
}

/** The cases a member shows on their Fractionals card: ready, switched on, Close. Hidden-client-safe. Anyone may read these. */
export function cardIn(seed: Seed, s: State, memberId: string, nowMs = Date.now()): ProofItem[] {
  if (!T.closeNow(s, memberId, nowMs)) return [];
  return readyOf(s, memberId)
    .filter((c) => c.showOnCard)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    .slice(0, 6)
    .map((c) => proofItem(seed, s, c));
}

/** card: show one case on the member's card or take it off; the card as others will read it. Close. */
export async function setCard(token: string | null, id: unknown, on: unknown, o: { origin?: string } = {}, nowMs = Date.now()): Promise<{ card: ProofItem[] }> {
  const memberId = await T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    gate(s, me.id, nowMs, o.origin);
    if (id !== undefined) {
      const c = mineIn(s, me.id).find((x) => x.id === id);
      if (!c) throw new EvidenceProblem(NOT_YOURS, 404);
      if (on === true && !caseReady(c)) throw new EvidenceProblem(ONLY_READY);
      if (on === true && c.review) throw new EvidenceProblem(IN_REVIEW);
      c.showOnCard = on === true;
      c.updatedAt = now(nowMs);
    }
    return me.id;
  });
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  return { card: cardIn(seed, s, memberId, nowMs) };
}

/* ---------- writing with Merlin ---------- */

const writing = new Set<string>();

/** They agree that their answers (and anything they paste) go to Merlin to write a case. */
export async function agreeToCaseAi(token: string | null, nowMs = Date.now()): Promise<{ ok: true }> {
  await T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    if (!saysWho(s.evidenceAi?.[me.id])) (s.evidenceAi ??= {})[me.id] = yesNow(nowMs);
  });
  return { ok: true };
}

/**
 * write: Merlin writes the case from its answers, and from a results email or notes the
 * member pastes (used for this request only, never kept). Only with the switch on, on Close,
 * after they agreed, and while their AI usage lasts. Every number it writes must be one they
 * typed or pasted: an answer or a text with any other number keeps the template's words.
 */
export async function writeCase(token: string | null, id: unknown, a: { paste?: unknown; agree?: unknown }, o: { origin?: string } = {}, nowMs = Date.now()): Promise<{ case: CaseView; kept: string[] }> {
  if (!aiConfigured()) throw new EvidenceProblem(AI_OFF_CASE, 409);
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  gate(s, me.id, nowMs, o.origin);
  const c0 = mineIn(s, me.id).find((x) => x.id === id);
  if (!c0) throw new EvidenceProblem(NOT_YOURS, 404);
  if (!saysWho(s.evidenceAi?.[me.id])) {
    if (!saidYes("evidence", a.agree)) throw new EvidenceProblem(askWords(`${AI_CONSENT_CASE} Tick the box to agree, then try again.`, a.agree), 428);
    await agreeToCaseAi(token, nowMs);
  }
  const budget = budgetOf(s, me.id, nowMs);
  if (!budget.open) throw new EvidenceProblem(usedUpWords(nowMs, budget.trial), 402, AI_PACK_LINK);
  // Read here and dropped when this returns. Never logged or kept.
  const paste = cleanAnswer(a.paste, 20_000);
  if (!paste && !c0.answers.problem && !c0.answers.did && !c0.answers.numbers) throw new EvidenceProblem("Answer a question first or paste a results email or your notes.");
  if (writing.has(me.id)) throw new EvidenceProblem(AI_BUSY_CASE, 409);
  writing.add(me.id);
  try {
    const dates = datesOf(c0.start, c0.end);
    let r;
    try {
      // A hidden client's name never goes out: the answers go scrubbed of it, as they read anywhere else.
      r = await writeWithAi({ client: whoOf(c0), role: c0.role, dates, answers: { problem: safeText(c0, c0.answers.problem), did: safeText(c0, c0.answers.did), numbers: safeText(c0, c0.answers.numbers) }, paste: paste ? safeText(c0, paste) : undefined });
    } catch (e) {
      if (e instanceof AiCaseProblem) throw new EvidenceProblem(e.message, e.status);
      throw e;
    }
    const sources = [c0.answers.problem, c0.answers.did, c0.answers.numbers, paste, c0.clientLabel, dates, c0.hours, c0.role];
    const kept: string[] = [];
    return await T.mutate((st, sd) => {
      const meNow = meOf(sd, st, token);
      const c = mineIn(st, meNow.id).find((x) => x.id === id);
      if (!c) throw new EvidenceProblem(NOT_YOURS, 404);
      const answers: CaseAnswers = { ...c.answers };
      for (const k of ["problem", "did", "numbers"] as const) {
        const v = cleanAnswer(r.out[k]);
        if (!v) continue;
        if (numbersOk(v, sources)) answers[k] = safeText(c, v, "", false);
        else kept.push(k);
      }
      const work = structuredClone(c);
      applyPatch(work, { answers }, now(nowMs));
      const text = cleanAnswer(r.out.text, L.text);
      if (text && numbersOk(text, sources) && work.textBy !== "member") {
        work.text = safeText(work, text, "", false);
        work.textBy = "merlin";
      } else if (text) kept.push("text");
      const title = line(r.out.title, L.title);
      if (title && numbersOk(title, sources) && work.title === draftTitle(work.role, datesOf(work.start, work.end))) work.title = safeText(work, title, "", false);
      Object.assign(c, work);
      // Saved: now it costs what the API says it used.
      chargeIn(st, meNow.id, nowMs, r.usage);
      return { case: caseView(c), kept };
    });
  } finally {
    writing.delete(me.id);
  }
}

/* ---------- helpers for the rest of Merlin, by member id ---------- */

/** A member's cases (their own page's view, client hidden unless named), on a state in hand. */
export const casesIn = (s: State, memberId: string): CaseView[] => mineIn(s, memberId).map((c) => caseView(c));

/** A member's cases, client hidden unless named. */
export async function listCases(memberId: string): Promise<CaseView[]> {
  return casesIn(await loadState(), memberId);
}
/**
 * A member's ready cases ranked for one company (public or internal id): the MatchView, with the
 * closest case's label and words on top (caseId absent when every case reads Different) and
 * `ranked`, every ready case closest first. Null without Close or for a company not on file.
 */
export function matchCompanyIn(seed: Seed, s: State, memberId: string, companyId: string, nowMs = Date.now()): EvidenceMatch | null {
  if (!T.closeNow(s, memberId, nowMs)) return null;
  const id = T.graph(seed, s).companies.has(companyId) ? companyId : companyIdOf(seed, s, companyId);
  const m = id ? matchIn(seed, s, memberId, id) : null;
  if (!m) return null;
  const top = m.cases.find((c) => c.closest);
  return { ...m, label: top?.label ?? "Different", same: top ? [...top.same] : [], diff: top ? [...top.diff] : [], ...(top ? { caseId: top.caseId } : {}), ranked: m.cases };
}
export async function matchCompany(memberId: string, companyId: string, nowMs = Date.now()): Promise<EvidenceMatch | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  return matchCompanyIn(seed, s, memberId, companyId, nowMs);
}
/** The closest one or two ready cases for a company (public or internal id), hidden-client-safe. Empty without Close. */
export async function proofFor(memberId: string, companyId: string | null, nowMs = Date.now()): Promise<ProofItem[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const id = companyId && T.graph(seed, s).companies.has(companyId) ? companyId : companyIdOf(seed, s, companyId);
  return proofIn(seed, s, memberId, id, 2, nowMs);
}
/** The member's card's cases, as any reader may see them. */
export async function cardFor(memberId: string, nowMs = Date.now()): Promise<ProofItem[]> {
  return cardIn(await loadSeed(), await loadState(), memberId, nowMs);
}
/** Tags the "What did you do?" answer names (Merlin's rules, no AI). */
export const tagsFor = (text: string) => suggestTags(text);

/** For tests. */
export const evidenceInternals = { companyFactsIn, scoreCase, mapsOf };

/** For lib/evidence/fromRn.ts, which writes cases by the same rules. */
export const caseParts = { allOf, applyPatch, blank, gate, meOf, newId, seatFor, seatRecordsIn };
