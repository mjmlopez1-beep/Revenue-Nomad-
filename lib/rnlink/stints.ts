/**
 * The jobs on a Revenue Nomad profile page as the clients set-up lists (RN_PROFILE_LINK, ./pasted.ts). Pure.
 *
 *   one client     several jobs at one company that overlap or follow on from each other are one row, from the first start to the
 *                  last end. Two times apart stay two rows. A job with no start joins the row beside it.
 *   what it was    the page doesn't say which jobs were fractional and which were full-time, so nothing here does.
 *   whose page     the page's own data names its owner and holds what the link ends in. Both have to fit, or it is nobody's.
 */
import { functionOf } from "../tableFields";
import { sameName } from "../personName";
import { WITHHELD, coFold, fnOfCategory } from "./model";
import type { PageBlock, PageJob } from "./page";

export interface PageClient {
  company: string;
  title: string;
  fn: string | null;
  start: string | null;
  /** Null while it goes on, and when the page doesn't say. */
  end: string | null;
  current: boolean;
}

/** The month after this one. */
export const monthAfter = (m: string) => {
  const n = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
};
type Run = PageClient & { last: string };

export function clientsOnPage(b: PageBlock, nowMonth: string): PageClient[] {
  const cat = fnOfCategory(b.owner?.category ?? null)?.fn ?? null;
  const at = new Map<string, PageJob[]>();
  for (const j of b.jobs) {
    const k = coFold(j.company);
    if (!k || WITHHELD.test(j.company)) continue;
    at.set(k, [...(at.get(k) ?? []), j]);
  }
  const out: PageClient[] = [];
  for (const jobs of at.values()) {
    const runs: Run[] = [];
    // The first start first. One with no start comes last, and joins the newest row.
    for (const j of [...jobs].sort((x, y) => (x.start ?? "9999").localeCompare(y.start ?? "9999"))) {
      // A month still to come is when the work is due to end: they work there now.
      const current = j.current || (!!j.end && j.end > nowMonth);
      const end = current ? null : j.end;
      const last = current ? nowMonth : (end ?? j.start ?? "");
      const one: Run = { company: j.company, title: j.role, fn: functionOf(j.role) ?? cat, start: j.start, end, current, last };
      const run = runs[runs.length - 1];
      // No end on the page and not there now: how long it went on is not known, so only what starts by the next month joins it.
      if (!run || (j.start && run.last && j.start > monthAfter(run.last))) {
        runs.push(one);
        continue;
      }
      // The newest job names the row.
      const newer = one.title && (one.last >= run.last || !run.title);
      if (newer) (run.title = one.title), (run.fn = one.fn);
      if (one.last > run.last || (one.last === run.last && !run.end)) run.end = one.end;
      run.last = one.last > run.last ? one.last : run.last;
      run.start ??= one.start;
      if (one.current) run.current = true;
      if (run.current) run.end = null;
    }
    for (const { last: _last, ...r } of runs) out.push(r);
  }
  // What goes on now first, then the newest.
  return out.sort((x, y) => Number(y.current) - Number(x.current) || (y.end ?? y.start ?? "").localeCompare(x.end ?? x.start ?? "") || (y.start ?? "").localeCompare(x.start ?? ""));
}

const fold = (n: string) => n.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\s]/gu, "").trim().split(/\s+/).filter(Boolean);
/**
 * The page's name fits the member's: the same first and last name, a short form of the first ("Dan", "Daniel"), or a last name
 * that is only its first letter on one of the two.
 */
export function nameFits(page: string, member: string): boolean {
  if (sameName(page, member)) return true;
  const [a, b] = [fold(page), fold(member)];
  if (a.length < 2 || b.length < 2) return false;
  const [af, bf, al, bl] = [a[0], b[0], a[a.length - 1], b[b.length - 1]];
  const first = af === bf;
  const short = Math.min(af.length, bf.length) >= 3 && (af.startsWith(bf) || bf.startsWith(af));
  const initial = (al.length === 1 || bl.length === 1) && al[0] === bl[0];
  return al === bl ? first || short : first && initial;
}

/** The same first and last name in full, whatever stands between. Any other fit (a short first name, a last name's first letter) is asked about first. */
export function nameClear(page: string, member: string): boolean {
  if (sameName(page, member)) return true;
  const [a, b] = [fold(page), fold(member)];
  return a.length > 1 && b.length > 1 && a[0] === b[0] && a[a.length - 1] === b[b.length - 1] && a[a.length - 1].length > 1;
}

/** The part of the page this link opens: named, and holding what the link ends in. The fullest one, when the page says it twice. */
export const blockOf = (blocks: PageBlock[], end: string): PageBlock | null =>
  blocks.filter((b) => !!b.owner && b.owner.ends.includes(end.toLowerCase())).sort((x, y) => y.jobs.length - x.jobs.length)[0] ?? null;
