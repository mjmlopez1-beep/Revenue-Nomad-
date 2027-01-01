/**
 * Your pipeline, the server's half (lib/pipeline.ts has the rules and the words): what Merlin sees
 * for one member, moving their entries by it, the view the app gets (GET /api/table?pipeline=1),
 * the "pipeline.*" actions, and the hooks other parts call: the morning email (dueFollowUpsFor),
 * the proposal builder (recordPipelineEvent), and a sync of the member's Google account
 * (detectNow).
 *
 * What it reads to move an entry, and nothing else: what Your network already keeps per company
 * (State.network[memberId]: the times of the latest email out and in and the first one out, from
 * Gmail's From, To and Date headers; the days of the last and next meeting with someone there, from
 * calendar attendees), the member's own conversations on Merlin (who wrote last, and when: never
 * the text), and their own seats. Never a subject, a message's text, a meeting title or an
 * attendee list: Merlin never fetches them.
 *
 * Every entry is the member's own: an action finds it in their own pipeline or refuses, and the
 * view never carries another member's entry, note or contact. An intro another member asked of
 * this member shows them who asked and the company (as they themselves see it), and nothing else.
 */
import { firstOrFormer, isReferredLine, keptWithoutName } from "./formerName";
import { randomBytes } from "crypto";
import { ActionError, home4For, loadSeed, loadState, memberByToken, normName, pipeStartFor, tableInternals as T, usedMoney, zoneOf, type Member, type Seed, type State } from "./table";
import { isLooking } from "./look";
import { everyones, ownerRules } from "./ownerFirst";
import * as P from "./pipeline";
import { begunKey, keepBegun, passed, startOf } from "./pipeStart";
import { callOf, dayNear, monthLong, moreFacts, onDay, timeWords, waitsOnMember, type NextFacts } from "./dealNext";
import { tidy, type DealMore } from "./dealMore";
import { monthOf } from "./money";
import { dropDeal, noteTakenBack, tieDeal } from "./moneyWins";
import { putCompany } from "./companyFix";
import { localDay, localMinutes } from "./localDay";
import type { AskAnswer } from "./company/record";
import type { Action, ActionResult } from "./tableTypes";
import type { StoredProposal } from "./proposals/types";
import type { StoredDocument } from "./documents/types";
import { networkOn } from "./google/types";
import type { MemberPaths } from "./paths/types";
import { gmailTester } from "./google/config";
import { withCommas } from "./withCommas";
import { NOT_TAKING } from "./messages";
import { pushInbox } from "./inbox";
import { gated, type PlanRecord } from "./plan";
import { callName, firstReplyOn } from "./firstReplyWords";
import { planTrial } from "./firstReplyServer";
import { waitKey } from "./home3";
import { otherWrote } from "./paths/wrote";

const SIGNED_OUT = "You're signed out. Sign in again to see your pipeline.";
const GONE = "That isn't in your pipeline anymore.";
const UNKNOWN = "That isn't something Merlin can do yet. Reload the page and try again.";
const newId = () => `pl${randomBytes(8).toString("hex")}`;

/* ---------- what Merlin sees ---------- */

/**
 * Merlin moves a deal from the member's Gmail by itself on Pro and the trial only (owner, Dec 16, 2026). On Free (billing
 * live) the pipeline is free and full, moved by hand, by replies on Merlin and by the calendar; Gmail's headers move
 * nothing, and the page says so where it applies (GMAIL_PRO_LINE). Billing off: as before, for everyone.
 */
export const gmailOnPlan = (s: State, me: Pick<Member, "id">, nowMs = Date.now()) => !gated(s.billing?.members?.[me.id] as PlanRecord | undefined, nowMs);
/** Free, where Gmail would move a deal: said at the moment it applies, never a silent stop. */
export const GMAIL_PRO_LINE = P.GMAIL_PRO_LINE;

/** The member's crystal ball companies (internal ids), where a new email out may open an entry by itself. */
const crystalOf = (seed: Seed, s: State, me: Member, nowMs: number): Promise<Set<string>> => everyones(() => crystalFor(seed, s, me, nowMs));
async function crystalFor(seed: Seed, s: State, me: Member, nowMs: number): Promise<Set<string>> {
  try {
    const radar = await import("./radar");
    await radar.warmCrystal(seed, s, me, nowMs);
    return radar.crystalCompanyIds(seed, s, me, nowMs, { decide: true });
  } catch {
    return new Set();
  }
}

/**
 * What Merlin can see per company for this member (lib/pipeline.ts CompanySignals): Your network's
 * Gmail times and calendar days, and their own seats at the companies in their pipeline.
 */
export function signalsFor(seed: Seed, s: State, me: Member): Map<string, P.CompanySignals> {
  const out = new Map<string, P.CompanySignals>();
  const n = s.network?.[me.id];
  // Free: Gmail's headers move nothing by themselves (gmailOnPlan). The calendar and the member's own seats still do.
  const gm = gmailOnPlan(s, me) ? n?.gm : undefined;
  const one = (id: string) => {
    let x = out.get(id);
    if (!x) out.set(id, (x = {}));
    return x;
  };
  for (const [id, c] of Object.entries(gm?.companies ?? {})) {
    const x = one(id);
    if (c.outAt) x.outAt = c.outAt;
    if (c.inAt) x.inAt = c.inAt;
    if (c.outFirstAt) x.outFirstAt = c.outFirstAt;
    if (c.first) x.firstDay = c.first;
    const p = c.people.find((q) => (q.sent ?? 0) > 0);
    if (p && (p.name || p.title)) x.person = { ...(p.name ? { name: p.name } : {}), ...(p.title ? { title: p.title } : {}) };
  }
  for (const [id, c] of Object.entries(n?.cal?.companies ?? {})) {
    const x = one(id);
    if (c.last) x.metDay = c.last;
    if (c.next) x.nextDay = c.next;
  }
  // Their own seats at the companies in their pipeline: a new one is a win.
  const at = new Set((s.pipeline?.[me.id]?.entries ?? []).map((e) => e.companyId));
  if (at.size) {
    const g = T.graph(seed, s);
    const idx = T.memberIndex(seed, s);
    // When each seat came onto Merlin: added by a member or the scan (State.engagements[].at), else the seed's stamp. A seed seat without one was there before.
    const addedAt = new Map<string, string>();
    for (const e of seed.engagements) if (at.has(e.companyId) && e.addedAt) addedAt.set(e.id, e.addedAt);
    for (const e of s.engagements) if (at.has(e.companyId) && e.at) addedAt.set(e.id, e.at);
    for (const e of g.engagements.values()) {
      if (!at.has(e.companyId)) continue;
      if (T.seatHolder(s, idx, e.id, T.valueOf(e, s, "operator"))?.id !== me.id) continue;
      const x = one(e.companyId);
      (x.seats ??= []).push(e.id);
      (x.seatFacts ??= {})[e.id] = { start: T.live(e, s, "start"), addedAt: addedAt.get(e.id) ?? null, type: T.live(e, s, "type") };
    }
    for (const id of at) if (!out.get(id)?.seats) one(id).seats = [];
  }
  return out;
}

/** Conversation id -> the latest message from the other side (ISO), for the member's conversations. Never the text. */
function repliesFor(s: State, meId: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const c of s.conversations ?? []) {
    if (c.a !== meId && c.b !== meId) continue;
    for (const m of c.messages) if (m.by !== meId && (!out.has(c.id) || m.at > out.get(c.id)!)) out.set(c.id, m.at);
  }
  return out;
}

/** "member id|company id" -> the latest message from that member in a conversation about that company: an introducer writing back. Never the text. */
function peersFor(s: State, meId: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const c of s.conversations ?? []) {
    if ((c.a !== meId && c.b !== meId) || !c.about?.companyId) continue;
    const k = `${c.a === meId ? c.b : c.a}|${c.about.companyId}`;
    for (const m of c.messages) if (m.by !== meId && m.at > (out.get(k) ?? "")) out.set(k, m.at);
  }
  return out;
}

/** Whether an email out can open an entry by itself for this member: the only thing here that reads their Crystal Ball. */
const mailOpens = (s: State, me: Member): boolean => ((n) => !!n?.gmail && !!n.gm && gmailOnPlan(s, me))(s.network?.[me.id]);
/** Companies a new email out may open an entry at: their Crystal Ball, with Gmail connected, and not one they set aside. */
function newAtFor(s: State, me: Member, crystal: Set<string>): Set<string> | undefined {
  if (!mailOpens(s, me)) return undefined;
  const n = s.network![me.id];
  const aside = new Set([...Object.keys(n.notRel ?? {}), ...Object.keys(n.auto ?? {})]);
  return new Set([...crystal].filter((id) => !aside.has(id)));
}

/** The member's Gmail is connected and reading (headers only): a reply by email would be seen. */
function gmailSees(s: State, me: Member): boolean {
  const n = s.network?.[me.id];
  return networkOn() && !!n?.gmail && n.gmail.status !== "reconnect" && !!n.gm && gmailOnPlan(s, me);
}

/** What detection reads for a member, from the committed state (its graph is built once and shared), on the member's own day. */
function seeFor(seed: Seed, s: State, me: Member, crystal: Set<string>, nowMs: number): P.DetectInput {
  return { signals: signalsFor(seed, s, me), replies: repliesFor(s, me.id), peers: peersFor(s, me.id), newAt: newAtFor(s, me, crystal), newId, gmail: gmailSees(s, me), today: localDay(nowMs, zoneOf(s, me.id)), ...(P.pipe2On() ? { meets: true } : {}) };
}

/** Move one member's pipeline in `s` by what Merlin sees (`see`). Returns how many entries changed. */
function detectIn(s: State, memberId: string, see: P.DetectInput, nowMs: number): number {
  const had = s.pipeline?.[memberId];
  if (!had && !see.newAt?.size) return 0;
  const log = had ?? P.emptyPipeline();
  const was = new Map(log.entries.map((e) => [e.id, e.stage]));
  const said = new Set(log.intros.filter((i) => i.repliedAt).map((i) => i.id));
  const n = P.detectAll(log, see, nowMs);
  // The bell (lib/inbox.ts dealLines): they wrote back, a meeting is on the calendar, or an introducer answered. The deal
  // alone is kept, never a name or a company; a reply on Merlin is already in Messages and its own bell line.
  const at = new Date(nowMs).toISOString();
  const news: Parameters<typeof pushInbox>[2] = [];
  for (const e of log.entries) {
    if (was.get(e.id) === e.stage || (e.stage !== "replied" && e.stage !== "meeting") || !["gmail", "calendar"].includes(e.via[e.stage] ?? "")) continue;
    news.push({ id: `${e.stage}:${e.id}:${e.dates[e.stage] ?? at}`, at, kind: e.stage === "replied" ? "reply" : "meeting", line: e.stage === "replied" ? "Someone wrote back about a deal" : "A meeting about a deal is on your calendar", href: "/?p=pipeline", deal: e.id });
  }
  for (const i of log.intros) if (i.repliedAt && !said.has(i.id) && i.entryId) news.push({ id: `answer:${i.id}`, at, kind: "answer", line: "Someone you asked for an intro answered", href: "/?p=pipeline", deal: i.entryId });
  if (news.length) pushInbox(s, memberId, news);
  if (n && !had) (s.pipeline ??= {})[memberId] = log;
  return n;
}

/**
 * Bring a member's pipeline up to date with what Merlin sees, writing only when something moved
 * (a dry run on a copy of their pipeline first). After a sync of their Google account, and before
 * their pipeline is shown. `after`: run on their pipeline in the same change, when something moved. An
 * admin who is looking as a member changes nothing (lib/look.ts): their own view brings it up to date.
 */
export async function detectNow(memberId: string, nowMs = Date.now(), after?: (log: P.PipelineLog) => void): Promise<number> {
  if (isLooking(memberId)) return 0;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = T.memberIndex(seed, s).byId.get(memberId);
  if (!me) return 0;
  return ownerRules(me, () => detectFor(seed, s, me, nowMs, after));
}
async function detectFor(seed: Seed, s: State, me: Member, nowMs: number, after?: (log: P.PipelineLog) => void): Promise<number> {
  const memberId = me.id;
  // Their Crystal Ball (a tenth of a second or more of the thread after any change) only where it is read.
  const see = seeFor(seed, s, me, mailOpens(s, me) ? await crystalOf(seed, s, me, nowMs) : new Set(), nowMs);
  const copy = { pipeline: s.pipeline?.[memberId] ? { [memberId]: structuredClone(s.pipeline[memberId]) } : {} } as State;
  if (!detectIn(copy, memberId, see, nowMs)) return 0;
  return T.mutate((d) => {
    const n = detectIn(d, memberId, see, nowMs);
    const log = d.pipeline?.[memberId];
    if (n && log) after?.(log);
    return n;
  });
}

/**
 * What Merlin saw because a tap moved a deal (a booked call's day, the stage it went on to in the same breath) goes back
 * with that tap: its Undo copy is made again, from the deal as it was before. A tap that moved nothing keeps the copy it made, so
 * a reply Merlin found by itself meanwhile stays. `before`: P.beforeTap of each deal the tap touched. `tap`: when it was.
 */
function undoSeenToo(log: P.PipelineLog, before: ReadonlyMap<string, string>, tap: string, nowMs: number): void {
  for (const e of log.entries) {
    const u = e.markUndo;
    if (!u?.post || P.undoAtOf(u) !== tap) continue;
    // The tap made this deal: where it stands now is as the tap left it.
    if (u.prev === null) {
      u.post = JSON.stringify({ stage: e.stage });
      continue;
    }
    const was = before.get(e.id);
    if (!was || !("stage" in (JSON.parse(u.post) as object))) continue;
    const beside = { ...(u.move ? { move: true as const } : {}), ...(u.mark ? { mark: true as const } : {}), ...(u.introId ? { introId: u.introId } : {}), ...(u.off ? { off: u.off } : {}), ...(u.intro ? { intro: u.intro, introTo: u.introTo } : {}), ...(u.opened ? { opened: u.opened } : {}) };
    P.keepUndo(e, was, nowMs);
    Object.assign(e.markUndo!, beside);
  }
}

/* ---------- the view ---------- */

function nameFor(seed: Seed, s: State, me: Member) {
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  return (companyId: string | null): string | null => {
    if (!companyId) return null;
    const c = g.companies.get(companyId);
    if (!c) return null;
    return T.identityHidden(g, s, idx, tracks, me, companyId) ? null : c.name;
  };
}

/**
 * The notes opened from "Your first reply" and not settled yet, each with its company as the member sees it. One they set aside since
 * is not asked about, and someone who asked to be removed is asked about by role.
 */
export function openedFor(seed: Seed, s: State, me: Member, nowMs: number) {
  const nameOf = nameFor(seed, s, me);
  const aside = s.moves?.[me.id]?.snoozed ?? {};
  const log = s.pipeline?.[me.id];
  const who = (o: P.OpenedNote): P.PipelineTo => {
    // A name from their Google goes with it, whichever release disconnected it.
    const google = s.network?.[me.id];
    const name = o.to.memberId ? T.memberNameById(seed, s, o.to.memberId, me.id) : o.to.google && !google?.google && !google?.gmail ? undefined : o.to.name;
    return { ...o.to, name: name && !T.removedAt(s, o.companyId, name) ? name : undefined };
  };
  return (log?.opened ?? [])
    .filter((o) => P.openedLives(log!, o, nowMs) && !(Date.parse(aside[o.companyId] ?? "") > nowMs))
    .map(({ companyId, ...o }) => ({ ...o, to: who({ companyId, ...o }), co: { id: T.pubId(companyId), name: nameOf(companyId), locked: nameOf(companyId) === null } }));
}
/** Notes nothing can ask about anymore are forgotten, for every member and with the switch off too (lib/jobs.ts). Writes only when there is one. Returns how many went. */
export async function sweepOpened(nowMs = Date.now()): Promise<number> {
  const past = (s: State) => Object.values(s.pipeline ?? {}).flatMap((log) => (log.opened ?? []).filter((o) => !P.openedLives(log, o, nowMs)));
  if (!past(await loadState()).length) return 0;
  return T.mutate((s) => {
    const n = past(s).length;
    for (const log of Object.values(s.pipeline ?? {})) if (log.opened) log.opened = log.opened.filter((o) => P.openedLives(log, o, nowMs));
    return n;
  });
}
/** Merlin knows this name from the member's Google account alone: it is in no file of theirs. */
function onlyInGoogle(s: State & { paths?: Record<string, MemberPaths> }, meId: string, name: string): boolean {
  const key = normName(name);
  const n = s.network?.[meId];
  const own = s.paths?.[meId];
  if (own?.linkedin?.rows.some((r) => normName(`${r.f} ${r.l}`) === key) || own?.csv?.rows.some((r) => normName(r.n) === key)) return false;
  return [n?.con, n?.cal, n?.gm].some((src) => [...Object.values(src?.companies ?? {}).flatMap((c) => c.people ?? []), ...(src?.loose ?? [])].some((p) => !!p.name && normName(p.name) === key));
}

/* ---------- the member's own proposals and contracts, by company ---------- */

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const firstName = (name: string | undefined | null) => firstOrFormer(name, "They");

/** One proposal as its deal shows it: the current send's state and what happened, newest first. Read from the stored proposal only. */
function proposalPaper(p: StoredProposal, nowMs: number): P.PaperRec {
  const x = [...p.sends].reverse().find((y) => y.version === p.version) ?? null;
  const log: P.PipelineNote[] = [];
  let state = "Draft";
  let tone: P.PaperRec["tone"] = "draft";
  if (!x) log.push({ at: p.createdAt, text: "Draft started" });
  for (const y of x ? p.sends.filter((z) => z.id === x.id || z.version <= x.version) : []) {
    log.push({ at: y.sentAt, text: `Sent to ${firstName(y.signer?.name)}${y.expiresAt ? `. The signing link ends ${P.shortDay(y.expiresAt)}` : ""}` });
    const views = y.events.filter((ev) => ev.kind === "viewed");
    if (views.length) log.push({ at: views[views.length - 1].at, text: `${firstName(y.signer?.name)} opened it ${views.length === 1 ? "once" : `${views.length} times`}` });
    if (y.signed) log.push({ at: y.signed.at, text: `Signed by ${y.signed.name || firstName(y.signer?.name)}` });
    if (y.member) log.push({ at: y.member.at, text: "You countersigned" });
    if (y.declined) log.push({ at: y.declined.at, text: "Declined" });
    if (y.voided) log.push({ at: y.voided.at, text: "Taken back" });
  }
  if (x) {
    const views = x.events.filter((ev) => ev.kind === "viewed").length;
    const who = firstName(x.signer?.name);
    if (x.signed) {
      const waiting = x.memberMode === "after" && !x.member;
      state = waiting ? `Your turn to sign, after ${who}` : "Signed by both";
      tone = waiting ? "you" : "done";
    } else if (x.declined) (state = "Declined"), (tone = "closed");
    else if (x.voided) (state = "Taken back"), (tone = "closed");
    else if (x.expiresAt && nowMs > Date.parse(x.expiresAt)) (state = "The link ended"), (tone = "closed");
    else (state = views ? `Opened ${views === 1 ? "once" : plural(views, "time")}` : "Sent, not opened yet"), (tone = "live");
  }
  log.sort((a, b) => b.at.localeCompare(a.at));
  const seen = x ? x.events.filter((ev) => ev.kind === "viewed") : [];
  const ev = { sentAt: x?.sentAt ?? null, openedAt: seen.length ? seen[seen.length - 1].at : null, opens: seen.length, signedAt: x?.signed?.at ?? null };
  return { kind: "proposal", id: p.id, title: p.title, state, tone, log: log.slice(0, 8), ...ev };
}

/** One contract (an uploaded document sent for signature) as its deal shows it. */
function contractPaper(d: StoredDocument, nowMs: number): P.PaperRec {
  const log: P.PipelineNote[] = [];
  const others = d.signers.filter((x) => !x.sender);
  const me = d.signers.find((x) => x.sender);
  if (d.sentAt) log.push({ at: d.sentAt, text: `Sent for signature to ${others.map((x) => firstName(x.name)).join(", ") || "the client"}` });
  else log.push({ at: d.createdAt, text: "Draft started" });
  for (const x of d.signers) {
    if (x.viewedAt && !x.sender) log.push({ at: x.viewedAt, text: `${firstName(x.name)} opened it` });
    if (x.signed) log.push({ at: x.signed.at, text: x.sender ? "You signed" : `Signed by ${x.signed.name || firstName(x.name)}` });
    if (x.declined) log.push({ at: x.declined.at, text: `${firstName(x.name)} declined` });
  }
  let state = "Draft";
  let tone: P.PaperRec["tone"] = "draft";
  if (d.completed) (state = "Signed by everyone"), (tone = "done");
  else if (d.voided) (state = "Taken back"), (tone = "closed");
  else if (d.signers.some((x) => x.declined)) (state = "Declined"), (tone = "closed");
  else if (d.sentAt && d.expiresAt && nowMs > Date.parse(d.expiresAt)) (state = "The link ended"), (tone = "closed");
  else if (d.sentAt) {
    const left = others.filter((x) => !x.signed);
    if (!left.length && me && !me.signed) (state = "Your turn to sign, after the client"), (tone = "you");
    else (state = left.length < others.length ? `Signed by ${others.length - left.length} of ${others.length}` : others.some((x) => x.viewedAt) ? "Opened" : "Sent, not opened yet"), (tone = "live");
  }
  log.sort((a, b) => b.at.localeCompare(a.at));
  const views = others.map((x) => x.viewedAt).filter((v): v is string => !!v).sort();
  // The client's signature: the last of the other signers', once they all signed.
  const signs = others.map((x) => x.signed?.at ?? null);
  const ev = { sentAt: d.sentAt ?? null, openedAt: views.length ? views[views.length - 1] : null, opens: views.length, signedAt: others.length && signs.every(Boolean) ? (signs as string[]).sort()[signs.length - 1] : null };
  return { kind: "contract", id: d.id, title: d.title, state, tone, log: log.slice(0, 8), ...ev };
}

/**
 * The member's own proposal or contract at each company in their pipeline (internal id): the one
 * most in play (waiting on them, then out with the client, then signed, then a draft, then closed),
 * the newest of those. Their own records only, never another member's.
 */
export function papersFor(s: State, memberId: string, nowMs: number): Map<string, P.PaperRec> {
  const out = new Map<string, { rec: P.PaperRec; at: string }>();
  const deals = s.pipeline?.[memberId]?.entries ?? [];
  const at = new Set(deals.flatMap((e) => (e.papersAt ? [e.companyId, e.papersAt] : [e.companyId])));
  if (!at.size) return new Map();
  const RANK: Record<P.PaperRec["tone"], number> = { you: 4, live: 3, done: 2, draft: 1, closed: 0 };
  const put = (companyId: string | null, rec: P.PaperRec, when: string) => {
    if (!companyId || !at.has(companyId)) return;
    const had = out.get(companyId);
    if (!had || RANK[rec.tone] > RANK[had.rec.tone] || (RANK[rec.tone] === RANK[had.rec.tone] && when > had.at)) out.set(companyId, { rec, at: when });
  };
  for (const p of s.proposals ?? []) if (p.memberId === memberId) put(p.companyId, proposalPaper(p, nowMs), p.updatedAt);
  for (const d of s.documents ?? []) if (d.memberId === memberId) put(d.companyId, contractPaper(d, nowMs), d.updatedAt);
  // A deal that moved to another company keeps the paper it was signed or sent with.
  for (const e of deals) if (e.papersAt && !out.has(e.companyId) && out.has(e.papersAt)) out.set(e.companyId, out.get(e.papersAt)!);
  return new Map([...out].map(([k, v]) => [k, v.rec]));
}

/* ---------- who answered an ask ---------- */

const introWhoOf = (seed: Seed, s: State, me: Member, i: P.IntroRecord) => (i.introducer.memberId ? T.memberNameById(seed, s, i.introducer.memberId, me.id) : i.introducer.name || (i.introducer.role ? `the ${i.introducer.role}` : "Someone you know"));
const nameKey = (n: string) => n.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Who wrote back, from the member's own conversations only: the conversation the ask was logged in, else the one with the
 * member of that very name (an ask sent from a note carries the name alone). A message is an answer, never read as a yes.
 */
export function askAnswers(seed: Seed, s: State, memberId: string, intros: readonly Pick<P.IntroRec, "id" | "side" | "status" | "askedAt" | "who" | "conversation">[]): Map<string, AskAnswer> {
  const out = new Map<string, AskAnswer>();
  const open = intros.filter((i) => i.side === "asked" && i.status === "asked");
  if (!open.length) return out;
  const idx = T.memberIndex(seed, s);
  const convs = (s.conversations ?? []).filter((c) => (c.a === memberId || c.b === memberId) && !(s.blocks?.[memberId] ?? []).includes(c.a === memberId ? c.b : c.a));
  for (const i of open) {
    let best: AskAnswer | null = null;
    for (const c of convs) {
      const other = c.a === memberId ? c.b : c.a;
      if (i.conversation ? c.id !== i.conversation : nameKey(idx.byId.get(other)?.name ?? "") !== nameKey(i.who)) continue;
      const said = c.messages.filter((m) => m.by === other && m.at > i.askedAt).pop();
      if (said && (!best || said.at > best.at)) best = { at: said.at, conversation: c.id, waiting: !c.messages.some((m) => m.by === memberId && m.at > said.at), ...(P.pipe2On() && (c.readAt[c.a === memberId ? "a" : "b"] ?? "") >= said.at ? { read: true as const } : {}) };
    }
    if (best) out.set(i.id, best);
  }
  return out;
}

/** An open ask's answer: when they last wrote back, the conversation, and whether the member has answered them since. */
type Answered = { at: string; conversation?: string; back: boolean };
/**
 * The answers to the member's open asks, by intro: read once here, so the deal, Intros, the company's page and the emails can
 * never tell a member two things. From their conversations, else as Merlin saw it come in. RN_PIPE2: done with, too, when they
 * said "Already did it" on the answer's own card (PipelineEntry.did), or marked a follow-up after opening it.
 */
function answersOf(seed: Seed, s: State, me: Member, log: P.PipelineLog): Map<string, Answered> {
  const out = new Map<string, Answered>();
  const open = log.intros.filter((i) => i.status === "asked");
  if (!open.length) return out;
  const said = askAnswers(seed, s, me.id, open.map((i) => ({ id: i.id, side: "asked" as const, status: i.status, askedAt: i.askedAt, who: introWhoOf(seed, s, me, i), ...(i.conversationId ? { conversation: i.conversationId } : {}) })));
  const byIntro = new Map(log.entries.filter((e) => e.introId).map((e) => [e.introId!, e]));
  for (const i of open) {
    const a = said.get(i.id);
    const at = a && !(i.repliedAt && i.repliedAt > a.at) ? a.at : i.repliedAt;
    if (!at) continue;
    const e = byIntro.get(i.id);
    const conversation = i.conversationId ?? a?.conversation;
    // Off, only the member's own message answers them. On, a follow-up marked says nothing about an answer that was never opened.
    const seen = (!a || !!a.read) && !!e && e.follow > 0 && e.lastOut > at;
    out.set(i.id, { at, ...(conversation ? { conversation } : {}), back: (!!a && !a.waiting) || (P.pipe2On() && (seen || e?.did === at)) });
  }
  return out;
}
/** The same on a row of the view. */
const answered = (i: P.IntroRecord, a: Answered | undefined): Pick<P.IntroRec, "repliedAt" | "back" | "conversation"> => ((at, c) => ({ ...(at ? { repliedAt: at } : {}), ...(a?.back ? { back: true as const } : {}), ...(c ? { conversation: c } : {}) }))(a?.at ?? i.repliedAt, a?.conversation ?? i.conversationId);

/** A follow-up due on an ask, with its answer as above. */
const askSaid = (f: P.FollowUpItem, a: Answered | undefined): P.FollowUpItem => (f.ask && a ? { ...f, ask: { at: f.ask.at, repliedAt: a.at, ...(a.back ? { back: true } : {}) } } : f);

/** RN_PIPE2: the member's own day and the minutes gone by on their clock, and the days of the last and next meeting at a company on their calendar. Null while the new Pipeline is off. */
function ownDays(s: State, me: Member, nowMs: number): { today: string; min: number; days: (companyId: string) => { booked?: string; met?: string } } | null {
  if (!P.pipe2On()) return null;
  const cal = s.network?.[me.id]?.cal?.companies ?? {};
  const zone = zoneOf(s, me.id);
  return { today: localDay(nowMs, zone), min: localMinutes(nowMs, zone), days: (id) => ((c) => P.meetDays(c ? { metDay: c.last, nextDay: c.next } : undefined))(cal[id]) };
}
/** RN_PIPE2: what the new Pipeline keeps on a deal, as the page reads it: only what this deal has. */
const moreOn = (e: P.PipelineEntry, days: { booked?: string; met?: string }): Partial<P.PipelineRec> => ({
  ...(e.once ? { once: e.once } : {}),
  ...(e.start ? { start: e.start } : {}),
  ...(e.months ? { months: e.months } : {}),
  ...(e.then ? { then: e.then } : {}),
  ...(e.more ? { more: e.more } : {}),
  ...(e.moved ? { moved: e.moved } : {}),
  ...(e.onTrack ? { onTrack: e.onTrack } : {}),
  ...(e.saidYes ? { saidYes: e.saidYes } : {}),
  ...(e.lostWhy ? { lostWhy: e.lostWhy } : {}),
  ...(e.backOn ? { backOn: e.backOn } : {}),
  ...(e.never ? { never: true as const } : {}),
  ...(e.remind ? { remind: e.remind } : {}),
  ...(e.meet ? { meet: e.meet } : {}),
  ...days,
  ...(e.people?.length ? { people: e.people } : {}),
  ...(e.to.decides ? { decides: true as const } : {}),
  ...(e.calls?.length ? { calls: e.calls } : {}),
  ...(e.did ? { did: e.did } : {}),
  ...(e.markUndo ? { undoAt: P.undoAtOf(e.markUndo) } : {}),
  lastOut: e.lastOut,
  sig: P.didSig(e),
});

/** The member's pipeline as they see it. Public ids only; another member's entries never. */
export function pipelineViewOf(seed: Seed, s: State, me: Member, nowMs = Date.now()): P.PipelineView {
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const nameOf = nameFor(seed, s, me);
  const log = s.pipeline?.[me.id] ?? P.emptyPipeline();
  const view = P.emptyPipelineView(nowMs);
  // What is due is read on the member's own day, as their pages read it (lib/localDay.ts).
  const today = (view.today = localDay(nowMs, zoneOf(s, me.id)));
  const introById = new Map(log.intros.map((i) => [i.id, i]));
  /** A "Maya referred this to you" line is about the referral the member took at that moment: is the one who sent it still on Merlin? */
  const taken = (s.peers?.passes ?? []).filter((q) => q.to === me.id && q.entryId && q.answeredAt);
  const referrerHere = (e: P.PipelineEntry, at: string) => idx.byId.has(taken.find((q) => q.entryId === e.id && q.answeredAt === at)?.by ?? "");
  // Peers (lib/peers.ts): who passed a lead, and the teams the member is on, by company.
  const teamAt = new Map<string, { id: string; with: string }>();
  for (const t of s.peers?.teams ?? []) {
    if (t.status !== "active" || (t.by !== me.id && t.with !== me.id)) continue;
    teamAt.set(t.companyId, { id: t.id, with: T.firstName(idx.byId.get(t.by === me.id ? t.with : t.by)?.name ?? "a peer") });
  }
  const gmail = gmailSees(s, me);
  const papers = papersFor(s, me.id, nowMs);
  const paperFact = (companyId: string) => ((p) => (p ? { kind: p.kind, mine: p.tone === "you" } : null))(papers.get(companyId));
  const introWho = (i: P.IntroRecord) => introWhoOf(seed, s, me, i);
  const nameTo = (to: P.PipelineTo) => (to.memberId && idx.byId.has(to.memberId) ? T.memberNameById(seed, s, to.memberId, me.id) : to.name ?? null);
  const other = (e: P.PipelineEntry) => otherWrote(s, me.id, e, nameTo(e.to));
  const answers = answersOf(seed, s, me, log);
  const own = ownDays(s, me, nowMs);
  if (own) view.pipe2 = true;
  if (P.moneyOn()) view.money = true;
  if (own && P.biOn()) view.bi = true;
  for (const e of log.entries) {
    if (!g.companies.has(e.companyId)) continue;
    const days = own?.days(e.companyId) ?? {};
    const toName = nameTo(e.to);
    const fix: P.PipelineRec["fix"] = [];
    if (e.stage === "replied" && (e.via.replied === "gmail" || e.via.replied === "message")) fix.push("notReply");
    if (e.stage === "meeting" && e.via.meeting === "calendar") fix.push("notMeeting");
    if (e.stage === "won" && e.via.won && e.via.won !== "you") fix.push("notWon");
    if (P.isOpen(e.stage)) fix.push("lost", "notnow");
    if (e.stage === "lost" || e.stage === "notnow" || e.stage === "quiet" || e.stage === "won") fix.push("reopen");
    // Never "Did they reply by email?" of a deal waiting on an introducer: nobody at the company was written to.
    const ask = !P.openAsk(log, e) && !P.saidYes(e, e.introId ? introById.get(e.introId) : null) && P.askReply(e, gmail, nowMs, today);
    if (e.stage !== "won") fix.push("remove");
    const intro = e.introId ? introById.get(e.introId) : undefined;
    const said = intro ? answers.get(intro.id) : undefined;
    view.entries.push({
      id: e.id,
      company: T.pubId(e.companyId),
      name: nameOf(e.companyId),
      stage: e.stage,
      channel: e.channel,
      // A peer's lead at Target: nobody written to yet.
      to: { label: e.stage === "reach" && !toName && !e.to.role ? "nobody yet" : P.whoWords({ ...e.to, name: toName }, e.channel, "all"), name: toName, role: e.to.role ?? null, google: !!e.to.google, ...(P.newHere(e) ? { fresh: true as const } : {}) },
      source: e.source,
      merlinDefault: P.merlinByDefault(e),
      dates: e.dates,
      via: e.via,
      how: P.viaLine(e.via[e.stage], e.stage === "quiet" ? e.lastOut : e.dates[e.stage], zoneOf(s, me.id)),
      due: P.isOpen(e.stage) ? e.due : null,
      follow: e.follow,
      ...(e.stage === "replied" ? { waits: waitsOnMember(e, e.lastOut) } : {}),
      next: ask && !own ? P.askWords(e.channel) : P.nextStep(e, nowMs, P.openAsk(log, e) ? { repliedAt: said?.at, back: said?.back } : null, paperFact(e.companyId), own ? { ...moreFacts({ ...e, ...days }, own.today, own.min), ...(P.newHere(e) ? { fresh: true } : {}) } : {}, today),
      fix,
      ...(ask ? { ask: true, ...(own ? { askTap: true as const } : {}) } : {}),
      ...(P.isOpen(e.stage) && P.lateHidden(e) ? { lateOff: true as const } : {}),
      ...(other(e) ? { other: true as const } : {}),
      notes: own ? e.notes.map((n) => ({ ...n, id: P.noteKey(n) })) : e.notes,
      // Who referred it is kept in the log by first name, one line for each fractional who did: once that one left Merlin, their line names nobody.
      log: e.log.slice(-30).map((l) => (isReferredLine(l.text) && !referrerHere(e, l.at) ? { ...l, text: keptWithoutName(l.text) } : l)),
      ...(e.won ? { won: { ...e.won, monthly: P.monthlyValue(e.won) } } : {}),
      ...(e.seatId ? { seat: T.pubId(e.seatId) } : {}),
      ...(intro ? { intro: { id: intro.id, by: introWho(intro), status: intro.status, ...(intro.introducer.memberId ? { member: true } : {}), askedAt: intro.askedAt, ...answered(intro, said), ...(P.saidYes(e, intro) ? { yes: true as const } : {}) } } : {}),
      ...(e.lead ? { lead: { id: e.lead.passId, by: T.memberNameById(seed, s, e.lead.by, me.id) } } : {}),
      ...(teamAt.has(e.companyId) ? { team: teamAt.get(e.companyId)! } : {}),
      ...(e.route ? { route: true } : {}),
      value: e.value?.amount ?? null,
      pitch: e.pitch ?? null,
      monthly: P.dealMonthly(e),
      ...(e.stage === "won" && !P.wonActive(e.won, nowMs) ? { ended: true } : {}),
      ...(papers.has(e.companyId) ? { paper: papers.get(e.companyId)! } : {}),
      ...(own ? moreOn(e, days) : {}),
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
      ...(e.markUndo && !e.markUndo.move && nowMs - Date.parse(P.undoAtOf(e.markUndo)) <= P.MARK_UNDO_MS ? { undoAt: P.undoAtOf(e.markUndo) } : {}),
    });
    view.counts[e.stage]++;
    if (e.stage === "won" && P.wonActive(e.won, nowMs)) view.wonMonthly += P.monthlyValue(e.won);
    if (P.isOpen(e.stage) && e.value) (view.openMonthly += e.value.amount), view.valued++;
  }
  view.entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (view.bi && pipeStartFor(seed, s, me)) view.start = startOf(s.pipeline?.[me.id], view.entries, today, usedMoney(s, me.id));
  const introAt = new Map(log.entries.map((e) => [e.id, e.introId]));
  for (const x of P.dueFollowUps(s, me.id, nowMs, undefined, own ?? undefined, other)) {
    if (!g.companies.has(x.companyId)) continue;
    const f = askSaid(x, answers.get(introAt.get(x.entryId) ?? ""));
    const to = { ...f.to, name: nameTo(f.to) };
    const words = P.followUpWords({ ...f, to, paper: paperFact(f.companyId) }, nameOf(f.companyId), "all");
    view.due.push({ id: f.entryId, company: T.pubId(f.companyId), name: nameOf(f.companyId), stage: f.stage, channel: f.channel, who: f.other ? "them" : P.whoWords(to, f.channel, "all"), title: words.title, line: words.line, sentAt: f.sentAt, due: f.due, days: f.days, follow: f.follow });
  }
  // Intros this member asked for, then the ones other members asked of them.
  const wonEntry = new Set(log.entries.filter((e) => e.stage === "won").map((e) => e.introId).filter(Boolean) as string[]);
  for (const i of log.intros) {
    view.intros.push({
      id: i.id,
      side: "asked",
      company: i.companyId && g.companies.has(i.companyId) ? T.pubId(i.companyId) : null,
      name: nameOf(i.companyId),
      who: introWho(i),
      member: !!i.introducer.memberId,
      status: i.status,
      askedAt: i.askedAt,
      ...(i.madeAt ? { madeAt: i.madeAt } : {}),
      ...(i.madeAt && i.markedBy === "introducer" ? { byThem: true as const } : {}),
      ...(i.declinedAt ? { declinedAt: i.declinedAt } : {}),
      ...answered(i, answers.get(i.id)),
      ...((e) => (i.status === "asked" && (e?.stage === "sent" || e?.stage === "reach") && e.introId === i.id && e.due ? { nudge: e.due } : {}))(log.entries.find((x) => x.id === i.entryId)),
      ...(wonEntry.has(i.id) ? { won: true } : {}),
      ...(i.entryId ? { entry: i.entryId } : {}),
    });
  }
  for (const [askerId, other] of Object.entries(s.pipeline ?? {})) {
    // What someone the member blocked asked of them isn't shown.
    if (askerId === me.id || (s.blocks?.[me.id] ?? []).includes(askerId)) continue;
    const won = new Set(other.entries.filter((e) => e.stage === "won").map((e) => e.introId).filter(Boolean) as string[]);
    for (const i of other.intros ?? []) {
      if (i.introducer.memberId !== me.id) continue;
      view.intros.push({
        id: i.id,
        side: "of-you",
        company: i.companyId && g.companies.has(i.companyId) ? T.pubId(i.companyId) : null,
        name: nameOf(i.companyId),
        who: T.memberNameById(seed, s, askerId, me.id),
        member: true,
        status: i.status,
        askedAt: i.askedAt,
        ...(i.madeAt ? { madeAt: i.madeAt } : {}),
        ...(i.declinedAt ? { declinedAt: i.declinedAt } : {}),
        ...(i.conversationId ? { conversation: i.conversationId } : {}),
        ...(won.has(i.id) ? { won: true } : {}),
      });
    }
  }
  const n = s.network?.[me.id];
  view.sees = {
    google: networkOn(),
    calendar: networkOn() && !!n?.google && n.google.status !== "reconnect" && !!n.cal,
    gmail,
    gmailOffered: networkOn() && !!n?.google && gmailTester(me.email, n.google.email),
    // Free with Gmail connected, or offered: Pro moves the pipeline from Gmail on its own, and the page says so.
    ...(networkOn() && !gmailOnPlan(s, me, nowMs) && (!!n?.gmail || (!!n?.google && gmailTester(me.email, n.google.email))) ? { gmailPro: true as const } : {}),
  };
  return view;
}

/** GET /api/table?pipeline=1: brought up to date with what Merlin sees, then as the member sees it. Null when signed out. `look`: an admin looking as a member, which saves nothing. */
export async function pipelineViewFor(token: string | null, nowMs = Date.now(), look = false): Promise<P.PipelineView | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  // The records' graph in steps when this state's is not kept yet.
  await T.prepare(seed, s);
  if (look) return pipelineViewOf(seed, s, me, nowMs);
  await detectNow(me.id, nowMs);
  // The state after it, whoever moved the deal: a message's own look at the pipeline may have, while this one waited, and then
  // nothing is left to move here and the state read first still has the deal where it was.
  const [seed2, s2] = await Promise.all([loadSeed(), loadState()]);
  return pipelineViewOf(seed2, s2, me, nowMs);
}

/**
 * Where each deal of the member's pipeline stands, by company (public id), brought up to date first: what Companies' lists read
 * (lib/targetsPage.ts), without the words and papers the pipeline's own page shows. `later`: a member whose email can open a
 * deal is not brought up to date here (it reads their whole Crystal Ball): the caller does that behind the page (detectNow).
 */
export async function pipelineStagesFor(memberId: string, nowMs = Date.now()): Promise<{ entries: { company: string; stage: P.Stage }[]; later: boolean }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = T.memberIndex(seed, s).byId.get(memberId);
  if (!me) return { entries: [], later: false };
  const later = mailOpens(s, me);
  await T.prepare(seed, s);
  if (!later) await detectNow(me.id, nowMs);
  // The state after it, as in pipelineViewFor.
  const now = await loadState();
  const g = T.graph(seed, now);
  return { entries: (now.pipeline?.[me.id]?.entries ?? []).filter((e) => g.companies.has(e.companyId)).map((e) => ({ company: T.pubId(e.companyId), stage: e.stage })), later };
}

/* ---------- the hooks ---------- */

/**
 * The morning email's follow-ups for a member: due today or overdue, as of what Merlin sees now,
 * each with its company named as the member sees it (null while locked) and its words. A person from
 * the member's Google account is named, since the email goes to the member alone; pass
 * names "merlin" to leave those names out. Writes nothing.
 */
export async function dueFollowUpsFor(memberId: string, nowMs = Date.now(), names: "all" | "merlin" = "all"): Promise<DueFollowUp[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = T.memberIndex(seed, s).byId.get(memberId);
  if (!me) return [];
  return followUpsOf(seed, s, me, nowMs, names);
}

export type DueFollowUp = P.FollowUpItem & { company: string | null; companyPub: string; title: string; line: string };

/**
 * dueFollowUpsFor on a seed and state already read (the morning email's run has them). `named`:
 * whether the member may see the company's name (default: their table shows it); a company it
 * refuses is "a company in your pipeline". Writes nothing.
 */
export function followUpsOf(seed: Seed, s: State, me: Member, nowMs: number, names: "all" | "merlin" = "all", named?: (companyId: string) => boolean): DueFollowUp[] {
  if (!s.pipeline?.[me.id]?.entries?.length) return [];
  const nameOf = nameFor(seed, s, me);
  const idx = T.memberIndex(seed, s);
  const own = ownDays(s, me, nowMs);
  const items = P.dueFollowUps(s, me.id, nowMs, { signals: signalsFor(seed, s, me), replies: repliesFor(s, me.id), peers: peersFor(s, me.id), gmail: gmailSees(s, me), today: localDay(nowMs, zoneOf(s, me.id)), ...(own ? { meets: true } : {}) }, own ? { ...own, all: true } : undefined, (e) => otherWrote(s, me.id, e, e.to.memberId && idx.byId.has(e.to.memberId) ? T.memberNameById(seed, s, e.to.memberId, me.id) : e.to.name ?? null));
  const papers = papersFor(s, me.id, nowMs);
  const log = s.pipeline?.[me.id] ?? P.emptyPipeline();
  const answers = answersOf(seed, s, me, log);
  const introAt = new Map(log.entries.map((e) => [e.id, e.introId]));
  return items.map((y) => {
    const x = askSaid(y, answers.get(introAt.get(y.entryId) ?? ""));
    const f = x.ask && x.to.memberId && idx.byId.has(x.to.memberId) ? { ...x, to: { ...x.to, name: T.memberNameById(seed, s, x.to.memberId, me.id) } } : x;
    const company = !named || named(f.companyId) ? nameOf(f.companyId) : null;
    const p = papers.get(f.companyId);
    return { ...f, company, companyPub: T.pubId(f.companyId), ...P.followUpWords({ ...f, paper: p ? { kind: p.kind, mine: p.tone === "you" } : null }, company, names) };
  });
}

/**
 * The proposal builder's hook: a proposal went out, was signed or was declined at a company
 * (internal or public id). Moves the member's entry to Proposal, Won or Lost (lib/pipeline.ts
 * pipelineEvent). Returns the entry's id, or null for an unknown member or company.
 */
export async function recordPipelineEvent(memberId: string, companyId: string, kind: P.ProposalKind, at: string | number = Date.now()): Promise<string | null> {
  return T.mutate((s, seed) => {
    if (!T.memberIndex(seed, s).byId.get(memberId)) return null;
    const g = T.graph(seed, s);
    const id = g.companies.has(companyId) ? companyId : [...g.companies.keys()].find((x) => T.pubId(x) === companyId);
    if (!id) return null;
    const e = P.pipelineEvent(s, memberId, id, kind, at, newId);
    if (P.pipe2On() && kind === "declined") P.checkBack(e, localDay(Date.now(), zoneOf(s, memberId)));
    return e.id;
  });
}

/* ---------- the actions ---------- */

/** A fellow member the asker already writes to about this company, by the name the asker sees: their answer there is the answer to the ask. */
function peerAt(seed: Seed, s: State, meId: string, companyId: string, name: string | null | undefined): { memberId: string; conversationId: string } | null {
  const key = String(name ?? "").trim().toLowerCase();
  if (!key) return null;
  for (const c of s.conversations ?? []) {
    if ((c.a !== meId && c.b !== meId) || c.about?.companyId !== companyId) continue;
    const other = c.a === meId ? c.b : c.a;
    // Someone who blocked the asker is never linked to the ask: it stays the asker's own record.
    if ((s.blocks?.[other] ?? []).includes(meId)) continue;
    const full = T.memberIndex(seed, s).byId.get(other)?.name ?? "";
    if ([full, T.memberNameById(seed, s, other, meId)].some((n) => n.trim().toLowerCase() === key)) return { memberId: other, conversationId: c.id };
  }
  return null;
}

/** The key of a row or a question put away (lib/pipeline.ts hideRow). */
const ROW_KEY = /^[a-z]+:[\w:.|-]{1,160}$/i;

/** Every "pipeline.*" action: the shared ones (lib/tableTypes.ts) and Add a deal's own (lib/pipeline.ts PipelineDealAction). */
type PipelineAction = Extract<Action, { type: `pipeline.${string}` }> | P.PipelineDealAction;

const CLOSED = "That deal is closed. Reopen it first.";
const TOO_LATE = "That can't be undone anymore. Move the deal by hand.";
/**
 * What a tap replaces, as its page showed it (`was`): something else by now is refused with words, and nothing is saved. Left out
 * (an older page), or with the new Pipeline off: as before. `next`: what the tap sets, so the same form sent twice (its first answer lost) goes through.
 */
function shown(was: unknown, now: unknown, next?: unknown): void {
  if (P.pipe2On() && was !== undefined && was !== now && now !== next) throw new ActionError(P.CHANGED);
}
/** The opened form's own id, sent with what it makes. */
const tapId = (raw: unknown): string | null => (typeof raw === "string" && /^[\w-]{8,64}$/.test(raw) ? raw : null);
const SAW: Partial<Record<P.Via, string>> = { calendar: " Your calendar has a meeting there.", gmail: " They wrote back already.", message: " They wrote back already.", seat: " Your role there is on Merlin." };
/** What a tap did (`said`, having put the deal at `put`), as the deal stands now: further on when a meeting there is on their calendar, or they answered already. */
const stands = (d: P.PipelineEntry, put: P.Stage, said: string): string => (d.stage === put ? said : `Moved to ${P.STAGE_WORDS[d.stage]}.${SAW[d.via[d.stage]!] ?? ""}`);
/** The deal's next day is a call's: one the member put in, or the next meeting there on their calendar (`booked`). */
const callNext = (d: P.PipelineEntry, booked: string | undefined, today: string): boolean => !!d.due && d.due >= today && d.due === (d.meet?.day ?? booked);
/** When a deal comes up next: its call, or the day Merlin reminds them of. "" for none. */
const nextWords = (d: P.PipelineEntry, booked: string | undefined, today: string): string =>
  !d.due || !P.isOpen(d.stage) ? "" : callNext(d, booked, today) ? ` Your next call is ${onDay(d.due, today)}.` : ` Merlin reminds you ${onDay(d.due, today)}.`;
/** One sentence for a tap: the call that comes next, else where the tap moved the deal, else the day Merlin reminds them of. */
const oneSay = (said: string, d: P.PipelineEntry, booked: string | undefined, today: string): string => {
  const next = nextWords(d, booked, today).trim();
  return next && (callNext(d, booked, today) || !/^(Moved|Back) /.test(said)) ? next : said;
};
/** Past the limit the oldest closed deals made room (lib/pipeline.ts makeRoom): said, with the limit. */
const roomWords = (gone: number): string => (gone > 0 ? ` Merlin keeps ${withCommas(P.PIPELINE_LIMITS.entries)} deals, so your oldest closed ${gone === 1 ? "one is" : `${withCommas(gone)} are`} gone.` : "");
const TWO_OPEN = "You have another open deal there. Close that one first.";
const targetsN = (n: number) => `${withCommas(n)} ${n === 1 ? "target" : "targets"}`;
/** One of our own checks said no: its words, as every refusal here is said. */
function ok<V>(v: V | P.DealSay): V {
  if (v && typeof v === "object" && "error" in v) throw new ActionError((v as P.DealSay).error);
  return v as V;
}

/**
 * Undo with the new Pipeline on: every deal the tap changed goes back as it was, and what was typed or came in since stays
 * (lib/pipeline.ts undoTap). `at`: the tap that is taken back (PipelineRec.undoAt), so an old tab never undoes a newer one.
 */
function undoNew(log: P.PipelineLog, raw: unknown[], at: unknown, nowMs: number): string {
  const ids = new Set(raw.slice(0, P.PIPELINE_LIMITS.entries).map(String));
  const all = log.entries.filter((e) => ids.has(e.id) && e.markUndo && (typeof at !== "string" || P.undoAtOf(e.markUndo) === at));
  if (!all.length) throw new ActionError(TOO_LATE);
  let done = 0;
  let two = 0;
  let said = "Undone.";
  for (const e of all) {
    const u = e.markUndo!;
    const was = e.stage;
    // The ask this tap recorded was answered, or came to something: it stays, and the deal with it.
    const asked = u.introId ? log.intros.find((i) => i.id === u.introId) : null;
    if (asked && (asked.status !== "asked" || asked.repliedAt)) continue;
    if (u.prev === null) {
      // The tap made this deal. It goes, unless they have answered or it moved on; one the member wrote on since waits at Target.
      if (e.stage !== (u.post ? (JSON.parse(u.post) as { stage?: P.Stage }).stage : "sent")) continue;
      if (P.typedOn(e)) {
        P.moveEntry(e, "reach", nowMs);
        delete e.markUndo;
      } else {
        log.entries.splice(log.entries.indexOf(e), 1);
        for (const i of log.intros) if (i.entryId === e.id) delete i.entryId;
        said = "Removed from your pipeline.";
      }
    } else {
      const back = (JSON.parse(u.prev) as Partial<P.PipelineEntry>).stage;
      if (back && P.isOpen(back) && !P.isOpen(e.stage) && P.otherOpen(log, e)) {
        two++;
        continue;
      }
      // A copy from before the new Pipeline was on is the whole deal: it goes back whole, and what the tap did beside it too.
      if (!u.post) {
        const whole = P.undoMark(log, e, nowMs);
        if (!whole || whole === "gone" || whole === "moved") continue;
        if (whole.stage !== was) said = `Moved back to ${P.STAGE_WORDS[whole.stage]}.`;
        done++;
        continue;
      }
      if (!P.undoTap(e, nowMs)) continue;
    }
    P.undoBeside(log, e, u);
    if (e.stage !== was) said = `Moved back to ${P.STAGE_WORDS[e.stage]}.`;
    done++;
  }
  if (!done) throw new ActionError(two ? TWO_OPEN : "That deal has moved on.");
  if (all.length === 1) return said;
  return done === all.length ? "Undone." : `Undone, except ${withCommas(all.length - done)} that moved on since.`;
}

/**
 * The new Pipeline's actions (RN_PIPE2, lib/pipeline.ts has their rules). Each one is the member's own tap on their own deal,
 * says what happened in plain words, and can be undone for a few minutes (pipeline.unsent). Null: not one of these.
 */
function performNew(
  a: PipelineAction,
  x: {
    log: P.PipelineLog;
    entry: (id: unknown) => P.PipelineEntry;
    /** Keeps the deal as it is before this tap, for its Undo (undoSeenToo). */
    hold: (e: P.PipelineEntry) => P.PipelineEntry;
    /** Words about a deal, said again once Merlin has looked at it (performPipeline). `say` holds plain values only. */
    tell: (e: P.PipelineEntry, say: (d: P.PipelineEntry) => string) => string;
    nameOf: (companyId: string) => string | null;
    /** Who the deal is with, as the page shows them. */
    toName: (e: P.PipelineEntry) => string | null;
    days: (companyId: string) => { booked?: string; met?: string };
    day: (raw: unknown) => string;
    /** Minutes gone by on the member's own clock today. */
    min: number;
    nowMs: number;
  },
): string | null {
  const { log, entry, tell, nowMs } = x;
  const today = x.day("today" in a ? a.today : null);
  const live = (e: P.PipelineEntry) => {
    if (e.stage === "won") throw new ActionError("That deal is won already.");
    if (!P.isOpen(e.stage) && e.stage !== "quiet") throw new ActionError(CLOSED);
    return e;
  };
  switch (a.type) {
    case "pipeline.terms": {
      const e = live(entry(a.id));
      const t = ok(P.cleanTerms(a, today, e));
      const priced = (v: P.DealValue | null | undefined, once: number | null | undefined) => JSON.stringify([v?.amount ?? null, once ?? null]);
      if ((a.amount !== undefined || a.more !== undefined) && a.was?.price) shown(JSON.stringify(a.was.price), priced(e.value, e.once), priced(t.value, t.once));
      if (a.start !== undefined) shown(a.was?.start, e.start ?? null, t.start);
      if (a.months !== undefined) shown(a.was?.months, e.months ?? null, t.months);
      if (a.then !== undefined) shown(a.was?.then, e.then ?? null, t.then);
      const said = (v: unknown) => JSON.stringify(tidy(v as DealMore | null));
      if (a.more !== undefined && a.was && "more" in a.was) shown(said(a.was.more), said(e.more), said(t.more));
      const moves = a.stage === "proposal" && e.stage !== "proposal";
      const changed = P.undoable(e, nowMs, () => {
        if (moves) P.moveEntry(e, "proposal", nowMs);
        return P.setTerms(e, t, nowMs, today);
      });
      if (!moves && !changed) return "Nothing to change.";
      const words = P.termsWords(e, today);
      return `${moves ? "Moved to Proposal." : "Saved."}${words && Object.keys(t).length ? ` ${words.charAt(0).toUpperCase()}${words.slice(1)}.` : ""}`;
    }
    case "pipeline.signed": {
      const e = live(entry(a.id));
      const w = P.cleanWon({ pricing: "monthly", rate: 1, start: a.start }, nowMs);
      if (!w.terms?.start) throw new ActionError(w.error ?? "Pick a start date.");
      P.undoable(e, nowMs, () => P.signDeal(e, w.terms!.start!, nowMs));
      return `You won ${x.nameOf(e.companyId) ?? "this company"}.`;
    }
    case "pipeline.call": {
      const e = entry(a.id);
      if (!(P.CALL_HOW as readonly unknown[]).includes(a.how)) throw new ActionError("Pick how the call went.");
      if (e.stage === "lost" || e.stage === "notnow") throw new ActionError("That deal is closed. Reopen it first, then save the call.");
      const was = e.stage;
      const text = P.cleanNote(a.text) || null;
      const id = tapId(a.tap) ?? newId();
      const own = x.days(e.companyId);
      // The same form sent again, its first answer lost on the way: that call is kept already.
      const kept = e.calls?.find((c) => c.id === id);
      if (!kept || kept.how !== a.how || (kept.text ?? null) !== text) {
        // The call it is about: the one just past, or today's. Else it was today.
        const call = callOf({ ...e, ...own }, today, x.min);
        P.undoable(e, nowMs, () => P.logCall(e, { id, how: a.how, text, ...(kept?.day ? { day: kept.day } : call?.past ? { day: call.day } : {}) }, nowMs, today));
      }
      const waits = a.how === "proposal" || a.how === "nofit";
      return tell(e, (d) => ((said) => (waits ? said : oneSay(said, d, own.booked, today)))(d.stage !== was ? `Moved to ${P.STAGE_WORDS[d.stage]}.` : "Call saved."));
    }
    case "pipeline.callSet": {
      const e = entry(a.id);
      const c = e.calls?.find((y) => y.id === String(a.call ?? ""));
      if (!c) throw new ActionError("That call isn't there anymore.");
      const text = a.text === null ? null : P.cleanNote(a.text);
      if (text === "") throw new ActionError("Write a note first.");
      shown(a.was, c.text ?? "", text ?? "");
      P.undoable(e, nowMs, () => P.setCall(e, c.id, text, nowMs));
      return text === null ? "Note deleted." : "Note saved.";
    }
    case "pipeline.remind": {
      const e = entry(a.id);
      if (a.day === null) return P.undoable(e, nowMs, () => P.setRemind(e, { day: null }, nowMs)) ? "Reminder removed." : "That reminder is off already.";
      if (!P.isOpen(e.stage) && e.stage !== "won") throw new ActionError(CLOSED);
      const day = ok(P.cleanAhead(a.day, today));
      const next = callOf({ ...e, ...x.days(e.companyId) }, today);
      P.undoable(e, nowMs, () => P.setRemind(e, { day, text: P.cleanRemind(a.text), call: next && !next.past ? next.day : null }, nowMs));
      return `Merlin reminds you ${onDay(day, today)}.`;
    }
    case "pipeline.meet": {
      const e = live(entry(a.id));
      if (a.day === null) return P.undoable(e, nowMs, () => P.setMeet(e, null, nowMs)) ? "Call removed." : "That call is off already.";
      const day = ok(P.cleanAhead(a.day, today));
      const time = ok(P.cleanTime(a.time));
      P.undoable(e, nowMs, () => P.setMeet(e, { day, time }, nowMs));
      return `Call set for ${dayNear(day, today)}${time ? ` at ${timeWords(time)}` : ""}.`;
    }
    case "pipeline.person": {
      const e = entry(a.id);
      const who = String(a.person ?? "");
      const p = a.remove || a.main ? null : ok(P.cleanPerson(a));
      // Who the page showed there: someone else is the main person by now, and this tap was not about them.
      if (who) shown(a.was, who === P.MAIN_PERSON ? x.toName(e) : e.people?.find((y) => y.id === who)?.name ?? null, p?.name);
      if (a.remove || a.main) {
        const did = P.undoable(e, nowMs, () => (a.remove ? P.dropPerson(e, who, nowMs) : P.mainPerson(e, who, nowMs)));
        if (!did) throw new ActionError("That person isn't on this deal anymore.");
        return a.remove ? "Removed from this deal." : `${T.firstName(e.to.name ?? "They")} is the main person now.`;
      }
      const id = who || (tapId(a.tap) ?? newId());
      // The same form sent again changes the one it made, never a second.
      const made = !who && !!e.people?.some((y) => y.id === id);
      ok(P.undoable(e, nowMs, () => P.setPerson(e, { id, fresh: !who && !made, ...p! }, nowMs)) ?? {});
      return who ? "Saved." : `${T.firstName(p!.name)} is on this deal.`;
    }
    case "pipeline.noteSet": {
      const e = entry(a.id);
      const text = a.text === null ? null : P.cleanNote(a.text);
      if (text === "") throw new ActionError("Write a note first.");
      const n = e.notes.find((y) => P.noteKey(y) === String(a.note ?? ""));
      if (n) shown(a.was, n.text, text);
      if (!P.undoable(e, nowMs, () => P.setNote(e, String(a.note ?? ""), text, nowMs))) throw new ActionError("That note isn't there anymore.");
      return text === null ? "Note deleted." : "Note saved.";
    }
    case "pipeline.lose": {
      const e = entry(a.id);
      if (e.stage === "won") throw new ActionError("That one is won.");
      shown(a.from, e.stage, a.stage);
      if (a.stage !== undefined && a.stage !== "lost" && a.stage !== "notnow") throw new ActionError("Pick Lost or Not now.");
      if (a.why !== undefined && a.why !== null && !(P.LOST_WHY as readonly unknown[]).includes(a.why)) throw new ActionError("Pick why it ended.");
      const backOn = a.never || !a.backOn ? null : ok(P.cleanAhead(a.backOn, today));
      if (backOn === today) throw new ActionError("Pick a day after today.");
      const shut = P.isOpen(e.stage) || e.stage === "quiet";
      P.undoable(e, nowMs, () => {
        P.loseEntry(e, { stage: a.stage, why: a.why, backOn, never: a.never === true }, nowMs);
        P.checkBack(e, today);
      });
      return e.never ? `Merlin won't suggest ${x.nameOf(e.companyId) ?? "this company"} again.` : `Merlin reminds you to check back ${onDay(e.backOn!, today)}.`;
    }
    case "pipeline.clear":
    case "pipeline.wrote": {
      const ids = new Set((Array.isArray(a.ids) ? a.ids : []).slice(0, P.PIPELINE_LIMITS.entries).map(String));
      if (!ids.size) throw new ActionError("Tick the targets first.");
      // One that moved on since the list was drawn is left as it is.
      const at = log.entries.filter((e) => ids.has(e.id) && e.stage === "reach");
      if (!at.length) throw new ActionError("Those targets have moved on.");
      for (const e of at) {
        x.hold(e);
        P.undoable(e, nowMs, () => (a.type === "pipeline.clear" ? P.clearTarget(e, nowMs) : P.wroteTo(e, nowMs)));
      }
      if (a.type === "pipeline.clear") return `${targetsN(at.length)} moved to Closed.`;
      const said = `Moved ${targetsN(at.length)} to Sent.`;
      const one = at.length === 1;
      const { booked } = x.days(at[0].companyId);
      return tell(at[0], (d) => oneSay(one ? stands(d, "sent", said) : said, d, booked, today));
    }
    case "pipeline.keep": {
      const ids = new Set((Array.isArray(a.ids) ? a.ids : []).slice(0, P.PIPELINE_LIMITS.entries).map(String));
      const kept: P.PipelineEntry[] = [];
      const doubt = new Set(log.entries.filter((e) => P.inDoubt(e, today)));
      for (const e of log.entries) if (ids.has(e.id) && P.undoable(e, nowMs, () => P.keepReal(e, today, nowMs))) kept.push(e);
      const n = kept.length;
      if (!n) throw new ActionError("Those deals have moved on.");
      const month = monthLong(monthOf(today), today);
      // It was not counted (lib/pipeline.ts inDoubt), and the Money page shows that total.
      if (n === 1 && P.moneyOn() && doubt.has(kept[0]) && (kept[0].value || kept[0].once)) return `${x.nameOf(kept[0].companyId) ?? "The locked company"} counts again.`;
      return n === 1 ? `Work starts in ${month} now.` : `Kept ${withCommas(n)} deals in ${month}.`;
    }
    case "pipeline.did": {
      const e = entry(a.id);
      const what = a.what;
      if (a.sig !== P.didSig(e)) return "That deal has moved on.";
      if (what === "back" && P.otherOpen(log, e)) throw new ActionError(TWO_OPEN);
      const own = x.days(e.companyId);
      const call = what === "log" ? callOf({ ...e, ...own }, today, x.min) : null;
      const said = P.undoable(e, nowMs, () => P.didIt(e, what, { id: newId(), today, ...(call?.past ? { day: call.day } : {}), event: typeof a.event === "string" ? a.event.slice(0, 60) : null }, nowMs));
      if (!said) return "That deal has moved on.";
      if (what === "track") return said;
      const put = e.stage;
      return tell(e, (d) => oneSay(stands(d, put, said), d, own.booked, today));
    }
    default:
      return null;
  }
}

export async function performPipeline(token: string | null, raw: Action): Promise<ActionResult> {
  const a = raw as PipelineAction;
  // Home's "Your first reply" is not here while its switch is off: neither are its two actions.
  if (a.type === "pipeline.begun" && !begunKey(a.key)) throw new ActionError(UNKNOWN);
  if ((a.type === "pipeline.plan" || a.type === "pipeline.opened") && !firstReplyOn()) throw new ActionError(UNKNOWN);
  const nowMs = Date.now();
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  const me0 = memberByToken(seed0, token, s0);
  if (!me0) throw new ActionError(SIGNED_OUT);
  const crystal = a.type === "pipeline.sent" || (a.type === "pipeline.add" && a.from === "crystal") ? await crystalOf(seed0, s0, me0, nowMs) : new Set<string>();
  // Read from the committed state, whose graph is built once and shared: the records an action here points at don't change in it.
  const g = T.graph(seed0, s0);
  const idx = T.memberIndex(seed0, s0);
  const tracks = T.tracksOf(seed0, s0);
  const corrects = a.type === "pipeline.correct" || (a.type === "pipeline.plan" && a.do === "notReply");
  const sig0 = corrects ? signalsFor(seed0, s0, me0) : new Map<string, P.CompanySignals>();
  const rep0 = corrects ? repliesFor(s0, me0.id) : new Map<string, string>();
  const p2 = P.pipe2On();
  /** The pages say "pipeline" for the member's own list (RN_PIPE_START), as `me.pipeStart` does. */
  const begins = p2 && P.biOn() && pipeStartFor(seed0, s0, me0);
  const naming = a.type === "pipeline.company" || a.type === "pipeline.unsent" ? await import("./dealCompany") : null;
  const file = a.type === "pipeline.company" ? (await import("./moneyStore")).merlinFor(seed0, s0, me0) : null;
  /** A move is taken back whole on both Pipelines, with what Merlin saw because of it: never by a second move, which would set a new day. */
  const whole = p2 || a.type === "pipeline.move";
  /** When this tap was: its Undo is told from another's by it. */
  const tap = new Date(nowMs).toISOString();
  /** The deals it touched, as they were before it (undoSeenToo). */
  const before = new Map<string, string>();
  /** What is said about a deal, said again once Merlin has looked at it (below). */
  let after: { id: string; say: (d: P.PipelineEntry) => string }[] = [];
  /** The deals an Undo went back on, by the tap it took back. */
  let backed: { id: string; company: string; at: string }[] = [];
  /** The deals an add made, so its Undo takes out those and no other. */
  let fresh: string[] = [];
  const change = (s: State, seed: Seed): string => {
    // A change can run twice (another one in its batch was refused): it starts from nothing each time.
    before.clear();
    backed = [];
    after = [];
    fresh = [];
    const me = memberByToken(seed, token, s);
    if (!me) throw new ActionError(SIGNED_OUT);
    const log = ((s.pipeline ??= {})[me.id] ??= P.emptyPipeline());
    // Undo keeps only what a tap changed, and a copy past its few minutes is forgotten.
    if (whole) P.forgetUndo(log, nowMs);
    const myDay = () => localDay(nowMs, zoneOf(s, me.id));
    const hold = (e: P.PipelineEntry) => {
      if (whole) before.set(e.id, P.beforeTap(e));
      return e;
    };
    const tell = (e: P.PipelineEntry, say: (d: P.PipelineEntry) => string) => {
      after.push({ id: e.id, say });
      return say(e);
    };
    const daysAt = (cid: string) => ((c) => P.meetDays(c ? { metDay: c.last, nextDay: c.next } : undefined))(s.network?.[me.id]?.cal?.companies?.[cid]);
    /** When a deal comes up again, in the tap's own words, or the call that comes first (RN_PIPE2). */
    const dueWords = (e: P.PipelineEntry, words: (day: string) => string) => {
      if (!p2) return words(P.shortDay(e.due ?? P.dayOf(nowMs)));
      const today = myDay();
      const { booked } = daysAt(e.companyId);
      return tell(e, (d) => (callNext(d, booked, today) ? `Your next call is ${onDay(d.due!, today)}.` : words(P.shortDay(d.due ?? today))));
    };
    const keep = (e: P.PipelineEntry, run: () => void) => (p2 ? P.undoable(e, nowMs, run) : run());
    /** Closed from anywhere but the deal's own page: it gets a day to check back, so only "Never" is for good. */
    const closes = (e: P.PipelineEntry) => p2 && P.checkBack(e, myDay());
    /** ...and what is said about it: the day Merlin asks again, or that it won't. */
    const shut = (said: string, e: P.PipelineEntry) => (p2 && e.backOn && !P.isOpen(e.stage) ? `Merlin reminds you to check back ${onDay(e.backOn, myDay())}.` : e.stage === "notnow" ? "Merlin won't nudge you about this deal anymore." : said);
    const companyOf = (pub: unknown) => [...g.companies.keys()].find((x) => T.pubId(x) === String(pub ?? "")) ?? null;
    const entry = (id: unknown) => {
      const e = log.entries.find((x) => x.id === String(id ?? ""));
      if (!e) throw new ActionError(GONE);
      return hold(e);
    };
    /** Home's "Your first reply": the deal moved on after its card was drawn, so it keeps its place. */
    const movedOn = (cid: string | null, stage: P.Stage): never => {
      throw new ActionError(`${(cid && !T.identityHidden(g, s, idx, tracks, me, cid) && g.companies.get(cid)?.name) || "That deal"} is already at ${P.STAGE_WORDS[stage]}, so nothing changed.`);
    };
    /** Its "Did you send the note?", answered about the company's deals as the card had them (lib/pipeline.ts noteSeen). */
    const asDrawn = (cid: string | null, seen: unknown) => {
      if (typeof seen !== "string") return;
      const es = log.entries.filter((e) => e.companyId === cid);
      const last = [...es].sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))[0];
      if (last && P.noteSeen(es.map((e) => ({ stage: e.stage, follow: e.follow, intro: log.intros.find((i) => i.id === e.introId) }))) !== seen) movedOn(cid, last.stage);
    };
    if (P.PIPE2_ACTIONS.includes(a.type)) {
      if (!p2) throw new ActionError(UNKNOWN);
      if (a.type === "pipeline.company") {
        const e = entry(a.id);
        const was = P.beforeTap(e);
        const did = naming!.changeCompany(seed, s, me, log, e, { sure: file!.sure, open: file!.open, nameOf: (cid) => ((f) => (f && !f.hidden ? f.name : null))(file!.face(cid)) }, a, nowMs);
        if ("no" in did) throw new ActionError(did.no);
        if (did.undo) P.keepUndo(e, was, nowMs, Object.keys(did.undo).length ? { company: did.undo } : {});
        return did.say;
      }
      const said = performNew(a, {
        log,
        entry,
        hold,
        tell,
        nowMs,
        nameOf: (cid) => (T.identityHidden(g, s, idx, tracks, me, cid) ? null : g.companies.get(cid)?.name ?? null),
        toName: (e) => (e.to.memberId && idx.byId.has(e.to.memberId) ? T.memberNameById(seed, s, e.to.memberId, me.id) : e.to.name ?? null),
        days: daysAt,
        day: (raw) => P.cleanToday(raw, myDay(), nowMs),
        min: localMinutes(nowMs, zoneOf(s, me.id)),
      });
      if (said === null) throw new ActionError(UNKNOWN);
      return said;
    }
    switch (a.type) {
      case "pipeline.begun":
        passed(log, a.key, tap, a.want);
        return "Saved.";
      case "pipeline.sent": {
        // A drafted note was used at a company outside today's moves (a record, Your network).
        const cid = companyOf(a.companyId);
        const channel = P.isChannel(a.channel) ? a.channel : a.intro ? "intro" : "email";
        const asks = !!a.intro || channel === "intro";
        const to = P.cleanTo(a.to);
        if (!cid) {
          // An ask for intros in general (an investor, another fractional) names no company: the intro alone.
          if (!asks) throw new ActionError("That company isn't on Merlin anymore.");
          P.addIntro(log, { id: newId(), companyId: null, introducer: { name: to.name ?? null, role: to.role ?? null, ...(to.google ? { google: true } : {}) }, nowMs });
          return "Tell Merlin in your pipeline when they introduce you.";
        }
        if (T.identityHidden(g, s, idx, tracks, me, cid)) throw new ActionError("Open the company first. Then your note is ready.");
        asDrawn(cid, a.seen);
        const source: P.Source = crystal.has(cid) ? "crystal" : a.from === "network" ? "network" : "record";
        const opened = P.dropOpened(log, cid);
        // The deal there now: open, quiet, or closed with a day to check back (it carries on, lib/pipeline.ts backEntry).
        const there = log.entries.find((x) => x.companyId === cid && (P.isOpen(x.stage) || x.stage === "quiet")) ?? P.backEntry(log, cid);
        const was = there ? P.beforeTap(there) : null;
        if (there) hold(there);
        const stageWas = there?.stage ?? null;
        /** For Undo: what this tap changed, or that it made the deal. */
        const kept = (e: P.PipelineEntry, more: { introId?: string } = {}) => {
          const beside = { mark: true as const, ...more, ...(opened ? { opened } : {}) };
          if (was && there === e) P.keepUndo(e, was, nowMs, beside);
          else (P.madeUndo(e, nowMs), Object.assign(e.markUndo!, beside));
        };
        if (asks) {
          // An ask for an intro, or a note to a fractional who held a seat there: the deal is Sent and waits on them, with
          // who was asked and when, and a day to nudge them (lib/pipeline.ts askIntro).
          const peer = peerAt(seed, s, me.id, cid, to.name);
          const introducer = peer ? { memberId: peer.memberId } : { name: to.name ?? null, role: to.role ?? null, ...(to.google ? { google: true } : {}) };
          const { intro, entry: e, created, again } = P.askIntro(log, { introId: newId(), entryId: newId(), companyId: cid, introducer, source, nowMs, conversationId: peer?.conversationId });
          if (a.week === true) P.weekOn(e, nowMs);
          const who = to.name ? T.firstName(to.name) : "them";
          if (a.mark) kept(e, again ? {} : { introId: intro.id });
          return tell(e, (d) => d.stage === "sent" && d.due ? `Merlin reminds you${to.name ? ` about ${who}` : ""} on ${P.shortDay(d.due)}.` : stageWas !== d.stage ? stands(d, "sent", "Moved to Sent.") : `You asked ${who}.`);
        }
        const { entry: e, created } = P.openEntry(log, { id: newId(), companyId: cid, channel, to, source, via: "note", nowMs });
        if (a.week === true) P.weekOn(e, nowMs);
        if (a.mark) {
          // The member's own "Mark as sent": kept a few minutes for Undo, and said as what happened to the deal.
          kept(e);
          return tell(e, (d) => (created || stageWas !== d.stage ? stands(d, "sent", "Moved to Sent.") : d.stage === "sent" ? (firstReplyOn() ? `Your note${to.name ? ` to ${callName(to.name)}` : ""} is saved as sent.` : "Logged at Sent.") : `This deal stays at ${P.STAGE_WORDS[d.stage]}.`));
        }
        return created ? `Added to your pipeline, with a reminder to follow up in ${a.week === true ? "a week" : "3 business days"}.` : "Logged in your pipeline.";
      }
      case "pipeline.add": {
        // From a list (the workbench): each company the member can see waits at Target. A locked one is skipped and said.
        const raw = Array.isArray(a.companyIds) ? a.companyIds.filter((x): x is string => typeof x === "string") : [];
        const ids = [...new Set(raw)].slice(0, P.PIPELINE_ADD_MAX);
        if (!ids.length) throw new ActionError("Pick the companies to add first.");
        let added = 0;
        let woke = 0;
        let had = 0;
        let locked = 0;
        let gone = 0;
        const n0 = log.entries.length;
        for (const pub of ids) {
          const cid = companyOf(pub);
          if (!cid) {
            gone++;
            continue;
          }
          if (T.identityHidden(g, s, idx, tracks, me, cid)) {
            locked++;
            continue;
          }
          const r = P.addEntry(log, { id: newId(), companyId: cid, nowMs, source: a.from === "crystal" && crystal.has(cid) ? "crystal" : "record", wake: p2 });
          if (r.created) (added++, fresh.push(r.entry.id));
          else if (r.woke) woke++;
          else had++;
        }
        const parts = [
          added ? `Added ${added === 1 ? "1 company" : `${withCommas(added)} companies`} to your pipeline${begins ? "" : ` as ${added === 1 ? "a target" : "targets"}`}.` : "",
          woke ? `${woke === 1 ? "1 company is" : `${withCommas(woke)} companies are`} back in your pipeline.` : "",
          had ? `${had === 1 ? "1 was" : `${had} were`} in it already.` : "",
          locked ? `${locked === 1 ? "1 is" : `${locked} are`} still locked: open ${locked === 1 ? "it" : "them"} first.` : "",
          gone ? `${gone === 1 ? "1 isn't" : `${gone} aren't`} on Merlin anymore.` : "",
        ].filter(Boolean);
        if (!added && !woke && !had) throw new ActionError(parts.join(" ") || "Nothing to add.");
        return `${parts.join(" ")}${p2 ? roomWords(n0 + added - log.entries.length) : ""}`;
      }
      case "pipeline.deal": {
        // Add a deal by hand (the Pipeline page's Add a deal): any company the member can see, at the stage they pick, with what they typed.
        const cid = companyOf(a.companyId);
        if (!cid) throw new ActionError("That company isn't on Merlin anymore. Add it from its website.");
        if (T.identityHidden(g, s, idx, tracks, me, cid)) throw new ActionError("Open the company first. Then add the deal.");
        const v = P.cleanValue(a.value);
        if (v.error) throw new ActionError(v.error);
        if (a.stage !== undefined && !P.isMoveStage(a.stage)) throw new ActionError("Pick a stage: Target, Sent, Replied, Meeting, Proposal, Won, Lost or Not now.");
        // Checked before anything is added: a price typed wrong adds no deal.
        const t = p2 && a.stage === "proposal" && a.terms ? P.cleanTerms(a.terms, myDay(), {}) : null;
        if (t && "error" in t) throw new ActionError(t.error);
        const n0 = log.entries.length;
        const { entry: e, created, woke, saved } = P.addDeal(log, { id: newId(), companyId: cid, nowMs, stage: a.stage, value: v.value ?? null, pitch: P.cleanPitch(a.pitch), wake: p2 });
        if (t && (created || (woke && e.stage === "proposal"))) P.setTerms(e, t, nowMs, myDay());
        if (woke) return `Back in your pipeline, at ${P.STAGE_WORDS[e.stage]}.`;
        if (!created) return `It's in your pipeline already, at ${P.STAGE_WORDS[e.stage]}${saved ? ", and what you typed is saved" : ""}.`;
        const room = p2 ? roomWords(n0 + 1 - log.entries.length) : "";
        return tell(e, (d) => `${p2 ? "Added to your Pipeline" : `Added at ${P.STAGE_WORDS[d.stage]}`}.${room}`);
      }
      case "pipeline.value": {
        // What the deal is worth a month, and the seat pitched: the member's own words, changed on the card.
        const e = entry(a.id);
        const v = a.value === undefined ? { value: undefined } : P.cleanValue(a.value);
        if (v.error) throw new ActionError(v.error);
        // Only what changed is sent, with what the form showed for it: a page left open never puts an old price back over a newer one.
        if (a.value !== undefined) shown(a.was?.value, e.value?.amount ?? null, v.value?.amount ?? null);
        if (a.pitch !== undefined) shown(a.was?.pitch, e.pitch ?? null, P.cleanPitch(a.pitch));
        let changed = false;
        keep(e, () => (changed = P.setDeal(e, { value: v.value, pitch: a.pitch === undefined ? undefined : P.cleanPitch(a.pitch) }, nowMs)));
        if (!changed) return "Nothing to change.";
        return v.value ? `Saved: ${P.monthWords(v.value.amount)}.` : v.value === null ? "Price removed." : "Saved.";
      }
      case "pipeline.unsent": {
        // Undo "Mark as sent": the deal as it was before the tap, or out of the pipeline when the tap created it.
        for (const e of log.entries) if (e.markUndo?.mark && (a.ids ?? [a.id]).includes(e.id) && (typeof a.at !== "string" || P.undoAtOf(e.markUndo) === a.at)) backed.push({ id: e.id, company: T.pubId(e.companyId), at: P.undoAtOf(e.markUndo) });
        if (p2) {
          const back = log.entries.flatMap((e) => (e.markUndo?.company && (a.ids ?? [a.id]).includes(e.id) && (typeof a.at !== "string" || P.undoAtOf(e.markUndo) === a.at) ? [{ e, now: e.companyId, ...e.markUndo.company }] : []));
          const said = undoNew(log, a.ids ?? [a.id], a.at, nowMs);
          for (const b of back) {
            if (b.e.markUndo) continue;
            if (b.fixed) putCompany(s, b.fixed);
            if (b.client) naming!.putClient(s, me.id, b.client, b.now);
          }
          return said;
        }
        const e = entry(a.id);
        // `at`: the tap this button was under. A newer one, on another screen, is never taken back by it.
        const newer = typeof a.at === "string" && !!e.markUndo && P.undoAtOf(e.markUndo) !== a.at;
        const was = newer ? (e.markUndo!.move ? "moved" : null) : P.undoMark(log, e, nowMs);
        if (was === "moved") throw new ActionError("That deal has moved on, so nothing changed.");
        if (!was) throw new ActionError(TOO_LATE);
        return was === "gone" ? "Removed from your pipeline." : `Moved back to ${P.STAGE_WORDS[was.stage]}.`;
      }
      case "pipeline.plan": {
        // Home's "Your first reply": the answer to its question, on the deal as the card had it. A deal that has moved on since keeps its place.
        const e = entry(a.id);
        const key = typeof a.key === "string" && ROW_KEY.test(a.key) ? a.key : undefined;
        if (!P.PLAN_DOS.includes(a.do)) throw new ActionError("Pick an answer.");
        const msgAt = e.conversationId ? rep0.get(e.conversationId) : undefined;
        if (!P.planTap(log, e, { do: a.do, seen: String(a.seen ?? ""), key, ...(typeof a.due === "string" ? { due: a.due } : {}), sig: { ...sig0.get(e.companyId), ...(msgAt ? { msgAt } : {}) } }, nowMs, p2 ? myDay() : null)) movedOn(e.companyId, e.stage);
        if (a.do === "wait" || a.do === "talk") return "Saved.";
        if (a.do === "later") return dueWords(e, (day) => `Snoozed to ${day}.`);
        const put = e.stage;
        return tell(e, (d) => stands(d, put, `Moved to ${P.STAGE_WORDS[put]}.`));
      }
      case "pipeline.opened": {
        // A note from "Your first reply", opened or copied: kept until they say whether it went out. Off the plan nothing is kept.
        const cid = companyOf(a.companyId);
        const at = log.opened?.find((x) => x.companyId === cid);
        if (typeof a.no === "boolean") {
          if (a.no) asDrawn(cid, a.seen);
          if (at && a.no) at.no = new Date(nowMs).toISOString();
          else if (at) delete at.no;
          return a.no ? "Saved." : "It's back.";
        }
        if (!cid || !planTrial(s, me.id, nowMs) || T.identityHidden(g, s, idx, tracks, me, cid)) return "";
        const deal = a.follow ? entry(a.follow) : null;
        const follow = deal?.companyId === cid ? deal : null;
        const to = P.cleanTo(a.to);
        if (to.name && T.removedAt(s, cid, to.name)) delete to.name;
        // Someone from the member's Google goes when Google does, so the mark is put on here: a page can leave it off.
        if (follow?.to.google || log.intros.find((i) => i.id === follow?.introId)?.introducer.google || (to.name && onlyInGoogle(s, me.id, to.name))) to.google = true;
        P.noteOpened(log, { companyId: cid, to, ...(P.isChannel(a.channel) ? { channel: a.channel } : {}), ...(a.intro ? { intro: true } : {}), ...(typeof a.route === "string" && a.route ? { route: a.route.slice(0, 200) } : {}), ...(follow ? { follow: follow.id } : {}) }, nowMs);
        return "";
      }
      case "pipeline.followed": {
        const e = entry(a.id);
        asDrawn(e.companyId, a.seen);
        // The new Pipeline: a note to one that went quiet opens it again where it was.
        const woke = p2 && e.stage === "quiet";
        if (!P.isOpen(e.stage) && !woke) throw new ActionError("That deal isn't open anymore.");
        // Said twice in half an hour is one follow-up. An answer to a reply that came since is not the same word again.
        const nudge = !!P.openAsk(log, e);
        if (!woke && P.sameNote(e, nowMs, nudge) && !((p2 || firstReplyOn()) && (e.dates.replied ?? "") > P.lastSend(e, nudge))) return "Logged.";
        if (woke && P.otherOpen(log, e)) throw new ActionError(TWO_OPEN);
        const was = P.beforeTap(e);
        if (woke) P.reopenEntry(e, nowMs);
        // Asked about a month that passed: the card on Today is dealt with.
        if (p2) P.sawSlip(e, myDay());
        P.followedUp(e, "note", nowMs, nowMs, nudge ? "nudge" : "you");
        const opened = P.dropOpened(log, e.companyId);
        // The member's own tap: taken back for a few minutes, as "Mark as sent" is.
        P.keepUndo(e, was, nowMs, opened ? { opened } : {});
        return dueWords(e, (day) => `Merlin nudges you again on ${day} if they haven't replied.`);
      }
      case "pipeline.snooze": {
        const e = entry(a.id);
        if (!P.isOpen(e.stage)) throw new ActionError("That deal isn't open anymore.");
        keep(e, () => P.snoozeFollowUp(e, a.tomorrow ? 1 : P.SNOOZE_FOLLOW_UP_DAYS, nowMs, myDay()));
        return dueWords(e, (day) => `Snoozed to ${day}.`);
      }
      case "pipeline.hideLate": {
        // Home's Late card: "Hide this" on one deal, "Clear all" on every row shown, and Undo. Kept per member, deal and move.
        const ids = (Array.isArray(a.ids) ? a.ids : []).slice(0, 50).map(String);
        if (!ids.length) throw new ActionError("Pick a deal.");
        const es = ids.map((id) => entry(id));
        for (const e of es) {
          if (a.undo) delete e.lateOff;
          else e.lateOff = P.lateSig(e);
        }
        if (a.undo) return es.length === 1 ? "It's back." : "They're back.";
        return es.length === 1 ? "Hidden until its next move changes." : "Late moves hidden.";
      }
      case "pipeline.hideRow": {
        // Home's Follow up: a row about an event (a proposal opened, an intro ask, a case study read) taken off, or back. The member's own.
        const key = String(a.key ?? "");
        if (!ROW_KEY.test(key)) throw new ActionError("That row isn't there anymore.");
        P.hideRow(log, key, !!a.undo, nowMs);
        // The new Home: "Not now" on the company of their first note puts that note away in the guided session too.
        const f = s.profiles[me.id]?.firstday;
        const own = log.entries.find((e) => waitKey(e.id) === key);
        const x = s.profiles[me.id]?.session;
        if (own && x && f?.to?.co === own.companyId && home4For(seed, s, me)) x.never = [...(x.never ?? []).filter((k) => k !== "note"), ...(a.undo ? [] : ["note" as const])];
        return a.undo ? "It's back." : "Hidden.";
      }
      case "pipeline.done": {
        const e = entry(a.id);
        let said = "";
        keep(e, () => {
          if (p2) P.sawSlip(e, myDay());
          said = P.doneMove(e, nowMs) ?? "";
        });
        if (!said) throw new ActionError("That deal has no move to mark done.");
        if (said.startsWith("Merlin nudges")) return dueWords(e, (day) => `Merlin nudges you again on ${day}.`);
        const put = e.stage;
        const words = said;
        return tell(e, (d) => stands(d, put, words));
      }
      case "pipeline.close": {
        const e = entry(a.id);
        if (a.stage !== "lost" && a.stage !== "notnow") throw new ActionError("Pick Lost or Not now.");
        if (e.stage === "won") throw new ActionError("That one is won.");
        const stage = a.stage;
        keep(e, () => (P.closeEntry(e, stage, nowMs), closes(e)));
        return shut(a.stage === "lost" ? "Marked lost." : "Marked not now.", e);
      }
      case "pipeline.reopen": {
        const e = entry(a.id);
        shown(a.from, e.stage);
        if (p2 && P.otherOpen(log, e)) throw new ActionError(TWO_OPEN);
        let back = false;
        keep(e, () => (back = P.reopenEntry(e, nowMs)));
        if (!back) throw new ActionError("That one is still open.");
        const put = e.stage;
        return tell(e, (d) => stands(d, put, `Back to ${P.STAGE_WORDS[put]}.`));
      }
      case "pipeline.move": {
        // The member moves it by hand, to any stage but Went quiet (Merlin's), on every plan.
        const e = entry(a.id);
        if (!P.isMoveStage(a.stage)) throw new ActionError("Pick a stage: Target, Sent, Replied, Meeting, Proposal, Won, Lost or Not now.");
        if (e.stage === a.stage) return `It's at ${P.STAGE_WORDS[e.stage]} already.`;
        const stage = a.stage;
        // Off Won its terms go: only from a page that showed it there, never from one left open since before it was won.
        if (e.stage === "won" && a.from !== "won") throw new ActionError("That deal is won now. Reload the page to move it.");
        if (p2 && e.stage === "won" && (stage === "lost" || stage === "notnow")) throw new ActionError("That one is won.");
        shown(a.from, e.stage);
        if (p2 && !P.isOpen(e.stage) && P.isOpen(stage) && P.otherOpen(log, e)) throw new ActionError(TWO_OPEN);
        // Won by hand, from a menu or the member's own assistant: the price it had is what it pays.
        P.undoable(e, nowMs, () => (p2 && stage === "won" ? P.signDeal(e, null, nowMs) : P.moveEntry(e, stage, nowMs), closes(e)));
        if (!p2 && e.markUndo && P.undoAtOf(e.markUndo) === tap) e.markUndo.move = true;
        if (stage === "won") return p2 && e.won ? `Moved to Won, at ${P.payWords(e.won)}.` : "Moved to Won. Add the terms and your role when you're ready.";
        const words = shut(`Moved to ${P.STAGE_WORDS[stage]}.`, e);
        return tell(e, (d) => stands(d, stage, words));
      }
      case "pipeline.correct": {
        const e = entry(a.id);
        const sig = sig0.get(e.companyId) ?? {};
        const msgAt = e.conversationId ? rep0.get(e.conversationId) : undefined;
        if (!P.correctEntry(e, msgAt ? { ...sig, msgAt } : sig, nowMs)) throw new ActionError("There's nothing Merlin detected to take back here.");
        return `Back to ${P.STAGE_WORDS[e.stage]}.`;
      }
      case "pipeline.remove": {
        if (Array.isArray(a.ids)) {
          // Undo of a list just added: only what is still as it was added. A deal the member did something with since stays.
          const ids = new Set(a.ids.filter((x): x is string => typeof x === "string").slice(0, P.PIPELINE_ADD_MAX));
          const out = log.entries.filter((e) => ids.has(e.id) && e.stage === "reach" && !e.notes.length && !e.value && !e.pitch && !e.introId && !e.route && !e.conversationId && nowMs - Date.parse(e.createdAt) < 30 * 60_000);
          if (!out.length) throw new ActionError(TOO_LATE);
          for (const e of out) log.entries.splice(log.entries.indexOf(e), 1);
          const n = out.length === 1 ? "1 company" : `${withCommas(out.length)} companies`;
          return begins ? `Took ${n} out of your pipeline.` : `${n} taken out of your targets.`;
        }
        const e = entry(a.id);
        if (e.stage === "won") throw new ActionError("A won deal stays in your pipeline.");
        log.entries.splice(log.entries.indexOf(e), 1);
        for (const i of log.intros) if (i.entryId === e.id) delete i.entryId;
        // What a signature taken back left in the member's own Money goes with it.
        dropDeal(s, me.id, e.id);
        if (log.opened) log.opened = log.opened.filter((o) => o.follow !== e.id);
        return "Taken out of your pipeline.";
      }
      case "pipeline.note": {
        const e = entry(a.id);
        const id = p2 ? tapId(a.tap) ?? newId() : undefined;
        // The same form sent again, its first answer lost on the way: one note, with the words it has now.
        const kept = id ? e.notes.find((n) => n.id === id) : undefined;
        if (p2 && !kept && e.notes.length >= P.PIPELINE_LIMITS.notes) throw new ActionError(P.NOTES_FULL);
        const text = P.cleanNote(a.text);
        if (kept && text) P.setNote(e, id!, text, nowMs);
        else if (!P.addNote(e, a.text, nowMs, id)) throw new ActionError("Write a note first.");
        return "Only you see this note.";
      }
      case "pipeline.won": {
        const e = entry(a.id);
        if (e.stage !== "won") throw new ActionError("Move it to Won first. Merlin also marks a deal won when the proposal is signed, or when you add your role there.");
        const w = P.cleanWon(a, nowMs);
        if (!w.terms) throw new ActionError(w.error!);
        // The terms the form showed: others were saved meanwhile (another device, a proposal they signed), and these would take their place.
        const t: Partial<P.WonTerms> = { ...e.won };
        delete t.at;
        if (JSON.stringify(t) !== JSON.stringify(w.terms)) shown(a.seen, e.won?.at ?? null);
        // The member's own Money: what this deal was signed as, before the deal says something newer.
        tieDeal(s, me.id, e, myDay());
        // With Money on it has an Undo of its own, so an earlier tap's Undo there never takes this price back.
        const set = () => P.setWonTerms(e, w.terms!, nowMs);
        if (P.moneyOn()) keep(e, set);
        else set();
        return `Saved: ${P.payWords(w.terms)}.`;
      }
      case "pipeline.seat": {
        const e = entry(a.id);
        const sid = [...g.engagements.keys()].find((x) => T.pubId(x) === String(a.engagementId ?? ""));
        const seat = sid ? g.engagements.get(sid) : undefined;
        if (!seat || seat.companyId !== e.companyId || T.seatHolder(s, idx, seat.id, T.valueOf(seat, s, "operator"))?.id !== me.id)
          throw new ActionError("That isn't your seat at this company.");
        e.seatId = seat.id;
        (e.seen.seats ??= []).includes(seat.id) || e.seen.seats.push(seat.id);
        if (e.stage !== "won") {
          // Their own seat there: the win itself.
          const sig: P.CompanySignals = { seats: e.seen.seats.filter((x) => x !== seat.id).concat(seat.id) };
          e.seen.seats = e.seen.seats.filter((x) => x !== seat.id);
          P.detectEntry(e, sig, nowMs);
        }
        e.updatedAt = new Date(nowMs).toISOString();
        return "Your seat is confirmed by this win.";
      }
      case "pipeline.intro": {
        // The member asked the other member in this conversation for an intro at the seat's company.
        const c = (s.conversations ?? []).find((x) => x.id === String(a.conversationId ?? ""));
        if (!c || (c.a !== me.id && c.b !== me.id)) throw new ActionError("That conversation isn't there anymore.");
        if (!c.about.companyId) throw new ActionError("This conversation is about no company. Ask about a company's seat to log an intro.");
        const other = c.a === me.id ? c.b : c.a;
        if ((s.blocks?.[other] ?? []).includes(me.id)) throw new ActionError(NOT_TAKING);
        const at0 = c.messages.find((m) => m.by === me.id)?.at;
        const first = T.firstName(idx.byId.get(other)?.name ?? "They");
        const { intro, again } = P.askIntro(log, { introId: newId(), entryId: newId(), companyId: c.about.companyId, introducer: { memberId: other }, nowMs, conversationId: c.id });
        // Asked when the member's first message there went, so an answer already in is seen at once.
        if (!again && at0 && at0 < intro.askedAt) intro.askedAt = at0;
        return again ? "That ask is logged already." : `${first} can see your ask here, and either of you can mark it made.`;
      }
      case "pipeline.introMark": {
        const status = a.status === "made" || a.status === "declined" || a.status === "asked" ? a.status : null;
        if (!status) throw new ActionError("Pick made or declined.");
        // The member's own ask, or one another member asked of them.
        let intro = log.intros.find((i) => i.id === String(a.id ?? ""));
        let askerId = me.id;
        let by: "asker" | "introducer" = "asker";
        if (!intro)
          for (const [mid, other] of Object.entries(s.pipeline ?? {})) {
            const hit = (other.intros ?? []).find((i) => i.id === String(a.id ?? "") && i.introducer.memberId === me.id);
            if (hit) (intro = hit), (askerId = mid), (by = "introducer");
          }
        if (!intro) throw new ActionError("That intro isn't there anymore.");
        P.markIntro(intro, status, by, nowMs);
        const waits = (s.pipeline[askerId]?.entries ?? []).find((x) => x.introId === intro!.id && (x.stage === "sent" || x.stage === "reach"));
        if (waits) P.introAnswered(waits, status, nowMs, p2 ? localDay(nowMs, zoneOf(s, askerId)) : undefined);
        // Made, to a company: the asker's pipeline has it at Sent, through the intro.
        if (!waits && status === "made" && intro.companyId && g.companies.has(intro.companyId)) {
          const alog = (s.pipeline[askerId] ??= P.emptyPipeline());
          const { entry: e } = P.openEntry(alog, { id: newId(), companyId: intro.companyId, channel: "intro", to: {}, source: "intro", via: by === "introducer" ? "message" : "you", nowMs, introId: intro.id });
          e.introId ??= intro.id;
          intro.entryId = e.id;
        }
        const first = T.firstName(idx.byId.get(askerId)?.name ?? "They");
        return status === "made" ? (by === "introducer" ? `${first} sees the intro is made.` : "The intro is in your pipeline.") : status === "declined" ? "Marked declined." : "Back to asked.";
      }
      default:
        throw new ActionError(UNKNOWN);
    }
  };
  let message = await T.mutate((s, seed): string => {
    const starts = p2 && P.biOn() && pipeStartFor(seed, s, me0);
    if (a.type === "pipeline.begun" && !starts) throw new ActionError(UNKNOWN);
    const had = !!s.pipeline?.[me0.id]?.entries.length;
    const said = change(s, seed);
    if (starts) keepBegun(s.pipeline![me0.id], had, tap);
    // A deal that stopped being won: what it was signed as counts nowhere in the member's own Money from this very save on.
    noteTakenBack(s, me0.id);
    return said;
  });
  // What Merlin sees moves it on at once (a new entry's first look at the member's seats there, say).
  await detectNow(me0.id, nowMs, whole ? (log) => undoSeenToo(log, before, tap, nowMs) : undefined).catch(() => 0);
  // A mark taken back takes back what their workflows began because of it: a reminder, a wait, a note still to approve.
  const gone = backed.length ? ((left) => backed.filter((b) => !left?.some((e) => e.id === b.id && e.markUndo && P.undoAtOf(e.markUndo) === b.at)))((await loadState()).pipeline?.[me0.id]?.entries) : [];
  if (gone.length) await (await import("./workflows/graphRun")).afterMarkUndo(me0.id, gone, nowMs);
  // The member's own Mark as sent: their workflows that start with "I mark a note sent" run (a reminder to follow up, say). Never sends anything.
  if (a.type === "pipeline.sent" && a.mark) await everyones(() => markedEvent(me0.id, String(a.companyId ?? ""), nowMs)).catch(() => 0);
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s)!;
  // The words are about the deal as it stands now, and Undo is only for what this tap changed: never the last change of another device.
  const mine = s.pipeline?.[me.id]?.entries ?? [];
  for (const { id, say } of after) {
    const d = mine.find((e) => e.id === id);
    if (d) message = say(d);
  }
  const ids = mine.filter((e) => e.markUndo && P.undoAtOf(e.markUndo) === tap).map((e) => e.id);
  return { message, pipeline: pipelineViewOf(seed, s, me, nowMs), ...(ids.length ? { tap: { at: tap, ids } } : {}), ...(a.type === "pipeline.add" ? { made: fresh } : {}) };
}

/** "I mark a note sent" (lib/workflows, RN_WORKFLOWS_V2): one event for the company the member marked, named as they see it. */
async function markedEvent(memberId: string, pub: string, nowMs: number): Promise<number> {
  const { runEvents, workflowsOn } = await import("./workflows/run");
  if (!workflowsOn() || !pub) return 0;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  if (!(s.workflows?.[memberId]?.graphs ?? []).some((g) => g.on && g.live?.nodes.some((n) => n.type === "trig.marked" && n.on))) return 0;
  const g = T.graph(seed, s);
  const cid = [...g.companies.keys()].find((x) => T.pubId(x) === pub);
  const me = T.memberIndex(seed, s).byId.get(memberId);
  if (!cid || !me || T.identityHidden(g, s, T.memberIndex(seed, s), T.tracksOf(seed, s), me, cid)) return 0;
  const name = g.companies.get(cid)?.name || "a company";
  const at = new Date(nowMs).toISOString();
  return runEvents([{ memberId, key: `marked:${pub}:${at.slice(0, 16)}`, trigger: "marked" as never, at, companyId: cid, line: `You sent a note to ${name}`, href: `/?c=${encodeURIComponent(pub)}`, fn: null }], undefined, nowMs);
}

/** The admin's numbers (lib/pipeline.ts outcomeStats) on the committed state: counts and sums only, never a name, company or note. */
export async function outcomeStatsNow(nowMs = Date.now()): Promise<P.OutcomeStats> {
  return P.outcomeStats(await loadState(), nowMs);
}
