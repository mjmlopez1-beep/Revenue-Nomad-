/**
 * A fractional's practice email on their own record (owner, Dec 16, 2026).
 *
 * When a fractional signs up, or signs in, and the address they use is their PRACTICE email (their own
 * fractional firm's domain), it replaces the email on file on their own person record in Merlin's
 * data, so the fractional email other members can unlock stays current. Never a CLIENT email.
 *
 * The rules, each enforced here and checked by scripts/test-practice-email.mts:
 *  - Identity: only a record the member is tied to by a seat they claimed or picked themselves on (the
 *    seat holder's value links to them: FieldValue.memberId, never "This isn't me"), the seats of the
 *    same person by the seed's person key, or their own LinkedIn profile link (a seat holder's record
 *    or a person on file with that exact profile, and no other member with it). A name alone never counts.
 *  - The address is proven: a seed member's, a joined member's proven by the link that finished
 *    joining (State.members[].proven), or one the sign-in itself proved (an emailed link or code).
 *  - Practice, not client (lib/starter/types.ts practiceVerdict, the starter set's rules for a
 *    fractional's own email): never free mail (it stays admin-only, as every member's address does),
 *    never a role mailbox, never the domain of a company where they hold or held a seat or another
 *    client of theirs, never the domain of a company on file, unless it is their firm's website on file.
 *  - Only an email already on file on their record is replaced: none is ever added where there was none.
 *  - Privacy: a person Remove my name took off (or the own-sites job marked removed) is untouched, and so
 *    is a person in California or outside the United States (their email stays hidden as it was).
 *  - On a replace: the old value is kept in State.emailHistory (admins only, never in a view), the new
 *    one is marked verified (FieldValue.self: the member's own sign-up; State.confirms closes its window
 *    as a verified fact), and every member who bought the old one keeps it: unlocks go by the record and
 *    field, never by the value, so nobody is charged again to see the new one.
 *  - Idempotent: a record that already reads the address is left as it is.
 *
 * Logs carry counts only: never a name, an email or a domain.
 */
import { neverWhy } from "./clay/rules";
import { slugOf } from "./paths/match";
import { STARTER_BY, practiceVerdict, starterPersonId, type PracticeVerdict } from "./starter/types";
import { siteKey } from "./tableFields";
import { loadSeed, loadState, tableInternals as T, type Seed, type State } from "./table";

type Graph = ReturnType<typeof T.graph>;
type Node = Graph extends { contacts: Map<string, infer N> } ? N : never;

/** One record to update: a fact in State.values, or a seat holder's email from their own website (State.ownEmails). */
export type PracticeTarget = { kind: "value"; key: string; was: string } | { kind: "own"; key: string; was: string };

export interface PracticePlan {
  memberId: string;
  email: string;
  verdict: PracticeVerdict | "untrusted" | "untied";
  targets: PracticeTarget[];
  /** Records the member is tied to that privacy keeps untouched. A count only. */
  kept: number;
}

/** One old value, kept for admins when the person's own sign-up replaced it. */
export interface EmailHistoryRow {
  value: string;
  by: string;
  at: string;
  /** When it was replaced, and the member whose sign-up replaced it. */
  until: string;
  member: string;
  why: "practice";
}

const domainOf = (raw: unknown) => {
  const d = siteKey(raw);
  return d && !d.includes("/") ? d : null;
};

/** Every company website on file, by graph. */
const onFileIdx = new WeakMap<Graph, Set<string>>();
function onFileOf(g: Graph, s: State): Set<string> {
  let out = onFileIdx.get(g);
  if (!out) {
    out = new Set();
    for (const c of g.companies.values()) {
      const d = domainOf(T.live(c, s, "website"));
      if (d) out.add(d);
    }
    onFileIdx.set(g, out);
  }
  return out;
}

/** The member may speak for the address: a seed member, a joined account whose address was proven, or a sign-in that proved it. */
function trusted(seed: Seed, s: State, memberId: string, proven: boolean): boolean {
  if (s.closures?.[memberId]) return false;
  if (seed.members.some((m) => m.id === memberId)) return true;
  const j = s.members.find((m) => m.id === memberId);
  if (!j || j.test) return false;
  return proven || !!j.proven;
}

/** Work out what the member's sign-up address changes on their own record. Reads only. */
export function practicePlan(seed: Seed, s: State, memberId: string, o: { proven?: boolean } = {}): PracticePlan {
  const idx = T.memberIndex(seed, s);
  const me = idx.byId.get(memberId);
  const email = String(me?.email ?? "").trim().toLowerCase();
  const none = (verdict: PracticePlan["verdict"]): PracticePlan => ({ memberId, email, verdict, targets: [], kept: 0 });
  if (!me || !email) return none("not an address");
  if (!trusted(seed, s, memberId, !!o.proven)) return none("untrusted");
  const g = T.graph(seed, s);
  const keys = T.seedHolderKeys(seed);
  const notMine = new Set(s.notMine[memberId] ?? []);

  // Seats tied by a link, never a name: the seat holder's value names this member (a claim, or they picked themselves).
  const seats = new Set<string>();
  const persons = new Set<string>();
  const heldByOther = (engId: string) => {
    const v = s.values[`${engId}.operator`];
    return !!v && v.status !== "removed" && !!v.memberId && v.memberId !== memberId;
  };
  for (const e of g.engagements.values()) {
    const v = s.values[`${e.id}.operator`];
    if (v && v.status === "live" && v.memberId === memberId && !notMine.has(e.id)) seats.add(e.id);
  }
  // Their own LinkedIn profile link, held by no other member: a seat holder's record or a person on file with that exact profile.
  const slug = slugOf((s.profiles[memberId] as { linkedin?: string } | undefined)?.linkedin ?? null);
  if (slug && !idx.all.some((m) => m.id !== memberId && slugOf((s.profiles[m.id] as { linkedin?: string } | undefined)?.linkedin ?? null) === slug)) {
    for (const [k, v] of Object.entries(s.values)) {
      const m = /^p_starter_(.+)\.linkedin$/.exec(k);
      if (!m || v.status !== "live" || slugOf(v.value) !== slug) continue;
      if (g.engagements.has(m[1]) && !notMine.has(m[1]) && !heldByOther(m[1])) seats.add(m[1]);
    }
    for (const p of g.contacts.values()) if (!p.own && slugOf(T.live(p, s, "linkedin")) === slug) persons.add(p.id);
  }
  // The same person's other seats, by the seed's person key.
  const pkeys = new Set<string>();
  for (const id of seats) {
    const k = keys.get(id);
    if (k) pkeys.add(k);
  }
  if (pkeys.size)
    for (const [id, k] of keys) if (pkeys.has(k) && g.engagements.has(id) && !notMine.has(id) && !heldByOther(id)) seats.add(id);
  if (!seats.size && !persons.size) return none("untied");

  // Their clients: every seat of theirs (by link, by person key, and the seats their name resolves to), their wins and cases.
  const clients = new Set<string>();
  const companyIds = new Set<string>([...T.memberSeatCompanyIds(seed, s, memberId), ...T.memberOwnCompanyIds(seed, s, memberId, false)]);
  for (const id of seats) {
    const e = g.engagements.get(id);
    if (e) companyIds.add(e.companyId);
  }
  for (const id of persons) {
    const p = g.contacts.get(id);
    if (p) companyIds.add(p.companyId);
  }
  for (const cid of companyIds) {
    const d = domainOf(T.live(g.companies.get(cid), s, "website"));
    if (d) clients.add(d);
  }
  // Their firm's website on file (the own-sites import and job): a matching domain is a strong yes.
  const firms = new Set<string>();
  for (const k of pkeys)
    for (const raw of [seed.ownSites?.[k]?.site, s.ownSitesJob?.people[k]?.site, s.ownEmails?.[k]?.site]) {
      const d = domainOf(raw);
      if (d) firms.add(d);
    }
  const onFile = onFileOf(g, s);
  const verdict = practiceVerdict(email, { clients, onFile: (d) => onFile.has(d), firms });
  if (verdict !== "practice") return none(verdict);

  // Privacy: the person's own place and Remove my name, as the starter set reads them.
  let kept = 0;
  const off = (companyId: string, name: string, p?: Node) => {
    const geo = T.namesGeo(g.companies.get(companyId), s);
    const ca = p?.seedFields.california;
    return !!neverWhy({
      location: (p && (T.live(p, s, "location") ?? p.seedFields.location ?? p.seedFields.person_location)) || null,
      california: ca === "true" ? true : ca === "false" ? false : null,
      companyCountry: geo.country ?? null,
      companyRegion: geo.region ?? null,
      optedOut: !!name && T.leaderOff(s, companyId, name),
    });
  };
  const targets: PracticeTarget[] = [];
  const same = (v: string) => v.trim().toLowerCase() === email;
  for (const id of [...seats].sort()) {
    const key = `${starterPersonId(id)}.email`;
    const v = s.values[key];
    if (!v || v.status !== "live") continue;
    const e = g.engagements.get(id)!;
    const name = T.valueOf(e, s, "operator")?.value ?? me.name;
    if (off(e.companyId, name) || off(e.companyId, me.name)) {
      kept++;
      continue;
    }
    if (!same(v.value)) targets.push({ kind: "value", key, was: v.value });
  }
  for (const k of [...pkeys].sort()) {
    const em = s.ownEmails?.[k];
    if (!em?.email || em.pending || em.prospect || em.invitesOnly) continue;
    const job = s.ownSitesJob?.people[k];
    const seat = [...seats].map((id) => g.engagements.get(id)).find((e) => !!e && keys.get(e.id) === k);
    if ((job && (job.s === "removed" || job.s === "undone")) || (seat && off(seat.companyId, T.valueOf(seat, s, "operator")?.value ?? me.name))) {
      kept++;
      continue;
    }
    if (!same(em.email)) targets.push({ kind: "own", key: k, was: em.email });
  }
  for (const id of [...persons].sort()) {
    const p = g.contacts.get(id)!;
    const v = T.valueOf(p, s, "email");
    if (!v || v.status !== "live") continue;
    if (off(p.companyId, T.live(p, s, "name") ?? me.name, p)) {
      kept++;
      continue;
    }
    if (!same(v.value)) targets.push({ kind: "value", key: `${id}.email`, was: v.value });
  }
  return { memberId, email, verdict, targets, kept };
}

/**
 * Apply a plan inside a change: each record that still reads what the plan read takes the address,
 * the old value goes to State.emailHistory. Returns how many records changed.
 */
export function applyPracticePlan(s: State, plan: PracticePlan, now = new Date().toISOString(), seedValue?: (key: string) => { value: string; by: string; at: string } | null): number {
  let n = 0;
  const hist = (ref: string, old: { value: string; by: string; at: string }) => {
    s.emailHistory ??= {};
    s.emailHistory[ref] = [...(s.emailHistory[ref] ?? []), { value: old.value, by: old.by, at: old.at, until: now, member: plan.memberId, why: "practice" }];
  };
  for (const t of plan.targets) {
    if (t.kind === "value") {
      const cur = s.values[t.key] ?? seedValue?.(t.key) ?? null;
      if (!cur || cur.value !== t.was || cur.value.trim().toLowerCase() === plan.email) continue;
      hist(t.key, cur);
      // A starter record keeps its source (the rules that show it read it); any other record is the member's own fact now.
      s.values[t.key] = { value: plan.email, by: cur.by === STARTER_BY ? STARTER_BY : plan.memberId, at: now, status: "live", self: { memberId: plan.memberId, at: now } };
      // Verified now: confirmations were of the old address; the window closes as a verified fact's does.
      if (s.verifications[t.key]) delete s.verifications[t.key];
      s.confirms ??= {};
      s.confirms[t.key] = { for: now, win: [], at: now };
      n++;
    } else {
      const cur = s.ownEmails?.[t.key];
      if (!cur || cur.email !== t.was || cur.email.trim().toLowerCase() === plan.email) continue;
      hist(`own:${t.key}`, { value: cur.email, by: "seed", at: cur.at });
      s.ownEmails![t.key] = { ...cur, email: plan.email, at: now, self: { memberId: plan.memberId, at: now } };
      n++;
    }
  }
  return n;
}

/**
 * At sign-up and sign-in (app/api/table/route.ts, app/api/table/names/route.ts) and when a member
 * claims a seat: the member's practice email on their own record. `proven`: this sign-in proved the
 * address (an emailed link or code). Reads first; changes the state only when a record differs.
 * Returns how many records changed.
 */
export async function practiceEmailAtSignIn(memberId: string, o: { proven?: boolean } = {}): Promise<number> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const plan = practicePlan(seed, s, memberId, o);
  if (!plan.targets.length) return 0;
  const g = T.graph(seed, s);
  // A seed person's email (no value in the state yet) is read from the record the plan read.
  const seedValues = new Map<string, { value: string; by: string; at: string }>();
  for (const t of plan.targets) {
    if (t.kind !== "value" || s.values[t.key]) continue;
    const id = t.key.slice(0, t.key.lastIndexOf("."));
    const v = T.valueOf(g.contacts.get(id), s, "email");
    if (v) seedValues.set(t.key, { value: v.value, by: v.by, at: v.at });
  }
  const n = await T.mutate((d) => {
    // The address may have changed since the plan was read: only the same one is written.
    const m = d.members.find((x) => x.id === memberId);
    if (m && m.email.trim().toLowerCase() !== plan.email) return 0;
    return applyPracticePlan(d, plan, new Date().toISOString(), (k) => seedValues.get(k) ?? null);
  });
  if (n) console.log(`practice email: ${n} record${n === 1 ? "" : "s"} updated`);
  return n;
}
