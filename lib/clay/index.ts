/**
 * Enrich with Clay for one member (lib/clay/types.ts says what is kept and why): Connect Clay (the
 * sign-in, lib/clay/oauth.ts), the status Integrations shows, Disconnect (tokens revoked at Clay),
 * and one person's work email found with the member's own Clay (lib/clay/enrich.ts). Email only: a
 * phone is never asked of Clay (CLAY_FIELDS).
 *
 * Privacy, enforced here:
 *  - Only a person whose name the member can see, at a company whose name they can see, is looked
 *    up, one person per request, at the member's tap (or in a workflow they made live).
 *  - Only the name and the company's website (or its name) go to Clay; the title picks between
 *    matches on Merlin's side. Never a person in California, outside the US or who opted out
 *    (lib/clay/rules.ts): those are refused before anything is sent.
 *  - What Clay finds is kept sealed in State.clayFound[memberId] and opened only for that member
 *    (clayMine, and their own workflows and invites). It enters State.values only when the member
 *    taps Add to Merlin, as a typed fact like any other (owner decision 2026-12-05); until then it is
 *    never in the exchange, a view for anyone, a count, the admin export or the connector.
 *  - Logs carry codes and counts only (State.clayCounts, today's numbers): never a name or a value.
 */
import { randomBytes } from "crypto";
import { clayNameAt, clayPersonPlace, loadSeed, loadState, memberByToken, tableInternals as T, type Member, type Seed, type State } from "../table";
import { seal, unseal } from "../google/crypto";
import { limited } from "../rateLimit";
import * as O from "./oauth";
import { ClayMcp } from "./mcp";
import { companyIdentifier, pickTools, poll, startLookup, type Job, type Target, type ToolMap } from "./enrich";
import { neverWhy } from "./rules";
import {
  CLAY_FIELDS, CLAY_KEY, CLAY_PER_DAY, CLAY_PER_MINUTE, CLAY_WORDS as W, clayContactId, clayKey, clayMode, clayOn, maskAccount,
  type ClayField, type ClayFindAnswer, type ClayFoundRec, type ClayKind, type ClayLink, type ClayMine, type ClayOutcome, type ClayStatus,
} from "./types";

export { clayMode, clayOn } from "./types";
export type { ClayFindAnswer, ClayMine, ClayStatus } from "./types";

const DAY = 86_400_000;
/** How long one lookup may keep reading Clay in the background (the page says "still finding" after a minute). */
const JOB_MS = 10 * 60_000;
/** How long the tap's request waits before answering "finding" (the page then asks again). */
export const _clayWait = { tapMs: 20_000, jobMs: JOB_MS };

export class ClayProblem extends Error {
  constructor(
    message: string,
    public status = 400,
    public code = "",
  ) {
    super(message);
  }
}

type Counts = { day: string; finds: number; found: number; none: number; failed: number; never: number };
type CState = State & { clay?: Record<string, ClayLink>; clayFound?: Record<string, Record<string, ClayFoundRec>>; clayCounts?: Counts };
const linkOf = (s: State, memberId: string): ClayLink | undefined => (s as CState).clay?.[memberId];

async function who(token: string | null | undefined): Promise<{ seed: Seed; s: State; m: Member } | null> {
  if (!token) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  return m ? { seed, s, m } : null;
}
async function signedIn(token: string | null | undefined) {
  if (clayMode() === "off") throw new ClayProblem(W.off, 404, "off");
  const w = await who(token);
  if (!w) throw new ClayProblem("You're signed out. Sign in again.", 401, "signed_out");
  // Under RN_CLAY=optin a member who is not an admin gets exactly what off answers.
  if (!clayOn(w.m.email)) throw new ClayProblem(W.off, 404, "off");
  return w;
}

function statusOf(s: State, m: Member): ClayStatus {
  if (!clayOn(m.email)) return { on: false, connected: false };
  const l = linkOf(s, m.id);
  if (!l) return { on: true, connected: false };
  return { on: true, connected: true, connectedAt: l.connectedAt, ...(l.account ? { account: l.account } : {}), ...(l.badAt ? { broken: true } : {}) };
}
async function statusNow(s: State, m: Member): Promise<ClayStatus> {
  const st = statusOf(s, m);
  if (st.on && !st.connected) st.ready = await O.signInReady();
  return st;
}

/** The member's own results, opened for them alone. */
function mineOf(s: State, memberId: string): ClayMine {
  const out: ClayMine = {};
  for (const [k, r] of Object.entries((s as CState).clayFound?.[memberId] ?? {})) {
    const email = unseal(r.email);
    const phone = unseal(r.phone);
    out[k] = { at: r.at, ...(email ? { email } : {}), ...(phone ? { phone } : {}), ...(r.none ? { none: r.none } : {}) };
  }
  return out;
}

/** Emails and phones the member's own Clay found, with when: what is theirs already (lib/ownContacts.ts). */
export const clayOwn = (s: State, memberId: string) => Object.values(mineOf(s, memberId)).map((r) => ({ at: r.at, email: r.email, phone: r.phone }));

/** GET status: what Integrations and the Clay button need, and the member's own results. Null when signed out. */
export async function clayStatus(token: string | null | undefined): Promise<{ status: ClayStatus; mine: ClayMine } | null> {
  const w = await who(token);
  if (!w) return null;
  return { status: await statusNow(w.s, w.m), mine: clayOn(w.m.email) ? mineOf(w.s, w.m.id) : {} };
}

/** A member's Clay value for one record (their own data: their drafts, workflows and invites). */
export async function clayValue(who: string | Pick<Member, "id" | "email">, kind: ClayKind, id: string, field: ClayField): Promise<string | null> {
  if (clayMode() === "off") return null;
  // By id (the member's own drafts and invites): their email, for RN_CLAY=optin.
  const m = typeof who === "string" ? { id: who, email: await (async () => { const [seed, s] = await Promise.all([loadSeed(), loadState()]); return T.memberIndex(seed, s).byId.get(who)?.email ?? null; })() } : who;
  if (!clayOn(m.email)) return null;
  const r = (await loadState() as CState).clayFound?.[m.id]?.[clayKey(kind, id)];
  return unseal(r?.[field]) ?? null;
}

/* ---------- counts (the only thing logged) ---------- */

async function count(k: keyof Omit<Counts, "day">, nowMs = Date.now()): Promise<void> {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  await T.mutate((s) => {
    const cs = s as CState;
    if (cs.clayCounts?.day !== day) cs.clayCounts = { day, finds: 0, found: 0, none: 0, failed: 0, never: 0 };
    cs.clayCounts[k]++;
    return { ...cs.clayCounts };
  });
}
/** The one log line a lookup leaves: how it ended, and Clay's error code. Never a name, an address or a domain. */
function logOutcome(outcome: "found" | "none" | "several" | "pending" | "error" | "never", e?: unknown) {
  const code = e instanceof O.ClayError ? `${e.code}${e.status ? ` ${e.status}` : ""}` : e ? "unexpected" : "";
  console.log(`Clay lookup: ${outcome}${code ? ` (${code})` : ""}`);
}

/* ---------- the tokens, renewed as they run out ---------- */

function renewFor(memberId: string, connectedAt: string): Promise<string> {
  return O.renewOnce(memberId, async () => {
    const l = linkOf(await loadState(), memberId);
    if (!l || l.connectedAt !== connectedAt) throw new O.ClayError("bad_key", 401);
    const refresh = unseal(l.refresh);
    if (!refresh) throw new O.ClayError("bad_key", 401);
    const p = await O.prepared().catch(() => {
      throw new O.ClayError("unreachable");
    });
    if (l.client !== p.app.clientId) throw new O.ClayError("bad_key", 401);
    let t: O.Tokens;
    try {
      t = await O.refreshGrant(p, refresh);
    } catch (e) {
      if (e instanceof O.ClayError && e.code === "bad_client" && !p.fromEnv) await O.dropApp(p.app.clientId);
      throw e;
    }
    await T.mutate((s) => {
      const x = linkOf(s, memberId);
      if (!x || x.connectedAt !== connectedAt) return;
      x.access = seal(t.access);
      if (t.refresh) x.refresh = seal(t.refresh);
      if (t.expiresAt) x.expiresAt = t.expiresAt;
      else delete x.expiresAt;
    });
    return t.access;
  });
}

const MCP_KEEP_MS = 4 * 60_000;
const TOOLS_KEEP_MS = 10 * 60_000;
type Session = { c: ClayMcp; connectedAt: string; url: string; access: string; used: number; tools?: { at: number; map: ToolMap | { missing: string } } };
const g = globalThis as typeof globalThis & { __rnClay?: { sessions: Map<string, Session>; jobs: Map<string, Promise<ClayFindAnswer>>; last: Map<string, { at: number; a: ClayFindAnswer }>; waiting?: Map<string, { at: number; job: Job; connectedAt: string }> } };
const mem: NonNullable<typeof g.__rnClay> = (g.__rnClay ??= { sessions: new Map(), jobs: new Map(), last: new Map() });
/** Lookups Clay was still working on at their deadline: the next tap reads the same task again (no new search, no new credits). */
const waiting = (mem.waiting ??= new Map());
const WAITING_MS = 60 * 60_000;
/** Tests: forget sessions, running lookups and last answers. */
export const _clay = { reset: () => (mem.sessions.clear(), mem.jobs.clear(), mem.last.clear(), waiting.clear()), mem, waiting };

async function sessionFor(memberId: string, l: ClayLink): Promise<Session> {
  const p = await O.prepared().catch(() => {
    throw new O.ClayError("unreachable");
  });
  let access = unseal(l.access);
  if (!access) throw new O.ClayError("bad_key", 401);
  if (l.expiresAt && Date.parse(l.expiresAt) - Date.now() < 60_000 && l.refresh) access = await renewFor(memberId, l.connectedAt);
  const was = mem.sessions.get(memberId);
  if (was && was.connectedAt === l.connectedAt && was.url === p.d.mcpUrl && Date.now() - was.used < MCP_KEEP_MS) {
    was.access = access;
    was.used = Date.now();
    return was;
  }
  const s = { connectedAt: l.connectedAt, url: p.d.mcpUrl, access, used: Date.now() } as Session;
  s.c = new ClayMcp(
    p.d.mcpUrl,
    () => s.access,
    async () => {
      if (!l.refresh) throw new O.ClayError("bad_key", 401);
      s.access = await renewFor(memberId, l.connectedAt);
      return s.access;
    },
  );
  mem.sessions.set(memberId, s);
  if (mem.sessions.size > 2000) for (const [k, v] of mem.sessions) if (Date.now() - v.used >= MCP_KEEP_MS) mem.sessions.delete(k);
  return s;
}
async function toolsOf(s: Session): Promise<ToolMap> {
  if (!s.tools || Date.now() - s.tools.at > TOOLS_KEEP_MS) {
    const r = pickTools(await s.c.tools());
    s.tools = { at: Date.now(), map: "ok" in r ? r.ok : { missing: r.missing } };
  }
  if ("missing" in s.tools.map) {
    console.error(`Clay: the MCP server has no tool to ${s.tools.map.missing} a contact`);
    throw new O.ClayError("no_tool");
  }
  return s.tools.map;
}

/** After a call: a refused connection is marked (Reconnect Clay), a working one dated (at most hourly). */
async function noteOutcome(memberId: string, e: unknown, connectedAt: string, nowMs = Date.now()) {
  const bad = e instanceof O.ClayError && (e.code === "bad_key" || e.code === "bad_client");
  const l = linkOf(await loadState(), memberId);
  if (!l || l.connectedAt !== connectedAt) return;
  if (bad && !l.badAt) await T.mutate((s) => void (linkOf(s, memberId)?.connectedAt === connectedAt && (linkOf(s, memberId)!.badAt = new Date(nowMs).toISOString())));
  if (!e && (l.badAt || !l.okAt || nowMs - Date.parse(l.okAt) > 3_600_000))
    await T.mutate((s) => {
      const x = linkOf(s, memberId);
      if (!x || x.connectedAt !== connectedAt) return;
      x.okAt = new Date(nowMs).toISOString();
      delete x.badAt;
    });
}

/* ---------- Connect Clay: the sign-in ---------- */

const HOME = "/?p=settings&sec=conn&open=clay";
export function backPath(x: unknown): string {
  const v = typeof x === "string" ? x.trim() : "";
  if (!/^\/(?!\/)[^\s\\]{0,600}$/.test(v) || /^\/api\//.test(v)) return HOME;
  try {
    const u = new URL(v, "https://merlin.invalid");
    if (u.origin !== "https://merlin.invalid") return HOME;
    u.searchParams.delete("clay");
    return `${u.pathname}${u.search}`;
  } catch {
    return HOME;
  }
}
export type SignInOutcome = "connected" | "denied" | "failed" | "unavailable";
export const backWith = (back: string, outcome: SignInOutcome) => `${back}${back.includes("?") ? "&" : "?"}clay=${outcome}`;
export type StartAnswer = { ok: true; url: string; cookie: string } | { ok: false; why: "off" | "signed_out" | "unavailable"; back: string };

export async function startSignIn(token: string | null | undefined, back: unknown, nowMs = Date.now()): Promise<StartAnswer> {
  const to = backPath(back);
  if (clayMode() === "off") return { ok: false, why: "off", back: to };
  const w = await who(token);
  if (!w || !token) return { ok: false, why: "signed_out", back: to };
  if (!clayOn(w.m.email)) return { ok: false, why: "off", back: to };
  let p: O.Prepared;
  try {
    p = await O.prepared();
  } catch {
    return { ok: false, why: "unavailable", back: to };
  }
  const { verifier, challenge } = O.pkce();
  const state = randomBytes(32).toString("base64url");
  const cookie = O.packState({ state, verifier, memberId: w.m.id, token, back: to, clientId: p.app.clientId, issuer: p.d.issuer }, nowMs);
  return { ok: true, url: O.authorizeUrl(p, state, challenge), cookie };
}

export async function finishSignIn(
  token: string | null | undefined,
  q: { state: string | null; code: string | null; error: string | null },
  cookie: string | null | undefined,
  nowMs = Date.now(),
): Promise<{ outcome: SignInOutcome; back: string }> {
  const fallback = backPath(O.backOf(cookie));
  if (clayMode() === "off") return { outcome: "failed", back: fallback };
  const w = await who(token);
  if (!w || !token || !clayOn(w.m.email)) return { outcome: "failed", back: fallback };
  const st = O.openState(cookie, q.state, token, w.m.id, nowMs);
  if (!st) return { outcome: "failed", back: fallback };
  const back = backPath(st.back);
  if (q.error) {
    if (q.error === "invalid_client" || q.error === "unauthorized_client") await O.dropApp(st.clientId);
    return { outcome: q.error === "access_denied" ? "denied" : "failed", back };
  }
  const code = String(q.code ?? "");
  if (!code || code.length > 2000) return { outcome: "failed", back };
  let p: O.Prepared;
  try {
    p = await O.prepared();
  } catch {
    return { outcome: "unavailable", back };
  }
  if (p.app.clientId !== st.clientId || p.d.issuer !== st.issuer) return { outcome: "failed", back };
  let t: O.Tokens;
  try {
    t = await O.exchangeCode(p, code, st.verifier);
  } catch (e) {
    console.error(`Clay connect: the code exchange failed (${e instanceof O.ClayError ? e.code : "error"})`);
    if (e instanceof O.ClayError && e.code === "bad_client" && !p.fromEnv) await O.dropApp(p.app.clientId);
    return { outcome: "failed", back };
  }
  const at = new Date(nowMs).toISOString();
  const link: ClayLink = { access: seal(t.access), ...(t.refresh ? { refresh: seal(t.refresh) } : {}), ...(t.expiresAt ? { expiresAt: t.expiresAt } : {}), client: p.app.clientId, connectedAt: at, okAt: at };
  let was: ClayLink | undefined;
  await T.mutate((d) => {
    const all = ((d as CState).clay ??= {});
    was = all[w.m.id];
    all[w.m.id] = link;
  });
  if (was) void endAtClay(was);
  mem.sessions.delete(w.m.id);
  // The workspace's name, masked, for the card: best effort, one call.
  try {
    const s = await sessionFor(w.m.id, link);
    const names = (await s.c.tools()).map((x) => x.name);
    const ws = names.find((n) => n === "get-current-workspace") ?? names.find((n) => /current.?workspace|whoami|get.?account/i.test(n));
    if (ws) {
      const a = await s.c.tool(ws, {});
      const d = (a.data ?? {}) as Record<string, unknown>;
      const account = maskAccount(d.email ?? d.workspaceName ?? d.name);
      if (account) await T.mutate((x) => void ((x as CState).clay?.[w.m.id]?.connectedAt === at && ((x as CState).clay![w.m.id].account = account)));
    }
  } catch {}
  return { outcome: "connected", back };
}

async function endAtClay(l: ClayLink): Promise<boolean> {
  try {
    const p = await O.prepared();
    if (!p.d.revoke) return false;
    const refresh = unseal(l.refresh);
    const access = unseal(l.access);
    const done = await Promise.all([refresh ? O.revokeToken(p, refresh, "refresh_token") : true, access ? O.revokeToken(p, access, "access_token") : true]);
    return done.every(Boolean);
  } catch {
    return false;
  }
}

/**
 * POST disconnect: Merlin ends its access at Clay (when Clay advertises a revocation endpoint) and
 * deletes the tokens. What the member's Clay found stays theirs, private until they add it, until they delete it or
 * close their account (it is their own contact data, not Clay's access).
 */
export async function disconnectClay(token: string | null | undefined): Promise<{ status: ClayStatus; message: string }> {
  const w = await signedIn(token);
  const l = linkOf(w.s, w.m.id);
  const ended = l ? await endAtClay(l) : false;
  forgetInMemory(w.m.id);
  const s = await T.mutate((d) => {
    delete (d as CState).clay?.[w.m.id];
    return d;
  });
  const message = !l ? "Clay wasn't connected." : ended ? "Merlin no longer has access to your Clay." : "Merlin deleted its access to your Clay. Clay may still list Merlin among your connected apps until you remove it there.";
  return { status: await statusNow(s, w.m), message };
}

/** Account closure and the 30-day delete: the connection and what Clay found go, inside the caller's mutate; tokens revoked at Clay afterwards. */
export function forgetClayIn(s: State, memberId: string): void {
  const l = (s as CState).clay?.[memberId];
  delete (s as CState).clay?.[memberId];
  delete (s as CState).clayFound?.[memberId];
  forgetInMemory(memberId);
  if (l) setTimeout(() => void endAtClay(l), 0);
}
function forgetInMemory(memberId: string): void {
  mem.sessions.delete(memberId);
  for (const k of [...mem.jobs.keys(), ...mem.last.keys(), ...waiting.keys()]) if (k.startsWith(`${memberId}|`)) (mem.jobs.delete(k), mem.last.delete(k), waiting.delete(k));
}

/* ---------- who a lookup is for ---------- */

const cellV = (c: unknown): string | null => {
  const x = c as { s?: string; v?: unknown } | undefined;
  return x?.s === "value" && typeof x.v === "string" && x.v.trim() ? x.v.trim() : null;
};

type Resolved = { ok: Target } | { problem: string; code: string } | { never: ReturnType<typeof neverWhy> & string };

/**
 * The person as the member sees them: their name (which the member must see), title, company and website; or why not.
 * `asMember`: an admin switched on "See what members see" (the app's rn_as_member cookie). Otherwise the
 * table is read exactly as the app shows this member (memberView asSeen): an admin sees every company,
 * Pro every company, the trial the companies it opened, Free the ones they unlocked or already know.
 */
export async function resolveTarget(m: Member, kind: ClayKind, id: string, o: { asMember?: boolean } = {}): Promise<Resolved> {
  const { memberView } = await import("../mcp/view");
  const mv = await memberView(m, { asSeen: !o.asMember });
  if (kind === "p") {
    const info = mv.byPerson.get(id);
    const p = info?.people.find((x) => x.p.id === id)?.p;
    if (!info || !p) return { problem: W.noPerson, code: "no_person" };
    // A company still locked to the member: say so (open it first), before anything about the person.
    if (info.c.hidden) return { problem: W.companyLocked, code: "company_locked" };
    const name = cellV(p.cells.name);
    if (!name) return { problem: W.nameFirst, code: "name_first" };
    const place = await clayPersonPlace(id, name);
    const never = neverWhy({ location: place?.location, california: place?.california, companyCountry: info.c.country ?? null, companyRegion: info.c.region ?? null, optedOut: place?.optedOut });
    if (never) return { never };
    const site = { website: cellV(info.c.cells.website) };
    if (!companyIdentifier(site)) return { problem: W.noSite, code: "no_site" };
    return { ok: { name, company: info.c.name, ...site } };
  }
  if (kind === "k") {
    // Someone from the member's own contacts, by their own key for them (types.ts clayContactId): theirs alone.
    const { knownView } = await import("../paths");
    const kv = await knownView(m.token);
    const k = kv && "people" in kv ? kv.people.find((x) => !x.away && clayContactId(x.key) === id) : undefined;
    if (!k) return { problem: W.noPerson, code: "no_person" };
    // They are a person on the record: the record's own rules (their location, Remove my name).
    if (k.record) return resolveTarget(m, "p", k.record, o);
    // knownView names their company only where the member can see it (a locked company's contacts are a count).
    const info = k.company ? mv.byId.get(k.company) : undefined;
    if (!info) return { problem: W.noCompany, code: "no_company" };
    if (info.c.hidden) return { problem: W.companyLocked, code: "company_locked" };
    const name = k.name.trim();
    if (!name) return { problem: W.nameFirst, code: "name_first" };
    // A contact carries no location of its own: the company's HQ stands in, as for a fractional (rules.ts).
    const never = neverWhy({ companyCountry: info.c.country ?? null, companyRegion: info.c.region ?? null, ...(await clayNameAt(k.company!, name)) });
    if (never) return { never };
    const site = { website: cellV(info.c.cells.website) };
    if (!companyIdentifier(site)) return { problem: W.noSite, code: "no_site" };
    return { ok: { name, company: info.c.name, ...site } };
  }
  if (kind === "s") {
    // The fractional who held a seat on a company record, by the seat's public id: their name as the member sees it there.
    const info = mv.bySeat.get(id);
    const e = info?.engs.find((x) => x.id === id);
    if (!info || !e) return { problem: W.noPerson, code: "no_person" };
    if (info.c.hidden) return { problem: W.companyLocked, code: "company_locked" };
    const op = e.cells.operator as { s?: string; v?: unknown; member?: unknown } | undefined;
    const name = cellV(op);
    if (!name || /\(name hidden\)$/.test(name)) return { problem: W.nameFirst, code: "name_first" };
    if (op?.member) return { problem: "They're on Merlin already: message them there.", code: "on_merlin" };
    // A seat holder carries no location of their own: the company's HQ stands in (rules.ts), and Remove my name there.
    const never = neverWhy({ companyCountry: info.c.country ?? null, companyRegion: info.c.region ?? null, ...(await clayNameAt(info.c.id, name)) });
    if (never) return { never };
    const site = { website: cellV(info.c.cells.website) };
    if (!companyIdentifier(site)) return { problem: W.noSite, code: "no_site" };
    return { ok: { name, company: info.c.name, ...site } };
  }
  const { fractionalsView } = await import("../fractionals");
  const fv = await fractionalsView(m.token);
  const r = fv?.records.find((x) => x.id === id);
  if (!r) return { problem: W.noPerson, code: "no_person" };
  if (r.onMerlin) return { problem: "They're on Merlin already: message them there.", code: "on_merlin" };
  if (!r.name || r.locked) return { problem: W.nameFirst, code: "name_first" };
  // Their newest current seat's company, else their newest: the company they work with that the member can see.
  const seat = [...r.seats.filter((x) => x.now), ...r.seats].find((x) => !!x.co && !!mv.byId.get(x.co) && !mv.byId.get(x.co)!.c.hidden);
  const info = seat?.co ? mv.byId.get(seat.co) : undefined;
  // A seat with no company id is at a company locked to the member (lib/fractionals.ts wireSteps).
  if (!info) return r.seats.some((x) => !x.co || mv.byId.has(x.co)) ? { problem: W.companyLocked, code: "company_locked" } : { problem: W.noCompany, code: "no_company" };
  const never = neverWhy({ companyCountry: info.c.country ?? null, companyRegion: info.c.region ?? null, ...(await clayNameAt(seat!.co!, r.name)) });
  if (never) return { never };
  const site = { website: cellV(info.c.cells.website) };
  if (!companyIdentifier(site)) return { problem: W.noSite, code: "no_site" };
  return { ok: { name: r.name, company: info.c.name, ...site } };
}

/* ---------- one lookup ---------- */

function answerOf(state: ClayOutcome, field: ClayField, key: string, value?: string): ClayFindAnswer {
  const message =
    state === "found" ? W.foundToast
    : state === "finding" ? W.finding
    : state === "none" ? W.none[field]
    : state === "several" ? W.several
    : state === "no_credits" ? W.noCredits
    : state === "not_connected" ? W.connect
    : state === "reconnect" ? W.reconnect
    : state === "no_tool" ? W.noTool
    : state === "busy" ? W.busy
    : state === "slow" ? W.slow
    : W.error;
  return { state, field, key, ...(value ? { value } : {}), message };
}
function outcomeOfError(e: unknown): ClayOutcome {
  if (!(e instanceof O.ClayError)) return "error";
  if (e.code === "bad_key" || e.code === "bad_client") return "reconnect";
  if (e.code === "no_credits") return "no_credits";
  if (e.code === "no_tool") return "no_tool";
  if (e.code === "busy") return "busy";
  return "error";
}

async function save(memberId: string, key: string, field: ClayField, value: string | null, nowMs: number): Promise<void> {
  const at = new Date(nowMs).toISOString();
  await T.mutate((s) => {
    const mine = (((s as CState).clayFound ??= {})[memberId] ??= {});
    const r = (mine[key] ??= { at });
    r.at = at;
    if (value) {
      r[field] = seal(value);
      if (r.none) delete r.none[field];
      if (r.none && !Object.keys(r.none).length) delete r.none;
    } else (r.none ??= {})[field] = at;
    // A member's results are bounded: the oldest go past 5,000 people.
    const keys = Object.keys(mine);
    if (keys.length > 5000) for (const k of keys.sort((a, b) => Date.parse(mine[a].at) - Date.parse(mine[b].at)).slice(0, keys.length - 5000)) delete mine[k];
  });
}

/**
 * The lookup at Clay, start to end (or JOB_MS): saved for the member, counted, logged by outcome
 * only. A lookup Clay is still working on at the deadline is kept (an hour) and read again at the
 * next tap: "Clay is busy", never "nothing found".
 */
async function runJob(m: Member, l: ClayLink, key: string, field: ClayField, t: Target, jk: string): Promise<ClayFindAnswer> {
  const started = Date.now();
  try {
    const s = await sessionFor(m.id, l);
    const tools = await toolsOf(s);
    const held = waiting.get(jk);
    waiting.delete(jk);
    let out = held && held.connectedAt === l.connectedAt && Date.now() - held.at < WAITING_MS ? ({ kind: "pending", job: held.job } as const) : await startLookup(s.c, tools, t, field);
    if (out.kind === "pending") out = await poll(s.c, out.job as Job, field, started + _clayWait.jobMs);
    await noteOutcome(m.id, null, l.connectedAt).catch(() => {});
    if (out.kind === "pending") {
      waiting.set(jk, { at: held?.at ?? Date.now(), job: out.job, connectedAt: l.connectedAt });
      if (waiting.size > 2000) for (const [k, v] of waiting) if (Date.now() - v.at > WAITING_MS) waiting.delete(k);
      logOutcome("pending");
      return answerOf("busy", field, key);
    }
    logOutcome(out.kind);
    if (out.kind === "several") {
      await count("none");
      return answerOf("several", field, key);
    }
    await save(m.id, key, field, out.kind === "found" ? out.value : null, Date.now());
    await count(out.kind === "found" ? "found" : "none");
    return out.kind === "found" ? answerOf("found", field, key, out.value) : answerOf("none", field, key);
  } catch (e) {
    mem.sessions.delete(m.id);
    await noteOutcome(m.id, e, l.connectedAt).catch(() => {});
    logOutcome("error", e ?? "unexpected");
    const st = outcomeOfError(e);
    if (st !== "no_credits") await count("failed");
    return answerOf(st, field, key);
  }
}

export interface FindInput {
  kind: unknown;
  id: unknown;
  field: unknown;
}

/**
 * Find one person's work email with the member's own Clay. Waits up to `waitMs` (the tap's
 * request), then answers "finding" while the lookup goes on; the page asks again (clayResult).
 */
export async function findWithClay(m: Member, raw: FindInput, o: { waitMs?: number; nowMs?: number; asMember?: boolean } = {}): Promise<ClayFindAnswer> {
  if (!clayOn(m.email)) throw new ClayProblem(W.off, 404, "off");
  const kind = raw.kind === "f" ? "f" : raw.kind === "p" ? "p" : raw.kind === "k" ? "k" : raw.kind === "s" ? "s" : null;
  // Email only: a phone is refused in words, before anything (no call to Clay, nothing counted).
  if (raw.field === "phone") throw new ClayProblem(W.emailOnly, 400, "email_only");
  const field = CLAY_FIELDS.includes(raw.field as ClayField) ? (raw.field as ClayField) : null;
  const id = typeof raw.id === "string" ? raw.id : "";
  if (!kind || !field || !CLAY_KEY.test(clayKey(kind, id))) throw new ClayProblem("That didn't go through. Refresh the page and try again.", 400, "bad_request");
  const key = clayKey(kind, id);
  const jk = `${m.id}|${key}|${field}`;
  const running = mem.jobs.get(jk);
  if (running) return race(running, o.waitMs ?? _clayWait.tapMs, field, key);
  const s = await loadState();
  const l = linkOf(s, m.id);
  if (!l) return answerOf("not_connected", field, key);
  if (l.badAt) return answerOf("reconnect", field, key);
  const t = await resolveTarget(m, kind, id, { asMember: o.asMember });
  if ("problem" in t) throw new ClayProblem(t.problem, 409, t.code);
  if ("never" in t) {
    await count("never");
    logOutcome("never");
    return { state: "never", field, key, message: W.never[t.never] };
  }
  // One person per request; a few a minute, and a day's ceiling (counted only when something would go to Clay).
  const nowMs = o.nowMs ?? Date.now();
  if (limited(`clay-find:${m.id}`, CLAY_PER_MINUTE, 60_000)) return answerOf("slow", field, key);
  if (limited(`clay-day:${m.id}:${new Date(nowMs).toISOString().slice(0, 10)}`, CLAY_PER_DAY, DAY)) return { state: "slow", field, key, message: W.daily };
  await count("finds");
  const job = runJob(m, l, key, field, t.ok, jk)
    .then((a) => (mem.last.set(jk, { at: Date.now(), a }), a))
    .finally(() => mem.jobs.delete(jk));
  mem.jobs.set(jk, job);
  if (mem.last.size > 5000) for (const [k, v] of mem.last) if (Date.now() - v.at > 10 * 60_000) mem.last.delete(k);
  return race(job, o.waitMs ?? _clayWait.tapMs, field, key);
}

async function race(job: Promise<ClayFindAnswer>, waitMs: number, field: ClayField, key: string): Promise<ClayFindAnswer> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<ClayFindAnswer>((r) => (timer = setTimeout(() => r(answerOf("finding", field, key)), Math.max(0, waitMs))));
  try {
    return await Promise.race([job, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** GET result: a lookup still running, how the last one ended (10 minutes), else what is on file. */
export async function clayResult(m: Member, raw: { key: unknown; field: unknown }): Promise<ClayFindAnswer> {
  if (!clayOn(m.email)) throw new ClayProblem(W.off, 404, "off");
  const key = String(raw.key ?? "");
  const field = CLAY_FIELDS.includes(raw.field as ClayField) ? (raw.field as ClayField) : null;
  if (!CLAY_KEY.test(key) || !field) throw new ClayProblem("That didn't go through. Refresh the page and try again.", 400, "bad_request");
  const jk = `${m.id}|${key}|${field}`;
  if (mem.jobs.has(jk)) return answerOf("finding", field, key);
  const last = mem.last.get(jk);
  if (last && Date.now() - last.at < 10 * 60_000) return last.a;
  const r = ((await loadState()) as CState).clayFound?.[m.id]?.[key];
  const v = unseal(r?.[field]);
  if (v) return answerOf("found", field, key, v);
  if (r?.none?.[field]) return answerOf("none", field, key);
  return answerOf("error", field, key);
}

/** The route's tap: signed in, then findWithClay. */
export async function findForToken(token: string | null | undefined, raw: FindInput, o: { asMember?: boolean } = {}): Promise<ClayFindAnswer> {
  const w = await signedIn(token);
  return findWithClay(w.m, raw, { asMember: o.asMember });
}
export async function resultForToken(token: string | null | undefined, raw: { key: unknown; field: unknown }): Promise<ClayFindAnswer> {
  const w = await signedIn(token);
  return clayResult(w.m, raw);
}

/**
 * Workflows (Find their email, source My Clay): who decides' email for this member, from what their
 * Clay found before, else a lookup now (waiting up to `waitMs`). A test run never sends anyone to Clay.
 * Never counted in Merlin's credits or a workflow's monthly limit.
 */
export async function clayEmailForWorkflow(m: Member, personPub: string, o: { test: boolean; waitMs?: number }): Promise<{ value: string } | { why: string }> {
  if (!clayOn(m.email)) return { why: "Clay isn't switched on for Merlin, so My Clay found nothing." };
  const have = await clayValue(m, "p", personPub, "email");
  if (have) return { value: have };
  const l = linkOf(await loadState(), m.id);
  if (!l) return { why: "Connect Clay on Integrations, and My Clay finds their email on the next run." };
  if (l.badAt) return { why: W.reconnect };
  if (o.test) return { why: "Test: My Clay would look up their email. Nothing was sent to Clay." };
  try {
    const a = await findWithClay(m, { kind: "p", id: personPub, field: "email" }, { waitMs: o.waitMs ?? 60_000 });
    if (a.state === "found" && a.value) return { value: a.value };
    return { why: a.message };
  } catch (e) {
    return { why: e instanceof ClayProblem ? e.message : W.error };
  }
}
