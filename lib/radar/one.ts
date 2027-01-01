/**
 * Free's Slack post (owner, Dec 30, 2026: "give Free members one company a day in Slack", without its name): the best company
 * of the member's day that is still locked to them, described and never named. Behind RN_FREE_SLACK=1, off unless set.
 *
 *   "A software company may need a Fractional CRO."
 *   "51 to 200 people. Northeast. Raised money this month."      See who it is
 *
 * What it says together must fit ONE_FLOOR companies on Merlin or more. While it doesn't, the part whose loss leaves the most
 * companies goes first. Nothing here carries a name, a website, a logo, a person, a city, an amount, a head count or a role's own
 * title. The button's address is an id of the member's own (oneKey), read only for them once they are signed in (app/api/radar/one).
 */
import { createHmac } from "crypto";
import { normalizeHq } from "../geo";
import { tableInternals as T, type Seed, type State } from "../table";
import { kindOf, roleOf } from "../visitors/about";
import { kindWords } from "../visitors/words";
import type { RawSignal } from "./signals";
import type { RadarKind } from "./types";

/** How many companies on Merlin must fit everything the post says. */
export const ONE_FLOOR = 5;
/** Days after which the page says the news is old, before any credits are spent. */
export const ONE_OLD_DAYS = 7;

/** The company in a post's button, as this member alone can open it: never its public id, which also serves its logo. */
export const oneKey = (memberId: string, companyId: string): string => createHmac("sha256", T.ID_KEY).update(`radar-one:${memberId}:${companyId}`).digest("base64url").slice(0, 22);

const AREAS: Record<string, string> = Object.fromEntries(
  Object.entries({
    Northeast: ["Connecticut", "Maine", "Massachusetts", "New Hampshire", "New Jersey", "New York", "Pennsylvania", "Rhode Island", "Vermont"],
    Midwest: ["Illinois", "Indiana", "Iowa", "Kansas", "Michigan", "Minnesota", "Missouri", "Nebraska", "North Dakota", "Ohio", "South Dakota", "Wisconsin"],
    South: ["Alabama", "Arkansas", "Delaware", "District of Columbia", "Florida", "Georgia", "Kentucky", "Louisiana", "Maryland", "Mississippi", "North Carolina", "Oklahoma", "South Carolina", "Tennessee", "Texas", "Virginia", "West Virginia"],
    West: ["Alaska", "Arizona", "California", "Colorado", "Hawaii", "Idaho", "Montana", "Nevada", "New Mexico", "Oregon", "Utah", "Washington", "Wyoming"],
  }).flatMap(([area, states]) => states.map((x) => [x, area])),
);
export function areaOfHq(hq: string | null | undefined): string | null {
  const at = normalizeHq(hq ?? null);
  return at.country === "United States" ? (AREAS[at.region ?? ""] ?? null) : null;
}
/** "51–200" -> "51 to 200 people". */
export const peopleOf = (employees: string | null | undefined): string | null => (!employees ? null : /^1,001/.test(employees) ? "Over 1,000 people" : /^[\d,]+–[\d,]+$/.test(employees) ? `${employees.replace("–", " to ")} people` : null);

/** "this month", "in the last 3 months", "in the last year"; null for a day not known, ahead, or older. */
function lately(day: string | undefined, nowMs: number): string | null {
  const at = Date.parse(day ?? "");
  const days = (nowMs - at) / 86_400_000;
  if (!Number.isFinite(at) || days < 0 || days > 365) return null;
  if (day!.slice(0, 7) === new Date(nowMs).toISOString().slice(0, 7)) return "this month";
  return days <= 90 ? "in the last 3 months" : "in the last year";
}
/** "Fractional CRO", "Fractional CFO". */
const seatOf = (fn: string) => (fn === "Sales" ? "Fractional CRO" : roleOf(fn));
/** What happened, in words many companies share. A kind left out here (what one member's own file or words told Merlin among them) is never posted. */
const SAID: Partial<Record<RadarKind, (fn: string | null) => string | null>> = {
  funding: () => "Raised money",
  "second-raise": () => "Raised money",
  role: () => "Posted a fractional role",
  adjacent: (fn) => (fn ? `Hired a ${seatOf(fn)}` : null),
  seat: () => "A fractional seat ended",
  rehire: () => "A fractional seat ended",
  departure: () => "Took a leader off its team page",
  arrival: () => "A new leader started",
  "leader-change": () => "A new leader started",
  "sales-build": () => "Started hiring for sales",
  "team-build": () => "Started hiring",
  "rapid-hiring": () => "Started hiring",
};
export function saidOf(x: Pick<RawSignal, "kind" | "fn" | "happened">, nowMs: number): string | null {
  const what = SAID[x.kind]?.(x.fn);
  const when = what ? lately(x.happened, nowMs) : null;
  return what && when ? `${what} ${when}.` : null;
}

interface Facts {
  kind: string | null;
  size: string | null;
  area: string | null;
  said: string | null;
}
const PARTS = ["kind", "size", "area", "said"] as const;

/** Cuts a company's facts to what ONE_FLOOR companies or more share, itself among them. `like` counts the companies that fit. */
export function cutToFloor(f: Facts, like: (f: Facts) => number): Facts {
  let now = { ...f };
  while (like(now) < ONE_FLOOR) {
    const left = PARTS.filter((k) => now[k]);
    if (!left.length) break;
    now = left.map((k) => ({ ...now, [k]: null })).map((x) => ({ x, n: like(x) })).reduce((a, b) => (b.n > a.n ? b : a)).x;
  }
  return now;
}

/** The post's two lines, for the member's function. */
export function oneWords(f: Facts, fn: string): { head: string; line: string } {
  const role = seatOf(fn);
  return {
    head: `${kindWords({ kind: f.kind, size: null, place: null, hiring: null, know: false })} may need ${/^[aeiou]/i.test(role) ? "an" : "a"} ${role}.`,
    line: [f.size, f.area].filter(Boolean).map((x) => `${x}.`).concat(f.said ? [f.said] : []).join(" "),
  };
}

/** Describes companies for one run: every company on file, and what may be said of each from the run's own signals. */
export function describerOf(seed: Seed, s: State, signals: readonly RawSignal[], nowMs: number) {
  const said = new Map<string, Set<string>>();
  for (const x of signals) {
    // A signal kept for one member alone says nothing to another.
    const line = x.onlyFor ? null : saidOf(x, nowMs);
    if (line) (said.get(x.companyId) ?? said.set(x.companyId, new Set()).get(x.companyId)!).add(line);
  }
  const all = [...T.graph(seed, s).companies.values()].map((c) => ({
    id: c.id, kind: kindOf(T.live(c, s, "industry")), size: peopleOf(T.live(c, s, "employees")), area: areaOfHq(T.live(c, s, "hq")), said: said.get(c.id),
  }));
  const of = new Map(all.map((x) => [x.id, x]));
  const like = (f: Facts) => {
    let n = 0;
    for (const x of all) if ((!f.kind || x.kind === f.kind) && (!f.size || x.size === f.size) && (!f.area || x.area === f.area) && (!f.said || x.said?.has(f.said)) && ++n >= 10_000) break;
    return n;
  };
  /** Null when nothing may be said of what happened there: then it is no post. */
  return (sig: RawSignal): Facts | null => {
    const x = of.get(sig.companyId);
    const line = sig.onlyFor ? null : saidOf(sig, nowMs);
    const f = x && line ? cutToFloor({ kind: x.kind, size: x.size, area: x.area, said: line }, like) : null;
    return f && (f.size || f.area || f.said) ? f : null;
  };
}
