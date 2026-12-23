/**
 * Department headcount, an estimate (owner, Dec 18, 2026): how many people a shortlisted company has in sales and in
 * six other departments, and how many of them started in the last 90 days. The first wave's sales leader seat reads the
 * sales count as the seller count, and the recent sales hires as hiring velocity (lib/radar/wave1.ts).
 *
 * The one call, through Firecrawl's REST API (Merlin's approved paid tool, the same client and key as lib/starter):
 *
 *   POST https://api.firecrawl.dev/v2/scrape
 *   { "alexandria": { "provider": "blitzapi", "capability": "companies/employees-by-department",
 *                     "options": { "company_linkedin_url": "<company page>", "is_recent_hire": true? } } }
 *
 * which returns total_employees and distribution[] ({ department, count, percentage }): 1 credit a lookup, a miss free.
 * Counts run high and recent hires low, so every number is an estimate and says so.
 *
 * Who is looked up: only companies already shortlisted (on a member's pipeline or follow list, or on a member's Crystal
 * Ball in the last 30 days, which needs a signal), each at most every DEPT_REFRESH_DAYS, and only with a company page on
 * file. At most RN_HEADCOUNT_DAILY lookups a day (default 100). Off unless RN_HEADCOUNT=1 and FIRECRAWL_API_KEY is set.
 * A spend brake (the crawl worker's, when it lands) is a hook here: `brake()` true stops the pass.
 *
 * Member-facing words never name the provider or where it reads from: "Merlin's headcount read, Dec 2026" (DEPT_SAY).
 * A member's own "sales team size" fact wins over the estimate when it is newer (sellerCount). Nothing here logs a key,
 * a company or a count.
 */
import { loadSeed, loadState, tableInternals as T, type Seed, type State } from "../table";
import { callCapability, FIRECRAWL_SCRAPE_URL } from "../starter/provider";
import { DEPT_SOURCE, type DeptHeadcount, type DeptKey } from "./sellers";
export { DEPT_SAY, sellerCount, sellersWords, DEPT_SOURCE, type DeptHeadcount, type DeptKey } from "./sellers";

export const DEPT_PROVIDER = { provider: "blitzapi", capability: "companies/employees-by-department" } as const;
export const DEPT_REFRESH_DAYS = 30;
export const DEPT_DAILY_DEFAULT = 100;
/** Crystal Ball days this recent put a company on the shortlist. */
export const SHORTLIST_DAYS = 30;
const DAY = 86_400_000;

/** The provider's departments Merlin keeps, by Merlin's own key. Sales & Business Development is the sellers. */
export const DEPTS: Record<string, DeptKey> = {
  "Sales & Business Development": "sales",
  "Customer/Client Service": "service",
  "Advertising & Marketing": "marketing",
  "Finance & Accounting": "finance",
  Operations: "operations",
  "Information Technology": "it",
  "Human Resources": "hr",
};
export const headcountOn = (env: Record<string, string | undefined> = process.env) => env.RN_HEADCOUNT === "1" && !!env.FIRECRAWL_API_KEY?.trim();
export function dailyCap(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.RN_HEADCOUNT_DAILY);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEPT_DAILY_DEFAULT;
}

/** The companies to look up today, in order: pipeline, follows, then recent Crystal Ball companies. A page URL on file, due for a read. */
export function dueCompanies(seed: Seed, s: State, nowMs: number, max: number): { companyId: string; url: string }[] {
  if (max <= 0) return [];
  const ids: string[] = [];
  const push = (id: string) => void (!ids.includes(id) && ids.push(id));
  for (const log of Object.values((s as State & { pipeline?: Record<string, { entries?: { companyId: string }[] }> }).pipeline ?? {})) for (const e of log?.entries ?? []) push(e.companyId);
  for (const list of Object.values(s.follows ?? {})) for (const id of list ?? []) push(id);
  for (const m of Object.values(s.radar?.members ?? {}))
    for (const [day, rows] of Object.entries(m.days ?? {})) if (nowMs - Date.parse(`${day}T12:00:00Z`) <= SHORTLIST_DAYS * DAY) for (const r of rows ?? []) push(r.c);
  const g = T.graph(seed, s);
  const out: { companyId: string; url: string }[] = [];
  for (const id of ids) {
    const co = g.companies.get(id);
    if (!co) continue;
    const h = s.deptHeadcount?.[id];
    if (h && nowMs - Date.parse(h.readAt) < DEPT_REFRESH_DAYS * DAY) continue;
    const page = T.live(co, s, "linkedin");
    if (!page || !/linkedin\.com\/company\//i.test(page)) continue;
    out.push({ companyId: id, url: /^https?:\/\//i.test(page) ? page : `https://${page.replace(/^\/+/, "")}` });
    if (out.length >= max) break;
  }
  return out;
}

/** The distribution in one capability result, however it is wrapped. */
export function readDistribution(r: Record<string, unknown>): { total: number | null; byDept: Partial<Record<DeptKey, number>> } | null {
  const obj = (x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
  const d = obj(r.data) ?? obj(Array.isArray(r.records) ? r.records[0] : r.records) ?? r;
  const inner = obj(d.data) ?? d;
  const dist = Array.isArray(inner.distribution) ? inner.distribution : Array.isArray(d.distribution) ? d.distribution : null;
  if (!dist) return null;
  const byDept: Partial<Record<DeptKey, number>> = {};
  for (const x of dist) {
    const o = obj(x);
    const key = o ? DEPTS[String(o.department ?? "")] : undefined;
    const n = Number(o?.count);
    if (key && Number.isFinite(n) && n >= 0) byDept[key] = Math.round(n);
  }
  const t = Number(inner.total_employees ?? d.total_employees);
  return { total: Number.isFinite(t) && t >= 0 ? Math.round(t) : null, byDept };
}

export interface DeptOpts {
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  nowMs?: number;
  /** The crawl worker's spend brake, when it lands: true stops the pass. */
  brake?: () => boolean;
  /** How long one pass may take (PASS_MAX_MS): what is left waits for the next look. */
  maxMs?: number;
}
/** A slow or silent service never holds a pass past this (and one lookup, which gives up by itself after a minute). */
export const PASS_MAX_MS = 5 * 60_000;

/** What one pass found: a record per company that answered, and the lookups it spent. */
export interface DeptFound {
  day: string;
  lookups: number;
  recs: { companyId: string; rec: DeptHeadcount }[];
}

/**
 * The lookups of one pass, read from a state and never writing it: the due companies, two lookups each (everyone, then
 * recent hires), at most the day's cap of lookups, and stopped by the brake. Network only here; deptStore saves.
 */
export async function deptLookups(seed: Seed, s: State, o: DeptOpts = {}): Promise<DeptFound> {
  const env = o.env ?? process.env;
  const nowMs = o.nowMs ?? Date.now();
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const found: DeptFound = { day, lookups: 0, recs: [] };
  if (!headcountOn(env)) return found;
  const used = s.deptHeadcountRun?.day === day ? s.deptHeadcountRun.n : 0;
  const cap = dailyCap(env);
  const apiKey = env.FIRECRAWL_API_KEY!.trim();
  const began = performance.now();
  for (const x of dueCompanies(seed, s, nowMs, Math.floor(Math.max(0, cap - used) / 2))) {
    if (o.brake?.() || used + found.lookups + 2 > cap || performance.now() - began > (o.maxMs ?? PASS_MAX_MS)) break;
    const ask = async (recent: boolean) => {
      found.lookups++;
      const res = await callCapability(
        { ...DEPT_PROVIDER, options: { company_linkedin_url: x.url, ...(recent ? { is_recent_hire: true } : {}) } },
        { apiKey, fetch: o.fetch, url: FIRECRAWL_SCRAPE_URL, requestId: `dept-${T.pubId(x.companyId)}-${day}-${recent ? "r" : "a"}` },
        1,
      );
      return res.ok ? readDistribution(res.r) : null;
    };
    const all = await ask(false);
    if (!all) continue;
    const recent = await ask(true);
    found.recs.push({ companyId: x.companyId, rec: { dept: all.byDept, total: all.total, recentHiresByDept: recent?.byDept ?? {}, readAt: new Date(nowMs).toISOString(), source: DEPT_SOURCE } });
  }
  return found;
}

/** Store what a pass found, and count its lookups against the day. */
export function deptStore(s: State, f: DeptFound): number {
  for (const x of f.recs) (s.deptHeadcount ??= {})[x.companyId] = x.rec;
  const n = s.deptHeadcountRun?.day === f.day ? s.deptHeadcountRun.n : 0;
  s.deptHeadcountRun = { day: f.day, n: n + f.lookups };
  return f.recs.length;
}

let running = false;
/** The scheduler's check (lib/jobs.ts): one pass a tick while on, the lookups outside the write, saved in one write. */
export async function maybeDeptHeadcount(nowMs = Date.now(), o: Omit<DeptOpts, "nowMs"> = {}): Promise<boolean> {
  if (running || !headcountOn(o.env ?? process.env)) return false;
  running = true;
  try {
    const f = await deptLookups(await loadSeed(), await loadState(), { ...o, nowMs });
    if (f.lookups) {
      await T.mutate((s: State) => deptStore(s, f));
      // Counts only, never a company's name.
      console.log(`headcount: ${f.lookups} lookups, ${f.recs.length} companies answered`);
    }
    return f.lookups > 0;
  } finally {
    running = false;
  }
}
