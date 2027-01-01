/** What the picks would be today, before anybody sees one (GET /api/admin/picks, lib/picks/dryPage.ts). Read only: nothing is saved and nothing is sent. */
import { ACTIVE_DAYS } from "../worker/tiers";
import { resultWords } from "../evidence/closest";
import { aboutAmount } from "../funding/sec";
import { raiseDay } from "../funding/types";
import { historyOn } from "../past/types";
import { needEnv } from "../need";
import { newsOn } from "../news/types";
import { companyOf } from "../investors/types";
import { isWarmRoute, wayInOf } from "../paths/ways";
import { loadSeed, loadState, tableInternals as T, type Member, type Seed, type State } from "../table";
import { many, nearSize, picksOf, proofAt, type MemberPicks } from "./engine";
import { postSaysFirst } from "./facts";
import { NEAR_MEMBERS_MAX } from "./near";
import { factSay, type FactSaid } from "./factSay";
import { PART_KEYS, type NearRead, type PartKey, type PickFact, type PickRead } from "./types";

const TEN = 10;
export type Dry = Awaited<ReturnType<typeof dryPicks>>;
export type DryPick = NonNullable<Dry["yours"]>["ten"][number];

/**
 * The part that stopped a company, over every company that fits and is no whole pick. The work can be told only once there is a
 * moment and a way in only once there is somebody to write to, so those count only then.
 */
function stopped(p: MemberPicks): { part: PartKey; n: number }[] {
  const n = new Map<PartKey, number>();
  for (const id of p.count.keys()) {
    const r = p.parts(id);
    if (r.has.length === PART_KEYS.length || p.away(id)) continue;
    const has = (k: PartKey) => r.has.includes(k);
    for (const k of PART_KEYS) if (!has(k) && !(k === "work" && !has("moment")) && !(k === "way" && !has("person"))) n.set(k, (n.get(k) ?? 0) + 1);
  }
  return [...n].map(([part, x]) => ({ part, n: x })).sort((a, b) => b.n - a.n);
}

type Counted = { byFunction: Record<string, { members: number; withPick: number; whole: number; oneRead: number }>; oneReadAway: Record<string, number> };
/** The count over every member is worked out once an hour, beside everything else, one member at a time: with 280 members it took longer than a page may. */
const COUNT_KEPT_MS = 60 * 60_000;
/** The page waits this long for it. After that it opens without it and says how far the count is. */
const COUNT_WAIT_MS = 4_000;
/** A rest between two members, for whatever else the server has to do. */
const COUNT_REST_MS = 15;
interface Count { key: string; at: number; done: number; of: number; made: Counted | null; run: Promise<void> }
let count: Count | null = null;
export const forgetCount = (): void => void (count = null);
const rest = (ms: number) => new Promise<void>((r) => void setTimeout(r, ms));

function countNow(seed: Seed, s: State, nowMs: number): Count {
  const key = JSON.stringify([needEnv(), newsOn(), historyOn()]);
  // A running count is not started twice, however long it takes.
  if (count && count.key === key && (!count.made || (nowMs >= count.at && nowMs - count.at < COUNT_KEPT_MS))) return count;
  const active = activeOf(seed, s, nowMs);
  const c: Count = { key, at: nowMs, done: 0, of: active.length, made: null, run: Promise.resolve() };
  c.run = (async () => void (c.made = await countAll(seed, s, active, nowMs, () => void c.done++)))();
  // One that failed is forgotten: the next look starts again.
  c.run.catch((e) => {
    console.error("whole picks not counted", e);
    if (count === c) count = null;
  });
  return (count = c);
}
function activeOf(seed: Seed, s: State, nowMs: number): Member[] {
  const seen = (id: string) => Date.parse(s.seen?.[id] ?? "") || 0;
  return T.memberIndex(seed, s).all.filter((m) => nowMs - seen(m.id) <= ACTIVE_DAYS * 86_400_000).sort((a, b) => seen(b.id) - seen(a.id)).slice(0, NEAR_MEMBERS_MAX);
}
async function countAll(seed: Seed, s: State, active: Member[], nowMs: number, one: () => void): Promise<Counted> {
  const byFunction: Counted["byFunction"] = {};
  const next: Record<NearRead, Set<string>> = { team: new Set(), jobs: new Set(), news: new Set(), site: new Set(), email: new Set() };
  for (const m of active) {
    const p = await picksOf(seed, s, m, nowMs, { ways: false });
    one();
    if (!p) continue;
    const x = (byFunction[p.fn] ??= { members: 0, withPick: 0, whole: 0, oneRead: 0 });
    x.members++;
    x.withPick += Number(p.whole.length > 0);
    x.whole += p.whole.length;
    x.oneRead += p.near.length;
    for (const n of p.near) next[n.needs].add(n.read.companyId);
    await rest(COUNT_REST_MS);
  }
  return { byFunction, oneReadAway: Object.fromEntries(Object.entries(next).map(([k, v]) => [k, v.size])) };
}

export async function dryPicks(own: string, nowMs = Date.now(), waitMs = COUNT_WAIT_MS) {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const idx = T.memberIndex(seed, s);
  const m = idx.byId.get(own);
  // Their own first: the count starts when nobody waits for these.
  const mine = m ? await picksOf(seed, s, m, nowMs) : null;
  const c = countNow(seed, s, nowMs);
  if (!c.made && waitMs > 0) await Promise.race([c.run.catch(() => undefined), rest(waitMs)]);
  return {
    day: new Date(nowMs).toISOString().slice(0, 10),
    // A way in through somebody they know is asked for the admin alone: the others' numbers count an email on file only.
    byFunction: c.made?.byFunction ?? null,
    oneReadAway: c.made?.oneReadAway ?? null,
    /** The count isn't ready: how many members it has been through. */
    counting: c.made ? null : { done: c.done, of: c.of },
    countedAt: c.made ? new Date(c.at).toISOString() : null,
    // What this count can't see while its switch is off.
    off: { posts: !needEnv(), news: !newsOn(), history: !historyOn() },
    yours: m && mine ? { function: mine.fn, whole: mine.whole.length, oneRead: mine.near.length, stopped: stopped(mine), ten: [...mine.whole, ...mine.near.map((x) => x.read)].slice(0, TEN).map((r) => sayPick(seed, s, m, mine, r, nowMs)) } : null,
  };
}

function sayPick(seed: Seed, s: State, m: Member, p: MemberPicks, r: PickRead, nowMs: number) {
  const { g } = p.e.c;
  const co = g.companies.get(r.companyId)!;
  const live = (f: string) => T.live(co, s, f);
  const rec = s.leaders?.[r.companyId];
  const lead = r.person && (r.person.fn === "Executive" ? rec?.top : rec?.functions?.[r.person.fn]);
  return {
    company: live("name") ?? r.companyId,
    open: `/?c=${encodeURIComponent(T.pubId(r.companyId))}`,
    site: live("website"),
    parts: r.has.length,
    missing: PART_KEYS.filter((k) => !r.has.includes(k)),
    row: r.moment?.row.id ?? null,
    changes: (r.moment ? [r.moment.a, r.moment.b] : []).sort((a, b) => b.on.localeCompare(a.on)).map((f) => ({ what: f.k, day: f.on, ...said(p, s, r.companyId, live("website"), f) })),
    help: r.moment?.kinds ?? [],
    why: r.why, proof: proofOf(seed, s, m, p, r),
    to: r.person ? { name: lead?.name ?? null, title: r.person.title, page: lead?.url ?? null } : null,
    way: r.way, through: r.way === "know" ? through(seed, s, m, r.companyId, nowMs) : null, takesHelp: r.wish,
  };
}

/** A change in words, and the page it was read on. */
function said(p: MemberPicks, s: State, id: string, website: string | null, f: PickFact): FactSaid {
  const { c } = p.e;
  const site = website ? `https://${website.replace(/^https?:\/\//i, "")}` : null;
  const deal = f.src.find((x) => x.startsWith("deal:"))?.slice(5);
  const firm = deal ? Object.values(s.investors?.firms ?? {}).flatMap((y) => (y.companies ?? []).filter((x) => x.acquired === deal && companyOf(s.investors!, x.companyId) === id).map((x) => ({ name: y.name, url: x.source?.url ?? null })))[0] : undefined;
  const raise = f.k.startsWith("raise") ? [...(c.raises.get(id) ?? [])].sort((a, b) => raiseDay(b).localeCompare(raiseDay(a)))[0] : undefined;
  const news = f.src.find((x) => x.startsWith("news:"))?.split(":");
  const about = s.about?.companies?.[id];
  const jobs = (s.careerRoles?.[id]?.roles ?? []).filter((r) => f.src.includes(`job:${r.u}`));
  return factSay(f, {
    jobs,
    first: !!f.fn && jobs.some((r) => postSaysFirst(c, id, r, f.fn!)),
    team: (fn) => (fn === "Executive" ? rec(s, id)?.top?.url : rec(s, id)?.functions?.[fn]?.url) ?? site,
    site,
    firm: firm ?? null,
    raised: raise?.sold ? aboutAmount(raise.sold) : null,
    filing: raise?.fileNum || null,
    news: news ? ((s.news?.[id]?.ev ?? []).find((e) => e.k === news[1] && e.about === news.slice(2).join(":") && e.on === f.on) ?? null) : null,
    newsPage: s.news?.[id]?.page ?? site,
    names: about?.diff?.newNames ?? [],
  });
}
const rec = (s: State, id: string) => s.leaders?.[id];

/** The member's own proof there: a case with its result, the client it is like, or the buyer they share. */
function proofOf(seed: Seed, s: State, m: Member, p: MemberPicks, r: PickRead): { line: string; detail: string | null } | null {
  if (!r.why) return null;
  const { g } = p.e.c;
  const liveOf = (id: string, f: string) => ((n) => (n ? T.live(n, s, f) : null))(g.companies.get(id));
  if (r.why === "same" || r.why === "close") {
    const c = proofAt(p.e, p.side, p.fn, r.companyId, r.moment)?.c;
    return c ? { line: `Your closest case study: ${c.title || c.client}`, detail: resultWords(c) || null } : null;
  }
  if (r.why === "client") {
    const id = T.memberSeatIds(g, s, m.id).map((x) => g.engagements.get(x)).find((e) => e && T.fnOf(e, s) === p.fn && liveOf(e.companyId, "industry") === liveOf(r.companyId, "industry") && nearSize(T.live(e, s, "employees") ?? liveOf(e.companyId, "employees"), liveOf(r.companyId, "employees")))?.companyId;
    return { line: id ? `${liveOf(id, "name")} was a client like this one` : "A past client is like this one", detail: "Same industry, about the same size" };
  }
  const theirs = many(liveOf(r.companyId, "sellsTo"));
  for (const id of p.side.p.clients ?? []) {
    const buyer = many(liveOf(id, "sellsTo")).find((x) => theirs.includes(x));
    if (buyer) return { line: `${liveOf(id, "name")} sells to the same buyers`, detail: buyer };
  }
  return null;
}
/** Who the way in goes through, as Warm paths names it. */
function through(seed: Seed, s: State, m: Member, id: string, nowMs: number): string | null {
  const v = wayInOf(seed, s, m, id, nowMs);
  return v.locked ? null : (v.routes.find(isWarmRoute)?.title ?? null);
}
