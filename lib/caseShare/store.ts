/**
 * Case share on the server (lib/caseShare/types.ts has the rules): a member's links in
 * State.caseShare[memberId], changed only through lib/table.ts mutate. Pro (with Evidence Bank
 * open): Free and plain Pro while Evidence Bank is Ultra's get the plan's words and the upgrade link.
 *
 *   listLinks(token, caseId)             the member's links on one case, with their opens
 *   createLink(token, {caseId, name, company?, email?, hideClient?})   a new link for one prospect
 *   changeLink(token, id, {on?, hideClient?, done?})                    turn off or on, hide the client, dismiss Home's move
 *   removeLink(token, id)                a turned-off link, gone
 *   shareMoves(token)                    Home's Follow up now moves
 *   casePage(token)                      the public page's facts (signed out): the case and who sent it, nothing else
 *   recordBeacon({token, events, cookie, memberToken})   what the page saw, first-party only, with the bell's alert
 */
import { createHash, randomBytes } from "crypto";
import { loadSeed, loadState, memberByToken, nameOffAt, tableInternals as T, type Member, type Seed, type State } from "../table";
import { upgradeUrl } from "../plan";
import { publicBase } from "../links";
import { pushInbox } from "../inbox";
import { withoutNames } from "../personName";
import { caseIn, quoteOut, safeText, usable } from "../evidence/store";
import { datesOf, type EvidenceCase } from "../evidence/types";
import {
  BAD_EMAIL,
  BEAT_SECS,
  CASE_SHARE_KEEP as K,
  LINK_ID_RE,
  MOVE_FRESH_MS,
  MOVES_SHOWN,
  NEEDS_NAME,
  NOT_YOURS_LINK,
  ONLY_READY_SHARE,
  PRO_SHARE,
  PRO_SHARE_LINE,
  REOPEN_MS,
  RETURN_ALERT_MS,
  SECTION_IDS,
  ShareProblem,
  TOO_MANY_LINKS,
  TOO_MANY_TODAY,
  companyWords,
  initialsOf,
  isShareToken,
  type CasePage,
  type CaseShareState,
  type LinkView,
  type ShareLink,
  type ShareList,
  type ShareMove,
} from "./types";

export { ShareProblem };

const iso = (ms: number) => new Date(ms).toISOString();
const base = (origin?: string) => (publicBase() ?? origin ?? "").replace(/\/$/, "");
const newToken = () => randomBytes(24).toString("base64url");
const newId = () => `sl_${randomBytes(9).toString("base64url")}`;
const line = (v: unknown, n: number) => [...String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim()].slice(0, n).join("");
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/;

/* ---------- state and gates ---------- */

const allOf = (s: State): CaseShareState => (s.caseShare ??= {});
const mineIn = (s: State, memberId: string): ShareLink[] => s.caseShare?.[memberId] ?? [];

/** Sharing is open to this member now: Pro, Ultra or the trial (never Free), with Evidence Bank open. */
export function shareOpen(s: State, memberId: string, nowMs = Date.now()): boolean {
  return !T.freeNow(s, memberId, nowMs) && T.closeNow(s, memberId, nowMs);
}
function gate(s: State, memberId: string, nowMs: number, origin?: string): void {
  if (!shareOpen(s, memberId, nowMs)) throw new ShareProblem(`${PRO_SHARE} ${PRO_SHARE_LINE}`, 403, upgradeUrl(base(origin), "case-share"));
}
function meOf(seed: Seed, s: State, token: string | null): Member {
  const me = memberByToken(seed, token, s);
  if (!me) throw new ShareProblem("You're signed out. Sign in again to share a case study.", 401);
  return me;
}
const urlOf = (l: ShareLink, origin?: string) => `${base(origin)}/c/${l.token}`;

/** Opens that were a reader coming back (an open by a reader already seen on this link). */
function returnsOf(l: ShareLink): number {
  const seen = new Set<number>();
  let n = 0;
  for (const o of [...l.opens].sort((a, b) => a.at.localeCompare(b.at))) {
    if (seen.has(o.r)) n++;
    else seen.add(o.r);
  }
  return n;
}

export function linkView(l: ShareLink, origin?: string): LinkView {
  const ats = l.opens.map((o) => o.at).sort();
  return {
    id: l.id,
    url: urlOf(l, origin),
    caseId: l.caseId,
    to: { ...l.to },
    hideClient: l.hideClient,
    on: l.on,
    createdAt: l.createdAt,
    opens: l.opens.length,
    returns: returnsOf(l),
    newReaders: Math.max(0, l.readers.length - 1),
    secs: Math.round(l.secs),
    reached: [...l.reached],
    firstAt: ats[0] ?? null,
    lastAt: ats[ats.length - 1] ?? null,
  };
}

/* ---------- the member's own ---------- */

export async function listLinks(token: string | null, caseId: unknown, o: { origin?: string } = {}, nowMs = Date.now()): Promise<ShareList> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  if (!shareOpen(s, me.id, nowMs)) return { canUse: false, plan: `${PRO_SHARE} ${PRO_SHARE_LINE}`, upgrade: upgradeUrl(base(o.origin), "case-share"), links: [] };
  const id = typeof caseId === "string" ? caseId : "";
  const links = mineIn(s, me.id).filter((l) => !id || l.caseId === id);
  return { canUse: true, links: [...links].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((l) => linkView(l, o.origin)) };
}

function linksMadeToday(list: ShareLink[], nowMs: number): number {
  const day = iso(nowMs).slice(0, 10);
  return list.filter((l) => l.createdAt.slice(0, 10) === day).length;
}

export async function createLink(token: string | null, a: Record<string, unknown>, o: { origin?: string } = {}, nowMs = Date.now()): Promise<LinkView> {
  return T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    gate(s, me.id, nowMs, o.origin);
    const caseId = typeof a.caseId === "string" ? a.caseId : "";
    const c = caseId ? caseIn(s, me.id, caseId) : null;
    if (!c) throw new ShareProblem("That case study isn't in your Evidence Bank.", 404);
    if (!usable(c)) throw new ShareProblem(ONLY_READY_SHARE);
    const name = line(a.name, K.name);
    if (!name) throw new ShareProblem(NEEDS_NAME);
    const company = companyWords(line(a.company, K.company));
    const email = line(a.email, K.email).toLowerCase();
    if (email && !EMAIL.test(email)) throw new ShareProblem(BAD_EMAIL);
    const list = (allOf(s)[me.id] ??= []);
    if (list.filter((l) => l.caseId === caseId).length >= K.perCase) throw new ShareProblem(TOO_MANY_LINKS);
    if (linksMadeToday(list, nowMs) >= K.daily) throw new ShareProblem(TOO_MANY_TODAY, 429);
    if (list.length >= K.links) throw new ShareProblem(`You have ${K.links} links, which is the most. Remove a link you turned off first.`);
    // Unguessable, and never the same as another link's (checked across every member).
    const taken = new Set(Object.values(allOf(s)).flatMap((l) => l.map((x) => x.token)));
    let tok = newToken();
    while (taken.has(tok)) tok = newToken();
    const l: ShareLink = {
      id: newId(),
      token: tok,
      caseId,
      to: { name, ...(company ? { company } : {}), ...(email ? { email } : {}) },
      hideClient: a.hideClient === true,
      on: true,
      createdAt: iso(nowMs),
      opens: [],
      readers: [],
      secs: 0,
      reached: [],
    };
    list.unshift(l);
    return linkView(l, o.origin);
  });
}

function findMine(s: State, memberId: string, id: unknown): ShareLink {
  const l = typeof id === "string" && LINK_ID_RE.test(id) ? mineIn(s, memberId).find((x) => x.id === id) : undefined;
  if (!l) throw new ShareProblem(NOT_YOURS_LINK, 404);
  return l;
}

export async function changeLink(token: string | null, id: unknown, a: { on?: unknown; hideClient?: unknown; done?: unknown }, o: { origin?: string } = {}, nowMs = Date.now()): Promise<LinkView> {
  return T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    const l = findMine(s, me.id, id);
    // Turning a link off always works, on any plan: the member can stop sharing at any time.
    if (a.on === false) {
      l.on = false;
      l.offAt = iso(nowMs);
    } else {
      gate(s, me.id, nowMs, o.origin);
      if (a.on === true) {
        l.on = true;
        delete l.offAt;
      }
      if (typeof a.hideClient === "boolean") l.hideClient = a.hideClient;
      if (a.done === true) l.doneAt = iso(nowMs);
    }
    return linkView(l, o.origin);
  });
}

export async function removeLink(token: string | null, id: unknown): Promise<{ ok: true }> {
  return T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    const l = findMine(s, me.id, id);
    if (l.on) throw new ShareProblem("Turn the link off first. Then you can remove it.");
    allOf(s)[me.id] = mineIn(s, me.id).filter((x) => x !== l);
    return { ok: true as const };
  });
}

/** Home's Follow up now moves: links opened in the last MOVE_FRESH_MS and not dismissed since, newest first. */
export function movesIn(s: State, memberId: string, nowMs = Date.now()): ShareMove[] {
  if (!shareOpen(s, memberId, nowMs)) return [];
  const out: ShareMove[] = [];
  for (const l of mineIn(s, memberId)) {
    if (!l.on || !l.opens.length) continue;
    const v = linkView(l);
    if (!v.lastAt || nowMs - Date.parse(v.lastAt) > MOVE_FRESH_MS) continue;
    if (l.doneAt && l.doneAt >= v.lastAt) continue;
    const c = caseIn(s, memberId, l.caseId);
    if (!c || !usable(c)) continue;
    out.push({ linkId: l.id, caseId: l.caseId, name: l.to.name, company: l.to.company ?? null, email: l.to.email ?? null, opens: v.opens, secs: v.secs, lastAt: v.lastAt, newReaders: v.newReaders, caseTitle: pageCase(c, l.hideClient).title });
  }
  return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt)).slice(0, MOVES_SHOWN);
}
export async function shareMoves(token: string | null, nowMs = Date.now()): Promise<{ moves: ShareMove[] }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  return { moves: movesIn(s, me.id, nowMs) };
}

/* ---------- the public page ---------- */

/**
 * The case as a prospect may read it: named unless the link hides the client, then the description and scrubbed words. `off`:
 * whose name may not be printed (someone at the client who asked for it to go, or in California), asked each time the page opens.
 */
function pageCase(c0: EvidenceCase, hide: boolean, off: (name: string) => boolean = () => false): NonNullable<CasePage["case"]> {
  const c: EvidenceCase = { ...c0, clientNamed: !hide && !!c0.clientName };
  const known = c.quote?.by && off(c.quote.by) ? [c.quote.by] : [];
  const t = (x: string) => withoutNames(safeText(c, x ?? ""), off, known);
  const quote = quoteOut(c, off);
  return {
    title: t(c.title),
    client: c.clientNamed ? c.clientName! : c.clientLabel,
    named: c.clientNamed,
    role: c.role,
    dates: datesOf(c.start, c.end),
    problem: t(c.answers.problem),
    did: t(c.answers.did),
    numbers: c.outcomes.length ? "" : t(c.answers.numbers),
    outcomes: c.outcomes.map((x) => ({ k: t(x.k), before: x.before, after: x.after, ...(x.unit ? { unit: x.unit } : {}) })),
    took: t(c.took ?? ""),
    quote: quote ? { text: t(quote.text), by: quote.by } : null,
    workType: c.workType.slice(0, 4),
  };
}

interface Found {
  memberId: string;
  link: ShareLink;
}
function byToken(s: State, token: string): Found | null {
  for (const [memberId, list] of Object.entries(s.caseShare ?? {})) {
    const link = list.find((l) => l.token === token);
    if (link) return { memberId, link };
  }
  return null;
}
const ownerOf = (seed: Seed, s: State, id: string): Member | null => seed.members.find((m) => m.id === id) ?? s.members.find((m) => m.id === id) ?? null;
/** The link is live: on, the owner's account open and on Pro, the case still in their bank and ready. */
function liveCase(seed: Seed, s: State, f: Found | null, nowMs: number): EvidenceCase | null {
  if (!f || !f.link.on) return null;
  if (s.closures?.[f.memberId] || !ownerOf(seed, s, f.memberId)) return null;
  if (!shareOpen(s, f.memberId, nowMs)) return null;
  const c = caseIn(s, f.memberId, f.link.caseId);
  return c && usable(c) ? c : null;
}

export async function casePage(token: unknown, nowMs = Date.now()): Promise<CasePage> {
  if (!isShareToken(token)) return { status: "off" };
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const f = byToken(s, token);
  const c = liveCase(seed, s, f, nowMs);
  if (!f || !c) return { status: "off" };
  const m = ownerOf(seed, s, f.memberId)!;
  const p = s.profiles[f.memberId] ?? {};
  const name = line(p.displayName || m.name, 60);
  return {
    status: "ok",
    case: pageCase(c, f.link.hideClient, nameOffAt(seed, s, { companyId: c.companyId, name: c.clientName, site: c.clientSite })),
    from: { name, title: line(p.title || m.title || "", 80), first: name.split(/\s+/)[0] ?? name, initials: initialsOf(name) },
  };
}

/* ---------- what the page saw ---------- */

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|skype|headless/i;
export const READER_COOKIE = "rn_cv";
const readerKey = (cookie: string) => createHash("sha256").update(`case-share:${cookie}`).digest("base64url").slice(0, 16);

export interface BeaconIn {
  token: unknown;
  events: unknown;
  cookie: string | null;
  ua: string;
  memberToken: string | null;
}
export interface BeaconOut {
  status: number;
  body: Record<string, unknown>;
  cookie?: string;
}

/**
 * One beacon from a public page: { t: "open" } once a page load, { t: "sec", ms } for the seconds it
 * was on screen, { t: "reach", id } for a section reached. Only a live link counts. The member's
 * own visits (signed in as the link's owner) and link-preview robots are never counted. The first
 * open, a new reader and a reader back after a while each become a line in the member's bell.
 */
export async function recordBeacon(b: BeaconIn, nowMs = Date.now()): Promise<BeaconOut> {
  if (!isShareToken(b.token)) return { status: 404, body: { error: "That link isn't shared." } };
  const evs = (Array.isArray(b.events) ? b.events : []).slice(0, 20).filter((e): e is Record<string, unknown> => !!e && typeof e === "object");
  if (!evs.length) return { status: 400, body: { error: "Nothing to record." } };
  if (BOT.test(b.ua)) return { status: 200, body: { ok: true, counted: false } };
  const fresh = !b.cookie || !/^[A-Za-z0-9_-]{43}$/.test(b.cookie);
  const cookie = fresh ? randomBytes(32).toString("base64url") : b.cookie!;
  const key = readerKey(cookie);
  const token = b.token;
  const out = await T.mutate((s, seed) => {
    const f = byToken(s, token);
    const c = liveCase(seed, s, f, nowMs);
    if (!f || !c) return { status: 410, body: { error: "This page is no longer shared." } } as BeaconOut;
    const me = b.memberToken ? memberByToken(seed, b.memberToken, s) : null;
    if (me?.id === f.memberId) return { status: 200, body: { ok: true, counted: false, own: true } } as BeaconOut;
    const l = f.link;
    const now = iso(nowMs);
    let ri = l.readers.findIndex((r) => r.k === key);
    const newReader = ri < 0;
    if (newReader) {
      if (l.readers.length >= K.readers) return { status: 200, body: { ok: true, counted: false } } as BeaconOut;
      l.readers.push({ k: key, first: now, last: now, beat: now });
      ri = l.readers.length - 1;
    }
    const r = l.readers[ri];
    const quietMs = nowMs - Date.parse(r.last);
    let alert: { kind: "first" | "reader" | "back" } | null = null;
    for (const e of evs) {
      if (e.t === "open") {
        // A reload from the same reader inside REOPEN_MS is the same open.
        if (!newReader && quietMs < REOPEN_MS) continue;
        const firstEver = l.opens.length === 0;
        const back = !newReader;
        l.opens.push({ at: now, r: ri });
        if (l.opens.length > K.opens) l.opens = l.opens.slice(-K.opens);
        r.beat = now;
        if (firstEver) alert = { kind: "first" };
        else if (newReader) alert = { kind: "reader" };
        else if (back && (!l.backAlertAt || nowMs - Date.parse(l.backAlertAt) >= RETURN_ALERT_MS)) {
          alert = { kind: "back" };
          l.backAlertAt = now;
        }
      } else if (e.t === "sec") {
        // Never more than the time that passed since this reader's last believed beacon, and BEAT_SECS a beacon.
        const said = Math.max(0, Math.min(Number(e.ms) || 0, BEAT_SECS * 1000)) / 1000;
        const passed = Math.max(0, (nowMs - Date.parse(r.beat)) / 1000 + 2);
        const add = Math.min(said, passed);
        if (add > 0) {
          l.secs = Math.round((l.secs + add) * 10) / 10;
          r.beat = now;
        }
      } else if (e.t === "reach" && typeof e.id === "string" && SECTION_IDS.includes(e.id) && !l.reached.includes(e.id)) {
        l.reached = SECTION_IDS.filter((x) => x === e.id || l.reached.includes(x));
      }
    }
    r.last = now;
    if (alert) {
      const title = pageCase(c, l.hideClient).title;
      const who = l.to.name;
      const head = alert.kind === "first" ? `${who} opened your case study` : alert.kind === "reader" ? `Someone new opened ${who}'s link` : `${who} is back on your case study`;
      const sub = alert.kind === "reader" ? `Likely forwarded · ${title}` : alert.kind === "back" ? `Opened ${l.opens.length} times · ${title}` : title;
      pushInbox(s, f.memberId, [{ id: `case:${l.id}:${l.opens.length}:${alert.kind}`, at: now, kind: "case", line: head, sub, href: "/?p=evidence", alert: "case-share" }]);
    }
    return { status: 200, body: { ok: true, counted: true } } as BeaconOut;
  });
  return fresh ? { ...out, cookie } : out;
}

export const caseShareInternals = { byToken, readerKey, pageCase, returnsOf };
