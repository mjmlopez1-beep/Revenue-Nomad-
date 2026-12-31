/**
 * Words for a later Privacy version, NOT approved and printed nowhere: what has to change before Merlin's own form may stand behind Talk on a
 * private case study link (RN_CASE_TALK, lib/cases/who.ts TALK_SINCE). `was` is the sentence as it is published today (lib/policy/uses.ts caseLink,
 * LEADS, LEADS_WHEN), `now` the one that takes its place, `add` a new one at the end of LEADS. scripts/test-cases-owner.mts holds that each `was`
 * is still there word for word and that no page says a `now` before its version.
 */
export const TALK_119: readonly { was: string; now: string }[] = [
  { was: "It does not ask the reader for an address.", now: "The page does not ask the reader for an address unless they use the Talk form." },
  { was: "The Talk button opens your booking page if you gave one, or an email to you.", now: "The Talk button opens a form in Merlin. Your booking page, if you gave one, shows after the form is sent." },
  { was: "When someone writes to you from your public pages", now: "When someone writes to you from your public pages or a private case study link" },
  { was: "This starts once your public pages have a Talk form.", now: "This starts once your public pages or your private links have a Talk form." },
];
export const TALK_119_ADD = "A message from a private link moves the deal you have with that company to Replied.";
/**
 * What Evidence Bank's results do with a private link (RN_EVBANK, RN_EVBANK_SLACK), NOT approved and printed nowhere. Until a Privacy version
 * says them, RN_EVBANK is for "owner" only and RN_EVBANK_SLACK stays off. scripts/test-evbank.mts holds that no page prints one.
 */
export const EVBANK_119 = [
  "When you pick someone from your Pipeline, the link carries their name and company. Merlin compares your case studies with the companies in your Pipeline to suggest who to send one to. It shows you which of your deals a reader belongs to.",
  "A link you make for a post or for many people counts how often it was opened. It never says who opened it.",
] as const;
export const EVBANK_SLACK_119 = "If you connect Slack, Merlin also tells you there when someone opens a private link, with the name you typed and their company if it is in your Pipeline.";
