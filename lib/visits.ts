/**
 * Visits: views of public pages by browsers that aren't signed in, counted on the server per UTC
 * day (middleware.ts). Only the day's total is kept: never an address, a browser, a page, a cookie
 * or anything else about who looked. No outside tracker, no script on the page, no new cookie.
 *
 * The counts live in their own small file next to the state (<data dir>/visits.json), as
 * { days: { "2026-12-07": 14, ... } }, so the middleware never touches the state file. Counts are
 * held in memory and written a few seconds later, in one write.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseOwn } from "./ownKeys";

export interface VisitCounts {
  /** UTC day (YYYY-MM-DD) to the number of public page views that day. */
  days: Record<string, number>;
}

export const VISITS_FILE = "visits.json";
/** How long counts wait in memory before they are written. */
const FLUSH_MS = 5_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The data folder, as lib/table.ts reads it (read each time, so a test can point it elsewhere). */
function dataDir(): string {
  const serverless = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  return process.env.RN_DATA_DIR || (serverless ? path.join("/tmp", "revenue-nomad") : path.join(process.cwd(), "data"));
}
export const visitsPath = () => path.join(dataDir(), VISITS_FILE);
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** What the file holds, cleaned: only days and whole counts. Empty when there is no file yet. */
export async function readVisits(): Promise<VisitCounts> {
  try {
    const raw = parseOwn(await fs.readFile(visitsPath(), "utf8")) as { days?: Record<string, unknown> };
    const days: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw?.days ?? {})) if (DAY_RE.test(k) && Number.isInteger(v) && (v as number) > 0) days[k] = v as number;
    return { days };
  } catch {
    return { days: {} };
  }
}

let pending = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | null = null;
let writing: Promise<void> = Promise.resolve();

/** Count one public page view on the day `nowMs` falls in. Nothing else is taken. */
export function countVisit(nowMs: number = Date.now()): void {
  const day = dayOf(nowMs);
  pending.set(day, (pending.get(day) ?? 0) + 1);
  if (!timer) {
    timer = setTimeout(() => void flushVisits().catch((e) => console.error("visits not saved", e)), FLUSH_MS);
    (timer as { unref?: () => void }).unref?.();
  }
}

/** Write the counts held in memory now. Writes run one at a time. */
export function flushVisits(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  writing = writing.then(async () => {
    if (!pending.size) return;
    const add = pending;
    pending = new Map();
    const cur = await readVisits();
    for (const [day, n] of add) cur.days[day] = (cur.days[day] ?? 0) + n;
    const file = visitsPath();
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    await fs.writeFile(tmp, JSON.stringify({ days: cur.days }));
    await fs.rename(tmp, file);
  });
  return writing;
}

/** Crawlers and link previews: not a visit. The browser's name is only read here, never kept. */
const NOT_A_PERSON = /bot|crawl|spider|slurp|facebookexternalhit|embedly|preview|monitor|uptime|pingdom|curl|wget|python|go-http|node-fetch|axios|lighthouse/i;

/**
 * A request is a public page view: a GET for a page the browser loads whole (sec-fetch-dest
 * "document", where the browser says), by a browser with no sign-in cookie, not a prefetch or a
 * background data request, and not a crawler. Reads the request only to decide. Next takes its own
 * flight headers and ?_rsc= off before the middleware sees them, so sec-fetch-dest is what tells a
 * click inside the site from a page load.
 */
export function isPublicPageView(req: { method: string; header: (name: string) => string | null; signedIn: boolean; /** The address carries ?_rsc= (the page's own background request on a click or a prefetch: Next takes its header off before the middleware sees it). */ rsc?: boolean }): boolean {
  if (req.method !== "GET" || req.signedIn || req.rsc) return false;
  if (req.header("rsc") || req.header("next-router-prefetch") || req.header("next-router-state-tree") || req.header("next-url")) return false;
  // A page's own background requests (a click inside the site, a prefetch) are fetches: only a page the browser loads whole counts.
  const dest = req.header("sec-fetch-dest");
  if (dest && dest !== "document") return false;
  if (/text\/x-component/i.test(req.header("accept") ?? "")) return false;
  const purpose = `${req.header("purpose") ?? ""} ${req.header("sec-purpose") ?? ""} ${req.header("x-purpose") ?? ""}`;
  if (/prefetch|prerender/i.test(purpose)) return false;
  const ua = req.header("user-agent") ?? "";
  return !!ua && !NOT_A_PERSON.test(ua);
}
