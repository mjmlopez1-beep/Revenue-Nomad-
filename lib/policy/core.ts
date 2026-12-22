/**
 * A new version of the Privacy Policy, told to members a week before it starts (owner, Dec 22, 2026). The pure half:
 * the dates, and whether the new version is in effect. lib/policy/notice.ts sends the notice.
 *
 * The new version starts the 7th day after the last member was told, Eastern time, and never before `starts`. Nobody told
 * yet: it hasn't started, whatever the calendar says. Until it starts the policy page shows the version before
 * (app/privacy), no scheduled email of the new kind goes and none names a Google contact (cadenceLive, policyLive).
 */
import { cadenceOn, localOf, momentOf } from "../cadence/core";
import type { GrowState } from "../growCore";

export const POLICY = {
  version: "1.8",
  /** The first day it can be in effect. */
  starts: "2027-01-04",
  /** No notice goes before this: Monday, December 28, 2026, 9 AM Eastern. */
  noticeAt: Date.parse("2026-12-28T14:00:00Z"),
  before: { version: "1.7", effective: "2026-12-15" },
} as const;
const ET = "America/New_York";
export const NOTICE_DAYS = 7;
/** The hours a notice goes in, Eastern. Someone who joins meanwhile is told at any hour. */
export const NOTICE_HOURS: readonly [number, number] = [9, 20];

export const noticeOn = (env: Record<string, string | undefined> = process.env): boolean => env.RN_POLICY_NOTICE === "1";

/** One member's notice. due, going (marked, on its way; a process that ended there never sends it again), sent, again (refused: tried later), failed (refused every time). */
export interface Told {
  s: "due" | "going" | "sent" | "again" | "failed";
  at: string;
  /** When it was first on its way: the mailer's key is 24 hours from then. */
  from?: string;
  /** Tries the mailer refused. */
  n?: number;
  /** Joined, or proved their address, after the notice began: told too, and the start doesn't wait for them. */
  late?: true;
}
export interface PolicyRun {
  v: string;
  /** When the first notice was due to go: who is told was settled then. */
  at: string;
  to: Record<string, Told>;
  /** The day the new version starts (Eastern), once everyone was told. */
  effective?: string;
}
type Grow = Pick<GrowState, "policy"> | undefined;
export const runOf = (g: Grow): PolicyRun | null => (g?.policy?.v === POLICY.version ? g.policy : null);

const etDay = (ms: number) => localOf(ms, ET).date;
const later = (a: string, b: string) => (a > b ? a : b);
/** The day it starts when the last notice goes at `ms`. */
export const startAfter = (ms: number): string => later(POLICY.starts, new Date(Date.parse(`${etDay(ms)}T00:00:00Z`) + NOTICE_DAYS * 86_400_000).toISOString().slice(0, 10));

/** Is the new version in effect now? */
export function policyLive(g: Grow, nowMs: number): boolean {
  const day = runOf(g)?.effective;
  return !!day && nowMs >= momentOf(later(day, POLICY.starts), 0, ET);
}
/** Members are being told, or were, and it hasn't started. */
export const policyComing = (g: Grow, nowMs: number): boolean => !!runOf(g) && !policyLive(g, nowMs);
/** The day the new version starts, as it stands now, or null when that can't be said: the week before it was missed and nobody has been told. */
export function policyDay(g: Grow, nowMs: number, on = noticeOn()): string | null {
  const run = runOf(g);
  if (run?.effective) return later(run.effective, POLICY.starts);
  if (nowMs < POLICY.noticeAt) return POLICY.starts;
  return on || run ? startAfter(nowMs) : null;
}
export const inNoticeHours = (nowMs: number) => ((h) => h >= NOTICE_HOURS[0] && h < NOTICE_HOURS[1])(localOf(nowMs, ET).h);

/** "January 4", and with its year for a page. */
export const dayWords = (day: string, year = false) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", ...(year ? { year: "numeric" } : {}) });

/** The scheduled emails on the member's own clock: their switch, and only once the policy that says so is in effect. */
export const cadenceLive = (s: { grow?: GrowState }, nowMs: number): boolean => cadenceOn() && policyLive(s.grow, nowMs);

/** Counts only. `unknown`: on its way when the process ended or the mailer never answered, so it may have gone. */
export function noticeCounts(g: Grow, nowMs: number) {
  const run = runOf(g);
  const all = Object.values(run?.to ?? {});
  const n = (f: (x: Told) => boolean) => all.filter(f).length;
  const day = policyDay(g, nowMs);
  return { on: noticeOn(), begun: !!run, live: policyLive(g, nowMs), day: day ? dayWords(day, true) : null, sent: n((x) => x.s === "sent"), waiting: n((x) => x.s === "due" || x.s === "again"), failed: n((x) => x.s === "failed"), refused: n((x) => x.s === "again"), unknown: n((x) => x.s === "going") };
}
