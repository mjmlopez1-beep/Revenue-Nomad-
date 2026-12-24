/**
 * The person card and the give-to-get chips, as data (pure, so the checks read them):
 *
 *   earnOf      what adding one empty fact earns right now, by the server's own rules (lib/table.ts
 *               awardFill): a fact at a company where the member's own new seat waits to be
 *               confirmed earns once it is ("credit after it's checked"); a pick-list answer past
 *               the day's 5 earns nothing (a company the member added or holds a seat at is never
 *               limited); past the day's cap nothing earns.
 *   confirmEarnOf  what confirming a value earns: 1 credit where the server says it pays this member
 *               (Cell.pay: a fact another member added, its first 3 confirmers, then 1 each 12
 *               months), within the day's cap, and "credit after it's checked" where the pending
 *               rule holds it.
 *   cardOf      what the shared person card shows, from what the page already has: the record's
 *               own cells (the server's plan and California rules: a name shows only when the cell
 *               holds it, and people in California are never on the record), the member's own
 *               contacts (theirs alone), the company as the member may see it (a locked company is
 *               described, never named), and which actions there are.
 *   rowGives    at most two "Add, earn 1 credit" or "Confirm, earn 1 credit" chips for a list row, the
 *               most valuable first, and only where it really earns now.
 */
import { CONTACT_PRICE, earnsOf } from "@/lib/priceWords";
import { PROVE_HEAD } from "@/lib/confirmWords";
import { junkContact } from "@/lib/junkContact";
import type { Cell, Me, PersonRec } from "@/lib/tableTypes";
import type { KnownPersonView } from "@/lib/paths/types";
import { fieldDef } from "@/lib/tableFields";

/** The company pick-list answers that earn 5 a day (lib/table.ts SELL_FIELDS, app/post/ui.tsx PICK_LIMITED). */
export const PICK_FIELDS = ["sellsTo", "customerSize", "industry", "employees", "revenue", "businessModel", "motion", "dealSize", "salesCycle", "ownership"];
/** A person's details that open after their name. */
export const PERSON_DETAIL_FIELDS = ["email", "phone", "linkedin"] as const;

export type EarnMe = Pick<Me, "earned24h" | "earnCap" | "earnResetsAt" | "sellEarnLeft" | "waitCos">;
export type Earn = "credit" | "later";
/** What confirming this value earns now, or null when it pays nothing (not the member's to be paid for, already verified, or past the cap). */
export function confirmEarnOf(me: EarnMe, companyId: string, cell: Cell | undefined): Earn | null {
  if (cell?.s !== "value" || !cell.pay) return null;
  if (me.waitCos?.includes(companyId)) return "later";
  if (me.earnResetsAt || me.earned24h >= me.earnCap) return null;
  return "credit";
}
/**
 * What adding or confirming earns, said in a sentence ("Add what you know and earn 1 credit once it's checked", the
 * tooltips). On the buttons themselves the reward is the coin, "+1 credit" (owner 2026-12-05: "Instead of earn 1 credit
 * it should just show +1 credit"): see earnMark.
 */
export const EARN_WORDS: Record<Earn, string> = { credit: "earn 1 credit", later: "earn 1 credit once it's checked" };
/** What one tap pays: how many credits, and whether they wait until the member's own seat is checked. */
export interface EarnAmt {
  credits: number;
  later?: boolean;
}
/** The amount an earn chip pays, from the server's rule (earnOf): now or once it's checked. `field`: the missing fact being added (an email or phone CONTACT_EARN); left out, a confirmation, 1. `me`: with less than that left under the day's cap, it pays what is left. */
export const earnAmt = (earn: Earn | null | undefined, field?: string, me?: Pick<Me, "earned24h" | "earnCap">): EarnAmt | null =>
  (earn ? { credits: Math.min(field ? earnsOf(field) : 1, earn === "credit" && me ? Math.max(1, me.earnCap - me.earned24h) : Infinity), later: earn === "later" } : null);
/** "1 credit", "3 credits". */
export const creditsWord = (n: number) => `${n} ${n === 1 ? "credit" : "credits"}`;
/** The reward said aloud: "plus 1 credit", "plus 1 credit once it's checked"; "" when the tap earns nothing. */
export const plusWords = (amt: EarnAmt | null | undefined) => (amt && amt.credits > 0 ? `plus ${creditsWord(amt.credits)}${amt.later ? " once it's checked" : ""}` : "");
/** The button's words with its reward, for its accessible name and plain text: "Add to Merlin, plus 1 credit". */
export const withPlus = (words: string, amt: EarnAmt | null | undefined) => (plusWords(amt) ? `${words}, ${plusWords(amt)}` : words);
/**
 * The props of an earn button (globals.css, "earn buttons"): its coin, "+1 credit" (data-earn, hollow with data-later
 * while it waits for the member's seat to be checked), from the amount itself, never parsed from words; and, given the
 * button's words, its accessible name with the reward ("Add to Merlin, plus 1 credit"). Nothing earned, no coin.
 */
export function earnMark(amt: EarnAmt | null | undefined, words?: string): { "data-earn"?: string; "data-later"?: string; "aria-label"?: string; title?: string } {
  const on = !!amt && amt.credits > 0;
  return {
    ...(on ? { "data-earn": creditsWord(amt.credits) } : {}),
    ...(on && amt.later ? { "data-later": "", title: `Earns ${creditsWord(amt.credits)} once your own seat here is checked.` } : {}),
    ...(words ? { "aria-label": withPlus(words, amt) } : {}),
  };
}

/**
 * The mark on a price that spends credits (globals.css, "spend marks"): "1 credit", never "+1 credit", in its own ember
 * ink with a hairline, so spending never looks like earning (owner audit 2026-12-07: earning and spending a credit read
 * differently everywhere they appear). Nothing spent (free, or 0), no mark.
 */
export function spendMark(credits: number | null | undefined): { "data-spend"?: string } {
  return credits && credits > 0 ? { "data-spend": creditsWord(credits) } : {};
}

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
  /**
   * On the record and open to the member. `confirm`: another member added it and the member may
   * confirm it, with what that earns now ("free": it earns nothing, e.g. already verified). `vat`:
   * when it last counted as verified (YYYY-MM).
   */
  | { k: "value"; v: string; confirm?: Earn | "free"; vat?: string }
  /**
   * From the member's own contacts (Google: their contacts, Gmail's senders and recipients, calendar guests; or their own
   * files): theirs alone, never in the exchange. `src`: "google" when Google gave it. `add`: their record's slot is empty, so
   * the member may add it to Merlin, with what that earns now (false: not here). Nothing is added until they tap.
   */
  | { k: "yours"; v: string; src: "google" | "own"; add: Earn | null | false }
  /** On file, locked: what opening it costs (Merlin asks first). `prove`: an email or phone the member may type in blind ("Have their email?"), "credit" when a match earns. */
  | { k: "locked"; price: number; prove?: "credit" | "free" }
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
  /** The find-email button shows for this field (name seen, company open, not on file), whether or not Clay is connected yet. Who is never sent, the server says on the tap. */
  clay: { email: boolean; phone: boolean };
  /** The member's own contact for them (KnownPersonView.key, and the company they are at), for a find with no record on Merlin. */
  known: { key: string; company: string | null } | null;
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

const contactOf = (cell: Cell | undefined, named: boolean, coLocked: boolean, earn: Earn | null, own: string | null, confirm: Earn | null = null, ownSrc: "google" | "own" = "own"): Contact => {
  // Theirs from their own contacts: Add it to Merlin only into an empty slot on a record whose name they see, at a company they see.
  // An email that reads as made up (example.com, lib/junkContact.ts) stays theirs and is never offered for a credit.
  if (own) return { k: "yours", v: own, src: ownSrc, add: cell?.s === "empty" && named && !coLocked && !junkContact({ email: own }) ? earn : false };
  if (!cell) return { k: "none" };
  if (cell.s === "value") {
    const free = !cell.mine && !cell.system && !cell.from && !cell.iv && !cell.found;
    return { k: "value", v: cell.v, ...(confirm ? { confirm } : free ? { confirm: "free" as const } : {}), ...(cell.vat ? { vat: cell.vat } : {}) };
  }
  if (coLocked) return { k: "after", what: "company" };
  if (cell.s === "locked") return named ? { k: "locked", price: 1, ...(cell.prove ? { prove: cell.prove } : {}) } : { k: "after", what: "name" };
  if (cell.s === "empty") return named ? { k: "add", earn } : { k: "none" };
  return { k: "none" };
};

/** An email or phone: locked at its own price, and shown with no Confirm (confirming earns only blind, perform "proveContact"). */
const noConfirm = (c: Contact): Contact => (c.k === "value" ? { k: "value", v: c.v, ...(c.vat ? { vat: c.vat } : {}) } : c.k === "locked" ? { ...c, price: CONTACT_PRICE } : c);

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
  const conf = (field: string) => (co && !coLocked && p ? confirmEarnOf(x.me, co.id, p.cells[field]) : null);
  const ownSrc: "google" | "own" = k?.src.includes("google") ? "google" : "own";
  // An email or phone the member can see is never confirmed (owner rule, Dec 16, 2026): it is proven blind before it shows.
  const email = p ? noConfirm(contactOf(p.cells.email, recNamed, coLocked, earn("email"), ownEmail, null, ownSrc)) : ownEmail ? { k: "yours" as const, v: ownEmail, src: ownSrc, add: false as const } : { k: "none" as const };
  const phone = p ? noConfirm(contactOf(p.cells.phone, recNamed, coLocked, earn("phone"), null, null)) : { k: "none" as const };
  const linkedin = p ? contactOf(p.cells.linkedin, recNamed, coLocked, earn("linkedin"), ownProfile, conf("linkedin"), ownSrc) : ownProfile ? { k: "yours" as const, v: ownProfile, src: ownSrc, add: false as const } : { k: "none" as const };
  // Clay: one person, by the name the member sees, at a company they see: the same rule as the full record's.
  // Who is never sent (California, outside the US, opted out) is the server's to say, from the person's own
  // location before the company's HQ (lib/clay/rules.ts): the tap answers in words and nothing goes to Clay.
  // Shown whether or not Clay is connected (or on for Merlin): the button then says how to connect it (owner beta, Dec 2026).
  const clayOk = !!p && recNamed && !!co && !coLocked;
  // Email only: Clay is never asked for a phone (lib/clay/types.ts CLAY_FIELDS).
  const clay = { email: clayOk && p?.cells.email?.s === "empty" && !ownEmail, phone: false };
  const how = [...(x.how ?? []), ...(k ? [k.why].filter(Boolean) : [])].filter((s, n, a) => !!s && a.indexOf(s) === n);
  const seenEmail = email.k === "value" || email.k === "yours" ? email.v : null;
  const member = k?.member ?? null;
  const message: Card["acts"]["message"] = member ? "merlin" : co && !coLocked && (named || !!k) ? "draft" : seenEmail ? "gmail" : null;
  // Someone from the member's own import who reads as made up (a Testcontact, an example.com email: lib/junkContact.ts)
  // stays someone they know there, never offered to the shared record for credits (outside test 2026-12-12).
  const addThem: Card["addThem"] = !p && !!k && !!co && !coLocked && !junkContact({ name: k.name, email: k.email }) ? earnOf(x.me, { entity: "contact", field: "name", companyId: co.id, own: co.own }) : false;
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
    known: k && !k.away ? { key: k.key, company: k.company } : null,
    member,
    rec: p?.id ?? null,
    addThem,
    acts: { message, pipeline: !!co && !coLocked, openCo: !!co },
  };
}

/** One give-to-get chip: "Add Owen's email, earn 1 credit" (an empty fact) or "Confirm Owen's email, earn 1 credit" (a fact another member added). */
export interface Give {
  kind: "add" | "confirm";
  t: { entity: "company" | "contact"; id: string; field: string };
  /** "Add email", "Confirm revenue". */
  label: string;
  /** The value confirmed (a confirm chip only), for its tooltip. */
  v?: string;
  /** Whose fact, where it is a person's ("Owen's email"). */
  who?: string;
  earn: Earn;
}

const DM = /decision maker|hiring/i;
/** A company row's candidates, best first: who decides' email and phone, the facts its fit is missing, then its other facts. */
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
const coWord = (field: string) => (field === "hq" ? "HQ" : factLabel("company", field));
const personWord = (field: string) => (field === "linkedin" ? "LinkedIn" : factLabel("contact", field));

/** The chip for one fact, if it earns now: Add where it is empty, Confirm where confirming pays. */
function giveFor(me: EarnMe, companyId: string, own: boolean | undefined, entity: "company" | "contact", id: string, field: string, cell: Cell | undefined, what: string, who?: string): Give | null {
  const t = { entity, id, field };
  if (cell?.s === "empty") {
    const earn = earnOf(me, { entity, field, companyId, own });
    return earn ? { kind: "add", t, label: `Add ${what}`, ...(who ? { who } : {}), earn } : null;
  }
  // A person's email or phone is never confirmed once it shows (owner rule, Dec 16, 2026).
  if (entity === "contact" && (field === "email" || field === "phone")) return null;
  const earn = confirmEarnOf(me, companyId, cell);
  // The value is on the chip where it fits, so the member confirms what they can see (always in its tooltip).
  return earn && cell?.s === "value" ? { kind: "confirm", t, label: `Confirm ${what}${cell.v.length <= 28 ? `: ${cell.v}` : ""}`, v: cell.v, ...(who ? { who } : {}), earn } : null;
}
const COMPANY_GIVES = ["website", "hq", "industry", "revenue", "employees", "sellsTo", "customerSize", "businessModel", "motion", "dealSize", "salesCycle", "linkedin"];

/** At most `max` give-to-get chips for a company, only where adding or confirming earns now. */
export function rowGives(me: EarnMe, co: GiveCo, max = 2): Give[] {
  if (co.hidden) return [];
  const out: Give[] = [];
  const push = (g: Give | null) => {
    if (g && out.length < max && !out.some((x) => x.t.id === g.t.id && x.t.field === g.t.field)) out.push(g);
  };
  const named = co.people.filter(({ p }) => !!val(p.cells.name)).sort((a, b) => Number(DM.test(val(b.p.cells.relationship) ?? "")) - Number(DM.test(val(a.p.cells.relationship) ?? "")));
  for (const field of ["email", "phone"] as const)
    for (const { p } of named) {
      const first = (val(p.cells.name) ?? "").split(/\s+/)[0];
      const g = giveFor(me, co.id, co.own, "contact", p.id, field, p.cells[field], `${first ? `${first}'s` : "their"} ${field}`, first);
      if (g) {
        push(g);
        break;
      }
    }
  for (const field of [...(co.fitMissing ?? []), ...COMPANY_GIVES]) push(giveFor(me, co.id, co.own, "company", co.id, field, co.cells[field], coWord(field)));
  return out;
}

/** A person row's chips: their own details to add or confirm, once the member sees their name at an open company. */
export function personGives(me: EarnMe, co: CardCo | null, p: PersonRec | null, max = 2): Give[] {
  if (!co || co.locked || !p || !val(p.cells.name)) return [];
  const out: Give[] = [];
  const first = (val(p.cells.name) ?? "").split(/\s+/)[0];
  for (const field of ["email", "phone", "linkedin", "title"]) {
    if (out.length >= max) break;
    const g = giveFor(me, co.id, co.own, "contact", p.id, field, p.cells[field], `${first}'s ${personWord(field)}`, first);
    if (g) out.push(g);
  }
  return out;
}

/* ---------- the person view: who they are, how long, why they matter, and how to reach them ---------- */

/**
 * Why a person can't be sent to Clay, as far as the page can tell from the company it sees (lib/clay/rules.ts,
 * the same rule the server applies before anything leaves Merlin): an HQ in California, outside the United
 * States, or not on file (only people known to be in the US are sent). The server also knows a person who
 * opted out, and says so on the tap. Null: nothing here stops it.
 */
export type ClayNever = "california" | "abroad" | "no_hq" | "opted_out";
export function clayNeverOf(co: Pick<CardCo, "country" | "region"> | null | undefined): ClayNever | null {
  if (!co) return null;
  if (!co.country) return "no_hq";
  if (co.country !== "United States") return "abroad";
  if (co.region === "California") return "california";
  return null;
}

/**
 * What the find-email button does for this person's missing work email (it always shows where there is someone to look up):
 *   ready      Clay connected: the button runs it with the member's own Clay
 *   connect    Clay not connected, off for Merlin, or it stopped answering: the button opens a sheet that says how to connect Clay
 *   never      the rules keep them from Clay (California, outside the US, no HQ on file, opted out): the button shows off, with why
 *   no_site    Clay needs the company's website: offer to add it
 *   off        nobody to look up: no name seen, no company open, or a phone (Clay finds work emails only)
 */
export type ClayGate = "ready" | "connect" | "never" | "no_site" | "off";

/**
 * One of three explicit contact states, each with its one action:
 *   have     "You have their email" (on the record and open, the member's own contacts, or found with their Clay):
 *            Draft a note, and Open in Gmail with To, the subject and the note
 *   unlock   "On Merlin: unlock it": on file, locked for this member. `via` self: 1 credit opens it; name: it opens
 *            after their name (1 credit opens name and title); company: it opens with the company
 *   missing  "Not on Merlin yet" (a phone: "No phone yet"): nobody has it. An email: Enrich with Clay as `clay`
 *            allows; both: Add it, and what that earns now (`earn`, false: nothing to add here)
 */
export type ContactState =
  /** `known`: where the member's own copy came from (src "yours"). `add`: Add it to Merlin, with what it earns (false: not here). */
  | { k: "have"; field: "email" | "phone"; v: string; src: "record" | "yours" | "clay"; known?: "google" | "own"; add?: Earn | null | false }
  | { k: "unlock"; field: "email" | "phone"; via: "self" | "name" | "company"; price: number | null; /** "Have their email?": the member may type it in blind (Contact.prove). */ prove?: "credit" | "free"; /** An email on file, locked: the member's own Clay is connected, so "Enrich email" finds it there instead of spending a credit (owner, Dec 18, 2026). Who it looks up. */ clay?: { kind: "p"; id: string } }
  | { k: "missing"; field: "email" | "phone"; clay: ClayGate; never: ClayNever | null; earn: Earn | null | false; /** Who the button looks up: their record, or the member's own contact. */ target?: { kind: "p" | "k"; id: string } | null };

export interface ContactCtx {
  /** What the member's own Clay found for this field, if anything. */
  clayValue?: string | null;
  /** Clay for this member: on (RN_CLAY), connected, and whether it stopped answering. */
  clay?: { on: boolean; connected: boolean; broken?: boolean } | null;
  /** The company's website is on file (Clay looks a person up by it). */
  site?: boolean;
  /** The member's own contact's Clay id (lib/clay/types.ts clayContactId of Card.known.key), for someone with no record. */
  contactId?: string | null;
}

/** The contact state of one field on a person card (cardOf), with Clay as the member has it. */
export function contactState(card: Card, field: "email" | "phone", x: ContactCtx = {}): ContactState {
  const c = card[field];
  if (c.k === "value") return { k: "have", field, v: c.v, src: "record" };
  if (c.k === "yours") return { k: "have", field, v: c.v, src: "yours", known: c.src, add: c.add };
  // What the member's own Clay found: private to them until they add it (owner decision 2026-12-05). `add`: their record's
  // slot is empty, so one tap adds it to Merlin as a typed fact, with what that earns now (false: no record, or no slot).
  if (x.clayValue) return { k: "have", field, v: x.clayValue, src: "clay", add: c.k === "add" ? c.earn : false };
  if (c.k === "locked") {
    // Their email is on Merlin but locked: with the member's own Clay connected, "Enrich email" beside "Unlock email" is
    // the other way to get it (on their Clay credits, never Merlin's). Email only, someone Clay may be asked about, with
    // the company's website on file: the same gate as an empty email's button.
    const ready = !!x.clay?.on && !!x.clay.connected && !x.clay.broken && x.site !== false;
    const clay = field === "email" && ready && card.named && card.rec && card.co && !card.co.locked && !clayNeverOf(card.co) ? { kind: "p" as const, id: card.rec } : null;
    return { k: "unlock", field, via: "self", price: c.price, ...(c.prove ? { prove: c.prove } : {}), ...(clay ? { clay } : {}) };
  }
  if (c.k === "after") return c.what === "name" ? { k: "unlock", field, via: "name", price: card.nameLock?.price ?? 1 } : { k: "unlock", field, via: "company", price: null };
  const earn: Earn | null | false = c.k === "add" ? c.earn : false;
  // The find-email button: a work email only, for someone whose name the member sees at a company they see: their record,
  // else the member's own contact there (kind "k", by their own key: x.contactId). Shown whether or not Clay is connected.
  const target = !card.named || !card.co || card.co.locked ? null : card.rec ? { kind: "p" as const, id: card.rec } : card.known?.company && x.contactId ? { kind: "k" as const, id: x.contactId } : null;
  if (field !== "email" || !target) return { k: "missing", field, clay: "off", never: null, earn };
  const never = clayNeverOf(card.co);
  if (never) return { k: "missing", field, clay: "never", never, earn, target };
  const ready = !!x.clay?.on && !!x.clay.connected && !x.clay.broken;
  if (ready && x.site === false) return { k: "missing", field, clay: "no_site", never: null, earn, target };
  return { k: "missing", field, clay: ready ? "ready" : "connect", never: null, earn, target };
}

/** The state's head, in the member's words: "You have their email", "On Merlin: unlock it", "No email yet", "No phone yet". */
export function contactHead(s: ContactState): string {
  if (s.k === "have" && s.src === "yours") return s.known === "google" ? "In your Google contacts" : "In your own contacts";
  if (s.k === "have") return s.field === "email" ? "You have their email" : "You have their phone";
  // A locked company's person: one line, "Opens with the company" (owner 2026-12-08: never beside "On Merlin: unlock it").
  if (s.k === "unlock" && s.via === "company") return LOCKED_CO_WORDS;
  if (s.k === "unlock" && s.via === "self" && s.prove) return PROVE_HEAD[s.field];
  if (s.k === "unlock") return "On Merlin: unlock it";
  return s.field === "email" ? "No email yet" : "No phone yet";
}

/** Why Clay can't be used for them, plainly (the same words as the server's, lib/clay/types.ts CLAY_WORDS.never). */
export const CLAY_NEVER_WORDS: Record<ClayNever, string> = {
  california: "Merlin never sends people in California to Clay.",
  abroad: "Merlin only looks up people in the United States with Clay.",
  no_hq: "Merlin only sends people it knows are in the United States to Clay, and this company's HQ isn't on file.",
  opted_out: "This person asked not to be on Merlin, so they are never sent to Clay.",
};

/** The one line an email or phone at a locked company shows, with the lock. */
export const LOCKED_CO_WORDS = "Opens with the company";

/** The line under the head: what the state means and what the one action does. "" when the head says it all. */
export function contactSub(s: ContactState, first: string | null): string {
  const who = first ?? "them";
  if (s.k === "unlock" && s.via === "company") return "";
  if (s.k === "have")
    return s.src === "clay"
      ? "Found with your Clay. Private to you until you add it."
      : s.src === "yours"
        ? `Only you see it. ${s.add === false || s.add === undefined ? "It stays yours." : "It isn't on Merlin until you add it."}`
        : "On Merlin and open to you.";
  if (s.k === "unlock" && s.via === "self" && s.prove) return "";
  if (s.k === "unlock")
    return s.via === "self"
      ? `It's on Merlin. ${creditsWord(s.price ?? CONTACT_PRICE)} to open it. Merlin asks before it spends.`
      : s.via === "name"
        ? `It's on Merlin and opens after ${who}'s name: 1 credit opens their name and title first.`
        : "It's on Merlin. Nothing is spent until you say yes.";
  if (s.field === "phone") return "Nobody on Merlin has it yet. Clay finds work emails only, so it isn't asked for a phone.";
  if (s.clay === "ready") return `Nobody on Merlin has it yet. Find ${who}'s email looks it up with your own Clay. Private to you until you add it.`;
  if (s.clay === "connect") return `Nobody on Merlin has it yet. Find ${who}'s work email with your own Clay, or add it if you know it.`;
  if (s.clay === "never") return "Nobody on Merlin has it yet. Add it if you know it.";
  if (s.clay === "no_site") return "Nobody on Merlin has it yet. Clay needs the company's website to look them up, and it isn't on file.";
  return "Nobody on Merlin has it yet.";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2024-03" or "2024-03-14" as a month index, or null. */
const monthOf = (v: string | null | undefined): number | null => {
  const m = /^(\d{4})-(\d{2})/.exec(v ?? "");
  return m && +m[2] >= 1 && +m[2] <= 12 ? +m[1] * 12 + (+m[2] - 1) : null;
};
const spanWords = (months: number) => {
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (months < 1) return "under a month";
  return [y ? `${y} ${y === 1 ? "year" : "years"}` : "", m ? `${m} ${m === 1 ? "month" : "months"}` : ""].filter(Boolean).join(" ");
};

/**
 * How long they have worked there, from a start date on file only: "Since Mar 2024 · 2 years 8 months", or for a
 * seat that ended "Mar 2024 to Jun 2026 · 2 years 3 months". With no start date: "Start date not on file" (never a guess).
 */
export function tenureLine(start: string | null | undefined, end: string | null | undefined, nowMs = Date.now()): string {
  const s = monthOf(start);
  if (s == null) return "Start date not on file";
  const e = monthOf(end);
  const now = new Date(nowMs);
  const to = e ?? now.getUTCFullYear() * 12 + now.getUTCMonth();
  const fmt = (n: number) => `${MONTHS[n % 12]} ${Math.floor(n / 12)}`;
  const span = to >= s ? spanWords(to - s) : null;
  return `${e != null ? (e === s ? fmt(s) : `${fmt(s)} to ${fmt(e)}`) : `Since ${fmt(s)}`}${span ? ` · ${span}` : ""}`;
}

/** What the person view knows about why someone matters as a way in. */
export interface WhyIn {
  /** The member knows them (their own sources), and how ("4 meetings, last in March"). */
  known?: { why: string | null } | null;
  /** The record's free relationship ("Decision maker", "Hiring for the seat", "Reported to"). */
  rel?: string | null;
  title?: string | null;
  /** A leadership title or a decider by relationship. */
  leader?: boolean;
  /** The top of the company (CEO, president, founder). */
  top?: boolean;
  /** A fractional in the member's function would report to them, and why (coIntel reportLine). */
  reportsTo?: { role: string; why: string | null } | null;
  /** A fellow fractional who held a seat there, in words ("who was their fractional CTO until 2026"). */
  seat?: { what: string; active: boolean; undated?: boolean; member: boolean } | null;
  /** A fellow member on Merlin. */
  member?: boolean;
}

/** Why they matter as a way in, most useful first, from facts on file only. */
export function whyTheyMatter(x: WhyIn): string[] {
  const out: string[] = [];
  if (x.known) out.push(`A warm path in: you know them${x.known.why ? ` (${x.known.why.replace(/\.$/, "")})` : ""}.`);
  // In the seat now: a peer, never a way to who decides (lib/paths/ties.ts).
  if (x.seat?.active) out.push(`A fellow fractional, their ${x.seat.what} now${x.seat.member ? ", and on Merlin" : ""}. You can help each other.`);
  // No dates on their seat (lib/seatNow.ts): they may still be there, so a peer too.
  else if (x.seat?.undated) out.push(`A fellow fractional, once their ${x.seat.what}${x.seat.member ? ", and on Merlin" : ""}. You can help each other.`);
  else if (x.seat) out.push(`A warm path in: a fellow fractional, once their ${x.seat.what}. They may know who decides and how the company buys${x.seat.member ? ", and they're on Merlin" : ""}.`);
  if (x.reportsTo) out.push(`A direct path in: a ${x.reportsTo.role} here would report to them${x.reportsTo.why ? ` (${x.reportsTo.why})` : ""}.`);
  const rel = (x.rel ?? "").toLowerCase();
  if (rel === "hiring for the seat") out.push("A direct path in: the hiring leader for the fractional seat.");
  else if (rel === "decision maker") out.push("A direct path in: a decision maker here.");
  else if (rel === "reported to") out.push("A fractional here reported to them, so they have worked with one before.");
  if (x.top && !out.some((s) => s.startsWith("A direct path in"))) out.push(`A direct path in: ${x.title ? `as ${x.title}` : "at the top of the company"}, they decide.`);
  else if (x.leader && !out.some((s) => s.startsWith("A direct path in"))) out.push(`A direct path in: a leader here${x.title ? ` (${x.title})` : ""}.`);
  if (!out.length) out.push(x.title ? `On file here as ${x.title}. Not a decision maker by title, but they can tell you who is.` : "They can tell you who the decision maker is.");
  return out;
}
