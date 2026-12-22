/**
 * What a scheduled email may be made from (owner, Dec 22, 2026; Privacy 1.8). Until the member says yes (lib/policy/names.ts)
 * nothing from their Google account is in one: no name, no count, no "someone you know", no pick or order that rests on it.
 * So the email isn't made and then cleaned: it is made from Merlin as it would be had they never connected Google
 * (lib/table.ts asideState), from their LinkedIn and contacts files, their seats and their Merlin connections. What two
 * sources say stays on the strength of the other one.
 *
 * After yes their own Google is read as everywhere in Merlin, and what is named is lib/inviteMonthly.ts's and run.ts's rules.
 * Another member's Google never reaches this member's email, whoever said yes.
 */
import { membersInContacts } from "../grow";
import type { MemberNetwork } from "../google/types";
import { contactsConnected } from "../google/types";
import { linksOf } from "../paths/links";
import { sightFromOf } from "../paths/layers";
import { forgetSource } from "../paths/plan";
import { forgetGoogle, type PipelineLog } from "../pipeline";
import { policyLive } from "../policy/core";
import { nameYes } from "../policy/names";
import { asideState, readingAside, tableInternals as T, type AsideParts, type Member, type Seed, type State } from "../table";

type Nets = Record<string, MemberNetwork>;
const netsOf = (s: State): Nets => (s as { network?: Nets }).network ?? {};

/** The member's own address, proven: on file from the start, or the link that finished joining went to it. */
export const provenAddress = (seed: Seed, s: State, id: string) => seed.members.some((m) => m.id === id) || !!s.members.find((m) => m.id === id)?.proven;
/** May an email to this member rest on their own Google account now? Their yes, on the account connected now, once the policy that says so is in effect. */
export const mayNameGoogle = (seed: Seed, s: State, id: string, nowMs: number) => policyLive(s.grow, nowMs) && contactsConnected(netsOf(s)[id]) && nameYes(s, id) && provenAddress(seed, s, id);

export interface Own {
  /** The state the email is made from. */
  s: State;
  /** The member's own Google is in it: asked about again right before the email goes. */
  google: boolean;
  /** Everything read inside is that state. */
  in: <T>(f: () => Promise<T>) => Promise<T>;
}

export async function ownRead(seed: Seed, s: State, m: Member, nowMs: number): Promise<Own> {
  const nets = netsOf(s);
  const plain: Own = { s, google: false, in: (f) => f() };
  const aside = async (parts: AsideParts, google: boolean): Promise<Own> => {
    const v = await asideState(seed, s, parts);
    return { s: v, google, in: (f) => readingAside(v, f) };
  };
  if (mayNameGoogle(seed, s, m.id, nowMs)) {
    // Someone who shares their line of sight with them has a network of their own: that one stays out.
    if (!sightFromOf(s, linksOf(seed, s, m)).some((id) => nets[id])) return { ...plain, google: true };
    return aside({ network: { [m.id]: nets[m.id] } } as AsideParts, true);
  }
  const pairs = (s.grow?.pairs ?? []).filter((p) => p.a === m.id || p.b === m.id);
  const sharers = sightFromOf(s, linksOf(seed, s, m)).some((id) => nets[id]);
  if (!nets[m.id] && !sharers && !pairs.some((p) => nets[p.a] || nets[p.b])) return plain;
  const n = nets[m.id];
  const parts: AsideParts = { network: {} } as AsideParts;
  if (n) {
    // What earlier reads of their Google left elsewhere, taken out as disconnecting takes it out (lib/google forgetIn).
    const people = { names: new Set<string>(), emails: new Set<string>() };
    for (const src of [n.cal, n.con, n.gm, n.claude])
      for (const p of [...Object.values(src?.companies ?? {}).flatMap((c) => c.people ?? []), ...((src as { loose?: { name?: string; email?: string }[] } | undefined)?.loose ?? [])]) {
        if (p.name) people.names.add(p.name.trim().toLowerCase());
        if (p.email) people.emails.add(p.email.trim().toLowerCase());
      }
    const log = s.pipeline?.[m.id];
    if (log) {
      const mine = structuredClone(log) as PipelineLog;
      forgetGoogle(mine, { gmail: true, calendar: true, google: true, ...people });
      parts.pipeline = { ...s.pipeline, [m.id]: mine };
    }
    const routes = (s as { routes?: Parameters<typeof forgetSource>[0] }).routes;
    if (routes?.[m.id]) {
      const mine = { ...routes, [m.id]: { ...routes[m.id] } };
      forgetSource(mine, m.id, "google");
      (parts as { routes?: unknown }).routes = mine;
    }
    // Crystal Ball's kept days and today's free move were ranked with who they know: worked out again without.
    const kept = s.radar?.members?.[m.id];
    if (kept) parts.radar = { ...s.radar!, members: { ...s.radar!.members, [m.id]: { ...kept, days: undefined } } };
    const free = s.moves?.[m.id];
    if (free?.free) {
      const { free: _free, ...rest } = free; // eslint-disable-line @typescript-eslint/no-unused-vars
      parts.moves = { ...s.moves, [m.id]: rest as typeof free };
    }
  }
  if (!pairs.length) return aside(parts, false);
  // "You already know each other" can rest on either one's Google: a pair stays when both have the other without it.
  const bare = await asideState(seed, s, { network: {} } as AsideParts);
  const gone = new Set<unknown>();
  const mine = await membersInContacts(seed, bare, m, nowMs);
  for (const p of pairs) {
    const other = T.memberIndex(seed, bare).byId.get(p.a === m.id ? p.b : p.a);
    if (!other || !mine.has(other.id) || !(await membersInContacts(seed, bare, other, nowMs)).has(m.id)) gone.add(p);
  }
  if (gone.size) parts.grow = { ...s.grow!, pairs: s.grow!.pairs.filter((p) => !gone.has(p)) };
  return aside(parts, false);
}
