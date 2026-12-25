/**
 * "Is this your contact?" (owner, Dec 23, 2026). The member's own contacts often have a name and an address and nothing
 * else: Google keeps people you email that way. When one of them has exactly the full name of a fractional on a seat the
 * member can see, and nothing stronger says they are the same person, Merlin asks once instead of saying "No email yet".
 *
 *   Yes  the address, the warmth, the last contact and the ways in follow, as for any contact Merlin matched itself.
 *   No   kept, and never asked again.
 *   Two or more contacts with that name: which one. Never a guess.
 *
 * The answer is the member's own: it is kept inside their Google data or beside their files (the part each contact came
 * from), goes when those go, is in no answer to anyone else, in no log, and changes nothing on Merlin's shared record.
 */
import { createHash } from "node:crypto";
import { holderNameSteps, likelyHolderSteps, nameMatchKey, peopleOfName, poolOf, selfTest } from "../google";
import { likelyKeys, nameInAddress, readsLike, spelledName } from "../likelyName";
import { mergeCompany, networkIds, networkOn, whenWords, type MemberNetwork, type NetPerson } from "../google/types";
import { ActionError, fractionalInternals as F, tableInternals as T, type Member, type Seed, type State } from "../table";
import { seatNameFor } from "../seatName";
import type { Contact } from "./find";
import { personsOfContact } from "./find";
import { ownDomains, placeContact, placeConnection } from "./place";
import { SAME_MAX, type MemberPaths, type PathsState, type SameAsk, type SameSaid } from "./types";
import { blockedWith } from "./links";
import { directoryOfSteps, worldSteps } from "./world";
import { runSync, STEP_EVERY } from "../radar/steps";

type WithPaths = State & { paths?: PathsState; network?: Record<string, MemberNetwork> };

/** One of the member's own entries with a seat holder's name. `keys`: "g:" Google, "l:" LinkedIn, "c:" their contacts file. */
interface Option {
  keys: string[];
  email: string | null;
  line: string;
  /** The name reads differently ("Bob" and "Robert"), or there is none: asked only when nobody has the exact name. */
  likely?: true;
}
interface Ask {
  /** The seats (internal ids) of the one person on Merlin with this name, at companies the member can see. */
  seats: string[];
  n: string;
  name: string;
  options: Option[];
}

/** Everything the member said about seats, from both places it is kept. */
export const sameSaidOf = (s: State, memberId: string): SameSaid[] => [...((s as WithPaths).network?.[memberId]?.same ?? []), ...((s as WithPaths).paths?.[memberId]?.same ?? [])];

const rowNames = new WeakMap<object, Map<string, number[]>>();
/** A file's rows by name, once a file: 15,000 names are read once, not at every page. */
function byName<R>(rows: readonly R[], nameOf: (r: R) => string): Map<string, number[]> {
  let m = rowNames.get(rows);
  if (m) return m;
  m = new Map();
  rows.forEach((r, i) => {
    const k = nameMatchKey(nameOf(r));
    if (k) m!.set(k, [...(m!.get(k) ?? []), i]);
  });
  rowNames.set(rows, m);
  return m;
}

/** The names of a member's files, read ahead a slice at a time: 15,000 of them never hold a request up. Before asksOf. */
export async function namesReady(s: State, memberId: string): Promise<void> {
  const p = (s as WithPaths).paths?.[memberId];
  const read = async <R extends object>(rows: readonly R[] | undefined, nameOf: (r: R) => string) => {
    if (!rows?.length || rowNames.has(rows)) return;
    const m = new Map<string, number[]>();
    for (let i = 0; i < rows.length; i++) {
      if (i && i % 1000 === 0) await new Promise((r) => setImmediate(r));
      const k = nameMatchKey(nameOf(rows[i]));
      if (!k) continue;
      const at = m.get(k);
      if (at) at.push(i);
      else m.set(k, [i]);
    }
    rowNames.set(rows, m);
  };
  await read(p?.linkedin?.rows, (r) => `${r.f} ${r.l}`);
  await read(p?.csv?.rows, (r) => r.n);
}

const touchOf = (x: NetPerson, nowMs: number): string => (x.last && ((x.meetings ?? 0) > 0 || (x.emails ?? 0) > 0) ? `${(x.meetings ?? 0) > 0 ? "You met" : "You emailed"}, last ${whenWords(x.last.slice(0, 10), nowMs)}` : "In your Google contacts");

/** What to ask the member, worked out from their own sources and the seats they can see by name. `contacts`: who Merlin already matched (contactsOf). */
export const asksOf = (seed: Seed, s: State, m: Member, contacts: readonly Contact[], nowMs = Date.now()): Ask[] => runSync(asksSteps(seed, s, m, contacts, nowMs));
/** asksOf in steps (lib/radar/steps.ts), for a reader that gives the thread back between them. */
export function* asksSteps(seed: Seed, s: State, m: Member, contacts: readonly Contact[], nowMs: number): Generator<void, Ask[]> {
  let at = 0;
  const n = networkOn() ? (s as WithPaths).network?.[m.id] : undefined;
  const p = (s as WithPaths).paths?.[m.id];
  if (!n && !p?.linkedin?.rows.length && !p?.csv?.rows.length) return [];
  const names = yield* holderNameSteps(seed, s);
  yield;
  const w = yield* worldSteps(seed, s, nowMs);
  yield;
  const dir = yield* directoryOfSteps(seed, s);
  yield;
  const own = ownDomains(m.email);
  const self = selfTest(m, n);
  const away = new Set([...(n?.notPeople ?? []).map((k) => `g:${k}`), ...(p?.away ?? [])]);
  const likely = yield* likelyHolderSteps(seed, s);
  const likelyNames = (name: string | null | undefined): string[] => [...new Set(likelyKeys(name).flatMap((x) => [...(likely.get(x) ?? [])]))];
  const found = new Map<string, Option[]>();
  const add = (k: string, o: Option) => {
    if (!o.keys.some((x) => away.has(x))) found.set(k, [...(found.get(k) ?? []), o]);
  };
  yield;
  if (n)
    for (const x of poolOf(n).values()) {
      if ((++at & STEP_EVERY) === 0) yield;
      if (self(x)) continue;
      const k = nameMatchKey(x.name);
      const ks = k && names.has(k) ? [k] : likelyNames(x.name ?? nameInAddress(x.email));
      if (!ks.length) continue;
      const touch = touchOf(x, nowMs);
      for (const y of ks) add(y, { keys: [`g:${x.key}`], email: x.email?.toLowerCase() ?? null, line: k === y ? touch : `${x.name ?? "No name on this one"}. ${touch}`, ...(k === y ? {} : { likely: true }) });
    }
  // Someone at the company itself with a first name only, or an address alone, who reads like a fractional on a seat there.
  if (n) {
    const g = T.graph(seed, s);
    for (const id of networkIds(n)) {
      if ((++at & STEP_EVERY) === 0) yield;
      const here = w.seatsAt.get(id);
      if (!here?.length) continue;
      const holders = new Map<string, string>();
      for (const x of here) {
        const v = T.live(g.engagements.get(x.id)!, s, "operator");
        const k = nameMatchKey(v);
        if (v && k) holders.set(k, v);
      }
      for (const x of mergeCompany(n, id)?.people ?? []) {
        if (self(x) || nameMatchKey(x.name) || (!x.name && spelledName(x.email))) continue;
        for (const [k, v] of holders) if (readsLike(x, v) && !(found.get(k) ?? []).some((o) => o.keys.includes(`g:${x.key}`))) add(k, { keys: [`g:${x.key}`], email: x.email?.toLowerCase() ?? null, line: touchOf(x, nowMs), likely: true });
      }
    }
  }
  const li = p?.linkedin?.rows ?? [];
  const csv = p?.csv?.rows ?? [];
  const liBy = byName(li, (r) => `${r.f} ${r.l}`);
  const csvBy = byName(csv, (r) => r.n);
  // A likely name in the files: "Liz" where the seat says "Elizabeth". Only names the files hold once each are read.
  for (const [by, file] of [[csvBy, "c"], [liBy, "l"]] as const) for (const [k, rows] of by) {
    if ((++at & STEP_EVERY) === 0) yield;
    if (names.has(k)) continue;
    const i = rows[0];
    const name = file === "c" ? csv[i].n : `${li[i].f} ${li[i].l}`;
    for (const y of likelyNames(name)) {
      const c = file === "c" ? placeContact(w, dir, own, csv[i]) : placeConnection(w, dir, own, m.id, li[i]);
      // Without an address a likely name in a connections file brings the member nothing: not worth a question.
      if (c.email) add(y, { keys: [c.key], email: c.email, line: `${name}. ${file === "c" ? "In your contacts file" : "Your LinkedIn connection"}`, likely: true });
    }
  }
  for (const k of names.keys()) {
    if ((++at & STEP_EVERY) === 0) yield;
    for (const i of liBy.get(k) ?? []) {
      const c = placeConnection(w, dir, own, m.id, li[i]);
      add(k, { keys: [c.key], email: c.email, line: li[i].d ? `LinkedIn connection since ${li[i].d!.slice(0, 4)}` : "Your LinkedIn connection" });
    }
    for (const i of csvBy.get(k) ?? []) {
      const c = placeContact(w, dir, own, csv[i]);
      add(k, { keys: [c.key], email: c.email, line: "In your contacts file" });
    }
  }
  if (!found.size) return [];
  const said = sameSaidOf(s, m.id);
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  yield;
  const known = F.knownCompanies(g, s, idx, m);
  yield;
  const matched = new Set<string>();
  // Entries the member already gave to one person of that name are not offered for another.
  const taken = new Set(said.filter((x) => x.yes).flatMap((x) => x.keys));
  for (const c of contacts) {
    if ((++at & STEP_EVERY) === 0) yield;
    if (c.email && (c.seats?.length || (c.nameKey && (found.has(c.nameKey) || likelyNames(c.name).some((x) => found.has(x))))))
      for (const x of personsOfContact(w, c)) {
        if (c.email) matched.add(x);
      }
  }
  const blocked = blockedWith(s, m.id);
  const out: Ask[] = [];
  for (const [k, raw] of found) {
    if ((++at & STEP_EVERY) === 0) yield;
    // Each person of that name the records prove is their own question. Records nothing links are one question, and the yes
    // covers them all (lib/google peopleOfName).
    for (const { seats: ids } of peopleOfName(seed, s, k)) {
    const people = new Set(ids.map((id) => w.seats.get(id)?.person ?? id));
    if ([...people].every((x) => matched.has(x)) || people.has(w.personOfMember.get(m.id) ?? "")) continue;
    // Someone on either side of a block with the member: nothing is asked, and nothing says why.
    if ([...people].some((x) => blocked.has(w.persons.get(x)?.member ?? ""))) continue;
    const seats = ids.filter((id) => {
      const e = g.engagements.get(id);
      return !!e && known.has(e.companyId) && !!seatNameFor(g, s, m, id, idx);
    });
    if (!seats.length || said.some((x) => x.n === k && ids.includes(x.seat))) continue;
    // One person in several of their sources is one choice: the same address, or one entry without any beside the only address.
    const opts: Option[] = [];
    const exact = raw.some((x) => !x.likely);
    for (const o of raw.filter((x) => !exact || !x.likely).filter((x) => !x.keys.some((y) => taken.has(y))).sort((a, b) => Number(!a.email) - Number(!b.email))) {
      const same = o.email ? opts.find((x) => x.email === o.email) : null;
      if (same) same.keys.push(...o.keys);
      else opts.push({ ...o, keys: [...o.keys] });
    }
    const mails = opts.filter((o) => o.email);
    const bare = opts.filter((o) => !o.email);
    if (mails.length === 1 && bare.length === 1) {
      mails[0].keys.push(...bare[0].keys);
      opts.splice(opts.indexOf(bare[0]), 1);
    }
    const name = seatNameFor(g, s, m, seats[0], idx);
    if (name && opts.length) out.push({ seats, n: k, name, options: opts });
    }
  }
  return out;
}

const token = (memberId: string, seat: string, o: Option) => createHash("sha256").update(`${memberId}|${seat}|${o.keys[0]}`).digest("base64url").slice(0, 16);

/** The questions as the member's page gets them: public seat ids, their own addresses, one-way tokens. */
export const askViews = (m: Member, asks: readonly Ask[]): SameAsk[] =>
  asks.map((a) => ({ seats: a.seats.map((id) => T.pubId(id)), name: a.name, options: a.options.map((o) => ({ token: token(m.id, a.seats[0], o), email: o.email, line: o.line })) }));

const parts = (keys: readonly string[]) => ({ google: keys.filter((k) => k.startsWith("g:")), files: keys.filter((k) => !k.startsWith("g:")) });

/** The member's answer, written where each contact came from. `pick`: the option's token, or null for No. */
export function saySame(d: State, m: Member, asks: readonly Ask[], seatPub: string, pick: string | null, at: string): string {
  const a = asks.find((x) => x.seats.some((id) => T.pubId(id) === seatPub));
  if (!a) throw new ActionError("That contact isn't waiting for an answer any more. Refresh the page.");
  const yes = pick === null ? null : a.options.find((o) => token(m.id, a.seats[0], o) === pick);
  if (pick !== null && !yes) throw new ActionError("That contact isn't in what you brought in any more. Refresh the page.");
  const { google, files } = parts(yes ? yes.keys : a.options.flatMap((o) => o.keys));
  const say = (keys: string[]): SameSaid => ({ seat: a.seats[0], n: a.n, keys, yes: !!yes, at });
  const net = (d as WithPaths).network?.[m.id];
  if (google.length && net) net.same = [...(net.same ?? []), say(google)].slice(-SAME_MAX);
  if (files.length) {
    const p: MemberPaths = (((d as WithPaths).paths ??= {})[m.id] ??= {});
    p.same = [...(p.same ?? []), say(files)].slice(-SAME_MAX);
  }
  return a.seats[0];
}

/** Take an answer back: Merlin asks again. */
export function unsaySame(d: State, memberId: string, seatPub: string, seatsOfName: (seat: string) => readonly string[]): void {
  const hit = (x: SameSaid) => seatsOfName(x.seat).some((id) => T.pubId(id) === seatPub);
  for (const at of [(d as WithPaths).network?.[memberId], (d as WithPaths).paths?.[memberId]]) {
    if (!at?.same) continue;
    at.same = at.same.filter((x) => !hit(x));
    if (!at.same.length) delete at.same;
  }
}

/** What a deleted file leaves: nothing said about a contact that was only in it. `prefix`: "l:" or "c:". */
export function forgetSame(p: MemberPaths, prefix: "l:" | "c:"): void {
  if (!p.same) return;
  p.same = p.same.map((x) => ({ ...x, keys: x.keys.filter((k) => !k.startsWith(prefix)) })).filter((x) => x.keys.length);
  if (!p.same.length) delete p.same;
}
