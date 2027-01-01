/**
 * The weekly pulse on the server (RN_PULSE): the member's own, on the plan with Evidence Bank (the trial counts).
 *
 *   pulseView     their clients and each one's newest week
 *   sayYes        "Read my Coppervale Health calls every week": from now on, and since when
 *   turnOff       stops at once, a reading under way included. The weeks and the wins stay
 *   readNow       reads this week's calls with the client that were not read yet
 *   thisCall      "Was this Coppervale Health?" answered
 *   changeLine, addLine, putIn, whoSaid, setGoal, setHow, addPerson, removePerson
 *   sendWeek      the email, to the people tapped. Nothing goes any other way
 *   keepWeek      no email: the week's lines go to the record of wins
 *   saveOwnWeek   the member's own Claude or ChatGPT read the calls: no yes and no cost here
 *
 * Reading is lib/pulse/read.ts; which call is whose, lib/pulse/find.ts. The words of a call are never written anywhere.
 */
import { randomBytes } from "crypto";
import { loadSeed, loadState, memberByToken, tableInternals as T, zoneOf, type Member, type Seed, type State } from "../table";
import { upgradeUrl } from "../plan";
import { publicBase } from "../links";
import { localDay } from "../localDay";
import { cleanAnswer } from "../evidence/draft";
import { CLOSE_EVIDENCE, caseParts } from "../evidence/store";
import { EvidenceProblem, agentWord } from "../evidence/types";
import { GranolaProblem, granolaTranscript, linkOf, weekNotes, type NotedCall } from "../granola";
import { aiConfigured } from "../proposals/aiConfig";
import { budgetOf, usedUpWords } from "../proposals/aiUsage";
import { emailEnabled, sendEmail } from "../email";
import { paidOk, recordedRun } from "../worker/runs";
import { clientRefIn, printable, saveWinsIn, type ClientRef, type NewWin } from "../wins/store";
import { clientFor, isDay } from "../wins/types";
import { pulseAutoOn, pulseOn } from "./flags";
import { leftKind } from "./check";
import { isOneToOne, whichCall, type ClientNames } from "./find";
import { weekEmail } from "./mail";
import { readWeek, tidy, type Goal } from "./read";
import {
  PULSE_KEEP as K,
  goesOut,
  checkFirst,
  goingAt,
  mailOf,
  nothingLeft,
  rangeWords,
  weekOf,
  type LineKind,
  type LineState,
  type PulseClient,
  type PulseState,
  type PulseView,
  type PulseWeek,
  type SendHow,
  type WeekLine,
  type WeekPraise,
} from "./types";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const newId = (p: string) => `${p}_${randomBytes(9).toString("base64url")}`;
const oneLine = (raw: unknown, max: number) => cleanAnswer(raw, max).replace(/\s*\n\s*/g, " ");
const firstOf = (name: string) => name.trim().split(/\s+/)[0] || "you";

export const PULSE_WORDS = {
  off: "That didn't go through. Refresh the page and try again.",
  client: "Pick the client first.",
  gone: "That client isn't in your weekly updates anymore.",
  week: "That week isn't here anymore. Refresh the page.",
  line: "That line isn't here anymore. Refresh the page.",
  what: "Say what happened.",
  granola: "Connect Granola first, so Merlin can find the calls.",
  yes: "Say yes to reading this client's calls first.",
  reader: "Merlin can't read calls right now. Try again tomorrow.",
  busy: "Merlin is reading this week now. Give it a minute.",
  failed: "Merlin couldn't read this week's calls. Try again in a few minutes.",
  went: "This week's email went out already.",
  person: "Add their name and their work email.",
  people: `You can add ${K.people} people at one client.`,
  clients: `You can follow ${K.clients} clients. Turn one off to add another.`,
  own: "That's your own email. Add the person at your client.",
  stopped: (n: string) => `${n} stopped these emails.`,
  who: "Pick who gets it.",
  empty: "This week has nothing to send yet.",
  mail: "The email didn't go out. Try again in a few minutes.",
  mailOff: "Merlin can't send email right now.",
  reply: "Add your email to your profile first, so replies reach you.",
} as const;

export class PulseProblem extends EvidenceProblem {}

export const pulseOf = (s: State, memberId: string): PulseClient[] => s.pulse?.[memberId] ?? [];
const bagOf = (s: State): PulseState => (s.pulse ??= {});
const granolaLinked = (s: State, memberId: string): boolean => !!linkOf(s, memberId);

function gate(s: State, memberId: string, nowMs: number, origin?: string): void {
  if (!pulseOn()) throw new PulseProblem(PULSE_WORDS.off);
  if (!T.closeNow(s, memberId, nowMs)) throw new PulseProblem(CLOSE_EVIDENCE, 403, upgradeUrl((publicBase() ?? origin ?? "").replace(/\/$/, ""), "evidence"));
}
function meOf(seed: Seed, s: State, token: string | null): Member {
  const me = memberByToken(seed, token, s);
  if (!me) throw new PulseProblem("You're signed out. Sign in again to see your Evidence Bank.", 401);
  return me;
}
function clientOf(s: State, memberId: string, id: unknown): PulseClient {
  const c = pulseOf(s, memberId).find((x) => x.id === id);
  if (!c) throw new PulseProblem(PULSE_WORDS.gone, 404);
  return c;
}
/** The newest week, the only one a member works on. */
function weekIn(c: PulseClient, id: unknown): PulseWeek {
  const w = c.weeks.at(-1);
  if (!w || w.id !== id) throw new PulseProblem(PULSE_WORDS.week, 404);
  return w;
}

/* ---------- the view ---------- */

/** The week as it may be printed, on the page and in the email: nobody's name who asked for it to go, or is in California. */
function printed(seed: Seed, s: State, c: PulseClient, w: PulseWeek | undefined): { goal: string; week: PulseWeek | null } {
  const { t, who } = printable(seed, s, c, [c.goal, ...(w ? [...w.lines.flatMap((l) => [l.what, l.detail, l.person, l.due]), ...w.praise.flatMap((p) => [p.quote, p.by]), ...w.calls.flatMap((x) => [x.title, ...x.names]), ...w.ask.map((x) => x.title), ...w.left.map((x) => x.what)] : [])]);
  const goal = t(c.goal ?? "");
  if (!w) return { goal, week: null };
  const week: PulseWeek = {
    ...w,
    ask: w.ask.map((x) => ({ ...x, title: t(x.title) })),
    left: w.left.map((x) => (x.what ? { ...x, what: t(x.what) } : x)),
    calls: w.calls.map((x) => ({ ...x, title: t(x.title), names: x.names.filter((n) => t(n) === n) })),
    lines: w.lines.map((l) => {
      const { person, ...rest } = l;
      return { ...rest, what: t(l.what), ...(l.detail ? { detail: t(l.detail) } : {}), ...(l.due ? { due: t(l.due) } : {}), ...(person && t(person) === person ? { person } : {}) };
    }),
    praise: w.praise.map((p) => ({ ...p, quote: t(p.quote), ...(p.by ? { by: who(p.by) } : {}) })),
  };
  return { goal, week };
}

export function pulseViewIn(seed: Seed, s: State, memberId: string): PulseView {
  return {
    reads: aiConfigured(),
    granola: granolaLinked(s, memberId),
    auto: pulseAutoOn(),
    clients: pulseOf(s, memberId).map((c) => {
      const { goal, week: w } = printed(seed, s, c, c.weeks.at(-1));
      return {
        id: c.id,
        companyId: c.companyId ? T.pubId(c.companyId) : null,
        name: c.name,
        on: c.on,
        goal,
        people: c.people.map((p) => ({ id: p.id, name: p.name, email: p.email, stopped: !!p.stoppedAt })),
        seen: c.seen.filter((x) => !c.people.some((p) => p.email === x.email)),
        send: c.send === "auto" && !pulseAutoOn() ? "check" : c.send,
        autoTo: pulseAutoOn() ? autoPeople(c).map((p) => p.id) : [],
        week: w
          ? {
              id: w.id,
              range: rangeWords(w),
              state: w.state,
              calls: w.calls,
              ask: w.ask,
              lines: w.lines,
              praise: w.praise,
              left: w.left,
              sentTo: [...new Set(w.sent.map((x) => x.name))],
              sentAt: w.sent.at(-1)?.at ?? null,
              by: w.by === "agent" ? (w.app ?? "Your agent") : "Merlin",
              goesAt: pulseAutoOn() ? goingAt(c, w) : null,
            }
          : null,
      };
    }),
  };
}
type Opts = { origin?: string };
export async function pulseView(token: string | null, o: Opts = {}, nowMs = Date.now()): Promise<PulseView> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  gate(s, me.id, nowMs, o.origin);
  return pulseViewIn(seed, s, me.id);
}
/** A change the member made: checked, done, and the page's new view. */
async function change<R extends object>(token: string | null, o: Opts, nowMs: number, f: (s: State, me: Member, seed: Seed) => R | void): Promise<PulseView & R> {
  return T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    gate(s, me.id, nowMs, o.origin);
    const r = f(s, me, seed) ?? ({} as R);
    return { ...pulseViewIn(seed, s, me.id), ...(r as R) };
  });
}

/* ---------- a client's yes ---------- */

function recordFor(s: State, memberId: string, at: ClientRef): PulseClient {
  const list = (bagOf(s)[memberId] ??= []);
  let c = clientFor(list, at);
  if (!c) {
    if (list.length >= K.clients) throw new PulseProblem(PULSE_WORDS.clients, 409);
    c = { id: newId("pc"), ...(at.companyId ? { companyId: at.companyId } : {}), name: at.name, on: false, names: [], people: [], seen: [], send: "check", weeks: [] };
    list.push(c);
  } else if (at.companyId && !c.companyId) {
    c.companyId = at.companyId;
    c.name = at.name;
  }
  return c;
}
export async function sayYes(token: string | null, a: { company?: unknown; client?: unknown }, o: Opts = {}, nowMs = Date.now()) {
  return change(token, o, nowMs, (s, me, seed) => {
    if (!granolaLinked(s, me.id)) throw new PulseProblem(PULSE_WORDS.granola, 409);
    const at = clientRefIn(seed, s, me.id, { company: a.company, name: a.client });
    if (!at) throw new PulseProblem(PULSE_WORDS.client);
    const c = recordFor(s, me.id, at);
    if (!c.on) {
      c.on = true;
      c.yesAt = iso(nowMs);
      delete c.offAt;
    }
    return { clientId: c.id };
  });
}
export async function turnOff(token: string | null, id: unknown, o: Opts = {}, nowMs = Date.now()) {
  return change(token, o, nowMs, (s, me) => {
    const c = clientOf(s, me.id, id);
    if (c.on) {
      c.on = false;
      c.offAt = iso(nowMs);
      if (c.send === "auto") checkFirst(c);
    }
  });
}
/** The client's weeks and people, gone. Their wins stay in the record of wins. */
export async function forgetClient(token: string | null, id: unknown, o: Opts = {}, nowMs = Date.now()) {
  return change(token, o, nowMs, (s, me) => {
    const c = clientOf(s, me.id, id);
    const left = pulseOf(s, me.id).filter((x) => x !== c && x.id !== c.id);
    if (left.length) bagOf(s)[me.id] = left;
    else delete bagOf(s)[me.id];
  });
}

/* ---------- what they set out to do ---------- */

const SCOPE = /\b(scope|deliverable|objective|outcome|goal|plan|milestone)s?\b/i;
const fold = (t: string) => t.toLowerCase().replace(/[^a-z0-9%$]+/g, " ").trim();
/** The goals a week is read against: what earlier weeks left open or agreed next, then the scope the client signed. Never made up. */
export function goalsFor(s: State, memberId: string, c: PulseClient): Goal[] {
  const out: Goal[] = [];
  const done = new Set(c.weeks.flatMap((w) => w.lines.filter((l) => l.state === "done" && l.kind !== "next").map((l) => fold(l.what))));
  const put = (what: string, from: Goal["from"]) => what && !done.has(fold(what)) && !out.some((g) => fold(g.what) === fold(what)) && out.length < 14 && out.push({ what, from });
  for (const w of c.weeks.slice(-3).reverse()) for (const l of w.lines) if ((l.kind === "goal" && l.state !== "done") || l.kind === "next") put(l.what, "week");
  const signed = c.companyId
    ? (s.proposals ?? [])
        .filter((p) => p.memberId === memberId && p.companyId === c.companyId)
        .flatMap((p) => p.sends.filter((x) => x.signed && !x.voided))
        .sort((a, b) => (a.signed!.at < b.signed!.at ? 1 : -1))[0]
    : undefined;
  for (const b of signed?.doc.blocks ?? [])
    if (SCOPE.test(b.title) && !/\bout of scope\b/i.test(b.title)) for (const l of b.text.split("\n")) if (/^\s*[-•]\s+/.test(l)) put(tidy(l.replace(/^\s*[-•]\s+/, ""), K.what), "scope");
  return out;
}

/* ---------- reading ---------- */

const reading = new Set<string>();
export const readingNow = (memberId: string, clientId: string): boolean => reading.has(`${memberId}|${clientId}`);

/** The client's website on Merlin, as a domain: what an invite is held against. */
function domainFor(seed: Seed, s: State, companyId: string | undefined): string | null {
  const c = companyId ? T.graph(seed, s).companies.get(companyId) : undefined;
  const d = (c ? String(T.live(c, s, "website") ?? "") : "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0];
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : null;
}

export interface ReadDone {
  /** Lines the week holds now. */
  lines: number;
  state: PulseWeek["state"];
}
/**
 * Read the calls of the week with one client that were not read before, and add what came out of them to the week. The yes,
 * the plan, Granola's connection and the spend are looked at before anything is read, and the yes again before anything is
 * kept. `sure`: calls the member said were with this client.
 */
export async function readClient(memberId: string, clientId: string, o: { sure?: string[]; origin?: string } = {}, nowMs = Date.now()): Promise<ReadDone> {
  const key = `${memberId}|${clientId}`;
  if (reading.has(key)) throw new PulseProblem(PULSE_WORDS.busy, 409);
  reading.add(key);
  try {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const me = T.memberIndex(seed, s).byId.get(memberId);
    if (!me) throw new PulseProblem(PULSE_WORDS.off, 401);
    gate(s, memberId, nowMs, o.origin);
    const c = clientOf(s, memberId, clientId);
    if (!c.on) throw new PulseProblem(PULSE_WORDS.yes, 409);
    if (!granolaLinked(s, memberId)) throw new PulseProblem(PULSE_WORDS.granola, 409);
    if (!aiConfigured()) throw new PulseProblem(PULSE_WORDS.reader, 503);
    if (!budgetOf(s, memberId, nowMs).open) throw new PulseProblem(usedUpWords(nowMs, budgetOf(s, memberId, nowMs).trial), 409);
    if (!(await paidOk("discretionary", nowMs))) throw new PulseProblem(PULSE_WORDS.reader, 503);

    const tz = zoneOf(s, memberId);
    const dayAt = (at: string) => localDay(Date.parse(at), tz);
    const wk = weekOf(localDay(nowMs, tz));
    const now = c.weeks.find((w) => w.start === wk.start);
    if (now && (now.state === "sent" || now.state === "kept")) throw new PulseProblem(PULSE_WORDS.went, 409);
    const before = c.weeks.filter((w) => w.start < wk.start).at(-1);
    // From Monday, or from the last reading when that was before it (a call on Friday evening is not lost).
    const since = Math.max(Math.min(Date.parse(`${wk.start}T00:00:00Z`) - 14 * 3_600_000, before ? Date.parse(before.readAt) : Infinity), nowMs - 10 * DAY);
    const known = new Set(c.weeks.flatMap((w) => [...w.calls.map((x) => x.id), ...w.not]));
    const fresh = (x: NotedCall) => !known.has(x.id) && (dayAt(x.startedAt) >= wk.start || (!!before && x.startedAt > before.readAt));
    const all = (await weekNotes(memberId, since, nowMs)).filter(fresh);

    const who = (x: PulseClient): ClientNames => ({ name: x.name, names: x.names, domain: domainFor(seed, s, x.companyId) });
    const mine = who(c);
    const others: ClientNames[] = [
      ...pulseOf(s, memberId).filter((x) => x.id !== c.id).map(who),
      ...caseParts.seatRecordsIn(seed, s, memberId).filter((x) => x.companyId !== c.companyId).map((x) => ({ name: x.name, names: [], domain: null })),
    ].filter((x) => x.name && x.name !== c.name);
    const sure: NotedCall[] = [];
    const ask: PulseWeek["ask"] = [];
    const ones: NotedCall[] = [];
    for (const x of all) {
      const f = o.sure?.includes(x.id) ? ({ is: "sure" } as const) : whichCall({ title: x.title, notes: x.notes, with: x.with }, mine, others);
      // A one-to-one is never read; it is named among what was left out.
      if (f.is === "sure") (isOneToOne(x.title) ? ones : sure).push(x);
      else if (f.is === "ask" && !isOneToOne(x.title)) ask.push({ id: x.id, title: oneLine(x.title, K.title) || "A call with no title", day: dayAt(x.startedAt), ...(f.heard ? { heard: oneLine(f.heard, K.name) } : {}) });
    }
    const calls = sure.slice(-K.calls);
    // The transcripts, one after another: a call without one is read from its notes.
    const texts: Parameters<typeof readWeek>[1]["calls"] = [];
    for (const x of calls) {
      const t = await granolaTranscript(memberId, x.id).then((r) => r.text, (e) => {
        if (e instanceof GranolaProblem && (e.code === "no_transcript" || e.code === "not_found" || e.code === "pending" || e.code === "forbidden")) return null;
        throw e;
      });
      if (!x.notes.trim() && !t) continue;
      texts.push({ id: x.id, title: x.title, day: dayAt(x.startedAt), notes: x.notes, transcript: t });
    }
    const got = texts.length ? await readWeek(memberId, { me: me.name, client: c.name, others: others.map((x) => x.name), goals: goalsFor(s, memberId, c), calls: texts }, nowMs) : { lines: [], praise: [], left: [], usage: { inTok: 0, outTok: 0, requests: 0 } };
    if (!got) throw new PulseProblem(PULSE_WORDS.failed, 502);

    return await T.mutate((d) => {
      const live = pulseOf(d, memberId).find((x) => x.id === clientId);
      // Turned off, disconnected, closed or off the plan while Merlin was reading: nothing is kept.
      if (!live?.on || !granolaLinked(d, memberId) || !T.closeNow(d, memberId, nowMs) || d.closures?.[memberId]) throw new PulseProblem(PULSE_WORDS.yes, 409);
      let w = live.weeks.find((x) => x.start === wk.start);
      if (!w) {
        keepOld(d, memberId, live, nowMs);
        w = { id: newId("pw"), ...wk, state: "quiet", readAt: iso(nowMs), by: "merlin", calls: [], ask: [], not: [], lines: [], praise: [], left: [], sent: [] };
        live.weeks.push(w);
        live.weeks = live.weeks.slice(-K.weeks);
      }
      const lite = (x: NotedCall) => ({ id: x.id, title: oneLine(x.title, K.title) || "A call with no title", day: dayAt(x.startedAt), names: x.with.map((p) => oneLine(p.name, K.name)).filter(Boolean).slice(0, 8) });
      const has = new Set(w.calls.map((x) => x.id));
      w.calls.push(...calls.filter((x) => texts.some((t) => t.id === x.id) && !has.has(x.id)).map(lite));
      w.calls.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
      const asked = new Set([...w.calls.map((x) => x.id), ...w.not, ...w.ask.map((x) => x.id)]);
      w.ask = [...w.ask.filter((x) => !o.sure?.includes(x.id)), ...ask.filter((x) => !asked.has(x.id))].slice(0, 6);
      for (const l of got.lines) if (w.lines.length < K.lines && !w.lines.some((x) => fold(x.what) === fold(l.what))) w.lines.push(lineFrom(l));
      for (const p of got.praise) if (w.praise.length < K.praise && !w.praise.some((x) => x.quote === p.quote)) w.praise.push({ id: newId("pp"), ...p });
      for (const x of ones) if (!w.left.some((l) => l.call === x.id)) w.left.push({ id: newId("px"), kind: "one", call: x.id, what: `${oneLine(x.title, K.title)}` });
      for (const x of got.left) if (w.left.length < K.left) w.left.push({ id: newId("px"), kind: x.kind, ...(x.what ? { what: x.what } : {}), call: x.call });
      w.readAt = iso(nowMs);
      // The member was told of the week as it was: a new reading starts the hour again.
      delete w.goesAt;
      delete w.told;
      w.state = w.lines.length || w.praise.length ? "ready" : "quiet";
      const dom = domainFor(seed, d, live.companyId);
      for (const x of calls) for (const p of x.with) if (dom && (p.email.endsWith(`@${dom}`) || p.email.endsWith(`.${dom}`)) && p.name && live.seen.length < K.seen && !live.seen.some((y) => y.email === p.email)) live.seen.push({ name: oneLine(p.name, K.name), email: p.email.slice(0, 200) });
      return { lines: w.lines.length, state: w.state };
    });
  } finally {
    reading.delete(key);
  }
}
type Got = NonNullable<Awaited<ReturnType<typeof readWeek>>>["lines"][number];
const lineFrom = (l: Got): WeekLine => ({ id: newId("pl"), kind: l.kind, state: l.state, what: l.what, ...(l.detail ? { detail: l.detail } : {}), who: l.who, ...(l.person ? { person: l.person } : {}), ...(l.due ? { due: l.due } : {}), call: l.call, see: true, ...(l.ask ? { ask: l.ask } : {}) });

/** "Read this week now", and the rest of the page's reading, counted as one run. */
export async function readNow(token: string | null, id: unknown, o: Opts & { sure?: string[] } = {}, nowMs = Date.now()): Promise<PulseView & { read: ReadDone }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  gate(s, me.id, nowMs, o.origin);
  const c = clientOf(s, me.id, id);
  const read = await recordedRun("pulse", () => readClient(me.id, c.id, o, nowMs), () => ({ done: 1, failed: 0 }));
  return { ...pulseViewIn(seed, await loadState(), me.id), read };
}
/** "Was this Coppervale Health?" Yes reads that call; the way its name was heard is theirs from then on. No is remembered. */
export async function thisCall(token: string | null, a: { id?: unknown; week?: unknown; call?: unknown; yes?: unknown }, o: Opts = {}, nowMs = Date.now()): Promise<PulseView> {
  const yes = a.yes === true;
  let callId = "";
  const v = await change(token, o, nowMs, (s, me) => {
    const c = clientOf(s, me.id, a.id);
    const w = weekIn(c, a.week);
    const x = w.ask.find((y) => y.id === a.call);
    if (!x) throw new PulseProblem(PULSE_WORDS.week, 404);
    callId = x.id;
    if (!yes) {
      w.ask = w.ask.filter((y) => y !== x && y.id !== x.id);
      w.not = [...w.not, x.id].slice(-40);
    } else if (x.heard && !c.names.includes(x.heard)) c.names = [...c.names, x.heard].slice(-K.names);
  });
  return yes ? readNow(token, a.id, { ...o, sure: [callId] }, nowMs) : v;
}

/* ---------- a week's lines ---------- */

/** A week that waits for the member: once it went out or was kept, its lines are in the record of wins. */
function openWeek(s: State, memberId: string, a: { id?: unknown; week?: unknown }): { c: PulseClient; w: PulseWeek } {
  const c = clientOf(s, memberId, a.id);
  const w = weekIn(c, a.week);
  if (w.state === "sent" || w.state === "kept") throw new PulseProblem(PULSE_WORDS.went, 409);
  return { c, w };
}
type At = { id?: unknown; week?: unknown; line?: unknown };
export async function changeLine(token: string | null, a: At & { what?: unknown; detail?: unknown; see?: unknown; state?: unknown; who?: unknown; right?: unknown; remove?: unknown }, o: Opts = {}, nowMs = Date.now()) {
  return change(token, o, nowMs, (s, me) => {
    const { w } = openWeek(s, me.id, a);
    const l = w.lines.find((x) => x.id === a.line);
    if (!l) throw new PulseProblem(PULSE_WORDS.line, 404);
    if (a.remove === true || a.right === false) {
      w.lines = w.lines.filter((x) => x !== l && x.id !== l.id);
      if (!w.lines.length && !w.praise.length) w.state = "quiet";
      return;
    }
    if (a.what !== undefined) {
      const what = oneLine(a.what, K.what);
      if (!what) throw new PulseProblem(PULSE_WORDS.what);
      // The member wrote it now: it is right as it stands.
      if (what !== l.what && l.ask === "right") delete l.ask;
      l.what = what;
    }
    if (a.detail !== undefined) {
      const d = oneLine(a.detail, K.detail);
      if (d) l.detail = d;
      else delete l.detail;
    }
    if (typeof a.see === "boolean") l.see = a.see;
    if ((a.state === "done" || a.state === "going" || a.state === "not") && l.kind === "goal") l.state = a.state;
    if (a.right === true && l.ask === "right") delete l.ask;
    if (a.who === "you" || a.who === "team") {
      l.who = a.who;
      if (l.ask === "who") delete l.ask;
    }
  });
}
function lineBy(raw: { what?: unknown; detail?: unknown; kind?: unknown; state?: unknown; see?: unknown }): WeekLine {
  const what = oneLine(raw.what, K.what);
  if (!what) throw new PulseProblem(PULSE_WORDS.what);
  const detail = oneLine(raw.detail, K.detail);
  const kind: LineKind = raw.kind === "goal" || raw.kind === "next" ? raw.kind : "else";
  const state: LineState = raw.state === "going" || raw.state === "not" ? raw.state : "done";
  return { id: newId("pl"), kind, state, what, ...(detail ? { detail } : {}), who: "you", see: raw.see !== false };
}
export async function addLine(token: string | null, a: At & { what?: unknown; detail?: unknown; kind?: unknown; state?: unknown; see?: unknown }, o: Opts = {}, nowMs = Date.now()) {
  return change(token, o, nowMs, (s, me) => {
    const { w } = openWeek(s, me.id, a);
    if (w.lines.length >= K.lines) throw new PulseProblem(`A week holds ${K.lines} lines. Remove one to add another.`, 409);
    w.lines.push(lineBy(a));
    w.state = "ready";
  });
}
/** A line Merlin left out, put in by the member. */
export async function putIn(token: string | null, a: At & { left?: unknown }, o: Opts = {}, nowMs = Date.now()) {
  return change(token, o, nowMs, (s, me) => {
    const { w } = openWeek(s, me.id, a);
    const x = w.left.find((y) => y.id === a.left);
    if (!x?.what || x.kind === "one") throw new PulseProblem(PULSE_WORDS.line, 404);
    w.left = w.left.filter((y) => y !== x && y.id !== x.id);
    w.lines.push({ id: newId("pl"), kind: "else", state: "done", what: x.what, who: "", call: x.call, see: true, ask: "who" });
    w.state = "ready";
  });
}
export async function whoSaid(token: string | null, a: At & { praise?: unknown; by?: unknown; remove?: unknown }, o: Opts = {}, nowMs = Date.now()) {
  return change(token, o, nowMs, (s, me) => {
    const { w } = openWeek(s, me.id, a);
    const p = w.praise.find((x) => x.id === a.praise);
    if (!p) throw new PulseProblem(PULSE_WORDS.line, 404);
    if (a.remove === true) w.praise = w.praise.filter((x) => x !== p && x.id !== p.id);
    else p.by = oneLine(a.by, K.name);
  });
}

/* ---------- who gets it, and how ---------- */

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i;
export async function setGoal(token: string | null, id: unknown, raw: unknown, o: Opts = {}, nowMs = Date.now()) {
  return change(token, o, nowMs, (s, me) => {
    const c = clientOf(s, me.id, id);
    const g = oneLine(raw, K.goal);
    if (g) c.goal = g;
    else delete c.goal;
  });
}
/** Who gets it by itself now: picked when it was turned on, still on the list, and not stopped. */
export const autoPeople = (c: PulseClient): PulseClient["people"] => (c.send === "auto" ? c.people.filter((p) => !p.stoppedAt && c.autoTo?.includes(p.id)) : []);
/** `to`: with "auto", the people it goes to by itself. None: refused. */
export async function setHow(token: string | null, id: unknown, raw: unknown, o: Opts & { to?: unknown } = {}, nowMs = Date.now()) {
  return change(token, o, nowMs, (s, me) => {
    if (raw !== "check" && raw !== "none" && !(raw === "auto" && pulseAutoOn())) throw new PulseProblem(PULSE_WORDS.off);
    const c = clientOf(s, me.id, id);
    if (raw !== "auto") {
      checkFirst(c);
      c.send = raw as SendHow;
      return;
    }
    if (!c.on) throw new PulseProblem(PULSE_WORDS.yes, 409);
    const to = Array.isArray(o.to) ? o.to : [];
    const who = c.people.filter((p) => !p.stoppedAt && to.includes(p.id)).map((p) => p.id);
    if (!who.length) throw new PulseProblem(PULSE_WORDS.who);
    checkFirst(c);
    c.send = "auto";
    c.autoTo = who;
    c.autoAt = iso(nowMs);
  });
}
export async function addPerson(token: string | null, id: unknown, a: { name?: unknown; email?: unknown }, o: Opts = {}, nowMs = Date.now()) {
  return change(token, o, nowMs, (s, me) => {
    const c = clientOf(s, me.id, id);
    const name = oneLine(a.name, K.name);
    const email = String(a.email ?? "").trim().toLowerCase();
    if (!name || !EMAIL.test(email) || email.length > 200) throw new PulseProblem(PULSE_WORDS.person);
    if (email === String(me.email ?? "").toLowerCase()) throw new PulseProblem(PULSE_WORDS.own);
    const had = c.people.find((p) => p.email === email);
    if (had) {
      // Someone who stopped these emails stays stopped, however often they are added.
      had.name = name;
      return { personId: had.id };
    }
    if (c.people.length >= K.people) throw new PulseProblem(PULSE_WORDS.people, 409);
    const p = { id: newId("pn"), name, email, addedAt: iso(nowMs), stop: randomBytes(24).toString("base64url") };
    c.people.push(p);
    return { personId: p.id };
  });
}
export async function removePerson(token: string | null, id: unknown, person: unknown, o: Opts = {}, nowMs = Date.now()) {
  return change(token, o, nowMs, (s, me) => {
    const c = clientOf(s, me.id, id);
    const p = c.people.find((x) => x.id === person);
    // One who stopped the emails stays on the list as stopped, so the emails can't start again by adding them anew.
    if (p?.stoppedAt) throw new PulseProblem(PULSE_WORDS.stopped(firstOf(p.name)), 409);
    c.people = c.people.filter((x) => x !== p && x.id !== p?.id);
  });
}

/** "Stop it": this week waits for the member's own tap. The weeks after it still go by themselves. */
export async function holdWeek(token: string | null, a: At, o: Opts = {}, nowMs = Date.now()) {
  return change(token, o, nowMs, (s, me) => {
    const { w } = openWeek(s, me.id, a);
    delete w.goesAt;
    delete w.told;
    w.held = true;
  });
}

/* ---------- the week becomes wins ---------- */

/** What the week says for the record: what is done and nothing left to answer, and praise. */
export function winsFrom(w: PulseWeek, memberSaw: boolean): NewWin[] {
  const callOf = (id: string | undefined) => w.calls.find((x) => x.id === id);
  const from = (id: string | undefined): Pick<NewWin, "day" | "from"> => {
    const c = callOf(id);
    if (w.by === "agent") return { day: c?.day ?? w.end, from: { by: "agent", app: w.app ?? "Your agent", ...(c ? { call: { title: c.title, day: c.day } } : {}) } };
    return c ? { day: c.day, from: { by: "week", call: { title: c.title, day: c.day } } } : { day: w.end, from: { by: "hand" } };
  };
  const lines = w.lines.filter((l) => l.kind !== "next" && l.state === "done" && !l.ask).map((l): NewWin => ({ ...from(l.call), what: l.what, ...(l.detail ? { detail: l.detail } : {}), see: memberSaw && goesOut(l) ? "client" : "you" }));
  const praise = w.praise.map((p): NewWin => ({ ...from(p.call), what: p.quote, ...(p.by ? { detail: p.by } : {}), said: true, see: "you" }));
  return [...lines, ...praise];
}
function toWins(s: State, memberId: string, c: PulseClient, w: PulseWeek, saw: boolean, nowMs: number): number {
  const wins = winsFrom(w, saw);
  if (!wins.length) return 0;
  try {
    return saveWinsIn(s, memberId, { ...(c.companyId ? { companyId: c.companyId } : {}), name: c.name }, wins, nowMs).added;
  } catch (e) {
    // A record that is full never holds back an email or the next week.
    if (e instanceof EvidenceProblem) return 0;
    throw e;
  }
}
/** A week nobody opened before the next one starts: its lines are kept for the member alone. */
function keepOld(s: State, memberId: string, c: PulseClient, nowMs: number): void {
  const w = c.weeks.at(-1);
  if (w && w.state === "ready") {
    toWins(s, memberId, c, w, false, nowMs);
    w.state = "kept";
  }
}
export async function keepWeek(token: string | null, a: At, o: Opts = {}, nowMs = Date.now()): Promise<PulseView & { kept: number }> {
  return change(token, o, nowMs, (s, me) => {
    const { c, w } = openWeek(s, me.id, a);
    const kept = toWins(s, me.id, c, w, true, nowMs);
    w.state = "kept";
    return { kept };
  });
}

/* ---------- the email ---------- */

/** Send the week to the people tapped. Each gets it once: marked before it goes, unmarked when it surely didn't. */
export async function sendWeek(token: string | null, a: At & { to?: unknown }, o: Opts = {}, nowMs = Date.now()): Promise<PulseView & { sentNow: string[] }> {
  const ids = Array.isArray(a.to) ? a.to.filter((x): x is string => typeof x === "string") : [];
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  const me0 = meOf(seed0, s0, token);
  const names = await sendTo(me0.id, String(a.id ?? ""), String(a.week ?? ""), ids, o, nowMs);
  return { ...pulseViewIn(seed0, await loadState(), me0.id), sentNow: names };
}
export async function sendTo(memberId: string, clientId: string, weekId: string, ids: string[], o: Opts & { alone?: boolean }, nowMs: number): Promise<string[]> {
  if (!emailEnabled()) throw new PulseProblem(PULSE_WORDS.mailOff, 503);
  const origin = (publicBase() ?? o.origin ?? "").replace(/\/$/, "");
  const go = await T.mutate((s, seed) => {
    const me = T.memberIndex(seed, s).byId.get(memberId);
    if (!me || s.closures?.[memberId]) throw new PulseProblem(PULSE_WORDS.off, 401);
    gate(s, memberId, nowMs, o.origin);
    if (!EMAIL.test(String(me.email ?? ""))) throw new PulseProblem(PULSE_WORDS.reply, 409);
    const c = clientOf(s, memberId, clientId);
    const w = weekIn(c, weekId);
    if (w.state === "kept" || w.state === "quiet") throw new PulseProblem(w.state === "quiet" ? PULSE_WORDS.empty : PULSE_WORDS.went, 409);
    // With no tap: the member's yes, the hour and every line are looked at again, in the write that marks it sent.
    if (o.alone && !(pulseAutoOn() && w.state === "ready" && w.calls.length > 0 && nothingLeft(w) && Date.parse(goingAt(c, w) ?? "") <= nowMs && autoPeople(c).length === ids.length && granolaLinked(s, memberId))) throw new PulseProblem(PULSE_WORDS.week, 409);
    if (!ids.length) throw new PulseProblem(PULSE_WORDS.who);
    const to = ids.map((id) => c.people.find((p) => p.id === id)).filter((p) => !!p);
    if (!to.length) throw new PulseProblem(PULSE_WORDS.who);
    const out = to.find((p) => p.stoppedAt);
    if (out) throw new PulseProblem(PULSE_WORDS.stopped(firstOf(out.name)), 409);
    const as = printed(seed, s, c, w);
    const mail = mailOf({ name: c.name, goal: as.goal }, as.week!);
    if (!mail.rows.length) throw new PulseProblem(PULSE_WORDS.empty, 409);
    const fresh = to.filter((p) => !w.sent.some((x) => x.person === p.id));
    if (!fresh.length) throw new PulseProblem(PULSE_WORDS.went, 409);
    for (const p of fresh) w.sent.push({ person: p.id, name: p.name, at: iso(nowMs) });
    w.state = "sent";
    return { me: { name: me.name, email: String(me.email) }, mail, to: fresh.map((p) => ({ id: p.id, name: p.name, email: p.email, stop: p.stop })) };
  });
  const went: string[] = [];
  const not: string[] = [];
  for (const p of go.to) {
    // They may have tapped "Stop these emails" since the write above.
    const now = byStop(await loadState(), p.stop);
    if (!now || now.p.stoppedAt) {
      not.push(p.id);
      continue;
    }
    const stop = `${origin}/api/pulse/stop?t=${p.stop}`;
    const m = weekEmail({ member: go.me.name, mail: go.mail, stop });
    let sure = false;
    const ok = await sendEmail(p.email, m.subject, m.text, m.html, { fromName: go.me.name, replyTo: go.me.email, unsubscribeUrl: stop, onceKey: `pulse:${weekId}:${p.id}`, tell: (r) => (sure = r.outcome !== "error") });
    // No answer may mean it went: only a refusal takes the mark off.
    if (ok || !sure) went.push(p.id);
    else not.push(p.id);
  }
  await T.mutate((s) => {
    const c = pulseOf(s, memberId).find((x) => x.id === clientId);
    const w = c?.weeks.find((x) => x.id === weekId);
    if (!c || !w) return;
    w.sent = w.sent.filter((x) => !not.includes(x.person));
    if (!w.sent.length) w.state = "ready";
    else toWins(s, memberId, c, w, true, nowMs);
  });
  if (!went.length) throw new PulseProblem(PULSE_WORDS.mail, 502);
  return go.to.filter((p) => went.includes(p.id)).map((p) => p.name);
}

/* ---------- "Stop these emails" ---------- */

function byStop(s: State, t: string): { memberId: string; c: PulseClient; p: PulseClient["people"][number] } | null {
  if (!/^[A-Za-z0-9_-]{32}$/.test(t)) return null;
  for (const [memberId, list] of Object.entries(s.pulse ?? {})) for (const c of list) for (const p of c.people) if (p.stop === t) return { memberId, c, p };
  return null;
}
/** Whose emails a link stops: the member's name, for the page. Null: the link has ended. */
export async function stopKnown(t: string): Promise<{ from: string; stopped: boolean } | null> {
  if (!pulseOn()) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const x = byStop(s, t);
  return x && !s.closures?.[x.memberId] ? { from: T.memberIndex(seed, s).byId.get(x.memberId)?.name ?? "Merlin", stopped: !!x.p.stoppedAt } : null;
}
/** Stop, or start again, from the person's own link. The member's bell says so once. */
export async function setStopped(t: string, stop: boolean, nowMs = Date.now()): Promise<boolean> {
  if (!pulseOn()) return false;
  const { pushInbox } = await import("../inbox");
  return T.mutate((s) => {
    const x = byStop(s, t);
    if (!x || s.closures?.[x.memberId]) return false;
    if (stop && !x.p.stoppedAt) {
      x.p.stoppedAt = iso(nowMs);
      pushInbox(s, x.memberId, [{ id: `pulse-stop:${x.p.id}`, at: iso(nowMs), kind: "case", line: `${x.p.name} stopped your weekly email`, sub: x.c.name, href: "/?p=evidence" }]);
    } else if (!stop) delete x.p.stoppedAt;
    return true;
  });
}

/* ---------- the member's own Claude or ChatGPT ---------- */

export interface OwnLine {
  kind?: unknown;
  state?: unknown;
  what?: unknown;
  detail?: unknown;
  who?: unknown;
  due?: unknown;
  call_title?: unknown;
  call_day?: unknown;
}
/** What to read for: the client's week and the goals it is read against. Makes nothing. */
export async function ownWeekKit(token: string | null, client: unknown, o: Opts = {}, nowMs = Date.now()): Promise<{ client: string; week: { from: string; to: string }; goals: string[]; people_who_get_it: string[] }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  gate(s, me.id, nowMs, o.origin);
  const at = clientRefIn(seed, s, me.id, { name: client });
  if (!at) throw new PulseProblem(PULSE_WORDS.client);
  const c = clientFor(pulseOf(s, me.id), at);
  const wk = weekOf(localDay(nowMs, zoneOf(s, me.id)));
  return { client: at.name, week: { from: wk.start, to: wk.end }, goals: goalsFor(s, me.id, c ?? { id: "", ...at, on: false, names: [], people: [], seen: [], send: "check", weeks: [] }).map((g) => g.what), people_who_get_it: (c?.people ?? []).filter((p) => !p.stoppedAt).map((p) => p.name) };
}
/** A week the member's own assistant read: the same card, waiting for the member. Private lines are left out here too. */
export async function saveOwnWeek(token: string | null, a: { client?: unknown; lines?: unknown; praise?: unknown }, agent: string, o: Opts = {}, nowMs = Date.now()): Promise<{ client: string; saved: number; leftOut: number }> {
  return T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    gate(s, me.id, nowMs, o.origin);
    const at = clientRefIn(seed, s, me.id, { name: a.client });
    if (!at) throw new PulseProblem(PULSE_WORDS.client);
    const c = recordFor(s, me.id, at);
    const wk = weekOf(localDay(nowMs, zoneOf(s, me.id)));
    const was = c.weeks.at(-1);
    if (was?.start === wk.start && (was.state === "sent" || was.state === "kept")) throw new PulseProblem(PULSE_WORDS.went, 409);
    if (was && was.start !== wk.start) keepOld(s, me.id, c, nowMs);
    const word = agentWord(agent);
    const w: PulseWeek = { id: newId("pw"), ...wk, state: "quiet", readAt: iso(nowMs), by: "agent", app: word === "your agent" ? "Your agent" : word, calls: [], ask: [], not: [], lines: [], praise: [], left: [], sent: [] };
    const callFor = (title: unknown, day: unknown): string | undefined => {
      const t = oneLine(title, K.title);
      if (!t) return undefined;
      const d = isDay(day) ? day : wk.end;
      let x = w.calls.find((y) => y.title === t && y.day === d);
      if (!x && w.calls.length < K.calls) w.calls.push((x = { id: newId("own"), title: t, day: d, names: [] }));
      return x?.id;
    };
    const others = pulseOf(s, me.id).filter((x) => x !== c).map((x) => x.name);
    for (const raw of (Array.isArray(a.lines) ? a.lines : []).slice(0, K.lines) as OwnLine[]) {
      const what = tidy(oneLine(raw?.what, K.what), K.what);
      const call = callFor(raw?.call_title, raw?.call_day);
      // Every line points to its call: one without is not taken.
      if (!what || !call) continue;
      const detail = tidy(oneLine(raw.detail, K.detail), K.detail);
      const kind = leftKind(`${what} ${detail}`, { client: c.name, others });
      if (kind) {
        if (w.left.length < K.left) w.left.push({ id: newId("px"), kind, ...(kind === "private" ? {} : { what }), call });
        continue;
      }
      const who = raw.who === "you" || raw.who === "team" ? raw.who : "";
      const k: LineKind = raw.kind === "goal" || raw.kind === "next" ? raw.kind : "else";
      const due = tidy(oneLine(raw.due, 40), 40);
      w.lines.push({ id: newId("pl"), kind: k, state: raw.state === "going" || raw.state === "not" ? raw.state : "done", what, ...(detail ? { detail } : {}), who, ...(due ? { due } : {}), call, see: true, ...(k === "else" && !who ? { ask: "who" as const } : {}) });
    }
    for (const raw of (Array.isArray(a.praise) ? a.praise : []).slice(0, K.praise) as { quote?: unknown; call_title?: unknown; call_day?: unknown }[]) {
      const quote = oneLine(raw?.quote, K.quote);
      const call = callFor(raw?.call_title, raw?.call_day);
      if (quote && call) w.praise.push({ id: newId("pp"), quote, call } satisfies WeekPraise);
    }
    w.state = w.lines.length || w.praise.length ? "ready" : "quiet";
    // The same week read again takes the place of the one waiting; a week Merlin read keeps its people and its yes.
    c.weeks = [...c.weeks.filter((x) => x.start !== wk.start), w].slice(-K.weeks);
    return { client: c.name, saved: w.lines.length, leftOut: w.left.length };
  });
}
