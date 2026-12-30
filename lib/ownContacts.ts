/**
 * An email or phone a member brought themselves is theirs, and free: opening it on a record never takes a credit (table.ts
 * "unlock"). Theirs is what their connections file, their contacts file, their Google, what they saved from their own
 * Claude, and their own Clay hold. Google's part is read for that member alone and never kept, shared or counted by name.
 *
 * Before Dec 30, 2026 such an address cost what anyone's does. The log says how many, once a start, in numbers only
 * (ownContactsLine). Giving the credits back is off until RN_OWN_CONTACT_BACK says so, and happens once ever
 * (State.flags.ownContactBack): "1" gives back the sure ones, "all" the unsure ones too.
 */
import { createHmac } from "crypto";
import { PROVE_TRIES, proveNorm, type ProveField } from "./confirmWords";
import { clayOwn } from "./clay";
import { networkOn, type MemberNetwork } from "./google/types";
import type { MemberPaths } from "./paths/types";
import { IMPORTS_DAILY } from "./paths/types";
import { personKey } from "./paths/match";
import { isCommittedState, loadSeed, loadState, tableInternals as T, type Member, type Seed, type State } from "./table";

type WithOwn = State & { network?: Record<string, MemberNetwork>; paths?: Record<string, MemberPaths> };

/** Two addresses are one: no capitals, no spaces, and Gmail's dots and plus tags read as Gmail delivers them. A phone by its digits. */
export const contactKey = (field: ProveField, raw: string): string => (field === "email" ? T.inboxKey(raw.replace(/\s+/g, "")) : proveNorm("phone", raw));

/** When a source held a value, against when it was paid for. */
type When = (paidMs: number) => "before" | "after" | "unsure";
/** One source's date. `mayBeOlder`: it was read before that too (a file uploaded again, Google read again), so it may have held the value earlier. */
const since = (at: string | undefined, mayBeOlder: (paidMs: number) => boolean): When => {
  const ms = Date.parse(at ?? "");
  return (paidMs) => (!Number.isFinite(ms) ? "unsure" : ms <= paidMs ? "before" : mayBeOlder(paidMs) ? "unsure" : "after");
};

/** Every email and phone in a member's own sources, by contactKey, with when each source held it. `withWritten` false: only what they can't have typed. */
function ownOf(s: State, memberId: string, withWritten = true): Record<ProveField, Map<string, When[]>> {
  const out = { email: new Map<string, When[]>(), phone: new Map<string, When[]>() };
  const add = (field: ProveField, raw: string | null | undefined, when: When) => {
    const k = raw ? contactKey(field, raw) : "";
    if (!k || (field === "email" && !k.includes("@"))) return;
    const has = out[field].get(k);
    if (has) has.push(when);
    else out[field].set(k, [when]);
  };
  const p = (s as WithOwn).paths?.[memberId];
  const n = networkOn() ? (s as WithOwn).network?.[memberId] : undefined;
  // Only the newest file is kept. Its earlier uploads are known by their times, and only the last few.
  const uploads = (p?.imports ?? []).map((x) => Date.parse(x));
  const earlier = (paidMs: number) => !uploads.length || uploads.length >= IMPORTS_DAILY || uploads.some((x) => !(x > paidMs));
  for (const file of withWritten ? [p?.csv, p?.linkedin] : []) {
    if (!file) continue;
    const when = since(file.at, earlier);
    for (const r of file.rows) add("email", r.e, when);
  }
  const linked = [n?.google?.connectedAt, n?.gmail?.connectedAt, n?.found].map((x) => Date.parse(x ?? "")).filter(Number.isFinite);
  for (const src of [n?.con, n?.gm, n?.cal, withWritten ? n?.claude : undefined]) {
    if (!src) continue;
    // Read again since: a first read before the payment may have held it, and one with no date can't say.
    const when = since(src.at, (paidMs) => !linked.length || linked.some((x) => x <= paidMs));
    const people = [...Object.values(src.companies ?? {}).flatMap((c) => c.people ?? []), ...(src.loose ?? []), ...(src.sameName ?? [])];
    for (const x of people) add("email", x.email ?? x.key, when);
  }
  for (const r of clayOwn(s, memberId)) {
    const when = since(r.at, () => false);
    add("email", r.email, when);
    add("phone", r.phone, when);
  }
  return out;
}

/** What a member wrote themselves: an uploaded file's rows and what their own Claude saved. Anyone can put a guess in those. */
type Written = { name: string; key: string };
function writtenAt(s: State, memberId: string): Map<string, Written[]> {
  const out = new Map<string, Written[]>();
  const add = (name: string, e: string | undefined) => {
    const key = e ? contactKey("email", e) : "";
    const dom = key.slice(key.lastIndexOf("@") + 1);
    if (!key.includes("@")) return;
    const has = out.get(dom);
    if (has) has.push({ name, key });
    else out.set(dom, [{ name, key }]);
  };
  const p = (s as WithOwn).paths?.[memberId];
  for (const r of p?.csv?.rows ?? []) add(r.n, r.e);
  for (const r of p?.linkedin?.rows ?? []) add(`${r.f} ${r.l}`, r.e);
  const c = networkOn() ? (s as WithOwn).network?.[memberId]?.claude : undefined;
  if (c) for (const x of [...Object.values(c.companies ?? {}).flatMap((y) => y.people ?? []), ...(c.loose ?? []), ...(c.sameName ?? [])]) add(x.name ?? "", x.email ?? x.key);
  return out;
}

const letters = (v: string) => v.normalize("NFKD").toLowerCase().replace(/[^a-z]/g, "");
/** The usual ways a company writes someone's address, the part before the @ with its dots and dashes out: what a guess would try. */
function formsOf(name: string): Set<string> {
  const k = personKey(name);
  if (!k) return new Set();
  const [f, l] = k.split(" ").map(letters);
  return new Set([f, l, f + l, l + f, f[0] + l, l + f[0], f + l[0], l[0] + f, f[0] + l[0]]);
}
/** The rows that could each be a try at this person's address: under their name, or under another name with an address that reads as theirs. */
function triesAt(rows: readonly Written[], person: string): Set<string> {
  const who = personKey(person);
  const forms = formsOf(person);
  const first = who?.split(" ")[0] ?? "";
  const out = new Set<string>();
  for (const r of rows) {
    const k = personKey(r.name);
    if (who && k === who) out.add(r.key);
    else {
      const local = letters(r.key.slice(0, r.key.lastIndexOf("@")));
      const theirs = letters(k?.split(" ")[0] ?? "");
      if (forms.has(local) && !(theirs.length > 2 && theirs !== letters(first) && local.includes(theirs))) out.add(r.key);
    }
  }
  return out;
}

/**
 * Tries stay as few as typing them is ("Have their email?", PROVE_TRIES): a file with ten forms of one person's address must
 * not say which is right by costing nothing. Each address a member's files hold for a person is counted when that person is
 * priced or opened, and stays counted this long, whatever is uploaded, changed or removed in between.
 */
const TRIES_KEPT_MS = 30 * 24 * 60 * 60 * 1000;
const tryMark = (ref: string, key: string) => createHmac("sha256", T.ID_KEY).update(`own-try:${ref}:${key}`).digest("base64url").slice(0, 16);
type Asked = { ref: string; field: ProveField };

/**
 * Whether each email or phone asked for is the member's own already, by its ref. Their Google and their Clay always count.
 * What they wrote counts while it holds at most PROVE_TRIES addresses for that person at one domain in 30 days. Above that
 * the usual price stands and nothing says why.
 */
export async function ownAsked(memberId: string, asked: readonly Asked[]): Promise<Set<string>> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = T.graph(seed, s);
  const own = ownOf(s, memberId, false);
  let written: Map<string, Written[]> | null = null;
  const out = new Set<string>();
  const tries = new Map<string, { marks: string[]; hit: boolean }>();
  for (const { ref, field } of asked) {
    const node = g.contacts.get(ref.slice(0, ref.lastIndexOf(".")));
    const cur = node ? T.valueOf(node, s, field) : null;
    if (!node || !cur?.value) continue;
    const key = contactKey(field, cur.value);
    if (own[field].has(key)) out.add(ref);
    if (out.has(ref) || field !== "email") continue;
    const rows = (written ??= writtenAt(s, memberId)).get(key.slice(key.lastIndexOf("@") + 1)) ?? [];
    const name = T.valueOf(node, s, "name")?.value ?? "";
    const at = triesAt(rows, name);
    // An address nobody would guess from the name is no try, whoever it is under.
    if (!at.has(key) && !formsOf(name).has(letters(key.slice(0, key.lastIndexOf("@")))) && rows.some((r) => r.key === key)) out.add(ref);
    else if (at.size) tries.set(ref, { marks: [...at].map((x) => tryMark(ref, x)), hit: at.has(key) });
  }
  if (!tries.size) return out;
  const since = Date.now() - TRIES_KEPT_MS;
  const kept = (d: State, ref: string) => (d.proves ?? []).filter((r) => r.own && r.memberId === memberId && r.ref === ref && Date.parse(r.at) >= since).map((r) => r.own!);
  const fresh = (d: State) => [...tries].flatMap(([ref, x]) => { const has = new Set(kept(d, ref)); return x.marks.filter((m) => !has.has(m)).map((own) => ({ memberId, ref, at: new Date().toISOString(), hit: false, own })); });
  let now = s;
  if (fresh(s).length) {
    await T.mutate((d) => {
      const add = fresh(d);
      if (add.length) d.proves = [...(d.proves ?? []).filter((r) => !r.own || Date.parse(r.at) >= since), ...add];
    });
    now = await loadState();
  }
  for (const [ref, x] of tries) if (x.hit && new Set(kept(now, ref)).size <= PROVE_TRIES) out.add(ref);
  return out;
}

export interface OwnPaid {
  memberId: string;
  /** The fact, "<person>.email". */
  ref: string;
  credits: number;
  sure: boolean;
}
/** Emails and phones members paid for that were their own at the time, and whose credits never came back. */
export function ownPaid(seed: Seed, s: State): OwnPaid[] {
  const g = T.graph(seed, s);
  const paid = new Map<string, { memberId: string; ref: string; net: number; at: number }>();
  for (const l of s.ledger) {
    if ((l.reason !== "unlock" && l.reason !== "refund") || !/\.(email|phone)$/.test(l.ref)) continue;
    const k = `${l.memberId} ${l.ref}`;
    const x = paid.get(k) ?? { memberId: l.memberId, ref: l.ref, net: 0, at: NaN };
    x.net -= l.delta;
    if (l.reason === "unlock" && l.delta < 0) x.at = Date.parse(l.at);
    paid.set(k, x);
  }
  const own = new Map<string, ReturnType<typeof ownOf>>();
  const out: OwnPaid[] = [];
  for (const x of paid.values()) {
    if (x.net <= 0) continue;
    const dot = x.ref.lastIndexOf(".");
    const field = x.ref.slice(dot + 1) as ProveField;
    const node = g.contacts.get(x.ref.slice(0, dot));
    const cur = node ? T.valueOf(node, s, field) : null;
    if (!cur?.value) continue;
    if (!own.has(x.memberId)) own.set(x.memberId, ownOf(s, x.memberId));
    const whens = own.get(x.memberId)![field].get(contactKey(field, cur.value));
    if (!whens) continue;
    const said = Number.isFinite(x.at) ? whens.map((w) => w(x.at)) : ["unsure"];
    // Theirs only after they paid: Merlin's was the first they had, and what they paid stands.
    if (said.every((w) => w === "after")) continue;
    // The record may have held another address when they paid.
    const changed = !!cur.at && !(Date.parse(cur.at) <= x.at);
    out.push({ memberId: x.memberId, ref: x.ref, credits: x.net, sure: said.includes("before") && !changed });
  }
  return out;
}

/** Companies that show in "You opened" now and did not before: opened in the trial, looked at on Pro, or by a way in of the member's own. */
export async function newlyOpened(seed: Seed, s: State): Promise<{ companies: number; members: number }> {
  const g = T.graph(seed, s);
  let companies = 0;
  let members = 0;
  for (const m of [...seed.members, ...s.members] as Member[]) {
    const n = T.openedNotPaid(seed, g, s, m);
    companies += n;
    if (n) members++;
    // Members' own pages come first.
    await new Promise((r) => setTimeout(r, 0));
  }
  return { companies, members };
}

const add = (l: OwnPaid[]) => `${l.length} openings, ${l.reduce((n, x) => n + x.credits, 0)} credits, ${new Set(l.map((x) => x.memberId)).size} members`;
/** The log's one line. Numbers only. */
export const ownContactsLine = (l: OwnPaid[], o: { companies: number; members: number }, back?: { at: string; credits: number; members: number }): string =>
  `Own contacts paid for: sure ${add(l.filter((x) => x.sure))}; unsure ${add(l.filter((x) => !x.sure))}. You opened now also lists ${o.companies} companies for ${o.members} members. ${
    back ? `Credits given back ${back.at.slice(0, 10)}: ${back.credits} to ${back.members} members.` : "No credits given back."
  }`;

/** Give the credits back, once ever, whatever is asked again later. Answers false when it was done before, or is switched off. */
export async function giveOwnBack(which = process.env.RN_OWN_CONTACT_BACK): Promise<boolean> {
  if (which !== "1" && which !== "all") return false;
  return T.mutate((s, seed) => {
    if (s.flags.ownContactBack) return false;
    const at = new Date().toISOString();
    const list = ownPaid(seed, s).filter((x) => x.sure || which === "all");
    // The unlock stays: the address is theirs.
    for (const x of list) s.ledger.push({ memberId: x.memberId, delta: x.credits, reason: "refund", ref: x.ref, at, why: "yours" });
    s.flags.ownContactBack = { at, credits: list.reduce((n, x) => n + x.credits, 0), members: new Set(list.map((x) => x.memberId)).size };
    return true;
  });
}

/** At a start, some time after the first pages (table.ts loadState): the give back if it is switched on, then the line. */
export async function ownContactsStart(quiet: boolean): Promise<string | null> {
  await giveOwnBack();
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  if (!isCommittedState(s)) return null;
  const l = ownPaid(seed, s);
  const line = ownContactsLine(l, await newlyOpened(seed, s), s.flags.ownContactBack);
  if (!quiet || l.length) console.log(line);
  return line;
}
