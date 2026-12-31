/**
 * How a look at a company's page changes its history (lib/past): what is new begins, what is gone ends, and nothing else moves.
 * Pure: the store (lib/past/store.ts) hands a company's facts in and writes down the ones that changed.
 */
import { createHash } from "node:crypto";
import { evergreenTitle } from "../openings";
import { readPosting, type RawRole } from "../read/careers";
import { anySpelled, linkSpells, plainLink, plainTitle, sharedParts } from "./plain";
import { jobWords, softwareIn } from "./read";
import { PAST_DAY as DAY, PAST_FACTS_MAX, PAST_GONE_MS, PAST_JOBS_MAX, PAST_KEEP_MONTHS, PAST_REPOST_DAYS, type Look, type PastEnd, type PastFact, type PastKind, type PastLook, type SeatSeen } from "./types";

/** One company's history as it is read from its file. */
export interface CoPast {
  facts: Map<string, PastFact>;
  looks: Partial<Record<PastKind, PastLook>>;
}
export const noPast = (): CoPast => ({ facts: new Map(), looks: {} });

const mark = (x: string) => createHash("sha256").update(x).digest("base64url").slice(0, 9);
const flat = (t: string) => t.replace(/\s+/g, " ").trim();
const low = (t: string) => flat(t).toLowerCase();
const dayOf = (iso: string) => iso.slice(0, 10);
const daysApart = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DAY;

const after = (first: string, last: string | undefined) => (last && last > first ? last : first);

/** Marks what changed, so only that is written. */
class Turn {
  changed = new Set<string>();
  constructor(
    public c: CoPast,
    public at: string,
  ) {}
  put(id: string, f: PastFact): void {
    this.c.facts.set(id, withinEdge(f, edgeOf(Date.parse(this.at))));
    this.changed.add(id);
  }
  /** A new fact under a mark of its own: one that was here before and ended keeps its own line. */
  begin(id: string, f: PastFact): void {
    let k = id;
    for (let n = 2; this.c.facts.has(k); n++) k = `${id}.${n}`;
    this.put(k, f);
  }
  end(id: string, f: PastFact, y: PastEnd, last: string | undefined): void {
    const { m: _m, ...rest } = f; // eslint-disable-line @typescript-eslint/no-unused-vars
    this.put(id, { ...rest, l: f.l ?? after(f.f, last), e: dayOf(this.at), y });
  }
  open(k: PastKind): [string, PastFact][] {
    return [...this.c.facts].filter(([, f]) => f.k === k && !f.e);
  }
  /** Not on the page this time: gone at the second look that says so, 12 hours or more after the first. */
  missed(id: string, f: PastFact, last: string | undefined): void {
    if (!f.m) this.put(id, { ...f, m: this.at, l: after(f.f, last) });
    else if (Date.parse(this.at) - Date.parse(f.m) >= PAST_GONE_MS) this.end(id, f, "gone", last);
  }
  seen(id: string, f: PastFact): PastFact {
    if (!f.m) return f;
    const { m: _m, l: _l, ...rest } = f; // eslint-disable-line @typescript-eslint/no-unused-vars
    this.put(id, rest);
    return rest;
  }
}

/** What a look changed: the marks of the facts to write. The look itself is always written. */
export function noteLook(c: CoPast, x: Look): Set<string> {
  // A look older than the last one is a call that was sent twice, or came late: it says nothing new.
  const kinds: PastKind[] = x.k === "home" ? ["menu", "soft"] : [x.k];
  if (x.k !== "event" && kinds.some((k) => c.looks[k] && c.looks[k]!.at >= x.day)) return new Set();
  const t = new Turn(c, x.day);
  if (x.names?.length) unname(t, x.names, x.k === "job" ? x.jobs.map((j) => jobLink(j.url)) : []);
  if (x.k === "job") jobs(t, x);
  else if (x.k === "seat") seats(t, x);
  else if (x.k === "home") home(t, x);
  else if (x.k === "price") price(t, x);
  else events(t, x);
  return t.changed;
}
/** A name learned after a job or a menu item was kept goes from it too. */
function unname(t: Turn, names: readonly string[], links: readonly string[]): void {
  const shared = sharedParts([...links, ...[...t.c.facts.values()].map((f) => (f.k === "job" ? f.u : undefined))]);
  for (const [id, f] of [...t.c.facts]) {
    if (f.k === "menu" && (anySpelled(f.t, names) || anySpelled(f.at ?? "", names))) t.c.facts.delete(id), t.changed.add(id);
    if (f.k !== "job") continue;
    const said = anySpelled(f.t, names);
    if (!said && !(f.u && linkSpells(f.u, names, shared))) continue;
    const { u: _u, ...rest } = f; // eslint-disable-line @typescript-eslint/no-unused-vars
    t.put(id, { ...rest, t: said ? f.fn ?? "Other" : f.t });
  }
}
const looked = (t: Turn, k: PastKind, u: string | undefined, n: number, over = false) => void (t.c.looks[k] = { at: t.at, ...(u ? { u } : {}), n, ...(over ? { over: 1 as const } : {}) });

/* ---------- open jobs ---------- */

const hostOf = (u: string) => u.replace(/^https?:\/\//i, "").replace(/[/?#].*$/, "").toLowerCase();
/** A posting's address without what follows it around: a board's own number stays (`gh_jid`). */
export function jobLink(u: string): string {
  const jid = /[?&](gh_jid|jid|job_?id)=([\w-]+)/i.exec(u);
  return `${u.replace(/[?#].*$/, "").replace(/\/+$/, "")}${jid ? `?${jid[1]}=${jid[2]}` : ""}`;
}
export const jobKey = (title: string, url: string) => `${low(title)}|${jobLink(url).toLowerCase()}`;

function jobs(t: Turn, x: Look & { k: "job" }): void {
  const today = dayOf(t.at);
  const was = t.c.looks.job;
  const last = was && dayOf(was.at);
  const listed = new Map<string, { j: (typeof x.jobs)[number]; r: ReturnType<typeof readPosting>; link: string | undefined; title: string }>();
  const perLink = new Map<string, number>();
  const names = x.names ?? [];
  const shared = sharedParts(x.jobs.map((j) => jobLink(j.url)));
  for (const j of x.jobs) {
    const r = readPosting(j as RawRole);
    if (!r.t || evergreenTitle(r.t)) continue;
    const id = `j${mark(jobKey(r.t, r.u))}`;
    if (listed.has(id)) continue;
    // A leader on file by name: the function is all that stays of the title, and no link.
    const said = anySpelled(r.t, names);
    const plain = plainTitle(r.t);
    const title = said ? r.f ?? "Other" : plain.title || r.f || "Other";
    const link = said || linkSpells(jobLink(r.u), names, shared) ? undefined : plainLink(jobLink(r.u), plain.gone);
    listed.set(id, { j, r, link, title });
    if (link) perLink.set(link, (perLink.get(link) ?? 0) + 1);
  }
  const open = t.open("job");
  const base = (id: string) => id.replace(/\.\d+$/, "");
  // Every link on another host than before: the company moved its board. Nothing closed and nothing is new.
  const hosts = new Set([...listed.values()].flatMap((l) => (l.link ? [hostOf(l.link)] : [])));
  const linked = open.filter(([, f]) => f.u);
  const moved = linked.length > 0 && hosts.size > 0 && linked.every(([, f]) => !hosts.has(hostOf(f.u!)));
  const byLink = new Map([...listed].flatMap(([id, l]) => (l.link && perLink.get(l.link) === 1 ? [[l.link, id] as const] : [])));
  const held = new Set<string>();
  let n = 0;
  for (const [id, f] of open) {
    // The same posting under a new title is the same job.
    const now = listed.has(base(id)) ? base(id) : f.u && byLink.has(f.u) && !open.some(([o]) => base(o) === byLink.get(f.u!)) ? byLink.get(f.u)! : null;
    if (moved) t.end(id, f, "moved", last);
    else if (!now) t.missed(id, f, last), n++;
    else {
      held.add(now);
      n++;
      const on = t.seen(id, f);
      const posted = postedOf(listed.get(now)!.j.postedAt, today);
      const before = on.r?.at(-1) ?? on.p;
      if (posted && before && daysApart(before, posted) >= 7) t.put(id, { ...on, r: [...(on.r ?? []), posted].slice(-6) });
    }
  }
  const rank = (l: { r: { l: boolean; f: string | null }; w: number }) => (l.r.l ? 4 : 0) + (l.w ? 3 : 0) + (l.r.f ? 1 : 0);
  const fresh = [...listed].filter(([id]) => !held.has(id)).map(([id, l]) => ({ id, ...l, words: jobWords(l.j) }));
  fresh.sort((a, b) => rank({ r: b.r, w: b.words.length }) - rank({ r: a.r, w: a.words.length }));
  const room = Math.max(0, PAST_JOBS_MAX - n);
  for (const l of fresh.slice(0, room)) {
    const p = postedOf(l.j.postedAt, today);
    const known = x.known?.[jobKey(l.r.t, l.r.u)];
    const s = softwareIn(l.j.description);
    t.begin(l.id, {
      k: "job", f: known && known < today ? known : today, ...(!was || moved || (was.over && !(p && last && p >= last)) ? { b: 1 as const } : {}), ...(l.link ? { u: l.link } : {}), t: l.title, ...(l.r.f ? { fn: l.r.f } : {}), ...(l.r.l ? { lead: 1 as const } : {}),
      ...(l.words.length ? { w: l.words } : {}), ...(p ? { p } : {}), ...(s.length ? { s } : {}),
    });
  }
  looked(t, "job", undefined, listed.size, fresh.length > room);
}
const postedOf = (d: string | null | undefined, today: string): string | undefined => (d && /^\d{4}-\d{2}-\d{2}/.test(d) && d.slice(0, 10) <= today ? d.slice(0, 10) : undefined);

/* ---------- leaders' seats ---------- */

/** By its place in the reader's record. Names are compared here and go no further. */
function seats(t: Turn, x: Look & { k: "seat" }): void {
  const today = dayOf(t.at);
  const was = t.c.looks.seat;
  const same = (a?: string, b?: string) => !!a && !!b && low(a) === low(b);
  const open = new Map(t.open("seat").map(([id, f]) => [f.at!, [id, f] as const]));
  const now = new Map(x.now.map((s) => [s.at, s]));
  const before = new Map(x.before.map((s) => [s.at, s]));
  const put = (s: SeatSeen, more: Partial<PastFact>) =>
    t.begin(`s${mark(s.at)}`, { k: "seat", f: today, ...(s.page ? { u: s.page } : {}), t: flat(s.title).slice(0, 80), ...(s.fn ? { fn: s.fn } : {}), ...(s.kind ? { w: [s.kind] } : {}), at: s.at, ...more });
  const shown = new Set(x.shown);
  for (const [at, [id, f]] of open) {
    const s = now.get(at);
    const old = before.get(at);
    if (s) {
      if (low(s.title).slice(0, 80) === low(f.t) && !(old?.name && s.name && !same(old.name, s.name))) continue;
      // Somebody else has it, or their title changed. Between two readers neither is news.
      const other = !!old?.name && !!s.name && !same(old.name, s.name);
      t.end(id, f, !x.like ? "reader" : other ? "taken" : "title", was && dayOf(was.at));
      put(s, !x.like ? { b: 1 } : other ? {} : { same: 1 });
      continue;
    }
    // Gone only where its own page was read again and shows people without it. One on a page of its own: the page above that one.
    if (f.u && !shown.has(f.u.replace(/\/\*$/, ""))) continue;
    if (x.full && !(f.fn === at || at === "top")) continue;
    const elsewhere = !!old?.name && x.now.some((o) => same(o.name, old.name));
    t.end(id, f, !x.like ? "reader" : elsewhere ? "title" : "gone", was && dayOf(was.at));
  }
  for (const s of x.now) {
    if (open.has(s.at)) continue;
    const been = !!s.name && x.before.some((o) => same(o.name, s.name));
    const since = s.since && s.since < today ? s.since : today;
    if (!was) put(s, { b: 1, f: since });
    else put(s, x.like ? (been ? { same: 1 } : {}) : { b: 1 });
  }
  looked(t, "seat", x.page, x.now.length);
}

/* ---------- the homepage: its menu and its software ---------- */

function home(t: Turn, x: Look & { k: "home" }): void {
  const today = dayOf(t.at);
  // An item that names one of its leaders ("Meet ...", "/about/...") is none.
  const items = x.menu?.filter((i) => !anySpelled(i.t, x.names ?? []) && !anySpelled(i.h, x.names ?? []));
  if (items) {
    const was = t.c.looks.menu;
    const last = was && dayOf(was.at);
    const open = t.open("menu");
    const paths = new Set(items.map((i) => i.h));
    const words = new Set(items.map((i) => low(i.t)));
    // The same address or the same words: a new name for a page, or a page that moved, is no change of the menu.
    const stays = open.filter(([, f]) => paths.has(f.at!) || words.has(low(f.t)));
    // Most of it is another menu: a new site. It begins again, and no single item is news.
    const again = open.length >= 4 && stays.length * 3 < open.length;
    for (const [id, f] of open) {
      if (paths.has(f.at!) || words.has(low(f.t))) t.seen(id, f);
      else if (again) t.end(id, f, "reader", last);
      else t.missed(id, f, last);
    }
    const had = (i: { t: string; h: string }) => stays.some(([, f]) => f.at === i.h || low(f.t) === low(i.t));
    for (const i of items) if (!had(i)) t.begin(`m${mark(i.h)}`, { k: "menu", f: today, ...(!was || again ? { b: 1 as const } : {}), u: x.page, t: i.t, at: i.h });
    looked(t, "menu", x.page, items.length);
  }
  if (x.soft) {
    const was = t.c.looks.soft;
    const open = t.open("soft");
    const now = new Set(x.soft);
    for (const [id, f] of open) if (now.has(f.t)) t.seen(id, f); else t.missed(id, f, was && dayOf(was.at));
    const have = new Set(open.map(([, f]) => f.t));
    for (const s of now) if (!have.has(s)) t.begin(`w${mark(s)}`, { k: "soft", f: today, ...(was ? {} : { b: 1 as const }), u: x.page, t: s });
    looked(t, "soft", x.page, now.size);
  }
}

/* ---------- the pricing page, and dated events ---------- */

function price(t: Turn, x: Look & { k: "price" }): void {
  const was = t.c.looks.price;
  const [cur] = t.open("price");
  if (cur?.[1].t !== x.plans) {
    if (cur) t.end(cur[0], cur[1], "taken", was && dayOf(was.at));
    t.begin("p", { k: "price", f: dayOf(t.at), ...(was ? {} : { b: 1 as const }), u: x.page, t: x.plans });
  }
  looked(t, "price", x.page, 1);
}
/** Told once each: what happened, its day and where Merlin read it. */
function events(t: Turn, x: Look & { k: "event" }): void {
  for (const e of x.events) {
    const id = `e${mark(`${e.t}|${e.about ?? e.p}`)}`;
    if (!t.c.facts.has(id)) t.put(id, { k: "event", f: dayOf(t.at), t: e.t, p: e.p, ...(e.u ? { u: e.u } : {}) });
  }
}

/* ---------- what is let go ---------- */

/** The day a fact's time runs from: when it ended, or when an event happened. Null while it stands. */
const done = (f: PastFact): string | null => f.e ?? (f.k === "event" ? f.p ?? f.f : null);
/** The oldest day that is kept. */
export function edgeOf(nowMs: number): string {
  const cut = new Date(nowMs);
  cut.setUTCMonth(cut.getUTCMonth() - PAST_KEEP_MONTHS);
  // 31 August less six months is no 31 February: never a day before the edge.
  return cut.toISOString().slice(0, 10);
}
/** A fact without any day before the edge: it begins there, marked "24 months or longer". The same fact when it has none. */
function withinEdge(f: PastFact, edge: string): PastFact {
  if (f.f >= edge && !(f.p && f.p < edge) && !(f.l && f.l < edge) && !f.r?.some((d) => d < edge)) return f;
  const { p, r, ...rest } = f;
  const later = r?.filter((d) => d >= edge);
  return { ...rest, ...(f.f < edge ? { f: edge, o: 1 as const } : {}), ...(f.l && f.l < edge ? { l: edge } : {}), ...(p && p >= edge ? { p } : {}), ...(later?.length ? { r: later } : {}) };
}
/** Every fact brought inside the edge, and a page not read since then forgotten. True when something changed. */
export function atEdge(c: CoPast, nowMs: number): boolean {
  const edge = edgeOf(nowMs);
  let n = false;
  for (const [id, f] of c.facts) {
    const now = withinEdge(f, edge);
    if (now !== f) c.facts.set(id, now), (n = true);
  }
  for (const [k, l] of Object.entries(c.looks)) if (l.at.slice(0, 10) < edge) delete c.looks[k as PastKind], (n = true);
  return n;
}
/** Marks of the facts past 24 months, and past the most kept at one company: the longest gone first, never one that stands. */
export function tooOld(c: CoPast, nowMs: number): string[] {
  const from = edgeOf(nowMs);
  // One that stands on a page nobody has read since the edge was last seen before it.
  const over = [...c.facts].filter(([, f]) => (done(f) ?? c.looks[f.k]?.at ?? "9") < from).map(([id]) => id);
  const left = [...c.facts].filter(([id, f]) => done(f) && !over.includes(id)).sort((a, b) => done(a[1])!.localeCompare(done(b[1])!));
  const extra = c.facts.size - over.length - PAST_FACTS_MAX;
  return extra > 0 ? [...over, ...left.slice(0, extra).map(([id]) => id)] : over;
}

/* ---------- reading it back ---------- */

export interface PastLine extends PastFact {
  id: string;
  /** The last day it was seen: the page's last look while it stands. */
  last: string;
  /** job: posted again, as often as this: the board gave a later day, or the same title came back within PAST_REPOST_DAYS. */
  again?: number;
}
/** Everything on file, the newest first. */
export function timeline(c: CoPast): PastLine[] {
  const jobsBy = new Map<string, PastFact[]>();
  for (const f of c.facts.values()) if (f.k === "job") jobsBy.set(low(f.t), [...(jobsBy.get(low(f.t)) ?? []), f]);
  return [...c.facts]
    .map(([id, f]): PastLine => {
      const back = f.k === "job" && !f.b ? (jobsBy.get(low(f.t)) ?? []).filter((o) => o !== f && o.y === "gone" && o.f < f.f && (o.l ?? o.e!) <= f.f && daysApart(o.l ?? o.e!, f.f) <= PAST_REPOST_DAYS).length : 0;
      const again = (f.r?.length ?? 0) + back;
      return { id, ...f, last: f.l ?? after(f.f, c.looks[f.k]?.at.slice(0, 10)), ...(again ? { again } : {}) };
    })
    .sort((a, b) => (b.p ?? b.f).localeCompare(a.p ?? a.f) || a.id.localeCompare(b.id));
}
