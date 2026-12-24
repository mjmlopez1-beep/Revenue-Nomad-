/**
 * The next Privacy Policy, 1.10: companies that look at fractionals (lib/visitors, RN_VISITORS). A DRAFT until it is released.
 *
 * To release it, the owner's word first, then one place: POLICY in core.ts, its version to VISITORS_SINCE and its start date to that
 * day. The part, the two services and the line under "Changes" then show on /privacy and /data by themselves (visitorsInPolicy).
 * Before that, settle there who the page says 1.9 still covers: today it knows only the current version and 1.7.
 * RN_VISITORS stays off until this is out and revenuenomad.com's own policy has its paragraph.
 *
 * Every sentence is what the code does: scripts/test-visitors.mts holds the numbers to it.
 */
import { POLICY, atLeast } from "./core";
import { POOL_DAYS, POOL_PEOPLE, VISITORS_KEEP_DAYS } from "../visitors/core";

export const VISITORS_SINCE = "1.10";
export const visitorsInPolicy = (version: string = POLICY.version): boolean => atLeast(version, VISITORS_SINCE);

export const VISITORS_PART = {
  title: "Companies that look at fractionals",
  intro: "Merlin tells a fractional which companies looked at their Revenue Nomad profile, or at their own website once they add Merlin's line to it. It names a company, and never tries to name the person who visited.",
  lines: [
    "What Merlin gets: the visitor's internet address, their browser's name and time zone, which profile or what kind of page it was (home, pricing, about or other), and the day.",
    "What happens to the internet address: Merlin uses it once, to find whose network it is, and does not keep it. For that it goes to Firecrawl and the lookup sources Firecrawl uses, with nothing else about the visit. So that it doesn't ask twice, Merlin's memory holds a scrambled form of it for up to 30 days. That form is never saved.",
    "Who is left out: a browser that sends Do Not Track or Global Privacy Control, a browser whose time zone is outside the United States, and robots. Merlin sends nothing about them to anyone. Home and phone networks, universities and government are never shown.",
    `What Merlin keeps: for each day, the company, the place it looked at, the kind of page and how many times. It is deleted after ${VISITORS_KEEP_DAYS} days.`,
    `Who sees it: the fractional whose place it was. Other members see only that a company looked at ${POOL_PEOPLE} or more fractionals in one function in ${POOL_DAYS} days, never which ones.`,
    "Your choice: turn a place off in Crystal Ball, under Who's looking, and Merlin stops there at once.",
  ],
  cookies: "Merlin sets no cookie and saves nothing in the visitor's browser.",
} as const;

export const VISITORS_SERVICES = [
  {
    who: "Firecrawl, and the lookup sources it uses (IPinfo and MoltSets)",
    gets: "The internet address of someone who looked at a fractional's profile or website, to find which company's network it is. Nothing else about the visit, and nothing about you.",
    why: "Telling a fractional which companies looked at them.",
  },
] as const;

export const VISITORS_CHANGE = "Companies that look at fractionals. Merlin tells you which companies looked at your Revenue Nomad profile or your website, and uses Firecrawl to find them.";
