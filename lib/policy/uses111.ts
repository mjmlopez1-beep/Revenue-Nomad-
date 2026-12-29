/**
 * The words of Privacy 1.11 that 1.12 changed, as they were published on Dec 29, 2026: only /privacy?v=1.11 prints them. Never edit
 * them (scripts/fixtures/privacy-1.11.txt). A part that was still being built that day stays out, whatever is switched on since.
 */
import { SELLS2_SAYS } from "../sells2/start";
import { said, type Said } from "./uses";

/** The switches as 1.11 stood: what was not on live on Dec 29, 2026 never comes into it. */
export const said111 = (env?: Record<string, string | undefined>): Said => ({ ...said(env), cases: false, wins: false, pulse: false, pulseAuto: false, card: false });

export const RN_LOOKUP_111 =
  "Your Revenue Nomad profile. During set-up, and when you visit later, Merlin looks for your Revenue Nomad profile with the email you sign in with. The lookup happens before you tap anything, and sends only that email address, to Revenue Nomad's own service. The address of a Google account you connect is never sent to Revenue Nomad. When there is a profile, Merlin keeps a copy of what it uses from the answer, even before you use it: your past clients with your role and dates there, your function, your one line, your industries, your hourly rate, your availability, your badge and score, and the link to your profile page. Once Revenue Nomad turns on Use my profile, the copy also holds your results at each client and your ideal client. When there is none, Merlin keeps that answer. It asks again when you visit, at most about once a week unless you ask sooner. When it finds your profile again, the new copy replaces the old one. In this lookup Merlin does not take your name, location, photo or reviews. If you add nothing from it, Merlin deletes the copy 30 days after the last lookup. If you do, the copy stays until your account's data is deleted.";

export const EVIDENCE_111 = {
  keeps: "Your Evidence Bank: each case study you make, with the client, the work, the numbers and any quote you typed. Only you see it until you share it, put it on your card or put it in a proposal.",
  client: "A page you share names your client when the case study holds their name, unless you turn on Hide the client's name. Name a client only after they say it is fine.",
} as const;

export const CASE_LINK_111: readonly string[] = [
  "You type who the link is for: a name and, if you like, their company and email. Merlin sends them nothing.",
  "While the link is on, Merlin records when the page was opened, about how long it was on screen and which sections were reached.",
  "When it is opened, Merlin tells you with the name you typed, such as \"Dana opened your case study\". Merlin knows the link, not the person: a link passed on is opened by someone else.",
];

export const brandLine111 = (s: Said): string | null =>
  s.brand ? `For the look of a proposal, Merlin reads the colors and the logo on the client's own public website.${s.brandPaid ? " When it isn't sure, it asks Firecrawl to look at that page. Only the website's address goes." : ""} Nothing about you or the client's people is sent.` : null;

export const reads111 = (sow: boolean): string =>
  `What it can read, as you: companies, seats, people and open roles you can see, your credits and plan, your pipeline with your notes on it, your proposals, your case studies, your writing voice, your saved searches, referrals to and from you, and your Granola calls' times and guests if you connected Granola. From your network it reads companies and how well you know people there, never a contact's name or email.${sow ? " It can't read your clients in Money or what they pay." : ""}`;

export const KEEP_EVIDENCE_111 = "Your case studies: until you remove them. Turning a link off closes its page at once.";
export const CLOSING_111 = "your pipeline with the people, call notes, reminders and prices in it, your case studies and their links, your alerts and workflows, and your yes to Anthropic";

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
