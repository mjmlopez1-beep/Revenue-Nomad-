/**
 * What Privacy 1.10 adds: companies that look at fractionals (lib/visitors, RN_VISITORS). Released Dec 28, 2026, from POLICY in core.ts.
 *
 * It is for everyone, once their own Revenue Nomad profile is linked to Merlin, whichever version they joined with: nobody is asked, and
 * nothing else a member agreed to moves. The part, the services and the line under "Changes" are on /privacy and /data (visitorsInPolicy).
 * RN_VISITORS=1 turns nothing on under an earlier version.
 *
 * Every sentence is what the code does: scripts/test-visitors.mts holds the numbers to it, and the words that promise.
 */
import { POLICY, atLeast } from "./core";
import { pacificAsked, COUNTS_KEEP_DAYS, FACTS_FLOOR, FN_SETTLE_DAYS, POOL_DAYS, POOL_FLOOR, POOL_PEOPLE, SHOWN_MAX, VISITORS_KEEP_DAYS } from "../visitors/core";

export const VISITORS_SINCE = "1.10";
export const visitorsInPolicy = (version: string = POLICY.version): boolean => atLeast(version, VISITORS_SINCE);
/** A version that names it is released: until then RN_VISITORS turns nothing on (lib/visitors/env.ts). It has been since 1.10, so a later version changes nothing here, not even on the evening before its own release day. */
export const visitorsInForce = (p: { version: string; released: string } = POLICY, today = new Date().toISOString().slice(0, 10)): boolean => visitorsInPolicy(p.version) && (p.version !== VISITORS_SINCE || p.released <= today);

/** Who is never looked up, as RN_VISITORS_PACIFIC has it (lib/visitors/core.ts pacificAsked): the sentence changes with the setting. */
export const leftOutLine = (pacific = pacificAsked(), visits = false): string =>
  `Who is left out: a browser that sends Do Not Track or Global Privacy Control, a browser whose time zone is outside the United States${pacific ? "" : " or is Pacific Time, California's"}, and robots. Merlin asks nobody about them.${visits ? ` ${NOT_COUNTED}` : ""}`;
/** The owner's sentences since 1.16 (Dec 30, 2026), so the older ones fit the three on a member's own website (uses.ts VISITS_116). 1.15 and before keep theirs. */
const NOT_COUNTED = "Visits to a fractional's pages from a browser that asks not to be tracked are not shown or counted.";
const GETS = "What Merlin gets: the visitor's internet address, their browser's name and time zone, which profile or what kind of page it was (home, pricing, about or other), and the day and time.";
const KEEPS = `What Merlin keeps of a visit: the day, the company when it can tell, the place it looked at and the kind of page, for ${VISITORS_KEEP_DAYS} days.`;
const VISITED = "If you visited a fractional's website: turn on Do Not Track or Global Privacy Control in your browser, and Merlin looks nothing up. Merlin saves that a visit happened, which company it came from when it can tell, and nothing that says who you are.";
/** As "Changes to this policy" says them again. */
export const FITTED_116 = [GETS, NOT_COUNTED, KEEPS, VISITED] as const;

/**
 * Members may add their own website (lib/visitors/env.ts visitorSitesOn, read here from the setting alone): the words below that are only true
 * then show with it, so words and feature go live together. Off, the part is as it was published.
 */
export const sitesSaid = (env: Record<string, string | undefined> = process.env): boolean => env.RN_VISITORS === "1" && env.RN_VISITORS_SITES === "1";
/** The day those words were written, shown as "Updated" beside the effective date. Nobody is asked again: a website starts only with the member who adds it. */
export const SITES_UPDATED = "2026-12-28";
/** What starts the part for a member, in a sentence. */
export const visitorsWhen = (sites = sitesSaid()): string => `once your Revenue Nomad profile is linked to Merlin${sites ? " or you add your own website" : ""}`;
/** Read again beside a member's public pages (uses.ts READING). */
export const HOST_LOGS = "Railway, which runs Merlin's server, keeps its own log of requests to it, and that log holds internet addresses.";
const CALIFORNIA = "Merlin learns that any other address is in California only from its first lookup, at Firecrawl and IPinfo. It never sends that address to another lookup source.";
/** Only while members may add their own website. */
const SITE_LINES = [
  "Your own website: add only one that is yours, and put the words Merlin gives you on its privacy page. When a company on Merlin has that website, Merlin may ask you whether it is your own firm. Merlin keeps your yes and its day until you take the website off. The website of your client or a company in your pipeline can't be added.",
  "If you visited a fractional's website: turn on Do Not Track or Global Privacy Control in your browser, and Merlin looks nothing up. Merlin saves which company visited, when it can tell, and nothing that says who you are.",
];

/** Since 1.17: how a member's own visits stay out of their numbers (store.ts noteOwn, siteFor.ts OWN_SINCE). */
export const OWN_117 = "Merlin keeps a scrambled form of your network in memory until the day ends, so your own visits don't count.";

/** Read as the page is served. `pages`: since 1.14, which tells of a member's public pages too, so two things said here before are not. `visits`: since 1.16. `named`: since 1.17, the page is called Visitors. */
export const visitorsPart = (pacific = pacificAsked(), sites = sitesSaid(), pages = false, visits = false, named = false) => ({
  title: "Companies that look at fractionals",
  intro: `Merlin tells a fractional which companies looked at their Revenue Nomad profile, or at their own website once they add Merlin's line to it. It names a company${pages ? "" : ", and never tries to name the person who visited"}.`,
  lines: [
    visits ? GETS : "What Merlin gets: the visitor's internet address, their browser's name and time zone, which profile or what kind of page it was (home, pricing, about or other), and the day.",
    "What happens to the internet address: Merlin uses it to find whose network it is, and does not keep it. For that it goes to Firecrawl and the lookup sources Firecrawl uses, with nothing else about the visit. They are also asked what kind of network it belongs to, by that network's public number. If the address has a name of its own, Merlin checks that name in the internet's public directory of names. So that it doesn't ask twice, Merlin's memory holds a scrambled form of the address for up to 30 days. That form is never saved." + (sites ? ` ${HOST_LOGS}` : ""),
    leftOutLine(pacific, visits) + (sites && !pacific ? ` ${CALIFORNIA}` : ""),
    ...(sites ? (visits ? [SITE_LINES[0], VISITED] : SITE_LINES) : []),
    "Which companies are named: only one that its own network, its own address or two sources point to. Merlin leaves out what it finds to be a home or phone network, a school, government, a hotel, guest wifi, a shared office, a VPN or a web filter. When it isn't sure, it names nobody.",
    `${visits ? KEEPS : `What Merlin keeps of a visit: the day, the company, the place it looked at and the kind of page, for ${VISITORS_KEEP_DAYS} days.`} For each of your places, the day it was last heard from${pages ? "" : ", never the time"}. The names of the companies go ${VISITORS_KEEP_DAYS} days after their last visit. If Merlin's owner marked a name right or wrong, that word stays with a scrambled form of the name, so the same name is treated the same way if it comes back.`,
    `What Merlin keeps about you: which companies you were shown, until ${VISITORS_KEEP_DAYS} days after each was last shown to you, and those shown by name on a paid plan with the month each counts in. How many paid lookups the visits to your places used in a month, for ${VISITORS_KEEP_DAYS} days after that month begins. The day you first acted on one, by adding it to your pipeline or writing to it, never which one, for ${COUNTS_KEEP_DAYS} days. The function you go by here: a new one counts after ${FN_SETTLE_DAYS} days. A company you say is wrong, until you take that back or close your account, so it stays hidden.`,
    ...(named ? [OWN_117] : []),
    `Who sees it: the fractional whose place it was. The company's name shows on a paid plan, or when they already have that company open on Merlin. Without it Merlin says only what kind of company it is, in words that fit ${FACTS_FLOOR} companies on Merlin or more. Others are told only that a company looked at ${POOL_PEOPLE} or more other fractionals in ${POOL_DAYS} days, never at whom: those in the same function, once ${POOL_FLOOR} or more others in it have a place here. With fewer, it is said of fractionals in every function together, once ${POOL_FLOOR} or more others have one. At most ${SHOWN_MAX} members are told that of one company. Merlin's owner sees which companies were named, to check the names, and never whose page they read.`,
    `The list others are told from: once a day Merlin saves the company, the function or "all of them", the functions a member works there in, and the day it goes, ${POOL_DAYS} days after the visit at the latest. No member is in it, so it stays until that day whoever turns a place off or closes their account.`,
    `Merlin's own public pages: Merlin also looks up which company visits its own public pages, such as the home page, the rates and this policy. Only Merlin's owner sees that. The same rules hold and the same visitors are left out: a browser that asks not to be tracked is counted, and nothing about it is kept. A member who is signed in is never looked up there, and nor is anyone who opens a personal link, such as an invite, a proposal or a case study. Merlin keeps the day, the company and the kind of page for ${VISITORS_KEEP_DAYS} days, and counts of all visits together for ${COUNTS_KEEP_DAYS} days.`,
    "Your own clients: a company you work with shows to you as your client. From the day after you add a seat there, others in your function are not told that it looked at other fractionals.",
    `Your choice: turn a place off in Crystal Ball, under ${named ? "Visitors" : "Who's looking"}, and Merlin stops there at once. Take a website off there, and its visits go with it. Closing your account deletes your places, every day a company looked at them, and what you were shown. A profile you had turned off stays noted as off for the 30 days in which your account can come back. If you were one of the ${SHOWN_MAX}, that somebody was stays, with no name.`,
  ],
  cookies: "Merlin sets no cookie and saves nothing in the visitor's browser. " +
    (sites
      ? "The script that reports a page view is a file Merlin serves. Merlin's usual line does not ask for it in a browser that sends Do Not Track or Global Privacy Control. The plain line, for websites that block scripts written in their pages, cannot check first, so there every browser asks for it."
      : "The script that reports a page view is a file Merlin serves, so every browser that opens the page asks Merlin for it.") +
    " On Merlin's own pages it is part of the page.",
});

/** Who is told what, on /privacy and /data. */
export const visitorsServices = (sites = sitesSaid(), pages = false) => VISITORS_SERVICES.map((x) => ({ ...x, ...(pages ? { gets: `${x.gets} The same for someone who reads a member's public case studies, once Merlin says who reads them.` } : {}), ...(sites ? { when: "Only for visits to a profile a member linked, a website a member added, and Merlin's own public pages. Never for a browser that sends Do Not Track or Global Privacy Control." } : {}) }));
const VISITORS_SERVICES = [
  {
    who: "Firecrawl, and the lookup sources it uses (IPinfo and MoltSets)",
    gets: "The internet address of someone who looked at a fractional's profile or website, or at Merlin's own public pages, and the public number of its network, to find which company's network it is. Nothing else about the visit, and nothing about you.",
    why: "Telling a fractional which companies looked at them, and Merlin's owner which companies visit Merlin.",
  },
] as const;

/** What 1.17 changed, said once under "Changes" on the policy and on the Terms. */
export const NAMED_117 = "The page that shows which companies looked at you is now called Visitors, not Who's looking.";

export const visitorsChange = (sites = sitesSaid()) => `Companies that look at fractionals. Once your Revenue Nomad profile is linked to Merlin${sites ? " or you add your own website" : ""}, it tells you which companies looked at that profile or your website, and uses Firecrawl to find them. Others may be told that a company looked at ${POOL_PEOPLE} or more fractionals, never at whom. Merlin also looks up which company visits its own public pages, and only Merlin's owner sees that.`;
