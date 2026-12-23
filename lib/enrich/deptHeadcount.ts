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

/** A company the provider had no answer for is asked again after a week; one whose lookup failed, after a day. */
export const MISS_WAIT_DAYS = 7;
export const FAIL_WAIT_DAYS = 1;
/** The service refused Merlin itself (its key, terms or rate): no company is at fault, and nobody is asked for an hour. */
export const REFUSED_WAIT_MS = 60 * 60_000;

/** State.deptHeadcountRun: the day's lookups; companies not to ask again before a time; and answers of a pass still going. */
export interface DeptRun {
  day: string;
  n: number;
  wait?: Record<string, string>;
  /** Saved as each company answers, moved to deptHeadcount in one write when the pass ends (that write works everyone's signals out again). */
  held?: Record<string, DeptHeadcount>;
  /** Nobody is asked before this. */
  until?: string;
}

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
  const run = s.deptHeadcountRun;
  const out: { companyId: string; url: string }[] = [];
  for (const id of ids) {
    const co = g.companies.get(id);
    if (!co) continue;
    const h = s.deptHeadcount?.[id];
    if (h && nowMs - Date.parse(h.readAt) < DEPT_REFRESH_DAYS * DAY) continue;
    if (run?.held?.[id] || Date.parse(run?.wait?.[id] ?? "") > nowMs) continue;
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
  /** Called with each company's part as it is known, before the next is asked. */
  each?: (one: DeptFound) => Promise<unknown>;
}
/** A slow or silent service never holds a pass past this (and one lookup, which gives up by itself after a minute). */
export const PASS_MAX_MS = 5 * 60_000;

/** What one pass found: a record per company that answered, and the lookups it spent. */
export interface DeptFound {
  day: string;
  lookups: number;
  recs: { companyId: string; rec: DeptHeadcount }[];
  /** Companies with no answer, and when they may be asked again. */
  waits: { companyId: string; until: string }[];
  until?: string;
}

/**
 * The lookups of one pass, read from a state and never writing it: the due companies, two lookups each (everyone, then
 * recent hires), at most the day's cap of lookups, and stopped by the brake. Network only here; deptStore saves.
 */
export async function deptLookups(seed: Seed, s: State, o: DeptOpts = {}): Promise<DeptFound> {
  const env = o.env ?? process.env;
  const nowMs = o.nowMs ?? Date.now();
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const found: DeptFound = { day, lookups: 0, recs: [], waits: [] };
  if (!headcountOn(env) || Date.parse(s.deptHeadcountRun?.until ?? "") > nowMs) return found;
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
      if (!res.ok) return { why: res.out.s === "error" ? res.out.code : "miss" };
      return readDistribution(res.r) ?? { why: "miss" };
    };
    const before = found.lookups;
    const part: DeptFound = { day, lookups: 0, recs: [], waits: [] };
    const all = await ask(false);
    if ("why" in all) {
      const refused = all.why === "key" || all.why === "terms" || all.why === "rate";
      if (refused) part.until = new Date(nowMs + REFUSED_WAIT_MS).toISOString();
      else part.waits.push({ companyId: x.companyId, until: new Date(nowMs + (all.why === "miss" ? MISS_WAIT_DAYS : FAIL_WAIT_DAYS) * DAY).toISOString() });
    } else {
      const r = await ask(true);
      const recent = "why" in r ? null : r;
      part.recs.push({ companyId: x.companyId, rec: { dept: all.byDept, total: all.total, recentHiresByDept: recent?.byDept ?? {}, readAt: new Date(nowMs).toISOString(), source: DEPT_SOURCE } });
    }
    part.lookups = found.lookups - before;
    found.recs.push(...part.recs);
    found.waits.push(...part.waits);
    await o.each?.(part);
    if (part.until) {
      found.until = part.until;
      break;
    }
  }
  return found;
}

/** Count a company's lookups against the day, and keep its answer (or when to ask again) until the pass ends (deptPlace). */
export function deptHold(s: State, f: DeptFound): void {
  const was = s.deptHeadcountRun;
  const wait: Record<string, string> = {};
  // Waits that are over go.
  for (const [id, at] of Object.entries(was?.wait ?? {})) if (at.slice(0, 10) >= f.day) wait[id] = at;
  for (const x of f.waits) wait[x.companyId] = x.until;
  const until = f.until ?? was?.until;
  s.deptHeadcountRun = {
    day: f.day,
    n: (was?.day === f.day ? was.n : 0) + f.lookups,
    ...(Object.keys(wait).length ? { wait } : {}),
    held: { ...was?.held, ...Object.fromEntries(f.recs.map((x) => [x.companyId, x.rec])) },
    ...(until ? { until } : {}),
  };
}
/** Put the answers kept so far in their place: how many. */
export function deptPlace(s: State): number {
  const held = Object.entries(s.deptHeadcountRun?.held ?? {});
  for (const [id, rec] of held) (s.deptHeadcount ??= {})[id] = rec;
  if (s.deptHeadcountRun) delete s.deptHeadcountRun.held;
  return held.length;
}
/** Store what a pass found, and count its lookups against the day. */
export function deptStore(s: State, f: DeptFound): number {
  deptHold(s, f);
  deptPlace(s);
  return f.recs.length;
}

let running = false;
/**
 * The scheduler's check (lib/jobs.ts): one pass a tick while on, the lookups outside the write. Each company is saved as it is
 * answered, so a server stopped part way asks nobody twice; the next pass puts what that one kept in its place first.
 */
export async function maybeDeptHeadcount(nowMs = Date.now(), o: Omit<DeptOpts, "nowMs" | "each"> = {}): Promise<boolean> {
  if (running || !headcountOn(o.env ?? process.env)) return false;
  running = true;
  try {
    const place = async () => {
      if (Object.keys((await loadState()).deptHeadcountRun?.held ?? {}).length) await T.mutate((s: State) => deptPlace(s));
    };
    await place();
    let f: DeptFound;
    try {
      f = await deptLookups(await loadSeed(), await loadState(), { ...o, nowMs, each: (one) => T.mutate((s: State) => deptHold(s, one)) });
    } finally {
      await place();
    }
    // Counts only, never a company's name.
    if (f.lookups) console.log(`headcount: ${f.lookups} lookups, ${f.recs.length} companies answered, ${f.waits.length} wait to be asked again${f.until ? ", the service refused Merlin" : ""}`);
    return f.lookups > 0;
  } finally {
    running = false;
  }
}
