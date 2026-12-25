/**
 * The companies a warm path opens for a member (the owner's decision, 2026-12-10: "Warm Paths should open locked
 * companies on free as an incentive to get Fractionals to upload their connections and invite fractionals to platform
 * and connect with them"). lib/table.ts knownCompanies reads this, so a company opened here is the member's like one
 * they added to: named everywhere, no credit spent, none refunded. Nothing is stored: when the path goes (the file
 * deleted, the person set aside, the fractional gone or no longer connected), the company locks again unless it is
 * theirs for another reason.
 *
 * What counts as a real warm path (the rule, said once here):
 *
 *   1. Someone in the member's own file (their LinkedIn connections or their contacts CSV) who is a person Merlin has
 *      on file AT that company, matched the way the path finder matches people (lib/paths/find.ts: precisely, never a
 *      name alone): the same LinkedIn profile as a person record there, or the same name at the same company as
 *      exactly one person record or one named seat holder there.
 *   2. A fractional on Merlin the member is connected with, both ways (lib/paths/links.ts: each has the other in the
 *      file they uploaded, or one joined from the member's invite, or a lead one of them referred was taken, or they are on a
 *      team together), who holds or held a seat there: their own seats, never a name match.
 *   3. Someone they know there from their connected Google account (lib/google/types.ts networkKnown, which
 *      knownCompanies already read before this).
 *
 * What does NOT open a company (it stays a count, "You know someone at N locked companies"):
 *   - a file row matched to a company by the company's name or website alone, when Merlin has no record of that person
 *     there. A company name is all it takes to write such a row, so a made-up file of company names would open the
 *     whole table (the paid plans sell "every company open"). The person has to be on Merlin's record too.
 *   - an invitation still pending on LinkedIn (not a connection), a member the member only messaged, referred a lead to
 *     or asked to team up (one-sided: anyone can do that to everyone in the directory), a second-degree way in
 *     ("someone you know can introduce you"), a connection's line of sight, and "you could invite someone".
 *   - a fractional who keeps out of view (hid their name or said no to the directory): their seats open nothing.
 */
import { Room } from "../room";
import { fractionalInternals as F, isCommittedState, tableInternals as T, type Member, type Seed, type State } from "../table";
import type { World, WLeader } from "./find";
import { connectedPairs, pairsOf } from "../growCore";
import { linksOf, pairOk } from "./links";
import { nameCo, personKey } from "./match";
import { ownDomains, pathsOn, placeConnection, placeContact } from "./place";
import type { MemberPaths, PathsState } from "./types";
import { directoryOfSteps, worldSteps } from "./world";
import { runSliced } from "../radar/steps";
import { each, runSync, type Steps } from "../stepping";

export interface WarmOpens {
  /** Internal company id -> through the member's own file (rule 1). */
  files: Set<string>;
  /** Internal company id -> the connected fractionals who hold or held a seat there (rule 2, member ids). */
  links: Map<string, string[]>;
  /** File people at a company on Merlin by its name or website alone, at companies neither rule opens (internal ids). Counted, never named. */
  nameOnly: Set<string>;
}
const NONE: WarmOpens = { files: new Set(), links: new Map(), nameOnly: new Set() };

/** A person record gives a way in at its own company when the file places them there, or when the record itself says how (find.ts findAll). */
const recordWay = (l: WLeader, companyId: string | null) => l.companyId === companyId || (!!l.seat && (l.rel === "Hiring for the seat" || l.rel === "Reported to")) || l.rel === "Decision maker";

/**
 * Rule 1 for one person of the member's file: the companies where Merlin has that person on file. Pure (the checks
 * call it with a world built by hand).
 */
export function personOpens(w: World, p: { nameKey: string | null; companyId: string | null; slug: string | null }): string[] {
  const out = new Set<string>();
  if (p.slug && !w.caSlugs.has(p.slug)) for (const l of w.leadersBySlug.get(p.slug) ?? []) if (recordWay(l, p.companyId)) out.add(l.companyId);
  if (p.nameKey && p.companyId) {
    const k = nameCo(p.nameKey, p.companyId);
    if ((w.leaderByNameCo.get(k) ?? []).length === 1) out.add(p.companyId);
    if (new Set(w.personByNameCo.get(k) ?? []).size === 1) out.add(p.companyId);
  }
  return [...out];
}

/** The two members took part, each of them: not a lead only one side referred or a team-up only one side asked for. */
export function bothWays(s: State, a: string, b: string): boolean {
  const pair = (x: string, y: string) => (x === a && y === b) || (x === b && y === a);
  if (pairsOf(s.grow).some((p) => pair(p.a, p.b))) return true;
  if (connectedPairs(s.grow).some((c) => pair(c.by, c.to))) return true;
  if ((s.grow?.invites ?? []).some((i) => !!i.joined && pair(i.by, i.joined))) return true;
  if ((s.peers?.invites ?? []).some((i) => !!i.joined && pair(i.by, i.joined))) return true;
  if (s.members.some((m) => !!m.referredBy && pair(m.referredBy, m.id))) return true;
  if ((s.peers?.passes ?? []).some((q) => q.status === "taken" && pair(q.by, q.to))) return true;
  return (s.peers?.teams ?? []).some((t) => t.status === "active" && pair(t.by, t.with));
}

const pathsOf = (s: State, id: string): MemberPaths | undefined => (s as State & { paths?: PathsState }).paths?.[id];

const filesOf = (seed: Seed, s: State, m: Member, nowMs: number): { open: Set<string>; nameOnly: Set<string> } => runSync(filesSteps(seed, s, m, nowMs));
function* filesSteps(seed: Seed, s: State, m: Member, nowMs: number): Steps<{ open: Set<string>; nameOnly: Set<string> }> {
  const open = new Set<string>();
  const nameOnly = new Set<string>();
  const p = pathsOf(s, m.id);
  if (!p?.linkedin?.rows.length && !p?.csv?.rows.length) return { open, nameOnly };
  const w = yield* worldSteps(seed, s, nowMs);
  yield;
  const dir = yield* directoryOfSteps(seed, s);
  yield;
  const own = ownDomains(m.email);
  const mine = personKey(m.name);
  // "Not a relationship": by the file's own key, and by the keys the same person has when their Google contact or their messages lead.
  const away = new Set(p.away ?? []);
  const setAside = (key: string, email: string | null, member: string | null) => away.has(key) || (!!email && away.has(`g:${email}`)) || (!!member && away.has(`m:${member}`));
  const take = (x: { key: string; name: string; email: string | null; companyId: string | null; member: string | null }, slug: string | null) => {
    const nameKey = personKey(x.name);
    if (x.member === m.id || (nameKey && nameKey === mine)) return;
    if (setAside(x.key, x.email, x.member)) return;
    const at = personOpens(w, { nameKey, companyId: x.companyId, slug });
    for (const id of at) open.add(id);
    if (x.companyId && !at.includes(x.companyId)) nameOnly.add(x.companyId);
  };
  yield* each(p.linkedin?.rows ?? [], (r) => take(placeConnection(w, dir, own, m.id, r), r.u ?? null));
  yield* each(p.csv?.rows ?? [], (r) => take(placeContact(w, dir, own, r), null));
  for (const id of open) nameOnly.delete(id);
  return { open, nameOnly };
}

/**
 * How long a member's file answer is kept while their own file and set-aside people read the same (RN_WARM_OPEN_TTL_MS,
 * ten minutes unless set). Working it out needs the whole world (lib/paths/world.ts: every seat and person on file,
 * a third of a second on a table of 7,000 companies), and every table read asks, so it is not worked out again on every
 * change anyone makes. Anything of the member's own (a new file, a deleted one, Not a relationship) is read at once; a
 * person newly on Merlin's record opens their company within this time.
 */
const ttl = () => Math.max(0, Number(process.env.RN_WARM_OPEN_TTL_MS ?? 600_000) || 0);
const fileKept = new Room<{ key: string; at: number; open: Set<string>; nameOnly: Set<string> }>("companies a member's file opens", 5000, 16);
/** What the member's file answer hangs on that is theirs: the files as uploaded, who they set aside, who they are. */
function fileStamp(seed: Seed, s: State, m: Pick<Member, "id" | "name" | "email">): string {
  const p = pathsOf(s, m.id);
  const ends = (rows: { f?: string; l?: string; n?: string }[] | undefined) => (rows?.length ? `${rows.length}:${rows[0].f ?? rows[0].n}:${rows[rows.length - 1].l ?? rows[rows.length - 1].n}` : "");
  const away = p?.away ?? [];
  return [seed.builtAt ?? "", p?.linkedin?.at ?? "", ends(p?.linkedin?.rows), p?.csv?.at ?? "", ends(p?.csv?.rows), away.length, away[away.length - 1] ?? "", m.name, m.email].join("|");
}
function filesKept(seed: Seed, s: State, m: Member, nowMs: number): { open: Set<string>; nameOnly: Set<string> } {
  const p = pathsOf(s, m.id);
  if (!p?.linkedin?.rows.length && !p?.csv?.rows.length) {
    fileKept.delete(m.id);
    return { open: new Set(), nameOnly: new Set() };
  }
  const key = fileStamp(seed, s, m);
  const hit = fileKept.get(m.id);
  if (hit && hit.key === key && nowMs - hit.at < ttl() && nowMs >= hit.at) return hit;
  const f = filesOf(seed, s, m, nowMs);
  const kept = { key, at: nowMs, ...f };
  fileKept.set(m.id, kept);
  return kept;
}
const readying = new Map<string, Promise<void>>();
/**
 * The member's file answer worked out in steps and kept, before a read that asks for it at once: a file of 30,000 people held
 * the thread for half a second, the first time in every ten minutes. Everyone who asks meanwhile waits for the same one.
 * Nothing to do while the last one stands; it is made again a little early (a tenth of its time, a minute at most), so it
 * does not run out between this and the read.
 */
export async function opensReady(seed: Seed, s: State, m: Member, nowMs = Date.now()): Promise<void> {
  const p = pathsOf(s, m.id);
  if (!pathsOn() || !isCommittedState(s) || (!p?.linkedin?.rows.length && !p?.csv?.rows.length)) return;
  const key = fileStamp(seed, s, m);
  const hit = fileKept.get(m.id);
  if (hit && hit.key === key && nowMs - hit.at < ttl() - Math.min(60_000, ttl() / 10) && nowMs >= hit.at) return;
  const k = `${m.id}|${key}`;
  let on = readying.get(k);
  if (!on) {
    on = (async () => {
      // The table's own records first: the steps read them at once.
      await T.prepare(seed, s);
      fileKept.set(m.id, { key, at: nowMs, ...(await runSliced(filesSteps(seed, s, m, nowMs), "opens")) });
    })().finally(() => readying.delete(k));
    readying.set(k, on);
  }
  await on;
}
/** For the checks: forget every kept file answer. */
export const forgetWarmOpens = () => fileKept.clear();

function linksNow(seed: Seed, s: State, m: Member): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const links = linksOf(seed, s, m);
  if (!links.size) return out;
  const g = T.graph(seed, s);
  for (const id of links.keys()) {
    if (!bothWays(s, m.id, id) || !pairOk(seed, s, m.id, id)) continue;
    for (const seat of T.memberSeatIds(g, s, id)) {
      const co = g.engagements.get(seat)?.companyId;
      if (!co || !g.companies.has(co)) continue;
      const l = out.get(co);
      if (!l) out.set(co, [id]);
      else if (!l.includes(id)) l.push(id);
    }
  }
  return out;
}

const memo = new WeakMap<State, Room<WarmOpens>>();
/** While a member's answer is worked out, a question about the same member from inside it reads as "none" (never a loop). */
const busy = new Set<string>();

/**
 * The companies a warm path opens for this member, once per served state. A draft inside an action reads the served
 * state's answer: no action changes a member's file or connections and asks about their locks in the same step, and
 * working it out on a draft would build the draft's whole graph again.
 */
export function warmOpensOf(seed: Seed, s: State, m: Pick<Member, "id" | "name" | "email">, nowMs = Date.now()): WarmOpens {
  if (!pathsOn()) return NONE;
  const from = isCommittedState(s) ? s : (F.stateNow() ?? s);
  let per = memo.get(from);
  if (!per) memo.set(from, (per = new Room(null, 1000, 8)));
  const hit = per.get(m.id);
  if (hit) return hit;
  if (busy.has(m.id)) return NONE;
  busy.add(m.id);
  try {
    const f = filesKept(seed, from, m as Member, nowMs);
    const links = linksNow(seed, from, m as Member);
    // A company gone from the table since the file was read (merged, removed) is no company any more.
    const g = T.graph(seed, from);
    const here = (ids: Set<string>, not?: Map<string, string[]>) => new Set([...ids].filter((id) => g.companies.has(id) && !not?.has(id)));
    const out: WarmOpens = { files: here(f.open), links, nameOnly: here(f.nameOnly, links) };
    per.set(m.id, out);
    return out;
  } finally {
    busy.delete(m.id);
  }
}

/** Every company a warm path opens for the member (internal ids). */
export function warmOpenIds(seed: Seed, s: State, m: Pick<Member, "id" | "name" | "email">): Set<string> {
  const o = warmOpensOf(seed, s, m);
  if (!o.links.size) return o.files;
  const out = new Set(o.files);
  for (const id of o.links.keys()) out.add(id);
  return out;
}

/** Why a company is open to the member through a warm path, or null when no warm path opens it. */
export function warmOpenWhy(seed: Seed, s: State, m: Pick<Member, "id" | "name" | "email">, companyId: string): "know" | "fellow" | null {
  const o = warmOpensOf(seed, s, m);
  return o.files.has(companyId) ? "know" : o.links.has(companyId) ? "fellow" : null;
}
