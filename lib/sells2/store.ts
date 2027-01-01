/**
 * The second reader (lib/sells2/run.ts) and the table's state: which companies to read next, and storing what was read.
 * Facts go in as the website reader's do (lib/table.ts writeSells): by "website", only where no member, record or admin has
 * said it, and nobody earns. One save closes a batch and stores its answers together, so an answer is never counted twice.
 */
import { siteKey } from "../tableFields";
import { crystalFits, icpIsBlank } from "../idealClient";
import type { Icp } from "../tableTypes";
import { companyTiers, loadSeed, loadState, tableInternals as T, type Seed, type State } from "../table";
import { viaWeb } from "../worker/remote";
import type { SellFacts } from "../about/types";
import type { Answer, Sells2Ask, Sells2Job, Sells2Rec } from "./types";

const DAY = 86_400_000;
/** The pages of a company answered for are looked at again after this long. The same words are not sent again. */
export const AGAIN_DAYS = 90;
/** A try that gave no answer waits this long, and after three of them as long as an answer does. */
export const RETRY_DAYS = 3;
const TRIES = 3;

export function dueSells2(r: Sells2Rec | undefined, nowMs: number): boolean {
  if (!r) return true;
  const age = nowMs - Date.parse(r.at);
  if (!Number.isFinite(age)) return true;
  return age >= (r.why && (r.tries ?? 1) < TRIES ? RETRY_DAYS : AGAIN_DAYS) * DAY;
}

export interface Sells2Target {
  id: string;
  name: string;
  domain: string;
  /** Names on file at the company: taken out of its pages' words before they leave. */
  people: string[];
  /** The mark of the words last answered for. */
  h?: string;
}

/**
 * Companies due a read, in order: hiring a fractional now, then near members' clients and ideal clients, then the rest,
 * the ones members look at first. `newer`: records this process has saved, for a worker whose copy of the state is behind. What members have chosen decides the order here and goes nowhere else.
 */
export async function sells2Targets(most: number, nowMs = Date.now(), only?: ReadonlySet<string>, newer?: ReadonlyMap<string, Sells2Rec>): Promise<Sells2Target[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = await T.graphSliced(seed, s);
  const tracks = T.tracksOf(seed, s);
  const tiers = companyTiers(seed, s, g, nowMs);
  const hiring = new Set<string>();
  const people = new Map<string, Set<string>>();
  const name = (id: string, n: string | null | undefined) => {
    if (n && n.trim()) (people.get(id) ?? people.set(id, new Set()).get(id)!).add(n.trim());
  };
  for (const e of g.engagements.values()) {
    if (T.liveRole(e, s, tracks) && T.hiringRole(g, e, s, tracks)) hiring.add(e.companyId);
    name(e.companyId, T.valueOf(e, s, "operator")?.value);
  }
  for (const p of [...g.contacts.values(), ...g.hidden.values()]) name(p.companyId, T.valueOf(p, s, "name")?.value);
  for (const [id, l] of Object.entries(s.leaders ?? {})) for (const f of Object.values(l.functions ?? {})) name(id, (f as { name?: string }).name);
  const near = nearMembers(seed, s, g);
  const rows: { t: Sells2Target; rank: number; at: number }[] = [];
  for (const c of g.companies.values()) {
    if (only && !only.has(c.id)) continue;
    const domain = siteKey(T.live(c, s, "website"));
    if (!domain || domain.includes("/")) continue;
    const r = newer?.get(c.id) ?? s.sells2?.[c.id];
    if (!only && !dueSells2(r, nowMs)) continue;
    rows.push({ t: { id: c.id, name: c.name, domain, people: [...(people.get(c.id) ?? [])], ...(r?.h ? { h: r.h } : {}) }, rank: hiring.has(c.id) ? 0 : near(c) ? 1 : 1 + (tiers.get(c.id) ?? 5), at: r ? Date.parse(r.at) || 0 : 0 });
  }
  return rows.sort((a, b) => a.rank - b.rank || a.at - b.at || (a.t.id < b.t.id ? -1 : 1)).slice(0, most).map((r) => r.t);
}

type G = Awaited<ReturnType<typeof T.graphSliced>>;
type Co = G["companies"] extends Map<string, infer C> ? C : never;
/** Near a member: the size and industry of a company a member worked with, or a fit for a member's ideal client. */
function nearMembers(seed: Seed, s: State, g: G): (c: Co) => boolean {
  const key = (c: Co | undefined) => {
    const [i, e] = c ? [T.live(c, s, "industry"), T.live(c, s, "employees")] : [];
    return i && e ? `${i}\n${e}` : null;
  };
  const like = new Set<string>();
  const members = new Set([...seed.members, ...s.members].map((m) => m.id));
  for (const id of members) for (const cid of T.memberSeatCompanyIds(seed, s, id)) like.add(key(g.companies.get(cid)) ?? "");
  const icps = [...members].map((id) => s.profiles[id]?.icp).filter((x): x is Icp => !!x && !icpIsBlank(x));
  return (c) => {
    const k = key(c);
    if (k && like.has(k)) return true;
    if (!icps.length) return false;
    const facts = T.fitFactsOf(c, s);
    return icps.some((i) => crystalFits(i, facts));
  };
}

/** An answer as the website reader's facts. How it sells (sales-led or not) is that reader's alone. */
export const factsOf = (a: Answer): SellFacts => ({ sellsTo: a.sellsTo.map((x) => x.v), customerSize: a.size?.v ?? null, businessModel: a.model?.v ?? null, motion: null }) as SellFacts;

/** Store this reader's notes, and the companies it finished with. A company that left the records since is passed over. */
export const saveSells2 = viaWeb("saveSells2", saveSells2Here);
function saveSells2Here(job: Sells2Job, recs: { id: string; rec: Sells2Rec }[], nowIso?: string): Promise<number> {
  return T.mutate(
    (s, seed) => {
      const now = nowIso ?? new Date().toISOString();
      const asked = s.sells2Job?.asked;
      // A save that waited in the worker's outbox and comes late never puts older notes over newer ones. Its answers still count.
      if ((job.n ?? 0) >= (s.sells2Job?.n ?? 0)) s.sells2Job = { ...job, asked };
      else s.sells2Job = { ...s.sells2Job!, asked };
      if (!asked) delete s.sells2Job.asked;
      if (!recs.length) return 0;
      const g = T.readGraph(seed, s);
      const all = (s.sells2 ??= {});
      let wrote = 0;
      for (const { id, rec } of recs) {
        const node = g.companies.get(id);
        if (!node) continue;
        const had = all[id];
        // No answer this time: what an earlier one said stays.
        all[id] = rec.why && had?.got ? { ...rec, got: had.got, ...(had.h ? { h: had.h } : {}) } : rec;
        if (!rec.why && rec.got) wrote += T.writeSells(s, node, factsOf(rec.got), now, true);
      }
      return wrote;
    },
    // On the disk before it is answered: a batch is written down before it is sent.
    { graph: true, durable: true },
  );
}

/** Keep what an admin asked for, for the reader to pick up. */
export const askSells2 = (ask: Sells2Ask): Promise<void> =>
  T.mutate((s) => {
    s.sells2Job = { ...(s.sells2Job ?? { open: [] }), asked: ask };
  });
