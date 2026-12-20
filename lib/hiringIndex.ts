// A record is immutable once assembled. A write replaces just the affected
// records. Personal overrides therefore never reuse another viewer's facts.
import {
  repeatHirer, seatUnlocked, deriveAll, hasRoleDates, mySeats, seatsHeld, seatsMissing, icpApplies, icpTest, isFirm, isFullTimeJob, onePerRole, oneRolePerOpening,
  rowsFor, tabTest, type CoInfo, type Facets, type Filters, type Row,
} from "@/app/post/model";
import { hasHiringData } from "./hiringData";
import { holderSeen, personSeen, stepOneKind } from "@/app/post/getStarted";
import type { FirstList } from "@/app/post/place";
import type { CompanyRec, Me } from "./tableTypes";

function project(i: CoInfo) {
  const seats = isFirm(i.c) ? [] : rowsFor("engagements", [i]);
  const demand = seats.filter(r => tabTest("hiring", r));
  // Both duplicate keys include the company. Deduplicate within a record,
  // in seat order, before applying company-level ICP and function scope.
  const eligible = (r: Row) => tabTest("hiring", r) && (!r.e || !isFullTimeJob(r.e));
  const openings = oneRolePerOpening(onePerRole(demand.filter(eligible)));
  return {
    demand, openings, kind: stepOneKind([i]), holder: holderSeen([i]), person: personSeen([i]),
    industry: i.c.cells.industry?.s === "value", roles: hasRoleDates(i),
    own: i.engs.some(e => e.yours),
    all: seats.length,
    repeat: seats.length && tabTest("repeat", seats[0]) ? seats.length : 0,
    following: seats.length && i.c.following ? 1 : 0,
    unlocked: seats.filter(r => tabTest("unlocked", r)).length,
    companies: i.c.friendly.open > 0 && !isFirm(i.c) ? rowsFor("companies", [i]) : [],
    people: (demand.length || i.c.friendly.open > 0) && !isFirm(i.c) ? onePerRole(rowsFor("people", [i]).filter(eligible)) : [],
  };
}
const records = new WeakMap<CompanyRec, ReturnType<typeof project>>();
function entry(i: CoInfo) {
  let value = records.get(i.c);
  if (!value) records.set(i.c, value = project(i));
  return value;
}

// A company without a posting affects counts and onboarding, but contributes
// no result rows. Avoid retaining its full search, logo and sorting indexes.
// Closed roles and inconsistent open counts still use the full projection.
const noRows: Row[] = [];
function entryFor(c: CompanyRec): ReturnType<typeof project> {
  const cached = records.get(c);
  if (cached) return cached;
  if (process.env.RN_HIRING_SHELL === "off" || c.friendly.open > 0 || hasHiringData(c))
    return entry(deriveAll([c])[0]);
  const engs = c.engagements;
  const people = [...c.people.map(p => ({ p, e: null })), ...engs.flatMap(e => e.people.map(p => ({ p, e })))];
  const progress = [{ c, engs, people }];
  const seats = isFirm(c) ? [] : engs;
  const value = {
    demand: noRows, openings: noRows, companies: noRows, people: noRows,
    kind: stepOneKind(progress), holder: holderSeen(progress), person: personSeen(progress),
    industry: c.cells.industry?.s === "value", roles: false, own: engs.some(e => e.yours),
    all: seats.length, repeat: repeatHirer({ c }) ? seats.length : 0,
    following: seats.length && c.following ? 1 : 0, unlocked: seats.filter(seatUnlocked).length,
  };
  records.set(c, value);
  return value;
}

export async function warmHiring(companies: ReadonlyMap<string, CompanyRec>, pause: (() => Promise<void> | void) | null) {
  let n = 0;
  for (const c of companies.values()) {
    if (records.has(c)) continue;
    entryFor(c);
    if (pause && ++n % 32 === 0) await pause();
  }
  workspace(companies);
}

// This path is only for the unfiltered seats list, with optional ICP.
// Keep full-time demand in the input for the Type filter's alternative counts.
// Following and Unlocked are independent of ICP. Other tabs count seats.
export function hiringInputs(infos: CoInfo[], me: Me, f: Filters) {
  const fits = icpApplies(f, "hiring", me) ? icpTest(me.icp!) : null;
  const tabs = { all: 0, repeat: 0, hiring: 0, following: 0, unlocked: 0 } as Facets["tabs"];
  const rows = { companies: [] as Row[], engagements: [] as Row[], people: [] as Row[] };
  const openings: Row[] = [];
  for (const i of infos) {
    const x = entry(i);
    tabs.following += x.following;
    tabs.unlocked += x.unlocked;
    for (const r of x.demand) rows.engagements.push(r);
    if (fits && !fits(i.c)) continue;
    for (const r of x.companies) rows.companies.push(r);
    for (const r of x.people) rows.people.push(r);
    tabs.all += x.all;
    tabs.repeat += x.repeat;
    tabs.hiring += x.demand.length;
    for (const r of x.openings) openings.push(r);
  }
  return { tabs, rows, openings };
}

// Keep counters, never a member's assembled workspace. Counts permit removing
// an overridden record even when it was the last one with a particular flag.
type Base = ReadonlyMap<string, CompanyRec>;
function emptyCounts() {
  return { all: 0, repeat: 0, hiring: 0, following: 0, unlocked: 0, holder: 0, person: 0, company: 0,
    industry: 0, roles: 0, seenHolder: 0, seenPerson: 0, inconsistent: 0 };
}
function count(n: ReturnType<typeof emptyCounts>, x: ReturnType<typeof project>, sign: number) {
  n.all += sign * x.all;
  n.repeat += sign * x.repeat;
  n.hiring += sign * x.demand.length;
  n.following += sign * x.following;
  n.unlocked += sign * x.unlocked;
  if (x.kind !== "none") n[x.kind] += sign;
  if (x.industry) n.industry += sign;
  if (x.roles) n.roles += sign;
  if (x.holder) n.seenHolder += sign;
  if (x.person) n.seenPerson += sign;
  if (x.companies.length && !x.roles) n.inconsistent += sign;
}
function summarize(base: Base) {
  const counts = emptyCounts();
  const byId = new Map<string, CompanyRec>();
  const personal = new Set<CompanyRec>();
  for (const c of base.values()) {
    const x = entryFor(c);
    byId.set(c.id, c);
    count(counts, x, 1);
    if (x.own || c.following) personal.add(c);
  }
  return { counts, byId, personal };
}
const workspaces = new WeakMap<Base, ReturnType<typeof summarize>>();
function workspace(base: Base) {
  let summary = workspaces.get(base);
  if (!summary) workspaces.set(base, summary = summarize(base));
  return summary;
}

export type HiringContext = Pick<FirstList, "steps" | "has" | "follows"> & { tabs: Facets["tabs"] };
export function hiringContext(base: Base, overrides: CompanyRec[], me: Me, f: Filters, since: string, dates?: (values: string[]) => void): HiringContext | undefined {
  const shared = workspace(base);
  const n = { ...shared.counts };
  const personal = new Set(shared.personal);
  const changed = new Map<string, CompanyRec>();
  for (const c of overrides) {
    const prev = shared.byId.get(c.id);
    if (!prev) return undefined;
    count(n, records.get(prev)!, -1);
    personal.delete(prev);
    const x = entryFor(c);
    count(n, x, 1);
    if (x.own || c.following) personal.add(c);
    changed.set(c.id, c);
  }
  if (n.inconsistent) return undefined;
  // Profile criteria are viewer-specific. Evaluate them against the current
  // records without building, decorating or sorting the entire table.
  if (icpApplies(f, "hiring", me)) {
    const fits = icpTest(me.icp!);
    n.all = n.repeat = n.hiring = 0;
    for (const original of base.values()) {
      const c = changed.get(original.id) ?? original;
      const x = records.get(c)!;
      if (!x.all || !fits(c)) continue;
      n.all += x.all;
      n.repeat += x.repeat;
      n.hiring += x.demand.length;
    }
  }
  const kind = n.holder ? "holder" : n.person ? "person" : n.company ? "company" : "none";
  const own = Array.from(personal);
  const seats = mySeats(deriveAll(own), me);
  dates?.(own.flatMap(c => c.following && c.updatedAt ? [c.updatedAt] : []));
  return {
    tabs: { all: n.all, repeat: n.repeat, hiring: n.hiring, following: n.following, unlocked: n.unlocked } as Facets["tabs"],
    steps: { kind, seen: !!n.seenHolder || (kind === "person" && !!n.seenPerson), seats: { n: seats.length, missing: seatsMissing(seats), held: seatsHeld(seats) } },
    has: { industry: !!n.industry, roles: !!n.roles },
    follows: since ? own.filter(c => c.following && c.updatedAt && c.updatedAt > since).length : undefined,
  };
}
