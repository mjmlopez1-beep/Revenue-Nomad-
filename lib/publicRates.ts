/**
 * The public rate pages' words and addresses (app/rates): pure, so the checks read them without a
 * server (scripts/test-grow.mts). Every number on those pages comes from lib/table.ts publicRates
 * (aggregates at or above PUBLIC_BENCH_MIN contributors, rounded); nothing here makes one up.
 */
import type { PublicBench } from "./tableTypes";
import { FUNCTIONS } from "./tableFields";

/** The functions a rate page can be for: every function on the table but "Other". */
export const RATE_PAGE_FUNCTIONS = FUNCTIONS.filter((f) => f !== "Other");

/** "Customer Success" -> "customer-success", "AI GTM" -> "ai-gtm". */
export const rateSlug = (fn: string) => fn.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** The function a page's address names, or null. */
export const fnOfSlug = (slug: string) => RATE_PAGE_FUNCTIONS.find((f) => rateSlug(f) === String(slug ?? "").toLowerCase()) ?? null;
/** The page's address. */
export const ratePath = (fn: string) => `/rates/${rateSlug(fn)}`;

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const fmt = (n: number) => n.toLocaleString("en-US");
/** "December 2026". */
export const monthOf = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** What a fractional in the function is usually called, as the landing page says it ("CMO", "sales leader"). */
const NOUN: Record<string, string> = {
  Sales: "sales leader",
  Marketing: "CMO",
  RevOps: "RevOps lead",
  "Customer Success": "customer success leader",
  Partnerships: "partnerships lead",
  Growth: "growth lead",
  "Product Marketing": "product marketing lead",
  Enablement: "enablement lead",
  "AI GTM": "AI GTM lead",
  Technology: "CTO",
  Finance: "CFO",
  Operations: "COO",
  People: "people leader",
  Product: "product leader",
  Legal: "general counsel",
  Executive: "executive",
};
export const rateNoun = (fn: string) => NOUN[fn] ?? `${fn} lead`;
/** The page's heading: "What a fractional CMO charges". */
export const rateTitle = (fn: string) => `What a fractional ${rateNoun(fn)} charges`;
/** The figure in a sentence, from the server's numbers only. */
export function rateLines(b: PublicBench): string[] {
  const lines = [`Half charge ${usd(b.median)} a month or more.`];
  if (b.p75 > b.p25) lines.push(`The middle half charge ${usd(b.p25)} to ${usd(b.p75)} a month.`);
  if (b.hourly) lines.push(`By the hour, half charge ${usd(b.hourly.median)} or more.`);
  lines.push(`Based on ${fmt(b.n)} fractionals, ${monthOf(b.at)}.`);
  return lines;
}
/** The search result's description. */
export const rateDescription = (b: PublicBench) =>
  `Fractional ${rateNoun(b.function)} rates from ${fmt(b.n)} fractionals on Merlin: half charge ${usd(b.median)} a month or more${b.p75 > b.p25 ? `, the middle half ${usd(b.p25)} to ${usd(b.p75)}` : ""}.`;
/** The rule the pages say once: no figure below the floor, never whose. */
export const floorLine = (min: number) => `Merlin shows a range only once ${fmt(min)} fractionals in a function have shared a rate, and never whose rate it is.`;
