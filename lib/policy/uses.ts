/**
 * What Privacy 1.11 says of each use of personal data that 1.10 left out, or said in words that no longer fit the code (owner,
 * Dec 28, 2026). Every line was read against the code first. /privacy (app/privacy) and /data (app/data) print these same
 * sentences, so the two never disagree.
 *
 * A use that sits behind a switch has its words behind that same switch (`said`), so a page never says that something happens
 * today while it is off, and never leaves it out once it is on. Words for a use that is built but not on live yet wait here too.
 * It reads switches alone, never the state: a check can print the words for any set of them.
 */
import { cardLive } from "../card/keys";
import { openaiUnlock } from "../mcp/apps";
import { partOn } from "../facts/types";
import { sells2Any } from "../sells2/config";
import { SELLS2_SAYS } from "../sells2/start";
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
export const RN_LOOKUP_111 =
  "Your Revenue Nomad profile. During set-up, and when you visit later, Merlin looks for your Revenue Nomad profile with the email you sign in with. The lookup happens before you tap anything, and sends only that email address, to Revenue Nomad's own service. The address of a Google account you connect is never sent to Revenue Nomad. When there is a profile, Merlin keeps a copy of what it uses from the answer, even before you use it: your past clients with your role and dates there, your function, your one line, your industries, your hourly rate, your availability, your badge and score, and the link to your profile page. Once Revenue Nomad turns on Use my profile, the copy also holds your results at each client and your ideal client. When there is none, Merlin keeps that answer. It asks again when you visit, at most about once a week unless you ask sooner. When it finds your profile again, the new copy replaces the old one. In this lookup Merlin does not take your name, location, photo or reviews. If you add nothing from it, Merlin deletes the copy 30 days after the last lookup. If you do, the copy stays until your account's data is deleted.";

export const EVIDENCE = {
  /** lib/evidence/store.ts. */
  keeps: "Your Evidence Bank: each case study you make, with the client, the work, the numbers and any quote you typed. Only you see it until you share it, put it on your card or put it in a proposal.",
  /** lib/caseShare/store.ts, ShareSheet.tsx. */
  client: "A page you share names your client when the case study holds their name, unless you turn on Hide the client's name. Name a client only after they say it is fine.",
} as const;

/** A case study's link (lib/caseShare). */
export const caseLink = (s: Said): string[] => [
  "You type who the link is for: a name and, if you like, their company and email. Merlin sends them nothing.",
  s.cases
    ? "While the link is on, Merlin records when the page was opened, about how long each part of it was on screen, and whether the reader tapped to say they want to talk. It counts an opening once the page has been on screen for 2 seconds. It does not ask the reader for an address."
    : "While the link is on, Merlin records when the page was opened, about how long it was on screen and which sections were reached.",
  "When it is opened, Merlin tells you with the name you typed, such as \"Dana opened your case study\". Merlin knows the link, not the person: a link passed on is opened by someone else.",
  ...(s.cases ? ["The page shows your name, title and headshot. It can show a review that a client left on your public Revenue Nomad profile, with the reviewer's name and title."] : []),
];

/** The new Evidence Bank's words, each with its own switch. */
export const evidenceMore = (s: Said): string[] => [
  ...(s.cases
    ? [
        "Case studies from your Revenue Nomad page: when you tap Read my profile in Evidence Bank, Merlin reads your public Revenue Nomad profile page once. It takes your past clients, what you wrote about the work and, for a review, one sentence of it, the reviewer's name and title, its date and whether they would hire you again. It never keeps a reviewer's email address. The case studies are yours alone until you share one, and you can delete each of them.",
      ]
    : []),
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
export const brandLine = (s: Said): string | null =>
  s.brand ? `For the look of a proposal, Merlin reads the colors and the logo on the client's own public website.${s.brandPaid ? " When it isn't sure, it asks Firecrawl to look at that page. Only the website's address goes." : ""} Nothing about you or the client's people is sent.` : null;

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

/** Each use that sends words to Anthropic, only after the member's own yes to it (lib/policy/yeses.ts takes them back). */
export const anthropicGets = (s: Said, sow: boolean): string =>
  [
    "Only after you say yes to that use, and only what that one request needs.",
    "A proposal: the call's words or notes you give it, the template, the company's facts you can see, the rate range, your name, title and writing voice, who signs, and the case studies on it. A change to it: the proposal, the lines kept from the call and what you ask for.",
    ...(s.proposals2 ? ["A template made from a proposal you have used: the words of that proposal and its agreement, the old client's included, or the PDF itself."] : []),
    ...(s.calls ? ["A workflow that starts when a call ends: the whole transcript of each new call it reads, with your name, the company's name and your writing voice, and, when it drafts a proposal, who was on the call and what a proposal sends."] : []),
    "A workflow step that writes or sorts: the facts that step works on. Never a person Merlin knows only from your Google account.",
    "A reply in Messages: that one conversation, what it is about, your title and your writing voice.",
    "A case study: your answers and what you paste.",
    "A resume you pick while setting up: its text.",
    ...(sow ? ["An SOW you add in Money: the words of the file, and nothing from your account."] : []),
    ...(s.pulse ? ["Your weekly update: the notes of the calls with that client."] : []),
    `Merlin keeps what comes back, never the transcript, the conversation${sow ? ", the resume or the SOW" : " or the resume"}. Anthropic's API terms don't let it train its models on any of it. You can take your yes back in Settings, under Privacy.`,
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
    `What it can read, as you: companies, seats, people and open roles you can see, your credits and plan, your pipeline with your notes on it, your proposals, your case studies, your writing voice, your saved searches, referrals to and from you, and your Granola calls' times and guests if you connected Granola. From your network it reads companies and how well you know people there, never a contact's name or email.${sow ? " It can't read your clients in Money or what they pay." : ""}`,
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
  evidence: "Your case studies: until you remove them. Turning a link off closes its page at once.",
  yes: "Your yes to Anthropic: until you take it back in Settings, under Privacy, or your account's data is deleted.",
  /** lib/growCore.ts noMail, lib/table.ts mailHashOf. */
  codes: "If you ask Merlin not to email you, or close your account, Merlin keeps a one-way code of your address, so it can keep that promise.",
} as const;
/** Added to what closing an account deletes. */
export const CLOSING = "your pipeline with the people, call notes, reminders and prices in it, your case studies and their links, your alerts and workflows, and your yes to Anthropic";

/** Who's looking, version 2 (RN_LOOK2). */
export const lookMore = (s: Said): string[] => [
  ...(s.look2 ? ["The best person to contact: beside a company, Merlin can show someone who works there, from the people already on Merlin. It does not say that they were the one who looked."] : []),
  ...(s.visitors ? ["In Slack, if you connect it: the same as in Merlin. Without a paid plan it says what kind of company looked, not its name."] : []),
];

/** What 1.11 changed, in short, under "Changes to this policy". */
export const changes111 = (s: Said, rn: boolean): string[] => [
  "People who are not members: how Merlin finds work emails, which services it sends a name to, who can open them and how to come off.",
  "Every use that sends words to Anthropic, and where you take your yes back.",
  "What Claude or ChatGPT can read and save when you connect it.",
  "Your Revenue Nomad profile: Merlin keeps your availability from it too, for you alone. Version 1.10 said it did not.",
  "The email you join with, when it takes the place of an older one on your own seat.",
  "Your case studies, and what a link you share shows and records.",
  ...(s.card ? ["Your card on Revenue Nomad: Merlin tells Revenue Nomad if an address it asks about is a member's, with up to 3 of their companies of the day."] : []),
  ...(s.sells2 ? [SELLS2_SAYS.change] : []),
  "Money, once it is on Your pipeline: your clients and what they pay, kept for you alone.",
  ...(rn || s.calls || s.fathom ? ["The list of outside companies is complete."] : ["The list of outside companies, made complete."]),
];
