/**
 * What the wide searches keep between scans (RN_JOBS_WIDE=1, lib/scan/sources/wide.ts), in one file of its own in the data
 * folder, never in the state: every credit spent, the postings they gave, and what was looked up once and need not be again.
 *
 *  - The credits. Every paid read of the scan is counted here: both searches, a posting's own text, "is it still open", and a
 *    board read through Firecrawl (lib/scan/through.ts). At most WIDE_DAY_CAP on a UTC day and WIDE_MONTH_CAP in a month; the first run
 *    alone may take WIDE_FIRST_CAP, since it asks for 60 days. A read is counted before it is asked for, so a stop in the middle can
 *    only count too many, and the count is put right only when the answer says what it cost or is a plain refusal: one that is
 *    lost on the way stays counted in full.
 *  - One run at a time (holdWide), and one copy of the file in memory for whoever opens it, so two never count apart.
 *  - The shelf. A supplier is asked only for its newest days after the first run, so the postings it gave stay here and go
 *    through the scan's screen again each time, for as long as they are known to be open.
 *
 * Postings are public. No member, and nothing a member wrote, is ever in this file.
 */
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseOwn } from "../ownKeys";

export const WIDE_DAY_CAP = 200;
export const WIDE_MONTH_CAP = 4_000;
export const WIDE_FIRST_CAP = 1_500;

/** One posting a supplier gave, as it is screened. */
export interface ShelfRow {
  id: string;
  by: "hirebase" | "indeed";
  title: string;
  company: string;
  site?: string;
  url: string;
  /** The link as the supplier gave it, when `url` is tidied: what it knows the posting by. */
  given?: string;
  /** A link found elsewhere for a posting whose own may not be shown (lib/scan/wide.ts isLinkedIn). */
  alt?: string;
  postedAt?: string;
  text: string;
  /** `text` is the whole posting, not the search card's first lines. */
  full?: true;
  salary?: string;
  employment?: string;
  location?: string;
  recruiter?: true;
  /** Every place its supplier gives for the work is in another country. */
  abroad?: true;
  /** When it was first given, and last known to be open. */
  foundAt: string;
  openAt: string;
  /** Since then its supplier was asked, answered, and had no word on it. Only that lets time run out on it (OPEN_DAYS): one nobody could ask about, for want of credits, stays. */
  unsaid?: string;
  /** It was already older than a week, or came with the first run's 60 days: listed, never announced as new. */
  backlog?: true;
  /** Which of Indeed's searches lists it. */
  q?: number;
  /** When the company's own board was last looked for it. */
  huntedAt?: string;
}
export interface WideFile {
  v: 1;
  month: string;
  monthUsed: number;
  day: string;
  dayUsed: number;
  /** When the first run finished. Until then WIDE_FIRST_CAP holds in place of the day's. */
  firstDone?: string;
  /** Credits the first run has taken so far, over every day it needs. */
  firstUsed?: number;
  /** Credits by what they were spent on, this month. */
  spent: Record<string, number>;
  /** When each of Hirebase's searches was last read to its end. */
  asked: Record<string, string>;
  /** When each of Indeed's searches that take turns was last answered, by its number (INDEED_SEARCHES). */
  turns?: Record<string, string>;
  /** Postings only a label called contract, whose text said otherwise: when it was read and why, so it is not bought again. */
  refused?: Record<string, { at: string; why: string }>;
  shelf: Record<string, ShelfRow>;
}
const blank = (): WideFile => ({ v: 1, month: "", monthUsed: 0, day: "", dayUsed: 0, spent: {}, asked: {}, shelf: {} });

export const wideFile = (dataDir: string) => path.join(dataDir, "wide-jobs.json");

/** One of these for the whole server, whichever of its bundles asks. */
const shared = ((globalThis as { __merlinWide?: { stores: Map<string, WideStore>; opening: Map<string, Promise<unknown>>; runs: Map<string, Promise<void>> } }).__merlinWide ??= { stores: new Map(), opening: new Map(), runs: new Map() });

/** The longest a run waits for the one before it. */
const WAIT_MS = 20 * 60_000;
/**
 * The store for one run, once no other run has it: `done` lets the next one in. Null when `wait` is false and one is running,
 * or it is still running after WAIT_MS.
 */
export async function holdWide(dataDir: string, o: { wait: boolean; clock?: () => number; waitMs?: number }): Promise<{ store: WideStore; done: () => void } | null> {
  const file = wideFile(dataDir);
  const until = Date.now() + (o.waitMs ?? WAIT_MS);
  for (let on = shared.runs.get(file); on; on = shared.runs.get(file)) {
    if (!o.wait) return null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = await Promise.race([on.then(() => false), new Promise<boolean>((r) => (timer = setTimeout(() => r(true), Math.max(0, until - Date.now()))))]);
    clearTimeout(timer);
    if (late) return null;
  }
  let free!: () => void;
  const run = new Promise<void>((r) => (free = r));
  shared.runs.set(file, run);
  const done = () => {
    if (shared.runs.get(file) === run) shared.runs.delete(file);
    free();
  };
  try {
    return { store: await WideStore.open(dataDir, o.clock), done };
  } catch (e) {
    done();
    throw e;
  }
}

export class WideStore {
  private writing: Promise<void> = Promise.resolve();
  /** The file as this copy last wrote or read it; null while there is none. */
  private text: string | null = null;
  private constructor(
    private file: string,
    public d: WideFile,
    private clock: () => number,
  ) {}
  /** The file as it is, a new one when there is none. One that can't be read is an error, never a fresh start: its count of credits is what holds the caps. */
  static open(dataDir: string, clock: () => number = Date.now): Promise<WideStore> {
    const file = wideFile(dataDir);
    // One at a time, so two that open it together get the same copy.
    const next = (shared.opening.get(file) ?? Promise.resolve()).catch(() => undefined).then(() => WideStore.read(file, clock));
    shared.opening.set(file, next);
    return next;
  }
  private static async read(file: string, clock: () => number): Promise<WideStore> {
    const had = shared.stores.get(file);
    await had?.writing.catch(() => undefined);
    const before = had?.text;
    let text: string | null = null;
    try {
      text = await fs.readFile(file, "utf8");
    } catch (e) {
      if ((e as { code?: string }).code !== "ENOENT") throw e;
    }
    // The copy in memory is ahead of the file or the same as it, unless somebody else wrote the file.
    if (had && (text === before || text === had.text)) {
      had.clock = clock;
      had.roll();
      return had;
    }
    let d = blank();
    if (text !== null) {
      const got = parseOwn(text) as WideFile;
      if (got?.v !== 1 || typeof got.monthUsed !== "number") throw new Error("wide-jobs.json is not readable");
      d = { ...blank(), ...got };
    }
    const s = new WideStore(file, d, clock);
    s.text = text;
    s.roll();
    shared.stores.set(file, s);
    return s;
  }
  private roll() {
    const at = new Date(this.clock()).toISOString();
    if (this.d.month !== at.slice(0, 7)) Object.assign(this.d, { month: at.slice(0, 7), monthUsed: 0, spent: {} });
    if (this.d.day !== at.slice(0, 10)) Object.assign(this.d, { day: at.slice(0, 10), dayUsed: 0 });
  }
  get first(): boolean {
    return !this.d.firstDone;
  }
  /** Credits that may still be spent now. */
  room(): number {
    this.roll();
    return Math.max(0, Math.min(this.first ? WIDE_FIRST_CAP - (this.d.firstUsed ?? 0) : WIDE_DAY_CAP - this.d.dayUsed, WIDE_MONTH_CAP - this.d.monthUsed));
  }
  /** Credits for asking again about what is on the shelf: an even share of the month's rest for each day left in it, so the searches for new roles never find the month used up. */
  daysShare(): number {
    this.roll();
    const at = new Date(this.clock());
    const days = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate() - at.getUTCDate() + 1;
    return Math.max(0, Math.min(this.room(), Math.floor((WIDE_MONTH_CAP - this.d.monthUsed + this.d.dayUsed) / days) - this.d.dayUsed));
  }
  /** Counts `n` credits and writes it down before they are spent. False, and nothing counted, when they don't fit. */
  async take(n: number, what: string): Promise<boolean> {
    if (n > this.room()) return false;
    this.count(n, what);
    await this.save();
    return true;
  }
  /** What a read counted at `held` really cost. */
  settle(held: number, real: number, what: string): void {
    this.count(real - held, what);
  }
  private count(n: number, what: string) {
    this.d.dayUsed = Math.max(0, this.d.dayUsed + n);
    this.d.monthUsed = Math.max(0, this.d.monthUsed + n);
    if (this.first) this.d.firstUsed = Math.max(0, (this.d.firstUsed ?? 0) + n);
    this.d.spent[what] = Math.max(0, (this.d.spent[what] ?? 0) + n);
  }
  /** Writes it whole beside itself, then in its place. One write at a time. */
  save(): Promise<void> {
    const go = async () => {
      const tmp = `${this.file}.${randomUUID()}.tmp`;
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      const text = JSON.stringify(this.d);
      try {
        await fs.writeFile(tmp, text, { mode: 0o600 });
        await fs.rename(tmp, this.file);
        this.text = text;
      } catch (e) {
        await fs.rm(tmp, { force: true }).catch(() => undefined);
        throw e;
      }
    };
    return (this.writing = this.writing.catch(() => undefined).then(go));
  }
}
