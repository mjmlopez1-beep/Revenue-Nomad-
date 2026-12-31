/** What the picks would be today, before anybody sees one (GET /api/admin/picks). Read only. */
import { ACTIVE_DAYS } from "../worker/tiers";
import { loadSeed, loadState, tableInternals as T } from "../table";
import { picksOf } from "./engine";
import { NEAR_MEMBERS_MAX } from "./near";
import { PART_KEYS, type NearRead, type PickRead } from "./types";

const TEN = 10;
export async function dryPicks(own: string, nowMs = Date.now()) {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = await T.graphSliced(seed, s);
  const idx = T.memberIndex(seed, s);
  const seen = (id: string) => Date.parse(s.seen?.[id] ?? "") || 0;
  const active = idx.all.filter((m) => nowMs - seen(m.id) <= ACTIVE_DAYS * 86_400_000).sort((a, b) => seen(b.id) - seen(a.id)).slice(0, NEAR_MEMBERS_MAX);
  const byFunction: Record<string, { members: number; withPick: number; whole: number; oneRead: number }> = {};
  const next: Record<NearRead, Set<string>> = { team: new Set(), jobs: new Set(), news: new Set(), site: new Set(), email: new Set() };
  for (const m of active) {
    const p = await picksOf(seed, s, m, nowMs, { ways: false });
    if (!p) continue;
    const x = (byFunction[p.fn] ??= { members: 0, withPick: 0, whole: 0, oneRead: 0 });
    x.members++;
    x.withPick += Number(p.whole.length > 0);
    x.whole += p.whole.length;
    x.oneRead += p.near.length;
    for (const n of p.near) next[n.needs].add(n.read.companyId);
  }
  const m = idx.byId.get(own);
  const mine = m ? await picksOf(seed, s, m, nowMs) : null;
  const say = (r: PickRead) => ({
    company: T.live(g.companies.get(r.companyId)!, s, "name") ?? r.companyId,
    parts: r.has.length,
    missing: PART_KEYS.filter((k) => !r.has.includes(k)),
    row: r.moment?.row.id ?? null,
    changes: r.moment ? [r.moment.a, r.moment.b].map((f) => ({ what: f.k, day: f.on })) : [],
    help: r.moment?.kinds ?? [],
    why: r.why, to: r.person ? { title: r.person.title } : null, way: r.way, takesHelp: r.wish,
  });
  return {
    day: new Date(nowMs).toISOString().slice(0, 10),
    // A way in through somebody they know is asked for the admin alone: the others' numbers count an email on file only.
    byFunction,
    oneReadAway: Object.fromEntries(Object.entries(next).map(([k, v]) => [k, v.size])),
    yours: mine ? { function: mine.fn, whole: mine.whole.length, oneRead: mine.near.length, ten: [...mine.whole, ...mine.near.map((x) => x.read)].slice(0, TEN).map(say) } : null,
  };
}
