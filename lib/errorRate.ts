/**
 * Server errors, watched (rel19): every answer the server sends to a page or an API route is counted, in memory, in
 * 10-second buckets that make up a rolling 5-minute window. When a full window (the server has been counting for 5
 * minutes) holds at least ALERT_MIN_REQUESTS answers and more than ALERT_RATE of them are 5xx, the admins
 * (RN_ADMIN_EMAILS) get one email through the mailer every email uses (lib/email.ts sendEmail): the error rate, the
 * answers counted, the 3 paths that failed most and a link to Pilot metrics, where Health shows the last alert and the
 * current rate. At most one email an hour.
 *
 * On in production (NODE_ENV=production, as `next start` runs) with no variable to set; RN_ERROR_ALERT=off turns it
 * off. Without email set up (RESEND_API_KEY) nothing goes out and the alert is still noted for Health.
 *
 * Counted where every answer leaves the server (instrumentation.ts watchAnswers): the Node server's `request` event,
 * each answer's status read when it finishes. Next's own files, static files and the health check are not counted.
 * The state sits on globalThis, because instrumentation and the route handlers are separate bundles in one process.
 */

export const WINDOW_MS = 5 * 60_000;
export const BUCKET_MS = 10_000;
/** A window this small never alerts: two failures in ten answers is noise. */
export const ALERT_MIN_REQUESTS = 50;
/** More than this share of 5xx answers in a full window alerts. */
export const ALERT_RATE = 0.02;
/** One email an hour at most. */
export const ALERT_EVERY_MS = 60 * 60_000;
/** Paths kept a bucket (each failing path counted), so a scan of random addresses can't grow memory. */
const PATHS_PER_BUCKET = 200;

type Bucket = { at: number; n: number; err: number; paths: Map<string, number> };
export type ErrorAlert = { at: string; rate: number; requests: number; errors: number; top: { path: string; n: number }[]; mailed: number; to: number };
export type ErrorRateNow = { requests: number; errors: number; rate: number; full: boolean; since: string };
type Sender = (to: string, subject: string, text: string, html: string) => Promise<boolean>;
type Watch = { started: number; buckets: Bucket[]; last: ErrorAlert | null; lastAt: number; sending: boolean; sender: Sender | null; clock: (() => number) | null };

const g = globalThis as typeof globalThis & { __merlinErrorRate?: Watch };
const watch = (): Watch => (g.__merlinErrorRate ??= { started: Date.now(), buckets: [], last: null, lastAt: 0, sending: false, sender: null, clock: null });
const now = () => watch().clock?.() ?? Date.now();

/** On unless RN_ERROR_ALERT=off; in production only, so a dev server or a script never counts. */
export const errorAlertOn = (env: Record<string, string | undefined> = process.env) => env.NODE_ENV === "production" && (env.RN_ERROR_ALERT ?? "").trim().toLowerCase() !== "off";

/** The path an answer is counted under: no query, ids and long numbers folded so one failing route reads as one line. */
export function pathKey(url: string): string {
  let p = String(url ?? "").split("?")[0].split("#")[0] || "/";
  p = p
    .split("/")
    .map((s) => (s.length > 24 || /\d{4,}/.test(s) || /^[a-z]_[A-Za-z0-9_-]{6,}$/.test(s) ? ":id" : s))
    .join("/");
  return p.slice(0, 120);
}

/** Counted: pages and API routes. Not Next's files, a file with a dot (an icon, a script) or the health check. */
export function counted(url: string): boolean {
  const p = String(url ?? "").split("?")[0];
  if (p.startsWith("/_next/") || p === "/api/health" || p.startsWith("/api/health/")) return false;
  const last = p.slice(p.lastIndexOf("/") + 1);
  return !last.includes(".");
}

function prune(w: Watch, t: number) {
  const from = t - WINDOW_MS;
  while (w.buckets.length && w.buckets[0].at + BUCKET_MS <= from) w.buckets.shift();
}

/** The last 5 minutes: answers, 5xx answers, their share, and whether the server has counted for a whole window yet. */
export function errorRateNow(t = now()): ErrorRateNow {
  const w = watch();
  prune(w, t);
  let n = 0;
  let err = 0;
  for (const b of w.buckets) {
    n += b.n;
    err += b.err;
  }
  return { requests: n, errors: err, rate: n ? err / n : 0, full: t - w.started >= WINDOW_MS, since: new Date(w.started).toISOString() };
}

/** The last alert (null: none since the server started). */
export const lastErrorAlert = (): ErrorAlert | null => watch().last;

/** One answer sent: its address and status. */
export function noteAnswer(url: string, status: number, t = now()): void {
  if (!counted(url)) return;
  const w = watch();
  const at = t - (t % BUCKET_MS);
  let b = w.buckets[w.buckets.length - 1];
  const rolled = !b || b.at !== at;
  if (rolled) {
    b = { at, n: 0, err: 0, paths: new Map() };
    w.buckets.push(b);
    prune(w, t);
  }
  b.n++;
  const bad = status >= 500;
  if (bad) {
    b.err++;
    const k = pathKey(url);
    if (b.paths.has(k) || b.paths.size < PATHS_PER_BUCKET) b.paths.set(k, (b.paths.get(k) ?? 0) + 1);
  }
  if (bad || rolled) void checkErrors(t);
}

/** The paths that failed most in the window, at most `n`. */
export function topFailing(n = 3, t = now()): { path: string; n: number }[] {
  const w = watch();
  prune(w, t);
  const m = new Map<string, number>();
  for (const b of w.buckets) for (const [k, v] of b.paths) m.set(k, (m.get(k) ?? 0) + v);
  return [...m.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([path, c]) => ({ path, n: c }));
}

/** Should the window alert now: full, at least 50 answers, more than 2% of them 5xx, and no alert in the last hour. */
export function shouldAlert(r: ErrorRateNow, lastAt: number, t: number): boolean {
  return r.full && r.requests >= ALERT_MIN_REQUESTS && r.errors / r.requests > ALERT_RATE && (!lastAt || t - lastAt >= ALERT_EVERY_MS);
}

const pct = (x: number) => `${(Math.round(x * 1000) / 10).toFixed(1)}%`;

/** The admins' email: the rate, the count, the top 3 failing paths and the link to Health. */
export function alertMail(r: { rate: number; requests: number; errors: number; top: { path: string; n: number }[] }, origin: string) {
  const link = `${origin.replace(/\/+$/, "")}/?p=metrics`;
  const subject = `Merlin: ${pct(r.rate)} of answers failed in the last 5 minutes`;
  const lines = r.top.map((x) => `${x.path}: ${x.n} failed`);
  const text = [
    `${r.errors} of ${r.requests} answers in the last 5 minutes were server errors (${pct(r.rate)}).`,
    "",
    "Failing most:",
    ...(lines.length ? lines : ["No path on file."]),
    "",
    `Health: ${link}`,
    "",
    "Merlin sends this at most once an hour.",
  ].join("\n");
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const html = [
    `<p>${r.errors} of ${r.requests} answers in the last 5 minutes were server errors (<b>${pct(r.rate)}</b>).</p>`,
    "<p>Failing most:</p>",
    `<ul>${(lines.length ? lines : ["No path on file."]).map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`,
    `<p><a href="${esc(link)}">Open Health</a></p>`,
    "<p>Merlin sends this at most once an hour.</p>",
  ].join("\n");
  return { subject, text, html, link };
}

const admins = () =>
  (process.env.RN_ADMIN_EMAILS ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter((x) => x.includes("@"));

/** Look at the window and, when it alerts, note the alert and email the admins (once an hour at most). */
export async function checkErrors(t = now()): Promise<ErrorAlert | null> {
  const w = watch();
  if (w.sending) return null;
  const r = errorRateNow(t);
  if (!shouldAlert(r, w.lastAt, t)) return null;
  w.sending = true;
  w.lastAt = t;
  try {
    const top = topFailing(3, t);
    const to = admins();
    const alert: ErrorAlert = { at: new Date(t).toISOString(), rate: r.rate, requests: r.requests, errors: r.errors, top, mailed: 0, to: to.length };
    w.last = alert;
    console.error(`ERROR RATE ${pct(r.rate)} of ${r.requests} answers in 5 minutes; failing most: ${top.map((x) => `${x.path} (${x.n})`).join(", ") || "none"}`);
    const mail = alertMail(alert, process.env.RN_PUBLIC_URL || "https://post.revenuenomad.com");
    const send: Sender = w.sender ?? (async (a, s, tx, h) => (await import("./email")).sendEmail(a, s, tx, h));
    for (const a of to) if (await send(a, mail.subject, mail.text, mail.html).catch(() => false)) alert.mailed++;
    return alert;
  } finally {
    w.sending = false;
  }
}

/** For the checks only: a sender instead of the mailer, a clock, and a fresh start. */
export function errorRateForTests(o: { sender?: Sender | null; clock?: (() => number) | null; reset?: boolean } = {}): void {
  const w = watch();
  if (o.reset) {
    w.buckets = [];
    w.last = null;
    w.lastAt = 0;
    w.started = o.clock ? o.clock() : Date.now();
  }
  if (o.sender !== undefined) w.sender = o.sender;
  if (o.clock !== undefined) w.clock = o.clock;
}

/** For Health (AdminStats.errors): the current window and the last alert. */
export const errorHealth = () => ({ now: errorRateNow(), last: lastErrorAlert(), on: errorAlertOn() });
