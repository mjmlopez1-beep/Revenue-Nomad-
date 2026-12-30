/**
 * An email or phone a member brought themselves is theirs, and free: opening it on a record never takes a credit (table.ts
 * "unlock"). Theirs is what their connections file, their contacts file, their Google, what they saved from their own
 * Claude, and their own Clay hold. Google's part is read for that member alone and never kept, shared or counted by name.
 *
 * Before Dec 30, 2026 such an address cost what anyone's does. The log says how many, once a start, in numbers only
 * (ownContactsLine). Giving the credits back is off until RN_OWN_CONTACT_BACK says so, and happens once ever
 * (State.flags.ownContactBack): "1" gives back the sure ones, "all" the unsure ones too.
 */
import { proveNorm, type ProveField } from "./confirmWords";
import { clayOwn } from "./clay";
import { networkOn, type MemberNetwork } from "./google/types";
import type { MemberPaths } from "./paths/types";
import { IMPORTS_DAILY } from "./paths/types";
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

/** Every email and phone in a member's own sources, by contactKey, with when each source held it. */
function ownOf(s: State, memberId: string): Record<ProveField, Map<string, When[]>> {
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
  for (const file of [p?.csv, p?.linkedin]) {
    if (!file) continue;
    const when = since(file.at, earlier);
    for (const r of file.rows) add("email", r.e, when);
  }
  const linked = [n?.google?.connectedAt, n?.gmail?.connectedAt, n?.found].map((x) => Date.parse(x ?? "")).filter(Number.isFinite);
  for (const src of [n?.con, n?.gm, n?.cal, n?.claude]) {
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

/** Whether an email or phone is the member's own already. */
export function ownContact(s: State, memberId: string): (field: ProveField, value: string) => boolean {
  const own = ownOf(s, memberId);
  return (field, value) => own[field].has(contactKey(field, value));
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
