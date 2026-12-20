// A record is immutable once assembled. A write replaces just the affected
// records. Personal overrides therefore never reuse another viewer's facts.
import {
  deriveAll, icpApplies, icpTest, isFirm, isFullTimeJob, onePerRole, oneRolePerOpening,
  rowsFor, tabTest, type CoInfo, type Facets, type Filters, type Row,
} from "@/app/post/model";
import type { CompanyRec, Me } from "./tableTypes";

function project(i: CoInfo) {
  const seats = isFirm(i.c) ? [] : rowsFor("engagements", [i]);
  const demand = seats.filter(r => tabTest("hiring", r));
  // Both duplicate keys include the company. Deduplicate within a record,
  // in seat order, before applying company-level ICP and function scope.
  const eligible = (r: Row) => tabTest("hiring", r) && (!r.e || !isFullTimeJob(r.e));
  const openings = oneRolePerOpening(onePerRole(demand.filter(eligible)));
  return {
    demand, openings,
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

export async function warmHiring(companies: Iterable<CompanyRec>, pause: (() => Promise<void> | void) | null) {
  let n = 0;
  for (const c of companies) {
    if (records.has(c)) continue;
    entry(deriveAll([c])[0]);
    if (pause && ++n % 32 === 0) await pause();
  }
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
