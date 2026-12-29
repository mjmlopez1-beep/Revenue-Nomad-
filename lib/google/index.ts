/**
 * Your network (lib/google/types.ts says what is kept and why): connecting Google, the daily
 * sync, what the member's own Claude saves, the member's own view, and deleting it all.
 *
 * Every read here is for the signed-in member's own entry in State.network. Nothing in this file
 * builds anything for another member, an admin (Pilot metrics get counts only, networkCounts), the
 * radar's shared model or the weekly email. One thing leaves the app: Merlin's scheduled emails to the
 * member alone may name people from their own saved contacts, only with that member's yes and while Google
 * is connected (lib/policy/names.ts, lib/cadence/own.ts; owner, Dec 22, 2026, Privacy 1.8). Never an address, never
 * anything from Gmail headers or a meeting, and never Slack, a webhook, the connector or a log.
 */
import { tidyTitle } from "../titleTidy";
import { noOf, Room } from "../room";
import { timed, timedSteps } from "../slow";
import { crystalBucket } from "../radar/bucket";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { coverGoogle, googleLine } from "../policy/agree";
import { forgetNames } from "../policy/names";
import { ActionError, carriedAcross, committedVersion, peopleCarry, fractionalInternals as F, isAdmin, isCommittedState, loadSeed, loadState, memberByToken, stateUnder, tableInternals as T, type Member, type Seed, type State } from "../table";
import { Handoffs } from "../db/claims";
import { functionOf, siteKey } from "../tableFields";
import { goingNow, undatedSeat } from "../seatNow";
import {
  ASKED_MS, CLAUDE_ENTRIES_MAX, CLAUDE_FRACTIONALS_MAX, PEOPLE_MAX, WAITING_DAYS, WAITING_MAX, CLAUDE_NEW_DAILY, CLAUDE_SAVES_DAILY, NOT_REL, NOT_REL_MAX, NOT_REL_WORDS, NOT_SEATS_MAX, SEAT_SURE_MEETINGS, SEAT_SURE_MONTHS, companyScore, companyTouch, companyWarmth,
  isFreeMail, mergeCompany, networkIds, networkOn, touchWords, warmthFor, warmthScore, WARMTH_RANK, domainOf, deleteDayOf, goneExpired, seatConfirmFields,
  type ClaudeFractional, type ClaudeWaiting, type ClientView, type GoogleLink, type IntroView, type LinkView, type LoosePerson, type LooseView, type MemberNetwork, type NetCompany, type NetCompanyView, type NetPerson, type NetPersonView, type NetworkAnswer,
  type NetworkView, type NotRelWhy, type SeatGuessView, type SetKind, type SetView, type SourceData, type SyncStage,
} from "./types";
import { domainName, judgeCompany, personKind, seatPattern } from "./judge";
import { oddsForSteps } from "./odds";
import { companyFacts } from "../radar/signals";
import { icpIsEmpty, inIcp, warmthMultiplier } from "../radar/match";
import { crystalCompanyIds, crystalIdsExcept, warmCrystal } from "../radar";
import { sentRestsOn, type Uncleared } from "../scan/clearedOnFile";
import { passesFresh, passToken } from "../radar/signals";
import { inTurn, runSliced, runSync, STEP_EVERY } from "../radar/steps";
import { together, type Steps } from "../stepping";
const tokenIds = new WeakMap<object, number>();
let tokenNext = 0;
const tokenId = (t: object) => tokenIds.get(t) ?? (tokenIds.set(t, ++tokenNext), tokenNext);
import * as P from "../pipeline";
import { forgetSource as forgetRouteSource } from "../paths/plan";
import {
  MAIN_SCOPES, SCOPE_GMAIL, gmailOwnClient, gmailScopes, gmailTester, googleConfigured, googleVerified, hasCalendar, hasCalendarList, hasContacts, hasGmail, hasOtherContacts,
} from "./config";
import { seal, unseal } from "./crypto";
import { FIND_MAX, LOOK_DAYS, findId, findWhoOn, leftOut, withOne, without, type FindBefore } from "./find";
import * as G from "./api";
import { forgetGrant, sendGrantToken } from "../send";
import { CLAUDE_FIELDS, relationships, calendarSource, cleanDate, contactsSource, gmailSource, looksLikeText, makeDirectory, matchDomain, matchOrg, metCount, nameMatchKey, type Directory } from "./compute";
import { likelyKeys, spelledName } from "../likelyName";
import { seatNameFor } from "../seatName";
import { calledDecider } from "../decidesTitle";
import { blockedWith } from "../paths/links";
import { shownName } from "../paths/place";
import type { MemberPaths } from "../paths/types";
import { asDraftName, draftName } from "../personDrafts";
import { giveWay } from "../stateCopy";
import { forgetKnown } from "../notify/knownForget";
export { nameMatchKey };

const DAY = 86_400_000;
export const WINDOW_MONTHS = 24;
export const AHEAD_DAYS = 30;
const STATE_TTL_MS = 10 * 60_000;

type Kind = "google" | "gmail";

/* ---------- the member ---------- */

async function who(token: string | null): Promise<{ seed: Seed; s: State; m: Member } | null> {
  if (!token) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  // No Crystal Ball here: a connect, a count or a status never waits for its passes. The network's list warms at the
  // moment it reads them (networkView).
  return m ? { seed, s, m } : null;
}

const netOf = (s: State, id: string): MemberNetwork | undefined => (s as State & { network?: Record<string, MemberNetwork> }).network?.[id];
const netsOf = (s: State) => ((s as State & { network?: Record<string, MemberNetwork> }).network ??= {});

/** The member's own domains (their Merlin and Google emails), never matched to a company. Free mail isn't one. */
function ownDomains(m: Member, n: MemberNetwork | undefined): Set<string> {
  const out = new Set<string>();
  for (const e of [m.email, n?.google?.email, n?.gmail?.email]) {
    const d = domainOf(e);
    if (d && !isFreeMail(d)) out.add(d);
  }
  return out;
}

/* ---------- the companies on Merlin (kept per state) ---------- */

const graphs = new WeakMap<State, ReturnType<typeof T.graph>>();
function graphOf(seed: Seed, s: State) {
  let g = graphs.get(s);
  if (!g) graphs.set(s, (g = T.graph(seed, s)));
  return g;
}
const dirs = new WeakMap<State, Directory>();
function directory(seed: Seed, s: State): Directory {
  s = stateUnder(s);
  let d = dirs.get(s);
  if (!d) {
    const g = graphOf(seed, s);
    d = makeDirectory([...g.companies.values()].map((c) => ({ id: c.id, website: T.live(c, s, "website"), name: c.name })));
    dirs.set(s, d);
  }
  return d;
}

/* ---------- the OAuth state (one time, 10 minutes, same browser, same member) ---------- */

const hashOf = (v: string) => createHash("sha256").update(`rn-google-state:${v}`).digest("hex");
/** A consent page under way. `own`: a Gmail start on its own OAuth client (GOOGLE_GMAIL_CLIENT_ID), so the callback swaps the code on that client. */
const states = new Handoffs<{ memberId: string; kind: Kind; from: string; own?: boolean; /** Their button said their pods see names from it too. */ said?: boolean }>("google-state", STATE_TTL_MS);

export type StartResult = { ok: true; url: string; state: string } | { ok: false; why: "off" | "signed_out" | "not_configured" | "not_allowed" };

/** GET /api/integrations/google/start: the consent page for Calendar and Contacts, or (kind gmail) for Gmail headers. */
export async function startConnect(token: string | null, origin: string, kind: Kind = "google", from = "", said = false): Promise<StartResult> {
  if (!networkOn()) return { ok: false, why: "off" };
  if (!googleConfigured()) return { ok: false, why: "not_configured" };
  const w = await who(token);
  if (!w) return { ok: false, why: "signed_out" };
  const n = netOf(w.s, w.m.id);
  if (kind === "gmail" && (!gmailTester(w.m.email, n?.google?.email) || !n?.google)) return { ok: false, why: "not_allowed" };
  const state = randomBytes(32).toString("base64url");
  // Gmail on its own client (a separate Google Cloud project): its own consent screen, only its own sign-in and gmail.metadata.
  const own = kind === "gmail" && gmailOwnClient();
  await states.put(hashOf(state), { memberId: w.m.id, kind, from: from === "onboard" || (from === "findwho" && findWhoOn()) ? from : "", ...(own ? { own: true } : {}), ...(said && kind === "google" ? { said: true } : {}) });
  const scopes = kind === "gmail" ? gmailScopes(own) : MAIN_SCOPES;
  return { ok: true, url: G.authorizeUrl(kind, scopes, state, origin, kind === "gmail" ? n?.google?.email : undefined, own), state };
}

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** "blocked": Google said no while Merlin's app is still in Google's check (RN_GOOGLE_VERIFIED off), most likely an account not on its test list. */
export type Outcome = "connected" | "gmail" | "denied" | "blocked" | "scopes" | "failed";

/**
 * GET /api/integrations/google/callback. The state must be known, unexpired, the browser's own
 * (the cookie) and the signed-in member's. Then the code is swapped for tokens, the refresh token
 * sealed and kept, and the first sync starts in the background.
 */
export async function finishConnect(
  token: string | null,
  q: { state: string | null; code: string | null; error: string | null },
  cookie: string | null,
  origin: string,
): Promise<{ outcome: Outcome; from: string }> {
  const raw = String(q.state ?? "");
  const got = raw && raw.length <= 200 ? await states.take(hashOf(raw)) : null;
  if (!got || !cookie || !same(cookie, raw) || !networkOn() || !googleConfigured()) return { outcome: "failed", from: "" };
  const w = await who(token);
  if (!w || w.m.id !== got.memberId) return { outcome: "failed", from: got.from };
  // Before Google finishes checking Merlin's app, its "access_denied" is most often Google turning an account away, not the member's Cancel.
  if (q.error) return { outcome: q.error === "access_denied" ? (googleVerified() ? "denied" : "blocked") : "failed", from: got.from };
  const code = String(q.code ?? "");
  if (!code || code.length > 1000) return { outcome: "failed", from: got.from };
  let t: G.Tokens;
  try {
    t = await G.exchangeCode(got.kind, code, origin, got.own);
  } catch (e) {
    console.error(`Google connect: the code exchange failed (${e instanceof G.GoogleError ? e.code : "error"})`);
    return { outcome: "failed", from: got.from };
  }
  if (!t.refresh) {
    console.error("Google connect: no refresh token came back");
    return { outcome: "failed", from: got.from };
  }
  const now = new Date().toISOString();
  const look = got.kind === "google" && got.from === "findwho" && findWhoOn();
  if (got.kind === "google") {
    if (!hasCalendar(t.scopes) && !hasContacts(t.scopes)) {
      void G.revoke(t.refresh);
      return { outcome: "scopes", from: got.from };
    }
    const link: GoogleLink = { token: seal(t.refresh), email: t.email ?? "", scopes: t.scopes.filter((x) => x.startsWith("https://")), connectedAt: now, status: "ok" };
    await T.mutate((s) => {
      const nets = netsOf(s);
      const had = nets[w.m.id];
      const n: MemberNetwork = (nets[w.m.id] = { ...had, google: link });
      // Find who I know: what the first read finds waits for the member's Keep. Connected anywhere else, it comes in as always.
      if (look) {
        if (!had?.cal && !had?.con) n.find = { ...had?.find, hold: true };
        n.found ??= now;
      } else {
        delete n.look;
        if (n.find?.hold) delete n.find.hold;
      }
      forgetNames(s, w.m.id);
      if (got.said) coverGoogle(s, w.m.id, Date.now());
    });
    access.set(`${w.m.id}:google`, { access: t.access, exp: t.expiresAt, sealed: link.token });
  } else {
    if (!hasGmail(t.scopes)) {
      // Its own grant (the Gmail project): nothing else rides on it, so it goes back. On the main client it is the main grant: kept.
      if (got.own) void G.revoke(t.refresh);
      return { outcome: "scopes", from: got.from };
    }
    let email = t.email ?? "";
    try {
      email = (await G.gmailProfile(t.access)).email ?? email;
    } catch {
      /* the profile is only for the member's own domain */
    }
    // Kept apart from the main connection: its own sealed refresh token, marked with the client it was made on.
    const link: GoogleLink = { token: seal(t.refresh), email, scopes: [SCOPE_GMAIL], connectedAt: now, status: "ok", ...(got.own ? { ownClient: true } : {}) };
    await T.mutate((s) => {
      const nets = netsOf(s);
      if (!nets[w.m.id]?.google) throw new ActionError("Connect Calendar and Contacts first.");
      nets[w.m.id].gmail = link;
    }).catch(() => null);
    access.set(`${w.m.id}:gmail`, { access: t.access, exp: t.expiresAt, sealed: link.token });
  }
  void syncMember(w.m.id, Date.now(), look).catch((e) => console.error(`Google sync failed (${e instanceof G.GoogleError ? e.code : "error"})`));
  return { outcome: got.kind === "gmail" ? "gmail" : "connected", from: got.from };
}

/* ---------- access tokens (memory only) ---------- */

const access = new Map<string, { access: string; exp: number; sealed: string }>();

async function accessFor(memberId: string, kind: Kind, link: GoogleLink): Promise<string> {
  const k = `${memberId}:${kind}`;
  const hit = access.get(k);
  if (hit && hit.sealed === link.token && hit.exp > Date.now() + 60_000) return hit.access;
  const refresh = unseal(link.token);
  if (!refresh) throw new G.GoogleError("invalid_grant");
  // Refreshed on the client the token was made with (a Gmail link's ownClient), whatever the variables say now.
  const t = await G.refreshAccess(kind, refresh, kind === "gmail" ? !!link.ownClient : false);
  access.set(k, { access: t.access, exp: t.expiresAt, sealed: link.token });
  return t.access;
}

/** Run with an access token; when Google says it is no good any more (401), refresh once and try again. */
async function withAccess<T>(memberId: string, kind: Kind, link: GoogleLink, fn: (access: string) => Promise<T>): Promise<T> {
  try {
    return await fn(await accessFor(memberId, kind, link));
  } catch (e) {
    if (!(e instanceof G.GoogleError) || e.status !== 401) throw e;
    access.delete(`${memberId}:${kind}`);
    return fn(await accessFor(memberId, kind, link));
  }
}

/* ---------- the sync ---------- */

const syncing = new Set<string>();
export const isSyncing = (memberId: string) => syncing.has(memberId);
/** What a running read is on (memory only): the connect moment's progress says it as it is. */
const stages = new Map<string, SyncStage>();
/**
 * Tests only (RN_SCAN_TEST=1): RN_GOOGLE_SYNC_SLOW_MS holds each part of a read this long, so the
 * progress state can be looked at against the fake Google. Nothing on a real server.
 */
const slow = async () => {
  const ms = process.env.RN_SCAN_TEST === "1" ? Number(process.env.RN_GOOGLE_SYNC_SLOW_MS) || 0 : 0;
  if (ms > 0) await new Promise((r) => setTimeout(r, Math.min(ms, 60_000)));
};

/** Find who I know, while its look runs (memory only): how many people each part has so far. Counts, never who. */
export interface LookCount {
  k: "calendar" | "contacts" | "gmail";
  n: number;
  done: boolean;
}
const looks = new Map<string, LookCount[]>();
const lookFailed = new Set<string>();
export const lookRunning = (memberId: string): LookCount[] | null => looks.get(memberId) ?? null;
export const lookDidFail = (memberId: string): boolean => lookFailed.has(memberId);
/** The companies with an open deal on the member's pipeline (internal ids). */
const dealsOf = (s: State, memberId: string) => new Set((s.pipeline?.[memberId]?.entries ?? []).filter((e) => P.isOpen(e.stage)).map((e) => e.companyId));

/** Google said the grant is gone: Needs reconnecting, and when that was first seen (the 30 days of GONE_KEEP_DAYS count from it). */
async function markGone(memberId: string, kind: Kind, connectedAt: string, nowMs: number) {
  await T.mutate((s) => {
    const l = netOf(s, memberId)?.[kind];
    if (l && l.connectedAt === connectedAt) {
      l.status = "reconnect";
      l.goneAt ??= new Date(nowMs).toISOString();
      if (kind === "google") forgetNames(s, memberId);
    }
  });
}

/**
 * Read the member's Calendar (the past WINDOW_MONTHS and the next AHEAD_DAYS, primary and other
 * owned calendars), Contacts (saved, and other contacts when granted) and, for a Gmail test member,
 * Gmail headers, and keep only the per-company conclusions. A source that fails keeps what it had.
 */
export async function syncMember(memberId: string, nowMs = Date.now(), look = false): Promise<{ ok: boolean; error?: string }> {
  if (!networkOn() || syncing.has(memberId)) return { ok: false, error: "busy" };
  syncing.add(memberId);
  if (look) looks.set(memberId, []), lookFailed.delete(memberId);
  try {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const m = T.memberIndex(seed, s).byId.get(memberId);
    const n = netOf(s, memberId);
    if (!m || !n) return { ok: false, error: "gone" };
    // Find who I know connected this account and nothing was kept yet: nothing is read until the member asks for a look.
    if (!look && findWhoOn() && n.find?.hold) return { ok: false, error: "waiting" };
    const count = (k: LookCount["k"], c: number, done: boolean) => {
      const l = looks.get(memberId);
      if (!look || !l) return;
      const at = l.find((x) => x.k === k);
      if (at) Object.assign(at, { n: c, done });
      else l.push({ k, n: c, done });
    };
    const own = ownDomains(m, n);
    // Someone whose name a fractional on a seat has is kept even with no title and no company, to ask "Is this your contact?" (lib/paths/same.ts).
    const dir: Directory = { ...directory(seed, s), holders: likelyHolders(seed, s) };
    const from = nowMs - WINDOW_MONTHS * 30.44 * DAY;
    const out: { cal?: SourceData; con?: SourceData; gm?: SourceData; google?: { at?: string; error?: string }; gmail?: { at?: string; error?: string } } = {};
    let error: string | undefined;
    const g = n.google;
    if (g && g.status !== "reconnect") {
      if (hasCalendar(g.scopes)) count("calendar", 0, false);
      if (hasContacts(g.scopes)) count("contacts", 0, false);
      if (hasContacts(g.scopes) && hasOtherContacts(g.scopes)) count("gmail", 0, false);
      try {
        await withAccess(memberId, "google", g, async (acc) => {
          if (hasCalendar(g.scopes)) {
            stages.set(memberId, "calendar");
            await slow();
            const cals = await G.ownedCalendars(acc, hasCalendarList(g.scopes));
            const events = (await Promise.all(cals.map((c) => G.calendarEvents(acc, c, from, nowMs + AHEAD_DAYS * DAY)))).flat();
            out.cal = calendarSource(events, dir, own, nowMs);
            if (look) count("calendar", metCount(events, own, nowMs), true);
          }
          if (hasContacts(g.scopes)) {
            stages.set(memberId, "contacts");
            await slow();
            const saved = await G.contacts(acc, false, (k) => count("contacts", k, false));
            if (look) count("contacts", saved.length, true), await slow();
            const other = hasOtherContacts(g.scopes) ? await G.contacts(acc, true, (k) => count("gmail", k, false)).catch((e) => (G.isDenied(e) ? [] : Promise.reject(e))) : [];
            out.con = contactsSource(saved, other, dir, own, nowMs);
            if (hasOtherContacts(g.scopes)) count("gmail", other.length, true);
          }
        });
        out.google = { at: new Date(nowMs).toISOString() };
      } catch (e) {
        if (G.isGone(e)) await markGone(memberId, "google", g.connectedAt, nowMs);
        error = e instanceof G.GoogleError ? e.code : "error";
        out.google = { error };
      }
    }
    const gl = n.gmail;
    if (gl && gl.status !== "reconnect" && gmailTester(m.email, g?.email)) {
      try {
        stages.set(memberId, "gmail");
        const self = new Set([m.email.toLowerCase(), g?.email, gl.email].filter((x): x is string => !!x));
        out.gm = gmailSource(await withAccess(memberId, "gmail", gl, (acc) => G.gmailHeaders(acc, from)), self, dir, own, nowMs);
        out.gmail = { at: new Date(nowMs).toISOString() };
      } catch (e) {
        if (G.isGone(e)) await markGone(memberId, "gmail", gl.connectedAt, nowMs);
        error ??= e instanceof G.GoogleError ? e.code : "error";
        out.gmail = { error: e instanceof G.GoogleError ? e.code : "error" };
      }
    }
    stages.set(memberId, "matching");
    await slow();
    if (look) return await keepLook(memberId, g, out, nowMs, error);
    // Who the member left out of Find who I know stays out.
    const drop = leftOut(memberId, n.find, dealsOf(s, memberId));
    if (drop) for (const k of ["cal", "con", "gm"] as const) if (out[k]) out[k] = without(out[k]!, drop);
    // The match reads the member's Crystal Ball: its whole-table passes in steps first (2026-12-21: 7 seconds at once).
    await warmCrystal(seed, s, m, nowMs).catch(() => undefined);
    const auto = judgedAuto(seed, s, { ...n, ...(out.cal ? { cal: out.cal } : {}), ...(out.con ? { con: out.con } : {}), ...(out.gm ? { gm: out.gm } : {}) }, m, nowMs);
    await T.mutate((d) => {
      const cur = netOf(d, memberId);
      if (!cur) return;
      cur.auto = auto;
      // Only what the same connection read: one made again (or removed) while this ran wins.
      if (cur.google && g && cur.google.connectedAt === g.connectedAt) {
        if (out.cal) cur.cal = out.cal;
        if (out.con) cur.con = out.con;
        if (out.google?.at) {
          // The first read of this connection: how long it took, by the clock (the connect moment says it only when measured).
          if (!cur.google.syncedAt && cur.google.firstMs === undefined) {
            const took = Date.now() - Date.parse(cur.google.connectedAt);
            if (Number.isFinite(took) && took >= 0 && took < 60 * 60_000) cur.google.firstMs = took;
          }
          cur.google.syncedAt = out.google.at;
          delete cur.google.error;
        } else if (out.google?.error) cur.google.error = out.google.error;
      }
      if (cur.gmail && gl && cur.gmail.connectedAt === gl.connectedAt) {
        if (out.gm) cur.gm = out.gm;
        if (out.gmail?.at) {
          cur.gmail.syncedAt = out.gmail.at;
          delete cur.gmail.error;
        } else if (out.gmail?.error) cur.gmail.error = out.gmail.error;
      }
    });
    // Your pipeline (lib/pipelineActions.ts): replies and meetings this read shows move the member's deals.
    void import("../pipelineActions").then((p) => p.detectNow(memberId)).catch((e) => console.error("pipeline detect failed", e));
    return error ? { ok: false, error } : { ok: true };
  } finally {
    syncing.delete(memberId);
    stages.delete(memberId);
    looks.delete(memberId);
  }
}

/** A look is done: what it found waits for the member, and what they have stays as it is. */
async function keepLook(memberId: string, g: GoogleLink | undefined, out: { cal?: SourceData; con?: SourceData; gm?: SourceData; google?: { at?: string; error?: string } }, nowMs: number, error?: string): Promise<{ ok: boolean; error?: string }> {
  if (!g || !out.google?.at) {
    lookFailed.add(memberId);
    if (error)
      await T.mutate((d) => {
        const l = netOf(d, memberId)?.google;
        if (l && l.connectedAt === g?.connectedAt) l.error = error;
      });
    return { ok: false, error: error ?? "error" };
  }
  await T.mutate((d) => {
    const cur = netOf(d, memberId);
    if (!cur?.google || cur.google.connectedAt !== g.connectedAt) return;
    cur.look = { at: new Date(nowMs).toISOString(), ...(out.cal ? { cal: out.cal } : {}), ...(out.con ? { con: out.con } : {}), ...(out.gm ? { gm: out.gm } : {}) };
    // The first read of this connection is done, though nothing of it counts yet.
    if (cur.find?.hold) cur.google.syncedAt = out.google!.at;
    delete cur.google.error;
  });
  return { ok: true };
}

const NO_FIND = "That isn't on for Merlin yet.";
const LOOK_GONE = "Merlin looked again since then. Check the people once more.";

/** Look through the account that is connected already. Nothing is asked of Google that it did not allow. */
export async function startLook(token: string | null): Promise<void> {
  if (!findWhoOn()) throw new ActionError(NO_FIND);
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  const n = netOf(w.s, w.m.id);
  if (!n?.google) throw new ActionError("Connect Google first.");
  if (n.google.status === "reconnect") throw new ActionError("Google signed Merlin out. Sign in to Google again.");
  if (looks.has(w.m.id)) return;
  if (syncing.has(w.m.id)) throw new ActionError("Merlin is reading your Google account right now. Try again in a minute.");
  void syncMember(w.m.id, Date.now(), true).catch((e) => {
    lookFailed.add(w.m.id);
    console.error(`Google look failed (${e instanceof G.GoogleError ? e.code : "error"})`);
  });
}

/** "Not now": what the look found goes, and everything the member had stays. */
export async function dropLook(token: string | null): Promise<void> {
  if (!findWhoOn()) throw new ActionError(NO_FIND);
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  if (netOf(w.s, w.m.id)?.look)
    await T.mutate((s) => {
      const n = netOf(s, w.m.id);
      if (n) delete n.look;
    });
}

/**
 * Keep: the people ticked come into the member's network, and the rest are remembered as hashes only, so a daily read does
 * not bring them back. `out`: left out by the member. `skip`: at no company that matters, and never ticked. `at`: the look
 * they were shown, so a newer one is never kept unseen.
 */
export async function keepFound(memberId: string, at: string, out: string[], skip: string[], before: FindBefore): Promise<void> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = T.memberIndex(seed, s).byId.get(memberId);
  const drop = new Set([...out, ...skip]);
  const kept = (n: MemberNetwork): MemberNetwork => {
    const gone = (p: NetPerson) => drop.has(findId(memberId, p.key));
    const next = { ...n };
    for (const k of ["cal", "con", "gm"] as const) {
      const src = n.look?.[k] ?? n[k];
      if (src) next[k] = without(src, gone);
    }
    return next;
  };
  const n0 = netOf(s, memberId);
  if (!m || !n0?.look || n0.look.at !== at) throw new ActionError(LOOK_GONE);
  const auto = judgedAuto(seed, s, kept(n0), m, Date.now());
  await T.mutate((d) => {
    const n = netOf(d, memberId);
    if (!n?.look || n.look.at !== at) throw new ActionError(LOOK_GONE);
    const next = kept(n);
    for (const k of ["cal", "con", "gm"] as const) if (next[k]) n[k] = next[k];
    n.auto = auto;
    delete n.look;
    n.find = { ...(out.length ? { out: out.slice(-FIND_MAX) } : {}), ...(skip.length ? { skip: skip.slice(-FIND_MAX) } : {}), before };
    pruneSame(n);
    pruneAway(d, memberId);
  });
  // Meetings and replies with who was kept move the member's deals, as after any read.
  void import("../pipelineActions").then((p) => p.detectNow(memberId)).catch((e) => console.error("pipeline detect failed", e));
}

/** "Keep and write a note": this one person now, the rest still waiting for Keep. */
export async function keepOneFound(memberId: string, at: string, id: string, before: FindBefore): Promise<void> {
  await T.mutate((d) => {
    const n = netOf(d, memberId);
    if (!n?.look || n.look.at !== at) throw new ActionError(LOOK_GONE);
    for (const k of ["cal", "con", "gm"] as const) {
      const src = n.look[k];
      if (!src) continue;
      const only = without(src, (p) => findId(memberId, p.key) !== id);
      if (Object.keys(only.companies).length || only.loose || only.sameName) n[k] = withOne(n[k], only);
    }
    n.look.before ??= before;
    if (n.find?.out) n.find.out = n.find.out.filter((x) => x !== id);
    if (n.find?.skip) n.find.skip = n.find.skip.filter((x) => x !== id);
  });
}

/** What Merlin sets aside in this network (internal id -> kind): a vendor, a recruiter, an investor. Kept with the read for Crystal Ball. */
function judgedAuto(seed: Seed, s: State, n: MemberNetwork, m: Member, nowMs: number): Record<string, SetKind> {
  const out: Record<string, SetKind> = {};
  for (const c of companiesOf(seed, s, n, nowMs, m)) if (c.set?.by === "merlin") out[c.internal] = c.set.kind as SetKind;
  return out;
}

/**
 * The daily syncs share the server's one thread with every page, and each one ends in a change that makes every kept
 * answer be worked out again. Run back to back they held every page for over a minute (2026-12-09). So the visit that
 * woke them loads first (SYNC_START_MS), and each sync is followed by a rest (SYNC_GAP_MS) in which pages catch up.
 */
const SYNC_START_MS = 30_000;
const SYNC_GAP_MS = 20_000;
const rest = (ms: number) =>
  new Promise<void>((done) => {
    const t = setTimeout(done, ms);
    t.unref?.();
  });

/** Members due their daily sync, one at a time, at most once every 10 minutes per process. */
let refreshAt = 0;
let refreshing = false;
export async function refreshDue(nowMs = Date.now()): Promise<number> {
  // Access removed at Google for 30 days: deleted before anything is read again.
  await expireRevoked(nowMs).catch((e) => console.error("Google expiry failed", e instanceof Error ? e.message : "error"));
  if (!networkOn() || refreshing || nowMs - refreshAt < 10 * 60_000) return 0;
  refreshAt = nowMs;
  refreshing = true;
  const began = Date.now();
  try {
    await rest(SYNC_START_MS);
    const s = await loadState();
    const due = Object.entries((s as State & { network?: Record<string, MemberNetwork> }).network ?? {})
      .filter(([, n]) => !(findWhoOn() && n.find?.hold))
      .filter(([, n]) =>
        [n.google, n.gmail].some((l) => l && l.status !== "reconnect" && nowMs - (Date.parse(l.syncedAt ?? l.connectedAt) || 0) > DAY - 30 * 60_000),
      )
      .map(([id]) => id);
    for (const id of due) {
      await timed("google.sync:all", () => syncMember(id, nowMs + (Date.now() - began)).catch(() => null));
      await rest(SYNC_GAP_MS);
    }
    return due.length;
  } finally {
    refreshing = false;
  }
}

/* ---------- deleting what Merlin read from Google ---------- */

/** The people Your network kept from these reads, lowercase names and emails, so lib/pipeline.ts forgetGoogle finds them on entries. */
function peopleOf(srcs: (SourceData | undefined)[]): { names: Set<string>; emails: Set<string> } {
  const names = new Set<string>();
  const emails = new Set<string>();
  for (const p of peopleIn(srcs)) {
    if (p.name) names.add(p.name.trim().toLowerCase());
    if (p.email) emails.add(p.email.trim().toLowerCase());
  }
  return { names, emails };
}
const peopleIn = (srcs: (SourceData | undefined)[]) => srcs.flatMap((src) => (src ? [...Object.values(src.companies).flatMap((c) => c.people), ...(src.loose ?? []), ...(src.sameName ?? [])] : []));

type Going = "everything" | "google" | "gmail";
type Kept = { also: Set<string>; still?: Set<string> };
/** A name as two sources of it are compared: loosely in a to z, and as written in any other script. Empty for no name at all. */
const spell = (name: string | null | undefined) => {
  const n = shownName(name ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
  return /(?![a-z])\p{L}/u.test(n.normalize("NFKD").replace(/\p{M}/gu, "")) ? n : asDraftName(n);
};
/** The same for a whole list, in small steps. */
async function spelled(names: (string | null | undefined)[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (let i = 0; i < names.length; i++) {
    if (i % 500 === 499) await giveWay();
    const n = spell(names[i]);
    if (n) out.add(n);
  }
  return out;
}

/**
 * Of these (a company's public id and a name, as spell has it), the ones the member has from somewhere other than
 * the reads that go: someone left in their network or in their own files, and at that company, someone on its record as they
 * see it or on a proposal or contract of theirs.
 */
async function alsoKnown(seed: Seed, s: State, memberId: string, what: Going, keys: string[]): Promise<Set<string>> {
  if (!keys.length) return new Set();
  const n = netOf(s, memberId);
  const files = (s as State & { paths?: Record<string, MemberPaths> }).paths?.[memberId];
  const have = await spelled([...(files?.linkedin?.rows ?? []).map((r) => `${r.f} ${r.l}`), ...(files?.csv?.rows ?? []).map((r) => r.n), ...peopleIn(what === "gmail" ? [n?.cal, n?.con] : []).map((p) => p.name)]);
  if (!keys.every((k) => have.has(draftName(k)))) {
    const at = new Set(keys.map((k) => k.slice(0, k.indexOf("|"))));
    const put = (companyId: string | null, name: string | undefined) => void (companyId && name && have.add(`${T.pubId(companyId)}|${spell(name)}`));
    const g = await T.graphSliced(seed, s);
    const idx = T.memberIndex(seed, s);
    const me = idx.byId.get(memberId) ?? null;
    for (const [nodes, entity, f] of [[g.contacts, "contact", "name"], [g.engagements, "engagement", "operator"]] as const)
      for (const x of nodes.values()) {
        if (!at.has(T.pubId(x.companyId))) continue;
        const c = T.cellOf(s, me, x, entity, f, idx);
        if (c.s === "value") put(x.companyId, c.v);
      }
    for (const p of s.proposals ?? []) if (p.memberId === memberId) for (const x of [p.signer, ...p.sends.map((y) => y.signer)]) put(p.companyId, x?.name);
    for (const d of s.documents ?? []) if (d.memberId === memberId) for (const x of d.signers) if (!x.sender) put(d.companyId, x.name);
  }
  return new Set(keys.filter((k) => have.has(k) || have.has(draftName(k))));
}

/**
 * Who stays on a deal or an intro ask (lib/pipeline.ts alsoKey) though these reads name them too. Worked out before the save
 * that deletes them (forgetIn). When only Gmail goes, `still` is who stays because Calendar or Contacts have them and nothing else
 * does: they keep Google's mark, by which the assistant leaves their name out (lib/mcp/tools.ts).
 */
async function keptFrom(seed: Seed, s: State, memberId: string, what: Going): Promise<Kept> {
  const n = netOf(s, memberId);
  const log = s.pipeline?.[memberId];
  const on = [...(log?.entries ?? []).map((e) => ({ at: e.companyId as string | null, p: e.to })), ...(log?.opened ?? []).map((x) => ({ at: x.companyId as string | null, p: x.to })), ...(log?.intros ?? []).map((i) => ({ at: i.companyId, p: i.introducer }))]
    .filter((x) => x.p.name)
    .map((x) => ({ marked: !!x.p.google, key: `${x.at ? T.pubId(x.at) : ""}|${spell(x.p.name)}`, also: P.alsoKey(x.at, x.p.name!) }));
  if (!n || !on.length) return { also: new Set() };
  const goes = await spelled(peopleIn(what === "gmail" ? [n.gm] : [n.cal, n.con, n.gm]).map((p) => p.name));
  // Someone marked as from Google goes with the mark, whether or not the reads still have them.
  const people = on.filter((x) => x.marked || goes.has(draftName(x.key)));
  const known = await alsoKnown(seed, s, memberId, what, people.map((x) => x.key));
  const also = new Set(people.filter((x) => known.has(x.key)).map((x) => x.also));
  if (what !== "gmail") return { also };
  const own = await alsoKnown(seed, s, memberId, "everything", people.map((x) => x.key));
  return { also, still: new Set(people.filter((x) => known.has(x.key) && !own.has(x.key)).map((x) => x.also)) };
}

/**
 * Delete what Merlin read from the member's Google account, in a draft state (inside T.mutate):
 *  - "everything": Disconnect and delete everything. The member's whole section, what their own
 *    Claude saved included.
 *  - "google": access removed at Google for GONE_KEEP_DAYS. The tokens, Calendar, Contacts and
 *    Gmail and every conclusion and answer about them; only what their own Claude saved stays.
 *  - "gmail": Drop Gmail, or Gmail's own access removed for GONE_KEEP_DAYS. Its token and what it found.
 * Their pipeline loses what came from those reads (lib/pipeline.ts forgetGoogle: a deal Gmail opened
 * that nobody touched goes, the rest stay as they are without the name and title from Google or
 * "Detected from"). Smart ways in (lib/paths), "You know this person", Your way in, moves and Crystal Ball's
 * "You know someone" are worked out from the network when asked for and never kept, so they go
 * with it, and so does a plan for a way in whose route went through someone from Google (State.routes), a line of the bell about
 * someone only Google knew (lib/notify/knownForget.ts) and a contact from Google set aside (State.paths away). A note the member
 * wrote is their own and stays (State.personDrafts).
 * The LinkedIn import (State.paths) is the member's own upload, with its own Delete.
 */
/** What the member said about a contact goes with the contact (lib/paths/same.ts): only answers about people still in their network stay. */
function pruneSame(n: MemberNetwork): void {
  if (!n.same) return;
  const left = poolOf({ ...n });
  n.same = n.same.map((x) => ({ ...x, keys: x.keys.filter((k) => left.has(k.slice(2))) })).filter((x) => x.keys.length);
  if (!n.same.length) delete n.same;
}
/** The contacts from Google the member set aside (lib/paths, by address) go once nobody left in their network is them. */
function pruneAway(s: State, memberId: string): void {
  const all = (s as State & { paths?: Record<string, MemberPaths> }).paths;
  const p = all?.[memberId];
  if (!p?.away) return;
  const n = netOf(s, memberId);
  const left = n ? poolOf({ ...n }) : null;
  const rest = p.away.filter((k) => !k.startsWith("g:") || !!left?.has(k.slice(2)));
  if (rest.length === p.away.length) return;
  if (rest.length) p.away = rest;
  else delete p.away;
  if (!Object.keys(p).length) delete all![memberId];
}
function forgetIn(s: State, memberId: string, what: Going, kept: Kept) {
  const n = netOf(s, memberId);
  const gmailOnly = what === "gmail";
  const log = s.pipeline?.[memberId];
  if (log) P.forgetGoogle(log, { gmail: true, calendar: !gmailOnly, google: !gmailOnly, ...peopleOf(gmailOnly ? [n?.gm] : [n?.cal, n?.con, n?.gm]), ...kept });
  // Your way in (lib/paths/plan.ts): a plan whose route went through someone from Google goes with it.
  if (!gmailOnly) forgetRouteSource(s.routes, memberId, "google");
  access.delete(`${memberId}:gmail`);
  if (gmailOnly) {
    if (n) {
      delete n.gmail;
      delete n.gm;
      if (n.look) delete n.look.gm;
      pruneSame(n);
    }
    pruneAway(s, memberId);
    forgetKnown(s, memberId);
    return;
  }
  access.delete(`${memberId}:google`);
  // Their yes to emails that name people they know was about this account.
  forgetNames(s, memberId);
  // Approve and send's permission (lib/send) is part of the same Google grant: it goes with it.
  forgetGrant(s, memberId);
  if (what === "google" && (n?.claude || n?.waiting)) netsOf(s)[memberId] = { ...(n.claude ? { claude: n.claude } : {}), ...(n.waiting ? { waiting: n.waiting } : {}), ...(n.asked ? { asked: n.asked } : {}) };
  else delete netsOf(s)[memberId];
  pruneAway(s, memberId);
  // Last, once the network is gone: the bell's lines about someone only Google knew.
  forgetKnown(s, memberId);
}

const dueToExpire = (n: MemberNetwork, nowMs: number) => [n.google, n.gmail].some((l) => l?.status === "reconnect" && (!l.goneAt || goneExpired(l.goneAt, nowMs)));

/**
 * Access removed at Google (a connection Needs reconnecting since goneAt): past GONE_KEEP_DAYS
 * with no new connection, Merlin deletes what it read from it (forgetIn "google", or "gmail" for
 * Gmail's own grant). A connection marked before goneAt was kept gets it now. Runs with the
 * automatic jobs' timer (lib/jobs.ts runDueJobs), before the daily syncs (refreshDue) and before the
 * member's own view, so nothing past its day is shown. `only`: one member. Returns how many members
 * had data deleted.
 */
export async function expireRevoked(nowMs = Date.now(), only?: string): Promise<number> {
  const nets = ((await loadState()) as State & { network?: Record<string, MemberNetwork> }).network ?? {};
  // People a member never kept (ClaudeWaiting) go after WAITING_DAYS.
  const old = (n: MemberNetwork) => !!n.waiting && nowMs - Date.parse(n.waiting.at) > WAITING_DAYS * DAY;
  // So does a look nobody kept (Find who I know).
  const stale = (n: MemberNetwork) => !!n.look && nowMs - Date.parse(n.look.at) > LOOK_DAYS * DAY;
  const todo = Object.entries(nets)
    .filter(([id, n]) => (!only || id === only) && (dueToExpire(n, nowMs) || old(n) || stale(n)))
    .map(([id]) => id);
  if (!todo.length) return 0;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const goingOf = (n: MemberNetwork | undefined) => (n?.google?.status === "reconnect" && goneExpired(n.google.goneAt, nowMs) ? "google" : n?.gmail?.status === "reconnect" && goneExpired(n.gmail.goneAt, nowMs) ? "gmail" : null);
  const kept = new Map<string, Kept>();
  for (const id of todo) {
    const what = goingOf(netOf(s, id));
    if (what) kept.set(id, await keptFrom(seed, s, id, what));
  }
  return T.mutate((d) => {
    let k = 0;
    for (const id of todo) {
      const n = netOf(d, id);
      if (!n) continue;
      if (old(n)) delete n.waiting;
      if (stale(n)) delete n.look;
      for (const l of [n.google, n.gmail]) if (l?.status === "reconnect" && !l.goneAt) l.goneAt = new Date(nowMs).toISOString();
      const what = goingOf(n);
      if (!what) continue;
      forgetIn(d, id, what, kept.get(id) ?? { also: new Set() });
      k++;
    }
    return k;
  });
}

/* ---------- the member's own view ---------- */

const linkView = (l: GoogleLink | undefined): LinkView | null =>
  l
    ? {
        email: l.email,
        status: l.status === "reconnect" ? "reconnect" : "ok",
        goneAt: l.status === "reconnect" ? l.goneAt ?? null : null,
        deleteOn: l.status === "reconnect" && l.goneAt ? deleteDayOf(l.goneAt) : null,
        syncedAt: l.syncedAt ?? null,
        connectedAt: l.connectedAt,
        calendar: hasCalendar(l.scopes),
        contacts: hasContacts(l.scopes),
        error: l.error ?? null,
      }
    : null;

const savesToday = (n: MemberNetwork | undefined, nowMs: number) => [...(n?.claude?.saves ?? []), ...(n?.waiting?.saves ?? [])].filter((at) => nowMs - Date.parse(at) < DAY).length;

/** The member's own seats, by company (internal ids): a seat that is theirs, or that they put their name on (still waiting to be confirmed). */
function heldSeats(seed: Seed, s: State, m: Member, want: Set<string>): Map<string, { id: string; active: boolean; undated?: true }> {
  const held = new Map<string, { id: string; active: boolean; undated?: true }>();
  if (!want.size) return held;
  const g = graphOf(seed, s);
  const idx = T.memberIndex(seed, s);
  for (const e of g.engagements.values()) {
    if (!want.has(e.companyId)) continue;
    const v = T.valueOf(e, s, "operator");
    if (!v || v.status !== "live") continue;
    if (v.memberId === m.id || T.seatHolder(s, idx, e.id, v)?.id === m.id) {
      const active = goingNow(T.live(e, s, "status"), T.live(e, s, "start"), T.live(e, s, "end"));
      // Their own seat with no dates is past, and they may still be there: the company stays set aside, never called a client now.
      const undated = undatedSeat(T.live(e, s, "status"), T.live(e, s, "start"), T.live(e, s, "end"));
      const was = held.get(e.companyId);
      if (!was || (active && !was.active)) held.set(e.companyId, { id: T.pubId(e.id), active, ...(undated ? { undated: true as const } : {}) });
    }
  }
  return held;
}

/* ---------- "You know this person": the member's own contacts who hold a seat ---------- */

/** A title that reads like a fractional's own: fractional, interim, part-time, an advisor, a consultant, "fCMO". */
export const FRACTIONAL_TITLE = /\b(fractional|interim|part[- ]time|advis[eo]r|advisory|consultant|consulting|freelance|outsourced|on[- ]demand|f(cmo|cro|cfo|coo|cto|cpo))\b/i;

/** Seat holder names on file, by nameMatchKey, per state: internal seat ids. Names come only from the seats on file (US seats for names from public profiles, as the seat files give them). */
const holderNames = new WeakMap<State, Map<string, string[]>>();
const likelyOf = new WeakMap<State, Map<string, Set<string>>>();
/** The same names as lib/likelyName.ts reads them, each to the seat names (nameMatchKey) it could be: only to ask, never to match. */
export const likelyHolderIndex = (seed: Seed, s: State): Map<string, Set<string>> => likelyOf.get(s) ?? runSync(likelyHolderSteps(seed, s));
const likelyGoing = new WeakMap<State, Steps<Map<string, Set<string>>>>();
/** likelyHolderIndex in steps: every seat's name is read. One run for every caller waiting on the same state. */
export const likelyHolderSteps = (seed: Seed, s: State): Steps<Map<string, Set<string>>> =>
  together(likelyGoing, s, () => likelyOf.get(s), function* () {
    const idx = new Map<string, Set<string>>();
    let at = 0;
    for (const e of graphOf(seed, s).engagements.values()) {
      if ((++at & STEP_EVERY) === 0) yield;
      const v = T.valueOf(e, s, "operator");
      const k = v && v.status === "live" ? nameMatchKey(v.value) : null;
      if (k) for (const l of likelyKeys(v!.value)) (idx.get(l) ?? idx.set(l, new Set()).get(l)!).add(k);
    }
    likelyOf.set(s, idx);
    return idx;
  });
const likelyHolders = (seed: Seed, s: State): Set<string> => new Set(likelyHolderIndex(seed, s).keys());
export const holderNameIndex = (seed: Seed, s: State): Map<string, string[]> => holderNames.get(s) ?? runSync(holderNameSteps(seed, s));
const holderGoing = new WeakMap<State, Steps<Map<string, string[]>>>();
/** holderNameIndex in steps, as likelyHolderSteps. */
export const holderNameSteps = (seed: Seed, s: State): Steps<Map<string, string[]>> =>
  together(holderGoing, s, () => holderNames.get(s), function* () {
    const idx = new Map<string, string[]>();
    let at = 0;
    for (const e of graphOf(seed, s).engagements.values()) {
      if ((++at & STEP_EVERY) === 0) yield;
      const v = T.valueOf(e, s, "operator");
      if (!v || v.status !== "live") continue;
      const k = nameMatchKey(v.value);
      if (k) idx.set(k, [...(idx.get(k) ?? []), e.id]);
    }
    holderNames.set(s, idx);
    return idx;
  });
/**
 * The seats under one name, as the people they are. Seats join as one person only on proof (one LinkedIn profile or one
 * member: lib/table.ts personIndex); records that nothing links stay apart, and only the member's own "Yes, that's them"
 * (lib/paths/same.ts) covers them together. So: each person the records prove, and every record that could be any of them
 * beside the one proven person, or on their own when there are two. Nothing is ever joined on Merlin's shared record.
 */
const peopleByName = new WeakMap<State, Map<string, { seats: string[]; one: boolean }[]>>();
export function peopleOfName(seed: Seed, s: State, n: string): { seats: string[]; one: boolean }[] {
  let per = peopleByName.get(s);
  if (!per) peopleByName.set(s, (per = new Map()));
  const hit = per.get(n);
  if (hit) return hit;
  const ids = holderNameIndex(seed, s).get(n) ?? [];
  const pi = F.personIndex(graphOf(seed, s), s);
  const keys = T.seedHolderKeys(seed);
  const by = new Map<string, string[]>();
  for (const id of ids) {
    const k = String(pi.groupOf.get(id) ?? `s:${id}`);
    by.set(k, [...(by.get(k) ?? []), id]);
  }
  const proven = [...by].filter(([k, seats]) => !!pi.groups[Number(k)]?.member || seats.some((id) => keys.has(id)));
  const loose = [...by].filter(([k]) => !proven.some(([p]) => p === k));
  const out = proven.length > 1 ? [...proven.map(([, seats]) => ({ seats, one: true })), ...(loose.length ? [{ seats: loose.flatMap(([, x]) => x), one: loose.length === 1 }] : [])] : ids.length ? [{ seats: ids, one: by.size === 1 }] : [];
  per.set(n, out);
  return out;
}
/** Every seat an answer about this one covers: the same person's, and the records of that name nothing links. */
export const seatsWith = (seed: Seed, s: State, n: string, seat: string): string[] => peopleOfName(seed, s, n).find((x) => x.seats.includes(seat))?.seats ?? [];

/** Each member's seats (the seat holder resolves to them), per state: member id -> internal seat ids. */
const memberSeats = new WeakMap<State, Map<string, string[]>>();
function memberSeatIndex(seed: Seed, s: State): Map<string, string[]> {
  let out = memberSeats.get(s);
  if (out) return out;
  out = new Map();
  const idx = T.memberIndex(seed, s);
  for (const e of graphOf(seed, s).engagements.values()) {
    const h = T.seatHolder(s, idx, e.id, T.valueOf(e, s, "operator"));
    if (h) out.set(h.id, [...(out.get(h.id) ?? []), e.id]);
  }
  memberSeats.set(s, out);
  return out;
}

/** One of the member's own contacts who holds (or held) a seat: the company and seat (internal ids), and the person as the network keeps them. */
export interface SeatMatch {
  company: string;
  seat: string;
  fn: string | null;
  now: boolean;
  /** No dates on file (lib/seatNow.ts): past, and still a peer. */
  undated?: true;
  p: NetPerson;
  /** "said": the member told Merlin this contact is them (lib/paths/same.ts). */
  via: "name" | "email" | "said";
}

const pools = new WeakMap<MemberNetwork, Map<string, NetPerson>>();
/** Everyone in the member's network once, by key: at companies on Merlin or at none. */
export function poolOf(n: MemberNetwork): Map<string, NetPerson> {
  let pool = pools.get(n);
  if (pool) return pool;
  pool = new Map();
  for (const id of networkIds(n)) for (const p of mergeCompany(n, id)?.people ?? []) if (!pool.has(p.key)) pool.set(p.key, p);
  for (const p of mergedLoose(n, true)) if (!pool.has(p.key)) pool.set(p.key, p);
  pools.set(n, pool);
  return pool;
}

/**
 * "You know this person": the member's own contacts (every source of their network, at a company
 * on Merlin or not) who hold or held a seat, matched two ways:
 *   - by name: first and last name the same, accents and case folded, and their title reads like a
 *     fractional's or is in the seat's function (so a common name alone never matches);
 *   - by email: the address is a Merlin member's, and the seat is theirs;
 *   - because the member said so ("Yes, that's them", lib/paths/same.ts). A "No" stops the name from ever matching.
 * Only seats the member can see by name (the seat holder's cell is a value for them, at a company
 * they can see), never their own seats. It reads this member's network and nothing of anyone else's, and it is
 * shown to them alone (networkView); the connector never names these people.
 */
export const seatMatchesOf = (seed: Seed, s: State, m: Member, n: MemberNetwork | undefined): SeatMatch[] => runSync(seatMatchSteps(seed, s, m, n));
/** seatMatchesOf in steps (lib/radar/steps.ts), for a reader that gives the thread back between them. */
export function* seatMatchSteps(seed: Seed, s: State, m: Member, n: MemberNetwork | undefined): Generator<void, SeatMatch[]> {
  let at = 0;
  if (!n) return [];
  const g = graphOf(seed, s);
  const idx = T.memberIndex(seed, s);
  yield;
  const names = holderNameIndex(seed, s);
  yield;
  const seatsOf = memberSeatIndex(seed, s);
  yield;
  const known = F.knownCompanies(g, s, idx, m);
  yield;
  const hidden = new Set(n.notPeople ?? []);
  const byEmail = new Map(idx.all.filter((x) => x.email).map((x) => [x.email.trim().toLowerCase(), x]));
  const pool = poolOf(n);
  yield;
  // An answer holds for every seat of the one person it was asked about, and for nobody else of that name who comes on file later.
  const said = new Map<string, boolean>();
  // The member can say yes to someone whose name reads differently on the seat ("Bob" and "Robert"): theirs by the answer.
  const yesOf = new Map<string, string[]>();
  for (const x of n.same ?? []) for (const id of seatsWith(seed, s, x.n, x.seat)) for (const k of x.keys) {
    said.set(`${k}|${id}`, x.yes);
    if (x.yes) yesOf.set(k, [...(yesOf.get(k) ?? []), id]);
  }
  const out: SeatMatch[] = [];
  const seen = new Set<string>();
  const blocked = blockedWith(s, m.id);
  for (const p of pool.values()) {
    if ((at++ & STEP_EVERY) === 0) yield;
    if (hidden.has(p.key)) continue;
    const cands: { id: string; via: SeatMatch["via"] }[] = [];
    const who = p.email ? byEmail.get(p.email.trim().toLowerCase()) : undefined;
    if (who && who.id !== m.id) for (const id of seatsOf.get(who.id) ?? []) cands.push({ id, via: "email" });
    const k = nameMatchKey(p.name);
    // A name and a title place someone only when the records hold one person of that name: several unlinked ones are asked about once.
    const people = k && names.has(k) ? peopleOfName(seed, s, k) : [];
    const sure = people.length === 1 && people[0].one;
    for (const id of new Set([...people.flatMap((x) => x.seats), ...(yesOf.get(`g:${p.key}`) ?? [])])) {
      const yes = said.get(`g:${p.key}|${id}`);
      if (yes || (sure && p.title && yes === undefined)) cands.push({ id, via: yes ? "said" : "name" });
    }
    for (const c of cands) {
      const e = g.engagements.get(c.id);
      if (!e || seen.has(`${p.key}|${e.id}`) || !known.has(e.companyId)) continue;
      const v = T.valueOf(e, s, "operator");
      const holder = T.seatHolder(s, idx, e.id, v);
      if (holder?.id === m.id) continue;
      const fn = T.fnOf(e, s);
      if (c.via === "name" && !(FRACTIONAL_TITLE.test(p.title ?? "") || (!!fn && functionOf(p.title) === fn))) continue;
      // Only a seat holder the member can see by name (lib/seatName.ts: never one who hides it), and nobody on either side of a
      // block with them. Said nowhere: the seat reads as it does for anyone, and nothing tells the member why.
      if (!seatNameFor(g, s, m, e.id, idx) || (holder && blocked.has(holder.id))) continue;
      seen.add(`${p.key}|${e.id}`);
      const status = T.live(e, s, "status");
      const end = T.live(e, s, "end");
      out.push({ company: e.companyId, seat: e.id, fn, now: goingNow(status, T.live(e, s, "start"), end), ...(undatedSeat(status, T.live(e, s, "start"), end) ? { undated: true as const } : {}), p, via: c.via });
    }
  }
  return out;
}

/** `at`: the member's function, and the company with its size, for who decides there. */
const personView = (p: NetPerson, hidden: Set<string>, domain: string | undefined, nowMs: number, at: { fn: string | null; company: string; size: string | null }) => ({
  name: p.name ?? null,
  title: p.title ?? null,
  email: p.email ?? null,
  warmth: warmthFor(p, nowMs),
  last: p.last ?? null,
  next: p.next ?? null,
  meetings: p.meetings ?? 0,
  emails: p.emails ?? 0,
  both: !!p.both,
  dm: calledDecider(p.title, at.fn, at.company, at.size),
  rel: p.rel ?? null,
  src: p.src,
  key: p.key,
  why: touchWords(p, nowMs),
  kind: personKind(p, domain),
  org: p.org ?? null,
  hidden: hidden.has(p.key),
  first: p.first ?? null,
});

/**
 * The member themself, as their own calendar and contacts can show them: their Merlin and Google
 * addresses, and their first and last name. Their own work address at a client (a seat they hold)
 * reads as someone there, so the name catches it. Never a suggestion, a way in or an introducer.
 */
export function selfTest(m: Member, n: MemberNetwork | undefined): (p: { email?: string | null; name?: string | null; key?: string }) => boolean {
  const emails = new Set([m.email, n?.google?.email, n?.gmail?.email].filter((x): x is string => !!x).map((x) => x.trim().toLowerCase()));
  const nk = nameMatchKey(m.name);
  return (p) => {
    const e = (p.email ?? (p.key && p.key.includes("@") ? p.key : "")).trim().toLowerCase();
    if (e && emails.has(e)) return true;
    return !!nk && nameMatchKey(p.name) === nk;
  };
}

/**
 * The merged, matched companies of one member, warmest first. Names come from the table (the
 * member knows them now). With `m`, each is also judged (lib/google/judge.ts: set aside as a
 * vendor, a recruiter or an investor, or what the member said), placed against their profile,
 * scored for their function (lib/google/odds.ts), marked when it is in their Crystal Ball, and
 * read as a client when the calendar shows one (or their own seat is there).
 */
export const companiesOf = (seed: Seed, s: State, n: MemberNetwork | undefined, nowMs = Date.now(), m?: Member): CompaniesList => runSync(companiesSteps(seed, s, n, nowMs, m));
/** companiesOf for an async caller, in steps: a network of 2,400 companies holds the thread for a third of a second at once. */
export async function companiesReady(seed: Seed, s: State, n: MemberNetwork | undefined, nowMs = Date.now(), m?: Member): Promise<CompaniesList> {
  if (n && m) await warmCrystal(seed, s, m, nowMs).catch(() => undefined);
  return runSliced(companiesSteps(seed, s, n, nowMs, m), "google");
}
/** companiesOf in steps. */
export function* companiesSteps(seed: Seed, s: State, n: MemberNetwork | undefined, nowMs: number, m?: Member): Steps<CompaniesList> {
  if (!n) return [];
  // Kept for the served state and the seed: Your network, Warm paths, a way in and the member's own app each read the
  // list on one load, and each used to work it out again (seconds on the real table). Carried across a commit that
  // touched only parts it never reads (googleBlind, set by lib/paths/ways.ts; scripts/test-crystal-carry.mts), and kept
  // for the member's CRYSTAL_KEEP_MS window (lib/radar/bucket.ts), as their Crystal Ball days are. Read it, never change it.
  if (!isCommittedState(s)) return yield* timedSteps("google.companies", companiesNow(seed, s, n, nowMs, m));
  const memo = companiesMemoOf(seed, s);
  const k = `${noOf(n)}:${m ? noOf(m) : ""}`;
  if (!m) {
    let anon = memo.by.get(k);
    if (!anon) memo.by.set(k, (anon = { b: 0, list: yield* timedSteps("google.companies", companiesNow(seed, s, n, nowMs)) }));
    return anon.list;
  }
  const b = crystalBucket(m.id, nowMs);
  let kept = memo.by.get(k);
  if (!kept || kept.b !== b) {
    const token = passToken(s);
    const list = yield* timedSteps("google.companies", companiesNow(seed, s, n, nowMs, m));
    // From passes from before, or replaced on the way: part of it may be from the others, so it is not kept.
    if (!passesFresh(s) || passToken(s) !== token) return list;
    memo.by.set(k, (kept = { b, list }));
  }
  return kept.list;
}
/** The member's company list when it is already kept for this state, else null: nothing is worked out. */
export function companiesKept(seed: Seed, s: State, n: MemberNetwork, nowMs: number, m: Member): CompaniesList | null {
  if (!isCommittedState(s)) return null;
  const kept = companiesMemoOf(seed, s).by.get(`${noOf(n)}:${noOf(m)}`);
  return kept && kept.b === crystalBucket(m.id, nowMs) ? kept.list : null;
}
type CompaniesList = (NetCompanyView & { internal: string })[];
type CompaniesMemo = { seed: Seed; /** By the network and the member as they stand (noOf): a sync makes a new one, and the old goes last. */ by: Room<{ b: number; list: CompaniesList }> };
const companiesMemo = new WeakMap<State, CompaniesMemo>();
let companiesLast: { ver: number; memo: CompaniesMemo } | null = null;
let googleBlind: ReadonlySet<string> | null = null;
let companiesCarried = 0;
export function useGoogleBlind(blind: ReadonlySet<string>): void {
  googleBlind = blind;
}
/** For the checks: Google company lists carried across a commit. */
export const companiesStats = () => ({ carried: companiesCarried });
function companiesMemoOf(seed: Seed, s: State): CompaniesMemo {
  let memo = companiesMemo.get(s);
  if (memo && memo.seed === seed) return memo;
  const last = companiesLast;
  if (last && last.memo.seed === seed && googleBlind && carriedAcross(last.ver, s, googleBlind, { came: true, people: peopleCarry(seed, s) })) {
    memo = last.memo;
    companiesCarried++;
  } else memo = { seed, by: new Room(null, 400, 24) };
  companiesMemo.set(s, memo);
  const ver = committedVersion(s);
  if (ver !== null && !(last && last.ver > ver)) companiesLast = { ver, memo };
  return memo;
}
/** Worked out anew, never from the memo: for the checks (scripts/test-crystal-carry.mts). */
export const companiesFresh = (seed: Seed, s: State, n: MemberNetwork, nowMs: number, m: Member) => runSync(companiesNow(seed, s, n, nowMs, m));
function* companiesNow(seed: Seed, s: State, n: MemberNetwork, nowMs: number, m?: Member): Steps<CompaniesList> {
  const g = graphOf(seed, s);
  // "You know this person": their own contacts who hold a seat, by company. A company the member can see joins their network this way, with that person.
  const matches = new Map<string, SeatMatch[]>();
  if (m) for (const x of yield* seatMatchSteps(seed, s, m, n)) matches.set(x.company, [...(matches.get(x.company) ?? []), x]);
  yield;
  const ids = [...new Set([...networkIds(n), ...matches.keys()])].filter((id) => g.companies.has(id));
  const prof = m ? s.profiles[m.id] ?? {} : {};
  const fn = m ? (prof.function ?? null) : null;
  const ideal = m ? T.idealIcpOf(seed, s, m.id) : null;
  const icp = ideal && !icpIsEmpty(ideal) ? ideal : null;
  const odds = m ? yield* oddsForSteps(seed, s, ids, fn, nowMs, icp, m) : new Map();
  yield;
  const ball = m ? crystalIdsOf(seed, s, m, nowMs) : new Set<string>();
  yield;
  const held = m ? heldSeats(seed, s, m, new Set(ids)) : new Map<string, { id: string; active: boolean; undated?: true }>();
  yield;
  const hiddenPeople = new Set(n.notPeople ?? []);
  const isRel = new Set(n.isRel ?? []);
  // The member is never one of their own people (their address at a client, their own name).
  const self = m ? selfTest(m, n) : () => false;
  const out: CompaniesList = [];
  let at = 0;
  for (const id of ids) {
    if ((++at & 31) === 0) yield;
    const node = g.companies.get(id)!;
    const seatsHere = matches.get(id) ?? [];
    const merged = mergeCompany(n, id);
    if (!merged && !seatsHere.length) continue;
    // Known only through a seat: the company as those people's own touches make it.
    const c: NetCompany = merged ?? {
      people: [],
      meetings: seatsHere.reduce((a, x) => a + (x.p.meetings ?? 0), 0) || undefined,
      emails: Math.max(0, ...seatsHere.map((x) => x.p.emails ?? 0)) || undefined,
      last: seatsHere.map((x) => x.p.last).filter(Boolean).sort().pop(),
      first: seatsHere.map((x) => x.p.first).filter(Boolean).sort()[0],
    };
    const seatOf = new Map<string, { id: string; fn: string | null; now: boolean }>();
    // A calendar guest often comes as an address alone, or a first name. Matched to a seat holder the member can see, they have the seat's name.
    const nameOf = new Map<string, string>();
    // One at the company's own website has the name the address spells.
    for (const p of c.people) if (!p.name) nameOf.set(p.key, spelledName(p.email) ?? "");
    for (const x of seatsHere) if (!x.p.name?.trim().includes(" ")) nameOf.set(x.p.key, (m && seatNameFor(g, s, m, x.seat, T.memberIndex(seed, s))) ?? "");
    for (const x of seatsHere) if (!seatOf.has(x.p.key) || (x.now && !seatOf.get(x.p.key)!.now)) seatOf.set(x.p.key, { id: T.pubId(x.seat), fn: x.fn, now: x.now, ...(x.undated ? { undated: true as const } : {}) });
    const all = [...c.people, ...seatsHere.map((x) => x.p).filter((p, k, a) => !c.people.some((q) => q.key === p.key) && a.findIndex((q) => q.key === p.key) === k)].filter((p) => !self(p));
    const mine = held.get(id);
    // At their own seat: who is already on file there, so the seat's suggestions say what Add would do.
    const onFile = m && mine ? T.onFileAt(seed, s, m.id, id) : null;
    const score = companyScore({ ...c, people: all }, nowMs);
    const facts = { industry: T.live(node, s, "industry"), employees: T.live(node, s, "employees") };
    const people = all
      .map((p) => ({ p, sc: warmthScore(p, nowMs), w: warmthFor(p, nowMs) }))
      .sort((a, b) => WARMTH_RANK[a.w] - WARMTH_RANK[b.w] || b.sc - a.sc || (b.p.last ?? "").localeCompare(a.p.last ?? ""))
      // A seat holder is the fractional there, not someone who decides: a "Fractional CMO" title is no decision maker's.
      .map(({ p }) => {
        const f = onFile && p.name ? onFile(p.name) : null;
        return { ...personView(p, hiddenPeople, c.domain, nowMs, { fn, company: node.name, size: facts.employees ?? null }), ...(nameOf.get(p.key) ? { name: nameOf.get(p.key)! } : {}), ...(seatOf.has(p.key) ? { seat: seatOf.get(p.key)!, dm: false } : {}), ...(f ? { onFile: f } : {}) };
      });
    const said = n.notRel?.[id];
    // A company known only through a seat holder isn't judged by the people met there (there are none).
    const judged = merged ? judgeCompany(c, facts, { mine: !!mine, nowMs }) : null;
    const set: SetView | null = said
      ? { kind: said, why: NOT_REL_WORDS[said], by: "you" }
      : judged && !isRel.has(id)
        ? { kind: judged.kind, why: judged.why, by: "merlin" }
        : null;
    const pattern = seatPattern(c, nowMs);
    const client: ClientView | null =
      (pattern?.active && !said) || mine?.active || mine?.undated
        ? {
            from: pattern?.from ?? c.months?.[0] ?? (c.first ?? "").slice(0, 7),
            to: pattern?.to ?? c.months?.[c.months.length - 1] ?? (c.last ?? "").slice(0, 7),
            meetings: c.meetings ?? 0,
            months: pattern?.months ?? (c.months?.length ?? 0),
            active: !!pattern?.active || !!mine?.active,
            seat: mine?.id ?? null,
          }
        : null;
    const cf = icp ? companyFacts(g, s, id) : null;
    out.push({
      id: T.pubId(id),
      internal: id,
      name: node.name,
      site: siteKey(T.live(node, s, "website")),
      warmth: merged ? companyWarmth(c, nowMs) : (people[0]?.warmth ?? "Cold"),
      score,
      last: c.last ?? people.map((p) => p.last).filter(Boolean).sort().pop() ?? null,
      next: c.next ?? null,
      meetings: c.meetings ?? 0,
      upcoming: c.upcoming ?? 0,
      emails: c.emails ?? people.reduce((a, p) => a + p.emails, 0),
      contacts: c.contacts ?? 0,
      src: [...new Set(people.flatMap((p) => p.src))],
      people,
      more: c.more ?? 0,
      seat: pattern ? { from: pattern.from, to: pattern.to } : null,
      industry: facts.industry,
      employees: facts.employees,
      touch: merged ? touchWords(companyTouch(c), nowMs) : (people[0]?.why ?? ""),
      set,
      fit: icp && cf ? inIcp(icp, cf) : null,
      odds: odds.get(id) ?? null,
      ball: ball.has(id),
      client,
    });
  }
  return out.sort((a, b) => WARMTH_RANK[a.warmth] - WARMTH_RANK[b.warmth] || b.score - a.score || a.name.localeCompare(b.name));
}

/** Crystal Ball's companies for the member (every day it keeps), per state. */
const ballMemo = new WeakMap<State, Map<string, Set<string>>>();
function crystalIdsOf(seed: Seed, s: State, m: Member, nowMs: number): Set<string> {
  let per = ballMemo.get(s);
  if (!per) ballMemo.set(s, (per = new Map()));
  // With the passes it read (lib/radar/signals.ts passToken): from passes from before, kept only until the state's own are in.
  const k = `${m.id}:${new Date(nowMs).toISOString().slice(0, 10)}:${tokenId(passToken(s))}`;
  let hit = per.get(k);
  if (!hit) {
    try {
      hit = crystalCompanyIds(seed, s, m, nowMs);
    } catch {
      hit = new Set();
    }
    per.set(k, hit);
  }
  return hit;
}

/**
 * Warm paths into companies likely to hire the member, best first: companies in their network that
 * are a relationship (not set aside, not their client now) and fit their profile, read Medium or
 * High for their function, or are in their Crystal Ball. Ranked by how likely, then how warm, then
 * the fit. The page lists exactly these, and every count of them is this list's length.
 */
export function warmPaths(list: NetCompanyView[]): string[] {
  const rank = (c: NetCompanyView) => {
    const o = c.odds?.score ?? 0;
    const base = Math.max(o, c.ball ? 0.1 : 0, c.fit ? 0.03 : 0);
    return base * (c.fit === false ? 0.75 : 1) * warmthMultiplier(c.warmth);
  };
  return list
    // A saved contact alone (Cold) is a path only where the company is likely to hire: fit alone needs someone you have met or written to.
    .filter((c) => !c.set && !c.client && ((c.fit === true && c.warmth !== "Cold") || c.ball || c.odds?.band === "High" || c.odds?.band === "Medium"))
    .map((c) => ({ c, r: rank(c) }))
    .sort((a, b) => b.r - a.r || WARMTH_RANK[a.c.warmth] - WARMTH_RANK[b.c.warmth] || b.c.score - a.c.score || a.c.name.localeCompare(b.c.name))
    .map((x) => x.c.id);
}

const INVESTOR_OPENS =
  "Investors back companies and introduce people to them. Merlin doesn't know which companies they back: ask what they see in their portfolio.";
const fractionalOpens = (title: string | null) => {
  const f = title ? functionOf(title) : null;
  return `${f ? `A fractional ${f} leader` : "Another fractional"}. Fractionals pass along work outside their own function and know who is hiring. Merlin doesn't know their clients unless they are on Merlin: ask.`;
};

/** People who can introduce the member: investors and other fractionals, from their companies and the people at no company on Merlin. */
function introsOf(list: NetCompanyView[], loose: LooseView[]): IntroView[] {
  const out: IntroView[] = [];
  const seen = new Set<string>();
  const push = (x: IntroView) => {
    if (seen.has(x.key)) return;
    seen.add(x.key);
    out.push(x);
  };
  // Someone found at a company only through a seat they held there is listed where they are now (a seat still going) when there is one.
  // Where each person's seats still going are, read once: asked of every company for every past seat, it held a big network for 90 ms.
  const nowAt = new Map<string, Set<NetCompanyView>>();
  for (const o of list) for (const q of o.people) if (q.seat?.now) (nowAt.get(q.key) ?? nowAt.set(q.key, new Set()).get(q.key)!).add(o);
  const pastOnly = (c: NetCompanyView, p: NetPersonView) => {
    const at = p.seat && !p.seat.now ? nowAt.get(p.key) : undefined;
    return !!at && (at.size > 1 || !at.has(c));
  };
  for (const c of list) {
    if (c.set?.by === "you") continue;
    const investorCo = c.set?.kind === "investor";
    for (const p of c.people.filter((x) => !pastOnly(c, x))) {
      if (p.hidden || !p.name) continue;
      const kind = investorCo || p.kind === "investor" ? "investor" : p.kind === "fractional" ? "fractional" : null;
      if (!kind) continue;
      push({ key: p.key, name: p.name, title: p.title, org: c.name, kind, warmth: p.warmth, why: p.why, email: p.email, companyId: c.id, opens: kind === "investor" ? INVESTOR_OPENS : fractionalOpens(p.title), src: p.src });
    }
  }
  for (const p of loose) {
    if (p.hidden || !p.name || (p.kind !== "investor" && p.kind !== "fractional")) continue;
    push({ key: p.key, name: p.name, title: p.title, org: p.org ?? domainName(p.domain), kind: p.kind, warmth: p.warmth, why: p.why, email: p.email, companyId: null, opens: p.kind === "investor" ? INVESTOR_OPENS : fractionalOpens(p.title), src: p.src });
  }
  return out.sort((a, b) => WARMTH_RANK[a.warmth] - WARMTH_RANK[b.warmth] || a.name.localeCompare(b.name));
}

/** The member's people at no company on Merlin, merged across sources (as their sources keep them). */
export function mergedLoose(n: MemberNetwork | undefined, named = false): LoosePerson[] {
  if (!n) return [];
  const by = new Map<string, LoosePerson>();
  for (const src of [n.cal, n.con, n.gm]) {
    for (const p of named ? [...(src?.loose ?? []), ...(src?.sameName ?? [])] : src?.loose ?? []) {
      const was = by.get(p.key);
      if (!was) {
        by.set(p.key, { ...p, src: [...p.src] });
        continue;
      }
      if (p.src.includes("contacts")) {
        if (p.name) was.name = p.name;
        if (p.title) was.title = p.title;
        if (p.org) was.org = p.org;
      } else was.name ??= p.name;
      was.meetings = (was.meetings ?? 0) + (p.meetings ?? 0) || undefined;
      was.upcoming = (was.upcoming ?? 0) + (p.upcoming ?? 0) || undefined;
      was.emails = Math.max(was.emails ?? 0, p.emails ?? 0) || undefined;
      was.both = was.both || p.both || undefined;
      was.saved = was.saved || p.saved || undefined;
      if (p.first && (!was.first || p.first < was.first)) was.first = p.first;
      if (p.last && (!was.last || p.last > was.last)) was.last = p.last;
      if (p.next && (!was.next || p.next < was.next)) was.next = p.next;
      for (const x of p.src) if (!was.src.includes(x)) was.src.push(x);
    }
  }
  return [...by.values()];
}

/** The member's people at no company on Merlin, merged across sources, warmest first. `atSeats`: keys of people now shown at a company where they hold a seat (left out here). */
function looseOf(n: MemberNetwork | undefined, nowMs: number, atSeats: Set<string> = new Set()): LooseView[] {
  if (!n) return [];
  const hidden = new Set(n.notPeople ?? []);
  return mergedLoose(n)
    .filter((p) => !atSeats.has(p.key))
    .map((p) => ({ p, w: warmthFor(p, nowMs), sc: warmthScore(p, nowMs) }))
    .sort((a, b) => WARMTH_RANK[a.w] - WARMTH_RANK[b.w] || b.sc - a.sc)
    .map(({ p, w }) => ({
      key: p.key,
      name: p.name ?? null,
      title: p.title ?? null,
      org: p.org ?? null,
      domain: p.domain ?? null,
      email: p.email ?? null,
      warmth: w,
      why: touchWords(p, nowMs),
      kind: personKind(p, p.domain),
      hidden: hidden.has(p.key),
      src: p.src,
    }));
}

/** YYYY-MM of the month before `nowMs` (UTC). */
const lastMonth = (nowMs: number) => {
  const d = new Date(nowMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 15)).toISOString().slice(0, 7);
};

/**
 * "We think you held these seats": the member's own companies with months of regular meetings
 * (seatPattern), less the ones where a seat is already theirs or carries their name, the ones they
 * said were "Not a seat", and the ones set aside (a vendor's account manager meets monthly too).
 * Most meetings first. It reads only the member's own network and their own seats, and adds
 * nothing: Confirm is the member's own Add (lib/table.ts).
 */
export function seatGuessesOf(seed: Seed, s: State, m: Member, list: (NetCompanyView & { internal: string })[], n: MemberNetwork | undefined, nowMs = Date.now()): SeatGuessView[] {
  const no = new Set(n?.notSeats ?? []);
  const maybe = list.filter((c) => c.seat && !no.has(c.internal) && !c.set);
  if (!maybe.length) return [];
  const held = heldSeats(seed, s, m, new Set(maybe.map((c) => c.internal)));
  const prof = s.profiles[m.id] ?? {};
  const title = (prof.title || (m.title === "Member" ? "" : m.title) || "").trim();
  const fn = prof.function ?? functionOf(title) ?? null;
  const recent = lastMonth(nowMs);
  const waiting = new Set((s.pendingSeats ?? []).map((p) => p.companyId));
  const g = graphOf(seed, s);
  // Every seat by its company, read once (this used to walk every seat on Merlin for each company in the network).
  let seatsBy: Map<string, typeof g.engagements extends Map<string, infer E> ? E[] : never> | null = null;
  const seatsAt = (companyId: string) => {
    if (!seatsBy) {
      seatsBy = new Map();
      for (const e of g.engagements.values()) {
        const list = seatsBy.get(e.companyId);
        if (list) list.push(e);
        else seatsBy.set(e.companyId, [e]);
      }
    }
    return seatsBy.get(companyId) ?? [];
  };
  return maybe
    .filter((c) => !held.has(c.internal))
    .map((c): SeatGuessView => {
      const months = monthsBetween(c.seat!.from, c.seat!.to);
      const guess: SeatGuessView = {
        id: c.id,
        name: c.name,
        site: c.site,
        from: c.seat!.from,
        to: c.seat!.to,
        meetings: c.meetings,
        months,
        sure: months >= SEAT_SURE_MONTHS && c.meetings >= SEAT_SURE_MEETINGS,
        with: c.people
          .filter((p) => !!p.name && p.meetings > 0)
          .sort((a, b) => b.meetings - a.meetings)
          .slice(0, 2)
          .map((p) => ({ name: p.name!, title: p.title })),
        function: fn,
        role: title || null,
        active: c.seat!.to >= recent || c.upcoming > 0,
        waits: waiting.has(c.internal),
        claim: null,
      };
      // The seat Confirm would claim, by the Add's own rule: what the card says is what Confirm does.
      const hit = T.claimableFor(seed, s, g, seatsAt(c.internal), m, seatConfirmFields(guess, m.name))[0];
      return hit ? { ...guess, claim: T.pubId(hit.id) } : guess;
    })
    .sort((a, b) => Number(b.sure) - Number(a.sure) || b.meetings - a.meetings || a.name.localeCompare(b.name));
}
const monthsBetween = (from: string, to: string) => {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return Math.max(1, (ty - fy) * 12 + (tm - fm) + 1);
};

/** GET /api/integrations/google: the member's own network. { on: false } when RN_GOOGLE is off. */
export async function networkView(token: string | null, nowMs = Date.now()): Promise<NetworkAnswer | null> {
  if (!networkOn()) return { on: false };
  let w = await who(token);
  if (!w) return null;
  // Access removed 30 days ago: deleted now, never shown past its day.
  const n0 = netOf(w.s, w.m.id);
  if (n0 && dueToExpire(n0, nowMs)) {
    await expireRevoked(nowMs, w.m.id).catch(() => 0);
    w = (await who(token)) ?? w;
  }
  const n = netOf(w.s, w.m.id);
  // At the moment the list is read (who() warmed at its own): a pass is kept per minute.
  // The companies in steps, then the page's own lists from them (tens of milliseconds) in a turn of their own.
  const all = await companiesReady(w.seed, w.s, n, nowMs, w.m);
  await inTurn();
  const companies = all.map(({ internal: _i, ...c }) => c); // eslint-disable-line @typescript-eslint/no-unused-vars
  const srcs = [n?.cal, n?.con, n?.gm, n?.claude];
  // Someone who holds a seat at a company they can see is listed there ("You know Pat"), not under "At companies not on Merlin yet".
  const atSeats = new Set(all.flatMap((c) => c.people.filter((p) => p.seat).map((p) => p.key)));
  const self = selfTest(w.m, n);
  const loose = looseOf(n, nowMs, atSeats).filter((p) => !self(p));
  const view: NetworkView = {
    on: true,
    configured: googleConfigured(),
    verified: googleVerified(),
    google: linkView(n?.google),
    gmail: linkView(n?.gmail),
    gmailOffered: !!n?.google && gmailTester(w.m.email, n.google.email),
    gmailOwnClient: gmailOwnClient(),
    ...(googleLine(w.s, w.m.id) ? { podLine: true as const } : {}),
    claude: n?.claude ? { at: n.claude.at, companies: Object.keys(n.claude.companies).length } : null,
    claudeLeft: Math.max(0, CLAUDE_SAVES_DAILY - savesToday(n, nowMs)),
    syncing: syncing.has(w.m.id),
    stage: syncing.has(w.m.id) ? stages.get(w.m.id) ?? null : null,
    // The time shows once the read is done (its save can land a moment before the read says it is).
    first: n?.google ? { ms: n.google.syncedAt && !syncing.has(w.m.id) ? n.google.firstMs ?? null : null, seen: !!n.found } : null,
    companies,
    seats: seatGuessesOf(w.seed, w.s, w.m, all, n, nowMs),
    stats: { unmatched: srcs.reduce((a, x) => a + (x?.unmatched ?? 0), 0), real: Math.max(n?.cal?.real ?? 0, n?.gm?.real ?? 0) },
    fn: w.s.profiles[w.m.id]?.function ?? null,
    warm: warmPaths(companies),
    intros: introsOf(companies, loose),
    loose,
  };
  return view;
}

/* ---------- the member's buttons ---------- */

const SIGNED_OUT = "You're signed out. Sign in again.";

/** Sync now (rate limited by the route). */
export async function syncNow(token: string | null): Promise<NetworkAnswer> {
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  if (!netOf(w.s, w.m.id)?.google) throw new ActionError("Connect Google first.");
  void syncMember(w.m.id).catch(() => null);
  return (await networkView(token))!;
}

/** The member saw the result of their first read: the connect moment doesn't open by itself again. */
export async function sawFound(token: string | null): Promise<NetworkAnswer> {
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  if (netOf(w.s, w.m.id)?.google && !netOf(w.s, w.m.id)?.found)
    await T.mutate((s) => {
      const n = netOf(s, w.m.id);
      if (n?.google && !n.found) n.found = new Date().toISOString();
    });
  return (await networkView(token))!;
}

/**
 * "Not a seat" on a seat guess: remembered for this member, so it never comes back. `companyId` is
 * the company's public id, and only a company in their own network counts. Nothing else changes:
 * no seat, no credit, nothing any other member sees.
 */
export async function notASeat(token: string | null, companyId: unknown): Promise<NetworkAnswer> {
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  if (!networkOn()) throw new ActionError("Your network isn't on for Merlin yet.");
  const pub = typeof companyId === "string" ? companyId.slice(0, 80) : "";
  const hit = pub ? companiesOf(w.seed, w.s, netOf(w.s, w.m.id)).find((c) => c.id === pub) : undefined;
  if (!hit) throw new ActionError("That company isn't in your network any more. Refresh the page.");
  await T.mutate((s) => {
    const n = netOf(s, w.m.id);
    if (!n) return;
    const list = (n.notSeats ?? []).filter((x) => x !== hit.internal);
    n.notSeats = [...list, hit.internal].slice(-NOT_SEATS_MAX);
  });
  return (await networkView(token))!;
}

export type MarkAs = NotRelWhy | "rel" | "undo";
/**
 * "Not a relationship" on a company (a vendor, a recruiter, a one-off, their own firm) or a person,
 * "It is a relationship" on what Merlin set aside, and Undo of either. Remembered for this member
 * across reads; nothing else changes (no seat, no credit, nothing another member sees). `company`
 * is a public id in their own network; `person` a person's key in it (or among their people at no
 * company on Merlin).
 */
export async function markNetwork(token: string | null, q: { company?: unknown; person?: unknown; as?: unknown }): Promise<NetworkAnswer> {
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  if (!networkOn()) throw new ActionError("Your network isn't on for Merlin yet.");
  const as = String(q.as ?? "");
  if (!(NOT_REL as readonly string[]).includes(as) && as !== "rel" && as !== "undo") throw new ActionError("That didn't go through. Refresh the page and try again.");
  const n0 = netOf(w.s, w.m.id);
  if (typeof q.person === "string" && q.person) {
    const key = q.person.slice(0, 200);
    const known = companiesOf(w.seed, w.s, n0).some((c) => c.people.some((p) => p.key === key)) || looseOf(n0, Date.now()).some((p) => p.key === key);
    if (!known) throw new ActionError("That person isn't in your network any more. Refresh the page.");
    await T.mutate((s) => {
      const n = netOf(s, w.m.id);
      if (!n) return;
      const list = (n.notPeople ?? []).filter((x) => x !== key);
      n.notPeople = as === "undo" || as === "rel" ? list : [...list, key].slice(-NOT_REL_MAX);
    });
    return (await networkView(token))!;
  }
  const pub = typeof q.company === "string" ? q.company.slice(0, 80) : "";
  const hit = pub ? companiesOf(w.seed, w.s, n0).find((c) => c.id === pub) : undefined;
  if (!hit) throw new ActionError("That company isn't in your network any more. Refresh the page.");
  await T.mutate((s) => {
    const n = netOf(s, w.m.id);
    if (!n) return;
    const rel = (n.isRel ?? []).filter((x) => x !== hit.internal);
    const not = { ...(n.notRel ?? {}) };
    delete not[hit.internal];
    if (as === "rel") rel.push(hit.internal);
    else if (as !== "undo") not[hit.internal] = as as NotRelWhy;
    n.isRel = rel.slice(-NOT_REL_MAX);
    const keys = Object.keys(not);
    for (const k of keys.slice(0, Math.max(0, keys.length - NOT_REL_MAX))) delete not[k];
    n.notRel = not;
  });
  return (await networkView(token))!;
}

/**
 * Disconnect and delete everything: revoke at Google, then erase the member's whole section (Gmail
 * via Claude too) and what came from Google in their pipeline (forgetIn "everything").
 */
export async function disconnectAll(token: string | null): Promise<NetworkAnswer> {
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  const n = netOf(w.s, w.m.id);
  const tokens = [n?.google?.token, n?.gmail?.token].map((x) => unseal(x)).filter((x): x is string => !!x);
  // Approve and send's permission (lib/send) is revoked with the rest.
  const sendT = sendGrantToken(w.s, w.m.id);
  if (sendT) tokens.push(sendT);
  const kept = await keptFrom(w.seed, w.s, w.m.id, "everything");
  await T.mutate((s) => forgetIn(s, w.m.id, "everything", kept));
  await Promise.all(tokens.map((t) => G.revoke(t)));
  return (await networkView(token))!;
}

/** Drop just Gmail: its token and what it derived, in Your pipeline too. With its own client it is revoked at Google too. */
export async function dropGmail(token: string | null): Promise<NetworkAnswer> {
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  const l = netOf(w.s, w.m.id)?.gmail;
  const kept = await keptFrom(w.seed, w.s, w.m.id, "gmail");
  await T.mutate((s) => {
    if (netOf(s, w.m.id)) forgetIn(s, w.m.id, "gmail", kept);
  });
  access.delete(`${w.m.id}:gmail`);
  // On the main client the Gmail grant is the same grant as Calendar and Contacts: revoking it would stop those too.
  const t = l?.ownClient ? unseal(l.token) : null;
  if (t) await G.revoke(t);
  return (await networkView(token))!;
}

/** Delete what the member's Claude saved. Calendar and Contacts stay. */
export async function forgetClaude(token: string | null): Promise<NetworkAnswer> {
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  await T.mutate((s) => {
    const n = netOf(s, w.m.id);
    if (!n) return;
    delete n.claude;
    delete n.waiting;
    delete n.asked;
    pruneSame(n);
    if (!n.google && !n.gmail && !n.cal && !n.con && !n.gm) delete netsOf(s)[w.m.id];
  });
  return (await networkView(token))!;
}

/* ---------- Pilot metrics: counts only ---------- */

export async function networkCounts(token: string | null): Promise<{ connected: number; gmail: number; claude: number; reconnect: number; companies: number; matched: number } | null> {
  if (!networkOn()) return null;
  const w = await who(token);
  if (!w || !isAdmin(w.m)) return null;
  const nets = (w.s as State & { network?: Record<string, MemberNetwork> }).network ?? {};
  let connected = 0;
  let gmail = 0;
  let claude = 0;
  let reconnect = 0;
  let matched = 0;
  const all = new Set<string>();
  for (const n of Object.values(nets)) {
    if (n.google) connected++;
    if (n.gmail) gmail++;
    if (n.claude) claude++;
    if (n.google?.status === "reconnect" || n.gmail?.status === "reconnect") reconnect++;
    const ids = networkIds(n);
    matched += ids.size;
    for (const id of ids) all.add(id);
  }
  return { connected, gmail, claude, reconnect, companies: all.size, matched };
}

/* ---------- through the member's own Claude (save_my_network, my_network) ---------- */

export class NetworkProblem extends Error {}

/** The member asked their own Claude or ChatGPT from Warm paths, a short while ago: what it saves waits for their Keep. */
const waitsForKeep = (n: MemberNetwork | undefined, nowMs: number) => process.env.RN_WARM2 === "1" && !!n?.asked && nowMs - Date.parse(n.asked) < ASKED_MS;
const waitingPeople = (w: ClaudeWaiting | undefined) => (w ? Object.values(w.companies).reduce((a, x) => a + x.people.length, 0) + (w.fractionals?.length ?? 0) : 0);

/** People from save_my_network into the member's own network, merged with what is there: the one way in, at once or once kept. How many companies took. */
function putClaude(n: MemberNetwork, incoming: Iterable<[string, NetCompany]>, frs: ClaudeFractional[], at: string, nowMs: number, over: () => void): number {
  const known = networkIds(n);
  const cl = (n.claude ??= { at, companies: {}, unmatched: 0, real: 0, saves: [], named: [] });
  cl.named = cl.named.filter((x) => nowMs - Date.parse(x.at) < DAY);
  let ok = 0;
  for (const [id, c0] of incoming) {
    if (!known.has(id)) {
      if (cl.named.length >= CLAUDE_NEW_DAILY) {
        over();
        continue;
      }
      cl.named.push({ id, at });
    }
    const c = { ...c0 };
    const was = cl.companies[id];
    if (was) {
      const people = new Map(was.people.map((p) => [p.key, p]));
      for (const p of c.people) people.set(p.key, p);
      c.people = [...people.values()].slice(0, 50);
    }
    c.people = c.people.slice(0, 8);
    cl.companies[id] = c;
    ok++;
  }
  if (frs.length) {
    const key = (x: ClaudeFractional) => x.email ?? x.name.toLowerCase();
    const fresh = new Set(frs.map(key));
    cl.fractionals = [...(cl.fractionals ?? []).filter((x) => !fresh.has(key(x))), ...frs].slice(-CLAUDE_FRACTIONALS_MAX);
  }
  cl.at = at;
  cl.real = Object.values(cl.companies).reduce((a, x) => a + x.people.filter((p) => p.both).length, 0);
  return ok;
}

/** "Ask Claude" or "Ask ChatGPT" on Warm paths: what the member's app saves next waits for them (ASKED_MS). */
export async function askedDeeper(token: string | null, nowMs = Date.now()): Promise<void> {
  const w = await who(token);
  if (!w) throw new ActionError(SIGNED_OUT);
  if (!networkOn()) throw new ActionError("Your network isn't on for Merlin yet.");
  await T.mutate((s) => void ((netsOf(s)[w.m.id] ??= {}).asked = new Date(nowMs).toISOString()));
}

export interface WaitingPerson {
  id: string;
  name: string;
  title: string | null;
  /** Internal company id, or null for a fractional at a firm that isn't on Merlin. */
  companyId: string | null;
  firm: string | null;
  rel: string | null;
  last: string | null;
}
const waitId = (memberId: string, at: string, key: string) => createHash("sha256").update(`${memberId}|${at}|${key}`).digest("hex").slice(0, 16);
/** The people waiting for this member's Keep (their own state only). None past WAITING_DAYS. */
export function waitingFor(s: State, memberId: string, nowMs = Date.now()): WaitingPerson[] {
  const w = netOf(s, memberId)?.waiting;
  if (!w || nowMs - Date.parse(w.at) > WAITING_DAYS * DAY) return [];
  return [
    ...Object.entries(w.companies).flatMap(([id, c]) => c.people.map((p) => ({ id: waitId(memberId, id, p.key), name: p.name ?? "", title: p.title ?? null, companyId: id, firm: null, rel: p.rel ?? null, last: p.last ?? null }))),
    ...(w.fractionals ?? []).map((f) => ({ id: waitId(memberId, "f", f.email ?? f.name.toLowerCase()), name: f.name, title: f.title ?? null, companyId: null, firm: f.company ?? null, rel: "fractional", last: f.last ?? null })),
  ];
}

/**
 * "Keep the right ones": the ticked people join the member's network as a save_my_network entry always has; the rest are
 * dropped and nothing of them stays. A company past the day's limit of new ones stays waiting.
 */
export async function keepWaiting(token: string | null, ids: unknown, nowMs = Date.now()): Promise<{ kept: number; left: number }> {
  const m = await who(token);
  if (!m) throw new ActionError(SIGNED_OUT);
  const pick = new Set((Array.isArray(ids) ? ids : []).slice(0, WAITING_MAX).filter((x): x is string => typeof x === "string"));
  const at = new Date(nowMs).toISOString();
  return T.mutate((s) => {
    const n = netOf(s, m.m.id);
    const w = n?.waiting;
    if (!n || !w) return { kept: 0, left: 0 };
    const rest: ClaudeWaiting = { at: w.at, companies: {}, saves: w.saves };
    let kept = 0;
    let left = 0;
    for (const [id, c] of Object.entries(w.companies)) {
      const people = c.people.filter((p) => pick.has(waitId(m.m.id, id, p.key)));
      if (!people.length) continue;
      const over = !putClaude(n, [[id, { ...sums(people), ...(c.domain ? { domain: c.domain } : {}), people }]], [], at, nowMs, () => undefined);
      if (over) (rest.companies[id] = { ...c, people }), (left += people.length);
      else kept += people.length;
    }
    const frs = (w.fractionals ?? []).filter((f) => pick.has(waitId(m.m.id, "f", f.email ?? f.name.toLowerCase())));
    if (frs.length) putClaude(n, [], frs, at, nowMs, () => undefined);
    kept += frs.length;
    if (left) n.waiting = rest;
    else {
      // The day's saves still count, wherever they went.
      if (n.claude) n.claude.saves = [...n.claude.saves, ...w.saves].filter((x) => nowMs - Date.parse(x) < DAY).slice(-CLAUDE_SAVES_DAILY);
      delete n.waiting;
    }
    delete n.asked;
    return { kept, left };
  });
}
/** A company's own numbers, from the people kept there. */
const sums = (people: NetPerson[]): Omit<NetCompany, "people"> => {
  const last = people.map((p) => p.last ?? "").sort().pop();
  const first = people.map((p) => p.first ?? "").filter(Boolean).sort()[0];
  return { emails: people.reduce((a, p) => a + (p.emails ?? 0), 0), ...(last ? { last } : {}), ...(first ? { first } : {}) };
};

/**
 * save_my_network: conclusions the member chose to share from their own inbox, read by their own
 * Claude. Only CLAUDE_FIELDS are taken; an entry with anything else (a subject, a body, a
 * snippet) refuses the whole call and nothing is saved. No credits either way, never shared.
 */
export async function saveFromClaude(member: Member, entriesRaw: unknown, nowMs = Date.now()) {
  if (!networkOn()) throw new NetworkProblem("Your network isn't on for Merlin yet.");
  if (!Array.isArray(entriesRaw) || !entriesRaw.length) throw new NetworkProblem("Send at least one entry: a company website (or exact name), and what you know about the people there.");
  if (entriesRaw.length > CLAUDE_ENTRIES_MAX) throw new NetworkProblem(`At most ${CLAUDE_ENTRIES_MAX} entries a call. Nothing was saved. Send the warmest ${CLAUDE_ENTRIES_MAX} first.`);
  const allowed = new Set<string>(CLAUDE_FIELDS);
  for (const e of entriesRaw) {
    if (!e || typeof e !== "object" || Array.isArray(e)) throw new NetworkProblem("Each entry is an object with a company and what you know. Nothing was saved.");
    const extra = Object.keys(e).filter((k) => !allowed.has(k));
    if (extra.length)
      throw new NetworkProblem(
        `Merlin keeps conclusions only, never email text. This call had ${extra.slice(0, 3).join(", ")}, so nothing was saved. Send only: ${CLAUDE_FIELDS.join(", ")}.`,
      );
    const x = e as Record<string, unknown>;
    for (const [k, max] of [["company", 200], ["person_name", 80], ["person_title", 100]] as const)
      if (x[k] !== undefined && (typeof x[k] !== "string" || looksLikeText(x[k] as string, max)))
        throw new NetworkProblem(`${k} reads like email text, not a ${k === "company" ? "website or name" : k === "person_name" ? "name" : "title"}. Nothing was saved. Send conclusions only.`);
  }
  const [seed, s0] = await Promise.all([loadSeed(), loadState()]);
  if (savesToday(netOf(s0, member.id), nowMs) >= CLAUDE_SAVES_DAILY) throw new NetworkProblem(`That's ${CLAUDE_SAVES_DAILY} saves today, the most in a day. Save the rest tomorrow.`);
  const dir = directory(seed, s0);
  const own = ownDomains(member, netOf(s0, member.id));
  const incoming = new Map<string, NetCompany>();
  let notOnMerlin = 0;
  const skipped = { not_a_company: 0, your_own_or_personal_email: 0, over_todays_limit: 0 };
  // Owner, Dec 16, 2026: someone their app says works as a fractional is kept for Invite the fractionals you know, even
  // at a firm not on Merlin (lib/growMine.ts). Their address only when the entry's company was one. Never a way in here.
  const frs: ClaudeFractional[] = [];
  for (const e of entriesRaw as Record<string, unknown>[]) {
    const raw = String(e.company ?? "").trim();
    if (typeof e.relationship === "string" && e.relationship.toLowerCase() === "fractional" && typeof e.person_name === "string" && e.person_name.trim()) {
      const mail = raw.includes("@") && /^[^\s@<>,]+@[^\s@<>,]+\.[a-z]{2,}$/i.test(raw) ? raw.toLowerCase() : null;
      const title = typeof e.person_title === "string" ? tidyTitle(e.person_title.replace(/\s+/g, " ")).slice(0, 100) : "";
      const emails = Number.isFinite(Number(e.emails)) ? Math.max(0, Math.min(100_000, Math.round(Number(e.emails)))) : 0;
      const last = cleanDate(e.last_contact, nowMs);
      frs.push({ name: e.person_name.replace(/\s+/g, " ").trim().slice(0, 80), ...(title ? { title } : {}), ...(mail ? { email: mail } : raw ? { company: raw.slice(0, 120) } : {}), ...(emails ? { emails } : {}), ...(last ? { last } : {}) });
      continue;
    }
    if (!raw) {
      skipped.not_a_company++;
      continue;
    }
    const host = raw.includes("@") ? domainOf(raw) : !/\s/.test(raw) ? siteKey(raw) : null;
    let id: string | null = null;
    if (host) {
      if (isFreeMail(host) || [...own].some((o) => host === o || host.endsWith(`.${o}`))) {
        skipped.your_own_or_personal_email++;
        continue;
      }
      id = matchDomain(dir, host);
    } else id = matchOrg(dir, raw);
    if (!id) {
      notOnMerlin++;
      continue;
    }
    const emails = Number.isFinite(Number(e.emails)) ? Math.max(0, Math.min(100_000, Math.round(Number(e.emails)))) : 0;
    const last = cleanDate(e.last_contact, nowMs);
    const first = cleanDate(e.first_contact, nowMs);
    const rel = typeof e.relationship === "string" && relationships().includes(e.relationship.toLowerCase()) ? e.relationship.toLowerCase() : undefined;
    const name = typeof e.person_name === "string" ? e.person_name.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    const title = typeof e.person_title === "string" ? tidyTitle(e.person_title.replace(/\s+/g, " ")).slice(0, 100) : "";
    const c = incoming.get(id) ?? { people: [], ...(host ? { domain: host } : {}) };
    c.emails = (c.emails ?? 0) + emails;
    if (last && (!c.last || last > c.last)) c.last = last;
    if (first && (!c.first || first < c.first)) c.first = first;
    if (name && c.people.length < 50) {
      const p: NetPerson = { key: `n:${name.toLowerCase()}`, name, src: ["claude"], ...(title ? { title } : {}), ...(emails ? { emails } : {}), ...(e.both_ways === true ? { both: true } : {}) };
      if (last) p.last = last;
      if (first) p.first = first;
      if (rel) p.rel = rel;
      const at = c.people.findIndex((x) => x.key === p.key);
      if (at >= 0) c.people[at] = p;
      else c.people.push(p);
    } else if (!name) c.people.push({ key: `n:@${id}`, src: ["claude"], ...(emails ? { emails } : {}), ...(e.both_ways === true ? { both: true } : {}), ...(last ? { last } : {}), ...(rel ? { rel } : {}) });
    incoming.set(id, c);
  }
  const at = new Date(nowMs).toISOString();
  const full = `That's ${CLAUDE_SAVES_DAILY} saves today, the most in a day. Save the rest tomorrow.`;
  // Asked from Warm paths ("Ask Claude"): the people wait for the member to keep the right ones in Merlin, and count nowhere until then.
  if (waitsForKeep(netOf(s0, member.id), nowMs)) {
    const waiting = await T.mutate((s) => {
      const n = (netsOf(s)[member.id] ??= {});
      if (savesToday(n, nowMs) >= CLAUDE_SAVES_DAILY) throw new NetworkProblem(full);
      const w = (n.waiting ??= { at, companies: {}, saves: [] });
      w.at = at;
      w.saves = [...w.saves.filter((x) => nowMs - Date.parse(x) < DAY), at];
      let room = WAITING_MAX - waitingPeople(w);
      for (const [id, c] of incoming) {
        const people = new Map((w.companies[id]?.people ?? []).map((p) => [p.key, p]));
        for (const p of c.people) {
          // Someone with no name can't be shown to keep or leave out.
          if (!p.name || (!people.has(p.key) && room <= 0) || people.size >= PEOPLE_MAX) continue;
          if (!people.has(p.key)) room--;
          people.set(p.key, p);
        }
        if (people.size) w.companies[id] = { people: [...people.values()], ...(c.domain ? { domain: c.domain } : {}) };
      }
      if (frs.length) {
        const key = (x: ClaudeFractional) => x.email ?? x.name.toLowerCase();
        const fresh = new Set(frs.map(key));
        w.fractionals = [...(w.fractionals ?? []).filter((x) => !fresh.has(key(x))), ...frs].slice(0, Math.max(0, WAITING_MAX - Object.values(w.companies).reduce((a, x) => a + x.people.length, 0)));
      }
      return waitingPeople(w);
    });
    return {
      waiting,
      not_on_merlin: notOnMerlin,
      skipped,
      note: "Nothing is saved yet. The member keeps the right ones in Merlin, on Warm Paths. Tell them to open it.",
    };
  }
  const matched = await T.mutate((s) => {
    const n = (netsOf(s)[member.id] ??= {});
    if (savesToday(n, nowMs) >= CLAUDE_SAVES_DAILY) throw new NetworkProblem(full);
    const cl = (n.claude ??= { at, companies: {}, unmatched: 0, real: 0, saves: [], named: [] });
    cl.saves = [...cl.saves.filter((x) => nowMs - Date.parse(x) < DAY), at];
    cl.unmatched = notOnMerlin;
    return putClaude(n, incoming, frs, at, nowMs, () => skipped.over_todays_limit++);
  });
  const s = await loadState();
  const top = companiesOf(seed, s, netOf(s, member.id), nowMs)
    .slice(0, 10)
    .map((c) => ({ company_id: c.id, company: c.name, warmth: c.warmth, last_contact: c.last, people: c.people.length, sources: c.src }));
  return {
    matched,
    not_on_merlin: notOnMerlin,
    ...(frs.length ? { fractionals_saved: frs.length, fractionals_note: "Merlin suggests them on Invite the fractionals you know. The member picks who to invite; nothing is sent until they tap." } : {}),
    skipped,
    saves_left_today: Math.max(0, CLAUDE_SAVES_DAILY - savesToday(netOf(s, member.id), nowMs)),
    top_warm_matches: top,
    note: "Saved for the member only. Other members never see it, it earns and costs no credits, and they can delete it on Your network in Merlin.",
  };
}

/** "2 work there, 1 held a fractional seat there until 2020": how each person the member knows is tied to a company, in counts. */
export function howHere(hows: readonly string[]): string {
  const n = new Map<string, number>();
  for (const h of hows) n.set(h, (n.get(h) ?? 0) + 1);
  const many = (h: string) => h.replace(/^decides/, "decide").replace(/^works/, "work").replace(/^holds a seat/, "hold seats").replace(/^held a fractional seat/, "held fractional seats");
  return [...n].map(([h, k]) => `${k} ${k === 1 ? h : many(h)}`).join(", ");
}

/**
 * my_network: the member's own network on Merlin, companies with warmth, and the seats they might
 * have held (the same list Your seats offers to confirm). Never the people's names or emails.
 */
/** The network's companies as if these listings were not on file: how likely each is to hire, and whether it is in Crystal Ball, are read again without them. */
async function networkWithout(seed: Seed, s: State, member: Member, all: CompaniesList, u: Uncleared, nowMs: number): Promise<CompaniesList> {
  const ids = all.map((c) => c.internal).filter((id) => u.companies.has(id));
  if (!ids.length) return all;
  const ideal = T.idealIcpOf(seed, s, member.id);
  const odds = await runSliced(oddsForSteps(seed, s, ids, s.profiles[member.id]?.function ?? null, nowMs, ideal && !icpIsEmpty(ideal) ? ideal : null, member, u.ids), "network.cleared");
  const ball = all.some((c) => c.ball && u.companies.has(c.internal)) ? crystalIdsExcept(seed, s, member, nowMs, (x) => sentRestsOn(x, u)) : new Set<string>();
  return all.map((c) => (u.companies.has(c.internal) ? { ...c, odds: odds.get(c.internal) ?? null, ball: c.ball && ball.has(c.internal) } : c));
}

/** `without`: the listings an app is not given (lib/scan/clearedOnFile.ts). */
export async function myNetworkForClaude(member: Member, nowMs = Date.now(), most = 100, without?: Uncleared) {
  if (!networkOn()) throw new NetworkProblem("Your network isn't on for Merlin yet.");
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const n = netOf(s, member.id);
  if (n) await warmCrystal(seed, s, member, nowMs).catch(() => undefined);
  // Who the member knows at each company comes from their ways in (lib/paths knowsBy), so the two can never disagree: a
  // company where nobody has a way in of their own is claimed only as their client, or one they set aside.
  const paths = await import("../paths");
  // Both in steps: a big network and a big file held the thread for seconds between them.
  if (paths.pathsOn()) await paths.foundReady(seed, s, member, nowMs, true);
  const whole = await companiesReady(seed, s, n, nowMs, member);
  const all = without ? await networkWithout(seed, s, member, whole, without, nowMs) : whole;
  // The rest is read at once, each part in a turn of its own.
  await inTurn();
  const by = paths.pathsOn() ? paths.knowsBy(seed, s, member, nowMs) : null;
  const here = (id: string) => (by?.get(id) ?? []).filter((x) => !x.untouched);
  await inTurn();
  const list = by ? all.filter((c) => here(c.internal).length || c.client || c.set) : all;
  const seats = seatGuessesOf(seed, s, member, all, n, nowMs);
  await inTurn();
  // The rest of who they know, from their contacts file, LinkedIn messages or Merlin: the same people the ways in have, at companies open to them.
  const g = graphOf(seed, s);
  const open = F.knownCompanies(g, s, T.memberIndex(seed, s), member);
  const got = new Set(all.map((c) => c.internal));
  const moreIds = [...(by?.keys() ?? [])].filter((id) => !got.has(id) && open.has(id) && here(id).length > 0);
  const more = moreIds
    .slice(0, most)
    .map((id) => ({ company_id: T.pubId(id), company: T.live(g.companies.get(id), s, "name"), people: here(id).length, decision_makers: here(id).filter((x) => x.decides).length, how: howHere(here(id).map((x) => x.how)) }));
  const byPub = new Map(list.map((c) => [c.id, c]));
  const warm = warmPaths(list)
    .map((id) => byPub.get(id)!)
    .slice(0, 25);
  return {
    companies_you_know_people_at: list.length + moreIds.length,
    // The same list Your network opens on, in its order (never who the member knows there).
    warm_paths: warm.map((c) => ({
      company_id: c.id,
      company: c.name,
      warmth: c.warmth,
      ...(c.odds && c.odds.score > 0 ? { likely_to_hire: c.odds.band, why_now: c.odds.why } : {}),
      ...(c.fit ? { fits_profile: true } : {}),
      ...(c.ball ? { in_crystal_ball: true } : {}),
    })),
    warm_paths_note:
      "Companies the member knows someone at that fit their profile or are likely to hire their function (Crystal Ball's likelihood, scored live). On Merlin, Your network lists each with the person to write to.",
    google: n?.google ? (n.google.status === "reconnect" ? "Needs reconnecting on Merlin" : "Connected") : "Not connected",
    companies: list.slice(0, most).map((c) => {
      const know = by && !c.client && !c.set ? here(c.internal) : null;
      return ({
      company_id: c.id,
      company: c.name,
      website: c.site,
      warmth: c.warmth,
      last_contact: c.last,
      ...(c.next ? { next_meeting: c.next } : {}),
      people: know ? know.length : c.people.length + c.more,
      // The person's title on file at that company counts too, never only the one on the member's own contact.
      // A client, or a company set aside, has no ways in to read: the same rule on each title (personView's dm).
      decision_makers: know ? know.filter((x) => x.decides).length : c.people.filter((p) => p.dm).length,
      // How they know the company through each of them: someone who held a seat there years ago is not someone who works there.
      ...(know?.length ? { how: howHere(know.map((x) => x.how)) } : {}),
      sources: c.src,
      // Merlin's reason can name the person met (a title on their contact): the connector says only what kind it is.
      ...(c.set ? { set_aside: c.set.by === "you" ? `the member said: ${c.set.why.toLowerCase()}` : c.set.kind === "vendor" ? "looks like someone selling to the member" : c.set.kind === "recruiter" ? "looks like a recruiter" : "looks like an investor" } : {}),
      ...(c.client?.active ? { client_now: true } : {}),
    });
    }),
    ...(more.length ? { from_your_other_sources: more } : {}),
    // The same guesses Your seats shows as "We think you held these seats" (never who they met there).
    ...(seats.length
      ? {
          seats_you_might_have_held: seats.map((g) => ({
            company_id: g.id,
            company: g.name,
            meetings: g.meetings,
            first_month: g.from,
            last_month: g.to,
            ...(g.sure ? {} : { less_sure: true }),
            ...(g.waits ? { credits: "when confirmed" } : {}),
          })),
          seats_note:
            "Guesses from months of meetings, not seats. Nothing is added unless the member says one was a seat they held: they confirm it in one click on Your seats in Merlin (or ask you to add it with add_my_seat), and Not a seat there dismisses it for good.",
        }
      : {}),
    note: "Only the member's own network. Named for them free, like a company they own; seat holders and people there still cost their usual unlocks. On Merlin, Crystal Ball marks these companies \"You know someone\" with the same warmth (Hot, Warm, Fading, Cold).",
  };
}

/** [google network] my_account's one line, or nothing. */
export async function accountLine(memberId: string): Promise<{ your_network?: string }> {
  if (!networkOn()) return {};
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const n = netOf(s, memberId);
  if (!n) return {};
  const k = (await companiesReady(seed, s, n)).length;
  const where = n.google ? (n.google.status === "reconnect" ? "Google needs reconnecting on Merlin" : "Google connected") : "Saved from your Gmail via Claude";
  return { your_network: `${where}: ${k} ${k === 1 ? "company" : "companies"} you know people at` };
}
