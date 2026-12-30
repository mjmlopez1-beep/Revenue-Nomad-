/**
 * Warm paths, one number with three layers (rel20, the owner's direction): the map, Home's tile, the weekly email, the
 * bell and Ways in all read this, so the number is the same everywhere. Built on the paths engine (lib/paths/find.ts
 * through foundFor), which already reads every source the member brought: Google contacts, the LinkedIn export
 * (names-only files too), the contacts CSV, members they messaged, and warmth from their own Claude.
 *
 *   1 You know them        someone from any of the member's sources is there, led it, hired for it or held a seat
 *                          there (a 1st degree way in), on Merlin or not. The base.
 *   2 Connected on Merlin  the same, through a fractional the member is linked with both ways (lib/paths/links.ts),
 *                          and every company where such a fractional holds or held a seat (their own seats, never a
 *                          name match). When a contact joins and links, their companies move from 1 to 2.
 *   3 Their line of sight  a company where a fractional the member is connected with has a 1st degree way in from
 *                          THEIR sources, only when that fractional turned it on (Profile.sightShare, off by default).
 *                          Only the company and that a way exists: never who, never a name, title or address, and
 *                          never anything that rests on that fractional's Google account.
 *
 * Each company counts once, at its strongest layer (2, then 1, then 3). Companies still locked whose ways in from the
 * member's own files wait until opened (foundFor lockedWays) are counted with layer 1 as `held`, never listed.
 *
 * Cost. Layer 3 reads other members' ways in: only for the member's connections who turned it on, at most
 * SIGHT_LINKS_MAX of them, each kept SIGHT_TTL_MS (and per sources) so a write elsewhere doesn't recompute it, and
 * reusing foundFor's own per-member cache. A read never waits longer than the budget for it (sightBudget): what is not
 * worked out by then is worked out after the answer has gone, and the answer says `partial`.
 */
import { networkOn } from "../google/types";
import { passesFresh, passToken } from "../radar/signals";
import { runSliced } from "../radar/steps";
import { noOf, Room, roughBytes } from "../room";
import { runSync, STEP_EVERY, type Steps } from "../stepping";
import { carriedAcross, committedVersion } from "../table";
import { goingNow, undatedSeat } from "../seatNow";
import { tableInternals as T, type Member, type Seed, type State } from "../table";
import { foundSteps, hasSources, wonKey } from "./index";
import { neverInTouch } from "./find";
import { linksOf, type Links } from "./links";
import { NO_LAYERS, lockedMatchesHidden, type WarmLayer, type WarmLayerCounts } from "./types";

/** Connections whose line of sight is read, at most. */
export const SIGHT_LINKS_MAX = 25;
/** How long one connection's line of sight is kept before it is worked out again (sooner when their sources change). */
export const SIGHT_TTL_MS = 6 * 3_600_000;
/** How long one read may spend working out lines of sight not kept yet (RN_SIGHT_BUDGET_MS; the checks set it high). */
export const sightBudget = () => Math.max(0, Number(process.env.RN_SIGHT_BUDGET_MS ?? 250) || 0);

export interface CoLayer {
  layer: WarmLayer;
  /** The member's own contacts with a 1st degree way in there (their keys, for the member alone). */
  keys: string[];
  /** Layer 2: fractionals the member is connected with who hold or held a seat there, or are the contact (internal ids). */
  links: string[];
  /** Of `links`, those who hold or held a seat there themselves (their own seats): "who worked there". */
  seated?: string[];
  /** Of `seated`, those in a seat there now (lib/seatNow.ts): caught up with, never asked for an introduction. */
  now?: string[];
  /** Of `seated`, those whose seat has no dates on file (lib/seatNow.ts): said as past, and never asked for an introduction either. */
  undated?: string[];
  /** Fractionals the member is connected with who can reach someone there and turned it on (internal ids). Never who. */
  sight: string[];
  /** When its strongest way opened (ISO), for "new this week": a link's date or the seat's, whichever is later. Null for layer 1. */
  since: string | null;
  /** Everyone in keys, links and sight, each person once: a contact who is also a connected fractional is one person. */
  people?: number;
  /** Of `people`, everyone but a connection never in touch (tieWords.ts). */
  ask?: number;
}

export interface WarmLayers {
  /** Internal company id -> its layers. */
  cos: Map<string, CoLayer>;
  /** Locked companies the member's own files reach someone at, in no layer yet: counts.held, one by one (internal ids). */
  heldAt: ReadonlySet<string>;
  /** How many of heldAt rest on someone the member has been in touch with. */
  heldTouch: number;
  /** Of heldAt, where someone the member knows works today (Found.lockedKnow). */
  heldKnow: ReadonlySet<string>;
  /** Of heldAt, where the one who works there, or could introduce them, has been in touch with the member. */
  heldMet: ReadonlySet<string>;
  counts: WarmLayerCounts;
  links: Links;
  /** Connections whose line of sight counted (they turned it on), at most SIGHT_LINKS_MAX. */
  sightFrom: string[];
  /** Some lines of sight were still being worked out: a later read has them. */
  partial: boolean;
}

const RANK: Record<WarmLayer, number> = { 2: 3, 1: 2, 3: 1 };
const DAY = 86_400_000;

/* ---------- layer 3: one connection's line of sight, kept ---------- */

/** What a member's uploaded files are now: a new file changes it. */
function sourcesStamp(s: State, id: string): string {
  const p = (s as { paths?: Record<string, { linkedin?: { at?: string }; csv?: { at?: string }; lix?: { at?: string }; away?: string[] }> }).paths?.[id];
  return [p?.linkedin?.at, p?.csv?.at, p?.lix?.at, p?.away?.length].map((x) => x ?? "").join("|");
}

/** Company id -> who their 1st degree way in there goes through: member ids, "" for someone not on Merlin. */
type Sight = Map<string, Set<string>>;
const sightKept = new Room<{ key: string; at: number; cos: Sight }>("a connection's line of sight", 2000, 12);
const warming = new Set<string>();

function* sightNow(seed: Seed, s: State, id: string, nowMs: number): Steps<Sight> {
  const m = T.memberIndex(seed, s).byId.get(id);
  const out: Sight = new Map();
  if (!m) return out;
  // Without their Google account: another member reads this.
  const f = yield* foundSteps(seed, s, m, nowMs, false);
  yield;
  for (const [key, list] of f.byContact) {
    const via = f.contacts.get(key)?.member ?? "";
    for (const t of list) {
      if (t.degree !== 1) continue;
      const set = out.get(t.target) ?? new Set<string>();
      set.add(via);
      out.set(t.target, set);
    }
  }
  return out;
}

const keyOf = (seed: Seed, s: State, id: string, nowMs: number) => `${seed.builtAt ?? ""}:${new Date(nowMs).toISOString().slice(0, 10)}:${sourcesStamp(s, id)}`;

/** One connection's line of sight, kept; null when it isn't kept and the read is out of time (it is worked out after). */
function* sightOf(seed: Seed, s: State, id: string, nowMs: number, late: () => boolean): Steps<Sight | null> {
  const key = keyOf(seed, s, id, nowMs);
  const kept = sightKept.get(id);
  if (kept && kept.key === key && nowMs - kept.at < SIGHT_TTL_MS) return kept.cos;
  if (late()) {
    warmLater(seed, s, id, nowMs);
    return kept && kept.key === key ? kept.cos : null;
  }
  const cos = yield* sightNow(seed, s, id, nowMs);
  sightKept.set(id, { key, at: nowMs, cos });
  return cos;
}

/** Work one line of sight out after the answer has gone, one at a time, so no read waits for it. */
function warmLater(seed: Seed, s: State, id: string, nowMs: number) {
  if (warming.has(id)) return;
  warming.add(id);
  setTimeout(async () => {
    try {
      const key = keyOf(seed, s, id, nowMs);
      const kept = sightKept.get(id);
      if (!kept || kept.key !== key || nowMs - kept.at >= SIGHT_TTL_MS) sightKept.set(id, { key, at: nowMs, cos: await runSliced(sightNow(seed, s, id, nowMs), "sight") });
    } catch {
      /* their ways in couldn't be read: none from them */
    } finally {
      warming.delete(id);
    }
  }, 0);
}

/** For the checks: forget every kept line of sight. */
export const forgetSights = () => sightKept.clear();

/* ---------- the layers ---------- */

const memo = new WeakMap<State, Room<WarmLayers>>();

/** Connections who show the member their line of sight: they turned it on, linked both ways by more than an invite email (Links own), at most SIGHT_LINKS_MAX (longest connected first). */
export function sightFromOf(s: State, links: Links): string[] {
  return [...links]
    .filter(([id, k]) => s.profiles[id]?.sightShare === true && !k.own)
    .sort((a, b) => a[1].since.localeCompare(b[1].since) || a[0].localeCompare(b[0]))
    .slice(0, SIGHT_LINKS_MAX)
    .map(([id]) => id);
}

/**
 * Each member's last layers, facts alone, carried to a newer state when no commit between touched a part they read (the parts
 * Warm paths never reads: lib/paths/ways.ts WARM_BLIND, which are worked out from these). Home asks on every read which of
 * its picks has a warm path; worked out again after anyone's save it was 45 ms of each (2026-12-22).
 * scripts/test-fresh.mts checks a carried answer is the one worked out anew.
 */
const layersCarry = new Room<{ ver: number; seed: number; at: number; v: WarmLayers; deals: string }>("warm paths by layer", 1000, 12);
let layersBlind: ReadonlySet<string> | null = null;
export function useLayersBlind(blind: ReadonlySet<string>): void {
  layersBlind = blind;
}
let layersCarried = 0;
export const layersCarriedCount = () => layersCarried;
/** The member's layers if they are kept (for this state, or carried to it): null means the next read works them out. */
export function warmLayersKept(seed: Seed, s: State, m: Member, nowMs: number): WarmLayers | null {
  const day = `${m.id}:${new Date(nowMs).toISOString().slice(0, 10)}`;
  const hit = memo.get(s)?.get(day);
  if (hit) return hit;
  const was = layersBlind && committedVersion(s) !== null ? layersCarry.get(carryKey(day)) : undefined;
  if (!was || was.seed !== noOf(seed) || nowMs - was.at >= SIGHT_TTL_MS || nowMs < was.at || !carriedAcross(was.ver, s, layersBlind!, { came: true }) || was.deals !== dealsKey(seed, s, m)) return null;
  layersCarried++;
  let per = memo.get(s);
  if (!per) memo.set(s, (per = new Room(null, 500, 8)));
  per.set(day, was.v);
  return was.v;
}
/** A member with no source of their own and no connection on Merlin has no warm path to anyone. */
export const noWarmPath = (seed: Seed, s: State, m: Member): boolean => !hasSources(s, m.id) && !linksOf(seed, s, m).size;
/** All the layers take from a member's deals: the companies they won (wonKey) and the ones that are their own, left out of every layer. */
const dealsKey = (seed: Seed, s: State, m: Member): string => `${wonKey(s, m.id)}|${[...T.memberOwnCompanyIds(seed, s, m.id)].sort().join()}`;
const carryKey = (day: string) => `${day}:${lockedMatchesHidden() ? "h" : "s"}:${networkOn() ? "g" : "-"}`;

/** The member's warm paths in layers, once per state and day (a partial answer is not kept). */
export const warmLayersOf = (seed: Seed, s: State, m: Member, nowMs = Date.now()): WarmLayers => runSync(layersSteps(seed, s, m, nowMs));
/** warmLayersOf in steps, for work that is in steps itself (lib/paths/ways.ts warmBuild). */
export function* layersSteps(seed: Seed, s: State, m: Member, nowMs: number): Steps<WarmLayers> {
  // The budget for lines of sight is this read's own time: what others took while the thread was given back does not count.
  let ms = 0;
  const g = layersNow(seed, s, m, nowMs, () => ms > sightBudget());
  for (;;) {
    const t = performance.now();
    const r = g.next();
    ms += performance.now() - t;
    if (r.done) return r.value;
    yield;
  }
}
function* layersNow(seed: Seed, s: State, m: Member, nowMs: number, late: () => boolean): Steps<WarmLayers> {
  const hit = warmLayersKept(seed, s, m, nowMs);
  if (hit) return hit;
  let per = memo.get(s);
  if (!per) memo.set(s, (per = new Room(null, 500, 8)));
  const mk = `${m.id}:${new Date(nowMs).toISOString().slice(0, 10)}`;
  // Nobody of their own and no connection: no warm path, known without their ways in.
  if (noWarmPath(seed, s, m)) {
    const none: WarmLayers = { cos: new Map(), heldAt: new Set(), heldTouch: 0, heldKnow: new Set(), heldMet: new Set(), counts: { ...NO_LAYERS }, links: new Map(), sightFrom: [], partial: false };
    per.set(mk, none);
    return none;
  }
  const token = passToken(s);
  const f = yield* foundSteps(seed, s, m, nowMs, true);
  yield;
  const g = T.graph(seed, s);
  const own = T.memberOwnCompanyIds(seed, s, m.id);
  const links = linksOf(seed, s, m);
  const cos = new Map<string, CoLayer>();
  const at = (id: string): CoLayer | null => {
    if (own.has(id) || !g.companies.has(id)) return null;
    let x = cos.get(id);
    if (!x) cos.set(id, (x = { layer: 3, keys: [], links: [], seated: [], sight: [], since: null }));
    return x;
  };
  const lift = (x: CoLayer, layer: WarmLayer) => {
    if (RANK[layer] > RANK[x.layer]) x.layer = layer;
  };
  const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
  /** Layer 2, opened at the earliest of its ways through a connection (a link's date, or the seat's when later). */
  const toTwo = (x: CoLayer, opened: string | null) => {
    x.since = x.layer === 2 && x.since ? (opened && opened < x.since ? opened : x.since) : opened;
    lift(x, 2);
  };

  // Layers 1 and 2 through the member's own contacts: every 1st degree way in, on Merlin or not.
  let n = 0;
  for (const [key, list] of f.byContact) {
    if ((++n & STEP_EVERY) === 0) yield;
    const c = f.contacts.get(key);
    const link = c?.member && links.has(c.member) ? c.member : null;
    for (const t of list) {
      if (t.degree !== 1) continue;
      const x = at(t.target);
      if (!x) continue;
      if (!x.keys.includes(key)) x.keys.push(key);
      if (link) {
        if (!x.links.includes(link)) x.links.push(link);
        toTwo(x, links.get(link)!.since);
      } else lift(x, 1);
    }
  }
  // Layer 2 through the seats of fractionals the member is connected with: their own seats, never a name match.
  for (const [id, k] of links) {
    for (const seat of T.memberSeatIds(g, s, id)) {
      const e = g.engagements.get(seat);
      if (!e) continue;
      const x = at(e.companyId);
      if (!x) continue;
      if (!x.links.includes(id)) x.links.push(id);
      if (!(x.seated ??= []).includes(id)) x.seated.push(id);
      if (goingNow(T.live(e, s, "status"), T.live(e, s, "start"), T.live(e, s, "end")) && !(x.now ??= []).includes(id)) x.now.push(id);
      if (undatedSeat(T.live(e, s, "status"), T.live(e, s, "start"), T.live(e, s, "end")) && !(x.undated ??= []).includes(id)) x.undated.push(id);
      toTwo(x, later(k.since, s.values[`${e.id}.operator`]?.at ?? null));
    }
  }
  // Layer 3: where a connection who turned it on can reach someone (never through the member themself).
  const sightFrom = sightFromOf(s, links);
  let partial = false;
  yield;
  for (const id of sightFrom) {
    const sight = yield* sightOf(seed, s, id, nowMs, late);
    if (!sight) {
      partial = true;
      continue;
    }
    for (const [co, via] of sight) {
      if (![...via].some((v) => v !== m.id)) continue;
      // Held (the member's own file reaches someone there, still locked) counts with layer 1, which ranks above 3.
      if (!cos.has(co) && f.lockedWays.has(co)) continue;
      const fresh = !cos.has(co);
      const x = at(co);
      if (!x) continue;
      if (!x.sight.includes(id)) x.sight.push(id);
      if (fresh || (x.layer === 3 && !x.since)) x.since = links.get(id)!.since;
    }
  }
  // Drop what nothing opened (a company reached only through the member themself).
  for (const [id, x] of cos) if (!x.keys.length && !x.links.length && !x.sight.length) cos.delete(id);
  const heldAt = new Set<string>();
  for (const id of f.lockedWays) if (!cos.has(id) && !own.has(id)) heldAt.add(id);
  const counts: WarmLayerCounts = { ...NO_LAYERS, held: heldAt.size };
  for (const x of cos.values()) counts[x.layer === 1 ? "known" : x.layer === 2 ? "linked" : "sight"]++;
  const seen = { touch: 0 };
  for (const x of cos.values()) {
    const on = new Set([...x.links, ...x.sight]);
    let more = 0;
    let cold = 0;
    for (const key of x.keys) {
      const c = f.contacts.get(key);
      if (c?.member && on.has(c.member)) continue;
      more++;
      if (!c || neverInTouch(c)) cold++;
    }
    x.people = on.size + more;
    x.ask = x.people - cold;
    if (x.ask) seen.touch++;
  }
  let heldTouch = 0;
  for (const id of heldAt) if (f.lockedTouch.has(id)) heldTouch++;
  counts.touch = seen.touch + heldTouch;
  counts.paths = counts.known + counts.linked + counts.sight + counts.held;
  const out: WarmLayers = { cos, heldAt, heldTouch, heldKnow: f.lockedKnow, heldMet: new Set([...heldAt].filter((id) => (f.lockedKnow.has(id) ? f.lockedKnowTouch : f.lockedTouch).has(id))), counts, links, sightFrom, partial };
  yield;
  if (!partial) {
    // Sized once for both places it is kept in: walking a big file's layers takes tens of milliseconds.
    const bytes = roughBytes(out);
    per.set(mk, out, bytes);
    const ver = committedVersion(s);
    // Read from a Crystal Ball pass from before (lib/radar/signals.ts passesFresh), or from passes replaced on the way: never carried on.
    if (ver !== null && passesFresh(s) && passToken(s) === token) layersCarry.set(carryKey(mk), { ver, seed: noOf(seed), at: nowMs, v: out, deals: dealsKey(seed, s, m) }, bytes);
  }
  return out;
}

/** The five counts, from a loaded seed and state. */
export const warmLayerCounts = (seed: Seed, s: State, m: Member, nowMs = Date.now()): WarmLayerCounts => warmLayersOf(seed, s, m, nowMs).counts;

/** "New this week": opened within the last 7 days (and never in the future). */
export const freshSince = (iso: string | null | undefined, nowMs: number) => !!iso && nowMs - Date.parse(iso) < 7 * DAY && Date.parse(iso) <= nowMs + DAY;
