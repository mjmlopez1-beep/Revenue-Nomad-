/**
 * The person card and the give-to-get chips, as data (pure, so the checks read them):
 *
 *   earnOf      what adding one empty fact earns right now, by the server's own rules (lib/table.ts
 *               awardFill): a fact at a company where the member's own new seat waits to be
 *               confirmed earns once it is ("credit after it's checked"); a pick-list answer past
 *               the day's 5 earns nothing (a company the member added or holds a seat at is never
 *               limited); past the day's cap nothing earns. Confirming a fact earns the member
 *               nothing (only the member who added it, once two others confirm), so it is never
 *               offered as a credit.
 *   cardOf      what the shared person card shows, from what the page already has: the record's
 *               own cells (the server's plan and California rules: a name shows only when the cell
 *               holds it, and people in California are never on the record), the member's own
 *               contacts (theirs alone), the company as the member may see it (a locked company is
 *               described, never named), and which actions there are.
 *   rowGives    at most two "Add · +1 credit" chips for a list row, the most valuable first, and
 *               only where adding really earns now.
 */
import type { Cell, Me, PersonRec } from "@/lib/tableTypes";
import type { KnownPersonView } from "@/lib/paths/types";
import { fieldDef } from "@/lib/tableFields";
import { neverWhy } from "@/lib/clay/rules";

/** The company pick-list answers that earn 5 a day (lib/table.ts SELL_FIELDS, app/post/ui.tsx PICK_LIMITED). */
export const PICK_FIELDS = ["sellsTo", "customerSize", "industry", "employees", "revenue", "businessModel", "motion", "dealSize", "salesCycle", "ownership"];
/** A person's details that open after their name (1 credit each). */
export const PERSON_DETAIL_FIELDS = ["email", "phone", "linkedin"] as const;

export type EarnMe = Pick<Me, "earned24h" | "earnCap" | "earnResetsAt" | "sellEarnLeft" | "waitCos">;
export type Earn = "credit" | "later";
/** The chip's words for what adding earns. */
export const EARN_WORDS: Record<Earn, string> = { credit: "+1 credit", later: "credit after it's checked" };

export interface FactAt {
  entity: "company" | "contact";
  field: string;
  /** The company's public id. */
  companyId: string;
  /** A company the member added or holds a seat at (no pick-list limit there). */
  own?: boolean;
}

/** What adding this empty fact earns now, or null when it earns nothing (it can still be added). */
export function earnOf(me: EarnMe, f: FactAt): Earn | null {
  if (me.waitCos?.includes(f.companyId)) return "later";
  if (f.entity === "company" && PICK_FIELDS.includes(f.field) && !f.own && me.sellEarnLeft === 0) return null;
  if (me.earnResetsAt || me.earned24h >= me.earnCap) return null;
  return "credit";
}

const val = (c: Cell | undefined) => (c?.s === "value" && c.v ? c.v : null);

/** The company as the card may show it: its name, or for a locked one its free facts (coTitle). */
export interface CardCo {
  id: string;
  /** The name, or for a locked company what it is ("A SaaS company"). */
  words: string;
  locked: boolean;
  own?: boolean;
  /** Where its HQ is (lib/geo.ts normalizeHq), for who is never sent to Clay. */
  country?: string | null;
  region?: string | null;
}

export type Contact =
  /** On the record and open to the member. `confirm`: another member shared it and the member may confirm it (for no credit). */
  | { k: "value"; v: string; confirm?: boolean }
  /** From the member's own contacts file: theirs alone. */
  | { k: "yours"; v: string }
  /** On file, locked: what opening it costs (Merlin asks first). */
  | { k: "locked"; price: number }
  /** Opens after something else: their name, or the company. */
  | { k: "after"; what: "name" | "company" }
  /** Not on file: the member can add it, and what that earns now (null: no credit today). */
  | { k: "add"; earn: Earn | null }
  /** Not on file and nothing to do here. */
  | { k: "none" };

export interface Card {
  /** Their name, or what they are while it is locked ("Decision maker at a locked company"). */
  label: string;
  named: boolean;
  title: string | null;
  /** Free: how they relate to the company ("Decision maker"). */
  rel: string | null;
  co: CardCo | null;
  /** Their name and title are locked at a company the member can see: one purchase opens both. */
  nameLock: { price: number } | null;
  /** How the member knows them, or the path in: only the member's own facts. */
  how: string[];
  email: Contact;
  phone: Contact;
  linkedin: Contact;
  /** Find with Clay is offered for this field (Clay on for the member, name seen, company open, not on file, not a person Clay is never sent). */
  clay: { email: boolean; phone: boolean };
  /** A fellow member on Merlin (their public id): Message on Merlin. */
  member: string | null;
  /** The record on file (PersonRec.id), when there is one. */
  rec: string | null;
  /** Merlin holds no record of them at an open company: adding them earns. */
  addThem: Earn | null | false;
  acts: {
    /** merlin: Message on Merlin. draft: Draft a note (the member's own voice, nothing sent). gmail: Open in my Gmail as a draft. */
    message: "merlin" | "draft" | "gmail" | null;
    pipeline: boolean;
    openCo: boolean;
  };
}

export interface CardIn {
  me: EarnMe;
  co: CardCo | null;
  /** The record on Merlin, when there is one (its cells are the server's: plan and California rules applied). */
  p?: PersonRec | null;
  /** How the member knows them (their own sources), when they do. */
  known?: KnownPersonView | null;
  /** A path's words for them, where they are on a route the member can see ("Can introduce you", "CFO · decides"). */
  label?: string | null;
  /** The path's label is the person's name (the route shows it), not what they are. */
  named?: boolean;
  sub?: string | null;
  how?: string[];
  /** Clay for this member: on (RN_CLAY, or optin for an admin) and connected. */
  clay?: { on: boolean } | null;
}

const contactOf = (cell: Cell | undefined, named: boolean, coLocked: boolean, earn: Earn | null, own: string | null): Contact => {
  if (own) return { k: "yours", v: own };
  if (!cell) return { k: "none" };
  if (cell.s === "value") return { k: "value", v: cell.v, ...(!cell.mine && !cell.system && !cell.from && !cell.iv && !cell.found ? { confirm: true } : {}) };
  if (coLocked) return { k: "after", what: "company" };
  if (cell.s === "locked") return named ? { k: "locked", price: 1 } : { k: "after", what: "name" };
  if (cell.s === "empty") return named ? { k: "add", earn } : { k: "none" };
  return { k: "none" };
};

/** What the shared person card shows. */
export function cardOf(x: CardIn): Card {
  const co = x.co;
  const coLocked = !!co?.locked;
  const p = x.p ?? null;
  const k = x.known ?? null;
  const recName = val(p?.cells.name);
  const rel = val(p?.cells.relationship);
  // The member's own word for someone they know is theirs to see; a record's name only when its cell holds it; a path's label only when it is a name.
  const name = recName ?? k?.name ?? (x.named && x.label ? x.label : null);
  const named = !!name;
  const atWords = co ? (coLocked ? "a locked company" : co.words) : null;
  const label = name ?? x.label ?? (atWords ? `${rel ?? "Someone"} at ${atWords}` : rel ?? "Someone");
  const title = recName ? val(p?.cells.title) ?? k?.title ?? null : k?.title ?? x.sub ?? null;
  const nameLock = p && !recName && !coLocked && (p.cells.name?.s === "locked" || p.cells.title?.s === "locked") ? { price: 1 } : null;
  const earn = (field: string) => (co && !coLocked ? earnOf(x.me, { entity: "contact", field, companyId: co.id, own: co.own }) : null);
  const ownEmail = !p || p.cells.email?.s !== "value" ? k?.email ?? null : null;
  const ownProfile = !p || p.cells.linkedin?.s !== "value" ? k?.profile ?? null : null;
  const recNamed = !!recName;
  const email = p ? contactOf(p.cells.email, recNamed, coLocked, earn("email"), ownEmail) : ownEmail ? { k: "yours" as const, v: ownEmail } : { k: "none" as const };
  const phone = p ? contactOf(p.cells.phone, recNamed, coLocked, earn("phone"), null) : { k: "none" as const };
  const linkedin = p ? contactOf(p.cells.linkedin, recNamed, coLocked, earn("linkedin"), ownProfile) : ownProfile ? { k: "yours" as const, v: ownProfile } : { k: "none" as const };
  // Clay: one person, by the name the member sees, at a company they see; never a person Clay is never sent (by what the page knows: the company's HQ).
  const clayOk = !!x.clay?.on && !!p && recNamed && !!co && !coLocked && neverWhy({ companyCountry: co.country ?? null, companyRegion: co.region ?? null }) === null;
  const clay = { email: clayOk && p?.cells.email?.s === "empty" && !ownEmail, phone: clayOk && p?.cells.phone?.s === "empty" };
  const how = [...(x.how ?? []), ...(k ? [k.why].filter(Boolean) : [])].filter((s, n, a) => !!s && a.indexOf(s) === n);
  const seenEmail = email.k === "value" || email.k === "yours" ? email.v : null;
  const member = k?.member ?? null;
  const message: Card["acts"]["message"] = member ? "merlin" : co && !coLocked && (named || !!k) ? "draft" : seenEmail ? "gmail" : null;
  const addThem: Card["addThem"] = !p && !!k && !!co && !coLocked ? earnOf(x.me, { entity: "contact", field: "name", companyId: co.id, own: co.own }) : false;
  return {
    label,
    named,
    title,
    rel,
    co,
    nameLock,
    how,
    email,
    phone,
    linkedin,
    clay,
    member,
    rec: p?.id ?? null,
    addThem,
    acts: { message, pipeline: !!co && !coLocked, openCo: !!co },
  };
}

/** One "Add · +1 credit" chip: the fact it adds, its words, and what it earns. */
export interface Give {
  t: { entity: "company" | "contact"; id: string; field: string };
  /** "Add email", "Add revenue". */
  label: string;
  /** Whose fact, where it is a person's ("Owen's email"). */
  who?: string;
  earn: Earn;
}

const DM = /decision maker|hiring/i;
/** A company row's candidates, best first: who decides' email and phone, the facts its fit is missing, then its website and HQ. */
export interface GiveCo {
  id: string;
  hidden: boolean;
  own?: boolean;
  cells: Record<string, Cell>;
  people: { p: PersonRec }[];
  /** The company facts the member's ideal client asks about that are not on file (Trait.fact). */
  fitMissing?: string[];
}
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const factLabel = (entity: "company" | "contact", field: string) => lower(fieldDef(entity, field)?.label ?? field);

/** At most `max` give-to-get chips for a company, only where adding earns now. */
export function rowGives(me: EarnMe, co: GiveCo, max = 2): Give[] {
  if (co.hidden) return [];
  const out: Give[] = [];
  const push = (g: Omit<Give, "earn">, entity: "company" | "contact") => {
    if (out.length >= max || out.some((x) => x.t.id === g.t.id && x.t.field === g.t.field)) return;
    const earn = earnOf(me, { entity, field: g.t.field, companyId: co.id, own: co.own });
    if (earn) out.push({ ...g, earn });
  };
  const named = co.people.filter(({ p }) => !!val(p.cells.name)).sort((a, b) => Number(DM.test(val(b.p.cells.relationship) ?? "")) - Number(DM.test(val(a.p.cells.relationship) ?? "")));
  for (const field of ["email", "phone"] as const)
    for (const { p } of named)
      if (p.cells[field]?.s === "empty") {
        const first = (val(p.cells.name) ?? "").split(/\s+/)[0];
        push({ t: { entity: "contact", id: p.id, field }, label: `Add ${first ? `${first}'s` : "their"} ${field === "email" ? "email" : "phone"}`, who: first }, "contact");
        break;
      }
  for (const field of [...(co.fitMissing ?? []), "website", "hq", "industry", "revenue", "employees"])
    if (co.cells[field]?.s === "empty") push({ t: { entity: "company", id: co.id, field }, label: `Add ${field === "hq" ? "HQ" : factLabel("company", field)}` }, "company");
  return out;
}

/** A person row's chips: their own missing details, once the member sees their name at an open company. */
export function personGives(me: EarnMe, co: CardCo | null, p: PersonRec | null, max = 2): Give[] {
  if (!co || co.locked || !p || !val(p.cells.name)) return [];
  const out: Give[] = [];
  const first = (val(p.cells.name) ?? "").split(/\s+/)[0];
  for (const field of ["email", "phone", "linkedin", "title"]) {
    if (out.length >= max || p.cells[field]?.s !== "empty") continue;
    const earn = earnOf(me, { entity: "contact", field, companyId: co.id, own: co.own });
    if (earn) out.push({ t: { entity: "contact", id: p.id, field }, label: `Add ${first}'s ${field === "linkedin" ? "LinkedIn" : factLabel("contact", field)}`, who: first, earn });
  }
  return out;
}
