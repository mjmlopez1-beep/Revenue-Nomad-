/**
 * What the wide searches keep between scans (RN_JOBS_WIDE=1, lib/scan/sources/wide.ts), in one file of its own in the data
 * folder, never in the state: every credit spent, the postings they gave, and what was looked up once and need not be again.
 *
 *  - The credits. Every paid read of the scan is counted here: both searches, a posting's own text, "is it still open", and a
 *    board read through Firecrawl (lib/scan/through.ts). At most WIDE_DAY_CAP on a UTC day and WIDE_MONTH_CAP in a month; the first run
 *    alone may take WIDE_FIRST_CAP, since it asks for 60 days. A read is counted before it is asked for, so a stop in the middle can
 *    only count too many, and the count is put right when the answer says what it cost.
 *  - The shelf. A supplier is asked only for its newest days after the first run, so the postings it gave stay here and go
 *    through the scan's screen again each time, for as long as they are known to be open.
 *
 * Postings are public. No member, and nothing a member wrote, is ever in this file.
 */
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
  /** When it was first given, and last known to be open. */
  foundAt: string;
  openAt: string;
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
  shelf: Record<string, ShelfRow>;
}
const blank = (): WideFile => ({ v: 1, month: "", monthUsed: 0, day: "", dayUsed: 0, spent: {}, asked: {}, shelf: {} });

export const wideFile = (dataDir: string) => path.join(dataDir, "wide-jobs.json");

export class WideStore {
  private writing: Promise<void> = Promise.resolve();
  private constructor(
    private file: string,
    public d: WideFile,
    private clock: () => number,
  ) {}
  /** The file as it is, a new one when there is none. One that can't be read is an error, never a fresh start: its count of credits is what holds the caps. */
  static async open(dataDir: string, clock: () => number = Date.now): Promise<WideStore> {
    const file = wideFile(dataDir);
    let d = blank();
    try {
      const got = parseOwn(await fs.readFile(file, "utf8")) as WideFile;
      if (got?.v !== 1 || typeof got.monthUsed !== "number") throw new Error("wide-jobs.json is not readable");
      d = { ...blank(), ...got };
    } catch (e) {
      if ((e as { code?: string }).code !== "ENOENT") throw e;
    }
    const s = new WideStore(file, d, clock);
    s.roll();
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
      const tmp = `${this.file}.${process.pid}.tmp`;
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      await fs.writeFile(tmp, JSON.stringify(this.d), { mode: 0o600 });
      await fs.rename(tmp, this.file);
    };
    return (this.writing = this.writing.catch(() => undefined).then(go));
  }
}
