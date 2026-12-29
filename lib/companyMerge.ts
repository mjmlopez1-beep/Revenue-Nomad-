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
 * Deals: a member with a deal at both copies keeps one deal (joinDeals), the furthest along, with
 * every note of both.
 *
 * Runs on every load of the state (lib/table.ts loadState). By default it is a dry run that only
 * logs what it would do; RN_MERGE_DUPES=1 applies it (mergeDupesOn). Applied, it changes nothing
 * the second time.
 */
import { mergedDeals, mergedWins } from "./moneyWins";
import { moneyKept } from "./pipeline";
import { runSync, STEP_EVERY, type Steps } from "./stepping";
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
  /** `aside`: a row left out of the list for good reason (lib/notCompanies.ts) is no copy to fold in, and nothing folds into it. */
  companies: { id: string; name: string; by: string; at: string; aside?: unknown }[];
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
  /** Deals (pipeline entries) at the copy joined to the member's deal at the survivor. */
  deals: number;
}

/**
 * RN_MERGE_DUPES=1: fold the copies in on load. Anything else: a dry run that only counts what it
 * would do (lib/table.ts loadState logs the counts) and changes nothing. Add's own matching (the
 * website, then the cleaned name) is always on, so no new copy is made either way.
 */
export const mergeDupesOn = () => (process.env.RN_MERGE_DUPES ?? "").trim() === "1";

/** Account closure (lib/table.ts purgeMember): the merge records keep the copy and its facts, attributed to nobody. */
export function forgetMergeMember(list: CompanyMergeRecord[] | undefined, id: string, former: string): void {
  for (const m of list ?? []) {
    if (m.record.by === id) m.record.by = former;
    for (const k of Object.keys(m.kept)) {
      const x = m.kept[k] as { value?: { by?: string; memberId?: string; reporters?: string[]; kept?: string[]; reportedBy?: string }; verifications?: string[] };
      const v = x.value;
      if (v) {
        if (v.by === id) v.by = former;
        if (v.memberId === id) delete v.memberId;
        if (v.reportedBy === id) delete v.reportedBy;
        if (v.reporters) v.reporters = v.reporters.filter((r) => r !== id);
        if (v.kept) v.kept = v.kept.filter((r) => r !== id);
      }
      if (x.verifications) x.verifications = x.verifications.filter((r) => r !== id);
    }
  }
}

const SYSTEM_BY = new Set(["seed", "scan", "review", "website", "found"]);
/** Never walked by the generic rewrite: handled one by one, or not about companies. */
const OWN_KEYS = new Set(["companies", "values", "unlocks", "verifications", "confirms", "ledger", "members", "companyMerges"]);

/** The survivor each member-added copy folds into (copy id -> survivor id). Pure: reads only. */
export const duplicateCompanies = (s: MergeState, seed: MergeSeed): Map<string, string> => runSync(duplicateSteps(s, seed));
/** The same, in steps, on a state that never changes in place (lib/stepping.ts). */
function* duplicateSteps(s: MergeState, seed: MergeSeed): Steps<Map<string, string>> {
  let n = 0;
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
  for (const c of seed.companies) {
    add({ id: c.id, site: siteOf(c.id, c.fields.website), key: companyKey(c.fields.name ?? "") });
    if ((++n & STEP_EVERY) === 0) yield;
  }
  const seedIds = new Set(seed.companies.map((c) => c.id));
  const out = new Map<string, string>();
  const ordered = s.companies.filter((c) => !seedIds.has(c.id) && !c.aside).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  for (const c of ordered) {
    if ((++n & STEP_EVERY) === 0) yield;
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

/**
 * Fold every member-added copy into its survivor (see the top of this file). `dryRun`: work it out
 * on a copy of the state and return the counts, leaving `s` exactly as it was.
 */
export function mergeDuplicateCompanies(s: MergeState, seed: MergeSeed, now: string, pubId: (id: string) => string, opts: { dryRun?: boolean } = {}): MergeCounts {
  const counts: MergeCounts = { merged: 0, seats: 0, people: 0, facts: 0, kept: 0, refunds: 0, deals: 0 };
  const pairs = duplicateCompanies(s, seed);
  if (!pairs.size) return counts;
  const target = opts.dryRun ? structuredClone(s) : s;
  for (const [from, to] of pairs) mergeOne(target, seed, from, to, now, pubId, counts);
  return counts;
}
/** The dry run in steps, on a served state (it never changes in place): the same counts, with the thread given back between companies. */
export function* countMergesSteps(s: MergeState, seed: MergeSeed, now: string, pubId: (id: string) => string): Steps<MergeCounts> {
  const counts: MergeCounts = { merged: 0, seats: 0, people: 0, facts: 0, kept: 0, refunds: 0, deals: 0 };
  const pairs = yield* duplicateSteps(s, seed);
  if (!pairs.size) return counts;
  const target = yield* copySteps(s);
  for (const [from, to] of pairs) {
    mergeOne(target, seed, from, to, now, pubId, counts);
    yield;
  }
  return counts;
}
/** structuredClone of a state, a large collection some entries at a time. */
function* copySteps<T extends object>(s: T): Steps<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) {
    if (Array.isArray(v)) {
      const xs: unknown[] = (out[k] = []);
      for (let i = 0; i < v.length; i += STEP_EVERY + 1) {
        for (const x of structuredClone(v.slice(i, i + STEP_EVERY + 1))) xs.push(x);
        yield;
      }
    } else if (v && typeof v === "object") {
      const to: [string, unknown][] = [];
      const from = Object.entries(v);
      for (let i = 0; i < from.length; i += STEP_EVERY + 1) {
        for (const x of structuredClone(from.slice(i, i + STEP_EVERY + 1))) to.push(x);
        yield;
      }
      out[k] = Object.fromEntries(to);
    } else out[k] = v;
  }
  return out as T;
}

type Deal = { id: string; companyId: string; stage: string; dates?: Record<string, string>; via?: Record<string, unknown>; notes?: { at: string; text: string }[]; log?: { at: string; text: string }[]; follow?: number; updatedAt?: string; createdAt?: string } & Record<string, unknown>;
/** How far a deal got: Won, then the open stages in order, then one that closed without a win, then Target. */
const STAGE_RANK: Record<string, number> = { won: 9, proposal: 6, meeting: 5, replied: 4, sent: 3, quiet: 2, notnow: 2, lost: 2, reach: 1 };
const byAt = (a: { at: string }, b: { at: string }) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
const joinNotes = (a: { at: string; text: string }[] = [], b: { at: string; text: string }[] = []) => {
  const seen = new Set<string>();
  return [...a, ...b].filter((x) => (seen.has(`${x.at}|${x.text}`) ? false : (seen.add(`${x.at}|${x.text}`), true))).sort(byAt);
};
const CLOSED = new Set(["lost", "notnow", "quiet"]);
interface Reminder {
  day: string;
  text?: string;
  at: string;
}
type Person = { id: string; name: string } & Record<string, unknown>;
const lowName = (v: unknown) => String(v ?? "").trim().toLowerCase();
/** The people on both deals (RN_PIPE2), each once by name, with the other deal's main person among them. Deals without a list keep none. */
function joinPeople(keep: Deal, other: Deal): Person[] {
  const [a, b] = [(keep.people ?? []) as Person[], (other.people ?? []) as Person[]];
  if (!a.length && !b.length) return [];
  const to = (other.to ?? {}) as { name?: string | null; role?: string | null; decides?: boolean; google?: boolean };
  const main: Person[] = to.name ? [{ id: other.id, name: to.name, ...(to.role ? { role: to.role } : {}), ...(to.decides ? { decides: true } : {}), ...(to.google ? { google: true } : {}) }] : [];
  const seen = new Set([lowName((keep.to as { name?: string | null } | undefined)?.name)]);
  return [...a, ...main, ...b].filter((p) => (seen.has(lowName(p.name)) ? false : (seen.add(lowName(p.name)), true)));
}
/** Whether something only the other deal has belongs on the one that stays: what goes with a stage goes only where that stage is, and a deal has one price. */
function handsOver(k: string, keep: Deal): boolean {
  if (k === "markUndo" || k === "calls") return false;
  // "Never suggest it again" holds on a deal that went quiet too.
  if (k === "never") return keep.stage === "lost" || keep.stage === "notnow" || keep.stage === "quiet";
  if (k === "lostWhy" || k === "backOn") return keep.stage === "lost" || keep.stage === "notnow";
  if (k === "saidYes" || k === "moved" || k === "onTrack") return keep.stage === "proposal";
  if (k === "meet") return keep.stage === "meeting" || keep.stage === "proposal";
  if (k === "remind") return keep.stage !== "lost" && keep.stage !== "notnow" && keep.stage !== "quiet";
  if (k === "once") return keep.value === undefined;
  if (k === "value") return keep.once === undefined;
  return true;
}

/**
 * A member with a deal at both copies has two deals at one company once the copy names the
 * survivor: one deal stays, the one furthest along (the latest touched on a tie), with every note
 * and log line of both, each stage at the earliest date either reached it, and anything only the
 * other had. Whatever pointed at the other deal (an intro, a lead a peer passed) points at it.
 * Returns the other deal ids -> the deal kept.
 */
function joinDeals(s: MergeState, to: string, n: MergeCounts): Map<string, string> {
  const swap = new Map<string, string>();
  const logs = (s as unknown as { pipeline?: Record<string, { entries: Deal[] }> }).pipeline ?? {};
  const money = (s as unknown as { money?: Record<string, unknown> }).money ?? {};
  for (const [id, log] of Object.entries(logs)) {
    const at = (log?.entries ?? []).filter((e) => e.companyId === to);
    if (at.length < 2) continue;
    at.sort((a, b) => (STAGE_RANK[b.stage] ?? 0) - (STAGE_RANK[a.stage] ?? 0) || String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")));
    const keep = at[0];
    for (const other of at.slice(1)) {
      // Two that were both won are two agreements: with Money on each stays a deal of its own, or the price of one would be lost.
      if (moneyKept(!!money[id]) && keep.stage === "won" && other.stage === "won") continue;
      keep.notes = joinNotes(keep.notes, other.notes);
      keep.log = joinNotes(keep.log, other.log);
      const people = joinPeople(keep, other);
      if (people.length) keep.people = people;
      const theirs = (other.calls ?? []) as { id: string; at: string; how?: string; text?: string }[];
      // A closed deal's calls are its history: as today's step they would ask for a proposal nobody spoke of.
      const past = CLOSED.has(other.stage) && !CLOSED.has(keep.stage);
      if (past && theirs.length) keep.log = joinNotes(keep.log, theirs.map((c) => ({ at: c.at, text: c.text ? `Call: ${c.text}` : "Call" })));
      const calls = [...((keep.calls ?? []) as { id: string; at: string }[]), ...(past ? [] : theirs)];
      if (calls.length) keep.calls = calls.filter((x, i) => calls.findIndex((y) => y.id === x.id) === i).sort(byAt);
      const dates = { ...(keep.dates ?? {}) };
      for (const [st, d] of Object.entries(other.dates ?? {})) if (!dates[st] || d < dates[st]) dates[st] = d;
      keep.dates = dates;
      keep.via = { ...(other.via ?? {}), ...(keep.via ?? {}) };
      keep.follow = Math.max(keep.follow ?? 0, other.follow ?? 0);
      if (other.createdAt && (!keep.createdAt || other.createdAt < keep.createdAt)) keep.createdAt = other.createdAt;
      const [r1, r2] = [keep.remind, other.remind] as (Reminder | undefined)[];
      if (r1 && r2 && handsOver("remind", keep)) {
        // Two reminders: the sooner one stays, and the other's words are kept as a note.
        const [first, later] = r2.day < r1.day ? [r2, r1] : [r1, r2];
        keep.remind = first;
        if (later.text && later.text !== first.text) keep.notes = joinNotes(keep.notes, [{ at: later.at, text: later.text }]);
      }
      for (const [k, v] of Object.entries(other)) if (!(k in keep) && v !== undefined && handsOver(k, keep)) keep[k] = v;
      swap.set(other.id, keep.id);
      n.deals++;
    }
    log.entries = log.entries.filter((e) => !swap.has(e.id));
  }
  return swap;
}

/** Every string naming an id in `swap` (or a key made from one: "<id>.field") names its replacement, across the state but the parts handled one by one. */
function rewrite(s: MergeState, swap: Map<string, string>) {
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

  // A win at each copy: both go on counting in that member's own Money.
  mergedWins(s as unknown as Parameters<typeof mergedWins>[0], from, to, { today: now.slice(0, 10), seed: seed as Parameters<typeof mergedWins>[3]["seed"], pubId });
  // Everything else that names the copy names the survivor: its id, its public id, and keys made from them.
  rewrite(
    s,
    new Map<string, string>([
      [from, to],
      [pubId(from), pubId(to)],
    ]),
  );
  // Two deals at one company now: one deal, with everything both had.
  const deals = joinDeals(s, to, n);
  if (deals.size) {
    // Each of them that was won is an agreement of its own in that member's own Money, and stays one.
    mergedDeals(s as unknown as Parameters<typeof mergedDeals>[0], deals);
    rewrite(s, deals);
  }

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
