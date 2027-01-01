/**
 * What the read models did, in counts: one log line every RN_VIEWS_LOG_MS while anything happened, and the admin page's
 * numbers (GET /api/admin/views). Names of kinds and reasons only, never a member, a company or an id.
 */
import { viewsTiming } from "./env";

const counts = new Map<string, number>();
const total = new Map<string, number>();
const series = new Map<string, number[]>();
let who = "";

export function count(name: string, n = 1): void {
  counts.set(name, (counts.get(name) ?? 0) + n);
  total.set(name, (total.get(name) ?? 0) + n);
}
export function measure(name: string, ms: number): void {
  const xs = series.get(name) ?? [];
  xs.push(Math.round(ms));
  if (xs.length > 500) xs.shift();
  series.set(name, xs);
}
/** How old a served answer was. */
export const countAge = (ms: number) => measure("age", ms);

const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] : 0;
};
const words = (xs: number[]) => `p50 ${pct(xs, 50)} p95 ${pct(xs, 95)} max ${pct(xs, 100)} ms`;

let timer: ReturnType<typeof setInterval> | null = null;
/** `unref`: the log line never keeps the process up. */
export function startMetrics(side: "web" | "worker", unref: boolean): void {
  who = side;
  if (timer) return;
  timer = setInterval(say, viewsTiming().logMs);
  if (unref) timer.unref?.();
}
export function say(): void {
  if (!counts.size && !series.size) return;
  const c = [...counts].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, n]) => `${k} ${n}`);
  const m = [...series].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, xs]) => `${k} ${words(xs)}`);
  console.log(`views ${who}: ${[...c, ...m].join(", ")}`);
  counts.clear();
  series.clear();
}
/** Since this process started. */
export const metricsNow = (): Record<string, number> => Object.fromEntries([...total].sort(([a], [b]) => (a < b ? -1 : 1)));
