/** What the screens for a member's own website work out from what the server sent (lib/visitors/liveView.ts). Pure. */
import type { LiveRow, LiveView } from "@/lib/visitors/liveView";
import type { LivePage } from "@/lib/visitors/live";
import { kindTitle } from "@/lib/visitors/words";
import type { DayPick } from "@/lib/dayTypes";
import { shortDay } from "@/lib/pipeline";

export const PAGES: readonly { key: LivePage; name: string; color: string }[] = [
  { key: "home", name: "Home", color: "#187f54" },
  { key: "pricing", name: "Pricing", color: "#c97a10" },
  { key: "about", name: "About", color: "#4f87d3" },
  { key: "other", name: "Other pages", color: "#a59f8c" },
];
const LOOKED: Record<LivePage, string> = { home: "Home", pricing: "Pricing", about: "About", other: "Another page" };
export const lookedAt = (r: Pick<LiveRow, "page">): string => LOOKED[r.page];
export const whoWords = (r: LiveRow): string => (r.who === "you" ? "You" : r.who === "someone" ? "Someone" : (r.name ?? (r.about ? kindTitle(r.about) : "A company")));
export const agoWords = (secs: number): string => (secs < 60 ? "Just now" : secs < 3600 ? `${Math.floor(secs / 60)} min ago` : `${Math.floor(secs / 3600)} hr ago`);

/** Today's visits whose times are gone (Merlin restarted): how many, by kind of page. None while the visits themselves can be listed. */
export function countedToday(v: LiveView): { page: LiveRow["page"]; n: number }[] {
  if (v.rows.some((r) => r.who !== "you")) return [];
  const n = v.days.find((d) => d.day === v.today)?.n ?? [];
  return PAGES.map((p, i) => ({ page: p.key, n: n[i] ?? 0 })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
}

export const sumOf = (n: readonly number[]): number => n.reduce((a, b) => a + b, 0);
/** Every visit of a day, those from before the kind of page was counted too. */
export const dayTotal = (d: { n: readonly number[] | null; was?: number }): number => sumOf(d.n ?? []) + (d.was ?? 0);
export const totalOf = (v: LiveView): number => v.days.reduce((a, d) => a + dayTotal(d), 0);
/** The color of the visits Merlin counted before it counted kinds of page. */
export const EARLIER = { name: "Earlier visits", color: "#9dbda9" } as const;

/** The chart's days: what happened, then empty places for the days to come, 14 in all, so the first day already shows what it will be. */
export interface Col {
  day: string;
  n: LiveView["days"][number]["n"] | null;
  was?: number;
  label: string;
  now: boolean;
}
export const CHART = 14;
export function colsOf(v: LiveView): Col[] {
  const next = (day: string, by: number) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);
  const label = (day: string, i: number) => (day === v.today ? "Today" : i === 0 || day.endsWith("-01") ? shortDay(day) : String(Number(day.slice(8))));
  const past = v.days.map((d, i) => ({ day: d.day, n: d.n, was: d.was, label: label(d.day, i), now: d.day === v.today }));
  const last = past.at(-1)?.day ?? v.today;
  return [...past, ...Array.from({ length: Math.max(0, CHART - past.length) }, (_, i) => next(last, i + 1)).map((day) => ({ day, n: null, label: label(day, 1), now: false }))];
}
export const chartTitle = (v: LiveView): string => {
  const n = totalOf(v);
  return n ? `${n.toLocaleString("en-US")} ${n === 1 ? "visit" : "visits"} in ${v.days.length === 1 ? "1 day" : `${v.days.length} days`}` : "Visits by day";
};

/** The headline over the live page while no company could be named. */
export function heroWords(v: LiveView, quiet: boolean): { h: string; p: string | null; go: "open" | "find" } {
  const n = totalOf(v);
  if (n === 1) return { h: "Your first visitor is here.", p: "Merlin couldn't name a company this time.", go: "open" };
  if (n) return { h: `${n.toLocaleString("en-US")} visits to your website so far.`, p: "Merlin couldn't name a company yet.", go: "open" };
  if (v.days.length > 1) return { h: "No visitors yet.", p: null, go: "find" };
  return {
    h: "Your website is live in Merlin.",
    p: quiet ? "Your browser asks not to be tracked, so your own visits won't show up here." : v.rows.some((r) => r.who === "you") ? "Your own visits show up here, but Merlin doesn't count them." : "Open your website and watch your visit show up here.",
    go: "open",
  };
}

/* ---------- where they are in setting it up, kept in this browser ---------- */
export type At = { on: "found" } | { on: "pick" } | { on: "help" } | { on: "guide"; n: number } | { on: "asked"; app: "claude" | "chatgpt" };
const KEY = (id: string) => `rn_site_at:${id}`;
export function atFrom(raw: string | null): At {
  try {
    const x = JSON.parse(raw ?? "null") as { on?: unknown; n?: unknown; app?: unknown } | null;
    if (x?.on === "pick" || x?.on === "help") return { on: x.on };
    if (x?.on === "guide" && Number.isInteger(x.n) && (x.n as number) >= 0 && (x.n as number) < 9) return { on: "guide", n: x.n as number };
    if (x?.on === "asked" && (x.app === "claude" || x.app === "chatgpt")) return { on: "asked", app: x.app };
  } catch {
    /* anything else starts at the first screen */
  }
  return { on: "found" };
}
export const readAt = (id: string): At => {
  try {
    return atFrom(window.localStorage.getItem(KEY(id)));
  } catch {
    return { on: "found" };
  }
};
export const keepAt = (id: string, at: At | null): void => {
  try {
    if (at) window.localStorage.setItem(KEY(id), JSON.stringify(at));
    else window.localStorage.removeItem(KEY(id));
  } catch {
    /* a browser that keeps nothing starts at the first screen */
  }
};
/** The new tab a request opens in. Neither app promises this link: the request is copied too. */
export const askLink = (app: "claude" | "chatgpt", words: string): string => `${app === "claude" ? "https://claude.ai/new" : "https://chatgpt.com/"}?q=${encodeURIComponent(words)}`;
/** Their browser asks not to be tracked: Merlin's code sends nothing from it, so their own visits never show. */
export const quietBrowser = (): boolean => {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return n.globalPrivacyControl === true || n.doNotTrack === "1" || (window as { doNotTrack?: string }).doNotTrack === "1";
};

/** The companies to send their website to, from their own day: never one already written to, the ones that fit first, and none whose opens are used up today. */
export const SEND_SHOWN = 3;
export const sendPicks = (xs: readonly DayPick[]): DayPick[] => {
  const open = xs.filter((p) => p.state !== "moved" && p.can !== "capped");
  const fit = open.filter((p) => p.fits);
  return (fit.length ? fit : open).slice(0, SEND_SHOWN);
};
/** What a company with no name is, from what may be said of it: "Software company". Never its name. */
export const sendKind = (p: Pick<DayPick, "facts">): string => {
  const first = p.facts?.split(" · ")[0] ?? "";
  return first && !/\d|people/.test(first) ? `${first === "SaaS" ? "Software" : first} company` : "Locked company";
};
/** Under its name or kind: "Hiring a fractional CRO". */
export function sendWhy(p: Pick<DayPick, "head" | "why" | "facts" | "co">): string {
  const it = p.co.name ?? "This company";
  // Fitting is the heading over them all: the card says what is on file.
  if (/your ideal client/.test(p.head)) return (p.why ?? (p.co.name ? p.facts : p.facts?.split(" · ").slice(1).join(" · ")) ?? "").replace(/\.$/, "");
  const cut = p.head.startsWith(`${it} `) ? p.head.slice(it.length + 1).replace(/^is (?=\w+ing\b)/, "") : p.head;
  return (cut.charAt(0).toUpperCase() + cut.slice(1)).replace(/\.$/, "");
}
/** The colour of a kind of page, from its word ("Pricing page"). */
export const siteColor = (word: string): string => (PAGES.find((p) => word.startsWith(p.name)) ?? PAGES[3]).color;
export const pageShort = (word: string): string => word.replace(/ page$/, "");
