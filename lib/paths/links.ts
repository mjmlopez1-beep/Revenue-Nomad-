/**
 * Who a member is connected with on Merlin (rel20, layer 2 of warm paths): fractionals on Merlin linked to the
 * member both ways, by one of four reasons (lib/growCore.ts KnowWhy):
 *
 *   mutual   each has the other in the files they uploaded, never by their Google (the sweep, lib/grow.ts sweepMember)
 *   invited  joined from the member's invite (or the member joined from theirs)
 *   partner  a lead passed or a team-up asked, either way
 *   asked    one tapped Connect and the other said yes. A request with no answer links nobody.
 *
 * Only members still on Merlin and in view: one who left, hid, is a test account, or is blocked either way is not
 * linked. Read by the map (lib/grow.ts), the paths engine (lib/paths/index.ts meOf: a path through a linked member
 * ranks above a plain contact) and warm paths' layers (lib/paths/layers.ts). Reads only.
 */
import { Room } from "../room";
import { tableInternals as T, type Member, type Seed, type State } from "../table";
import { looksLikeTestAccount } from "../peersCore";
import { connectedPairs, pairsOf, type KnowWhy } from "../growCore";
import { landingOn } from "../landing";

/** The checks' made-up seeds: every member with an address is at example.com, so example.com is no sign of a test account there. */
export const madeUp = (seed: Seed) => ((l) => l.length > 0 && l.every((m) => /@example\.com$/i.test(m.email)))(seed.members.filter((m) => !!m.email));
/** Out of view of other members by their own choice: hid their name on their seats, or said no to the directory. */
export const hiddenMember = (s: State, id: string) => {
  const p = s.profiles[id] ?? {};
  return !!p.nameHidden || p.fractionals === false || (p.fractionals === undefined && !!p.partnersOff);
};
export function isTest(seed: Seed, s: State, id: string): boolean {
  const idx = T.memberIndex(seed, s);
  const m = idx.byId.get(id);
  return idx.test.has(id) || (!!m && looksLikeTestAccount(m, madeUp(seed)));
}
/** Everyone the member blocked, and everyone who blocked them. */
export function blockedWith(s: State, id: string): Set<string> {
  const out = new Set(s.blocks?.[id] ?? []);
  for (const o in s.blocks ?? {}) if (s.blocks![o].includes(id)) out.add(o);
  return out;
}
/** Two members who may be linked: both on Merlin, signed in, in view, no test account, neither blocked the other. */
export const pairOk = (seed: Seed, s: State, a: string, b: string) => {
  const idx = T.memberIndex(seed, s);
  const blocked = (x: string, y: string) => (s.blocks?.[x] ?? []).includes(y);
  return idx.byId.has(a) && idx.byId.has(b) && !s.closures?.[a] && !s.closures?.[b] && !isTest(seed, s, a) && !isTest(seed, s, b) && !hiddenMember(s, a) && !hiddenMember(s, b) && !blocked(a, b) && !blocked(b, a) && T.signedIn(s, idx, a) && T.signedIn(s, idx, b);
};

/** `own`: the member joined from their invite email and nothing else ties them, so they see that fractional's own seats and never their line of sight (layers.ts sightFromOf). */
export type Links = Map<string, { why: KnowWhy; since: string; own?: true }>;
const memo = new WeakMap<State, Room<Links>>();

/** Fractionals the member is connected with on Merlin, why, and since when (the earliest reason wins). Once per state. */
export function linksOf(seed: Seed, s: State, me: Pick<Member, "id">): Links {
  let per = memo.get(s);
  if (!per) memo.set(s, (per = new Room(null, 2000, 6)));
  const hit = per.get(me.id);
  if (hit) return hit;
  const out = linksFor(seed, s, me);
  per.set(me.id, out);
  return out;
}
/** Those of `only` these reasons, or of all four. For what an admin may see (lib/admin3.ts), the uploaded files and passed leads stay out. */
export function linksFor(seed: Seed, s: State, me: Pick<Member, "id">, only?: readonly KnowWhy[]): Links {
  const out: Links = new Map();
  const put = (id: string | undefined, why: KnowWhy, since: string | undefined, own = false) => {
    if (!id || id === me.id || !since || (only && !only.includes(why))) return;
    const had = out.get(id);
    if (!had || since < had.since) out.set(id, { why: had && since >= had.since ? had.why : why, since, ...(own && (!had || had.own) ? { own: true as const } : {}) });
    else if (!own) delete had.own;
  };
  for (const p of pairsOf(s.grow)) if (p.a === me.id || p.b === me.id) put(p.a === me.id ? p.b : p.a, "mutual", p.at);
  // The member's own row, read only while an invite email's join connects both ways (RN_LANDING).
  const self = landingOn() ? s.members.find((m) => m.id === me.id) : undefined;
  for (const i of s.grow?.invites ?? []) {
    if (i.by === me.id && i.joined) put(i.joined, "invited", i.joinedAt ?? i.at);
    // Connect (lib/connectCore.ts): the person who joined through it is connected with the member too, both ways.
    else if (i.collab && i.joined === me.id) put(i.by, "invited", i.joinedAt ?? i.at);
    // An invite email accepted at the address it went to: the same, both ways, as a Connect. Before the tick marks it too.
    else if (self && (i.joined === me.id || (!i.joined && !i.wrong && !!i.email && self.referredBy === i.by && self.at >= i.at && self.email?.toLowerCase() === i.email.toLowerCase()))) put(i.by, "invited", i.joinedAt ?? self.at, true);
  }
  for (const i of s.peers?.invites ?? []) if (i.by === me.id && i.joined) put(i.joined, "invited", i.joinedAt ?? i.at);
  for (const m of s.members) if (m.referredBy === me.id) put(m.id, "invited", m.at);
  for (const q of s.peers?.passes ?? []) if (q.by === me.id || q.to === me.id) put(q.by === me.id ? q.to : q.by, "partner", q.at);
  for (const t of s.peers?.teams ?? []) if ((t.by === me.id || t.with === me.id) && t.status !== "declined") put(t.by === me.id ? t.with : t.by, "partner", t.at);
  for (const c of connectedPairs(s.grow)) if (c.by === me.id || c.to === me.id) put(c.by === me.id ? c.to : c.by, "asked", c.yes);
  // Only fractionals still on Merlin and in view: one who left, hid, or is blocked either way counts no longer.
  for (const id of [...out.keys()]) {
    const ok = pairOk(seed, s, me.id, id) || (out.get(id)!.why === "partner" && T.memberIndex(seed, s).byId.has(id) && !s.closures?.[id] && !isTest(seed, s, id));
    if (!ok) out.delete(id);
  }
  return out;
}
