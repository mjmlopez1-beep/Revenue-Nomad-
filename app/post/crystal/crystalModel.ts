/**
 * Crystal Ball in the new look (CrystalBall.tsx), as pure data so scripts/test-crystal-ball.mts
 * checks it with no browser: each signal's short name and where its fact comes from, the company's
 * suggested move and way in, when a hire is likely, and the fit against the ideal client in words.
 * Never a number for how likely: the band (High, Medium, Low) and a word for each signal's weight
 * (BUILD_PLAN part 8: no numeric score).
 */
import { dayAt } from "@/lib/localDay";
import { peerAct } from "@/lib/paths/ties";
import { WAY_IN_WORDS, wayInKind } from "@/lib/wayIn";
import type { Icp } from "@/lib/tableTypes";
import { STRENGTH_WORD, sigAge, sigIsNew, type RadarKind, type RadarRow, type RadarSigView } from "@/lib/radar/types";
import { TUNE_GROUPS, tuneGroupOf, type RadarTune, type TuneGroup } from "@/lib/radar/tune";
import { HELD_WARM } from "@/lib/dayTypes";
import { ASK_COMPANY } from "@/lib/noLink";
import { withCommas } from "@/lib/withCommas";
import { gapWords, type LeaderStatus } from "@/lib/read/leaderStatus";
import { sentenceParts } from "@/lib/matchRules";

/** A signal's short name on a row's chip: the real kind, in the member's words. */
export function kindLabel(kind: RadarKind, fn: string | null, lead?: LeaderStatus | null): string {
  const f = fn && fn !== "Other" ? fn.toLowerCase() : "";
  switch (kind) {
    case "role":
      return "Role posted";
    case "seat":
      return "Seat ended";
    case "tenure":
      return "Seat a year in";
    case "departure":
      return "Leader no longer listed";
    case "arrival":
      return "New leader";
    case "adjacent":
      return "Fractional hire";
    case "rehire":
      return "Repeat hirer";
    case "funding":
      return "Raised money";
    case "sales-build":
      return "Sales hires";
    case "team-build":
      return "Team growing";
    case "headcount":
      return "More people";
    case "gap":
      // Never "no leader" unless the read checked and found nobody (lib/read/leaderStatus.ts gapWords).
      return gapWords(lead ?? null, fn).chip;
    case "leader-seat":
      return "Leader role posted";
    case "first-seats":
      return "Full-time role posted";
    case "rapid-hiring":
      return "Hiring fast";
    case "first-managers":
      return "Managers posted";
    case "gtm-ai":
      return "GTM engineer posted";
    case "migration":
      return "Systems move";
    case "leader-change":
      return "Leadership change";
    case "second-raise":
      return "Raised again";
    case "regulated":
      return "Regulated work";
    case "trust":
      return "Compliance push";
    case "plg":
      return "Product-led move";
    case "partner-program":
      return "Partner program";
    case "connection-moved":
      return "Someone you know";
    case "member-need":
      return "Member heard";
    case "seat-need":
      return f ? `${fn} seat forming` : "Leader seat forming";
    case "stale-seat":
      return "Search still open";
    case "people-move":
      return "Someone you worked with";
    case "news":
      return "Company news";
    case "investor-new-company":
      return "New investor";
    case "investor-add-on":
      return "Added a company";
  }
}

/**
 * An investor's new company, as a title: acquired only where the source says the investor took control, which it often doesn't.
 * The investor is named to a member who works with it alone (lib/radar/present.ts investorLine).
 */
export const investorIn = (row: Partial<Pick<RadarRow, "lines" | "whole" | "sigs">>): string =>
  // A pick says itself which it was: a new owner, a stake, or part of a larger company now (lib/picks/say.ts).
  row.sigs?.[0]?.say ? row.sigs[0].line : row.whole ? `Just acquired by ${row.lines?.map((l) => /^Added to (.+?)'s portfolio/.exec(l)?.[1]).find(Boolean) ?? "an investor"}` : "An investor just took a stake";

/** A signal's line as the page shows it: a leadership gap says what the read knows unless it checked and found nobody. */
export function sigShown(g: Pick<RadarSigView, "kind" | "line">, fn: string | null, lead?: LeaderStatus | null): string {
  if (g.kind !== "gap") return g.line;
  return gapWords(lead ?? null, fn).line ?? g.line;
}

/**
 * One signal as the table and its side panel say it: its label, its line and its day. A leadership gap says what the read
 * knows, so its label and its day never disagree: with nobody found on a team page read, "No leader found, Checked Dec 19";
 * with nothing read, "Not checked yet" and no day beside it. Any other signal with no day says the date is not known.
 */
export function sigSaid(g: RadarSigView, fn: string | null, lead: LeaderStatus | null, today: string): { label: string; line: string; when: string } {
  const unread = g.kind === "gap" && lead?.state !== "none";
  return {
    label: kindLabel(g.kind, fn, lead),
    line: sigShown({ kind: g.kind, line: g.whyNow || g.line }, fn, lead),
    when: unread ? "" : g.at ? dateWords(g.at, today) : g.ongoing ? stillWords(g.checked, today) : DATE_NOT_KNOWN[0].toUpperCase() + DATE_NOT_KNOWN.slice(1),
  };
}

/** Where a signal's fact comes from: never LinkedIn, never a person's name. */
export const SOURCE_OF: Record<RadarKind, string> = {
  role: "the job posting",
  seat: "seats on file",
  tenure: "seats on file",
  adjacent: "seats on file",
  rehire: "seats on file",
  departure: "their team page",
  arrival: "their team page",
  gap: "their team page",
  funding: "a public filing (SEC Form D)",
  "sales-build": "their careers page",
  "team-build": "their careers page",
  headcount: "company facts on file",
  "leader-seat": "their careers page",
  "first-seats": "their careers page",
  "rapid-hiring": "their careers page",
  "first-managers": "their careers page",
  "gtm-ai": "their careers page",
  migration: "their careers page",
  "stale-seat": "their careers page",
  "leader-change": "their team page",
  "second-raise": "a public filing (SEC Form D)",
  regulated: "their website",
  trust: "their website",
  plg: "their website",
  "partner-program": "their website",
  "connection-moved": "your own connections file",
  "people-move": "people at your own past seats",
  news: "their news page",
  "member-need": "a fellow member",
  "seat-need": "their careers, team and home pages",
  "investor-new-company": "the investor's portfolio page",
  "investor-add-on": "the investor's portfolio page",
};

/** "From seats on file and the job posting." */
export function sourcesLine(sigs: readonly Pick<RadarSigView, "kind" | "say">[], /** Every open role there has no link to show (lib/noLink.ts). */ noLink = false): string {
  const xs = [...new Set(sigs.map((s) => (noLink && s.kind === "role" ? "a job listing" : s.say?.site ? "their website" : SOURCE_OF[s.kind])))];
  if (!xs.length) return "";
  return `From ${xs.length === 1 ? xs[0] : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`}.`;
}

/**
 * The When column: real, dated facts only, never a predicted window (owner, 2026-11-25: Merlin has
 * no validated outcome data, so "within 3 months" would be false precision). "Open now" for an open
 * role, else the newest signal's day ("Nov 20"), else null.
 */
export function whenWords(h: readonly [number, number] | null | undefined, sigs: readonly Pick<RadarSigView, "at" | "ongoing" | "checked">[] = [], today = ""): string | null {
  if (h && h[1] <= 1) return "Open now";
  const at = latestAt(sigs);
  // A state with no event date (a leadership gap): when Merlin last saw it still true, never a bare "Ongoing".
  const on = sigs.find((x) => x.ongoing);
  return at && today ? `Signal ${dateWords(at, today)}` : on ? stillWords(on.checked, today) : null;
}

/**
 * A state with no event date (a leadership gap a team page shows), in plain words (owner, 2026-12-01: never "Ongoing",
 * "No date" or "still the case"): "Checked Nov 28", from the day Merlin last checked it; "Still true" alone
 * only when no check day is on file.
 */
export function stillWords(checked: string | null | undefined, today: string): string {
  const d = checked && today ? dateWords(checked, today) : "";
  return d ? `Checked ${d === "Today" ? "today" : d === "Yesterday" ? "yesterday" : d}` : "Still true";
}

/** A signal's words with nothing stray in front ("· Hired", ". Hired", ", Hired" read "Hired"). */
export const cleanLead = (s: string) => s.replace(/^[\s.,;:·•–—-]+/, "");
/** A line that already says when ("in Jun 2026", "2025"). */
const SAYS_WHEN = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{4}|\d{1,2}\b)|\b(19|20)\d{2}\b|\b(today|yesterday)\b/i;
/**
 * A signal in one line: what happened, then when, said once and capitalised as a date is ("Hired a
 * fractional CFO, Nov 20"; "Raised $4M in Jun 2026" keeps its own month and gets no second date).
 * "Today", "Yesterday", "Still true" and "Checked" read lower case after the comma.
 */
export function sigLine(line: string, when: string): string {
  const what = cleanLead(sigParts(line).what);
  if (!when || SAYS_WHEN.test(what)) return what;
  const w = /^(Today|Yesterday|Still|Checked|Seen)\b/.test(when) ? when.charAt(0).toLowerCase() + when.slice(1) : when;
  return `${what}, ${w}`;
}
/**
 * Today's range: only the companies with a signal dated today. With none, every row stays and
 * `none` is true, so the page says NO_SIGNALS_TODAY above its latest.
 */
export function todayOnly<R extends { sigs?: readonly Pick<RadarSigView, "at">[] | null }>(rows: readonly R[], today: string): { rows: R[]; none: boolean } {
  const on = rows.filter((r) => (r.sigs ?? []).some((g) => g.at === today));
  return on.length ? { rows: on, none: false } : { rows: [...rows], none: rows.length > 0 };
}

/**
 * A signal with no day of its own: when Merlin first saw it ("Seen Dec 3", release review 2026-12-11), never a guessed
 * day it happened. Empty when Merlin doesn't know that either.
 */
export const seenWords = (seen: string | null | undefined, today: string): string => {
  const d = dateWords(seen, today);
  return d ? `Seen ${low(d)}` : "";
};
/** When a signal happened, in words: its day ("Nov 20"), when a state was last seen true ("Checked Nov 28"), or with neither, when Merlin first saw it ("Seen Dec 3"). */
export const sigWhen = (g: Pick<RadarSigView, "at" | "ongoing" | "checked"> & { kind?: string; seen?: string }, today: string): string =>
  // An open role counts on the day Merlin last saw it open, and says so before the day it was posted (QA audit DATA-7).
  // Only a role checked today reads "Open as of today"; an older check says so (audit b8): "Still open when last checked Nov 15".
  g.kind === "role" && g.checked ? `${g.checked === today ? "Open as of today" : `Still open when last checked ${low(dateWords(g.checked, today))}`}${g.at && g.at !== g.checked ? `, posted ${low(happenedWords(g.at, today))}` : ""}` : g.at ? happenedWords(g.at, today) : g.ongoing ? stillWords(g.checked, today) : seenWords(g.seen, today);
const low = (w: string) => (w === "Today" || w === "Yesterday" ? w.toLowerCase() : w);
/**
 * The day something happened. A day known only by its month is kept as the 1st (lib/radar/types.ts sigRuleAge): past a
 * week old it reads as its month ("In November"), never as a day the last 30 days don't hold.
 */
export function happenedWords(day: string, today: string): string {
  const age = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${day}T12:00:00Z`)) / 86_400_000);
  if (!/^\d{4}-\d{2}-01$/.test(day) || !(age >= 7)) return dateWords(day, today);
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return `In ${new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", sameYear ? { month: "long", timeZone: "UTC" } : { month: "long", year: "numeric", timeZone: "UTC" })}`;
}

/** A signal's line in two parts: what happened, then (when it has one) why it matters to the member. No empty or filler parts. */
export function sigParts(line: string): { what: string; more: string | null } {
  const parts = line
    .split(" · ")
    .map((x) => x.trim())
    .filter((x) => x && !/^(ongoing|no date|still the case|still a good time)\.?$/i.test(x));
  // The rest as sentences: a run of values ("SMB Software · SaaS") reads as one list, "SMB software, SaaS" (lib/matchRules.ts).
  return { what: cleanLead(parts[0] ?? line), more: parts.length > 1 ? sentenceParts(parts.slice(1)) || null : null };
}

/**
 * How likely a company is to hire, said plainly (the band Merlin scored, never odds): High, Medium, Low (or not
 * scored), with the reason: how many signals, and the newest one's day.
 */
export function strengthOf(row: Pick<RadarRow, "band" | "sigs">, today: string): { word: "High" | "Medium" | "Low"; reason: string; dated: boolean } {
  const word = STRENGTH_WORD[row.band === "High" || row.band === "Medium" ? row.band : "Low"];
  const sigs = row.sigs ?? [];
  const n = sigs.length;
  const at = latestAt(sigs);
  const on = sigs.find((x) => x.ongoing);
  // Nothing dated and nothing still true: when Merlin first saw the newest of them ("first seen Dec 3").
  const seen = !at && !on ? sigs.map((x) => x.seen).filter((x): x is string => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().pop() ?? null : null;
  const when = at ? `newest ${dateWords(at, today) === "Today" ? "today" : dateWords(at, today) === "Yesterday" ? "yesterday" : dateWords(at, today)}` : on ? stillWords(on.checked, today).toLowerCase() : seen ? `first seen ${low(dateWords(seen, today))}` : "";
  const count = n === 1 ? "1 signal" : `${n} signals`;
  return { word, reason: [n ? count : null, when || null].filter(Boolean).join(", "), dated: !!at || !!on };
}
/** The side panel's line: "Hiring now" for an open role, else nothing (Merlin doesn't guess when). */
export const whenLong = (h: readonly [number, number] | null | undefined) => (h && h[1] <= 1 ? "Hiring now" : null);
/** The newest dated signal's day (YYYY-MM-DD), or null. */
export const latestAt = (sigs: readonly Pick<RadarSigView, "at">[]) => sigs.map((x) => x.at).filter((x): x is string => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().pop() ?? null;

/** A day this close to today is said without its year, whichever side of New Year it is on. */
export const YEAR_UNSAID_MS = 182 * 86_400_000;
/** "Nov 19"; "Oct 2025" when it is from another year and over six months back. */
export function dateWords(day: string | null | undefined, today: string): string {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  const d = new Date(`${day}T12:00:00Z`);
  if (day === today) return "Today";
  if (Date.parse(`${today}T12:00:00Z`) - d.getTime() === 86_400_000) return "Yesterday";
  // In January, a day in December is still "Dec 21": the year is said once the day could be read as another year's.
  const near = day.slice(0, 4) === today.slice(0, 4) || Math.abs(Date.parse(`${today}T12:00:00Z`) - d.getTime()) <= YEAR_UNSAID_MS;
  return d.toLocaleDateString("en-US", near ? { month: "short", day: "numeric", timeZone: "UTC" } : { month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * Why two ranges count the same, when they do: Crystal Ball's picks only go back to `since`, so a
 * wider range can hold no more ("Picks go back to Nov 18, so the last 30 days hold the same
 * companies as the last 7"), or every company in the wider range had news in the narrower one too
 * (a company counts once, at its latest day). Null when the counts differ or there is nothing to explain.
 */
export function rangesNote(ranges: { range: string; companies: number }[] | undefined, since: string | null | undefined, today: string): string | null {
  const n = (r: string) => ranges?.find((x) => x.range === r)?.companies;
  const w = n("7d");
  const m = n("30d");
  if (!since || w === undefined || m === undefined || w !== m || m === 0) return null;
  const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${since}T12:00:00Z`)) / 86_400_000);
  if (!(days >= 0)) return null;
  if (days < 7) return `Picks go back to ${dateWords(since, today)}, so the last 30 days hold the same companies as the last 7.`;
  // Older days had news too, at the same companies: each company counts once, at its latest day.
  return `Each company counts once, at its latest news. All ${m.toLocaleString("en-US")} had something in the last 7 days.`;
}

/** What the page knows about a way in at one company, from the member's own sources and the seats on file. */
export interface WayFacts {
  /** Ways in through people the member knows (their own files, Google, messages): a count, never names here. */
  paths: number;
  /** [google network] They know someone there. */
  knows: boolean;
  /** A fractional who held a seat there: their name once the company is open, else null with `held` true. */
  holder: string | null;
  held: boolean;
  /** They work there now (the seat is going). */
  holderNow?: boolean;
  /** Their seat has no dates on file (lib/seatNow.ts): past in the words, and they are said hello to, never asked. */
  holderUndated?: boolean;
  /** The company is open to the member. */
  open: boolean;
  /** The member's own files reach people at companies still locked for them (PathsView.lockedWays). */
  heldWays?: boolean;
  /** Every open role there has no link to show (lib/noLink.ts): asked about, never "the posting". `ask`: who to ask. */
  noLink?: true;
  ask?: string;
  /** A person who decides is on file there (their first name where the member can see it, else true): a note straight to them. */
  buyer?: string | boolean | null;
}

export type MoveGo = "posting" | "record" | "warm" | "open" | "follow";

/** The suggested move and the way in, in words, and where the move's button goes. */
export type MoveSay = { move: string; way: string; go: MoveGo; goText: string; long: string; wayLong: string; hasWay: boolean };
export function moveOf(row: Pick<RadarRow, "kinds" | "band">, w: WayFacts): MoveSay {
  const x = moveFor(row, w);
  // A locked company while their own files reach people at locked ones: never "nobody", which may be false, and never which one.
  return !x.hasWay && !w.open && w.heldWays ? { ...x, way: HELD_WARM, wayLong: HELD_WARM } : x;
}
function moveFor(row: Pick<RadarRow, "kinds" | "band">, w: WayFacts): MoveSay {
  const role = row.kinds[0] === "role" || row.kinds.includes("role");
  // The one decision every page shares (lib/wayIn.ts): someone they know, then a fractional who works there now, by name,
  // then who decides, then a fractional who held a seat there, then the open role. So this never says "Ask the seat holder" where the company's own page says to write to who decides.
  const kind = wayInKind({ know: w.paths > 0 || w.knows, buyer: !!w.buyer && w.open, holder: w.held, thereNow: w.open && !!w.holder && (!!w.holderNow || !!w.holderUndated), role });
  if (kind === "know")
    return {
      move: "Ask for an introduction",
      way: w.paths > 1 ? `${withCommas(w.paths)} contacts and connections` : "A contact or connection",
      go: w.open ? "record" : "open",
      goText: w.open ? "See who and draft a note" : "Open it to see who",
      long: "Ask the person you know there who owns this now, and for an introduction.",
      wayLong: w.paths > 1 ? `${w.paths} ways in through your contacts and connections. Open the company to see who and how.` : "Through a contact or connection. Open the company to see who and how.",
      hasWay: true,
    };
  if (kind === "buyer") {
    const who = typeof w.buyer === "string" && w.buyer.trim() ? w.buyer.trim() : null;
    return {
      move: who ? `Write to ${who}` : "Write to who decides",
      way: WAY_IN_WORDS.buyer,
      go: "record",
      goText: "Draft a note",
      long: `${who ?? "Who decides"} is on file there. Write to them directly${w.held ? ", or ask the fractional who held a seat there first" : ""}.`,
      wayLong: `${who ?? "Someone who decides"} is on file. A note straight to them is not a warm path${w.held ? "; a fractional who held a seat there is on file too" : ""}.`,
      hasWay: false,
    };
  }
  if (kind === "holder" && w.open && w.holder && w.holderNow)
    return {
      move: peerAct(w.holder, false),
      way: "Works there now",
      go: "record",
      goText: "Draft a note",
      long: `Ask ${w.holder} how it is going and offer your help.`,
      wayLong: `${w.holder} holds a fractional seat there now. Fellow fractionals are free to see and to message.`,
      hasWay: true,
    };
  if (kind === "holder" && w.open && w.holder)
    return {
      move: w.holderUndated ? peerAct(w.holder, false) : `Ask ${w.holder}`,
      way: "Held a seat there",
      go: "record",
      goText: "Draft a note",
      long: `Message ${w.holder} and ask how the seat went.`,
      wayLong: `${w.holder} held a fractional seat there. Fellow fractionals are free to see and to message.`,
      hasWay: true,
    };
  if (kind === "holder")
    return {
      move: w.open ? "See who held a seat" : "Open to see who",
      way: "Through a fractional",
      go: w.open ? "record" : "open",
      goText: w.open ? "See the company" : "Open it",
      long: "Open it to see who held the seat, then message them.",
      wayLong: "A fractional held a seat here. Open the company to see who.",
      hasWay: true,
    };
  if (kind === "role" && w.noLink)
    return { move: "Ask about the role", way: "No warm path yet", go: w.open ? "record" : "open", goText: w.open ? "See the company" : "Open it", long: `${w.ask ?? ASK_COMPANY} this week.`, wayLong: "Nobody you know is on file here yet.", hasWay: false };
  if (kind === "role")
    return { move: "Reply to the posting", way: "No warm path yet", go: w.open ? "posting" : "open", goText: w.open ? "See the posting" : "Open it to see the posting", long: "Reply to the posting this week.", wayLong: "Nobody you know is on file here yet.", hasWay: false };
  if (row.band === "Low")
    return { move: "Follow it for now", way: "No warm path yet", go: "follow", goText: "Follow it", long: "Follow it and Merlin tells you when something changes.", wayLong: "Nobody you know is on file here yet.", hasWay: false };
  return { move: "Find a warm path", way: "No warm path yet", go: "warm", goText: "Find a warm path", long: "Find someone who knows them before writing cold.", wayLong: "Nobody you know is on file here yet.", hasWay: false };
}

/*
 * Crystal Ball's top list (owner, 2026-12-11: the dots and the timeline beside the list "don't add any value"): each company
 * in one line, why now, with its date in plain words. Never a date Merlin doesn't have: "date not known".
 */
/** No day on file for a signal: said plainly, never a guessed date. */
export const DATE_NOT_KNOWN = "date not known";
/**
 * The signal a company's line says: one new this week first (its row reads New), else its strongest, then the youngest
 * (types.ts sigAge: its own day, else the day Merlin first saw it); unknown age last.
 */
export function leadSig<S extends Pick<RadarSigView, "band" | "at" | "seen">>(sigs: readonly S[], today: string): S | null {
  const rank = { High: 0, Medium: 1, Low: 2 } as const;
  const age = (g: S) => ((a) => (a === null || a < 0 ? Infinity : a))(sigAge(g, today));
  return [...sigs].sort((a, b) => Number(sigIsNew(b, today)) - Number(sigIsNew(a, today)) || rank[a.band ?? "Low"] - rank[b.band ?? "Low"] || age(a) - age(b))[0] ?? null;
}
/**
 * Why now, in one line with its date in plain words: "Fractional Sales seat ended in November", "Hired a fractional CFO on
 * Dec 9", "Raised $4M today"; an open role "open now"; a state still true "still true"; no day on file "date not known".
 * A line that already says when keeps its own date.
 */
export function whyLine(g: Pick<RadarSigView, "line" | "at" | "ongoing" | "kind"> & { seen?: string }, today: string): string {
  const what = cleanLead(sigParts(g.line).what);
  if (SAYS_WHEN.test(what)) return what;
  if (g.kind === "role") return `${what}, open now`;
  if (g.at) {
    const w = happenedWords(g.at, today);
    if (!w) return `${what}, ${DATE_NOT_KNOWN}`;
    if (w === "Today" || w === "Yesterday") return `${what} ${w.toLowerCase()}`;
    if (w.startsWith("In ")) return `${what} in ${w.slice(3)}`;
    // "Nov 20" this year (kept on one line), "Oct 2025" before it.
    return /^\w{3} \d{4}$/.test(w) ? `${what} in ${w}` : `${what} on ${w.replace(" ", "\u00a0")}`;
  }
  if (g.ongoing) return `${what}, still true`;
  // No day of its own: when Merlin first saw it, said as that ("seen Dec 3"), else plainly not known.
  const seen = seenWords(g.seen, today);
  return seen ? `${what}, ${seen.charAt(0).toLowerCase()}${seen.slice(1)}` : `${what}, ${DATE_NOT_KNOWN}`;
}

/** How many rows each tuning group is behind ("Behind 4 of 16 companies"). */
export function groupCounts(rows: readonly Pick<RadarRow, "kinds">[]): Record<TuneGroup, number> {
  const out = Object.fromEntries(TUNE_GROUPS.map((g) => [g.key, 0])) as Record<TuneGroup, number>;
  for (const r of rows) for (const g of new Set(r.kinds.map(tuneGroupOf))) out[g]++;
  return out;
}

/** How many companies changed place between two orders of the same list (by id). */
export function movedCount(before: readonly string[], after: readonly string[]): number {
  const at = new Map(after.map((id, i) => [id, i]));
  return before.filter((id, i) => at.has(id) && at.get(id) !== i).length;
}

/** The tuning with one group set: Normal leaves it out. */
export function withStep(t: RadarTune, g: TuneGroup, step: 0 | 1 | 2): RadarTune {
  const next: RadarTune = { ...t };
  if (step === 1) delete next[g];
  else next[g] = step;
  return next;
}

/** "Since Thursday": the rows whose latest day is after the member's last visit. */
export function newSince(rows: readonly Pick<RadarRow, "day">[], since: string | null): number {
  if (!since) return 0;
  const d = since.slice(0, 10);
  return rows.filter((r) => !!r.day && r.day > d).length;
}

/** "Thursday", or "Nov 12" when it was more than 6 days ago. */
export function sinceWords(since: string, today: string): string {
  // The day of that visit for the member, not the day it was in UTC.
  const day = dayAt(since);
  const d = new Date(`${day}T12:00:00Z`);
  const days = (Date.parse(`${today}T12:00:00Z`) - Date.parse(since)) / 86_400_000;
  if (days < 1 && day === today) return "earlier today";
  return days <= 6 ? d.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }) : d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
