/**
 * Starter emails (lib/starter), mode "nightly" (owner, Dec 29, 2026): what one night may spend, and that only one run goes
 * at a time whichever process started it. The run itself is lib/starter/run.ts, as for an admin's.
 *
 *  - The credits are counted in a small file in the data folder (starter-nightly.json), beside the state: at most
 *    nightlyCredits() on a UTC day and NIGHT_MONTH_MAX in a calendar month, decision makers and fractionals together. A call's
 *    highest price is written down before it is asked for, so a stop in the middle can only count too many. It is put right
 *    when the answer says what it cost or is a plain refusal. One that is lost on the way stays counted in full.
 *  - A night ends at UTC midnight. A run left open from the day before ends without a call.
 *  - Before each call too: the credits left at the provider, less the reserve (RN_STARTER_RESERVE) and what the wider job
 *    search may still use today (lib/scan/wideStore.ts), and the month's budget with the job search's own credits counted in.
 *  - The lock (starter-run.lock) is held by whichever process has a run going, an admin's or the night's, and is touched
 *    while it goes. One not touched for LOCK_STALE_MS belongs to a process that died, and the next one takes it.
 *
 * Counts only, in both files: never a name, an email or a domain.
 */
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseOwn } from "../ownKeys";
import { jobsWide } from "../scan/wide";
import { WIDE_DAY_CAP, WIDE_MONTH_CAP, WideStore } from "../scan/wideStore";
import { DATA_DIR } from "../table";
import { budgetLeft, creditsLeft, reserveOf } from "./again";
import { NIGHT_MONTH_MAX, nightlyCredits, type StarterStop } from "./types";

type Env = Record<string, string | undefined>;

/* ---------- one run at a time, across processes ---------- */

export const LOCK_STALE_MS = 2 * 60_000;
const lockFile = () => path.join(DATA_DIR, "starter-run.lock");
const codeOf = (e: unknown) => (e as { code?: string })?.code;

/** The lock on running at all: a function that gives it back, or null while a run holds it, here or in another process. */
export async function holdRun(staleMs = LOCK_STALE_MS): Promise<(() => Promise<void>) | null> {
  const file = lockFile();
  const me = randomUUID();
  const mine = () => fs.readFile(file, "utf8").then((x) => x === me, () => false);
  await fs.mkdir(DATA_DIR, { recursive: true });
  // Written whole beside it and linked into place: the lock is never there without its owner, and a second one never replaces it.
  const put = async (): Promise<boolean> => {
    const tmp = `${file}.${me}`;
    try {
      await fs.writeFile(tmp, me, { mode: 0o600 });
      await fs.link(tmp, file);
      return true;
    } catch (e) {
      if (codeOf(e) === "EEXIST") return false;
      throw e;
    } finally {
      await fs.rm(tmp, { force: true }).catch(() => undefined);
    }
  };
  if (!(await put())) {
    const was = await fs.readFile(file, "utf8").catch(() => null);
    const at = await fs.stat(file).then((x) => x.mtimeMs, () => null);
    if (was !== null && at !== null && Date.now() - at < staleMs) return null;
    if (was !== null) {
      // Its process died. Taken aside first: of two that see it, one moves it.
      const aside = `${file}.${me}.old`;
      const moved = await fs.rename(file, aside).then(() => true, () => false);
      if (!moved) return null;
      const got = await fs.readFile(aside, "utf8").catch(() => null);
      // Somebody took it over between the look and the move: theirs goes back.
      if (got !== was) {
        await fs.link(aside, file).catch(() => undefined);
        await fs.rm(aside, { force: true });
        return null;
      }
      await fs.rm(aside, { force: true });
    }
    if (!(await put())) return null;
  }
  const timer = setInterval(() => void mine().then((ok) => (ok ? fs.utimes(file, new Date(), new Date()) : undefined)).catch(() => undefined), Math.max(50, Math.floor(staleMs / 6)));
  timer.unref?.();
  return async () => {
    clearInterval(timer);
    if (await mine()) await fs.rm(file, { force: true });
  };
}

/* ---------- the night's credits ---------- */

interface NightFile {
  v: 1;
  day: string;
  used: number;
  month: string;
  monthUsed: number;
  /** The run that had this day. */
  run: string;
}
export const nightFile = (dir = DATA_DIR) => path.join(dir, "starter-nightly.json");
const whole = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
/** The file, a new one when there is none. One that can't be read is an error, never a fresh start: its count is what holds the caps. */
export async function readNight(): Promise<NightFile> {
  let text: string;
  try {
    text = await fs.readFile(nightFile(), "utf8");
  } catch (e) {
    if (codeOf(e) !== "ENOENT") throw e;
    return { v: 1, day: "", used: 0, month: "", monthUsed: 0, run: "" };
  }
  const d = parseOwn(text) as NightFile;
  if (d?.v !== 1 || typeof d.day !== "string" || typeof d.month !== "string" || typeof d.run !== "string" || !whole(d.used) || !whole(d.monthUsed)) throw new Error("starter-nightly.json is not readable");
  return d;
}
async function writeNight(d: NightFile): Promise<void> {
  const tmp = `${nightFile()}.${randomUUID()}.tmp`;
  try {
    const f = await fs.open(tmp, "w", 0o600);
    try {
      await f.writeFile(JSON.stringify(d));
      await f.sync();
    } finally {
      await f.close();
    }
    await fs.rename(tmp, nightFile());
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    throw e;
  }
}

/** What the wider job search may still use today, and what it used this month. Its file unreadable: all it could. */
async function jobSearch(env: Env): Promise<{ room: number; used: number }> {
  try {
    const w = await WideStore.open(DATA_DIR);
    return { room: jobsWide(env) ? w.room() : 0, used: w.d.monthUsed };
  } catch {
    return { room: WIDE_DAY_CAP, used: WIDE_MONTH_CAP };
  }
}

const BALANCE_EVERY_MS = 60_000;
/** Goes before asking for the balance again, when it can't be read. */
const BALANCE_TRIES = 3;

/** One night's money. `run` is the run's id and `day` the UTC day it started on. */
export class Night {
  private left: number | null = null;
  private readAt = 0;
  private constructor(
    private d: NightFile,
    private run: string,
    private day: string,
    private o: { env: Env; now: () => string; fetch?: typeof fetch; waits: number[]; everyMs?: number },
  ) {}
  static async open(run: string, day: string, o: { env: Env; now: () => string; fetch?: typeof fetch; waits: number[]; everyMs?: number }): Promise<Night> {
    return new Night(await readNight(), run, day, o);
  }
  /** The credits this night used so far, one set aside before a restart included. */
  get used(): number {
    return this.d.day === this.day ? this.d.used : 0;
  }
  /** Why nothing more may go tonight whatever it costs, or null. */
  over(): StarterStop | null {
    if (!nightlyCredits(this.o.env)) return "nightOff";
    // Another day, or a day another run had.
    if (this.o.now().slice(0, 10) !== this.day || this.d.day > this.day || (this.d.day === this.day && this.d.run !== this.run)) return "midnight";
    return null;
  }
  /** Sets `price` credits aside, written down before this answers. Null: the call may go. Else why it may not. */
  async hold(price: number): Promise<StarterStop | null> {
    const why = this.over();
    if (why) return why;
    const month = this.day.slice(0, 7);
    const used = this.used;
    const monthUsed = this.d.month === month ? this.d.monthUsed : 0;
    if (used + price > nightlyCredits(this.o.env)) return "cap";
    if (monthUsed + price > NIGHT_MONTH_MAX) return "month";
    const jobs = await jobSearch(this.o.env);
    if ((await budgetLeft()) - jobs.used < price) return "budget";
    if (this.left === null || Date.now() - this.readAt >= (this.o.everyMs ?? BALANCE_EVERY_MS)) {
      const apiKey = this.o.env.FIRECRAWL_API_KEY?.trim() ?? "";
      this.left = null;
      for (let i = 0; this.left === null && i < BALANCE_TRIES; i++) {
        if (i && this.o.waits[i - 1]) await new Promise((r) => setTimeout(r, this.o.waits[i - 1]));
        this.left = await creditsLeft({ apiKey, fetch: this.o.fetch });
      }
      this.readAt = Date.now();
    }
    if (this.left === null) return "balance";
    if (this.left - reserveOf(this.o.env) - jobs.room < price) return "credits";
    // The balance took a while to read: midnight may have passed.
    const late = this.over();
    if (late) return late;
    this.d = { v: 1, day: this.day, used: used + price, month, monthUsed: monthUsed + price, run: this.run };
    this.left -= price;
    // Not written down: not asked for.
    return writeNight(this.d).then(() => null, () => "count" as const);
  }
  /** Puts this run's name on the day, before anything is asked: the day is had, whatever comes of it. */
  async claim(): Promise<void> {
    const month = this.day.slice(0, 7);
    this.d = { v: 1, day: this.day, used: 0, month, monthUsed: this.d.month === month ? this.d.monthUsed : 0, run: this.run };
    await writeNight(this.d);
  }
  /** What a call set aside at `held` really cost. Written with the next one, or by close(). */
  settle(held: number, real: number): void {
    if (this.d.day !== this.day || this.d.run !== this.run) return;
    this.d = { ...this.d, used: Math.max(0, this.d.used + real - held), monthUsed: Math.max(0, this.d.monthUsed + real - held) };
    if (this.left !== null) this.left += held - real;
  }
  /** The night is over: what it used, written down. */
  async close(): Promise<void> {
    if (this.d.day === this.day && this.d.run === this.run) await writeNight(this.d);
  }
}
