/**
 * Find who I know (RN_FINDWHO=1), on Warm Paths, for the signed-in member only: one button that looks through the member's own
 * Google account, shows who is there, and keeps only the people they tick.
 *
 *  - What a look finds stays in State.network look until Keep (lib/google/find.ts). It is counted, matched and named nowhere
 *    but here, on the member's own page: never to another member, an admin, the assistant tools, an email or a log.
 *  - Google is asked for nothing it is not asked for today. The look is the same read as Connect Google's (lib/google syncMember).
 *  - An address never reaches the page: a person is a hash of the member's own (findId).
 *  - Someone the member blocked, or set aside as not a relationship, is not listed.
 */
import { ActionError, tableInternals as T, type State } from "../table";
import { companiesReady, dropLook, isSyncing, keepFound, keepOneFound, lookDidFail, lookRunning, mergedLoose, poolOf, selfTest, startLook } from "../google";
import { googleConfigured } from "../google/config";
import { FIND_MAX, LOOK_DAYS, findId, findWhoOn, type NetLook } from "../google/find";
import { WARMTH_RANK, warmthFor, type LoosePerson, type MemberNetwork, type NetPerson } from "../google/types";
import { domainName } from "../google/judge";
import { gmailTester } from "../google/config";
import { isOpen } from "../pipeline";
import { who } from "./index";
import { hiringAt } from "./ways";
import type { Contact } from "./find";
import { breath, cardOf, cxOf, hopOf, placesOf, whoOf, memOf, type Cx, type Place } from "./warm2";
import { FW_BEFORE_DAYS, FW_PAGE, howOf, pageSize, tickOf, wayLine, type FwAll, type FwNow, type FwNumbers, type FwPeople, type FwPick, type FwResults, type FwRow, type FwState, type FwTab, type FwWay, type FwWays, type Touches } from "./findwhoCore";
import { plural, type W2Card } from "./warm2Core";

const DAY = 86_400_000;
const OFF = { on: false } as const;
type Off = typeof OFF;
const NOT_ON = "That isn't on for Merlin yet.";
const SIGNED_OUT = "You're signed out. Sign in again.";

const netOf = (s: State, id: string): MemberNetwork | undefined => (s as State & { network?: Record<string, MemberNetwork> }).network?.[id];
const lookOf = (n: MemberNetwork | undefined, nowMs: number): NetLook | null => (n?.look && nowMs - Date.parse(n.look.at) <= LOOK_DAYS * DAY ? n.look : null);
const page = (raw: number) => (Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0);

/** GET /api/paths?w2=fw. Light: the page asks again every few seconds while a look runs. */
export async function fwState(token: string | null, nowMs = Date.now()): Promise<FwState | Off | null> {
  if (!findWhoOn()) return OFF;
  const w = await who(token);
  if (!w) return null;
  const n = netOf(w.s, w.m.id);
  const parts = lookRunning(w.m.id);
  const google = n?.google ? (n.google.status === "reconnect" ? "signedOut" : "connected") : googleConfigured() ? "can" : "no";
  const kept = !!n?.google && !!(n.cal || n.con);
  return {
    on: true,
    phase: parts && isSyncing(w.m.id) ? "looking" : lookOf(n, nowMs) ? "results" : kept ? "after" : "start",
    google,
    failed: google === "connected" && lookDidFail(w.m.id),
    parts: parts ?? [],
    mail: !!n?.gmail && n.gmail.status !== "reconnect" && !!n.gmail.syncedAt && gmailTester(w.m.email, n.google?.email),
  };
}

const reach = (places: Place[]) => places.filter((p) => p.zone === "go" || p.zone === "keep");
/** Everyone the member knows at a company on Merlin (the rule Home and My Network count by), once each, without who they blocked: the People tab's list, and the number said everywhere on the page. */
function knownOf(cx: Cx): { id: string; c: Contact }[] {
  const seen = new Set<string>();
  const all: { id: string; c: Contact }[] = [];
  for (const c of cx.people.byId.values()) {
    if (!(c.companyId || c.member) || !(c.src.some((x) => x !== "messages") || c.msgBoth)) continue;
    const id = cx.people.idOf.get(c.key)!;
    const mem = memOf(cx, c);
    if (seen.has(id) || (mem && cx.blockedByMe(mem))) continue;
    seen.add(id);
    all.push({ id, c });
  }
  return all;
}
const numbersOf = (cx: Cx, places: Place[]): FwNumbers => ({ people: knownOf(cx).length, cos: reach(places).length, hiring: places.filter((p) => p.zone === "go" && p.x.openRole).length });
/** The companies to go after now first, then the ones to keep warm: the order Warm Paths has. */
const inOrder = (places: Place[]) => [...places.filter((p) => p.zone === "go"), ...places.filter((p) => p.zone === "keep")];

/** GET /api/paths?w2=fwnow. */
export async function fwNow(token: string | null, nowMs = Date.now()): Promise<FwNow | Off | null> {
  if (!findWhoOn()) return OFF;
  const cx = await cxOf(token, nowMs);
  if (!cx) return null;
  const places = await placesOf(cx);
  const b = netOf(cx.s, cx.m.id)?.find?.before;
  const now = numbersOf(cx, places);
  const before = b && nowMs - Date.parse(b.at) < FW_BEFORE_DAYS * DAY && (b.people !== now.people || b.cos !== now.cos || b.hiring !== now.hiring) ? { people: b.people, cos: b.cos, hiring: b.hiring } : null;
  // The main button writes to someone the member can write to now: never to one who has a note already.
  let top: W2Card | null = null;
  for (const p of inOrder(places).slice(0, FW_PAGE)) {
    const card = cardOf(cx, p);
    if (!card.way || card.way.asked || !card.co.name) continue;
    top = card;
    break;
  }
  return { on: true, now, before, fits: cx.fits.size, top };
}

/** How the member's own sources know a contact. An email is said only where Gmail itself showed one. */
function touchOf(cx: Cx, c: Contact): { t: Touches; src: "google" | "linkedin" | "csv" | "other" } {
  const n = netOf(cx.s, cx.m.id);
  const p = n && c.key.startsWith("g:") ? poolOf(n).get(c.key.slice(2)) : undefined;
  return {
    t: { met: c.meetings ?? 0, last: c.lastMet ?? null, next: p?.next ?? null, emailed: !!p && mailed(p), saved: !!p?.saved },
    src: c.src.includes("google") ? "google" : c.src.includes("linkedin") ? "linkedin" : c.src.includes("csv") ? "csv" : "other",
  };
}
const mailed = (p: NetPerson) => p.src.includes("gmail") && ((p.emails ?? 0) > 0 || (p.sent ?? 0) > 0 || !!p.both);

function wayRow(cx: Cx, pl: Place, nowMs: number): FwWay {
  const card = cardOf(cx, pl);
  if (!card.way || !card.co.name) return { ...card, line: "Open this company to see who" };
  const at = pl.own.find((x) => x.w.id === card.way!.route);
  const c = at?.w.contact ? (cx.f.contacts.get(at.w.contact) ?? null) : null;
  const { t, src } = c ? touchOf(cx, c) : { t: null, src: "other" as const };
  return { ...card, line: wayLine({ name: card.way.who.name, title: card.way.who.title, there: card.way.there }, t, src, nowMs) };
}

/** GET /api/paths?w2=fwways&from=. Every company the member can get into, one page of it. */
export async function fwWays(token: string | null, fromRaw: number, nowMs = Date.now()): Promise<FwWays | Off | null> {
  if (!findWhoOn()) return OFF;
  const cx = await cxOf(token, nowMs);
  if (!cx) return null;
  const from = page(fromRaw);
  const all = inOrder(await placesOf(cx));
  const next = breath();
  const rows: FwWay[] = [];
  for (const p of all.slice(from, from + pageSize(from))) {
    rows.push(wayRow(cx, p, nowMs));
    await next();
  }
  return { on: true, n: all.length, from, rows };
}

/** GET /api/paths?w2=fwpeople&from=. The people the ways in are picked from, whoever opens the most first. */
export async function fwPeople(token: string | null, fromRaw: number, nowMs = Date.now()): Promise<FwPeople | Off | null> {
  if (!findWhoOn()) return OFF;
  const cx = await cxOf(token, nowMs);
  if (!cx) return null;
  const from = page(fromRaw);
  const opens = new Map<string, number>();
  for (const x of cx.cos) if (x.visible) for (const k of new Set(x.ways.map((w) => w.contact))) if (k) opens.set(k, (opens.get(k) ?? 0) + 1);
  const g = T.graph(cx.seed, cx.s);
  const next = breath();
  const all = knownOf(cx).map((x) => ({ ...x, k: opens.get(x.c.key) ?? 0 }));
  await next();
  all.sort((a, b) => b.k - a.k || (b.c.lastMet ?? "").localeCompare(a.c.lastMet ?? "") || a.c.name.localeCompare(b.c.name));
  const rows: FwPeople["rows"] = [];
  for (const { id, c } of all.slice(from, from + pageSize(from))) {
    const w = whoOf(cx, id, c, memOf(cx, c));
    if (!w) continue;
    rows.push({ id, member: w.member, name: w.name, title: w.title, co: c.companyId && cx.f.me.visible(c.companyId) ? (g.companies.get(c.companyId)?.name ?? null) : null, proof: w.proof });
    await next();
  }
  return { on: true, n: all.length, from, rows };
}

/* ---------- what a look found ---------- */

interface Found {
  at: string;
  best: FwRow[];
  rest: FwRow[];
  allFit: boolean;
  /** In the look and not on the page (blocked by the member): never kept with the rest. */
  hide: string[];
}
const memo = new WeakMap<State, Map<string, Promise<Found | null>>>();

/** The look's people as rows: each once, at the company that matters most. */
function foundOf(cx: Cx, nowMs: number): Promise<Found | null> {
  const per = memo.get(cx.s) ?? new Map<string, Promise<Found | null>>();
  memo.set(cx.s, per);
  const k = `${cx.m.id}:${new Date(nowMs).toISOString().slice(0, 10)}`;
  const had = per.get(k);
  if (had) return had;
  const run = build(cx, nowMs);
  per.set(k, run);
  run.catch(() => per.delete(k));
  return run;
}

/** Why someone matters, the strongest reason first. */
const RANK = { pipeline: 0, hiring: 1, client: 2, hires: 3, fits: 4, merlin: 5 } as const;

async function build(cx: Cx, nowMs: number): Promise<Found | null> {
  const n = netOf(cx.s, cx.m.id);
  const look = lookOf(n, nowMs);
  if (!n || !look) return null;
  const { seed, s, m } = cx;
  // The look as a network of its own: what an ordinary read of it would show, and nothing the member kept before.
  const { cal: _c, con: _o, gm: _g, claude: _a, look: _l, waiting: _w, ...rest } = n; // eslint-disable-line @typescript-eslint/no-unused-vars
  const only: MemberNetwork = { ...rest, ...(look.cal ? { cal: look.cal } : {}), ...(look.con ? { con: look.con } : {}), ...(look.gm ? { gm: look.gm } : {}) };
  const cos = await companiesReady(seed, s, only, nowMs, m);
  const next = breath();
  const self = selfTest(m, n);
  const hidden = new Set(n.notPeople ?? []);
  const pool = poolOf(only);
  const mine = poolOf({ ...(n.cal ? { cal: n.cal } : {}), ...(n.con ? { con: n.con } : {}), ...(n.gm ? { gm: n.gm } : {}) });
  const out = new Set(n.find?.out ?? []);
  const deals = new Set((s.pipeline?.[m.id]?.entries ?? []).filter((e) => isOpen(e.stage)).map((e) => e.companyId));
  const hiring = hiringAt(seed, s, m, cos.map((c) => c.internal), nowMs);
  await next();
  const byEmail = new Map(T.memberIndex(seed, s).all.filter((x) => x.email).map((x) => [x.email.trim().toLowerCase(), x.id]));
  const memberOf = (p: NetPerson) => byEmail.get((p.email ?? "").toLowerCase()) ?? null;

  type Got = { row: FwRow; rank: number; warm: number; last: string; fit: boolean };
  const got = new Map<string, Got>();
  const hide = new Set<string>();
  const put = (p: NetPerson, name: string | null, title: string | null, co: FwRow["co"], reason: keyof typeof RANK | null, say: string, short = say) => {
    const member = memberOf(p);
    if (self({ email: p.email, name, key: p.key }) || hidden.has(p.key)) return;
    if (member && cx.blockedByMe(member)) return void hide.add(findId(m.id, p.key));
    // Someone who keeps out of other members' view is only what the member's own Google says.
    const on = !!member && cx.reach(member);
    const why = reason ?? (on ? "merlin" : null);
    const id = findId(m.id, p.key);
    const rank = why ? RANK[why] : 9;
    const was = got.get(p.key);
    if (was && was.rank <= rank) return;
    const shown = name || p.name || p.email || null;
    if (!shown) return;
    const t: Touches = { met: p.meetings ?? 0, last: p.last ?? null, next: p.next ?? null, emailed: mailed(p), saved: !!p.saved };
    got.set(p.key, {
      row: {
        id,
        name: shown,
        first: shown.includes("@") ? "this person" : T.firstName(shown),
        title,
        co,
        how: howOf(t, nowMs),
        why: why ? { say: reason ? say : "On Merlin", short: reason ? short : "On Merlin", tone: why === "pipeline" || why === "merlin" ? "b" : "g" } : null,
        // Best matches come ticked, and so does anyone kept before. Who was left out once stays out until ticked again.
        tick: !out.has(id) && (!!why || mine.has(p.key)),
        met: t.met,
        last: t.last,
        firstMet: p.first ?? null,
        saved: t.saved,
        mail: t.emailed,
      },
      rank,
      warm: WARMTH_RANK[warmthFor(p, nowMs)],
      last: p.last ?? "",
      fit: !!reason,
    });
  };
  for (const c of cos) {
    const h = hiring.get(c.internal);
    const fn = h?.openRole ? (/^Open (.+) role$/.exec(h.openRole)?.[1] ?? "fractional") : null;
    // Someone selling to the member, a recruiter, an investor: never a match by the company alone.
    const away = !!c.set;
    const reason: keyof typeof RANK | null = deals.has(c.internal) ? "pipeline" : away ? null : fn ? "hiring" : c.client ? "client" : h?.hired ? "hires" : cx.fits.has(c.internal) ? "fits" : null;
    const say = reason === "pipeline" ? "In your pipeline" : reason === "hiring" ? (fn === "fractional" ? "Hiring a fractional" : `Hiring a fractional ${fn} leader`) : reason === "client" ? "Your client" : reason === "hires" ? "Hires fractionals" : "Fits your ideal client";
    for (const v of c.people) {
      const p = pool.get(v.key);
      if (!p) continue;
      // On Free too: knowing someone there opens a company (lib/paths/opens.ts), so it is named here, for this member only.
      put(p, v.name, v.title, { id: c.id, name: c.name, site: c.site }, reason, say, reason === "hiring" ? "Hiring now" : say);
    }
    await next();
  }
  // People at no company on file, and the ones whose name is a fractional's: they are only kept when ticked, like anyone.
  const away: LoosePerson[] = [...mergedLoose(only, true), ...[look.cal, look.con, look.gm].flatMap((x) => x?.sameName ?? [])];
  for (const p of away) {
    const name = p.org ?? domainName(p.domain) ?? null;
    if (!got.has(p.key)) put(p, p.name ?? null, p.title ?? null, name ? { id: "", name, site: p.domain ?? null } : null, null, "");
  }
  await next();
  const all = [...got.values()].sort((a, b) => a.rank - b.rank || a.warm - b.warm || b.last.localeCompare(a.last) || a.row.name.localeCompare(b.row.name));
  const best = all.filter((x) => x.rank < 9);
  return { at: look.at, best: best.map((x) => x.row), rest: all.filter((x) => x.rank >= 9).map((x) => x.row), allFit: best.every((x) => x.fit), hide: [...hide] };
}

/** GET /api/paths?w2=fwfound&k=best|rest&from=. */
export async function fwFound(token: string | null, k: string, fromRaw: number, nowMs = Date.now()): Promise<FwResults | Off | { none: true } | null> {
  if (!findWhoOn()) return OFF;
  const cx = await cxOf(token, nowMs);
  if (!cx) return null;
  const f = await foundOf(cx, nowMs);
  if (!f) return { none: true };
  const tab: FwTab = k === "rest" ? "rest" : "best";
  const from = page(fromRaw);
  const say = (l: FwRow[]) => ({ n: l.length, ticked: l.filter((x) => x.tick).length });
  return { on: true, at: f.at, best: say(f.best), rest: say(f.rest), allFit: f.allFit, tab, from, rows: f[tab].slice(from, from + pageSize(from)) };
}

/* ---------- the buttons ---------- */

export async function fwLook(token: string | null): Promise<void> {
  await startLook(token);
}
export async function fwNot(token: string | null): Promise<void> {
  await dropLook(token);
}

const all3 = (x: unknown): FwAll => (x === "all" || x === "none" ? x : "std");
const GONE = "This list has changed. Reload the page and check it once more.";

/** Keep the people ticked. The rest are remembered as hashes, so they don't come back by themselves. */
export async function fwKeep(token: string | null, q: { at?: unknown; best?: unknown; rest?: unknown; flip?: unknown }, nowMs = Date.now()): Promise<{ kept: number; message: string }> {
  if (!findWhoOn()) throw new ActionError(NOT_ON);
  const cx = await cxOf(token, nowMs);
  if (!cx) throw new ActionError(SIGNED_OUT);
  const f = await foundOf(cx, nowMs);
  if (!f || f.at !== q.at) throw new ActionError(GONE);
  const pick: FwPick = { best: all3(q.best), rest: all3(q.rest), flip: Array.isArray(q.flip) ? q.flip.filter((x): x is string => typeof x === "string").slice(0, FIND_MAX) : [] };
  const flip = new Set(pick.flip);
  const on = (r: FwRow, a: FwAll) => tickOf(r.tick, a, flip.has(r.id));
  const kept = new Set([...f.best.filter((r) => on(r, pick.best)), ...f.rest.filter((r) => on(r, pick.rest))].map((r) => r.id));
  const was = netOf(cx.s, cx.m.id)?.find;
  // Left out: unticked by the member, or left out before. Passed over: under Everyone else and never touched.
  const left = [...f.best.filter((r) => !kept.has(r.id)), ...f.rest.filter((r) => !kept.has(r.id) && (r.tick || flip.has(r.id) || pick.rest === "none"))].map((r) => r.id);
  const out = [...new Set([...(was?.out ?? []).filter((x) => !kept.has(x)), ...left])];
  const outs = new Set(out);
  const skip = [...new Set([...(was?.skip ?? []).filter((x) => !kept.has(x) && !outs.has(x)), ...[...f.rest.map((r) => r.id), ...f.hide].filter((x) => !kept.has(x) && !outs.has(x))])];
  // Someone kept by themself a moment ago was no part of "before": the numbers are the ones the page had when the look came in.
  const { at: _at, ...before } = netOf(cx.s, cx.m.id)?.look?.before ?? { at: "", ...numbersOf(cx, await placesOf(cx)) }; // eslint-disable-line @typescript-eslint/no-unused-vars
  await keepFound(cx.m.id, f.at, out, skip, { at: new Date(nowMs).toISOString(), ...before });
  return { kept: kept.size, message: kept.size ? `Kept ${plural(kept.size, "person", "people")}.` : "Nobody was kept." };
}

/** Keep one person now, to write to them. The answer is where they are on Warm Paths: their page, and their company. */
export async function fwOne(token: string | null, q: { at?: unknown; id?: unknown }, nowMs = Date.now()): Promise<{ person: string | null; co: string | null }> {
  if (!findWhoOn()) throw new ActionError(NOT_ON);
  const cx = await cxOf(token, nowMs);
  if (!cx) throw new ActionError(SIGNED_OUT);
  const f = await foundOf(cx, nowMs);
  const row = f && [...f.best, ...f.rest].find((r) => r.id === q.id);
  if (!f || !row || f.at !== q.at) throw new ActionError(GONE);
  await keepOneFound(cx.m.id, f.at, row.id, { at: new Date(nowMs).toISOString(), ...numbersOf(cx, await placesOf(cx)) });
  const after = await cxOf(token, Date.now());
  const c = after && [...after.f.contacts.values()].find((x) => x.key.startsWith("g:") && findId(after.m.id, x.key.slice(2)) === row.id);
  return { person: c && after ? (after.people.idOf.get(c.key) ?? hopOf(after.m.id, `c:${c.key}`)) : null, co: row.co?.id || null };
}
