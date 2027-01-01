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
import { createHash, randomBytes, randomInt } from "crypto";
import { caseTalkFor, casesFor, loadSeed, loadState, memberByToken, nameOffAt, pulseCaseFor, tableInternals as T, type Member, type Seed, type State } from "../table";
import { upgradeUrl } from "../plan";
import { publicBase } from "../links";
import { pushInbox } from "../inbox";
import { caseDates, winParts, type WinParts } from "../wins/caseOf";
import { printer, whose, type Printer } from "../evidence/printed";
import { labelOut } from "../evidence/label";
import { outcomeAs } from "../evidence/scrub";
import { bigOf, caseIn, quoteOut, reviewOf, safeText, staysSent, usable } from "../evidence/store";
import { readPhoto } from "../picture";
import { photoPath } from "../pictureCore";
import { EvidenceProblem, SAME_ASK, withUnit, type EvidenceCase } from "../evidence/types";
import { hideInDrafts, renameInDrafts } from "../cases/hide";
import { sameClient, sameSure } from "../cases/same";
import { stampNow } from "../proof/stamp";
import { lookHomeOn } from "../visitors/env";
import { plainOf } from "../cases/read";
import {
  ASKS_KEPT,
  ASK_AGAIN_MS,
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
  SECTIONS,
  SECTION_IDS,
  SHORT_CHARS,
  SHORT_RE,
  ShareProblem,
  TOO_MANY_LINKS,
  TOO_MANY_TODAY,
  addressWords,
  companyWords,
  firstOf,
  initialsOf,
  isPageKey,
  slugWords,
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
const newShort = () => Array.from({ length: 12 }, () => SHORT_CHARS[randomInt(SHORT_CHARS.length)]).join("");
/** A short end no link has, across every member. */
function freeShort(s: State): string {
  const taken = new Set(Object.values(allOf(s)).flatMap((x) => x.map((y) => y.short)));
  let t = newShort();
  while (taken.has(t)) t = newShort();
  return t;
}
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
/** The page's address. A short one is named for the client while the page names it, and always ends in its random part. */
const urlOf = (l: ShareLink, origin?: string, client?: string) => `${base(origin)}/c/${l.short ? [addressWords(l.hideClient ? "" : client), l.short].filter(Boolean).join("-") : l.token}`;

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

export function linkView(l: ShareLink, origin?: string, client?: string, kit = false): LinkView {
  const ats = l.opens.map((o) => o.at).sort();
  return {
    id: l.id,
    url: urlOf(l, origin, client),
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
    ...(kit ? { parts: SECTIONS.filter((x) => l.parts?.[x.id]).map((x) => ({ id: x.id, secs: Math.round(l.parts![x.id]) })), askedAt: askOf(l) } : {}),
    ...(l.ownAt ? { ownAt: l.ownAt } : {}),
    ...(l.movedAt ? { resend: true as const } : {}),
  };
}
/** The newest tap on Talk the member hasn't marked done. */
const askOf = (l: ShareLink): string | null => {
  const at = l.asks?.length ? l.asks[l.asks.length - 1].at : null;
  return at && !(l.doneAt && l.doneAt >= at) ? at : null;
};
const clientOf = (s: State, memberId: string, l: Pick<ShareLink, "caseId" | "paper">): string | undefined => {
  const c = caseIn(s, memberId, l.caseId);
  return l.paper && !c?.clientNamed ? undefined : c?.clientName;
};
/** The case's client is hidden from now on (lib/cases/store.ts nameClient): this link too. An address that names them ends, and the buyer needs the new one. */
export function hideOne(s: State, l: ShareLink, client: string | undefined, wasNamed: boolean, nowMs: number): void {
  const showed = l.paper ? wasNamed && !l.hideClient : !l.hideClient;
  if (showed && l.short && slugWords(client ?? "")) {
    l.short = freeShort(s);
    l.movedAt = iso(nowMs);
  }
  if (!l.paper) l.hideClient = true;
}

/**
 * A new name for a client the member's links or public page already name, and nothing on file says whether it is the same company: they are
 * asked before anything is saved, so nobody hears from a buyer that a link ended. `said`: their answer.
 */
export function askSame(s: State, memberId: string, was: EvidenceCase, c: EvidenceCase, said: unknown, nameAlone = false): void {
  if (typeof said === "boolean" || !was.clientName || !c.clientName || was.clientName === c.clientName) return;
  if (sameSure(was, nameAlone ? { clientName: c.clientName } : c) !== null) return;
  const links = was.clientNamed && c.clientNamed && addressWords(was.clientName) ? mineIn(s, memberId).filter((l) => l.caseId === c.id && l.on && l.short && !l.hideClient).length : 0;
  const page = !!s.proof?.by[memberId]?.pages.some((p) => p.caseId === c.id && p.on && !p.held);
  if (links || page) throw new EvidenceProblem(SAME_ASK, 409, undefined, { was: was.clientName, now: c.clientName, links, page });
}
/** Whether the case is still about the same company: the member's answer, or what is on file. */
export const stillSame = (was: EvidenceCase, c: EvidenceCase, said: unknown, nameAlone = false): boolean => (typeof said === "boolean" ? said : sameClient(was, nameAlone ? { clientName: c.clientName } : c));

/**
 * `nameAlone`: only a name was given, and the website and record on the case are still the first client's, so they say nothing.
 * A named client was hidden, or has another name (lib/evidence/store.ts saveCase too). The same company spelled right: what was sent keeps working,
 * and a proposal in progress takes the spelling. Hidden, or another company: an address that named the old one ends, a proposal in progress loses
 * their name, and the color and logo go. A link from before the two-page look is hidden only when the client is: that one stays hidden.
 */
export function clientChanged(s: State, memberId: string, was: EvidenceCase, c: EvidenceCase, nowMs: number, nameAlone = false, said?: unknown): void {
  if (!was.clientNamed || !was.clientName || (c.clientNamed && was.clientName === c.clientName)) return;
  if (c.clientNamed && stillSame(was, c, said, nameAlone)) return renameInDrafts(s.proposals, memberId, c.id, was.clientName, c.clientName!);
  if (c.page) (delete c.page.brand, delete c.page.asked);
  for (const l of s.caseShare?.[memberId] ?? []) {
    if (l.caseId !== c.id) continue;
    if (l.paper || !c.clientNamed) hideOne(s, l, was.clientName, true, nowMs);
    // It stays as it was, but its address said the first client's name.
    else if (l.short && !l.hideClient) (l.short = freeShort(s)), (l.movedAt = iso(nowMs));
  }
  hideInDrafts(s.proposals, memberId, c.id, was);
}

/* ---------- the member's own ---------- */

export async function listLinks(token: string | null, caseId: unknown, o: { origin?: string } = {}, nowMs = Date.now()): Promise<ShareList> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  if (!shareOpen(s, me.id, nowMs)) return { canUse: false, plan: `${PRO_SHARE} ${PRO_SHARE_LINE}`, upgrade: upgradeUrl(base(o.origin), "case-share"), links: [] };
  const id = typeof caseId === "string" ? caseId : "";
  const links = mineIn(s, me.id).filter((l) => !id || l.caseId === id);
  return { canUse: true, links: [...links].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((l) => {
    const w = s.proof?.by[me.id]?.leads?.find((x) => x.linkId === l.id && !x.done);
    return { ...linkView(l, o.origin, clientOf(s, me.id, l), pulseCaseFor(s, me.id)), ...(w ? { wrote: { id: w.id, name: w.name, email: w.email, note: w.note } } : {}) };
  }) };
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
    if (list.length >= K.links) throw new ShareProblem(`Merlin holds ${K.links} links for you. Remove a link you turned off first.`);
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
    if (pulseCaseFor(s, me.id)) l.short = freeShort(s);
    if (casesFor(s, me.id)) l.paper = true;
    list.unshift(l);
    // Giving someone the page is a yes to it.
    c.approved ??= iso(nowMs);
    return linkView(l, o.origin, clientOf(s, me.id, l), pulseCaseFor(s, me.id));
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
      if (typeof a.hideClient === "boolean") {
        // The address already sent names the client: it ends here, and the buyer needs the new one.
        if (a.hideClient && !l.hideClient && l.short && slugWords(clientOf(s, me.id, l) ?? "")) {
          l.short = freeShort(s);
          l.movedAt = iso(nowMs);
        }
        l.hideClient = a.hideClient;
      }
      if (a.done === true) l.doneAt = iso(nowMs);
    }
    return linkView(l, o.origin, clientOf(s, me.id, l), pulseCaseFor(s, me.id));
  });
}

export async function removeLink(token: string | null, id: unknown): Promise<{ ok: true }> {
  return T.mutate((s, seed) => {
    const me = meOf(seed, s, token);
    const l = findMine(s, me.id, id);
    if (l.on) throw new ShareProblem("Turn the link off before you remove it.");
    allOf(s)[me.id] = mineIn(s, me.id).filter((x) => x !== l);
    return { ok: true as const };
  });
}

/** Home's Follow up now moves: links opened in the last MOVE_FRESH_MS and not dismissed since, newest first. */
export function movesIn(s: State, memberId: string, nowMs = Date.now(), me = ""): ShareMove[] {
  if (!shareOpen(s, memberId, nowMs)) return [];
  const out: ShareMove[] = [];
  for (const l of mineIn(s, memberId)) {
    if (!l.on || !l.opens.length) continue;
    const v = linkView(l, undefined, undefined, pulseCaseFor(s, memberId));
    const asked = !!v.askedAt && nowMs - Date.parse(v.askedAt) <= MOVE_FRESH_MS;
    if (!v.lastAt || (!asked && nowMs - Date.parse(v.lastAt) > MOVE_FRESH_MS)) continue;
    if (!asked && l.doneAt && l.doneAt >= v.lastAt) continue;
    // Whoever wrote has a line of their own on Home: the lead's card, or their deal's Reply.
    const replied = (id: string | undefined) => !!id && !!s.pipeline?.[memberId]?.entries.some((e) => e.id === id && e.stage === "replied");
    if (asked && s.proof?.by[memberId]?.leads?.some((x) => x.linkId === l.id && ((lookHomeOn() && !x.done) || replied(x.entry)))) continue;
    const c = caseIn(s, memberId, l.caseId);
    if (!c || !staysSent(c)) continue;
    out.push({ linkId: l.id, caseId: l.caseId, name: l.to.name, company: l.to.company ?? null, email: l.to.email ?? null, opens: v.opens, secs: v.secs, lastAt: v.lastAt, newReaders: v.newReaders, caseTitle: titleOut(c, l.hideClient, me), ...(asked ? { asked: true as const } : {}) });
  }
  return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt)).slice(0, MOVES_SHOWN);
}
export async function shareMoves(token: string | null, nowMs = Date.now()): Promise<{ moves: ShareMove[] }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  return { moves: movesIn(s, me.id, nowMs, me.name) };
}

/* ---------- the public page ---------- */

/**
 * The case as a prospect may read it: named unless the link hides the client, then the description and scrubbed words. `say`: its words
 * without whoever's name may not be printed (../evidence/printed.ts), asked each time the page opens.
 */
function pageCase(c0: EvidenceCase, hide: boolean, kit: boolean, say: Printer, me = ""): NonNullable<CasePage["case"]> {
  const c: EvidenceCase = { ...c0, clientNamed: !hide && !!c0.clientName };
  const t = (x: string) => say.t(safeText(c, x ?? "", me));
  const quote = quoteOut({ ...c, quote: say.quote }, me);
  const w = kit ? winParts(c) : null;
  return {
    title: t(c.title),
    client: c.clientNamed ? c.clientName! : labelOut(c),
    named: c.clientNamed,
    role: c.role,
    dates: caseDates(c),
    problem: t(c.answers.problem),
    did: t(w ? w.did : c.answers.did),
    numbers: c.outcomes.length ? "" : t(c.answers.numbers),
    outcomes: c.outcomes.flatMap((x) => plainOf(x) ?? []).map((x) => outcomeAs({ k: x.k, before: x.before, after: x.after, ...(x.unit ? { unit: x.unit } : {}) }, t)),
    took: t(c.took ?? ""),
    quote: quote ? { text: quote.text, by: quote.by } : null,
    workType: c.workType.slice(0, 4),
    ...(kit ? { kit: kitOf(c, t, w, quote?.by ?? "") } : {}),
  };
}
/** Its title as the page heads it, for the member's own lists and bell. */
const titleOut = (c: EvidenceCase, hide: boolean, me: string) => safeText(c.page && !c.clientNamed ? c : { ...c, clientNamed: !hide && !!c.clientName }, c.title, me);
/** What the new page adds (RN_PULSE_CASE). `c` already names or hides the client as the link says; `said` is who the quote is from, as it may be printed. */
function kitOf(c: EvidenceCase, t: (x: string) => string, w: WinParts | null, said: string): NonNullable<NonNullable<CasePage["case"]>["kit"]> {
  const big: { n: string; k: string; d?: string }[] = [
    ...(w ? w.big.map((b) => ({ n: b.n, k: t(b.k), ...(b.d ? { d: t(b.d) } : {}) })) : c.outcomes.flatMap((o) => plainOf(o) ?? []).map((o) => outcomeAs(o, t)).map((o) => ({ n: withUnit(o.before && o.after ? `${withUnit(o.before, o.unit)} to ${o.after}` : o.after || o.before, o.unit), k: o.k }))),
    ...bigOf(c).map((b) => ({ n: b.n, k: t(b.k) })),
  ].slice(0, 4);
  const r = reviewOf(c);
  const by = r ? said : "";
  return { big, words: w ? t(w.words) : big.length ? "" : t(c.answers.numbers), ...(w?.lead ? { lead: t(w.lead) } : {}), ...(w?.list.length ? { wins: w.list.map((x) => ({ what: t(x.what), detail: t(x.detail) })) } : {}), review: r ? { by, first: /^The /.test(by) ? "" : firstOf(by), on: r.on, again: r.again } : null };
}

/** The new page, for this link: while RN_PULSE_CASE is on for its member, and after it for a link made then, so a page already sent stays as it was. */
const kitFor = (s: State, f: { memberId: string; link: ShareLink } | null): boolean => !!f && (!!f.link.short || pulseCaseFor(s, f.memberId));

interface Found {
  memberId: string;
  link: ShareLink;
}
/** The link a page's address names: its token, or its short end (the words before it are only for reading). A short one works with the switch off too: it was sent. */
function byToken(s: State, token: string): Found | null {
  const short = SHORT_RE.exec(token)?.[1];
  for (const [memberId, list] of Object.entries(s.caseShare ?? {})) {
    const link = list.find((l) => l.token === token || (!!short && l.short === short));
    if (link) return { memberId, link };
  }
  return null;
}
export const ownerOf = (seed: Seed, s: State, id: string): Member | null => seed.members.find((m) => m.id === id) ?? s.members.find((m) => m.id === id) ?? null;
/** The link is live: on, the owner's account open and on Pro, the case still in their bank and ready. A blank left in it since never closes it. */
function liveCase(seed: Seed, s: State, f: Found | null, nowMs: number): EvidenceCase | null {
  if (!f || !f.link.on) return null;
  if (s.closures?.[f.memberId] || !ownerOf(seed, s, f.memberId)) return null;
  if (!shareOpen(s, f.memberId, nowMs)) return null;
  const c = caseIn(s, f.memberId, f.link.caseId);
  return c && staysSent(c) ? c : null;
}

export async function casePage(token: unknown, nowMs = Date.now()): Promise<CasePage> {
  if (!isPageKey(token)) return { status: "off" };
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const f = byToken(s, token);
  const c = liveCase(seed, s, f, nowMs);
  if (!f || !c) return { status: "off" };
  const kit = kitFor(s, f);
  const from = fromOf(s, ownerOf(seed, s, f.memberId)!);
  const pic = s.profiles[f.memberId]?.picture;
  if (f.link.paper) {
    const { bookingOf, paperFor } = await import("../cases/store");
    const m = ownerOf(seed, s, f.memberId)!;
    const paper = paperFor(seed, s, m, c, f.link.hideClient, pic?.kind === "photo" ? `/api/c/photo/${encodeURIComponent(token)}?v=${encodeURIComponent(pic.v)}` : "");
    const book = bookingOf(s, f.memberId);
    const form = caseTalkFor(s, f.memberId) ? { book, stamp: stampNow(nowMs) } : undefined;
    return { status: "ok", from, paper, ...(form ? { form } : {}), talk: book || (paper.me.email ? `mailto:${encodeURIComponent(paper.me.email).replace("%40", "@")}?subject=${encodeURIComponent(`Your work at ${paper.client.replace(/^A(?=n? )/, "a")}`)}` : "") };
  }
  return {
    status: "ok",
    case: pageCase(c, f.link.hideClient, kit, printer(seed, s, c), whose(seed, s, c)),
    from: { ...from, ...(kit && pic?.kind === "photo" ? { photo: `/api/c/photo/${encodeURIComponent(token)}?v=${encodeURIComponent(pic.v)}` } : {}) },
  };
}
function fromOf(s: State, m: Member): NonNullable<CasePage["from"]> {
  const p = s.profiles[m.id] ?? {};
  const name = line(p.displayName || m.name, 60);
  return { name, title: line(p.title || m.title || "", 80), first: name.split(/\s+/)[0] ?? name, initials: initialsOf(name) };
}

/** The page as a buyer would read it, for the member's own eye before there is a link (RN_PULSE_CASE). */
export async function pagePreview(token: string | null, a: { caseId?: unknown; hideClient?: unknown }, o: { origin?: string } = {}, nowMs = Date.now()): Promise<CasePage> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = meOf(seed, s, token);
  gate(s, me.id, nowMs, o.origin);
  const c = typeof a.caseId === "string" ? caseIn(s, me.id, a.caseId) : null;
  if (!c) throw new ShareProblem("That case study isn't in your Evidence Bank.", 404);
  const pic = s.profiles[me.id]?.picture;
  return { status: "ok", case: pageCase(c, a.hideClient === true, true, printer(seed, s, c), whose(seed, s, c)), from: { ...fromOf(s, me), ...(pic?.kind === "photo" ? { photo: photoPath(T.pubId(me.id), pic.v) } : {}) } };
}

/** The sender's headshot on a page that is on, or null: no link, turned off, no headshot. Only the link opens it. */
export async function pagePhoto(token: unknown, nowMs = Date.now()): Promise<Buffer | null> {
  if (!isPageKey(token)) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const f = byToken(s, token);
  if (!f || !kitFor(s, f) || !liveCase(seed, s, f, nowMs) || s.profiles[f.memberId]?.picture?.kind !== "photo") return null;
  return readPhoto(f.memberId);
}

/* ---------- what the page saw ---------- */

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|skype|headless/i;
/** More that reads a page with nobody at it (RN_PULSE_CASE): mail scanners, scripts, and browsers a program drives. */
const MACHINE = /scan|proofpoint|mimecast|barracuda|safelinks|monitor|lighthouse|pingdom|python|curl|wget|axios|node|okhttp|java\/|go-http|libwww|phantom|puppeteer|playwright|selenium|prerender/i;
export const READER_COOKIE = "rn_cv";
/** Set in the browser a member opened their own page in while signed in, so it never counts there signed out either. */
export const OWN_COOKIE = "rn_cvo";
const ownKey = (memberId: string) => createHash("sha256").update(`case-share-own:${memberId}`).digest("base64url").slice(0, 16);
const readerKey = (cookie: string) => createHash("sha256").update(`case-share:${cookie}`).digest("base64url").slice(0, 16);

export interface BeaconIn {
  token: unknown;
  events: unknown;
  cookie: string | null;
  ua: string;
  memberToken: string | null;
  /** OWN_COOKIE as sent. */
  own?: string | null;
}
export interface BeaconOut {
  status: number;
  body: Record<string, unknown>;
  cookie?: string;
  /** OWN_COOKIE to set: the member's own browser. */
  own?: string;
}

/**
 * One beacon from a public page: { t: "open" } once a page load, { t: "sec", ms } for the seconds it
 * was on screen, { t: "reach", id } for a section reached. Only a live link counts. The member's
 * own visits (signed in as the link's owner) and link-preview robots are never counted. The first
 * open, a new reader and a reader back after a while each become a line in the member's bell.
 * On the new page (kitFor) two more: { t: "part", id, ms } for the seconds a part was in front of the reader (never more in all
 * than the seconds believed), and { t: "talk" } when they tap Talk to <member>.
 */
export async function recordBeacon(b: BeaconIn, nowMs = Date.now()): Promise<BeaconOut> {
  const kit = isPageKey(b.token) && ((s) => kitFor(s, byToken(s, String(b.token))))(await loadState());
  if (!isPageKey(b.token) || (!kit && !isShareToken(b.token))) return { status: 404, body: { error: "That link isn't shared." } };
  const evs = (Array.isArray(b.events) ? b.events : []).slice(0, 20).filter((e): e is Record<string, unknown> => !!e && typeof e === "object");
  if (!evs.length) return { status: 400, body: { error: "Nothing to record." } };
  if (BOT.test(b.ua) || (kit && (!b.ua.trim() || MACHINE.test(b.ua)))) return { status: 200, body: { ok: true, counted: false } };
  const fresh = !b.cookie || !/^[A-Za-z0-9_-]{43}$/.test(b.cookie);
  const cookie = fresh ? randomBytes(32).toString("base64url") : b.cookie!;
  const key = readerKey(cookie);
  const token = b.token;
  const out = await T.mutate((s, seed) => {
    const f = byToken(s, token);
    const c = liveCase(seed, s, f, nowMs);
    if (!f || !c) return { status: 410, body: { error: "This page is no longer shared." } } as BeaconOut;
    const me = b.memberToken ? memberByToken(seed, b.memberToken, s) : null;
    if ((me?.id === f.memberId || (kit && b.own === ownKey(f.memberId))) && evs.some((e) => e.t === "open")) f.link.ownAt = iso(nowMs);
    if (me?.id === f.memberId) return { status: 200, body: { ok: true, counted: false, own: true }, ...(kit ? { own: ownKey(f.memberId) } : {}) } as BeaconOut;
    if (kit && b.own === ownKey(f.memberId)) return { status: 200, body: { ok: true, counted: false, own: true } } as BeaconOut;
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
    let alert: { kind: "first" | "reader" | "back" | "talk" } | null = null;
    let believed = 0;
    for (const e of evs) {
      if (e.t === "open") {
        // A reload from the same reader inside REOPEN_MS is the same open.
        if (!newReader && quietMs < REOPEN_MS) continue;
        const firstEver = l.opens.length === 0;
        const back = !newReader;
        l.opens.push({ at: now, r: ri });
        // Read at the new address: the buyer has it.
        delete l.movedAt;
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
          believed += add;
        }
      } else if (e.t === "reach" && typeof e.id === "string" && SECTION_IDS.includes(e.id) && !l.reached.includes(e.id)) {
        l.reached = SECTION_IDS.filter((x) => x === e.id || l.reached.includes(x));
      } else if (kit && e.t === "talk") {
        const last = l.asks?.filter((x) => x.r === ri).pop();
        if (last && nowMs - Date.parse(last.at) < ASK_AGAIN_MS) continue;
        l.asks = [...(l.asks ?? []), { at: now, r: ri }].slice(-ASKS_KEPT);
        alert = { kind: "talk" };
      }
    }
    if (kit && believed > 0) {
      const said = evs.filter((e) => e.t === "part" && typeof e.id === "string" && SECTION_IDS.includes(e.id)).map((e) => ({ id: e.id as string, s: Math.max(0, Math.min(Number(e.ms) || 0, BEAT_SECS * 1000)) / 1000 }));
      const all = said.reduce((n, x) => n + x.s, 0);
      const cut = all > believed ? believed / all : 1;
      if (all > 0) {
        const parts = { ...(l.parts ?? {}) };
        for (const x of said) parts[x.id] = Math.round(((parts[x.id] ?? 0) + x.s * cut) * 10) / 10;
        l.parts = parts;
      }
    }
    r.last = now;
    if (alert) {
      const title = titleOut(c, l.hideClient, whose(seed, s, c));
      const who = l.to.name;
      const head = alert.kind === "talk" ? `${who} wants to talk` : alert.kind === "first" ? `${who} opened your case study` : alert.kind === "reader" ? `Someone new opened ${who}'s link` : `${who} is back on your case study`;
      const sub = alert.kind === "reader" ? `Likely forwarded · ${title}` : alert.kind === "back" ? `Opened ${l.opens.length} times · ${title}` : title;
      pushInbox(s, f.memberId, [{ id: `case:${l.id}:${alert.kind === "talk" ? l.asks!.length : l.opens.length}:${alert.kind}`, at: now, kind: "case", line: head, sub, href: "/?p=evidence", alert: "case-share" }]);
    }
    return { status: 200, body: { ok: true, counted: true } } as BeaconOut;
  });
  return fresh ? { ...out, cookie } : out;
}

/**
 * The form behind "Talk to <first name>" on a private link (RN_CASE_TALK): a lead like one from a public page (lib/proof/leads.ts), tied to
 * the link. "own": the member trying their own link. Nothing is kept of it, and no deal moves.
 */
export async function takeTalk(b: { token: unknown; sent: import("../proof/leads").Sent; memberToken: string | null; own?: string | null }, many: () => boolean, crowd: (member: string) => boolean, nowMs = Date.now()): Promise<import("../proof/leads").Took | { is: "own" }> {
  if (!isPageKey(b.token)) return { is: "gone" };
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const f = byToken(s, b.token);
  if (!f?.link.paper || !liveCase(seed, s, f, nowMs) || !caseTalkFor(s, f.memberId)) return { is: "gone" };
  if ((b.memberToken ? memberByToken(seed, b.memberToken, s)?.id : "") === f.memberId || b.own === ownKey(f.memberId)) return { is: "own" };
  const { keep } = await import("../proof/leads");
  const m = ownerOf(seed, s, f.memberId)!;
  return keep(s, { m, caseId: f.link.caseId, linkId: f.link.id, ...(f.link.to.company ? { company: f.link.to.company } : {}) }, b.sent, nowMs, many, () => crowd(f.memberId));
}

export const caseShareInternals = { byToken, readerKey, pageCase, returnsOf };
