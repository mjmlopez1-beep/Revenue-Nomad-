/**
 * One company, one record. A company a member added (State.companies, by a member) that is the
 * same company as one already on file is folded into that one: the same website domain
 * (lib/tableFields.ts siteKey), else the same cleaned name (lib/scan/clean.ts companyKey) when
 * one of them has no website. Two records that both carry a website and the websites differ are
 * two companies, whatever their names say.
 *
 * Why two records happen: Add already matches the website, then the name, against everything on
 * file (lib/table.ts perform "add"). But the private seed is rebuilt and extended offline (the
 * seat and company imports in scripts/) and those scripts only see the seed, never what members
 * added in the running state. A company a member added first and an import brought in later
 * become two records of one company, both shown.
 *
 * The record on file the longest survives: a seed company first (the seed can't change at run
 * time), else the member-added record added first. Nothing is thrown away:
 *  - every seat, person, claim, note, follow, deal, proposal and other record that pointed at the
 *    copy points at the survivor (internal ids, public ids and `${id}.field` keys alike);
 *  - each fact moves when the survivor has none for that field; a fact the survivor already has
 *    a different value for stays on the survivor, and the copy's is kept in State.companyMerges
 *    with the copy's record (name, who added it, when);
 *  - unlocks join (whoever opened either copy holds the survivor's), purchases of the copy count
 *    as purchases of the survivor, and a member who paid for the same fact on both gets the
 *    copy's credits back once (a "duplicate" refund, as mergeDuplicateRoles does).
 * Runs on every load of the state and changes nothing the second time.
 */
import { companyKey } from "./scan/clean";
import { siteKey } from "./tableFields";

type Val = { value: string; by: string; at: string; status: string };
type Ledger = { memberId: string; delta: number; reason: string; ref: string; at: string; why?: string };
export interface CompanyMergeRecord {
  from: string;
  to: string;
  at: string;
  /** The copy's own record (its name as the member typed it, who added it and when). */
  record: { id: string; name: string; by: string; at: string };
  /** Facts on the copy the survivor already had a different value for, kept here. */
  kept: Record<string, unknown>;
}
/** The parts of the state this reads and writes (lib/table.ts State). */
export interface MergeState {
  companies: { id: string; name: string; by: string; at: string }[];
  engagements: { id: string; companyId: string }[];
  contacts: { id: string; companyId?: string }[];
  values: Record<string, Val>;
  unlocks: Record<string, string[]>;
  verifications: Record<string, string[]>;
  confirms?: Record<string, unknown>;
  ledger: Ledger[];
  companyMerges?: CompanyMergeRecord[];
}
export interface MergeSeed {
  companies: { id: string; fields: Record<string, string | undefined> }[];
}
export interface MergeCounts {
  merged: number;
  seats: number;
  people: number;
  facts: number;
  kept: number;
  refunds: number;
}

const SYSTEM_BY = new Set(["seed", "scan", "review", "website", "found"]);
/** Never walked by the generic rewrite: handled one by one, or not about companies. */
const OWN_KEYS = new Set(["companies", "values", "unlocks", "verifications", "confirms", "ledger", "members", "companyMerges"]);

/** The survivor each member-added copy folds into (copy id -> survivor id). Pure: reads only. */
export function duplicateCompanies(s: MergeState, seed: MergeSeed): Map<string, string> {
  const siteOf = (id: string, seedSite?: string) => {
    const v = s.values[`${id}.website`];
    return siteKey(v ? (v.status === "live" ? v.value : null) : seedSite);
  };
  type Rec = { id: string; site: string | null; key: string };
  const bySite = new Map<string, Rec>();
  const byName = new Map<string, Rec[]>();
  const add = (r: Rec) => {
    if (r.site && !bySite.has(r.site)) bySite.set(r.site, r);
    if (r.key) byName.set(r.key, [...(byName.get(r.key) ?? []), r]);
  };
  for (const c of seed.companies) add({ id: c.id, site: siteOf(c.id, c.fields.website), key: companyKey(c.fields.name ?? "") });
  const seedIds = new Set(seed.companies.map((c) => c.id));
  const out = new Map<string, string>();
  const ordered = s.companies.filter((c) => !seedIds.has(c.id)).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  for (const c of ordered) {
    const r: Rec = { id: c.id, site: siteOf(c.id), key: companyKey(c.name) };
    const memberAdded = !SYSTEM_BY.has(c.by);
    let to: Rec | undefined = r.site ? bySite.get(r.site) : undefined;
    // The same name, when one of the two has no website (two websites that differ are two companies).
    if (!to && r.key) to = (byName.get(r.key) ?? []).find((x) => !x.site || !r.site || x.site === r.site);
    if (memberAdded && to && to.id !== c.id) {
      out.set(c.id, out.get(to.id) ?? to.id);
      continue;
    }
    add(r);
  }
  return out;
}

/** Fold every member-added copy into its survivor (see the top of this file). */
export function mergeDuplicateCompanies(s: MergeState, seed: MergeSeed, now: string, pubId: (id: string) => string): MergeCounts {
  const counts: MergeCounts = { merged: 0, seats: 0, people: 0, facts: 0, kept: 0, refunds: 0 };
  const pairs = duplicateCompanies(s, seed);
  for (const [from, to] of pairs) mergeOne(s, seed, from, to, now, pubId, counts);
  return counts;
}

function mergeOne(s: MergeState, seed: MergeSeed, from: string, to: string, now: string, pubId: (id: string) => string, n: MergeCounts) {
  const rec = s.companies.find((c) => c.id === from);
  if (!rec || from === to) return;
  const F = `${from}.`;
  const T = `${to}.`;
  const seedTo = seed.companies.find((c) => c.id === to)?.fields ?? {};
  const kept: Record<string, unknown> = {};

  // Credits: a member who paid for the same fact on both gets the copy's back, once; the copy's purchases count as the survivor's.
  const open = (l: Ledger) => l.reason === "unlock" && l.delta < 0 && !s.ledger.some((x) => x.reason === "refund" && x.why !== "duplicate" && x.memberId === l.memberId && x.ref === l.ref && x.at >= l.at);
  const paidTo = new Set(s.ledger.filter((l) => l.ref.startsWith(T) && open(l)).map((l) => `${l.memberId}|${l.ref}`));
  const back = new Map<string, { delta: number; ref: string }>();
  for (const l of s.ledger) {
    if (!l.ref.startsWith(F)) continue;
    const ref = T + l.ref.slice(F.length);
    if (open(l) && paidTo.has(`${l.memberId}|${ref}`)) {
      const k = `${l.memberId}|${ref}`;
      back.set(k, { delta: (back.get(k)?.delta ?? 0) - l.delta, ref });
    }
    l.ref = ref;
  }
  for (const [k, b] of back) s.ledger.push({ memberId: k.split("|")[0], delta: b.delta, reason: "refund", ref: b.ref, at: now, why: "duplicate" });
  n.refunds += back.size;

  // Facts: one the survivor has no value for moves (with its confirmations); the same one is there already; a different one stays on the survivor (the copy's is kept with the merge).
  for (const k of Object.keys(s.values)) {
    if (!k.startsWith(F)) continue;
    const field = k.slice(F.length);
    const v = s.values[k];
    const have = s.values[T + field];
    const seedHas = !have && !!seedTo[field] && field !== "name";
    if (!have && !seedHas) {
      s.values[T + field] = v;
      for (const bag of [s.verifications, s.confirms ?? {}] as Record<string, unknown>[]) if (k in bag && !(T + field in bag)) bag[T + field] = bag[k];
      n.facts++;
    } else {
      // Kept with the merge either way, so whoever wrote it (and what it earned them) stays on record.
      const differs = !same(field, have ? have.value : seedTo[field], v.value);
      kept[field] = { value: v, verifications: s.verifications[k] ?? [], ...(differs ? {} : { same: true }) };
      if (differs) n.kept++;
    }
    delete s.values[k];
    delete s.verifications[k];
    if (s.confirms) delete s.confirms[k];
  }
  for (const k of Object.keys(s.unlocks)) {
    if (!k.startsWith(F)) continue;
    const tk = T + k.slice(F.length);
    s.unlocks[tk] = [...new Set([...(s.unlocks[tk] ?? []), ...s.unlocks[k]])];
    delete s.unlocks[k];
  }
  for (const bag of [s.verifications, s.confirms ?? {}] as Record<string, unknown>[]) for (const k of Object.keys(bag)) if (k.startsWith(F)) delete bag[k];

  n.seats += s.engagements.filter((e) => e.companyId === from).length;
  n.people += s.contacts.filter((p) => p.companyId === from).length;

  // Everything else that names the copy names the survivor: its id, its public id, and keys made from them.
  const swap = new Map<string, string>([
    [from, to],
    [pubId(from), pubId(to)],
  ]);
  const re = (x: string): string => {
    const hit = swap.get(x);
    if (hit !== undefined) return hit;
    for (const [a, b] of swap) if (x.startsWith(`${a}.`) || x.startsWith(`${a}:`) || x.startsWith(`${a}|`)) return b + x.slice(a.length);
    return x;
  };
  const walk = (x: unknown): unknown => {
    if (typeof x === "string") return re(x);
    if (Array.isArray(x)) {
      let changed = false;
      const arr = x.map((v) => {
        const w = walk(v);
        if (w !== v) changed = true;
        return w;
      });
      // A list of ids that named both copies names the survivor once.
      return changed && arr.every((v) => typeof v === "string") ? [...new Set(arr)] : arr;
    }
    if (x && typeof x === "object") {
      const o = x as Record<string, unknown>;
      for (const k of Object.keys(o)) {
        const v = walk(o[k]);
        const nk = re(k);
        if (nk === k) {
          o[k] = v;
          continue;
        }
        delete o[k];
        o[nk] = nk in o ? joined(o[nk], v) : v;
      }
      return o;
    }
    return x;
  };
  const top = s as unknown as Record<string, unknown>;
  for (const k of Object.keys(top)) if (!OWN_KEYS.has(k)) top[k] = walk(top[k]);

  s.companies = s.companies.filter((c) => c.id !== from);
  (s.companyMerges ??= []).push({ from, to, at: now, record: { ...rec }, kept });
  n.merged++;
}

/** The same fact: the same words, or for a website the same site (scheme, www and path aside). */
const same = (field: string, a: string | undefined, b: string) => a === b || (field === "website" && !!a && siteKey(a) !== null && siteKey(a) === siteKey(b));

/** Two values under one key once the copy's key reads as the survivor's: lists join, records join, the survivor's own value wins. */
function joined(a: unknown, b: unknown): unknown {
  if (Array.isArray(a) && Array.isArray(b)) return a.every((v) => typeof v === "string") && b.every((v) => typeof v === "string") ? [...new Set([...a, ...b])] : [...a, ...b];
  if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const o = { ...(b as Record<string, unknown>) };
    for (const [k, v] of Object.entries(a as Record<string, unknown>)) o[k] = k in o ? joined(v, o[k]) : v;
    return o;
  }
  return a;
}
