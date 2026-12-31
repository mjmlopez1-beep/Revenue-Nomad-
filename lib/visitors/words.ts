/**
 * The words for a company that looked at a member, the same on the screen (app/post/ui3/Looking.tsx) and in Slack (tick.ts). Pure.
 * They say what is stored and no more: someone at the company, a day, a kind of page. What was read is said of the visit it was read
 * on, the latest one, and never of an earlier day.
 */
import { seatWord } from "../oppKind";
import { firstOf } from "../partners";
import { shortDay } from "../pipeline";
import type { CompanyRecord } from "../company/record";
import type { About } from "./about";
import { POOL_PEOPLE, type OwnRow, type PageKind } from "./core";

type Row = Pick<OwnRow, "days" | "dayCount" | "latest" | "back">;

const PAGE_WORDS: Record<PageKind, string> = { profile: "Your Revenue Nomad profile", home: "Home page", pricing: "Pricing page", about: "About page", other: "Another page", proof: "Proof page", case: "Case study" };
/** The page that says the most, first. */
const ORDER: readonly PageKind[] = ["pricing", "case", "proof", "about", "home", "other", "profile"];
const LATELY = "in the last 7 days";

/** "2026-12-24" as the member reads it: Today, Yesterday, the weekday for less than a week, then the date. */
export function dayWord(day: string, today: string): string {
  const back = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
  return back <= 0 ? "Today" : back === 1 ? "Yesterday" : back < 7 ? new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(Date.parse(day)) : shortDay(day);
}
/** The kinds of page in one day, the one that says the most first, as the page names them. */
export const pagesOf = (pages: readonly PageKind[]): { kind: PageKind; word: string }[] => ORDER.filter((k) => pages.includes(k)).map((kind) => ({ kind, word: PAGE_WORDS[kind].replace(/^Your /, "") }));
/** On its latest visit. */
export const readPricing = (r: Pick<Row, "days">): boolean => !!r.days[0]?.pages.includes("pricing");

/** "Someone at Fernhill Data read your pricing." Merlin knows the company, never who. */
export const lookedWords = (name: string, r: Row): string => `Someone at ${name} ${readPricing(r) ? "read your pricing" : r.back ? "looked at you again" : "looked at you"}.`;
const where = (days: Row["days"]): string => {
  const pages = new Set(days.flatMap((d) => d.pages));
  const profile = pages.delete("profile");
  if (!profile && pages.size && [...pages].every((p) => p === "proof" || p === "case")) return "Your Proof page";
  return profile ? (pages.size ? "Your website and profile" : "Your Revenue Nomad profile") : "Your website";
};
/** "Your website, 3 days in the last 7". One that last looked before them: "Last looked Dec 1". */
export function whereWords(r: Row): string {
  if (!r.dayCount) return `Last looked ${shortDay(r.latest)}`;
  return `${where(r.days.slice(0, r.dayCount))}${r.dayCount > 1 ? `, ${r.dayCount} days in the last 7` : ""}`;
}
/** Slack's one line. */
export const visitLine = (r: Row): string => (r.dayCount > 1 ? `${r.dayCount} days in the last 7.` : r.days[1] ? `The last visit was ${shortDay(r.days[1].day)}.` : `${where(r.days)}.`);
/** Slack's one line under a company with no name: its size and state, as the list has them, then where it looked and the day. */
export const unnamedLine = (a: About, r: Row, today: string): string => [sizePlace(a), whereWords(r), dayWord(r.latest, today)].filter(Boolean).join(" · ");
/** The visits, the newest day first. `hot`: pricing. */
export const trailOf = (r: Row, today: string): { page: string; day: string; hot: boolean }[] =>
  r.days.flatMap((d) => ORDER.filter((k) => d.pages.includes(k)).map((k) => ({ page: PAGE_WORDS[k], day: dayWord(d.day, today), hot: k === "pricing" })));

const companies = (n: number): string => `${n.toLocaleString("en-US")} ${n === 1 ? "company" : "companies"}`;
/** Counted in the number on the tab, the headline and Monday's email: in the last 7 days, and not the member's own client. */
export const isNews = (r: { dayCount?: number; client?: "now" | "past" | null }): boolean => !!r.dayCount && !r.client;
/** The headline: companies at the member in the last 7 days, or only ones they have worked with. Most visits can't be told, so none is never "nobody looked". */
export const countWords = (n: number, clients = 0): string =>
  n ? `${companies(n)} looked at you ${LATELY}.` : clients ? `${clients === 1 ? "A company" : companies(clients)} you've worked with looked at you ${LATELY}.` : "No company Merlin could name this week.";
/* ---------- a company with no name ---------- */
/** "Logistics company", as the name of its card. */
export const kindTitle = (a: About): string => (a.kind ? `${a.kind} company` : "A company");
/** "A logistics company", at the start of a sentence. */
export const kindWords = (a: About): string => {
  const kind = a.kind && a.kind !== a.kind.toUpperCase() ? a.kind.toLowerCase() : a.kind;
  return kind ? `${/^[aeio]/i.test(kind) ? "An" : "A"} ${kind} company` : "A company";
};
/** "200 to 500 people · Texas", or null. */
export const sizePlace = (a: About): string | null => [a.size, a.place].filter(Boolean).join(" · ") || null;
/** "A logistics company read your profile on 2 of the last 7 days." It counts days, never how often. */
export function unnamedWords(a: About, r: Row): string {
  const days = r.days.slice(0, Math.max(1, r.dayCount));
  const did = readPricing(r) ? "read your pricing" : days.every((d) => d.pages.every((x) => x === "profile")) ? "read your profile" : "looked at you";
  return `${kindWords(a)} ${did}${readPricing(r) ? "" : r.dayCount > 1 ? ` on ${r.dayCount} of the last 7 days` : r.back ? " again" : ""}.`;
}
/** Said of a company that matches the member's ideal client, on the page, on Home and in Slack. */
export const FITS_WORDS = "Fits your ideal client";
/** What Home says of one: "read your pricing on 2 days this week.", "looked at you yesterday." It counts days, never how often. */
export function homeWords(r: Row, today: string): string {
  const week = r.days.slice(0, r.dayCount);
  const priced = week.filter((d) => d.pages.includes("pricing"));
  const on = priced.length ? priced : week.length ? week : r.days.slice(0, 1);
  const pages = on.flatMap((d) => d.pages);
  const did = on[0]?.pages.includes("pricing") ? "read your pricing" : pages.every((p) => p === "case") ? "read your case study" : pages.every((p) => p === "proof" || p === "case") ? "read your Proof page" : "looked at you";
  const word = on[0] ? dayWord(on[0].day, today) : "";
  const back = on[0] ? Math.round((Date.parse(today) - Date.parse(on[0].day)) / 86_400_000) : 0;
  return `${did}${on.length > 1 ? ` on ${on.length} days this week` : back < 2 ? ` ${word.toLowerCase()}` : ` on ${word}`}.`;
}
/** "3 minutes", "50 seconds". */
export function howLong(secs: number): string {
  const long = secs >= 60;
  const n = Math.max(1, Math.round(long ? secs / 60 : secs));
  return `${n} ${long ? "minute" : "second"}${n === 1 ? "" : "s"}`;
}

/** The button that opens the plans, over a list and on one company. */
export const seeNames = (n: number): string => (n === 1 ? "See who it is with Pro" : "See their names with Pro");

/* ---------- the names of a month ---------- */
/** "December", and "January 1", the day the next names come: the server's day (YYYY-MM-DD). */
export function monthWords(today: string): { month: string; next: string } {
  const [y, m] = today.split("-").map(Number);
  const name = (ms: number) => new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(ms);
  return { month: name(Date.UTC(y, m - 1, 1)), next: `${name(Date.UTC(y, m, 1))} 1` };
}
/** "12 of 75 names". Never more than they have, after a move from Ultra to Pro. */
export const namesUsed = (p: { used: number; most: number }): string => `${Math.min(p.used, p.most)} of ${p.most} names`;
/** The names of the month are used, where a button beside it gets more. */
export const namesSeen = (p: { most: number }): string => `You've seen all ${p.most} names this month.`;
export const newNames = (p: { most: number }, today: string): string => `${p.most} new names on ${monthWords(today).next}.`;
/** The headline when names are used up: only the ones without one, which are why the card below it is there. */
export const moreWords = (n: number): string => `${n.toLocaleString("en-US")} more ${n === 1 ? "company" : "companies"} looked at you ${LATELY}.`;

/** "CFOs", or "fractionals" for a member whose function is Other or not known. */
export const peersWord = (fn: string | null): string => (fn && fn !== "Other" ? seatWord(fn) : "fractionals");
/** At others: never whom, or how many. */
export const othersWords = (n: number, fn: string | null): string => (n === 1 ? othersOne("A company", fn) : `${companies(n)} each looked at ${POOL_PEOPLE} or more other ${peersWord(fn)} ${LATELY}.`);
export const othersOne = (name: string, fn: string | null): string => `${name} looked at ${POOL_PEOPLE} or more other ${peersWord(fn)} ${LATELY}.`;
/** In place of the line above the list, while a changed function waits (core.ts FN_SETTLE_DAYS). */
export const newFunctionWords = (from: string): string => `Your new function counts here from ${shortDay(from)}.`;
/** A website that is a company's on file, when they add it, and at its place when the company came on file later: the member's client or target is refused, any other is asked about. */
export const companySiteWords = (company: string, tie: string | null): string => (tie ? `${company} is ${tie}. Add your own website.` : `Is ${company} your own firm?`);
/** Why a website can't be a member's own, by what they typed (store.ts notTheirs). */
export type NotTheirs = { why: "typed" } | { why: "rn" | "merlin" | "builder" | "shared" | "mail"; host: string };
export const notTheirsWords = (x: NotTheirs): string =>
  x.why === "typed" ? "Your website needs its whole address, like yourname.com."
  : x.why === "rn" ? `${x.host} is Revenue Nomad's website. Type your own website's address.`
  : x.why === "merlin" ? `${x.host} is Merlin's website. Type a website of your own.`
  : x.why === "builder" ? `${x.host} belongs to a website builder. Type your own website's address.`
  : x.why === "mail" ? `${x.host} is an email provider. Type your own website's address.`
  : `${x.host} is shared by many people. Type a website of your own.`;
export const OWN_FIRM = { yes: "Yes, it's mine", no: "Use another website" } as const;
/** By the button that adds one, as the Terms say it (app/terms/Terms.tsx). */
export const YOURS_ONLY = "Only add a website you own.";
/** The statement for the privacy page of a member's own website, which the Terms and /privacy ask for. It names what the line does and nothing more (lib/policy/visitors.ts has it in full). */
export const NOTICE = "This website uses Merlin to see which companies visit, using your internet address to find the company, not the person. Turn on Do Not Track or Global Privacy Control in your browser and Merlin looks nothing up.";
/** The owner's sentence for once Merlin counts a website's visits (Privacy 1.16, lib/policy/uses.ts VISITS_116). `counts`: that is on. */
export const NOTICE_COUNTS = "It also counts visits by day and kind of page.";
export const noticeWords = (counts = false): string => (counts ? NOTICE.replace("not the person. ", `not the person. ${NOTICE_COUNTS} `) : NOTICE);
/** The email to whoever looks after the website, opened in the member's own mail. */
export const mailWords = (p: { website: string; line: string; plain: string }, counts = false): string =>
  `mailto:?subject=${encodeURIComponent(`One line for ${p.website}`)}&body=${encodeURIComponent(`Hi,\n\nPlease add this line just before </head> on every page of ${p.website}:\n\n${p.line}\n\nUse this one if the website blocks scripts written in its pages:\n\n${p.plain}\n\nAdd this statement to the website's privacy page:\n\n${noticeWords(counts)}\n\nThank you.`)}`;
/** What a member is told after "Add it", when Settings has nothing to show them (app/post/ui3/Looking.tsx addStep). */
export const ADD_WORDS = {
  busy: "Looking for it",
  linked: "Your Revenue Nomad profile is on Merlin now.",
  none: "No public Revenue Nomad profile has your sign-in email.",
  again: "Your profile isn't public there yet. Try again in 10 minutes.",
  later: "Revenue Nomad didn't answer. Try again in 10 minutes.",
  failed: "That didn't go through. Try again.",
} as const;
/** Connect, on the profile's row (RN_LOOK_CONNECT). */
export const CONNECT_WORDS = {
  ask: "See who visits your profile?",
  yes: "Connect",
  busy: "Connecting",
  no: "Cancel",
  on: "Connected",
  off: "Turn off",
  back: "Turn on",
  /** Under it, while Revenue Nomad's site sends no visits yet. */
  soon: "Visits will show up once Revenue Nomad turns this on.",
  /** Its email there is not the sign-in email. */
  other: "Your Revenue Nomad profile uses another email.",
  same: (email: string) => `Use ${email} on Revenue Nomad, then connect.`,
  open: "Open Revenue Nomad",
  which: "Which email do you use on Revenue Nomad?",
  send: "Send code",
  sent: "If your profile uses that email, a code is on its way.",
  code: "Your 6-digit code",
  check: "Check code",
  wrong: "That code didn't work. Check it, or send a new one.",
  bad: "Type a full email, like you@yourfirm.com.",
  limit: "That's enough codes for today. Try again tomorrow.",
} as const;
/** The headline once Revenue Nomad was asked and has none: the one email that was looked for. */
export const noProfileWords = (email: string): string => `No public profile uses ${email}.`;

/** The tie the member has there, from the company's one record: someone they know, someone who can introduce them, or a LinkedIn connection. Null: none on file. */
export function wayTag(rec: Pick<CompanyRecord, "wayIn"> | null | undefined): string | null {
  const w = rec?.wayIn;
  if (!w) return null;
  const end = w.nodes[w.nodes.length - 1];
  if (w.kind === "know" && end?.role === "decides") return `You know ${firstOf(end.label)}`;
  if (w.linked && end) return `You're connected with ${firstOf(end.label)}`;
  if (w.kind !== "intro") return null;
  return / can introduce you\.$/.test(w.head) ? `${firstOf(w.nodes[1].label)} can introduce you` : (/^You're connected with [^,.]+/.exec(w.head)?.[0] ?? null);
}
/** The same tie under that person's own name, which it doesn't say again. */
export function tieWords(tie: string | null): string | null {
  if (!tie) return null;
  const t = tie.replace(/\.$/, "");
  return / can introduce you$/.test(t) ? "Can introduce you" : /^You know \S+$/.test(t) ? "You know them" : /^You're connected with [^,.]+$/.test(t) ? "You're connected" : t;
}
/** Why now, without the company's name: under its name already. "Copperleaf is hiring a CFO." is "Hiring a CFO". */
export function whyShort(line: string, name: string | null): string {
  const who = name ?? "This company";
  let t = line.trim().replace(/\.$/, "");
  if (t.startsWith(`${who}'s `)) t = t.slice(who.length + 3);
  else if (t.startsWith(`${who} `)) t = t.slice(who.length + 1).replace(/^(is|was) /, "");
  else if (t.endsWith(` at ${name ?? "this company"}`)) t = t.slice(0, -(name ?? "this company").length - 4);
  return t.charAt(0).toUpperCase() + t.slice(1);
}
