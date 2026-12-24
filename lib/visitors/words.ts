/** The words for a company that looked at a member, the same on the screen (app/post/ui3/Looking.tsx) and in Slack (tick.ts). Pure. */
import { firstOf } from "../partners";
import type { CompanyRecord } from "../company/record";
import type { OwnRow, PageKind } from "./core";

type Row = Pick<OwnRow, "days" | "dayCount" | "latest" | "back">;

const PAGE_WORDS: Record<PageKind, string> = { profile: "Your Revenue Nomad profile", home: "Home page", pricing: "Pricing page", about: "About page", other: "Another page" };
/** The page that says the most, first. */
const ORDER: readonly PageKind[] = ["pricing", "about", "home", "other", "profile"];

/** "2026-12-24" as the member reads it: Today, Yesterday, else the weekday (these are never older than a week). */
export function dayWord(day: string, today: string): string {
  const back = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
  return back <= 0 ? "Today" : back === 1 ? "Yesterday" : new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(Date.parse(day));
}
export const readPricing = (r: Pick<Row, "days">): boolean => r.days.some((d) => d.pages.includes("pricing"));

/** "Fernhill Data came back and read your pricing." */
export function lookedWords(name: string, r: Row): string {
  const pricing = readPricing(r);
  return r.back ? `${name} came back${pricing ? " and read your pricing" : " to look at you"}.` : `${name} ${pricing ? "read your pricing" : "looked at you"}.`;
}
/** "Your website, 3 days this week" */
export function whereWords(r: Row): string {
  const pages = new Set(r.days.flatMap((d) => d.pages));
  const profile = pages.delete("profile");
  const where = profile ? (pages.size ? "Your website and profile" : "Your Revenue Nomad profile") : "Your website";
  return r.dayCount > 1 ? `${where}, ${r.dayCount} days this week` : where;
}
/** The visits, the newest day first. `hot`: pricing. */
export const trailOf = (r: Row, today: string): { page: string; day: string; hot: boolean }[] =>
  r.days.flatMap((d) => ORDER.filter((k) => d.pages.includes(k)).map((k) => ({ page: PAGE_WORDS[k], day: dayWord(d.day, today), hot: k === "pricing" })));

const NTH = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh"];
/** Slack's one line: "Third day this week.", or that it is their first. */
export const nthDay = (r: Row): string => !r.back ? "First visit." : `${NTH[r.dayCount] ?? `${r.dayCount} days`} day this week.`;
/** "3 companies looked at you this week." */
export const countWords = (n: number, at: string): string => `${n.toLocaleString("en-US")} ${n === 1 ? "company" : "companies"} looked at ${at} this week.`;

/** Who the member can reach there, from the company's one record: the tag on its card. Null: nobody they know or can be introduced by. */
export function wayTag(rec: Pick<CompanyRecord, "wayIn"> | null | undefined): string | null {
  const w = rec?.wayIn;
  if (!w) return null;
  const end = w.nodes[w.nodes.length - 1];
  if (w.kind === "know" && end?.role === "decides") return `You know ${firstOf(end.label)}`;
  return w.kind === "intro" && / can introduce you\.$/.test(w.head) ? `${firstOf(w.nodes[1].label)} can introduce you` : null;
}
