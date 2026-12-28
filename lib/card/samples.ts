/**
 * What the test key answers (lib/card/keys.ts): fixed, made up, and picked by the made-up email asked about. Nothing here
 * reads a member, a company or the state, so this file imports the card's shape and nothing else of Merlin's.
 *
 *   three@example.com     3 companies, the first with a logo
 *   two@example.com       2 companies, the first with a wide logo
 *   one@example.com       1 company, with no logo and no description
 *   zero@example.com      a member with no companies today
 *   longest@example.com   every text at its longest, and a white logo on a dark color
 *   limited@example.com   429, with Retry-After
 *   down@example.com      503, with Retry-After
 *   anyone else           not a member
 */
import { refreshAfter, type Card, type CardCompany, type CardLogo, type DescribedCompany, type OpenCompany } from "./types";

export const JOIN_PATH = "/founding";
const DARK = "#0F172B";

export type Sample = { status: 200; card: Card } | { status: 429 | 503; retryAfter: number };

export function sampleFor(email: string, base: string, nowMs: number): Sample {
  const who = /^([a-z]+)@example\.com$/.exec(email.trim().toLowerCase())?.[1] ?? "";
  if (who === "limited") return { status: 429, retryAfter: 30 };
  if (who === "down") return { status: 503, retryAfter: 60 };
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const url = (n: number) => `${base}/?sig=${day}&c=sample_${n}`;
  const pick = (n: number) => `${base}/?sig=${day}&pick=sample_${n}`;
  const logo = (file: string, background = "#FFFFFF"): CardLogo => ({ url: `${base}/card-samples/${file}.png`, background });
  const first: OpenCompany = {
    view: "open", url: url(1), logo: logo("square"), name: "Alderbrook Labs", description: "Makes scheduling software for clinics, from the first call to the bill.",
    facts: ["SaaS", "11 to 50 people", "$5M to $20M revenue", "United States"], signal: "No longer lists a Sales leader", connection: null,
  };
  const second: DescribedCompany = { view: "described", url: pick(2), logo: null, description: "A company in Freight & Trucking, based in Texas", detail: "51 to 200 people. Posted 3 full-time sales roles." };
  const third: DescribedCompany = { view: "described", url: pick(3), logo: null, description: "An Education company in Ontario", detail: "11 to 50 people. Lists no Sales leader on their team page." };
  const lists: Record<string, CardCompany[]> = {
    three: [first, second, third],
    two: [{ ...first, name: "Birchwell Software", logo: logo("wide") }, second],
    one: [{ ...first, name: "Coppervale Health", logo: null, description: null }],
    zero: [],
    longest: [
      { ...first, logo: logo("white", DARK), name: "Harborline Data, Records, Storage and Reporting Services Inc", description: "Keeps years of paper records in order for hospitals, clinics, laboratories and schools across all fifty states", facts: Array.from({ length: 4 }, () => "Records for entire hospitals"), signal: "Posted 3 full-time sales roles, and a first partnership role" },
      ...[second, third].map((c) => ({ ...c, description: "A company in Healthcare Providers & Health Systems, based in a region with the longest name anyone has on file", detail: "501 to 1,000 people. Posted 12 full-time customer success roles in the last three months." })),
    ],
  };
  const companies = Object.hasOwn(lists, who) ? lists[who] : null;
  if (!companies) return { status: 200, card: { version: 1, member: false, join_url: `${base}${JOIN_PATH}` } };
  return { status: 200, card: { version: 1, member: true, day, refresh_after: refreshAfter(nowMs), today_url: `${base}/?p=table&sig=${day}`, companies } };
}
