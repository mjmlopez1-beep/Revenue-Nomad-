/**
 * The record of wins on the server (RN_PULSE_WINS): the member's own, on the plan with Evidence Bank (the trial counts).
 *
 *   winsView     their clients with a win, the one with the newest win first
 *   addWin       a win at a client: a seat of theirs, or a name as typed. The same win said twice is kept once
 *   changeWin    its words, its day, who may see it
 *   removeWin    gone at once
 *   buildCase    the picked wins become a case study: a private draft, or more lines on the one there is (./caseOf.ts)
 *   saveWinsIn   the lines of a week the member looked at (RN_PULSE), inside another write
 *
 * Nothing is sent, nothing is read from a call here, and nothing costs a credit. Never in another member's view, the admin
 * portal, the export or a log.
 */
import { randomBytes } from "crypto";
import { loadSeed, loadState, memberByToken, nameOffAt, tableInternals as T, type Member, type Seed, type State } from "../table";
import { upgradeUrl } from "../plan";
import { publicBase } from "../links";
import { namesOff, whoOut, withoutNames } from "../personName";
import { cleanAnswer } from "../evidence/draft";
import { caseText, clientLabelOf, draftTitle, parseOutcomes } from "../evidence/draft";
import { CLOSE_EVIDENCE, caseParts as C, caseView, companyIdOf } from "../evidence/store";
import { EVIDENCE_LIMITS as L, EvidenceProblem, FULL, agentWord, datesOf, type CaseView, type EvidenceCase } from "../evidence/types";
import { pulseWinsOn } from "../pulse/flags";
import { caseDates, plainNumbers, putWins, sameOutcome, titleFrom } from "./caseOf";
import { WINS_KEEP as K, clientFor, isDay, newestFirst, sameWin, sourceWords, type ClientWins, type ClientWinsView, type Win, type WinCall, type WinFrom, type WinSee, type WinsState } from "./types";

export const WINS_WORDS = {
  off: "That didn't go through. Refresh the page and try again.",
  client: "Pick the client first.",
  what: "Say what went well.",
  day: "Pick the day it happened.",
  later: "Pick today or a day before it.",
  pick: "Pick a win.",
  gone: "That win isn't in your record anymore.",
  full: `You have ${K.each} wins at this client, which is the most. Remove one to add another.`,
  clients: `You have wins at ${K.clients} clients, which is the most. Remove one client's wins to add another.`,
} as const;

const iso = (ms: number) => new Date(ms).toISOString();
const newId = (p: string) => `${p}_${randomBytes(9).toString("base64url")}`;
const line = (raw: unknown, max: number) => cleanAnswer(raw, max).replace(/\s*\n\s*/g, " ");
export const winsOf = (s: State, memberId: string): ClientWins[] => s.wins?.[memberId] ?? [];
const bagOf = (s: State): WinsState => (s.wins ??= {});

function gate(s: State, memberId: string, nowMs: number, origin?: string): void {
  if (!pulseWinsOn()) throw new EvidenceProblem(WINS_WORDS.off);
  if (!T.closeNow(s, memberId, nowMs)) throw new EvidenceProblem(CLOSE_EVIDENCE, 403, upgradeUrl((publicBase() ?? origin ?? "").replace(/\/$/, ""), "evidence"));
}

/** The member's client a request names: a seat of theirs gives the company and its own name; anything else stays as typed. */
export interface ClientRef {
  companyId?: string;
  name: string;
}
export function clientRefIn(seed: Seed, s: State, memberId: string, at: { company?: unknown; name?: unknown }): ClientRef | null {
  const name = line(at.name, K.name);
  const id = companyIdOf(seed, s, at.company);
  const seat = C.seatFor({ companyId: id ?? undefined, clientName: name, clientSite: undefined }, C.seatRecordsIn(seed, s, memberId));
  if (seat && (seat.companyId === id || name)) return { companyId: seat.companyId, name: (seat.name || name).slice(0, K.name) };
  // A company that isn't a seat of theirs: linked only under the name the member gave it, so an id never tells them a name.
  if (!name) return null;
  const co = id ? T.graph(seed, s).companies.get(id) : undefined;
  const real = String((co as { name?: string } | undefined)?.name ?? "");
  return id && real && clientFor([{ name: real }], { name }) ? { companyId: id, name } : { name };
}

/** A client's words as they may be printed: whose name may not be is asked each time (lib/table.ts nameOffAt), of `all` of them at once. */
export function printable(seed: Seed, s: State, at: ClientRef, all: readonly (string | undefined)[]): { t: (x: string) => string; who: (x: string) => string } {
  const off = nameOffAt(seed, s, at);
  const gone = [...new Set(all.flatMap((x) => (x ? namesOff(x, off) : [])))];
  const t = (x: string) => withoutNames(x, off, gone);
  // A first name alone is theirs too when the whole name is off.
  const who = (x: string) => (whoOut(x, off) !== x ? whoOut(x, off) : t(x) === x ? x : "");
  return gone.length ? { t, who } : { t: (x) => x, who: (x) => x };
}

function viewOf(s: State, seed: Seed, c: ClientWins): ClientWinsView {
  const { t, who } = printable(seed, s, c, c.wins.flatMap((w) => [w.what, w.detail]));
  return {
    id: c.id,
    companyId: c.companyId ? T.pubId(c.companyId) : null,
    name: c.name,
    wins: newestFirst(c.wins).map((w) => ({ id: w.id, day: w.day, what: t(w.what), detail: w.said ? who(w.detail ?? "") : t(w.detail ?? ""), see: w.see, source: t(sourceWords(w.from)), ...(w.said ? { said: true as const } : {}) })),
  };
}
/** The member's record, the client with the newest win first. */
export function winsViewIn(seed: Seed, s: State, memberId: string): ClientWinsView[] {
  const top = (c: ClientWinsView) => c.wins[0]?.day ?? "";
  return winsOf(s, memberId)
    .map((c) => viewOf(s, seed, c))
    .filter((c) => c.wins.length)
    .sort((a, b) => (top(a) < top(b) ? 1 : top(a) > top(b) ? -1 : a.name.localeCompare(b.name)));
}

function meOf(seed: Seed, s: State, token: string | null): Member {
  const me = memberByToken(seed, token, s);
  if (!me) throw new EvidenceProblem("You're signed out. Sign in again to see your Evidence Bank.", 401);
  return me;
}
export async function winsView(token: string | null, o: { origin?: string } = {}, nowMs = Date.now()): Promise<{ clients: ClientWinsView[] }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  gate(s, me.id, nowMs, o.origin);
  return { clients: winsViewIn(seed, s, me.id) };
}

/** A day the member gave. Tomorrow by the server's clock can be today where they are. */
function dayOf(raw: unknown, nowMs: number): string {
  const d = typeof raw === "string" ? raw.trim() : "";
  if (!isDay(d)) throw new EvidenceProblem(WINS_WORDS.day);
  if (d > iso(nowMs + 14 * 3_600_000).slice(0, 10)) throw new EvidenceProblem(WINS_WORDS.later);
  return d;
}
const seeOf = (raw: unknown, or: WinSee): WinSee => (raw === "client" || raw === "you" ? raw : or);

export interface NewWin {
  day: string;
  what: string;
  detail?: string;
  from: WinFrom;
  see: WinSee;
  said?: true;
}
/** Puts wins on a client's record, inside a write. Ids of the ones on it now, new or already there. */
export function saveWinsIn(s: State, memberId: string, at: ClientRef, wins: readonly NewWin[], nowMs: number): { client: ClientWins; ids: string[]; added: number } {
  const all = bagOf(s);
  const list = (all[memberId] ??= []);
  let c = clientFor(list, at);
  if (!c) {
    const live = list.filter((x) => x.wins.length);
    if (live.length >= K.clients) throw new EvidenceProblem(WINS_WORDS.clients, 409);
    if (live.length !== list.length) all[memberId] = live;
    all[memberId].push({ id: newId("wc"), ...(at.companyId ? { companyId: at.companyId } : {}), name: at.name, wins: [] });
    c = all[memberId][all[memberId].length - 1];
  } else if (at.companyId && !c.companyId) {
    // The name was typed before the seat was there: the record is that company's from now on.
    c.companyId = at.companyId;
    c.name = at.name;
  }
  const ids: string[] = [];
  let added = 0;
  for (const w of wins) {
    const had = c.wins.find((x) => sameWin(x, w));
    if (had) {
      ids.push(had.id);
      continue;
    }
    if (c.wins.length >= K.each) throw new EvidenceProblem(WINS_WORDS.full, 409);
    const n: Win = { id: newId("wn"), day: w.day, what: w.what, ...(w.detail ? { detail: w.detail } : {}), from: w.from, see: w.see, ...(w.said ? { said: true as const } : {}), createdAt: iso(nowMs) };
    c.wins.push(n);
    ids.push(n.id);
    added++;
  }
  return { client: c, ids, added };
}

export interface WinInput {
  company?: unknown;
  client?: unknown;
  day?: unknown;
  what?: unknown;
  detail?: unknown;
  see?: unknown;
  call?: unknown;
}
function callOf(raw: unknown, day: string): WinCall | undefined {
  const x = (raw && typeof raw === "object" ? raw : {}) as { title?: unknown; day?: unknown };
  const title = line(x.title, K.title);
  return title ? { title, day: isDay(x.day) ? x.day : day } : undefined;
}
/** Add a win. `agent`: the member's own Claude or ChatGPT added it (the connector); only the member sees it unless they said so. */
export async function addWin(token: string | null, a: WinInput, o: { origin?: string; agent?: string } = {}, nowMs = Date.now()): Promise<{ id: string; added: boolean; clientId: string; clients: ClientWinsView[] }> {
  const what = line(a.what, K.what);
  const detail = line(a.detail, K.detail);
  return T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    gate(s, me.id, nowMs, o.origin);
    const at = clientRefIn(seed, s, me.id, { company: a.company, name: a.client });
    if (!at) throw new EvidenceProblem(WINS_WORDS.client);
    if (!what) throw new EvidenceProblem(WINS_WORDS.what);
    const day = dayOf(a.day, nowMs);
    const call = callOf(a.call, day);
    const from: WinFrom = o.agent !== undefined ? { by: "agent", app: agentName(o.agent), ...(call ? { call } : {}) } : { by: "hand" };
    const r = saveWinsIn(s, me.id, at, [{ day, what, detail, from, see: seeOf(a.see, o.agent !== undefined ? "you" : "client") }], nowMs);
    return { id: r.ids[0], added: r.added > 0, clientId: r.client.id, clients: winsViewIn(seed, s, me.id) };
  });
}
const agentName = (app: string) => {
  const w = agentWord(app);
  return w === "your agent" ? "Your agent" : w;
};

function findWin(s: State, memberId: string, id: unknown): { c: ClientWins; w: Win } {
  for (const c of winsOf(s, memberId)) {
    const w = c.wins.find((x) => x.id === id);
    if (w) return { c, w };
  }
  throw new EvidenceProblem(WINS_WORDS.gone, 404);
}
export async function changeWin(token: string | null, id: unknown, a: WinInput, o: { origin?: string } = {}, nowMs = Date.now()): Promise<{ clients: ClientWinsView[] }> {
  return T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    gate(s, me.id, nowMs, o.origin);
    const { w } = findWin(s, me.id, id);
    const what = a.what === undefined ? w.what : line(a.what, K.what);
    if (!what) throw new EvidenceProblem(WINS_WORDS.what);
    const day = a.day === undefined ? w.day : dayOf(a.day, nowMs);
    w.what = what;
    w.day = day;
    w.see = seeOf(a.see, w.see);
    if (a.detail !== undefined) {
      const d = line(a.detail, K.detail);
      if (d) w.detail = d;
      else delete w.detail;
    }
    return { clients: winsViewIn(seed, s, me.id) };
  });
}
export async function removeWin(token: string | null, id: unknown, o: { origin?: string } = {}, nowMs = Date.now()): Promise<{ clients: ClientWinsView[] }> {
  return T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    gate(s, me.id, nowMs, o.origin);
    const { c, w } = findWin(s, me.id, id);
    c.wins = c.wins.filter((x) => x !== w && x.id !== w.id);
    const left = winsOf(s, me.id).filter((x) => x.wins.length);
    if (left.length) bagOf(s)[me.id] = left;
    else delete bagOf(s)[me.id];
    return { clients: winsViewIn(seed, s, me.id) };
  });
}

/**
 * The member's picked wins as a case study, at once: more lines on the one they have at this client, or a new draft with its
 * title and dates from the wins and its facts from their seat there. Private like every case study, and a draft until they
 * say it is ready. What is on it already is never changed.
 */
export async function buildCase(token: string | null, a: { client?: unknown; wins?: unknown }, o: { origin?: string } = {}, nowMs = Date.now()): Promise<{ study: CaseView }> {
  const ids = new Set((Array.isArray(a.wins) ? a.wins : []).filter((x): x is string => typeof x === "string"));
  return T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    gate(s, me.id, nowMs, o.origin);
    const at = winsOf(s, me.id).find((c) => c.id === a.client);
    if (!at) throw new EvidenceProblem(WINS_WORDS.gone, 404);
    const picked = at.wins.filter((w) => ids.has(w.id));
    if (!picked.length) throw new EvidenceProblem(WINS_WORDS.pick);
    const mine = (C.allOf(s)[me.id] ??= []);
    const had = clientFor(
      mine.map((c) => ({ companyId: c.companyId, name: c.clientName ?? "", c })),
      at,
    )?.c;
    const c: EvidenceCase = had ? structuredClone(had) : C.blank(C.newId(), iso(nowMs));
    const madeTitle = !c.title || c.title === draftTitle(c.role, datesOf(c.start, c.end));
    if (!had) {
      if (mine.length >= L.cases) throw new EvidenceProblem(FULL, 409);
      c.clientName = at.name.slice(0, L.clientName);
      if (at.companyId) c.companyId = at.companyId;
      const seat = C.seatFor(c, C.seatRecordsIn(seed, s, me.id));
      if (seat) Object.assign(c, { seatId: seat.seatId, companyId: seat.companyId, role: seat.role.slice(0, L.short), fn: seat.fn, industry: seat.industry, size: seat.size, revenue: seat.revenue });
      c.clientLabel = clientLabelOf(c);
    }
    if (!putWins(c, picked, at.name.slice(0, L.short))) throw new EvidenceProblem("This case study is full. Take something out of it to add more wins.", 409);
    const days = (c.wins ?? []).map((w) => w.day.slice(0, 7));
    if (!c.start && !c.end && days.length) (c.start = days[0]), (c.end = days[days.length - 1]);
    if (madeTitle) c.title = titleFrom(c.wins ?? []) || draftTitle(c.role, caseDates(c));
    for (const x of parseOutcomes(plainNumbers(c)).outcomes) if (c.outcomes.length < L.outcomes && !c.outcomes.some((y) => sameOutcome(x, y))) c.outcomes.push(x);
    if (c.textBy !== "member") c.text = caseText(c);
    c.updatedAt = iso(nowMs);
    if (had) Object.assign(had, c);
    else mine.push(c);
    return { study: caseView(c, true) };
  });
}
