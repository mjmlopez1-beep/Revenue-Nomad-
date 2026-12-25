/**
 * Invite the fractionals you know, the server's reading of the member's own sources (owner, Dec 16, 2026: "connect the
 * dots"). Every person the member has in their own sources, as sightings (lib/growCandidates.ts SourcePerson):
 *
 *   LinkedIn       every row of their connections file (December 2026 files have names and profile links only)
 *   Google         Contacts, Calendar attendees and Gmail address headers (headers only: never a message's words),
 *                  at companies on Merlin and at none, while RN_GOOGLE=1
 *   Claude/ChatGPT what their own app saved through save_my_network, the people it called fractionals among them
 *   Granola        who was on their calls in the last GRANOLA_DAYS, read now and kept nowhere (RN_GRANOLA=1, connected)
 *   Contacts file  their own CSV
 *
 * and who each one is on Merlin's record: a fractional seat holder by the same profile link, the same address (their
 * own account, Merlin's starter set, their own firm's site), or the same name at their own firm's domain; or a member.
 * Merlin's record is matched only to people the member already has: nobody else is ever named (owner rule). Only the
 * member's own data, read for that member alone; nothing here is kept or shown to anyone else.
 */
import { fractionalInternals as F, tableInternals as T, type Member, type Seed, type State } from "./table";
import { contactsReady } from "./paths";
import { STEP_EVERY, runSliced } from "./radar/steps";
import { personOfContact } from "./paths/find";
import { worldOf, worldReady } from "./paths/world";
import { slugOf } from "./paths/match";
import { blockedWith, hiddenMember, isTest, linksOf, pairOk } from "./paths/links";
import { threadOfConv } from "./peersCore";
import { askOf } from "./growCore";
import { mayKnow } from "./connectAsk";
import { sameSaidOf } from "./paths/same";
import { networkOn, type MemberNetwork, type NetPerson } from "./google/types";
import { nameMayShow, type PersonPlace } from "./california";
import { isFreeMail, isStarterPersonId } from "./starter/types";
import { siteKey } from "./tableFields";
import { domainOfEmail } from "./fractionalSignals";
import { fullNameKey, type SourceKey, type SourcePerson } from "./growCandidates";
import { granolaOn } from "./granola/types";

/** Granola: how far back the calls are read, and at most how many. */
export const GRANOLA_DAYS = 180;
export const GRANOLA_CALLS = 40;
const DAY = 86_400_000;

/** Which of the member's sources Merlin has, and which it could have (the "Find more" row and the empty state). */
export interface SourcesHave {
  linkedin: boolean;
  /** Google connected (Contacts, Calendar). Null: Google isn't on for Merlin. */
  google: boolean | null;
  /** Granola connected. Null: Granola isn't on for Merlin. */
  granola: boolean | null;
  /** The member's Claude or ChatGPT saved their network (save_my_network). Null: not on for Merlin. */
  claude: boolean | null;
  /** The member's Claude or ChatGPT is connected to Merlin, whether or not it has saved their network yet. */
  claudeLinked: boolean;
  csv: boolean;
}

/** A member the member knows from their own sources: offered as "On Merlin, connect" instead of an invite. */
export interface KnownMember {
  id: string;
  name: string;
  initials: string;
  title: string;
  /** Already connected on Merlin (lib/paths/links.ts). */
  linked: boolean;
  /** The member asked to connect, and no yes yet. */
  asked?: true;
  first: string;
  /** Their conversation, when there is one: its id and the words the directory says ("You wrote 2 days ago"). */
  thread?: { id: string; words: string };
}

/** A member as this one may see them: the name members see, and where the two stand (the Fractionals directory's rules). */
export interface MemberSeen {
  id: string;
  name: string;
  first: string;
  connected?: true;
  /** The member asked to connect, and no yes yet ("Request sent"). A "Not now" reads the same: they are never told. */
  asked?: true;
  thread?: { id: string; words: string };
}
export function memberSeen(seed: Seed, s: State, me: Pick<Member, "id">, id: string, nowMs: number): MemberSeen | null {
  if (!mayKnow(seed, s, me, id)) return null;
  const name = T.memberNameById(seed, s, id, me.id);
  const at = (c: { messages: { at: string }[]; createdAt: string }) => c.messages[c.messages.length - 1]?.at ?? c.createdAt;
  const conv = (s.conversations ?? []).filter((c) => (c.a === me.id && c.b === id) || (c.b === me.id && c.a === id)).sort((a, b) => at(b).localeCompare(at(a)))[0];
  const t = conv ? threadOfConv(conv, me.id, nowMs) : undefined;
  return { id: T.pubId(id), name, first: name.split(" ")[0] || name, ...(linksOf(seed, s, me).has(id) ? { connected: true as const } : askOf(s.grow, me.id, id) && !askOf(s.grow, me.id, id)!.yes ? { asked: true as const } : {}), ...(t ? { thread: { id: t.id, words: t.words } } : {}) };
}

/**
 * The member a record is ("r:<record>" or "s:<seat>"): the seats' own link to their account, as every screen reads it.
 * A record id from a page drawn before they joined names its first seat, so it is read by the seat too.
 */
export function memberOfRecord(seed: Seed, s: State, who: string): string | null {
  const g = F.viewGraph(seed, s);
  const { groups, groupOf, byRid } = F.personIndex(g, s);
  if (who.startsWith("s:")) {
    const seat = [...groupOf.keys()].find((id) => T.pubId(id) === who.slice(2));
    return seat ? (groups[groupOf.get(seat)!]?.member ?? null) : null;
  }
  if (!who.startsWith("r:")) return null;
  const rid = who.slice(2);
  const i = byRid.get(rid);
  if (i !== undefined) return groups[i].member;
  return groups.find((x) => x.member && x.seats.some((seat) => F.recordId(null, [seat]) === rid))?.member ?? null;
}

type WithAll = State & { network?: Record<string, MemberNetwork>; paths?: Record<string, { linkedin?: { rows: { f: string; l: string; p?: string; c?: string; e?: string; u?: string; d?: string }[] }; csv?: { rows: { n: string; t?: string; e?: string; c?: string }[] } }> };

/** Who Merlin's record says each person is: seat holders (records) by profile link, address and firm domain + name. */
interface RecordIndex {
  bySlug: Map<string, string>;
  byEmail: Map<string, string>;
  /** firm domain -> full name -> person (p<index>) */
  byFirmName: Map<string, Map<string, string>>;
  /** Seat holders' own firm domains, for the firm-domain signal. Server only. */
  firmDomains: Set<string>;
}

const recordMemo = new WeakMap<State, { seed: Seed; idx: RecordIndex }>();
function recordIndex(seed: Seed, s: State, nowMs: number): RecordIndex {
  const hit = recordMemo.get(s);
  if (hit && hit.seed === seed) return hit.idx;
  const w = worldOf(seed, s, nowMs);
  const g = T.graph(seed, s);
  const bySlug = new Map<string, string>();
  const byEmail = new Map<string, string>();
  const byFirmName = new Map<string, Map<string, string>>();
  const firmDomains = new Set<string>();
  const personOfSeat = (seatId: string | null | undefined) => (seatId ? (w.seats.get(seatId)?.person ?? null) : null);
  // People on file with a seat (Merlin's starter set's seat-holder records, a member's own record): their profile link and address.
  // Only a seat holder's own record ("Seat holder"): a person on a seat as its decision maker or manager is someone else.
  const holderRec = (id: string, rel: string | null | undefined) => isStarterPersonId(id) || /^seat holder$/i.test(String(rel ?? "").trim());
  for (const [slug, leaders] of w.leadersBySlug) {
    const ps = new Set(leaders.filter((l) => holderRec(l.id, l.rel)).map((l) => personOfSeat(l.seat)).filter((p): p is string => !!p));
    if (ps.size === 1) bySlug.set(slug, [...ps][0]);
  }
  for (const c of g.contacts.values()) {
    const p = personOfSeat(c.engagementId);
    if (!p || !holderRec(c.id, T.live(c, s, "relationship"))) continue;
    const e = String(T.live(c, s, "email") ?? "").trim().toLowerCase();
    if (e.includes("@")) byEmail.set(e, p);
  }
  // Seat holders' own firm websites on record (Seed.ownSites by the seat's person key), and addresses found there.
  const keys = T.seedHolderKeys(seed);
  const personOfKey = new Map<string, string>();
  for (const [seatId, k] of keys) {
    const p = personOfSeat(seatId);
    if (p) personOfKey.set(k, p);
  }
  const ownSites = (seed as { ownSites?: Record<string, { site?: string }> }).ownSites ?? {};
  for (const [k, link] of Object.entries(ownSites)) {
    const p = personOfKey.get(k);
    const d = siteKey(link?.site);
    if (!p || !d || d.includes("/") || isFreeMail(d)) continue;
    firmDomains.add(d);
    const seat = w.persons.get(p)?.seats[0];
    const e = seat ? g.engagements.get(seat) : undefined;
    const nk = fullNameKey(e ? T.live(e, s, "operator") : null);
    if (nk) (byFirmName.get(d) ?? byFirmName.set(d, new Map()).get(d)!).set(nk, p);
  }
  for (const [k, own] of Object.entries((s as { ownEmails?: Record<string, { email?: string; pending?: boolean }> }).ownEmails ?? {})) {
    const p = personOfKey.get(k);
    const e = String(own?.email ?? "").trim().toLowerCase();
    if (p && e.includes("@") && !own.pending) byEmail.set(e, p);
  }
  const idx = { bySlug, byEmail, byFirmName, firmDomains };
  recordMemo.set(s, { seed, idx });
  return idx;
}

/** Granola's attendees, read now (never kept), cached a few minutes per member so the sheet and the card read once. */
const granolaCache = new Map<string, { at: number; people: SourcePerson[] }>();
async function granolaPeople(s: State, me: Member, nowMs: number): Promise<SourcePerson[] | null> {
  if (!granolaOn()) return null;
  const { linkOf, endedCallsFor } = await import("./granola");
  if (!linkOf(s, me.id)) return null;
  const hit = granolaCache.get(me.id);
  if (hit && nowMs - hit.at < 10 * 60_000) return hit.people;
  try {
    const calls = await Promise.race([endedCallsFor(me.id, nowMs - GRANOLA_DAYS * DAY, nowMs, GRANOLA_CALLS), new Promise<never>((_, no) => setTimeout(() => no(new Error("slow")), 6000))]);
    const by = new Map<string, SourcePerson>();
    for (const c of calls)
      for (const p of c.with) {
        const e = String(p.email ?? "").trim().toLowerCase();
        if (!e.includes("@")) continue;
        const was = by.get(e);
        if (was) {
          was.meetings = (was.meetings ?? 0) + 1;
          if (!was.last || c.startedAt > was.last) was.last = c.startedAt;
          if (c.title) was.meetTitles = [...(was.meetTitles ?? []), c.title].slice(0, 5);
        } else by.set(e, { src: "granola", name: p.name || null, email: e, title: null, meetings: 1, last: c.startedAt, meetTitles: c.title ? [c.title] : [] });
      }
    const people = [...by.values()];
    granolaCache.set(me.id, { at: nowMs, people });
    if (granolaCache.size > 500) granolaCache.delete(granolaCache.keys().next().value!);
    return people;
  } catch {
    return null;
  }
}
/** For tests: forget Granola's cached attendees. */
export const _granolaCache = granolaCache;

const GOOGLE_SRC: Record<"con" | "cal" | "gm" | "claude", SourceKey> = { con: "contacts", cal: "calendar", gm: "gmail", claude: "claude" };

/** Everyone in the member's own sources as sightings, each matched to Merlin's record where it can be. */
export async function minePeople(
  seed: Seed,
  s: State,
  me: Member,
  nowMs: number,
  o: { granola?: boolean } = {},
): Promise<{ people: SourcePerson[]; firmDomains: Set<string>; have: SourcesHave; members: KnownMember[] }> {
  const S = s as WithAll;
  await worldReady(seed, s, nowMs);
  const w = worldOf(seed, s, nowMs);
  const g = T.graph(seed, s);
  const rec = recordIndex(seed, s, nowMs);
  const groups = F.personIndex(F.viewGraph(seed, s), s).groups;
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const out: SourcePerson[] = [];
  const add = (p: SourcePerson) => out.push(p);

  // 1. The member's LinkedIn connections file: every row, with or without an address.
  const paths = S.paths?.[me.id];
  // In steps, the thread given back between them: a member can bring 40,000 rows.
  let at = 0;
  const net = networkOn() ? S.network?.[me.id] : undefined;
  function* ownRows(): Generator<void, void> {
    for (const r of paths?.linkedin?.rows ?? []) {
      if ((++at & STEP_EVERY) === 0) yield;
      const name = `${r.f ?? ""} ${r.l ?? ""}`.trim();
      const slug = slugOf(r.u ? (r.u.includes("/") ? r.u : `https://www.linkedin.com/in/${r.u}`) : null) ?? r.u ?? null;
      add({ src: "linkedin", file: true, name, email: r.e ?? null, title: r.p ?? null, company: r.c ?? null, slug, last: r.d ?? null, away: !!slug && w.caSlugs.has(slug) });
    }
    for (const r of paths?.csv?.rows ?? []) if ((++at & STEP_EVERY) !== 0 || (yield, true)) add({ src: "csv", file: true, name: r.n, email: r.e ?? null, title: r.t ?? null, company: r.c ?? null });

    // 2. Google (Contacts, Calendar, Gmail headers) and what their own Claude or ChatGPT saved, at companies on Merlin and at none.
    const notThem = new Set(sameSaidOf(s, me.id).filter((x) => !x.yes).flatMap((x) => x.keys));
    if (net)
      for (const k of ["con", "cal", "gm", "claude"] as const) {
        const src = net[k];
        if (!src) continue;
        const one = (p: NetPerson & { domain?: string }, company: string | null) => {
          const notRel = (net.notPeople ?? []).includes(String(p.email ?? p.key ?? "").toLowerCase());
          if (notRel) return;
          add({
            src: GOOGLE_SRC[k],
            ...(k === "con" && p.saved ? { saved: true as const } : {}),
            name: p.name ?? null,
            email: p.email ?? null,
            title: p.title ?? null,
            company: p.org ?? company,
            meetings: p.meetings ?? 0,
            emails: (p.sent ?? 0) + (p.received ?? 0) + (p.emails ?? 0),
            last: p.last ?? null,
            claude: k === "claude" && p.rel === "fractional",
          });
        };
        for (const [cid, co] of Object.entries(src.companies ?? {})) for (const p of co.people ?? []) if ((++at & STEP_EVERY) !== 0 || (yield, true)) one(p, g.companies.get(cid)?.name ?? null);
        for (const p of src.loose ?? []) if ((++at & STEP_EVERY) !== 0 || (yield, true)) one(p, null);
        // Kept for their name alone (a seat holder's, met or written to once): the same person when the member knows them another way.
        // Never one the member said isn't them ("Is this your contact?", lib/paths/same.ts).
        for (const p of src.sameName ?? []) if (!notThem.has(`g:${p.key}`)) one(p, null);
      }
    for (const p of net?.claude?.fractionals ?? []) add({ src: "claude", name: p.name, email: p.email ?? null, title: p.title ?? null, company: p.company ?? null, emails: p.emails ?? 0, last: p.last ?? null, claude: true });
  }
  await runSliced(ownRows(), "mine");

  // 3. Granola: who was on the member's calls (asked only where the caller wants it: the sheet, not every Home draw).
  const gp = o.granola ? await granolaPeople(s, me, nowMs) : null;
  for (const p of gp ?? []) add(p);

  // 4. Their contacts placed at companies on Merlin (lib/paths contactsOf): a seat holder matched there by name and company.
  try {
    for (const c of (await contactsReady(seed, s, me, nowMs)).contacts) {
      if (c.src.includes("messages")) continue;
      const p = personOfContact(w, c);
      if (!p && !c.member) continue;
      add({ src: c.src.includes("linkedin") ? "linkedin" : c.src.includes("csv") ? "csv" : "contacts", name: c.name, email: c.email, title: c.title, slug: c.slug, meetings: c.meetings ?? 0, emails: c.emails ?? 0, last: c.lastMet ?? null, member: c.member ?? null, ...(p ? { record: recordOf(p) } : {}) });
    }
  } catch {
    /* their contacts couldn't be placed: the matches below still count */
  }

  // Who each sighting is on Merlin's record, and the members among them.
  function recordOf(p: string): SourcePerson["record"] {
    const gr = groups[Number(p.slice(1))];
    if (!gr) return null;
    if (gr.member) return null;
    const seatId = w.persons.get(p)?.seats[0];
    const e = seatId ? g.engagements.get(seatId) : undefined;
    const op = e ? T.valueOf(e, s, "operator") : null;
    const geo = e ? T.geoOf(g.companies.get(e.companyId), s) : null;
    const away = !e || !op || !nameMayShow(op as PersonPlace) || geo?.country !== "United States";
    const role = e ? String(T.live(e, s, "role") ?? "").trim() : "";
    const co = e && !T.identityHidden(g, s, idx, tracks, me, e.companyId) ? g.companies.get(e.companyId)?.name : null;
    const why = /fractional|interim|part[- ]time/i.test(role) ? `On Merlin's record as ${/^[aeiou]/i.test(role) ? "an" : "a"} ${role.slice(0, 40)}` : co ? `Held a fractional seat at ${co}` : "On Merlin's record as a fractional";
    return { key: `r:${gr.rid}`, why, away };
  }
  const memberOfPerson = (p: string) => groups[Number(p.slice(1))]?.member ?? null;
  function* matched(): Generator<void, void> {
    for (const x of out) {
      if ((++at & STEP_EVERY) === 0) yield;
      if (x.record || x.member) continue;
      const email = String(x.email ?? "").trim().toLowerCase() || null;
      const m = (email && w.memberByEmail.get(email)) || (x.slug && w.memberBySlug.get(x.slug)) || null;
      if (m && m !== me.id) {
        x.member = m;
        continue;
      }
      if (m === me.id) continue;
      const d = domainOfEmail(email);
      const nk = fullNameKey(x.name);
      const p = (x.slug && rec.bySlug.get(x.slug)) || (email && rec.byEmail.get(email)) || (d && nk ? rec.byFirmName.get(d)?.get(nk) : null) || null;
      if (!p) continue;
      const mem = memberOfPerson(p);
      if (mem) {
        if (mem !== me.id) x.member = mem;
        continue;
      }
      x.record = recordOf(p);
    }
  }
  await runSliced(matched(), "mine");

  // Members the member knows from their own sources: offered as "On Merlin, connect", never as an invite.
  const links = linksOf(seed, s, me);
  const seenM = new Set<string>();
  const members: KnownMember[] = [];
  for (const x of out) {
    const id = x.member;
    if (!id || id === me.id || seenM.has(id)) continue;
    seenM.add(id);
    if (!pairOk(seed, s, me.id, id)) continue;
    const name = T.memberNameById(seed, s, id, me.id);
    const { ownTitle } = await import("./memberName");
    const seen = memberSeen(seed, s, me, id, nowMs);
    members.push({ id: T.pubId(id), name, first: seen?.first ?? name.split(" ")[0], initials: initialsFrom(name), title: ownTitle(s.profiles[id] ?? {}) || "", linked: links.has(id), ...(seen?.asked ? { asked: true as const } : {}), ...(seen?.thread ? { thread: seen.thread } : {}) });
  }
  members.sort((a, b) => Number(a.linked) - Number(b.linked) || a.name.localeCompare(b.name));

  const have: SourcesHave = {
    linkedin: !!paths?.linkedin?.rows?.length,
    google: networkOn() ? !!(net?.google || net?.con || net?.cal) : null,
    granola: granolaOn() ? !!(await import("./granola")).linkOf(s, me.id) : null,
    claude: networkOn() ? !!net?.claude : null,
    claudeLinked: (await (await import("./mcp/oauth")).connectionOf(me.id)).connected,
    csv: !!paths?.csv?.rows?.length,
  };
  return { people: out, firmDomains: rec.firmDomains, have, members };
}

const initialsFrom = (name: string) => {
  const w = name.replace(/[^\p{L}\s'-]/gu, " ").split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w.length > 1 ? (w[w.length - 1][0] ?? "") : "")).toUpperCase() || "?";
};
