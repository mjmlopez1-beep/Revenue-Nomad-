/**
 * Keepsakes, worked out: one pass over the parts of the state they read, for every member at once
 * (the tick, lib/keepsakes/index.ts), and the shelves built from what was stored. Pure: the state's
 * parts come in structurally, so the suite runs it on made-up data.
 *
 * Where each count comes from (all data Merlin already stores):
 *   founding  State.members, by `at` (account creation), test members left out: the first FOUNDING_MAX
 *   quill     State.values: the earliest value the member added (`by`) that is still live
 *   giver     State.ledger: credits earned by giving to the exchange, reasons fill, confirm and verify,
 *             delta above 0, never a fill taken back (`undone`) or a confirmation credit taken back
 *             (`back`). Spending never counts against it. Earned the day the running sum crossed a tier.
 *   crystal   State.peers.passes (lib/peers.ts, the pass_lead tool and Refer it): passes `by` the member
 *             that the peer took (status "taken"), dated by `answeredAt`. Earned the day the count crossed a tier.
 *   years     State.members `at`: each full year on Merlin, up to YEARS_MAX
 *   invite    State.inviteJoins (a join through their link, Member.referredBy) and State.grow.invites
 *             with `joined` (an email invite accepted): the first one, test members left out
 *   pod       lib/keepsakes/pods.ts podFounderAt (null until pods exist)
 *   seal      State.reputation: the Reputation Index on file, REP_MIN and up
 */
import { ledgerOf } from "../ledger";
import { CRYSTAL_TIERS, FOUNDING_MAX, GIVER_TIERS, REP_MIN, YEARS_MAX, familyOf, repTier, type KeepsakeWire, type OwnShelf, type PublicShelf } from "./catalog";

/** Bump to work every shelf out again (a new keepsake, a changed rule). */
export const KEEPSAKES_VERSION = 2;

/** RN_KEEPSAKES: off by default. "1", "on" or "true" turns keepsakes on. */
export const keepsakesOn = (env: Record<string, string | undefined> = process.env): boolean => /^(1|on|true)$/i.test(env.RN_KEEPSAKES ?? "");

/**
 * What the tick stores per member: each keepsake earned and when, the referrals taken, the keys the
 * bell was told about, and the keys whose first-earn overlay the member has seen (keepsakeSeen).
 */
export interface KeepRec {
  e: Record<string, string>;
  r: number;
  told: string[];
  seen?: string[];
}
export interface KeepsakesState {
  v: number;
  at: string;
  /** When keepsakes first ran: anything earned before it is on the shelf already, with no overlay (the backfill). */
  since?: string;
  m: Record<string, KeepRec>;
}
/** The Reputation Index on file for a member: the score (0 to 100), the day it was read, and where from. */
export interface RepRec {
  score: number;
  at: string;
  src: "sync" | "admin";
}

/** The parts of the state keepsakes read. */
export interface KeepInput {
  members: { id: string; at: string; test?: unknown }[];
  ledger: { memberId: string; delta: number; reason: string; at: string; undone?: boolean; back?: boolean }[];
  values: Record<string, { by: string; at: string; status: string }>;
  peers?: { passes?: { by: string; to: string; status: string; at: string; answeredAt?: string }[] };
  inviteJoins?: { by: string; invitee: string; at: string }[];
  grow?: { invites?: { by: string; joined?: string; joinedAt?: string }[] };
  reputation?: Record<string, RepRec>;
}

const GIVE = new Set(["fill", "confirm", "verify"]);
const keyMin = (m: Map<string, string>, id: string, at: string) => {
  const was = m.get(id);
  if (!was || at < was) m.set(id, at);
};
/** The same day N years on (UTC). */
const yearsOn = (iso: string, n: number) => {
  const d = new Date(iso);
  d.setUTCFullYear(d.getUTCFullYear() + n);
  return d;
};

/** Every member's keepsakes, in one pass over each part. `podAt`: the pods hook (lib/keepsakes/pods.ts). */
export function computeAll(s: KeepInput, nowMs: number, podAt: (memberId: string) => string | null = () => null): Map<string, { e: Record<string, string>; r: number }> {
  const real = s.members.filter((m) => !m.test && m.at);
  const ids = new Set(real.map((m) => m.id));
  const out = new Map<string, { e: Record<string, string>; r: number }>();
  for (const m of real) out.set(m.id, { e: {}, r: 0 });
  const nowIso = new Date(nowMs).toISOString();

  // Founding member: the first FOUNDING_MAX real members by account creation (ties by id, so the order is stable).
  [...real].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)).slice(0, FOUNDING_MAX).forEach((m) => (out.get(m.id)!.e.founding = m.at));

  // Time on Merlin: each full year, up to YEARS_MAX; only the last one counts on a shelf, but each is kept for its notice.
  for (const m of real)
    for (let n = 1; n <= YEARS_MAX; n++) {
      const d = yearsOn(m.at, n);
      if (d.getTime() > nowMs) break;
      out.get(m.id)!.e[`years:${n}`] = d.toISOString();
    }

  // Quill: the earliest fact the member added that is still live.
  const quill = new Map<string, string>();
  for (const v of Object.values(s.values ?? {})) if (v && v.status === "live" && ids.has(v.by) && v.at) keyMin(quill, v.by, v.at);
  for (const [id, at] of quill) out.get(id)!.e.quill = at;

  // Giver: credits earned by giving, in order; the day the running sum crossed each tier.
  const give = new Map<string, { at: string; d: number }[]>();
  for (const l of ledgerOf(s)) {
    if (!ids.has(l.memberId) || !GIVE.has(l.reason) || !(l.delta > 0) || l.undone || l.back) continue;
    let list = give.get(l.memberId);
    if (!list) give.set(l.memberId, (list = []));
    list.push({ at: l.at, d: l.delta });
  }
  for (const [id, list] of give) {
    list.sort((a, b) => a.at.localeCompare(b.at));
    let sum = 0;
    let t = 0;
    for (const x of list) {
      sum += x.d;
      while (t < GIVER_TIERS.length && sum >= GIVER_TIERS[t]) out.get(id)!.e[`giver:${GIVER_TIERS[t++]}`] = x.at;
    }
  }

  // Referral crystals: passes the member sent that another fractional took.
  const taken = new Map<string, string[]>();
  for (const p of s.peers?.passes ?? []) {
    if (p.status !== "taken" || p.by === p.to || !ids.has(p.by)) continue;
    let list = taken.get(p.by);
    if (!list) taken.set(p.by, (list = []));
    list.push(p.answeredAt ?? p.at);
  }
  for (const [id, list] of taken) {
    list.sort();
    const rec = out.get(id)!;
    rec.r = list.length;
    for (const n of CRYSTAL_TIERS) if (list.length >= n) rec.e[`crystal:${n}`] = list[n - 1];
  }

  // First invite: someone they invited joined (a join through their link, or an email invite accepted).
  const inv = new Map<string, string>();
  const joinedReal = (id: string | undefined) => !!id && ids.has(id);
  for (const j of s.inviteJoins ?? []) if (ids.has(j.by) && j.by !== j.invitee && joinedReal(j.invitee)) keyMin(inv, j.by, j.at);
  for (const g of s.grow?.invites ?? []) if (ids.has(g.by) && g.joined && g.joined !== g.by && joinedReal(g.joined)) keyMin(inv, g.by, g.joinedAt ?? nowIso);
  for (const [id, at] of inv) out.get(id)!.e.invite = at;

  // Pod founder: the hook answers null until pods exist.
  for (const m of real) {
    const at = podAt(m.id);
    if (at) out.get(m.id)!.e.pod = at;
  }

  // The reputation seal: a score on file, REP_MIN and up.
  for (const [id, r] of Object.entries(s.reputation ?? {})) if (ids.has(id) && r && r.score >= REP_MIN && repTier(r.score)) out.get(id)!.e.seal = r.at;
  return out;
}

/** The highest tier earned of a grown keepsake ("giver", "crystal", "years"), as its key. */
const topOf = (e: Record<string, string>, base: string, tiers: readonly number[]) => {
  for (let i = tiers.length - 1; i >= 0; i--) if (e[`${base}:${tiers[i]}`]) return `${base}:${tiers[i]}`;
  return null;
};
const YEARS = [1, 2, 3, 4, 5] as const;
const wire = (rec: KeepRec | undefined, k: string, rep?: RepRec): KeepsakeWire => ({
  k,
  ...(rec?.e[k] ? { at: rec.e[k] } : {}),
  ...(k === "seal" && rep ? { score: rep.score } : {}),
  ...(k.startsWith("crystal:") && rec ? { n: rec.r } : {}),
});

/** A member's card, as other members see it: only what they earned, the highest crystal, book and candle. Empty when nothing is earned. */
export function publicShelf(rec: KeepRec | undefined, rep: RepRec | undefined): PublicShelf | null {
  if (!rec) return null;
  const e = rec.e;
  const keys = [
    e.founding ? "founding" : null,
    topOf(e, "crystal", CRYSTAL_TIERS),
    e.seal && rep && repTier(rep.score) ? "seal" : null,
    topOf(e, "giver", GIVER_TIERS),
    topOf(e, "years", YEARS),
    e.invite ? "invite" : null,
    e.pod ? "pod" : null,
    e.quill ? "quill" : null,
  ].filter((k): k is string => !!k);
  if (!keys.length && !rec.r) return null;
  return { items: keys.map((k) => wire(rec, k, rep)), referrals: rec.r };
}

/**
 * The keepsakes a member earned since keepsakes arrived (`since`) and has not seen: one per family,
 * its highest tier, so three tiers crossed at once pop once. Before `since` is the backfill: never.
 */
export function freshOf(rec: KeepRec | undefined, rep: RepRec | undefined, since: string | undefined): KeepsakeWire[] {
  if (!rec || !since) return [];
  const seen = new Set(rec.seen ?? []);
  const top = new Map<string, string>();
  for (const [k, at] of Object.entries(rec.e)) {
    if (seen.has(k) || at < since) continue;
    if (k === "seal" && !(rep && repTier(rep.score))) continue;
    const f = familyOf(k);
    const was = top.get(f);
    if (!was || Number(k.split(":")[1] ?? 0) > Number(was.split(":")[1] ?? 0)) top.set(f, k);
  }
  return [...top.values()].sort((a, b) => (rec.e[a] < rec.e[b] ? -1 : rec.e[a] > rec.e[b] ? 1 : a.localeCompare(b))).map((k) => wire(rec, k, rep));
}

/**
 * `rep` is undefined while the seal is held back (RN_REPUTATION_SYNC off): then no seal anywhere.
 *
 * The member's own shelf: only what they earned, as their card shows it (a grown keepsake at its
 * highest tier, never one still to reach), the ones they haven't seen yet, and their profile link.
 */
export function ownShelf(rec: KeepRec | undefined, rep: RepRec | undefined, o: { since: string | undefined; rnOperator: string | null; link: boolean }): OwnShelf {
  const pub = publicShelf(rec, rep);
  return { items: pub?.items ?? [], referrals: rec?.r ?? 0, fresh: freshOf(rec, rep, o.since), rnOperator: o.rnOperator, link: o.link };
}

/**
 * The member saw the first-earn overlay for these keys ("Nice"): every earned key of the same family
 * is marked seen, so a lower tier never pops after a higher one. Returns the bell's line ids for them
 * (lib/inbox.ts "keepsake:<key>"), to be marked read: the bell and the overlay never both ask.
 */
export function seeKeepsakes(st: KeepsakesState | undefined, memberId: string, keys: unknown): string[] {
  const rec = st?.m[memberId];
  if (!rec || !Array.isArray(keys)) return [];
  const fams = new Set(keys.filter((k): k is string => typeof k === "string" && k.length <= 40).map(familyOf));
  const add = Object.keys(rec.e).filter((k) => fams.has(familyOf(k)));
  if (!add.length) return [];
  rec.seen = [...new Set([...(rec.seen ?? []), ...add])];
  return add.map((k) => `keepsake:${k}`);
}
