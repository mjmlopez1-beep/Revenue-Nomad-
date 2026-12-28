/**
 * What a scheduled email may be made from (owner, Dec 22, 2026; Privacy 1.8). Until the member says yes (lib/policy/names.ts)
 * nothing from their Google account is in one: no name, no count, no "someone you know", no pick or order that rests on it.
 * So the email isn't made and then cleaned: it is made from Merlin as it would be had they never connected Google
 * (lib/table.ts asideState), from their LinkedIn and contacts files, their seats and their Merlin connections. What two
 * sources say stays on the strength of the other one.
 *
 * After yes their own Google is read as everywhere in Merlin, and what is named is lib/inviteMonthly.ts's and run.ts's rules.
 * Another member's Google never reaches this member at all: what one member learns of another comes from uploaded files
 * (lib/paths/index.ts filesContactsOf), so only their own is set aside here.
 */
import type { MemberNetwork } from "../google/types";
import { contactsConnected } from "../google/types";
import { forgetSource } from "../paths/plan";
import { forgetGoogle, type PipelineLog } from "../pipeline";
import { covered } from "../policy/agree";
import { nameYes } from "../policy/names";
import { asideState, readingAside, tableInternals as T, type AsideParts, type Member, type Seed, type State } from "../table";

type Nets = Record<string, MemberNetwork>;
const netsOf = (s: State): Nets => (s as { network?: Nets }).network ?? {};

/** The member's own address, proven: on file from the start, or the link that finished joining went to it. */
export const provenAddress = (seed: Seed, s: State, id: string) => seed.members.some((m) => m.id === id) || !!s.members.find((m) => m.id === id)?.proven;
/** May an email to this member rest on their own Google account now? Privacy 1.8 covers them, and they said yes on the account connected now. */
export const mayNameGoogle = (seed: Seed, s: State, id: string) => covered(s, id) && contactsConnected(netsOf(s)[id]) && nameYes(s, id) && provenAddress(seed, s, id);

export interface Own {
  /** The state the email is made from. */
  s: State;
  /** The member's own Google is in it: asked about again right before the email goes. */
  google: boolean;
  /** Everything read inside is that state. */
  in: <T>(f: () => Promise<T>) => Promise<T>;
}

/** `never`: their Google stays out whatever they said yes to (that yes is for Merlin's emails to them alone). */
export async function ownRead(seed: Seed, s: State, m: Member, nowMs: number, o: { never?: boolean } = {}): Promise<Own> {
  const nets = netsOf(s);
  const plain: Own = { s, google: false, in: (f) => f() };
  const aside = async (parts: AsideParts): Promise<Own> => {
    const v = await asideState(seed, s, parts);
    return { s: v, google: false, in: (f) => readingAside(v, f) };
  };
  if (!o.never && mayNameGoogle(seed, s, m.id)) return { ...plain, google: true };
  const n = nets[m.id];
  if (!n) return plain;
  const parts: AsideParts = { network: {} } as AsideParts;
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
    forgetGoogle(mine, { gmail: true, calendar: true, google: true, ...people, email: true });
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
  return aside(parts);
}
