/**
 * The guided first session (owner, Dec 30, 2026): five short stops, one at a time, right after set-up. Each one ends on what the
 * member has now, with the next as its one button (app/post/session).
 *
 *   company   they have their first companies (lib/firstday.ts)
 *   note      their first note went out, or they copied it
 *   people    Google, their LinkedIn file or a contacts file is in
 *   alerts    company alerts come to Slack, or by email
 *   invite    they invited a fractional
 *
 * RN_SESSION: "1" is on for new members, "owner" for the test members the owner made. Off otherwise, and then nothing changes. It needs
 * RN_FIRSTDAY. The owner never gets it, and neither does anyone who finished set-up before it was on: it is kept on the profile when
 * set-up is finished, and at no other time.
 *
 * A stop is ticked by what the member did, wherever they did it. Only "Later" (back tomorrow) and "Not now" (gone) are kept here. Pure: the page and the checks read it.
 */
export const sessionEnv = (): "1" | "owner" | null => (process.env.RN_SESSION === "1" ? "1" : process.env.RN_SESSION === "owner" ? "owner" : null);
export const sessionOn = (who: { owner: boolean; ownersTest: boolean }): boolean => ((v) => !who.owner && (v === "1" || (v === "owner" && who.ownersTest)))(sessionEnv());

export const STOPS = ["company", "note", "people", "alerts", "invite"] as const;
export type Stop = (typeof STOPS)[number];
export const STOP_WORDS: Record<Stop, string> = { company: "Company", note: "Note", people: "People", alerts: "Alerts", invite: "Invite" };
/** What each stop gets them, on the card that brings them back. */
export const STOP_GETS: Record<Stop, string> = {
  company: "See your companies",
  note: "See your first note",
  people: "See who you know",
  alerts: "Get your first alert",
  invite: "Invite a fractional",
};
export const isStop = (v: unknown): v is Stop => typeof v === "string" && (STOPS as readonly string[]).includes(v);

/** Kept on the member's profile. */
export interface Session {
  /** Set-up finished with the session on. */
  at: string;
  /** "Later", a stop. */
  later?: Stop[];
  /** When, a stop: it comes back on Home from the next day on (backOf). */
  laterAt?: Partial<Record<Stop, string>>;
  /** "Not now" on the card that came back: not asked again. */
  never?: Stop[];
  /** They copied their first note. A note they say they sent is on its deal. */
  copied?: true;
  /** Merlin had no note to offer them: the stop is left out. */
  noNote?: true;
  /** They reached the last page. */
  done?: string;
  /** Slack accepted the first alert (lib/notify finishSlackApp). */
  alert?: string;
  /** "Not now" on the website, the second day's one offer. */
  noSite?: true;
}

/** What GET /api/table says of it on Me. Left out while it is off. */
export interface SessionMe {
  at: string;
  stops: { k: Stop; s: "done" | "later" | "wait" | "open" }[];
  next: Stop | null;
  done?: string;
  /** A stop they put off, back on Home the next day: one at a time. */
  back?: Stop;
  /** The new Home (RN_HOME4): the stops nothing on Home asks for today, put off today or put away. */
  rest?: Stop[];
  /** From the day after they finished: the website may be offered, until it is added (SessionView.site) or put away. */
  site?: true;
}

export interface SessionDid {
  /** A note of theirs went out (a deal at Sent or past it, or an introduction asked for). */
  note?: boolean;
  network?: boolean;
  slack?: string;
  invite?: boolean;
}
/** LinkedIn takes about a day (app/post/journey.ts LINKEDIN_WAIT_MS). */
export const FILE_WAIT_MS = 24 * 3_600_000;

export function sessionOf(x: Session, did: SessionDid, o: { asked?: string; nowMs: number }): Pick<SessionMe, "stops" | "next"> {
  const tick: Record<Stop, boolean> = { company: true, note: !!did.note || !!x.copied, people: !!did.network, alerts: !!did.slack, invite: !!did.invite };
  // Asked LinkedIn: nothing to do there until the file can be ready. Then it is asked for, also after a "Later" said before.
  const asked = o.asked ? Date.parse(o.asked) : NaN;
  const due = o.nowMs - asked >= FILE_WAIT_MS;
  const put = !!x.laterAt?.people && Date.parse(x.laterAt.people) - asked >= FILE_WAIT_MS;
  const stops = STOPS.filter((k) => k !== "note" || !x.noNote || tick.note).map((k) => ({
    k,
    s: tick[k] ? ("done" as const) : x.never?.includes(k) ? ("later" as const) : k === "people" && Number.isFinite(asked) ? (due ? (put ? ("later" as const) : ("open" as const)) : ("wait" as const)) : x.later?.includes(k) ? ("later" as const) : ("open" as const),
  }));
  return { stops, next: stops.find((t) => t.s === "open")?.k ?? null };
}

/** When a stop was put off, else the end of the session. */
const offAt = (x: Session, k: Stop): number => Date.parse(x.laterAt?.[k] ?? x.done ?? x.at);
/** The stop that comes back on Home: the first one put off on an earlier day, until it is done or "Not now". `day`: a moment as the member's local day. */
export function backOf(stops: SessionMe["stops"], x: Session, nowMs: number, day: (ms: number) => string): Stop | null {
  const today = day(nowMs);
  return stops.find((t) => t.s === "later" && !x.never?.includes(t.k) && day(offAt(x, t.k)) < today)?.k ?? null;
}
/** What Home leaves alone today: put off today, or put away for good. */
export const restOf = (stops: SessionMe["stops"], x: Session, nowMs: number, day: (ms: number) => string): Stop[] =>
  stops.filter((t) => t.s === "later" && (x.never?.includes(t.k) || day(offAt(x, t.k)) >= day(nowMs))).map((t) => t.k);

/** The next open stop once `k` is behind them: the ones after it first, then one skipped before it. */
export const nextAfter = (s: Pick<SessionMe, "stops">, k: Stop): Stop | null => {
  const i = s.stops.findIndex((t) => t.k === k);
  return [...s.stops.slice(i + 1), ...s.stops.slice(0, Math.max(i, 0))].find((t) => t.s === "open")?.k ?? null;
};

/** The minutes from set-up to the last page, when it was one sitting. Never a guess. */
export function sittingMinutes(x: Pick<SessionMe, "at" | "done">): number | null {
  if (!x.done) return null;
  const m = Math.round((Date.parse(x.done) - Date.parse(x.at)) / 60_000);
  return m >= 1 && m <= 45 ? m : null;
}

/** Where the session is, in the address: its own key, so a reload, Back and a second tab open the same stop. */
export const SESSION_PARAM = "session";
/** A stop, "found" and the like for a result, or "all" for the last page. */
export const SESSION_SCREENS = ["note", "people", "linkedin", "found", "alerts", "posted", "invite", "sent", "all"] as const;
export type SessionScreen = (typeof SESSION_SCREENS)[number];
export const screenOf = (v: string | null): SessionScreen | null => SESSION_SCREENS.find((x) => x === v) ?? null;
/** Google's and Slack's way back into it (their callbacks). Only a word from this list, never what an address said. */
export const sessionBack = (at: "people" | "alerts", key: "google" | "slack", outcome: string): string => `/?${SESSION_PARAM}=${at}&${key}=${/^[a-z]{1,12}$/.test(outcome) ? outcome : "failed"}`;
