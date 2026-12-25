/**
 * The next Privacy Policy, 1.10: companies that look at fractionals (lib/visitors, RN_VISITORS). A DRAFT until it is released.
 *
 * To release it, the owner's word first, then one place: POLICY in core.ts, its version to VISITORS_SINCE and its start date to that
 * day. The part, the services and the line under "Changes" then show on /privacy and /data by themselves (visitorsInPolicy).
 * Before that, settle there who the page says 1.9 still covers: today it knows only the current version and 1.7.
 * Until it is out, RN_VISITORS=1 turns nothing on. It also stays unset until revenuenomad.com's own policy has its paragraph.
 *
 * Every sentence is what the code does: scripts/test-visitors.mts holds the numbers to it, and the words that promise.
 */
import { POLICY, atLeast } from "./core";
import { POOL_DAYS, POOL_PEOPLE, SHOWN_MAX, VISITORS_KEEP_DAYS } from "../visitors/core";

export const VISITORS_SINCE = "1.10";
export const visitorsInPolicy = (version: string = POLICY.version): boolean => atLeast(version, VISITORS_SINCE);
/** It is released and its day has come: until then RN_VISITORS turns nothing on (lib/visitors/env.ts). */
export const visitorsInForce = (p: { version: string; starts: string } = POLICY, today = new Date().toISOString().slice(0, 10)): boolean => visitorsInPolicy(p.version) && p.starts <= today;

export const VISITORS_PART = {
  title: "Companies that look at fractionals",
  intro: "Merlin tells a fractional which companies looked at their Revenue Nomad profile, or at their own website once they add Merlin's line to it. It names a company, and never tries to name the person who visited.",
  lines: [
    "What Merlin gets: the visitor's internet address, their browser's name and time zone, which profile or what kind of page it was (home, pricing, about or other), and the day.",
    "What happens to the internet address: Merlin uses it to find whose network it is, and does not keep it. For that it goes to Firecrawl and the lookup sources Firecrawl uses, with nothing else about the visit. They are also asked what kind of network it belongs to, by that network's public number. If the address has a name of its own, Merlin checks that name in the internet's public directory of names. So that it doesn't ask twice, Merlin's memory holds a scrambled form of the address for up to 30 days. That form is never saved.",
    "Who is left out: a browser that sends Do Not Track or Global Privacy Control, a browser whose time zone is outside the United States, and robots. Merlin asks nobody about them.",
    "Which companies are named: only one that its own network, its own address or two sources point to. Merlin leaves out what it finds to be a home or phone network, a school, government, a hotel, guest wifi, a shared office, a VPN or a web filter. When it isn't sure, it names nobody.",
    `What Merlin keeps: for each day, the company, the place it looked at and the kind of page. Which members were shown it. Both are deleted after ${VISITORS_KEEP_DAYS} days. A company you say is wrong is kept until you close your account, so it stays hidden.`,
    `Who sees it: the fractional whose place it was. Once a company has looked at ${POOL_PEOPLE} or more fractionals in one function in ${POOL_DAYS} days, others in that function may be told that it did, never at whom. One company is shown to ${SHOWN_MAX} members at most. Merlin's owner sees which companies were named, to check the names, and never whose page they read.`,
    "Your own clients: a company you work with shows to you alone, as your client. While you hold a seat there, others in your function are not told that it looked.",
    "Your choice: turn a place off in Crystal Ball, under Who's looking, and Merlin stops there at once. Closing your account deletes your places and every day a company looked at them.",
  ],
  cookies: "Merlin sets no cookie and saves nothing in the visitor's browser. The script that reports a page view is a file Merlin serves, so every browser that opens the page asks Merlin for it.",
} as const;

export const VISITORS_SERVICES = [
  {
    who: "Firecrawl, and the lookup sources it uses (IPinfo and MoltSets)",
    gets: "The internet address of someone who looked at a fractional's profile or website, and the public number of its network, to find which company's network it is. Nothing else about the visit, and nothing about you.",
    why: "Telling a fractional which companies looked at them.",
  },
] as const;

export const VISITORS_CHANGE = `Companies that look at fractionals. Merlin tells you which companies looked at your Revenue Nomad profile or your website, and uses Firecrawl to find them. Others in your function may be told that a company looked at ${POOL_PEOPLE} or more of you, never at whom.`;
