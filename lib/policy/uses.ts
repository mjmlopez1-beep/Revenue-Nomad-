/**
 * What the Privacy Policy says of each use of personal data (1.11, owner, Dec 28, 2026; case studies, Find who I know, Pipeline and
 * Money as 1.12 says them, owner, Dec 29, 2026). Every line was read against the code first. /privacy (app/privacy) and /data (app/data) print these same
 * sentences, so the two never disagree.
 *
 * A use that sits behind a switch has its words behind that same switch (`said`), so a page never says that something happens
 * today while it is off, and never leaves it out once it is on. Words for a use that is built but not on live yet wait here too.
 * What 1.12 and since added is the other way round: it is said before its switch is on (RN_CASES, RN_FINDWHO, RN_PIPE2, Money by Claude or
 * ChatGPT, RN_GDRIVE, a member's public pages), so it stands whatever is on, with CASES_WHEN, MONEY_WHEN, DEAL_WHEN, DRIVE_WHEN and each
 * part of PAGES_114 saying what still has to start.
 * It reads switches alone, never the state: a check can print the words for any set of them.
 */
import { cardLive } from "../card/keys";
import { openaiUnlock } from "../mcp/apps";
import { partOn } from "../facts/types";
import { sells2Any } from "../sells2/config";
import { SELLS2_SAYS } from "../sells2/start";
import { HOST_LOGS } from "./visitors";
type Env = Record<string, string | undefined>;
const on = (v: string | undefined): boolean => /^(1|on|true|yes)$/i.test((v ?? "").trim());

/** The switches these words follow, each as the code that acts on it reads it. */
export function said(env: Env = process.env) {
  const cases = on(env.RN_PULSE_CASE);
  const wins = cases && on(env.RN_PULSE_WINS);
  const pulse = wins && on(env.RN_PULSE);
  return {
    /** Workflows that start when a call ends (lib/calls/index.ts callTriggersOn needs these two and a recorder). */
    calls: on(env.RN_CALL_TRIGGERS) && on(env.RN_WORKFLOWS),
    fathom: env.RN_FATHOM === "1",
    /** Who's looking, version 2: the best person to contact, private links beside visits. */
    look2: env.RN_VISITORS === "1" && env.RN_LOOK2 === "1",
    visitors: env.RN_VISITORS === "1",
    /** Proposals from a call in one tap, and templates learned from a past proposal (lib/proposals/flag.ts); then rebuilt (p3/flag.ts). */
    proposals2: on(env.RN_PROPOSALS2),
    proposals3: /^(1|on|true|yes|optin)$/i.test((env.RN_PROPOSALS3 ?? "").trim()),
    /** The look of a client's website on a proposal (lib/proposals/p3/brand.ts), and Firecrawl's second look at it. */
    brand: !!env.RN_PROPOSALS3 && env.RN_PROPOSALS3 !== "0" && env.RN_BRAND_LOOKUP !== "off",
    brandPaid: !!env.RN_PROPOSALS3 && env.RN_PROPOSALS3 !== "0" && env.RN_BRAND_LOOKUP !== "off" && on(env.RN_P3_BRAND),
    /** The new Evidence Bank, not on live yet: case studies from a Revenue Nomad page, the record of wins, the weekly update. */
    cases,
    wins,
    pulse,
    pulseAuto: pulse && on(env.RN_PULSE_AUTO),
    /** Revenue Nomad's card, only once a live key is set: the test key's answers are made up and look nobody up (lib/card/keys.ts). */
    card: cardLive(env),
    /** Companies' own pages, read by Anthropic (lib/sells2/start.ts has the words). */
    sells2: sells2Any(env),
    /** What a company's own pages are read for (lib/facts/types.ts). */
    place: partOn("place", env),
    size: partOn("size", env),
  };
}
export type Said = ReturnType<typeof said>;

/* ---------- people who are not members ---------- */

export const PEOPLE = {
  title: "People who are not members",
  /** lib/starter, lib/ownsites, and what members add. */
  what: "Merlin holds work facts about people at companies: a name, a title, a public profile link and, for some, a work email or phone. They come from members, from company websites, from public professional profiles and from lookup services.",
  /** lib/starter/provider.ts, lib/starter/again.ts. */
  lookup:
    "Work emails: to find one, Merlin sends a person's full name with their company's website, or the link to their public profile, to Firecrawl and the lookup services it uses. It may also search the web for that name. Merlin keeps an address only when the service says it is a real work address.",
  own: "Merlin can also read the email address a fractional publishes on their own business website, for people in the United States only, to invite them to join Merlin or claim their seats, and to show members.",
  sees: "Who sees it: members. A person's work email or phone opens only for a member who spends credits on it. Members earn credits, and can buy them.",
  /** lib/clay/rules.ts neverWhy, lib/california.ts. */
  never:
    "Merlin never looks up an email for someone it knows is in California or outside the United States, or who asked to be removed. Someone whose own place on file is California shows to no member, except to a member who typed them in. Merlin does not know everyone's place.",
  /** lib/table.ts nameOffIn. */
  off: "Your name, email or phone is on Merlin and you want it off? Use Remove my name. You need no account. It takes them off every company's record there and they stay off. Drafts of a note to you that nobody has approved are deleted. What a member typed in their own notes or pipeline stays with that member until they delete it. A note they sent you leaves a record of your address and the day for 90 days.",
  ask: "You can also write to us to ask what Merlin has about you, or to correct it.",
} as const;

/** What we never do, in place of a bare "We never sell personal data": credits, which can be bought, open a work email. */
/** The owner's words. An edit here is the only one for the app; docs/agent-directory-listing.md quotes the second (scripts/test-legal.mts compares them). */
export const NEVER_SELL = [
  "We never sell what is private to you: your contacts, calendar, pipeline, notes, clients, prices, calls, messages or files.",
  "We never sell a list of people. A member opens the work email or phone of people they pick, with credits.",
] as const;
export const NEVER_READ = "In your Google account, we never read the text or subject of an email, or a meeting's title, description or location.";

/* ---------- members ---------- */

/** lib/practiceEmail.ts, and the purge (lib/table.ts practiceEmailBack). */
export const OWN_EMAIL =
  "The email you join with. If it is at your own firm's website, and Merlin already had an email for you on a seat that is yours, yours takes its place there. Members can open it with credits, as they could the old one. When your account's data is deleted, yours comes off and the old one is back.";

/** lib/rnlink: what the lookup keeps. 1.10 said Merlin does not take the availability; it does (lib/rnlink/index.ts, kept for them alone). */
export const RN_LOOKUP =
  "Your Revenue Nomad profile. During set-up, and when you visit later, Merlin looks for your Revenue Nomad profile with the email you sign in with. The lookup happens before you tap anything, and sends only that email address, to Revenue Nomad's own service. The address of a Google account you connect is never sent to Revenue Nomad. When there is a profile, Merlin keeps a copy of what it uses from the answer, even before you use it: your past clients with your role and dates there, your function, your one line, your industries, your hourly rate, your availability, your badge and score, how many reviews you have, and the link to your profile page. If you build case studies from the profile, Merlin also keeps a scrambled mark for each client and job it read, so a case study you removed does not come back. The marks stay when the copy is deleted. The number of reviews and the marks start once Evidence Bank has Build from my profile. Once Revenue Nomad turns on Use my profile, the copy also holds your results at each client and your ideal client. When there is none, Merlin keeps that answer. It asks again when you visit, at most about once a week unless you ask sooner. When it finds your profile again, the new copy replaces the old one. In this lookup Merlin does not take your name, location, photo or the words of your reviews. If you add nothing from it, Merlin deletes the copy 30 days after the last lookup. If you do, the copy stays until your account's data is deleted.";

/* ---------- a member's public pages ---------- */

/**
 * Privacy 1.14, in the owner's sentences (Dec 29, 2026), word for word: scripts/test-legal.mts holds them. Each part is said before its
 * switch is on, with when it starts, as Drive's was. The four marked "put right" say what the code does where the first sentence did not.
 */
export const PUBLIC = {
  title: "When you publish a case study",
  hidden: "When you hide a client, Merlin leaves the client's name out of the page, its address, its picture and its PDF.",
} as const;
/** RN_CASE_PAGES. */
export const PUBLIC_PAGES: readonly string[] = [
  "A case study becomes public only when you press Publish.",
  "Anyone can read a public case study.",
  "Search engines can list a public case study.",
  // Put right: the page has the title, the logo, the website and the Talk button too (lib/proof/html.ts).
  "A public case study shows your name, title, photo, company, logo and website, and what you wrote.",
  PUBLIC.hidden,
  // Put right: Merlin serves the member's own address too (lib/proof/domains.ts).
  "Unpublish takes the page down at once, at your own web address too.",
  "Search engines and other websites can keep a copy for a while after you unpublish.",
  "Merlin keeps your company name, logo, website and colors to use on your case studies.",
  // Put right: at once. What else goes after 30 days is in LEADS and WEBSITE.
  "Closing your account takes down your public pages at once.",
  "Anyone can report a public page to us.",
  "Merlin keeps the reason and the date of a report.",
  "Your Proof page shows the case studies you publish.",
  "Your Proof page shows your Revenue Nomad reviews only when you turn them on.",
];
/** RN_PROOF_DOMAINS. */
export const OWN_ADDRESS: readonly string[] = [
  // Put right: Cloudflare holds it, and is in front of it (lib/proof/front.ts).
  "Merlin keeps the web address you connect for your Proof page, and Cloudflare holds it for Merlin.",
  "Merlin checks the records of that address every day.",
];
/** RN_PROOF_TRACK with RN_LOOK_HOME: lib/proof/seen.ts, lib/visitors/proofVisits.ts. */
export const READING = {
  title: "When someone reads your public pages",
  lines: [
    "When Merlin can name a reader's company, it records the day, the case study and how long they read.",
    "Merlin records when that company opens the Talk form or downloads the PDF.",
    "Merlin deletes those records after 60 days.",
    "Merlin counts your visits by day and keeps the counts for 60 days.",
    "Merlin does not record your public pages for a browser that asks not to be tracked.",
    "Merlin uses the reader's internet address to find the company, count visits and stop spam.",
    "Merlin does not keep that address.",
    "You see a person only when they send the form or open a link you made for them.",
  ],
  /** The words the part on companies that look has had since 1.10, for the same address. */
  address: `To find the company, the address goes to Firecrawl and the lookup sources Firecrawl uses, with nothing else about the visit. ${HOST_LOGS}`,
} as const;
/** RN_PROOF_LEADS: lib/proof/leads.ts, lib/visitors/tell.ts. */
export const LEADS = {
  title: "When someone writes to you from your public pages",
  lines: [
    "The Talk form gives you the sender's name, email, message and what they read in that visit.",
    "Merlin adds the sender's company from their email address, and their job title when you can see that company in Merlin.",
    "If the sender's company is new to Merlin, its name and website are added for every member to see.",
    "A message adds a deal to your Pipeline with the sender's name.",
    "Merlin tells you about new leads by email, and in Slack if you connect it.",
    "Merlin keeps a lead until you delete it, or until 30 days after you close your account.",
    "The sender's name stays on the deal it made.",
    "A sender can ask us to delete what they sent.",
    "Merlin keeps your Slack ID to mention you.",
    "What a sender read stays with their message.",
  ],
} as const;
/** RN_SITE_CONNECT: lib/site. */
export const WEBSITE = {
  title: "When you connect your website builder",
  lines: [
    "When you connect your website builder, Merlin gets access to that website. The key is stored encrypted, never shown, and deleted when you disconnect or close your account.",
    "With that access Merlin adds a Case studies link and its visitor code, and changes your live website only when you press the button.",
    "When you disconnect Webflow, WordPress or Wix, Merlin takes off what it added. On Lovable you ask for that first, and then publish.",
    "For your Proof page, Merlin reads the logo, colors and menu links on your own website, and checks that website for a link to the page.",
  ],
} as const;
/** The same switch: a builder Merlin can't connect yet (lib/site/built.ts). */
export const BUILDERS = {
  title: "When Merlin can't connect your website builder yet",
  lines: [
    "Merlin keeps your website's address, the builder you name and whether you want an alert. Revenue Nomad sees how many members use each builder and how many want an alert.",
    "If you ask for an alert, Merlin tells you once, in Merlin and by email, when it can connect your builder.",
  ],
} as const;
/** When each starts. Not the owner's words, in the style of DRIVE_WHEN. */
export const PUBLIC_WHEN = "This starts once public case study pages are on Merlin.";
export const ADDRESS_WHEN = "This starts once your Proof page can have a web address of your own.";
export const READING_WHEN = "This starts once Merlin shows you who reads your public pages.";
export const LEADS_WHEN = "This starts once your public pages have a Talk form.";
export const WEBSITE_WHEN = "This starts once you can connect your website builder to Merlin.";
export const BUILDERS_WHEN = "This starts once Merlin asks which builder you use.";
/** Every part, in the order both pages print them. */
export const PAGES_114: readonly { id: string; title: string; when: string; lines: readonly string[] }[] = [
  { id: "public", title: PUBLIC.title, when: PUBLIC_WHEN, lines: [...PUBLIC_PAGES, `${OWN_ADDRESS.join(" ")} ${ADDRESS_WHEN}`] },
  { id: "reading", title: READING.title, when: READING_WHEN, lines: [...READING.lines, READING.address] },
  { id: "leads", title: LEADS.title, when: LEADS_WHEN, lines: LEADS.lines },
  { id: "website", title: WEBSITE.title, when: WEBSITE_WHEN, lines: WEBSITE.lines },
  { id: "builders", title: BUILDERS.title, when: BUILDERS_WHEN, lines: BUILDERS.lines },
];
/** What the services below get because of them, beside what each gets already. */
export const PAGES_GET = {
  resend: ` A new lead's name, email, company and message, with what they read. ${LEADS_WHEN}`,
  slack: ` A new lead's name, company and message, with what they read. ${LEADS_WHEN}`,
  rows: [
    { who: "Cloudflare", gets: `Only if you connect a web address of your own for your Proof page: that address, and the requests of the people who open it, with their internet addresses. ${ADDRESS_WHEN}`, why: "Showing your Proof page at your own web address." },
    { who: "Webflow, WordPress, Wix or Lovable", gets: `Only if you connect yours: the Case studies link and Merlin's visitor code. ${WEBSITE_WHEN}`, why: "Putting Case studies in the menu of your own website." },
  ],
} as const;

export const EVIDENCE = {
  /** lib/evidence/store.ts. */
  keeps: "Your Evidence Bank: each case study you make or have Claude or ChatGPT save, with the client, the work, the dates, the numbers and where each came from, a chart, any quote with who said it and their title, and the client's logo and color. Only you see it until you share it, publish it, put it on your card or put it in a proposal.",
  /** lib/caseShare/store.ts, ShareSheet.tsx. */
  client: `A page you share names your client, with their logo and color, unless you turn on Hide the client's name. ${PUBLIC.hidden} Hiding also takes their logo and color off, and changes your drafts and the proposals you already sent.`,
} as const;

/** A case study's link (lib/caseShare). */
export const caseLink: readonly string[] = [
  "You type who the link is for: a name and, if you like, their company and email. Merlin sends them nothing.",
  "While the link is on, Merlin records when the page was opened, about how long each part of it was on screen, and whether the reader tapped to say they want to talk. It counts an opening once the page has been on screen for 2 seconds. It does not ask the reader for an address.",
  "When it is opened, Merlin tells you with the name you typed, such as \"Dana opened your case study\". Merlin knows the link, not the person: a link passed on is opened by someone else.",
  "The page and its PDF show your name, title, headshot and an email address: the one you sign in with, unless you type another. The Talk button opens your booking page if you gave one, or an email to you. The page can show a review that a client left on your public Revenue Nomad profile, with the reviewer's name and title.",
];
/** The two-page case studies (RN_CASES) are in 1.12 before a member has them: this beside what Evidence Bank keeps, CASE_PAGE_WHEN beside what a page shows. True with the switch off and on. */
export const CASES_WHEN = "The newer parts of a case study start once Evidence Bank has them: the client's logo and color, and Build from my profile.";
/** Before it, Hide the client's name works on the one link it is turned on for (lib/caseShare). */
export const CASE_PAGE_WHEN =
  "These parts start once Evidence Bank has them: the client's logo and color, hiding the client everywhere at once, the PDF, the email on the page, the Talk button and the time on each part. Until then, Hide the client's name hides the client on the one link you turn it on for.";
/** A client a member typed (lib/table.ts nameCompanies). */
export const CLIENTS_ADDED =
  "Once Merlin adds companies from Money and case studies, it works like this. When you add a client in Money or finish a case study, a company Merlin does not have yet is added for every member to see, by its name and website only. Nothing says who added it or that they are your client. A client whose name you hid in a case study is not added. A company already added stays if you remove the client, hide the name later or close your account.";

/** The new Evidence Bank's words, each with its own switch. */
export const evidenceMore = (s: Said): string[] => [
  "Case studies from your Revenue Nomad page: when you tap Build from my profile in Evidence Bank, Merlin reads your public Revenue Nomad profile page once. It takes your past clients, what you wrote about the work and, for a review, one sentence of it, the reviewer's name and title, its date and whether they would hire you again. It never keeps a reviewer's email address. The case studies are yours alone until you share one, and you can delete each of them.",
  ...(s.wins ? ["Your record of wins: the lines you type, or that your own Claude or ChatGPT adds when you ask it to. Only you see it. You can delete each one."] : []),
  ...(s.pulse
    ? [
        "Your weekly update: when you say yes for a client, Merlin looks at your Granola calls each week for the ones with that client, and reads those. It asks you about a call it isn't sure of. It sends the notes of those calls, and the few sentences a line rests on, to Anthropic, with email addresses, phone numbers and links taken out. Merlin keeps the lines, each call's title and day, and who was on it. It keeps no notes and no transcript. You can turn a client off at any time.",
        s.pulseAuto
          ? "Merlin emails your week to a client when you tap Send, or on Friday for a client you turned on Send it by itself for. It tells you an hour before, and you can stop it. It goes only to people you added, whose names and emails Merlin keeps for this. Merlin does not track whether they open it. They can stop the emails with one tap."
          : "Merlin emails your week to a client only when you tap Send, and only to people you added, whose names and emails Merlin keeps for this. Merlin does not track whether they open it. They can stop the emails with one tap.",
      ]
    : []),
];

/** For the person who gets one (RN_PULSE). */
export const PULSE_MAIL =
  "A member you work with can email you what they did that week. Merlin keeps the name and email address that member typed for you, so it can send it. It does not track whether you open it. Stop these emails with one tap in any of them.";

/** lib/proposals/p3/brand.ts, and lib/proposals/brand once RN_P3_BRAND is on. */
export const brandLine = (s: Said): string =>
  `For the look of a proposal or a case study, Merlin reads the colors and the logo on the client's own public website.${s.brandPaid ? " For a proposal, when it isn't sure, it asks Firecrawl to look at that page. Only the website's address goes." : ""} Nothing about you or the client's people is sent.`;

/**
 * What Merlin reads and keeps of a member's calls. lib/granola (a call picked), lib/proposals/recent.ts (Proposals reads the newest
 * few ahead, RN_PROPOSALS2), lib/calls/index.ts callTick (every new call that isn't internal is read, then its workflows run).
 */
export const CALLS = {
  granola:
    "Only if you connect Granola. Merlin asks Granola, as you, for your recent calls: when each was, its title and who was on it. It reads a call's transcript when you pick that call. When you open the list of people to invite, it looks at who was on your recent calls.",
  fathom: "Only if you connect Fathom with your own key. Merlin asks Fathom, as you, for your recent calls: when each was, its title and who was invited.",
  fathomPick: " It reads a call's transcript when you pick that call in Proposals.",
  ahead:
    " When you open Proposals, it also reads your 3 newest calls with someone from outside your company, before you pick one, so a draft opens at once. Merlin reads those by its own rules and keeps what it found, not the transcript, for about an hour.",
  ended: " If you turn on a workflow that starts when a call ends, Merlin looks for new calls every few minutes and reads each one that had someone from outside your company on it. You don't pick those.",
  pulse: " If you say yes to weekly updates for a client, Merlin also reads your calls with that client each week.",
  keeps: " Merlin keeps the connection, encrypted, and never a transcript.",
  keepsPick: " A proposal drafted from a call keeps which call it was.",
  keepsRun: " It keeps which calls it has read, and what your workflow made: drafts that can name the guest, and the names of who was on the call, with that run for 90 days. If a workflow has Prepare it for Claude, Merlin keeps the call's summary and what was agreed for 30 days.",
} as const;
const callsKeep = (s: Said): string => CALLS.keeps + (s.proposals2 ? CALLS.keepsPick : "") + (s.calls ? CALLS.keepsRun : "");
const callsRead = (s: Said): string => (s.proposals2 ? CALLS.ahead : "") + (s.calls ? CALLS.ended : "");
export const granolaGets = (s: Said): string => CALLS.granola + callsRead(s) + (s.pulse ? CALLS.pulse : "") + callsKeep(s);
export const fathomGets = (s: Said): string => CALLS.fathom + (s.proposals2 ? CALLS.fathomPick : "") + callsRead(s) + callsKeep(s);

/** Where a call or notes given to Proposals are read: in the browser before the rebuilds, on Merlin's server since. */
export const callGiven = (s: Said): string =>
  s.proposals2 || s.proposals3
    ? "A call or notes you give it are read on Merlin's server to make the draft. Merlin keeps the draft, the figures and a few lines from the call, not the rest of it. If you say yes to it, the words also go to Anthropic to write the draft."
    : "A call's transcript is read in your browser and not sent to Merlin, and only the lines you use are saved. If you ask Merlin to draft it, the transcript and the draft's inputs go to Anthropic to write that draft. Merlin keeps the draft, not the transcript.";

/* ---------- Anthropic ---------- */

const listOr = (xs: string[]): string => `${xs.slice(0, -1).join(", ")} or ${xs.at(-1)}`;
/** Each use that sends words to Anthropic, only after the member's own yes to it (lib/policy/yeses.ts takes them back). */
/** `resume`: versions 1.11 and 1.12 name a resume picked at set-up, as published. Merlin sends none since, so 1.13 leaves it out. */
export const anthropicGets = (s: Said, sow: boolean, resume = false): string =>
  [
    "Only after you say yes to that use, and only what that one request needs.",
    "A proposal: the call's words or notes you give it, the template, the company's facts you can see, the rate range, your name, title and writing voice, who signs, and the case studies on it. A change to it: the proposal, the lines kept from the call and what you ask for.",
    ...(s.proposals2 ? ["A template made from a proposal you have used: the words of that proposal and its agreement, the old client's included, or the PDF itself."] : []),
    ...(s.calls ? ["A workflow that starts when a call ends: the whole transcript of each new call it reads, with your name, the company's name and your writing voice, and, when it drafts a proposal, who was on the call and what a proposal sends."] : []),
    "A workflow step that writes or sorts: the facts that step works on. Never a person Merlin knows only from your Google account.",
    "A reply in Messages: that one conversation, what it is about, your title and your writing voice.",
    "A case study: your answers and what you paste.",
    ...(resume ? ["A resume you pick while setting up: its text."] : []),
    ...(sow ? ["An SOW you add in Money: the words of the file, and nothing from your account."] : []),
    ...(s.pulse ? ["Your weekly update: the notes of the calls with that client."] : []),
    `Merlin keeps what comes back, never ${listOr(["the transcript", "the conversation", ...(resume ? ["the resume"] : []), ...(sow ? ["the SOW"] : [])])}. Anthropic's API terms don't let it train its models on any of it. You can take your yes back in Settings, under Privacy.`,
    ...(s.sells2 ? ["One use holds nothing of yours, so it needs no yes.", SELLS2_SAYS.gets] : []),
  ].join(" ");

/** lib/starter, lib/facts/paid.ts, lib/enrich/deptHeadcount.ts. */
export const FIRECRAWL_PEOPLE = {
  who: "Firecrawl, and the email lookup services it uses (Findymail, Anymail Finder, FullEnrich, BlitzAPI, TryKitt, Enrow and AI Ark)",
  gets: "When Merlin looks up a work email: a person's full name with a company's website, or the link to their public profile. Never someone Merlin knows is in California or outside the United States, or who asked to be removed. For facts about a company: the address of its public web page. Nothing about members' accounts.",
  why: "Finding a work email for a person at a company, reading a company's public page, and counting how many people work in each of its departments.",
} as const;

export const CLAY_GETS =
  "Only if you connect your own Clay account, and only when you tap Enrich with Clay on one person's missing email, or in a workflow you made live. Clay gets that person's full name and their company's website, one person at a time, sent as you and paid with your Clay credits. Never their title, email, phone or anything else. Never a person Merlin knows is in California or outside the United States, or who asked to be removed.";

/* ---------- Claude and ChatGPT ---------- */

/**
 * Revenue Nomad's card (lib/card, RN_CARD, on agent-rn-card): Revenue Nomad's server asks about one address, Merlin answers. A
 * yes for a connected Google address says it is a member's, so that is said (memberOf). Who a member knows is
 * never in the answer (connection is always null, and such a signal is passed over), and nothing about the asking is kept.
 */
export const RN_CARD_SAYS = [
  "Your card on Revenue Nomad. When you open your Overview page on Revenue Nomad, Revenue Nomad asks Merlin about the email address you use there. Merlin answers whether that address belongs to a member. For a member, the answer also holds up to 3 of your companies of the day: the first by name, the others only described. With each go its size, industry and place, what just changed there and a link to Merlin. Only the named company comes with its logo. The answer never holds a person's name, email or phone, what a role pays, who you know, your pipeline or your notes. If you said no to the Fractionals directory, or hide your name on your seats, Merlin answers that the address does not belong to a member. Merlin keeps no record that Revenue Nomad asked, and asks Revenue Nomad to refresh its copy at least every hour.",
  "Which address counts for that card: the one you sign in to Merlin with, or the Google account you connected. So a yes can tell Revenue Nomad that the address it asked about is connected to Merlin. Merlin never tells it an address it did not ask about, and the answer holds nothing Merlin read in your Google account.",
] as const;

/** Money and the new Your pipeline (RN_MONEY, RN_PIPE2; owner, Dec 28, 2026) are in 1.11 before every member has them. Each says so in words that stay true: with the switches off, on for some, and on for all. */
export const MONEY_WHEN = "This starts once Money is on Your pipeline.";
export const DEAL_WHEN = "More people on a deal, call notes, reminders and prices start once Your pipeline has them.";

/** BookTerm.note (lib/moneyTypes.ts), in the policy since 1.13. */
export const MONEY_NOTES = "Merlin keeps the notes you add to a client in Money for you alone.";
/** Claude or ChatGPT setting Money up for a member. */
export const MONEY_SETUP = "If you ask Claude or ChatGPT to set up Money, the clients, prices, dates and monthly amounts it sends are kept for you alone, and count only after you check them.";
/** Find who I know (RN_FINDWHO; lib/google/find.ts there): when the calendar is read, and what a look leaves. */
export const CALENDAR_READ =
  "Merlin reads the past 24 months and the next 30 days of your calendar, and reads again about once a day while you stay connected; if you connected with Find who I know, it reads again only when you ask until you choose who to keep.";
export const FIND_KEEPS =
  "When you use Find who I know, Merlin holds the people it found for you alone for up to 30 days, or until you choose Keep or Not now. It then keeps the people you picked. For the others it keeps only a code that stops them from coming back, unless their company becomes an open deal in your pipeline.";
/** Beside a signed proposal and its audit trail. */
export const SIGNED_HIDDEN = "If you hide a client later, the page of a proposal you sent stops naming them. The signed copy does not change. This starts once Evidence Bank can hide a client everywhere at once.";
/** What we record from January 1, 2027, whoever joined when. The switch and the day: lib/policy/steps.ts. */
export const STEPS_ALL = (day: string): string => `From ${day}, Merlin records the steps every member takes, unless they turn it off in Settings. Turning it off deletes them.`;

/** What a member does in a pod (lib/pods/core.ts StoredPod: the board, Talk, asks, pitches), beside who they know (POD_SEES). leavePod leaves it, podsForget deletes it. */
export const POD_DOES =
  "In a pod, what you do there: the companies you add to its board, your notes on them, who each one is for, what you write in Talk and what you ask of a pod-mate. The people in that pod see it, with your name and the day. A rate you type for a pitch shows to you alone. What you did stays in the pod if you leave it, and goes with your personal data when you close your account.";

/** What Merlin reads of a company on its own public pages, beside what it always read. */
export const factsRead = (s: Said): string[] => [...(s.place ? ["where the company is"] : []), ...(s.size ? ["how many people work there", "when it was founded", "the money it has raised"] : [])];

/** Revenue Nomad's card: one row on /privacy and /data, only while it can answer about a member. */
export const comingRows = (s: Said) => [
  ...(s.card
    ? [
        {
          who: "Revenue Nomad's Overview page",
          gets: "Whether the email address it asks about belongs to a Merlin member. For a member, also up to 3 of their companies of the day: the first by name, the others only described, each with its size, industry, place, what just changed there and a link to Merlin. Only the named company comes with its logo. Never a person's name, email or phone, what a role pays, who the member knows, their pipeline or their notes. A member who said no to the Fractionals directory, or hides their name on their seats, is answered as not a member.",
          why: "Showing a member their own companies on their Revenue Nomad Overview page.",
          when: "When a member opens that page. Revenue Nomad asks and Merlin answers, keeps no record of it, and asks Revenue Nomad to refresh its copy at least every hour.",
        },
      ]
    : []),
];

/** lib/mcp: what each kind of tool returns, and what each can change. */
export const ASSISTANT = {
  title: "Claude or ChatGPT, if you connect it",
  who: "Claude, ChatGPT or another app you connect",
  reads: (sow: boolean): string =>
    `What it can read, as you: companies, seats, people and open roles you can see, your credits and plan, your pipeline with your notes on it, your proposals, your case studies with their quotes and who said them, the past clients you have no case study for with your role and dates there, your writing voice, your saved searches, referrals to and from you, and your Granola calls' times and guests if you connected Granola. On a deal in your pipeline, that includes its price, the month work starts, the first name of the main person you typed in, the days of your calls and reminders, and how a call went, but not the note you wrote about that call or a reminder's words. From your network it reads companies and how well you know people there, never a contact's name or email.${sow ? " It can't read your clients in Money or what they pay." : ""}`,
  writes: (sow: boolean): string =>
    `What it can save, when you ask it to: a fact, a person or a seat, a company to follow, an alert, a change in your pipeline, a draft proposal, a case study, your writing voice, a draft of your set-up, and what it learned about your network from your own inbox, never an email's text.${sow ? " It can leave clients in Money as drafts for you to check." : ""}`,
  asks: "What it must ask you first: spending credits, referring a company and sending something for signature. It can put an email in front of you, and only your tap in Merlin sends it.",
  log: "Merlin keeps a log for 90 days of which tool ran, when and what it cost, never what was asked or answered. What Claude or ChatGPT does with an answer is set by your own account there. You can switch off any tool, or disconnect it, on Agent access.",
} as const;
/** ChatGPT gets less than the others (lib/scan/cleared.ts, lib/mcp/apps.ts openaiUnlock): said beside what the rest may do. */
export const chatgptLess = (opens: boolean = openaiUnlock()): string =>
  `ChatGPT gets less. Merlin leaves out open roles it knows came from job boards that haven't cleared their listings for it.${opens ? "" : " And it can't spend your credits: you open a locked fact in Merlin."}`;

/* ---------- signing ---------- */

/** Records signed before the right header was read (lib/rateLimit.ts clientIp). */
export const SIGNED_BEFORE = "On something signed before December 28, 2026, the internet address on the record may be our host's, not the signer's.";

/* ---------- keeping and deleting ---------- */

export const KEEP = {
  /** lib/grow.ts: an invite closes on day 8 or when they join; lib/send KEEP_SENT_DAYS. */
  invites: "An invite you sent: the person's address goes when they join, or when the invite closes after 7 days. That holds when you disconnect Google or close your account too.",
  sent: "Notes you sent with Approve and send: who each went to and when, for 90 days. Disconnecting Google doesn't delete that sooner.",
  money: "A client you remove in Money: gone within a day.",
  evidence: "Your case studies: until you remove them, which closes their links too. Turning a link off closes its page at once. Your booking page link and the email your case studies show: until you remove them or your account's data is deleted.",
  yes: "Your yes to Anthropic: until you take it back in Settings, under Privacy, or your account's data is deleted.",
  /** lib/growCore.ts noMail, lib/table.ts mailHashOf. */
  codes: "If you ask Merlin not to email you, or close your account, Merlin keeps a one-way code of your address, so it can keep that promise.",
} as const;
/** Added to what closing an account deletes. */
export const CLOSING = "your pipeline with the people, call notes, reminders and prices in it, your case studies and their links, your leads, your website connection, your booking page link and the email your case studies show, your alerts and workflows, and your yes to Anthropic";

/** Who's looking, version 2 (RN_LOOK2). */
export const lookMore = (s: Said): string[] => [
  ...(s.look2 ? ["The best person to contact: beside a company, Merlin can show someone who works there, from the people already on Merlin. It does not say that they were the one who looked."] : []),
  ...(s.visitors ? ["In Slack, if you connect it: the same as in Merlin. Without a paid plan it says what kind of company looked, not its name."] : []),
];

/* ---------- Google Drive ---------- */

/**
 * The files a member picks from Google Drive (lib/gdrive, RN_GDRIVE). The owner's seven sentences (Dec 29, 2026), word for word:
 * scripts/test-legal.mts holds them. What the code does beside them is in DRIVE_ALSO.
 */
export const DRIVE = {
  sees: "Merlin sees only the Google Drive files you pick.",
  once: "Merlin reads a picked file and does not keep it.",
  keeps: "Merlin keeps the file's name, its Google ID, the client and the terms.",
  sends: "With your yes, the text of a picked file goes to Anthropic to be read.",
  changes: "Merlin never creates, changes or deletes a file in your Drive.",
  leaves: "Disconnecting Google Drive deletes Merlin's key, the list of files, and any client or case study draft you have not kept.",
  key: "Your browser gets a one-hour Google key only when you pick files from Drive.",
} as const;
export const DRIVE_TITLE = "Files you pick from Google Drive";
/** Said before it is on, and true once it is. */
export const DRIVE_WHEN = "This starts once Google Drive is on Merlin.";
/** What the seven leave out, as the code does it. Not the owner's words. */
export const DRIVE_ALSO = {
  /** lib/gdrive/index.ts readDrive: a file is fetched again only with `again`, or picked again. */
  again: "Merlin opens a file again only when you tap Try again or pick it again.",
  /** lib/gdrive/types.ts DriveFile, lib/moneySow/store.ts. */
  beside: "Beside them Merlin keeps the file's kind, the day you picked it, what came of it and your role if the file names one. Until you check a client, the short sentences its terms stand in wait with it, for up to 14 days.",
  yes: "That yes is the one you give in Money for your client agreements. If you gave it already, Merlin does not ask again. Without it, Merlin reads the file on its own server and sends it to no one.",
  /** lib/moneyStore.ts: a client from Drive carries `drive`, and nameCompanies leaves it out. */
  use: "Merlin uses what it finds for you alone. A client counts only once you keep it, and Merlin does not add it to the companies other members see.",
  /** lib/gdrive/index.ts dropDrive leaves the tally and the day. */
  after: "After you disconnect, Merlin keeps the day and a count of the files you picked, with no file or client named.",
  /** lib/gdrive/drop.ts dropDrive: from disconnectAll (lib/google/index.ts), and when Google says the key was taken back. */
  all: "Disconnect and delete everything, on Your network, does the same for Drive: the key, the list of files and the clients you have not kept go. If you remove Merlin in your Google Account, they go the next time Merlin tries the key.",
  /** app/api/integrations/google/drive/page, the one page whose rules let Google's script in (next.config.ts). */
  page: "One page is different: the page where you pick files from Drive opens Google's own file picker, so your browser loads that from Google.",
} as const;

/** The one sentence 1.15 adds, the owner's words (Dec 30, 2026), beside what Merlin keeps in a browser. "Changes to this policy" says it again as it is. */
export const FORM_115 = "What you type and have not saved can stay in your browser for up to 30 days.";

/** The two sentences 1.16 adds, the owner's words (Dec 30, 2026), after the Revenue Nomad lookup. "Changes to this policy" and /data say them again as they are. */
export const PASTED_116 = [
  "When you paste your Revenue Nomad profile link in set-up, Merlin opens that page once and reads your past clients, roles and dates.",
  "Merlin keeps the link to that profile, so it does not ask you for it again.",
] as const;
/** The three more 1.16 adds, the owner's words the same day, on a website a member adds: in the part on companies that look, and said again the same way. */
export const VISITS_116 = [
  "Merlin opens the website you add to see what it is built with and to check that Merlin's code is there.",
  "Merlin shows you each visit to your website as it happens, with the kind of page, even when it can't name a company.",
  "Merlin counts visits to your website by day and kind of page for 60 days. It forgets the time of each visit when the day ends.",
] as const;
/** Not the owner's words, in the style of READING_WHEN: the three are said before any of it is on. */
export const VISITS_WHEN = "This starts once Merlin shows you each visit to your website.";

/**
 * The two sentences 1.18 adds, the owner's words (Dec 31, 2026). "Changes to this policy" and /data say them again as they are.
 * The history: what Merlin keeps of a company's own public pages over time. No person's name goes in it.
 */
export const HISTORY_118 =
  "Merlin keeps a history of what companies publish about themselves for up to 24 months: open jobs, leadership roles, products, prices, website software and company news. In this history, leaders are listed by title only.";

/** The count, among the steps a member takes: so whatever counts has to stop when "Let Merlin record what I do" goes off (lib/policy/steps.ts recordsNow). It may keep weekly totals alone, with no member on them: that is why they stay. */
export const COUNTED_118 = "When you act on a suggestion, Merlin counts what kind it was and whether it led to a reply, a meeting or a client. It never records which company. That count has no name on it, so it stays if you turn recording off or close your account.";

/** What 1.14 changed, in short, under "Changes to this policy". */
export const changes114 = [
  `Case studies you publish and your Proof page: who can read them, what they show and how they come down. ${PUBLIC_WHEN}`,
  `A web address of your own for your Proof page. ${ADDRESS_WHEN}`,
  `Who reads your public pages: what Merlin records of a company, and for how long. ${READING_WHEN}`,
  `Messages from your public pages: what you get, where Merlin tells you and how long a lead is kept. ${LEADS_WHEN}`,
  `Your website builder: what Merlin adds to your website, and when it takes that off. ${WEBSITE_WHEN}`,
  `The builder you name when Merlin can't connect it yet. ${BUILDERS_WHEN}`,
];

/** What 1.13 changed, in short, under "Changes to this policy". */
export const changes113 = [
  `Google Drive: the files you pick, what Merlin reads and keeps of them, and who gets their text. ${DRIVE_WHEN}`,
  "The Google key your browser gets while you pick files, and Google's file picker on that one page.",
];

/** What 1.12 changed, in short, under "Changes to this policy". */
export const changes112 = (day: string): string[] => [
  `The steps you take in Merlin. ${STEPS_ALL(day)}`,
  "Your case studies: clients are named unless you hide them, what a page shows, and what a link records. The newer parts start once Evidence Bank has them.",
  "Clients you add in Money or name on a finished case study: once Merlin does this, a company new to it is added, by name and website only.",
  "Find who I know: what Merlin holds, for how long, and what it keeps of people you didn't pick.",
  "What Claude or ChatGPT can read on a deal and in your case studies, and Money set up with either.",
  "How you hear of a new version: it is posted on this page and in Settings, with the day it starts.",
];
