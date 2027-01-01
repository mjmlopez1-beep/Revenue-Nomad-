/**
 * How fresh Merlin's data is, for the new admin's Data page (RN_ADMIN3, app/post/admin3/Data3.tsx): open roles, people, funding
 * and company facts, each with when it was last read and how many were added in the last 7 days. Totals and dates only: never a
 * company, a person or who added what.
 *
 * Only dates the state holds:
 *   roles     the last scan in which a job board answered; new ones are the scan's own count (AdminStats.scan.opened7).
 *   people    the last website leadership page read; new ones are the people added to a record. A leader found on a website keeps
 *             no first date, so none is counted.
 *   funding   the last day of SEC filings read; new ones are the raises recorded.
 *   facts     the last company website read for its facts; new ones are the facts dated in those days, from a website or a person.
 * What a test account added is left out, as everywhere in Admin.
 */
import type { Seed, State } from "./table";

const DAY = 86_400_000;
export const NEW_DAYS = 7;
/** Rows read before the thread is given back. */
const SLICE = 2000;

export interface FreshRow {
  key: "roles" | "people" | "funding" | "facts";
  /** When it was last read (ISO). Null: never. */
  read: string | null;
  /** Added in the last NEW_DAYS days. Null: counted elsewhere (the scan's own number). */
  added: number | null;
}

export async function freshFor(seed: Pick<Seed, "companies">, s: State, tests: ReadonlySet<string>, nowMs: number, pause?: (() => Promise<unknown> | unknown) | null): Promise<FreshRow[]> {
  const from = nowMs - NEW_DAYS * DAY;
  const isNew = (iso: string | undefined, by?: string) => {
    const t = Date.parse(iso ?? "");
    return t >= from && t <= nowMs && !(by && tests.has(by));
  };
  let seen = 0;
  const step = async () => void (++seen % SLICE === 0 && (await pause?.()));
  let last: string | null = null;
  const later = (iso: string | null | undefined) => void (iso && Date.parse(iso) <= nowMs && (!last || iso > last) && (last = iso));
  const took = () => ((v) => ((last = null), v))(last);

  later(s.scan?.lastOkAt ?? (s.scan?.sources?.some((x) => !x.error) ? s.scan.lastRunAt : null));
  const roles: FreshRow = { key: "roles", read: took(), added: null };

  for (const r of Object.values(s.leaders ?? {})) {
    later(r.readAt ?? (r.ok || r.status === "found" || r.status === "none" ? r.checkedAt : null));
    await step();
  }
  let added = 0;
  for (const c of s.contacts) {
    if (isNew(c.at, c.by)) added++;
    await step();
  }
  const people: FreshRow = { key: "people", read: took(), added };

  for (const at of Object.values(s.funding?.days ?? {})) later(at);
  if (!s.funding?.last?.error) later(s.funding?.lastRunAt);
  const funding: FreshRow = { key: "funding", read: took(), added: (s.funding?.raises ?? []).filter((r) => isNew(r.at)).length };

  const companies = new Set<string>();
  for (const c of seed.companies) (companies.add(c.id), await step());
  for (const c of s.companies) (companies.add(c.id), await step());
  added = 0;
  for (const k in s.values) {
    const v = s.values[k];
    if (v.status === "live" && v.value && isNew(v.at, v.by) && companies.has(k.slice(0, k.indexOf(".")))) added++;
    await step();
  }
  const run = s.about?.lastRun;
  if (run && run.done > run.failed) later(run.startedAt);
  return [roles, people, funding, { key: "facts", read: took(), added }];
}
