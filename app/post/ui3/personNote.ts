/**
 * The note to one person, and the person a page means by a name, with no page around them: pure, so the note sheets
 * (PersonCard.tsx, CompanyPeople.tsx, NextStepSheet.tsx) and Home's own day on the server (lib/homeNote.ts) write one and
 * the same note.
 */
import type { Me, PersonRec } from "@/lib/tableTypes";
import type { KnownPersonView, KnownView } from "@/lib/paths/types";
import type { RadarRow } from "@/lib/radar/types";
import type { Move } from "@/lib/moves";
import { buyerCtx, fromGoogle, personNoteMove } from "@/lib/moves";
import { companyStory, peerTieOf } from "@/lib/outreachStory";
import { tieOf } from "@/lib/warmNote";
import { normalizeHq } from "@/lib/geo";
import { shown, type CoInfo } from "../model";
import type { Card, CardCo } from "./personModel";
import type { PersonRef } from "./PersonCard";
import { coTitle, openRole } from "./model";
import { contactDecides, nameKey, peerLine, seatOfName, type SeatLine } from "./coIntel";

/**
 * The one drafted note for a person (lib/moves personNoteMove), on every page: the company page, Companies,
 * Warm Paths and My Network write the same note to the same person. Someone the member knows ("know", or a first
 * touch when they haven't met), else the person on the record ("buyer"). To is any address the member can see: their
 * own contacts first, else an email they unlocked. The open role in the member's function is the "why now". Null at a
 * locked company.
 */
export function personNote(
  me: Pick<Me, "function" | "proof">,
  i: CoInfo | null,
  p: PersonRec | null,
  k: KnownPersonView | null,
  rec: { name: string; title: string | null; rel: string | null } | null,
  opts: {
    intro?: boolean;
    why?: string | null;
    /** An address the member's own Clay found for them (private to the member). */
    email?: string | null;
    /** The card's signal as a clause after the company's name, and the member's recent work: the warm note's (lib/warmNote.ts). */
    signal?: string | null;
    recent?: string | null;
  } = {},
): { m: Move; row: RadarRow } | null {
  if (!i || i.c.hidden) return null;
  const em = p?.cells.email;
  const email = k?.email || (em?.s === "value" && em.v ? em.v : opts.email || (em?.s === "locked" ? "locked" : null));
  const r = openRole(i, me.function ?? null);
  const role = r && r.mine ? { seatId: r.e.id, title: r.title } : null;
  // A seat of theirs at this company: a peer's note (lib/outreachStory.ts peerNote), on their card as on every page.
  const held = k ? seatOfName(i, k.name) : null;
  return personNoteMove({
    company: { id: i.c.id, name: i.c.name },
    // Someone in the member's own network: the dated tie on file and where they came from, for the warm note and its no-email line.
    known: k
      ? { name: k.name, title: k.title, email: k.email, warmth: k.warmth, last: k.last, why: k.why, google: fromGoogle(k.src), dm: contactDecides(k.title, i, me.function), warm: tieOf(k), src: [...k.src], ...(k.gsrc?.length ? { gsrc: [...k.gsrc] } : {}), profile: k.profile, record: k.record }
      : null,
    record: !k && p && rec ? { id: p.id, engagementId: p.engagementId, name: rec.name, title: rec.title, rel: rec.rel } : null,
    email,
    role,
    ctx: buyerCtx(i.c, me, null),
    intro: opts.intro,
    why: opts.why,
    seat: held ? { id: held.id, fn: held.fn, now: held.active, ...(held.undated ? { undated: true as const } : {}) } : null,
    tie: k ? peerTieOf(k) : undefined,
    signal: opts.signal ?? null,
    recent: opts.recent ?? null,
    // What the note is written from (lib/outreachStory.ts): the company's triggers and facts on the member's own record.
    story: companyStory(i.c, null, me.function ?? null, Date.now(), { proof: me.proof ?? null }),
  });
}

/** A note to them from their card: the same note as every other page's (personNote). `email`: an address the member's own Clay found. */
export function noteOf(me: Pick<Me, "function" | "proof">, card: Card, i: CoInfo | null, p: PersonRec | null, k: KnownPersonView | null, email: string | null = null): { m: Move; row: RadarRow } | null {
  if (!card.named) return null;
  return personNote(me, i, p, k, { name: card.label, title: card.title, rel: card.rel }, { email });
}

/** The record and the member's own contact a ref points at. */
export function resolvePerson(r: PersonRef, known: Pick<KnownView, "people" | "invited"> | null | undefined, byId: { get(id: string): CoInfo | undefined }): { i: CoInfo | null; p: PersonRec | null; k: KnownPersonView | null; e: CoInfo["people"][number]["e"]; fact: string | null } {
  const people = known?.people ?? [];
  let k = r.knownKey ? people.find((x) => x.key === r.knownKey) ?? null : null;
  // Someone on a path by name: the member's own contact of that name (at that company first), wherever they work.
  // Names compared loosely (case, accents, spacing); a contact Merlin couldn't place at a company still matches by name there.
  const nk = r.named && r.label ? nameKey(r.label) : "";
  const same = (x: KnownPersonView) => !x.away && nameKey(x.name) === nk;
  if (!k && nk) k = people.find((x) => same(x) && (!r.companyId || x.company === r.companyId)) ?? people.find((x) => same(x) && (!r.companyId || !x.company)) ?? null;
  const coId = r.companyId ?? k?.company ?? null;
  const i = coId ? byId.get(coId) ?? null : null;
  const recId = r.recordId ?? k?.record ?? null;
  let hit = i && recId ? i.people.find((x) => x.p.id === recId) ?? null : null;
  if (!hit && i && nk) hit = i.people.find((x) => x.p.cells.name?.s === "value" && nameKey(x.p.cells.name.v) === nk) ?? null;
  if (!k && hit) {
    const hk = nameKey(hit.p.cells.name?.s === "value" ? hit.p.cells.name.v : "");
    k = people.find((x) => x.record === hit!.p.id) ?? (hk ? people.find((x) => !x.away && nameKey(x.name) === hk && (!x.company || x.company === i!.c.id)) ?? null : null);
  }
  return { i, p: hit?.p ?? null, k, e: hit?.e ?? null, fact: !k && hit ? known?.invited?.find((x) => x.record === hit!.p.id)?.fact ?? null : null };
}

/** The member's own contact for a seat's fractional. */
export function knownHolder(known: KnownView | null | undefined, i: CoInfo, s: Pick<SeatLine, "id" | "name">): KnownPersonView | null {
  if (!known || !s.name || i.c.hidden) return null;
  const all = [...(known.holders ?? []), ...known.people].filter((x) => !x.away);
  const nk = nameKey(s.name);
  return all.find((x) => x.seats?.includes(s.id)) ?? all.find((x) => !!nk && nameKey(x.name) === nk && (x.company === i.c.id || !!x.seats?.length)) ?? null;
}

/** Their email, when a person on file here has the seat holder's name and the member can see that email. */
export function emailOnFile(people: PersonRec[], name: string): string | null {
  const k = nameKey(name);
  for (const p of people) {
    const n = p.cells.name;
    const m = p.cells.email;
    if (n?.s === "value" && nameKey(n.v) === k && m?.s === "value") return m.v;
  }
  return null;
}

/** A seat holder as a Move, for the note (Message on Merlin, Invite to connect): only a name the record shows. */
export function holderDraft(i: CoInfo, s: SeatLine, act: "merlin" | "invite", known: KnownPersonView | null = null, own: string | null = null): { m: Move; row: RadarRow } {
  const base = { id: i.c.id, name: i.c.name, hidden: false, facts: "", hiring: false, open: null, band: null, why: "", title: "", line: "" };
  const file = s.name ? emailOnFile([...s.e.people, ...i.c.people], s.name) : null;
  // Their address on file, else the member's own for them; and how well they know them, from their own contacts alone.
  const mine = file ? null : known?.email ?? own;
  const tie = peerTieOf(known);
  const email = file ?? mine;
  // Someone in the seat now: the catch-up note, on Merlin when they are a member, else from the member's own mail.
  const invite = act === "invite" && !peerLine(s);
  return {
    m: { ...base, way: { kind: "holder", seatId: s.id, fn: s.fn, role: s.role, name: s.name, member: s.member, invite: s.invite, email, ...(s.active ? { now: true } : s.undated ? { undated: true as const } : {}), tie, ...(mine ? { own: true as const } : {}) }, do: invite ? "holderInvite" : "holderMessage" },
    row: { id: i.c.id, kinds: [], lines: [] },
  };
}

/** The company as the card may show it. */
export function cardCo(i: CoInfo): CardCo {
  const g = normalizeHq(shown(i.c.cells.hq));
  return { id: i.c.id, words: coTitle(i), locked: !!i.c.hidden, own: !!i.c.added || i.engs.some((e) => e.yours), country: g.country, region: g.region };
}
