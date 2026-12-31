/**
 * The new Who's looking page (RN_LOOK2, Look2.tsx), as plain facts with nothing drawn: which rows show for what the member picked, in
 * which order, what the headline counts and what the chart adds up. Everything is days: how often a company looked is never kept
 * (lib/visitors/env.ts). The rows, the headline, the chart and the bars all read the same filtered rows, so they can't disagree.
 */
import type { DayRead, LookingRow, LookingView } from "@/lib/visitors/read";
import type { LinkPerson } from "@/lib/visitors/people";
import { howLong, kindWords, pagesOf } from "@/lib/visitors/words";
import { shortDay } from "@/lib/pipeline";

export type Place = "site" | "profile" | "case";
export const PLACES: readonly Place[] = ["site", "profile", "case"];
export const PLACE_WORDS: Record<Place, string> = { site: "Website", profile: "Profile", case: "Case studies" };
export const TIMES = [7, 14, 30, 60] as const;
export type Time = (typeof TIMES)[number];
export const EXTRAS = ["fits", "warm", "fresh"] as const;
export type Extra = (typeof EXTRAS)[number];
export const EXTRA_WORDS: Record<Extra, string> = { fits: "Fits me", warm: "Warm path", fresh: "New to me" };
export const ORDERS = ["days", "latest"] as const;
export type Order = (typeof ORDERS)[number];
export const ORDER_WORDS: Record<Order, string> = { days: "Most days first", latest: "Latest first" };
export const timeWords = (t: Time): string => `Last ${t} days`;
export interface Show {
  time: Time;
  place: Place | null;
  only: readonly Extra[];
  order: Order;
}
export const START: Show = { time: 14, place: null, only: [], order: "days" };
/** The chart is drawn from this many company days up: under it the list says it all. */
export const CHART_FROM = 8;
/** The most companies one tap adds to the targets. */
export const ADD_ALL = 25;

/* ---------- in the address ---------- */

/** "30.profile.fits.warm.latest": only what is not as it starts, so "" is the page as it opens. */
export const lookCode = (s: Show): string => [s.time === START.time ? null : s.time, s.place, ...EXTRAS.filter((x) => s.only.includes(x)), s.order === START.order ? null : s.order].filter((x) => x !== null).join(".");
/** Anything it doesn't know is left out: an old or made-up address opens the page as it starts. */
export function lookFrom(code: string | null | undefined): Show {
  const xs = (code ?? "").split(".");
  return {
    time: TIMES.find((t) => xs.includes(String(t))) ?? START.time,
    place: PLACES.find((p) => xs.includes(p)) ?? null,
    only: EXTRAS.filter((x) => xs.includes(x)),
    order: ORDERS.find((o) => xs.includes(o)) ?? START.order,
  };
}

/* ---------- the rows ---------- */

export interface Seen {
  day: string;
  place: Place;
  /** "Pricing page", "Dunmere Freight case study". */
  what: string;
  /** "Read Larkfield Energy for 3 minutes": what was read of the member's own public pages, said whole. */
  read?: string;
  /** Whose private link was opened. `other`: by someone else who has it, never by the one named. */
  who?: { name: string; other: boolean; forwarded: string | null };
}
export interface Row {
  key: string;
  /** The company as the server sent it, or null: known only by the link this member sent. */
  r: LookingRow | null;
  people: LinkPerson[];
  /** Everything it looked at, the newest first. */
  seen: Seen[];
}
/** A client who is hidden has no name here, only "A software company". */
const unnamed = (title: string) => /^an? /i.test(title);
const about = (title: string) => `about ${title.charAt(0).toLowerCase()}${title.slice(1)}`;
export const studyWords = (title: string) => (title === "Case study" ? title : unnamed(title) ? `Case study ${about(title)}` : `${title} case study`);
/** "Read Larkfield Energy for 3 minutes", "Downloaded the Larkfield Energy PDF". */
export const visitWords = (x: DayRead): string => {
  const plain = x.title === "Case study" ? "your case study" : unnamed(x.title) ? `your case study ${about(x.title)}` : null;
  const named = x.kind === "proof" ? "your Proof page" : (plain ?? x.title);
  return x.pdf ? (plain ? `Downloaded the PDF of ${plain}` : `Downloaded the ${x.title} PDF`) : x.secs >= 1 ? `Read ${named} for ${howLong(x.secs)}` : `Opened ${named}`;
};
const back = (today: string, n: number): string => new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10);
const seenOf = (r: LookingRow | null, people: readonly LinkPerson[]): Seen[] =>
  [
    ...people.flatMap((p) => p.opened.flatMap((o) => [...o.days.map((day) => ({ day, other: false })), ...o.others.map((day) => ({ day, other: true }))].map(({ day, other }): Seen => ({ day, place: "case", what: o.study, who: { name: p.name, other, forwarded: other || !o.others.length ? o.forwarded : null } })))),
    ...(r?.reads ?? []).map((x): Seen => ({ day: x.day, place: "case", what: x.kind === "proof" ? "Proof page" : studyWords(x.title), read: visitWords(x) })),
    ...(r?.days ?? []).flatMap((d) => pagesOf(d.pages).filter((x) => !((x.kind === "case" || x.kind === "proof") && r!.reads?.some((y) => y.day === d.day))).map((x): Seen => ({ day: d.day, place: x.kind === "profile" ? "profile" : x.kind === "proof" || x.kind === "case" ? "case" : "site", what: x.word }))),
  ].sort((a, b) => b.day.localeCompare(a.day));

/**
 * One row a company: a person who opened a link joins their company's row when the server said which it is (never one without its
 * name), else the company the member typed has its own, and a person with no company stands alone. `not`: marked Not a fit.
 */
export function rowsOf(v: Pick<LookingView, "mine" | "look2">, not: ReadonlySet<string>): Row[] {
  const people = v.look2?.people ?? [];
  const mine = v.mine.filter((r) => !(r.id && not.has(r.id)));
  // Theirs is Not a fit: the person who opened the member's own link still shows, under the company the member typed.
  const on = new Set(mine.map((r) => r.key));
  const alone = new Map<string, LinkPerson[]>();
  for (const p of people) {
    if (p.row && on.has(p.row)) continue;
    const k = p.company ? `co ${p.company.trim().toLowerCase()}` : p.key;
    alone.set(k, [...(alone.get(k) ?? []), p]);
  }
  return [
    ...mine.map((r): Row => {
      const own = people.filter((p) => p.row === r.key);
      return { key: r.key, r, people: own, seen: seenOf(r, own) };
    }),
    ...[...alone.values()].map((ps): Row => ({ key: ps[0].key, r: null, people: ps, seen: seenOf(null, ps) })),
  ];
}
/** Only someone else with the link opened it: neither the person nor the company the member typed is known to have looked. */
export const byOther = (x: Pick<Row, "r" | "seen">): boolean => !x.r && x.seen.length > 0 && x.seen.every((e) => !!e.who?.other);
/** What the panel says it read in the days picked: the case study on the screen the longest, else the Proof page, else a download. */
export const mainRead = (x: Pick<Row, "r" | "seen">): DayRead | null =>
  [...(x.r?.reads ?? [])].filter((r) => x.seen.some((e) => e.read && e.day === r.day)).sort((a, b) => Number(!!a.pdf) - Number(!!b.pdf) || Number(b.kind === "case") - Number(a.kind === "case") || b.secs - a.secs)[0] ?? null;
/** Different days, however many things on one. */
export const daysIn = (seen: readonly Pick<Seen, "day">[]): number => new Set(seen.map((x) => x.day)).size;

/** What the row's days are counted from. A day someone else opened the link is no day of the one named, nor of their company; with nothing but those, the row is theirs. */
export const ownSeen = <T extends Pick<Seen, "day" | "who">>(seen: readonly T[]): readonly T[] => {
  const own = seen.filter((x) => !x.who?.other);
  return own.length ? own : seen;
};

/** What the page knows of a named company beside its visits. A company with no name is never asked: a filter would say something of it. */
export interface Facts {
  fits: (r: LookingRow) => boolean;
  warm: (r: LookingRow) => boolean;
  known: (r: LookingRow) => boolean;
}
export interface Shown extends Row {
  /** Different days inside what is picked. */
  n: number;
}
export function shownRows(rows: readonly Row[], s: Show, today: string, f: Facts): Shown[] {
  const from = back(today, s.time - 1);
  const named = (x: Row, ask: (r: LookingRow) => boolean) => !!x.r && !x.r.locked && ask(x.r);
  return rows
    .map((x): Shown => {
      const seen = x.seen.filter((e) => e.day >= from && (!s.place || e.place === s.place));
      return { ...x, seen, n: daysIn(ownSeen(seen)) };
    })
    .filter((x) => x.n > 0 && (!s.only.includes("fits") || named(x, f.fits)) && (!s.only.includes("warm") || named(x, f.warm)) && (!s.only.includes("fresh") || !(x.r?.client || named(x, f.known))))
    .sort((a, b) => (s.order === "days" ? b.n - a.n : 0) || b.seen[0].day.localeCompare(a.seen[0].day) || b.n - a.n)
    // In what is picked only someone else with the link is there: the company did not look then, so the row is not its.
    .map((x) => (x.r && byOther({ r: null, seen: x.seen }) ? { ...x, r: null } : x));
}
/**
 * The filters this member has. Fits me and Warm path are said of companies by name alone, so on Free they are left off: a list that
 * shortens to the ones a member has a way into would say who they are.
 */
export const extrasFor = (plan: LookingView["plan"], icp: boolean): Extra[] => EXTRAS.filter((x) => x === "fresh" || (plan?.name !== "free" && (x !== "fits" || icp)));

/* ---------- the words ---------- */

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
/** "3 companies and 1 person looked at you." A person counts apart when the member never said where they work, and when it was someone else with the link. */
export function headWords(xs: readonly Row[]): string {
  const people = xs.filter((x) => !x.r && (!x.people[0].company || byOther(x))).length;
  const cos = xs.length - people;
  return `${[cos ? plural(cos, "company", "companies") : "", people ? plural(people, "person", "people") : ""].filter(Boolean).join(" and ")} looked at you.`;
}
export const showWords = (xs: readonly Row[]): string => (xs.length ? `Show ${headWords(xs).replace(/ looked at you\.$/, "")}` : "Nothing to show");
/** None in the list: what was picked, or that nobody could be named in that time. */
export const noneWords = (s: Show): string => (s.place || s.only.length ? "No company fits what you picked." : `No company Merlin could name in the last ${s.time} days.`);
/** A place that is newer than the time picked: said, so a short list never reads as nobody. */
export const sinceWords = (since: string | null, s: Pick<Show, "time">, today: string): string | null => (since && since > back(today, s.time - 1) ? (since === today ? "Merlin started looking today." : `Merlin started looking ${shortDay(since)}.`) : null);
export const dayCount = (n: number): string => plural(n, "day", "days");
const first = (name: string) => name.trim().split(/\s+/)[0] || name;
/** "Someone with Renee's link": Merlin can't tell who. */
export const otherWords = (name: string): string => `Someone with ${first(name)}'s link`;
/** "Renee opened your Dunmere Freight case study": the name the member typed, for the first reader of their link alone. */
export const openedWords = (who: Pick<NonNullable<Seen["who"]>, "name" | "other">, what: string): string => `${who.other ? otherWords(who.name) : first(who.name)} opened your ${/^Case study$/.test(what) ? "case study" : what}`;
/** The line under a company's name: the last thing it looked at. */
export const lastWords = (x: Pick<Row, "seen">): string => (x.seen[0].who ? openedWords(x.seen[0].who, x.seen[0].what) : x.seen[0].read ?? x.seen[0].what);
/** What a screen reader hears for the dots: "Website 3 days, Profile 1 day". */
export const dotWords = (seen: readonly Seen[]): string => PLACES.map((p) => [p, daysIn(seen.filter((x) => x.place === p))] as const).filter(([, n]) => n).map(([p, n]) => `${PLACE_WORDS[p]} ${dayCount(n)}`).join(", ");

/* ---------- the drawings ---------- */

/** Every day picked, the oldest first. */
export const daysOf = (t: Time, today: string): string[] => Array.from({ length: t }, (_, i) => back(today, t - 1 - i));
/** The chart: how many rows looked at each place on each day. A row at two places that day is in both. */
export const chartOf = (xs: readonly Row[], t: Time, today: string): { day: string; n: Record<Place, number>; rows: number }[] =>
  daysOf(t, today).map((day) => {
    const at = (p?: Place) => xs.filter((x) => ownSeen(x.seen).some((e) => e.day === day && (!p || e.place === p))).length;
    return { day, n: { site: at("site"), profile: at("profile"), case: at("case") }, rows: at() };
  });
/** What they looked at, by how many looked: the most first. */
export function readOf(xs: readonly Row[]): { what: string; place: Place; n: number }[] {
  const by = new Map<string, { what: string; place: Place; n: number }>();
  for (const x of xs)
    for (const [k, e] of new Map(ownSeen(x.seen).map((s) => [`${s.place} ${s.what}`, s]))) {
      const at = by.get(k) ?? by.set(k, { what: e.what, place: e.place, n: 0 }).get(k)!;
      at.n++;
    }
  return [...by.values()].sort((a, b) => b.n - a.n || a.what.localeCompare(b.what));
}

/* ---------- Add all to pipeline ---------- */

/** Only what is on the page now, by name, open to the member and new to their pipeline (never a deal that was there before), not their own client. */
export const addable = (xs: readonly Row[], inPipe: ReadonlySet<string>): string[] => xs.flatMap((x) => (x.r?.id && !x.r.locked && !x.r.shut && !x.r.client && !inPipe.has(x.r.id) ? [x.r.id] : [])).slice(0, ADD_ALL);

/* ---------- Home ---------- */

/** "Read your pricing page": the page that says the most on its latest day. */
export const readWords = (r: Pick<LookingRow, "days">): string => {
  const p = pagesOf(r.days?.[0]?.pages ?? [])[0];
  return !p ? "Looked at you" : p.kind === "other" ? "Read a page of your website" : `Read your ${p.kind === "profile" || p.kind === "proof" ? p.word : p.word.charAt(0).toLowerCase() + p.word.slice(1)}`;
};
/** The first company, as the headline: "Harborline Data read your pricing page.", or with no name "A software company in Texas read your pricing page.": the same facts its card has. */
export const firstWords = (r: LookingRow, name: string): string => {
  const did = readWords(r);
  return `${r.locked ? `${kindWords(r.about)}${r.about.place ? ` in ${r.about.place}` : ""}` : name} ${did.charAt(0).toLowerCase()}${did.slice(1)}.`;
};
