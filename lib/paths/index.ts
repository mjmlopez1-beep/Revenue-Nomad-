/**
 * Smart ways in, on the server (lib/paths/types.ts says what is kept and why): the member's
 * LinkedIn import and its deletion, the member's own people merged across their LinkedIn, Google
 * network and messages, and their ways in (lib/paths/find.ts) for the page, a record and the
 * connector.
 *
 * Every read here is for the signed-in member's own entry. Nothing builds anything for another
 * member or an admin; the connector gets counts only (pathsLine, accountPathsLine).
 *
 * The sources are independent (the owner's decision): the LinkedIn connections file and a contacts
 * CSV work without Google, and Google without them; each alone gives people you know and ways in,
 * and together they merge (contactsOf). Google's part still needs Your network (RN_GOOGLE=1). The
 * whole of it switches off with RN_PATHS=off: then every answer is { on: false } and nothing shows.
 */
import { firstOrFormer } from "../formerName";
import { movedBetween } from "../radar/wave1";
import { peopleMovesEnabled } from "../people/moves";
import { ownTitle } from "../memberName";
import { NearMemo } from "../nearMemo";
import { ActionError, carriedAcross, committedVersion, loadSeed, loadState, memberByToken, tableInternals as T, wonCompanyIds, type Member, type Seed, type State } from "../table";
import { companiesSteps, holderNameSteps, nameMatchKey, seatsWith, selfTest, poolOf } from "../google";
import { ownSeatTest } from "../google/odds";
import { googleConfigured } from "../google/config";
import { networkOn, whenWords, type MemberNetwork, type NetSource, type Warmth } from "../google/types";
import { recentWorkLine } from "../warmNote";
import { crystalCompanyIds, crystalRowsOf, warmCrystal } from "../radar";
import { inTurn, runSliced, runSync, STEP_EVERY, stepAt } from "../radar/steps";
import { each, pick, type Steps } from "../stepping";
import type { RadarSentRow } from "../radar/types";
import type { Uncleared } from "../scan/clearedOnFile";
import { companyFacts } from "../radar/signals";
import { icpIsEmpty, inIcp } from "../radar/match";
import { fnKnow } from "../leaders/types";
import { COMPANY_PRICE_SAY } from "../tableFields";
import { STRENGTH_WORDS, strengthLine } from "../google/types";
import { FIT_WEIGHT, INTRO_NOTE_MAX, INTRO_TARGETS_MAX, askPerson, askTo, fitWords, howThey, howYou, whyLine, type IntroAskLine, type IntroFacts, type IntroPlanView, type IntroTargetView, type ListFit } from "./intro";
import { alertMatches, type SavedSearch } from "../mcp/alerts";
import { connFast } from "../mcp/fast";
import { clientKinds, myWords } from "../partners";
import { styleOf, type VoiceProfile } from "../voice";
import { parseConnections, parseContacts, CSV_PROBLEM_WORDS, CONTACTS_PROBLEM_WORDS } from "./csv";
import { peerSeat, findAllSteps, isInviteOnly, leadersOfContact, neverInTouch, monthIdx, type Contact, type ContactTarget, type Known, type Me, type World } from "./find";
import { firstWord, personKey } from "./match";
import { marksOf } from "./marks";
import { contactEvidence, tieView } from "./tieLabel";
import { linkedInRowKey, contactRowKey, linkMatch, ownDomains, pathsOn, placeConnection, placeContact, shownName } from "./place";
import { askViews, asksOf, asksSteps, namesReady, forgetSame, saySame, sameSaidOf, unsaySame } from "./same";
import { directoryOf, directoryOfSteps, worldOf, worldSteps } from "./world";
import { tieWarmth, tieWords, vouchKey } from "../linkedin/warmth";
import { forgetSource } from "./plan";
import { blockedWith, linksOf } from "./links";
import { warmLayersOf } from "./layers";
import { opensReady } from "./opens";
import { KNOW_WORDS } from "../growCore";
import {
  AWAY_MAX, FILE_MAX_BYTES, IMPORTS_DAILY, TARGETS_MAX, addedWords, connectionKey, contactKey, fromFile, newCount, lockedMatchesHidden, lockedWaysWords, namesOnlyWords, untouchedWords, waysWords,
  type CompanyLayerView, type CompanyPathsView, type ContactRow, type KnownPersonView, type KnownView, type LinkedInRow, type MemberPaths, type PathsAnswer, type PathsState, type PathView, type TargetView,
} from "./types";
import { EMPTY_SOURCES, warmLine, type PeopleCount } from "../countRules";
import { ownOf } from "../ownKeys";
import { forgetKnown } from "../notify/knownForget";
import { namesOut } from "../policy/agree";

export { pathsOn, shownName, linkMatch };
const OFF = "Ways in aren't on for Merlin yet.";

const DAY = 86_400_000;
const SIGNED_OUT = "You're signed out. Sign in again.";

type WithPaths = State & { paths?: PathsState; network?: Record<string, MemberNetwork>; voice?: Record<string, VoiceProfile> };
const pathsOf = (s: State, id: string): MemberPaths | undefined => (s as WithPaths).paths?.[id];
const allPaths = (s: State) => ((s as WithPaths).paths ??= {});

export async function who(token: string | null): Promise<{ seed: Seed; s: State; m: Member } | null> {
  if (!token) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  // Warm paths and a way in read the member's Crystal Ball: its whole-table passes are worked out in steps first.
  if (m) {
    await warmCrystal(seed, s, m, Date.now()).catch(() => undefined);
    // Their ways in too, in steps: every view below reads them.
    await foundReady(seed, s, m).catch(() => undefined);
  }
  return m ? { seed, s, m } : null;
}

const importsToday = (p: MemberPaths | undefined, nowMs: number) => (p?.imports ?? []).filter((at) => nowMs - Date.parse(at) < DAY).length;

/* ---------- the import ---------- */

/** The older file's company, title, email and day for each profile link also in the new file (by link only, never by name). */
export function carryOver(next: LinkedInRow[], old: LinkedInRow[]): LinkedInRow[] {
  const was = new Map<string, LinkedInRow>();
  for (const o of old) if (o.u && (o.c || o.e || o.p)) was.set(o.u, o);
  return next.map((x) => {
    const o = x.u ? was.get(x.u) : undefined;
    if (!o) return x;
    return { ...x, ...(o.c && !x.c ? { c: o.c } : {}), ...(o.p && !x.p ? { p: o.p } : {}), ...(o.e && !x.e ? { e: o.e } : {}), ...(o.d && !x.d ? { d: o.d } : {}) };
  });
}

/**
 * The member's own Connections.csv: read, cleaned (lib/paths/csv.ts) and kept for them alone. A
 * new file replaces the last one; a names-only file keeps what the last one said about the same profile
 * links (carryOver). IMPORTS_DAILY uploads in any rolling 24 hours.
 */
export async function importConnections(token: string | null, text: unknown, nowMs = Date.now()): Promise<{ answer: PathsAnswer; message: string }> {
  if (!pathsOn()) throw new ActionError(OFF);
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  if (typeof text !== "string" || !text) throw new ActionError(CSV_PROBLEM_WORDS.empty);
  if (text.length > FILE_MAX_BYTES) throw new ActionError("That file is larger than LinkedIn's Connections.csv can be. Pick Connections.csv from the export.");
  if (importsToday(pathsOf(w.s, w.m.id), nowMs) >= IMPORTS_DAILY) throw new ActionError(`That's ${IMPORTS_DAILY} uploads today, the most in a day. Try again tomorrow.`);
  const r = parseConnections(text);
  if (!r.ok) throw new ActionError(CSV_PROBLEM_WORDS[r.problem]);
  const at = new Date(nowMs).toISOString();
  let fresh = r.rows.length;
  await T.mutate((s) => {
    const all = allPaths(s);
    const p = (all[w.m.id] ??= {});
    if (importsToday(p, nowMs) >= IMPORTS_DAILY) throw new ActionError(`That's ${IMPORTS_DAILY} uploads today, the most in a day. Try again tomorrow.`);
    p.imports = [...(p.imports ?? []).filter((x) => nowMs - Date.parse(x) < DAY), at];
    // A names-only file (LinkedIn's from December 2026) over an older file: keep what the older file said about
    // the same profile (company, title, email, connected on), so a new upload never loses what Merlin already had.
    const rows = r.namesOnly && p.linkedin?.rows.length ? carryOver(r.rows, p.linkedin.rows) : r.rows;
    const keptNames = !!r.namesOnly && rows.every((x) => !x.c && !x.e);
    fresh = newCount(r.rows, p.linkedin?.rows, connectionKey);
    const moved = movedBetween(p.linkedin?.rows, rows, at, p.linkedin?.moved, peopleMovesEnabled() ? { was: true } : {});
    p.linkedin = { at, rows, skipped: r.skipped, ...(keptNames ? { namesOnly: true as const } : {}), ...(moved.length ? { moved } : {}) };
  });
  const answer = (await pathsView(token, nowMs))!;
  const n = r.rows.length;
  const added = addedWords(n, fresh, ["connection", "connections"], namesOut(w.s)(w.m.id));
  // A names-only file (LinkedIn's from December 2026): said plainly, with how many its profile links placed.
  const li = answer.on ? answer.linkedin : null;
  return { answer, message: r.namesOnly ? `${added} ${namesOnlyWords(li?.byLink ?? 0, networkOn() && googleConfigured())}` : added };
}

/**
 * The member's own contacts CSV: only the columns they picked (the page sends the file
 * lib/paths/csv.ts pickColumns wrote), read and cleaned (parseContacts) and kept for them alone. A
 * new file replaces the last one. It shares the daily upload limit with the LinkedIn file.
 */
export async function importContacts(token: string | null, text: unknown, nowMs = Date.now()): Promise<{ answer: PathsAnswer; message: string }> {
  if (!pathsOn()) throw new ActionError(OFF);
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  if (typeof text !== "string" || !text) throw new ActionError(CONTACTS_PROBLEM_WORDS.empty);
  if (text.length > FILE_MAX_BYTES) throw new ActionError("That file is too large. Pick a CSV under 8 MB, or split it in two.");
  const limit = `That's ${IMPORTS_DAILY} uploads today, the most in a day. Try again tomorrow.`;
  if (importsToday(pathsOf(w.s, w.m.id), nowMs) >= IMPORTS_DAILY) throw new ActionError(limit);
  const r = parseContacts(text);
  if (!r.ok) throw new ActionError(CONTACTS_PROBLEM_WORDS[r.problem]);
  const at = new Date(nowMs).toISOString();
  let fresh = r.rows.length;
  await T.mutate((s) => {
    const p = (allPaths(s)[w.m.id] ??= {});
    if (importsToday(p, nowMs) >= IMPORTS_DAILY) throw new ActionError(limit);
    p.imports = [...(p.imports ?? []).filter((x) => nowMs - Date.parse(x) < DAY), at];
    fresh = newCount(r.rows, p.csv?.rows, contactKey);
    p.csv = { at, rows: r.rows, skipped: r.skipped };
  });
  const answer = (await pathsView(token, nowMs))!;
  const n = r.rows.length;
  return { answer, message: addedWords(n, fresh, ["contact", "contacts"], namesOut(w.s)(w.m.id)) };
}

/** Delete the contacts CSV and everything worked out from it (its ways in, plans through it). */
export async function deleteContacts(token: string | null): Promise<PathsAnswer> {
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  await T.mutate((s) => {
    const all = allPaths(s);
    forgetSource(s.routes, w.m.id, "csv");
    const p = all[w.m.id];
    if (!p) return;
    delete p.csv;
    forgetSame(p, "c:");
    if (!p.linkedin && !p.lix && !(p.imports ?? []).length && !(p.away ?? []).length && !p.same) delete all[w.m.id];
    forgetKnown(s, w.m.id);
  });
  return (await pathsView(token))!;
}

/**
 * "Not a relationship" on someone the member knows (their own key, KnownPersonView.key), or its
 * Undo. Remembered across reads; the person leaves the member's ways in. Nothing else changes.
 */
export async function setAway(token: string | null, key: unknown, on: boolean): Promise<KnownView | { on: false }> {
  if (!pathsOn()) throw new ActionError(OFF);
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  const k = typeof key === "string" ? key.slice(0, 300) : "";
  const all = contactsOf(w.seed, w.s, w.m).contacts;
  const hit = all.find((c) => c.key === k || (c.aliases ?? []).includes(k));
  if (!hit) throw new ActionError("That person isn't in what you brought in any more. Refresh the page.");
  const keys = [hit.key, ...(hit.aliases ?? [])];
  await T.mutate((s) => {
    const p = (allPaths(s)[w.m.id] ??= {});
    const rest = (p.away ?? []).filter((x) => !keys.includes(x));
    p.away = on ? [...rest, hit.key].slice(-AWAY_MAX) : rest;
    if (!p.away.length) delete p.away;
  });
  return (await knownView(token))!;
}

/**
 * "Is this your contact?" (lib/paths/same.ts): the member's yes (the option's token) or no (null), or their Undo. Worked out
 * again here from their own sources, so a page can only answer what Merlin asked.
 */
export async function setSame(token: string | null, seat: unknown, pick: unknown, undo: boolean): Promise<KnownView | { on: false }> {
  if (!pathsOn()) throw new ActionError(OFF);
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  const pub = typeof seat === "string" ? seat.slice(0, 80) : "";
  if (undo) {
    const g = T.graph(w.seed, w.s);
    // The seats that one answer covered, never another person's of the same name.
    const seatsOfName = (id: string) => seatsWith(w.seed, w.s, nameMatchKey(g.engagements.has(id) ? T.live(g.engagements.get(id)!, w.s, "operator") : null) ?? "", id);
    await T.mutate((s) => unsaySame(s, w.m.id, pub, seatsOfName));
  } else {
    await namesReady(w.s, w.m.id);
    const asks = asksOf(w.seed, w.s, w.m, contactsOf(w.seed, w.s, w.m).contacts);
    const at = new Date().toISOString();
    await T.mutate((s) => void saySame(s, w.m, asks, pub, typeof pick === "string" ? pick.slice(0, 40) : null, at));
  }
  return (await knownView(token))!;
}

/** Delete the import and everything worked out from it. The daily upload count stays (it is not from the file). */
export async function deleteConnections(token: string | null): Promise<PathsAnswer> {
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  await T.mutate((s) => {
    const all = allPaths(s);
    const p = all[w.m.id];
    // Your way in (lib/paths/plan.ts): a plan whose route went through a LinkedIn connection goes with the file.
    forgetSource(s.routes, w.m.id, "linkedin");
    if (!p) return;
    delete p.linkedin;
    forgetSame(p, "l:");
    if (!p.csv && !p.lix && !(p.imports ?? []).length && !(p.away ?? []).length && !p.same) delete all[w.m.id];
    forgetKnown(s, w.m.id);
  });
  return (await pathsView(token))!;
}

/* ---------- the member's own people ---------- */

const linkedinUrl = (slug: string) => `https://www.linkedin.com/in/${encodeURIComponent(slug)}`;
const lastWords = (iso: string | undefined, nowMs: number) => (iso ? whenWords(iso.slice(0, 10), nowMs) : null);

/** A member the member wrote to on Merlin: how warm, by the last message either way. */
function messageWarmth(lastIso: string, nowMs: number): Warmth {
  const days = (nowMs - Date.parse(lastIso)) / DAY;
  return days <= 60 ? "Hot" : days <= 270 ? "Warm" : "Fading";
}

/** A network without what their Claude saved. One copy for each network, so the company list kept for it is found again. */
const claudeless = new WeakMap<MemberNetwork, MemberNetwork>();
function withoutClaude(n: MemberNetwork): MemberNetwork {
  if (!n.claude) return n;
  const had = claudeless.get(n);
  if (had) return had;
  const rest = { ...n };
  delete rest.claude;
  claudeless.set(n, rest);
  return rest;
}

/**
 * The name the member's own Google has for someone (saved, or on a meeting or a message), or null when it has none. A name that
 * is only their address again ("sams.addr") is none. All a pod may read a Google person by.
 */
export function savedName(n: MemberNetwork, key: string): string | null {
  const p = poolOf(n).get(key);
  const name = p?.name?.trim() ?? "";
  if (!name || name.includes("@")) return null;
  return /[._\d-]/.test(name) && !/\s/.test(name) && name.toLowerCase() === (p!.email ?? "").split("@")[0].toLowerCase() ? null : name;
}

/** What contactsOf reads: everything the member brought in, or less of it. */
export interface ContactSources {
  /** False: nothing from their Google account (whatever another member may see of them). */
  google?: boolean;
  /**
   * True: only what a pod may read, as Privacy says it: their own files and Google. Left out: whom their own Claude saved
   * ("Only you see what it saved"), their messages on Merlin, their "Yes, that's them", and whoever has no name of
   * their own there (savedName): a name a seat on Merlin gave, or one read out of their address.
   */
  pod?: boolean;
  /** False: nobody they only messaged on Merlin. */
  messages?: boolean;
}

/**
 * The member's people without their Google account: the only list anything another member sees may be made from, but
 * for a pod the member said yes to with its Google switch on (podContactsReady, lib/pods; scripts/test-own-names.mts). Someone the member
 * set aside or hid keeps every key they had in the full list.
 */
export const filesContactsOf = (seed: Seed, s: State, m: Member, nowMs = Date.now()): Contact[] => runSync(filesContactsSteps(seed, s, m, nowMs));
/** filesContactsOf in steps. */
function* filesContactsSteps(seed: Seed, s: State, m: Member, nowMs: number): Steps<Contact[]> {
  let at = 0;
  const { contacts } = yield* contactsSteps(seed, s, m, nowMs, { google: false });
  if (!networkOn() || !(s as WithPaths).network?.[m.id]) return contacts;
  yield;
  const keysOf = new Map<string, string[]>();
  for (const c of (yield* contactsSteps(seed, s, m, nowMs)).contacts) {
    if ((++at & STEP_EVERY) === 0) yield;
    const keys = [c.key, ...(c.aliases ?? [])];
    for (const k of keys) keysOf.set(k, keys);
  }
  for (const c of contacts) {
    if ((++at & STEP_EVERY) === 0) yield;
    const more = [c.key, ...(c.aliases ?? [])].flatMap((k) => keysOf.get(k) ?? [k]).filter((k) => k !== c.key);
    if (more.length) c.aliases = [...new Set(more)];
  }
  return contacts;
}

/**
 * contactsOf for an async caller (a scheduled job, a page), in steps: the member's Crystal Ball, which it reads, warmed first,
 * so it is never worked out at once on the thread (2026-12-22: growTick's mutual sweep did, through Google's companies).
 */
export async function contactsReady(seed: Seed, s: State, m: Member, nowMs = Date.now(), from: ContactSources = {}): Promise<ReturnType<typeof contactsOf>> {
  await warmCrystal(seed, s, m, nowMs).catch(() => undefined);
  return runSliced(contactsSteps(seed, s, m, nowMs, from), "contacts");
}

/** The contacts of `less` with every key each person has in `whole`, so hiding someone holds in every list they are in. */
function withKeysOf(less: Contact[], whole: readonly Contact[]): Contact[] {
  const by = new Map<string, string[]>();
  for (const c of whole) {
    const keys = [c.key, ...(c.aliases ?? [])];
    for (const k of keys) by.set(k, keys);
  }
  for (const c of less) {
    const mine = [c.key, ...(c.aliases ?? [])];
    const more = [...mine, ...mine.flatMap((k) => by.get(k) ?? [])].filter((k) => k !== c.key);
    if (more.length) c.aliases = [...new Set(more)];
  }
  return less;
}

/**
 * The member's people for a pod: `own` is everyone, for the member alone. `google` is what pod-mates may read of their
 * files and Google, `files` of their files alone. In steps, their Crystal Ball warmed first.
 */
export async function podContactsReady(seed: Seed, s: State, m: Member, nowMs = Date.now()): Promise<{ own: Contact[]; google: Contact[]; files: Contact[] }> {
  await warmCrystal(seed, s, m, nowMs).catch(() => undefined);
  const read = (from: ContactSources) => runSliced(contactsSteps(seed, s, m, nowMs, from), "contacts").then((x) => x.contacts);
  const own = await read({});
  const google = withKeysOf(await read({ pod: true }), own);
  const files = networkOn() && (s as WithPaths).network?.[m.id] ? withKeysOf(await read({ google: false, pod: true }), own) : google;
  return { own, google, files };
}

/** What someone is called now in what the member brought in, by the key a pod asked for them with. Null once they aren't there. */
export function nameByKeyIn(s: State, memberId: string, key: string): string | null {
  const p = pathsOf(s, memberId);
  const n = (s as WithPaths).network?.[memberId];
  if (key.startsWith("g:")) return networkOn() && n ? savedName(withoutClaude(n), key.slice(2)) : null;
  if (key.startsWith("l:")) {
    const r = p?.linkedin?.rows.find((x) => linkedInRowKey(x) === key);
    return r ? shownName(`${r.f} ${r.l}`) : null;
  }
  if (key.startsWith("c:")) {
    const r = p?.csv?.rows.find((x) => contactRowKey(x) === key);
    return r ? shownName(r.n) : null;
  }
  const i = key.startsWith("i:") ? p?.lix?.invites?.find((x) => x.u === key.slice(2)) : null;
  return i ? shownName(i.n) : null;
}

/** Whether the member has anything contactsOf reads: a conversation, a Google network, a LinkedIn file or export, a contacts file. */
export function hasSources(s: State, memberId: string): boolean {
  const p = pathsOf(s, memberId);
  return (
    !!p?.linkedin?.rows.length || !!p?.csv?.rows.length || !!p?.lix?.invites?.length || !!(s as WithPaths).network?.[memberId] ||
    (s.conversations ?? []).some((c) => c.a === memberId || c.b === memberId)
  );
}

/** LinkedIn connections and Google contacts at companies on Merlin, plus the members the member has messaged. One entry a person. */
export const contactsOf = (seed: Seed, s: State, m: Member, nowMs = Date.now(), from: ContactSources = {}): { contacts: Contact[]; matched: number; csvMatched: number; byLink: number } => runSync(contactsSteps(seed, s, m, nowMs, from));
/** contactsOf in steps: a file of 40,000 connections holds the thread for a third of a second at once. */
export function* contactsSteps(seed: Seed, s: State, m: Member, nowMs = Date.now(), from: ContactSources = {}): Steps<{ contacts: Contact[]; matched: number; csvMatched: number; byLink: number }> {
  let at = 0;
  // Nothing of their own to place: nobody, without building every seat and company on file to say so.
  if (!hasSources(s, m.id)) return { contacts: [], matched: 0, csvMatched: 0, byLink: 0 };
  const w = yield* worldSteps(seed, s, nowMs);
  yield;
  const dir = yield* directoryOfSteps(seed, s);
  yield;
  const own = ownDomains(m.email);
  const idx = T.memberIndex(seed, s);
  const out = new Map<string, Contact>();
  const byNameCo = new Map<string, string>();
  const byEmail = new Map<string, string>();
  const bySaid = new Map<string, string>();
  // "Yes, that's them" (lib/paths/same.ts), by the member's own contact. Theirs alone: nothing another member may see reads it.
  const saidOf = new Map<string, string>();
  const saidSeats = new Map<string, string[]>();
  if (from.google !== false && !from.pod) {
    const names = yield* holderNameSteps(seed, s);
    for (const x of sameSaidOf(s, m.id)) if (x.yes && names.get(x.n)?.includes(x.seat)) for (const k of x.keys) {
      saidOf.set(k, x.seat);
      saidSeats.set(x.seat, seatsWith(seed, s, x.n, x.seat));
    }
  }
  const put = (c: Contact) => {
    const nk = c.nameKey && c.companyId ? `${c.nameKey}|${c.companyId}` : null;
    // The member said these are the same person: one entry, whichever of their sources each came from.
    const said = c.said ? out.get(bySaid.get(c.said) ?? "") : undefined;
    const hitKey = said?.key || (c.email && byEmail.get(c.email)) || (nk && byNameCo.get(nk)) || (c.member && out.has(`m:${c.member}`) ? `m:${c.member}` : null);
    const was = hitKey ? out.get(hitKey) : undefined;
    if (was) {
      if (c.key !== was.key && !(was.aliases ??= []).includes(c.key)) was.aliases.push(c.key);
      was.meetings ??= c.meetings;
      was.emails ??= c.emails;
      was.both ??= c.both;
      was.firstMet ??= c.firstMet;
      if (c.said) was.said ??= c.said;
      if (c.seats?.length) was.seats = [...new Set([...(was.seats ?? []), ...c.seats])];
      was.lastMet ??= c.lastMet;
      for (const x of c.src) if (!was.src.includes(x)) was.src.push(x);
      // Google's warmth is from real meetings and mail; a member's messages say the same of Merlin.
      if (c.warmth && (!was.warmth || ["Hot", "Warm", "Fading", "Cold"].indexOf(c.warmth) < ["Hot", "Warm", "Fading", "Cold"].indexOf(was.warmth))) {
        was.warmth = c.warmth;
        was.why = c.why;
      }
      if (c.shown && (!was.shown || ["Hot", "Warm", "Fading", "Cold"].indexOf(c.shown) < ["Hot", "Warm", "Fading", "Cold"].indexOf(was.shown))) was.shown = c.shown;
      was.met ||= c.met;
      was.title ??= c.title;
      was.companyId ??= c.companyId;
      if (!was.email && c.email) was.emailFrom = c.emailFrom ?? null;
      was.email ??= c.email;
      was.app ??= c.app;
      if (c.gsrc?.length) was.gsrc = [...new Set([...(was.gsrc ?? []), ...c.gsrc])];
      was.slug ??= c.slug;
      was.linkedin ??= c.linkedin;
      was.connected ??= c.connected;
      was.member ??= c.member;
      was.nameKey ??= c.nameKey;
      was.msgCount ??= c.msgCount;
      was.msgLast ??= c.msgLast;
      was.msgBoth ??= c.msgBoth;
      was.conv ??= c.conv;
      was.liMsg ??= c.liMsg;
      was.vouch ??= c.vouch;
      if (was.invited && !c.invited) delete was.invited;
      return;
    }
    out.set(c.key, c);
    if (c.said) bySaid.set(c.said, c.key);
    if (nk) byNameCo.set(nk, c.key);
    if (c.email) byEmail.set(c.email, c.key);
  };

  // Members the member has written to on Merlin, or who wrote to them (both ways, not blocked).
  for (const cv of from.messages === false || from.pod ? [] : (s.conversations ?? [])) {
    if (cv.a !== m.id && cv.b !== m.id) continue;
    if (cv.blockedBy || !cv.messages.some((x) => !x.removed)) continue;
    const other = cv.a === m.id ? cv.b : cv.a;
    const om = idx.byId.get(other);
    if (!om) continue;
    const last = cv.messages[cv.messages.length - 1]?.at ?? cv.createdAt;
    const warmth = messageWarmth(last, nowMs);
    const c: Contact = {
      key: `m:${other}`, name: om.name, first: firstWord(om.name), nameKey: personKey(om.name), title: null, companyId: null, email: om.email?.toLowerCase() ?? null,
      slug: null, linkedin: null, src: ["messages"], warmth, shown: warmth, why: `Messages on Merlin, last ${lastWords(last, nowMs) ?? "a while ago"}`, met: true, connected: null, member: other,
      msgCount: cv.messages.filter((x) => !x.removed).length, msgLast: last.slice(0, 10), conv: cv.id,
      msgBoth: cv.messages.some((x) => !x.removed && x.by === m.id) && cv.messages.some((x) => !x.removed && x.by === other),
      ...(om.email ? { emailFrom: "messages" as const } : {}),
    };
    const was = out.get(c.key);
    if (!was || ["Hot", "Warm", "Fading"].indexOf(warmth) < ["Hot", "Warm", "Fading"].indexOf(was.warmth ?? "Fading")) {
      out.set(c.key, c);
      if (c.email) byEmail.set(c.email, c.key);
    }
  }

  // The member's own Google network: people at companies on Merlin, not set aside, not hidden, never the member themself.
  const whole = (s as WithPaths).network?.[m.id];
  const n = whole && from.pod ? withoutClaude(whole) : whole;
  const self = selfTest(m, n);
  const g0 = T.graph(seed, s);
  // The seats at each company, listed once: asked for everyone they know who holds one, it read every seat on file each time.
  let seatsIn: Map<string, string[]> | null = null;
  const seatIdOf = (companyId: string, pub: string) => {
    if (!seatsIn) {
      seatsIn = new Map();
      for (const e of g0.engagements.values()) (seatsIn.get(e.companyId) ?? seatsIn.set(e.companyId, []).get(e.companyId)!).push(e.id);
    }
    return seatsIn.get(companyId)?.find((id) => T.pubId(id) === pub) ?? null;
  };
  const cos = networkOn() && n && from.google !== false ? yield* companiesSteps(seed, s, n, nowMs, m) : [];
  yield;
  const nameByKey = new Map(cos.flatMap((co) => co.people.filter((p) => p.seat && p.name).map((p) => [p.key, p.name!] as const)));
  if (n)
    // With the member: their own contacts who hold a seat they can see by name are placed at those companies ("You know this person").
    for (const co of cos) {
      if ((++at & STEP_EVERY) === 0) yield;
      if (co.set?.by === "you") continue;
      for (const p of co.people) {
        // Merlin set the company aside (someone selling, a recruiter): only a fractional in a seat there is still theirs.
        if (co.set && !p.seat) continue;
        // Someone who came as an address alone, matched to a seat holder: at every company they have that seat's name (lib/google companiesOf).
        // For a pod, only a name their Google has for that person: never one read out of an address or given by a seat.
        const pname = from.pod ? savedName(n, p.key) : ((p.seat ? null : nameByKey.get(p.key)) ?? p.name ?? null);
        if (p.hidden || !pname || self(p)) continue;
        const email = p.email?.toLowerCase() ?? null;
        // Someone placed here only as the seat holder they are ("You know this person"): the seat, not a job here.
        const seat = p.seat ? seatIdOf(co.internal, p.seat.id) : null;
        put({
          key: `g:${p.key}`, name: pname, first: firstWord(pname), nameKey: personKey(pname), title: p.title, companyId: seat ? null : co.internal, email, slug: null, linkedin: null,
          ...(seat ? { seats: [seat] } : {}),
          ...(saidOf.has(`g:${p.key}`) ? { said: saidOf.get(`g:${p.key}`)! } : {}),
          src: ["google"], warmth: p.warmth, shown: (p.meetings > 0 || p.emails > 0) && p.last ? p.warmth : null, why: p.why, met: p.meetings > 0 || p.emails > 0, connected: null, member: email ? (w.memberByEmail.get(email) ?? null) : null,
          meetings: p.meetings, emails: p.emails, both: p.both, firstMet: p.first, lastMet: p.last,
          ...((app) => (app ? { app } : {}))(p.src.includes("claude") ? n.claude?.companies[co.internal]?.people.find((x) => x.key === p.key)?.app : undefined),
          gsrc: [...p.src], ...(email ? { emailFrom: emailSourceOf(p.src) } : {}),
        });
      }
    }

  // The member's LinkedIn connections. The company by the email's website first, else its exact name.
  // A row with neither (LinkedIn's files from December 2026 have names and profile links only) is
  // placed by its profile link alone, never by its name (linkMatch).
  const rows: LinkedInRow[] = pathsOf(s, m.id)?.linkedin?.rows ?? [];
  // The member's own LinkedIn data export (lib/linkedin): messages each way and vouches, by profile link (a vouch by exact name and company).
  const lix = pathsOf(s, m.id)?.lix;
  const warmBy = new Map((lix?.warm ?? []).map((x) => [x.profileSlug, x]));
  const vouchOf = (r: { u?: string; f: string; l: string; c?: string }) => ownOf(lix?.vouch, vouchKey(r));
  let matched = 0;
  let byLink = 0;
  for (const r of rows) {
    if ((++at & STEP_EVERY) === 0) yield;
    const { name, email, companyId, member, link, key } = placeConnection(w, dir, own, m.id, r);
    if (link) byLink++;
    if (companyId) matched++;
    // Someone at no company on Merlin and not a member is no way in: kept in the file, left out here.
    // One matched by their profile link to people on file at more than one company stays in: their records give the ways in.
    const said = saidOf.get(key);
    if (!companyId && !member && !link && !said) continue;
    const lw = r.u ? warmBy.get(r.u) : undefined;
    const vf = vouchOf(r);
    const tie = tieWords(lw, vf, nowMs);
    put({
      key, name, first: firstWord(name), nameKey: personKey(name), title: r.p ?? null, companyId, email, slug: r.u ?? null,
      linkedin: r.u ? linkedinUrl(r.u) : null, src: ["linkedin"], warmth: tieWarmth(lw, vf, nowMs), why: tie ?? (r.d ? `LinkedIn connection since ${r.d.slice(0, 4)}` : "LinkedIn connection"), met: false,
      ...(said ? { said, seats: saidSeats.get(said) ?? [said] } : {}),
      connected: r.d ?? null, member, ...(email ? { emailFrom: "linkedin" as const } : {}),
      ...(lw ? { liMsg: { sent: lw.sent, received: lw.received, first: lw.first, last: lw.last } } : {}),
      ...(vf ? { vouch: vf } : {}),
    });
  }

  // Pending invitations from the export: weaker ties than connections, placed by their profile link alone (linkMatch), never by a name.
  const connected = new Set(rows.map((r) => r.u).filter(Boolean));
  for (const inv of lix?.invites ?? []) {
    if ((++at & STEP_EVERY) === 0) yield;
    if (connected.has(inv.u)) continue;
    const link = linkMatch(w, inv.u, m.id);
    if (!link) continue;
    const name = shownName(inv.n);
    const lw = warmBy.get(inv.u);
    const vf = ownOf(lix?.vouch, inv.u);
    const tie = tieWords(lw, vf, nowMs);
    put({
      key: `i:${inv.u}`, name, first: firstWord(name), nameKey: personKey(name), title: null, companyId: link.companyId, email: null, slug: inv.u, linkedin: linkedinUrl(inv.u),
      src: ["linkedin"], warmth: tieWarmth(lw, vf, nowMs), why: [inv.out ? "You invited them on LinkedIn" : "Invited you on LinkedIn", tie].filter(Boolean).join(" · "), met: false,
      connected: null, member: link.member, invited: { out: inv.out },
      ...(lw ? { liMsg: { sent: lw.sent, received: lw.received, first: lw.first, last: lw.last } } : {}),
      ...(vf ? { vouch: vf } : {}),
    });
  }

  // The member's own contacts CSV: the company by the email's website first, else its exact name. No Google needed.
  const crows: ContactRow[] = pathsOf(s, m.id)?.csv?.rows ?? [];
  let csvMatched = 0;
  for (const r of crows) {
    if ((++at & STEP_EVERY) === 0) yield;
    const { name, email, companyId, member, key } = placeContact(w, dir, own, r);
    if (companyId) csvMatched++;
    const said = saidOf.get(key);
    if (!companyId && !member && !said) continue;
    put({
      ...(said ? { said, seats: saidSeats.get(said) ?? [said] } : {}),
      key, name, first: firstWord(name), nameKey: personKey(name), title: r.t ?? null, companyId, email, slug: null,
      linkedin: null, src: ["csv"], warmth: null, why: "In your contacts file", met: false, connected: null, member, ...(email ? { emailFrom: "csv" as const } : {}),
    });
  }
  // Never "never in touch" with someone whose name is on the member's own mail or meetings: at another address, or set aside.
  const heard = heardNames(n);
  if (heard.size) for (const c of out.values()) if (!c.met && !c.meetings && !c.emails && c.nameKey && heard.has(c.nameKey)) c.maybe = true;
  return { contacts: [...out.values()], matched, csvMatched, byLink };
}

const heardOf = new WeakMap<object, Set<string>>();
/** The names of everyone the member's own Google data has mail or a meeting with, wherever it placed them. Read once a record. */
function heardNames(n: MemberNetwork | undefined): Set<string> {
  if (!n || !networkOn()) return new Set();
  let set = heardOf.get(n);
  if (!set) {
    set = new Set();
    for (const p of poolOf(n).values()) if ((p.meetings ?? 0) > 0 || (p.emails ?? 0) > 0) { const k = personKey(p.name ?? ""); if (k) set.add(k); }
    heardOf.set(n, set);
  }
  return set;
}

/** Which of the member's Google sources an address came from: their saved contacts first, then Gmail, then Calendar. */
function emailSourceOf(src: readonly NetSource[] | undefined): "contacts" | "gmail" | "calendar" {
  const g = src ?? [];
  return g.includes("contacts") ? "contacts" : g.includes("gmail") || g.includes("claude") ? "gmail" : "calendar";
}

/** One sighting of a person in the member's own Google metadata: an address, where it placed them, and the days (never what was written). */
interface OwnSighting {
  email: string;
  /** The company on Merlin the address placed them at (internal id), or null for one at no company on file. */
  companyId: string | null;
  first: string | null;
  last: string | null;
  meetings: number;
  from: "contacts" | "gmail" | "calendar" | "linkedin" | "csv";
}

/**
 * Everyone in the member's own sources with an address, by full name (personKey): their Google metadata (Contacts, Gmail,
 * Calendar, at a company on Merlin or at none), their contacts file and their LinkedIn connections file. Addresses only,
 * never a message's words. People the member set aside and the member themself are left out.
 */
export function ownSightings(s: State, m: Member): Map<string, OwnSighting[]> {
  const out = new Map<string, OwnSighting[]>();
  const n = (s as WithPaths).network?.[m.id];
  const self = selfTest(m, n);
  const notPeople = new Set((n?.notPeople ?? []).map((x) => x.toLowerCase()));
  const add = (name: string | null | undefined, x: OwnSighting) => {
    const nk = personKey(name ?? "");
    const email = x.email.trim().toLowerCase();
    if (!nk || !nk.includes(" ") || !email.includes("@") || notPeople.has(email) || self({ email, name })) return;
    const list = out.get(nk) ?? [];
    if (!list.some((y) => y.email === email && y.companyId === x.companyId)) list.push({ ...x, email });
    out.set(nk, list);
  };
  if (networkOn() && n)
    for (const src of [n.con, n.gm, n.cal, n.claude]) {
      if (!src) continue;
      for (const [companyId, co] of Object.entries(src.companies ?? {}))
        for (const p of co.people ?? []) if (p.email) add(p.name, { email: p.email, companyId, first: p.first ?? null, last: p.last ?? null, meetings: p.meetings ?? 0, from: emailSourceOf(p.src) });
      for (const p of src.loose ?? []) if (p.email) add(p.name, { email: p.email, companyId: null, first: p.first ?? null, last: p.last ?? null, meetings: p.meetings ?? 0, from: emailSourceOf(p.src) });
    }
  const mine = pathsOf(s, m.id);
  for (const r of mine?.csv?.rows ?? []) if (r.e) add(shownName(r.n), { email: r.e, companyId: null, first: null, last: null, meetings: 0, from: "csv" });
  for (const r of mine?.linkedin?.rows ?? []) if (r.e) add(shownName(`${r.f} ${r.l}`), { email: r.e, companyId: null, first: null, last: null, meetings: 0, from: "linkedin" });
  return out;
}

/**
 * Before any screen says "No email yet" for someone the member knows: an address they already have, from their own sources
 * (ownSightings), for the same full name. One address only: two different ones for that name is a guess, so none. An
 * address at the company they are at now wins over others.
 */
export function ownEmailFor(c: Pick<Contact, "nameKey" | "companyId" | "email">, seen: Map<string, OwnSighting[]>): { email: string; from: OwnSighting["from"] } | null {
  if (c.email || !c.nameKey || !c.nameKey.includes(" ")) return null;
  const all = seen.get(c.nameKey) ?? [];
  const pick = (xs: OwnSighting[]) => {
    const emails = [...new Set(xs.map((x) => x.email))];
    return emails.length === 1 ? xs.find((x) => x.email === emails[0])! : null;
  };
  const here = c.companyId ? all.filter((x) => x.companyId === c.companyId) : [];
  const x = (here.length ? pick(here) : null) ?? pick(all);
  return x ? { email: x.email, from: x.from } : null;
}

/** "YYYY-MM-DD" days, the earliest and the latest. */
const minDay = (...xs: (string | null | undefined)[]) => xs.filter((x): x is string => !!x && /^\d{4}-\d{2}/.test(x)).sort()[0] ?? null;
const maxDay = (...xs: (string | null | undefined)[]) => xs.filter((x): x is string => !!x && /^\d{4}-\d{2}/.test(x)).sort().pop() ?? null;

/**
 * Where each of them was at the earliest dated tie, for a warm note's gentle recall (lib/warmNote.ts): the member's own
 * seat whose months cover that day, and the contact's company from their Google metadata at the same address, dated on
 * both sides around that day, at a company other than the one they are at now. Only companies the member can see.
 */
function thenOf(w: World, me: Me, memberId: string, at: string | null, sightings: OwnSighting[], nowCompany: string | null): { at: string; me: string | null; them: string | null } | null {
  if (!at) return null;
  const idx = monthIdx(at);
  if (idx === null) return null;
  const person = w.personOfMember.get(memberId) ?? null;
  const mine = (person ? (w.persons.get(person)?.seats ?? []) : [])
    .map((id) => w.seats.get(id))
    .filter((x): x is NonNullable<typeof x> => !!x && x.from !== null && x.to !== null && x.from <= idx && idx <= x.to && me.visible(x.companyId))
    .sort((a, b) => (b.from ?? 0) - (a.from ?? 0))[0];
  const meAt = mine ? (w.companies.get(mine.companyId)?.name ?? null) : null;
  const them = sightings.find((x) => !!x.companyId && x.companyId !== nowCompany && !!x.first && !!x.last && x.first.slice(0, 10) <= at && at <= x.last.slice(0, 10) && me.visible(x.companyId));
  const themAt = them ? (w.companies.get(them.companyId!)?.name ?? null) : null;
  return meAt || themAt ? { at, me: meAt, them: themAt } : null;
}

/** The member's "Not a relationship" keys. */
const awayOf = (s: State, memberId: string) => new Set(pathsOf(s, memberId)?.away ?? []);
const isAway = (c: Contact, away: Set<string>) => away.has(c.key) || (c.aliases ?? []).some((k) => away.has(k));

/* ---------- the member's ways in ---------- */

/** Members whose ways in are kept for a state, at most. */
const FOUND_KEPT = 60;
export interface Found {
  byCompany: Map<string, { paths: PathView[]; n: number; first: number; at?: number }>;
  /** Contact key -> the companies they are a way into, best first (the specific ask, introPlansOf). */
  byContact: Map<string, ContactTarget[]>;
  /** The people and leader records on Merlin the member knows themself: a route never goes through one of them to another. */
  known: Known;
  contacts: Map<string, Contact>;
  /** The names in the member's own mail and calendar, wherever each was placed: nothing says "never met" of one of them. */
  heard: ReadonlySet<string>;
  /** LinkedIn invitations nobody has answered (isInviteOnly): no tie, kept only to say so on the person. */
  invites: Contact[];
  matched: number;
  csvMatched: number;
  /** LinkedIn connections placed by their profile link alone (linkMatch). A count only. */
  byLink: number;
  me: Me;
  /** Locked companies (internal ids) whose ways in from the member's own files are held back (types.ts fromFile): counted, never shown. */
  lockedWays: Set<string>;
  /** Of those, the ones where someone from the member's own files works today (hereNow); at the rest, someone they know knows someone, or was there before. */
  lockedKnow: Set<string>;
}
/** The contact works at that company today, by the member's own word or the record: "You know someone here". */
const hereNow = (t: ContactTarget) => t.degree === 1 && (t.parts.kind === "works" || t.parts.kind === "leads") && !t.parts.elsewhere;
/** A Found holds its state: the newest states alone (lib/nearMemo.ts). */
const found = new NearMemo<State, Found>(FOUND_KEPT);
/**
 * The member's ways in carried to the next state when no change between read anything they are worked out from
 * (FOUND_BLIND, as Warm paths are carried: lib/paths/ways.ts WARM_BLIND). scripts/test-fresh.mts checks foundFor reads
 * none of these and that a carried answer is the one worked out anew.
 */
const foundCarry = new Map<string, { seed: Seed; ver: number; hit: Found; /** The state it was built on, which it holds. */ on: State; won: string }>();
/** Carried answers that hold the state they were built on (a Found, lib/paths/ways.ts Cx), at most. */
export const CARRY_PINNED = 8;
/**
 * And the old states those may hold between them: every member who opens Home has one, each on the state of its moment, with
 * all that is kept for that state (Crystal Ball's passes alone are 12 MB). Members on one state share it.
 */
const CARRY_STATES = 3;
export function dropPinned<V>(carry: Map<string, V>, on: (v: V) => State): void {
  while (carry.size > CARRY_PINNED || (carry.size > 1 && new Set([...carry.values()].map(on)).size > CARRY_STATES)) carry.delete(carry.keys().next().value!);
}
let foundCarried = 0;
export const foundCarriedCount = () => foundCarried;
let foundBlind: ReadonlySet<string> | null = null;
/** lib/paths/ways.ts sets it (WARM_BLIND), so the two lists are one. */
export function useFoundBlind(blind: ReadonlySet<string>): void {
  foundBlind = blind;
}

function meOf(seed: Seed, s: State, m: Member, nowMs: number, google = true): Me {
  const w = worldOf(seed, s, nowMs);
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const person = w.personOfMember.get(m.id) ?? null;
  const clients = new Set<string>();
  for (const id of person ? (w.persons.get(person)?.seats ?? []) : []) {
    const seat = w.seats.get(id);
    if (peerSeat(seat)) clients.add(seat!.companyId);
  }
  const prof = s.profiles[m.id] ?? {};
  const fn = prof.function && prof.function !== "Other" && prof.function !== "Executive" ? prof.function : null;
  const seen = new Map<string, boolean>();
  return {
    memberId: m.id,
    nameKey: personKey(m.name),
    person,
    clients,
    visible: (id) => {
      let v = seen.get(id);
      if (v === undefined) seen.set(id, (v = !T.identityHidden(g, s, idx, tracks, m, id) && (google || !T.googleOpened(g, s, idx, m, id))));
      return v;
    },
    words: { name: m.name, as: myWords(ownTitle(prof), prof.function), clients: clientKinds(prof.icp), fn },
    voice: (s as WithPaths).voice?.[m.id] ? styleOf((s as WithPaths).voice![m.id]) : null,
    nowMs,
    // Warm paths' layer 2 (lib/paths/layers.ts): a way in through a fractional the member is connected with ranks higher.
    linked: new Set(linksOf(seed, s, m).keys()),
    signed: (id) => T.signedIn(s, idx, id),
    blocked: blockedWith(s, m.id),
  };
}

/** Of a member's deals, what they can reach depends on one thing: the companies they won, which stay open to them (lib/table.ts wonCompanyIds). */
export const wonKey = (s: State, memberId: string): string => [...wonCompanyIds(s, memberId)].sort().join();

/** The member's ways in, once per state and day. `google` false: as they would be had the member never connected Google (what another member may see). */
export function foundFor(seed: Seed, s: State, m: Member, nowMs: number, google = true): Found {
  return runSync(foundSteps(seed, s, m, nowMs, google));
}

/** One at a time for a member and a served state: Home asks for several of these reads at once, and each would work it out again. */
const finding = new WeakMap<State, Map<string, Promise<unknown>>>();
/**
 * foundFor for an async caller, ready when it returns: worked out in steps, the thread given back between them. A file of
 * thousands of connections held it for about 150 ms at once (right after the import, for every member on the server).
 */
/** `all`: for a member with no source of their own too (the caller reads their ways in either way). */
export async function foundReady(seed: Seed, s: State, m: Member, nowMs = Date.now(), all = false): Promise<void> {
  if (!all && !hasSources(s, m.id)) return;
  let per = finding.get(s);
  if (!per) finding.set(s, (per = new Map()));
  const on = per.get(m.id);
  if (on) return void (await on);
  const run = (async () => {
    // What the steps ask at once is made ready first: the table's own records, and the companies the member's file opens.
    if (!foundNow(seed, s, m, nowMs, true)) await T.prepare(seed, s);
    await opensReady(seed, s, m, nowMs);
    return runSliced(foundSteps(seed, s, m, nowMs, true), "found");
  })().finally(() => per!.delete(m.id));
  per.set(m.id, run);
  await run;
  // Counted for the log from what this read worked out (gaps.ts), after the page: nothing waits for it.
  void import("./gaps").then((g) => g.noteGaps(seed, s, m, nowMs)).catch(() => undefined);
}

/**
 * What a company's ways in read of the whole table (the member's Crystal Ball, the people they know), worked out in steps:
 * call it, then ask for them on the same state, at the same moment. The connector's tools do (ways_in, get_company).
 */
export async function waysReady(seed: Seed, s: State, m: Member, nowMs = Date.now()): Promise<void> {
  await warmCrystal(seed, s, m, nowMs).catch(() => undefined);
  await foundReady(seed, s, m, nowMs, true);
  // The state's own passes may have come in meanwhile, and their days are read with those: kept already, it costs nothing.
  await warmCrystal(seed, s, m, nowMs).catch(() => undefined);
  // What reads them next, at once, begins a turn of its own.
  await inTurn();
}

const foundKey = (m: Member, nowMs: number, google: boolean, hide = lockedMatchesHidden()) => `${m.id}:${new Date(nowMs).toISOString().slice(0, 10)}:${networkOn() ? (google ? "g" : "n") : "-"}:${hide ? "h" : "s"}`;
/** The member's ways in when they were worked out on this very state, else null: nothing is worked out. */
export const foundOn = (s: State, m: Member, nowMs = Date.now()): Found | null => found.get(s, foundKey(m, nowMs, true)) ?? null;

/** The member's ways in when they are worked out already: on this very state, or on one before it that differs only in what they never read. */
function foundNow(seed: Seed, s: State, m: Member, nowMs: number, google: boolean): Found | undefined {
  const k = foundKey(m, nowMs, google);
  const hit = found.get(s, k);
  if (hit) return hit;
  const was = foundCarry.get(k);
  if (!was || !foundBlind || was.seed !== seed || !carriedAcross(was.ver, s, foundBlind, { came: true }) || was.won !== wonKey(s, m.id)) return undefined;
  // Not written into this state's own memo: it holds the state it was built on. Asked for last, dropped last.
  foundCarry.delete(k);
  foundCarry.set(k, was);
  return was.hit;
}
/** foundFor in steps, for work that is in steps itself. */
export function* foundSteps(seed: Seed, s: State, m: Member, nowMs: number, google: boolean): Generator<void, Found> {
  // Google's part comes and goes with Your network (RN_GOOGLE): the answer is kept per switch too.
  const hide = lockedMatchesHidden();
  const k = foundKey(m, nowMs, google, hide);
  let hit = foundNow(seed, s, m, nowMs, google);
  if (hit && found.get(s, k) !== hit) foundCarried++;
  if (!hit) {
    // What they share is built first, each in a step of its own.
    stepAt("world");
    yield* worldSteps(seed, s, nowMs);
    yield;
    stepAt("directory");
    yield* directoryOfSteps(seed, s);
    yield;
    stepAt("contacts");
    const got = google ? yield* contactsSteps(seed, s, m, nowMs) : { contacts: yield* filesContactsSteps(seed, s, m, nowMs), matched: 0, csvMatched: 0, byLink: 0 };
    yield;
    stepAt("me");
    // Someone the member said is not a relationship is no way in.
    const away = awayOf(s, m.id);
    const near = yield* pick(got.contacts, (c) => !isAway(c, away));
    const contacts = yield* pick(near, (c) => !isInviteOnly(c));
    const me = meOf(seed, s, m, nowMs, google);
    const world = worldOf(seed, s, nowMs);
    yield;
    stepAt("match");
    const all = yield* findAllSteps(world, me, contacts);
    // A locked company keeps only the ways in that come from Google, messages or the directory; those
    // through someone from the member's own files wait until it is opened, and are only counted.
    let at = 0;
    const files = new Set<string>();
    if (hide) yield* each(contacts, (c) => void (fromFile(c.src) && files.add(c.key)));
    const lockedWays = new Set<string>();
    const lockedKnow = new Set<string>();
    for (const [k, l] of all.byContact) {
      if ((++at & STEP_EVERY) === 0) yield;
      if (files.has(k)) for (const t of l) if (!me.visible(t.target)) (lockedWays.add(t.target), hereNow(t) && lockedKnow.add(t.target));
    }
    for (const [id, x] of all.byCompany) {
      if ((++at & STEP_EVERY) === 0) yield;
      if (!lockedWays.has(id) && !me.visible(id) && x.paths.some((p) => !!p.via.key && files.has(p.via.key))) lockedWays.add(id);
    }
    let byCompany = all.byCompany;
    if (lockedWays.size) {
      const rest = (yield* findAllSteps(world, me, yield* pick(contacts, (c) => !files.has(c.key)))).byCompany;
      byCompany = new Map();
      for (const [id, x] of all.byCompany) {
        if ((++at & STEP_EVERY) === 0) yield;
        if (!lockedWays.has(id)) byCompany.set(id, x);
        else if (rest.has(id)) byCompany.set(id, rest.get(id)!);
      }
    }
    const byContact = new Map<string, ContactTarget[]>();
    for (const [k, l] of all.byContact) {
      if ((++at & STEP_EVERY) === 0) yield;
      const keep = files.has(k) ? l.filter((t) => me.visible(t.target)) : l;
      if (keep.length) byContact.set(k, keep);
    }
    const invites = yield* pick(near, isInviteOnly);
    const byKey = new Map<string, Contact>();
    yield* each(contacts, (c) => void byKey.set(c.key, c));
    hit = { byCompany, byContact, known: all.known, invites, heard: heardNames((s as WithPaths).network?.[m.id]), contacts: byKey, matched: got.matched, csvMatched: got.csvMatched, byLink: got.byLink, me, lockedWays, lockedKnow };
    const ver = committedVersion(s);
    // A draft's is kept too, for the change that reads it more than once: it goes with the next two states.
    found.set(s, k, hit);
    if (ver !== null) {
      foundCarry.delete(k);
      foundCarry.set(k, { seed, ver, hit, on: s, won: wonKey(s, m.id) });
      // A Found holds the state it was worked out on (its `me`): only the last few members' are carried (lib/paths/ways.ts CARRY_PINNED).
      dropPinned(foundCarry, (x) => x.on);
    }
  }
  return hit;
}

/**
 * People you know, counted once (lib/countRules.ts): everyone the member knows at a company on Merlin, from all their
 * sources merged, never the member, never someone set aside, those at locked companies too. knownView, the import's
 * answer, Home, the nav, My Network, Warm Paths and the connector all read this count (lib/counts.ts peopleYouKnow).
 */
export function knownTally(seed: Seed, s: State, m: Member, nowMs = Date.now()): PeopleCount {
  const f = foundFor(seed, s, m, nowMs);
  const hide = lockedMatchesHidden();
  const p = pathsOf(s, m.id);
  const bySource = EMPTY_SOURCES();
  let listed = 0;
  let atLocked = 0;
  // f.contacts holds everyone but those set aside ("Not a relationship"): the same people knownView lists, by its rules.
  for (const c of f.contacts.values()) {
    if (c.member === m.id || (c.nameKey && c.nameKey === f.me.nameKey)) continue;
    // At no company on Merlin (a seat holder they know is listed apart, never counted here).
    if (!c.companyId && !c.member) continue;
    const held = hide && !!c.companyId && !c.member && !f.me.visible(c.companyId) && fromFile(c.src);
    if (held) atLocked++;
    else listed++;
    // By source, only people at a company on Merlin: the "N at companies on Merlin" beside a file's rows.
    if (c.companyId) for (const x of c.src) bySource[x] = (bySource[x] ?? 0) + 1;
  }
  return { known: listed + atLocked, listed, atLocked, bySource, files: { linkedin: p?.linkedin ? p.linkedin.rows.length : null, csv: p?.csv ? p.csv.rows.length : null } };
}

/** Someone the member knows at a company, as the ways in there have them: the one answer behind my_network and the paths. */
export interface KnowsHere {
  key: string;
  /** "decides there", "works there", "holds a seat there now", "held a fractional seat there until 2020". */
  how: string;
  decides: boolean;
  /** Only connected on LinkedIn, never in touch: a way in, never someone they know. */
  untouched: boolean;
}
const knowsMemo = new WeakMap<Found, Map<string, KnowsHere[]>>();
/** Everyone in the member's own contacts with a way in of their own at each company (internal id), from the ways in themselves. */
export function knowsBy(seed: Seed, s: State, m: Member, nowMs = Date.now()): Map<string, KnowsHere[]> {
  const f = foundFor(seed, s, m, nowMs);
  let hit = knowsMemo.get(f);
  if (hit) return hit;
  hit = new Map();
  const w = worldOf(seed, s, nowMs);
  for (const [key, list] of f.byContact) {
    const c = f.contacts.get(key);
    if (!c) continue;
    for (const t of list) {
      if (t.degree !== 1) continue;
      const end = t.parts.ownSeat ? (w.seats.get(t.parts.ownSeat)?.to ?? null) : null;
      const decides = t.parts.kind === "leads" || t.parts.kind === "hired";
      const how = decides ? "decides there" : t.parts.kind !== "seat" ? "works there" : t.parts.active ? "holds a seat there now" : `held a fractional seat there${end !== null ? ` until ${Math.floor(end / 12)}` : ""}`;
      const l = hit.get(t.target) ?? [];
      l.push({ key, how, decides, untouched: neverInTouch(c) });
      hit.set(t.target, l);
    }
  }
  knowsMemo.set(f, hit);
  return hit;
}

/** The member's questions, once for a served state and the ways in they were asked beside: find_clients asks about ten companies in a row. */
const asksKept = new WeakMap<State, WeakMap<Found, Promise<ReturnType<typeof asksOf>>>>();
/** How many seat holders at this company wait for the member's "Is this your contact?" (same.ts): no way in goes through them until then. */
export const asksAt = async (seed: Seed, s: State, m: Member, companyId: string): Promise<number> => {
  await namesReady(s, m.id);
  const g = T.graph(seed, s);
  const nowMs = Date.now();
  const f = foundFor(seed, s, m, nowMs);
  const contacts = () => [...f.contacts.values()];
  const at = (asks: ReturnType<typeof asksOf>) => asks.filter((a) => a.seats.some((id) => g.engagements.get(id)?.companyId === companyId)).length;
  if (!connFast() || committedVersion(s) === null) return at(asksOf(seed, s, m, contacts(), nowMs));
  let per = asksKept.get(s);
  if (!per) asksKept.set(s, (per = new WeakMap()));
  let asks = per.get(f);
  if (!asks) {
    per.set(f, (asks = runSliced(asksSteps(seed, s, m, contacts(), nowMs), "asks")));
    asks.catch(() => per!.delete(f));
  }
  return at(await asks);
};

/** Saved views a company matches by free facts: an open role or a seat there in the view's function, the company's facts in its lists. */
export function viewsMatching(seed: Seed, s: State, views: SavedSearch[], companyId: string): string | null {
  if (!views.length) return null;
  const g = T.graph(seed, s);
  const c = g.companies.get(companyId);
  if (!c) return null;
  const engs = [...g.engagements.values()].filter((e) => e.companyId === companyId);
  const facts = { industry: T.live(c, s, "industry"), sellsTo: T.live(c, s, "sellsTo"), employees: T.live(c, s, "employees"), revenue: T.live(c, s, "revenue"), hq: T.live(c, s, "hq"), ...T.geoOf(c, s) };
  const past = engs.filter((e) => !!T.live(e, s, "operator")).length;
  for (const v of views) {
    const { hiredFn, hiredWithin: _w, ...rest } = v; // eslint-disable-line @typescript-eslint/no-unused-vars
    const plain: SavedSearch = { ...rest, ...(hiredFn?.length ? { functions: hiredFn } : {}) };
    const fns = engs.length ? engs.map((e) => T.fnOf(e, s)) : [null];
    if (fns.some((fn) => alertMatches(plain, { function: fn, ...facts, pastHires: past }))) return v.name;
  }
  return null;
}

/** A company's free facts in a line. `cut`: for an app not given every open role, a fact read from a posting there is left out. */
export const factsOf = (seed: Seed, s: State, id: string, cut?: Uncleared) => {
  const c = T.graph(seed, s).companies.get(id);
  const of = (k: string) => (cut?.companies.has(id) && T.valueOf(c, s, k)?.by === "scan" ? null : T.live(c, s, k));
  return [of("industry"), of("employees")].filter(Boolean).join(" · ");
};

/* ---------- the specific ask: who someone can introduce the member to ---------- */

/** "New open role: ", "New fractional role: ", "Contract role: " before a posting's title (lib/roleWork.ts roleLabel). */
const ROLE_HEAD = /^\s*(?:new\s+)?([a-z-]+)\s+role\s*:\s*/i;
const TEAM_HEAD = /^\s*open now\s*:\s*/i;
/** A Crystal Ball row's line as a clause after the company: "hired a fractional CMO 1 month ago", "posted an open VP Sales role". */
export function nowClause(row: RadarSentRow | undefined): string | null {
  const head = (row?.l ?? "").split(" · ")[0].trim();
  if (!row || !head) return null;
  if (row.kind === "role") {
    if (TEAM_HEAD.test(head)) {
      const n = head.replace(TEAM_HEAD, "").replace(/\s*[([{].*$/, "").trim();
      return /^\d{1,2} [^\d$€£]+ roles$/.test(n) ? `posted ${n}` : "posted new roles";
    }
    // The kind of work the label names stays with the title: "posted an open fractional Head of Sales role".
    const word = (ROLE_HEAD.exec(head)?.[1] ?? "").toLowerCase();
    const name = head.replace(ROLE_HEAD, "").replace(/\s*[([{].*$/, "").trim();
    const t = name && word && word !== "open" && !new RegExp(`\\b${word}\\b`, "i").test(name) ? `${word} ${name}` : name;
    return t && !/\d{2,}|[$€£]/.test(t) ? `posted an open ${t} role` : "posted an open fractional role";
  }
  if (row.kind === "funding") return "just raised a round";
  return /^[A-Z][a-z]/.test(head) ? head.charAt(0).toLowerCase() + head.slice(1) : head;
}
/** The way in's strength line: from the member's own Google counts, their messages, or their LinkedIn file. */
function strengthOf(c: Contact, nowMs: number): string {
  // A band only where Merlin derives one (Contact.shown: mail and calendar, messages on Merlin); else how they are connected.
  if (c.shown && ((c.meetings ?? 0) > 0 || (c.emails ?? 0) > 0)) return strengthLine({ meetings: c.meetings, emails: c.emails, both: c.both, first: c.firstMet, last: c.lastMet, warmth: c.shown }, nowMs);
  if (c.shown) return `${c.why} · ${STRENGTH_WORDS[c.shown]}`;
  return c.met || c.msgCount || c.liMsg ? c.why : `${c.why} · Not met yet`;
}

/**
 * For each person the member knows, the companies in the member's own list (their Crystal Ball,
 * a saved view, their Ideal Fractional Profile) that person can introduce them to, ranked by how
 * strong the way in is (the path's score, which carries the relationship's warmth) times how well
 * the company fits (Crystal Ball's band, then a saved view, then the profile). Names only what the
 * member may see: a locked company by its facts with what opening it costs, the person on the
 * other side only when the member can see their name. Never a person key or an internal id.
 */
export function introPlansOf(seed: Seed, s: State, m: Member, f: Found, nowMs = Date.now()): IntroPlanView[] {
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  // Nobody the member knows with a way in: nothing to plan, and the Crystal Ball (the whole table) is not read.
  if (!f.byContact.size) return [];
  let rows = new Map<string, RadarSentRow>();
  try {
    rows = crystalRowsOf(seed, s, m, nowMs);
  } catch {
    /* no Crystal Ball yet */
  }
  const views = (s.connector?.alerts?.[m.id] ?? []) as SavedSearch[];
  const ideal = T.idealIcpOf(seed, s, m.id);
  const icp = ideal && !icpIsEmpty(ideal) ? ideal : null;
  const fn = f.me.words.fn;
  const crystal = T.crystalOf(s, m.id, nowMs);
  const fits = new Map<string, ListFit | null>();
  const fitOf = (id: string): ListFit | null => {
    if (fits.has(id)) return fits.get(id)!;
    const row = rows.get(id);
    let x: ListFit | null = row ? { kind: "ball", band: row.b ?? "Medium" } : null;
    if (!x) {
      const v = viewsMatching(seed, s, views, id);
      if (v) x = { kind: "view", name: v };
    }
    if (!x && icp) {
      const cf = companyFacts(g, s, id);
      if (cf && inIcp(icp, cf)) x = { kind: "profile" };
    }
    fits.set(id, x);
    return x;
  };
  const opener = (id: string) => (rows.has(id) && (crystal === "all" || crystal === "one") ? "Open it free from your Crystal Ball" : `Open it for ${COMPANY_PRICE_SAY}`);
  /** A seat holder's name and role on the other side, only when the member can see them. */
  const holder = (seatId: string | undefined): { name: string | null; role: string | null } => {
    const e = seatId ? g.engagements.get(seatId) : undefined;
    if (!e || !f.me.visible(e.companyId)) return { name: null, role: null };
    const vis = (k: string) => T.cellOf(s, m, e, "engagement", k, idx).s === "value";
    const op = T.cellOf(s, m, e, "engagement", "operator", idx);
    if (op.s !== "value") return { name: null, role: null };
    // A holder who hides their name on their seats is never named here.
    if (T.holderNameHidden(s, e)) return { name: null, role: vis("role") ? (T.live(e, s, "role") ?? null) : null };
    // The name as the seat shows it to this member: a member on Merlin the way they chose (lib/memberName.ts).
    return { name: shownName(op.v) || null, role: vis("role") ? (T.live(e, s, "role") ?? null) : null };
  };
  const leaderName = (pid: string | undefined): string | null => {
    const p = pid ? g.contacts.get(pid) : undefined;
    if (!p || !f.me.visible(p.companyId)) return null;
    return T.cellOf(s, m, p, "contact", "name", idx).s === "value" ? shownName(T.live(p, s, "name") ?? "") || null : null;
  };
  const noLeader = (id: string) => !!fn && fnKnow(s.leaders?.[id], s.leaderReports?.[id]?.[fn], fn, nowMs).s === "none";
  // Companies where the member holds or held a seat: their own clients, never an opening to be introduced to.
  const own = ownSeatTest(seed, s, m);
  const held = new Set([...g.engagements.values()].filter(own).map((e) => e.companyId));

  const out: (IntroPlanView & { r: number })[] = [];
  for (const [key, list] of f.byContact) {
    const c = f.contacts.get(key);
    if (!c) continue;
    const mine: { t: ContactTarget; fit: ListFit; r: number }[] = [];
    for (const t of list) {
      if (held.has(t.target)) continue;
      // In a seat there now, or one with no dates: a peer to catch up with, never someone counted or asked for an introduction there (lib/paths/ties.ts).
      if (t.degree === 1 && (t.parts.kind === "seat" || t.parts.kind === "client") && (t.parts.active || t.parts.undated)) continue;
      const fit = fitOf(t.target);
      // How strong the way in is (its kind, the tie, how recent) times how well the company fits: a likely company through someone two steps away can lead.
      if (fit) mine.push({ t, fit, r: t.q * FIT_WEIGHT(fit) });
    }
    if (!mine.length) continue;
    mine.sort((a, b) => b.r - a.r || a.t.target.localeCompare(b.t.target));
    const targets: IntroTargetView[] = [];
    const lines: IntroAskLine[] = [];
    let locked = 0;
    for (const { t, fit, r } of mine) {
      const named = f.me.visible(t.target) ? (g.companies.get(t.target)?.name ?? null) : null;
      if (!named) locked++;
      if (targets.length >= INTRO_TARGETS_MAX) continue;
      const p = t.parts;
      const other = p.leader ? { name: leaderName(p.leaderId), role: null } : holder(p.otherSeat);
      const facts: IntroFacts = {
        kind: p.kind as IntroFacts["kind"], degree: t.degree, first: c.first, title: p.elsewhere ? null : c.title, company: named, bridge: p.bridge ?? null, bridgeNote: p.bridgeNote ?? p.bridge ?? null,
        fn: p.fn ?? null, active: !!p.active, other: other.name, otherRole: other.role, rel: p.rel ?? null, leader: !!p.leader,
      };
      const why = nowClause(rows.get(t.target));
      const gap = noLeader(t.target) ? `has no ${fn} leader yet` : null;
      const fresh = why && !/\bago$/.test(why) && !/^just /.test(why) ? `just ${why}` : why;
      const nowWords = [why ? why.charAt(0).toUpperCase() + why.slice(1) : null, gap ? `No ${fn} leader on their team page` : null].filter(Boolean).join(" · ") || null;
      targets.push({ id: T.pubId(t.target), name: named, facts: factsOf(seed, s, t.target), inWords: fitWords(fit), now: nowWords, how: howThey(facts), degree: t.degree, score: Math.max(1, Math.round(r * 100)), open: named ? null : opener(t.target) });
      if (named && lines.length < INTRO_NOTE_MAX) lines.push({ company: named, you: howYou({ ...facts, company: named }), now: [fresh, gap].filter(Boolean).join(" and ") || null, person: askPerson(facts), to: askTo(facts, fn) });
    }
    const strength = strengthOf(c, nowMs);
    out.push({
      keys: [c.key, ...(c.aliases ?? [])],
      name: c.name,
      first: c.first,
      strength,
      why: whyLine(strength, mine.length),
      targets,
      count: mine.length,
      locked,
      ask: lines.length ? { lines, locked } : null,
      r: mine[0].r,
    });
  }
  return out
    .sort((a, b) => b.r - a.r || a.name.localeCompare(b.name))
    .slice(0, INTRO_PLANS_MAX)
    .map(({ r: _r, ...x }) => x); // eslint-disable-line @typescript-eslint/no-unused-vars
}
/** People the page carries a plan for (the strongest first). */
export const INTRO_PLANS_MAX = 300;

/** GET /api/paths: the imports, the counts by company, and "Your hidden paths". { on: false } with RN_PATHS off. */
export async function pathsView(token: string | null, nowMs = Date.now()): Promise<PathsAnswer | null> {
  if (!pathsOn()) return { on: false };
  const w = await who(token);
  if (!w) return null;
  const { seed, s, m } = w;
  const p = pathsOf(s, m.id);
  await foundReady(seed, s, m, nowMs, true);
  const f = foundFor(seed, s, m, nowMs);
  const tally = knownTally(seed, s, m, nowMs);
  let ball = new Set<string>();
  // The Crystal Ball reads the whole table (seconds on the real seed after any change): only worth it when there is a way in to place.
  if (f.byCompany.size)
    try {
      ball = crystalCompanyIds(seed, s, m, nowMs);
    } catch {
      /* no Crystal Ball yet */
    }
  const views = (s.connector?.alerts?.[m.id] ?? []) as SavedSearch[];
  const counts: Record<string, { n: number; first: number; at?: number }> = {};
  const targets: (TargetView & { r: number })[] = [];
  for (const [id, x] of f.byCompany) {
    const pub = T.pubId(id);
    counts[pub] = { n: x.n, first: x.first, ...(x.at ? { at: x.at } : {}) };
    const inBall = ball.has(id);
    const view = inBall ? null : viewsMatching(seed, s, views, id);
    if (!inBall && !view) continue;
    targets.push({ id: pub, name: f.me.visible(id) ? (T.graph(seed, s).companies.get(id)?.name ?? null) : null, facts: factsOf(seed, s, id), ball: inBall, view, best: x.paths[0], count: x.n, first: x.first, r: x.paths[0].score });
  }
  targets.sort((a, b) => b.r - a.r || Number(b.ball) - Number(a.ball) || b.count - a.count || a.id.localeCompare(b.id));
  return {
    on: true,
    // At companies on Merlin, from each file: the people you know (knownTally) that file brought, so a file's line and the
    // people-you-know count are one count wherever the file is the only source.
    linkedin: p?.linkedin ? { at: p.linkedin.at, rows: p.linkedin.rows.length, matched: tally.bySource.linkedin, skipped: p.linkedin.skipped, namesOnly: !!p.linkedin.namesOnly, byLink: f.byLink } : null,
    csv: p?.csv ? { at: p.csv.at, rows: p.csv.rows.length, matched: tally.bySource.csv, skipped: p.csv.skipped } : null,
    known: tally,
    googleOn: networkOn(),
    importsLeft: Math.max(0, IMPORTS_DAILY - importsToday(p, nowMs)),
    targets: targets.slice(0, TARGETS_MAX).map(({ r: _r, ...t }) => t), // eslint-disable-line @typescript-eslint/no-unused-vars
    counts,
    people: introPlansOf(seed, s, m, f, nowMs),
    lockedWays: f.lockedWays.size,
    knowAt: new Set([...f.lockedKnow, ...[...f.byContact.values()].flatMap((l) => l.filter(hereNow).map((t) => t.target))]).size,
    // The one warm-paths number, in layers: the same the map, Home's tile, the weekly email and the bell show.
    warm: warmLayersOf(seed, s, m, nowMs).counts,
  };
}

/**
 * GET /api/paths?layers=<public id>: one company's warm path in layers. Layer 2 names the connected fractionals (members
 * see each other's names); layer 3 says only that a connected fractional who turned it on can reach someone there.
 */
export async function companyLayers(token: string | null, companyPub: unknown, nowMs = Date.now()): Promise<CompanyLayerView | { on: false } | null> {
  if (!pathsOn()) return { on: false };
  const w = await who(token);
  if (!w) return null;
  const { seed, s, m } = w;
  const pub = typeof companyPub === "string" ? companyPub.slice(0, 80) : "";
  const none: CompanyLayerView = { id: pub, layer: null, know: 0, links: [], sight: [] };
  const L = warmLayersOf(seed, s, m, nowMs);
  const x = [...L.cos].find(([id]) => T.pubId(id) === pub)?.[1];
  if (!x) return none;
  const first = (n: string) => firstOrFormer(n, n);
  return {
    id: pub,
    layer: x.layer,
    know: x.keys.length,
    links: x.links.map((k) => {
      const name = T.memberNameById(seed, s, k, m.id);
      return { id: T.pubId(k), name, first: first(name), why: KNOW_WORDS[L.links.get(k)?.why ?? "mutual"] };
    }),
    // Never who they know there: the first name of the fractional who can help, and nothing else.
    sight: x.sight.map((k) => ({ id: T.pubId(k), first: first(T.memberNameById(seed, s, k, m.id)) })),
  };
}

/** GET /api/paths?company=: one company's ways in (its public id), best first. */
export async function companyPaths(token: string | null, companyPub: unknown, nowMs = Date.now()): Promise<CompanyPathsView | { on: false } | null> {
  if (!pathsOn()) return { on: false };
  const w = await who(token);
  if (!w) return null;
  const pub = typeof companyPub === "string" ? companyPub.slice(0, 80) : "";
  const f = foundFor(w.seed, w.s, w.m, nowMs);
  for (const [id, x] of f.byCompany) if (T.pubId(id) === pub) return { id: pub, paths: x.paths };
  return { id: pub, paths: [] };
}

/* ---------- the connector: counts only, never who ---------- */

/** get_company's one line: "You have 2 ways in through people you know. Open Merlin to see them." Never a name. */
export async function pathsLine(member: Member, companyPub: string, nowMs = Date.now()): Promise<{ ways_in_through_people_you_know?: string }> {
  if (!pathsOn()) return {};
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const { companyInternalOf, waysTally } = await import("./ways");
  const id = companyInternalOf(seed, s, companyPub);
  if (!id) return {};
  if (connFast()) await waysReady(seed, s, member, nowMs);
  // The same routes ways_in lists, counted by the same function: never a second number.
  const n = waysTally(seed, s, member, id, nowMs);
  const said = [n.known ? `You have ${waysWords(n.known)}.` : "", untouchedWords(n.untouched)].filter(Boolean).join(" ");
  return said ? { ways_in_through_people_you_know: `${said} Open the company in Merlin to see who and how.` } : {};
}

/**
 * my_account's one line: warm paths, the one count every screen shows (lib/countRules.ts WarmCount, from warmOf), with the
 * part at locked companies said apart. Counts only, never who.
 */
export async function accountPathsLine(member: Member, nowMs = Date.now()): Promise<{ smart_ways_in?: string }> {
  if (!pathsOn()) return {};
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const { warmOf, warmReady } = await import("./ways");
  const wc = (connFast() ? await warmReady(seed, s, member, nowMs) : warmOf(seed, s, member, nowMs)).warmCount;
  if (!wc || !wc.companies) return {};
  const head = `${warmLine(wc.companies)} through your contacts, connections or a fellow fractional, the count Warm Paths shows.`;
  const open = wc.open ? `${wc.open.toLocaleString("en-US")} of them ${wc.open === 1 ? "is a company" : "are companies"} you can see: Warm Paths in Merlin lists them with who to ask.` : "";
  return { smart_ways_in: [head, open, lockedWaysWords(wc.locked)].filter(Boolean).join(" ") };
}

/* ---------- People I know (the People page, the person bubble) ---------- */

/** Who the member knows at companies on Merlin, at most this many (the strongest first). */
export const KNOWN_MAX = 3000;
const WARM_ORDER = ["Hot", "Warm", "Fading", "Cold"];

/**
 * GET /api/paths?known=1: everyone the member knows at a company on Merlin, from each of their own
 * sources merged (contactsOf), strongest first. Their own words only (the name, title and email from
 * their own file, contacts or messages). `record` names which person record on file this is, only
 * where the match is precise (the same public profile, or the one record with the same name at the
 * same company: lib/paths/find.ts leadersOfContact) and only at a company the member can see, so a
 * locked company's people stay as locked as they are. The record's own cells keep their locks: the
 * page reads them from the table, never from here.
 */
export async function knownView(token: string | null, nowMs = Date.now()): Promise<KnownView | { on: false } | null> {
  if (!pathsOn()) return { on: false };
  const w = await who(token);
  if (!w) return null;
  const { seed, s, m } = w;
  await namesReady(s, m.id);
  const { contacts } = await contactsReady(seed, s, m, nowMs);
  const world = worldOf(seed, s, nowMs);
  const me = meOf(seed, s, m, nowMs);
  const away = awayOf(s, m.id);
  const p = pathsOf(s, m.id);
  const hide = lockedMatchesHidden();
  const people: (KnownPersonView & { r: number })[] = [];
  const holders: KnownPersonView[] = [];
  const invited: NonNullable<KnownView["invited"]> = [];
  const g = T.graph(seed, s);
  let messages = 0;
  const locked = new Set<string>();
  let lockedPeople = 0;
  // An address the member already has for someone with none on their entry (ownEmailFor), and their dated sightings.
  const seenAll = ownSightings(s, m);
  // In steps: a file of 40,000 connections has thousands of people here.
  const list = function* (): Steps<void> {
    let n = 0;
    for (const c of contacts) {
      if ((++n & STEP_EVERY) === 0) yield;
      if (c.src.includes("messages")) messages++;
      // The member themself is never someone they know.
      if (c.member === m.id || (c.nameKey && c.nameKey === me.nameKey)) continue;
      // An unanswered LinkedIn invitation is no tie (owner, Dec 23, 2026): a fact on the person's record, at companies they can see.
      if (isInviteOnly(c)) {
        for (const l of leadersOfContact(world, c)) if (me.visible(l.companyId)) invited.push({ record: T.pubId(l.id), fact: c.why });
        continue;
      }
      // Someone the member knows only as the fractional who held a seat there ("You know this person": their own Google
      // contact matched a seat holder they can see by name). Not someone who works there, so listed apart, by the seats'
      // public ids, at companies the member can see: a seat holder's card reads their email from here (the member's own).
      if (!c.companyId && !c.member && c.seats?.length) {
        const own = ownEmailFor(c, seenAll);
        const last = maxDay(c.lastMet, c.msgLast);
        const tv = tieView(contactEvidence(c), nowMs);
        const seats = c.seats.filter((id) => {
          const e = g.engagements.get(id);
          return !!e && me.visible(e.companyId);
        });
        if (seats.length && !isAway(c, away))
          holders.push({ key: c.key, name: c.name, title: c.title, company: null, src: c.src, warmth: c.shown ?? null, why: c.why, last, lastKind: c.lastMet ? ((c.meetings ?? 0) > 0 ? "Meeting" : "Email") : null, tie: tv.label, tieLine: tv.line, email: c.email ?? own?.email ?? null, profile: c.linkedin, record: null, member: null, away: false, seats: seats.map((id) => T.pubId(id)), ...(c.gsrc?.length ? { gsrc: c.gsrc } : {}), ...(c.said ? { said: true as const } : {}) });
        continue;
      }
      if (!c.companyId && !c.member) continue;
      const seen = !!c.companyId && me.visible(c.companyId);
      // Someone from the member's own files at a company still locked for them: counted, never which (types.ts fromFile).
      // A member they know stays listed, at no company.
      const held = hide && !!c.companyId && !seen && fromFile(c.src);
      if (held) {
        locked.add(c.companyId!);
        if (!c.member) {
          lockedPeople++;
          continue;
        }
      }
      const recs = seen ? leadersOfContact(world, c).filter((l) => l.companyId === c.companyId) : [];
      const own = ownEmailFor(c, seenAll);
      const email = c.email ?? own?.email ?? null;
      const emailFrom = c.email ? (c.emailFrom ?? null) : (own?.from ?? null);
      // Their sightings at that same address in the member's own Google metadata, dated (days only, never what was written):
      // the first and last touch, and where they were then.
      const at = email ? (seenAll.get(c.nameKey ?? "") ?? []).filter((x) => x.email === email.toLowerCase() && (x.first || x.last)) : [];
      const lastSeen = at.filter((x) => !!x.last).sort((a, b) => (a.last! < b.last! ? 1 : -1))[0] ?? null;
      const lastMet = maxDay(c.lastMet, lastSeen?.last);
      const lastMeeting = lastMet && lastMet === (c.lastMet ?? null) ? (c.meetings ?? 0) > 0 : (lastSeen?.meetings ?? 0) > 0;
      const firstSeen = at.filter((x) => !!x.first).sort((a, b) => (a.first! < b.first! ? -1 : 1))[0] ?? null;
      const first = minDay(c.firstMet, firstSeen?.first);
      const firstMeeting = first && first === (c.firstMet ?? null) ? (c.meetings ?? 0) > 0 : (firstSeen?.meetings ?? 0) > 0;
      // The last touch Merlin may date: a meeting or email (Google metadata) or a message on Merlin. A LinkedIn export's
      // message days stay in the evidence words (`why`), never as "Last message on Merlin".
      const msg = c.msgLast ?? null;
      const last = lastMet && (!msg || lastMet >= msg) ? lastMet : msg;
      const lastKind = !last ? null : last === lastMet && lastMet ? (lastMeeting ? "Meeting" : "Email") : "Message";
      const connected = c.connected && /^\d{4}-\d{2}-\d{2}$/.test(c.connected) ? c.connected : null;
      const then = seen ? thenOf(world, me, m.id, minDay(connected, first), at, c.companyId) : null;
      const tv = tieView(contactEvidence(c), nowMs);
      people.push({
        key: c.key,
        name: c.name,
        title: c.title,
        company: c.companyId && !held ? T.pubId(c.companyId) : null,
        src: c.src,
        // The band shown: only from mail and calendar or messages on Merlin (Contact.shown), never a LinkedIn export alone.
        warmth: c.shown ?? null,
        why: c.why,
        last,
        lastKind,
        tie: tv.label,
        tieLine: tv.line,
        email,
        ...(email && emailFrom ? { emailFrom } : {}),
        ...(c.gsrc?.length ? { gsrc: c.gsrc } : {}),
        ...marksOf(seed, s, m, c),
        ...(connected ? { connected } : {}),
        ...(first ? { first: first.slice(0, 10), firstKind: firstMeeting ? ("Meeting" as const) : ("Email" as const) } : {}),
        ...(then ? { then } : {}),
        profile: c.linkedin,
        record: recs.length === 1 ? T.pubId(recs[0].id) : null,
        member: c.member ? T.pubId(c.member) : null,
        away: isAway(c, away),
        ...(c.seats?.length ? { seats: c.seats.filter((id) => !!g.engagements.get(id) && me.visible(g.engagements.get(id)!.companyId)).map((id) => T.pubId(id)) } : {}),
        ...(c.said ? { said: true as const } : {}),
        r: (c.warmth ? 10 - WARM_ORDER.indexOf(c.warmth) : 0) * 1e9 + (last ? Date.parse(`${last}T12:00:00Z`) / 1e3 : 0),
      });
    }
  };
  await runSliced(list(), "known");
  const asks = askViews(m, await runSliced(asksSteps(seed, s, m, contacts, nowMs), "known.asks"));
  people.sort((a, b) => b.r - a.r || a.name.localeCompare(b.name));
  // One sentence on the member's recent work, from their own newest ready Evidence Bank case, while it is open to them.
  let recent: string | null = null;
  try {
    const ev = await import("../evidence/store");
    if (ev.evidenceOpen(s, m.id, nowMs)) recent = recentWorkLine(ev.readyAllIn(seed, s, m.id)[0] ?? null);
  } catch {
    recent = null;
  }
  return {
    ...(recent ? { recent } : {}),
    people: people.slice(0, KNOWN_MAX).map(({ r: _r, ...x }) => x), // eslint-disable-line @typescript-eslint/no-unused-vars
    // One count of warm paths at locked companies, the one Warm Paths and the import show (foundFor's lockedWays).
    locked: hide ? foundFor(seed, s, m, nowMs).lockedWays.size : locked.size,
    lockedPeople,
    count: knownTally(seed, s, m, nowMs),
    holders: holders.slice(0, KNOWN_MAX),
    ...(invited.length ? { invited } : {}),
    ...(asks.length ? { asks } : {}),
    sources: { google: networkOn() && !!(s as WithPaths).network?.[m.id]?.google, linkedin: p?.linkedin ? p.linkedin.rows.length : null, csv: p?.csv ? p.csv.rows.length : null, messages },
  };
}
