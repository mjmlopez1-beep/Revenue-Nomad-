/**
 * Names in a member's pods (owner, Dec 23, 2026): on for someone who agrees to Privacy 1.8 as they join, and for a member from
 * before only when they turn them on. These are the words beside each button that does it, and in the places that turn it off. No Node imports: the pages, the server and the tests read them as they are.
 */
/** Sign up, under the button. */
export const JOIN_AGREE = { lead: "By joining, you agree to the", line: "Your pod sees names of people you know, and Merlin records the steps you take. Turn either off any time." } as const;
/**
 * "Let Merlin record what I do" (lib/policy/steps.ts): the switch in Settings. `soon`: this member hasn't been
 * shown the card about it (lib/policy/changes.ts). `day` reads "January 18, 2027".
 */
/** What Merlin does with an IP address (lib/rateLimit.ts, State.ips), as the policy says it from 1.8 on and as the correction in 1.7. */
export const IP_WORDS =
  "Merlin uses your IP address, in memory only, to limit how often requests can be made. It also keeps a scrambled form of the last 5 networks you used Merlin from, only to check that an invite went to someone else, until your personal data is deleted.";
/** 1.7 as published, which members agreed to: it stays as it was, with the correction under it. */
export const IP_WORDS_17 = "It uses your IP address, in memory only, to limit how often requests can be made.";

export const STEPS_SWITCH = {
  label: "Let Merlin record what I do",
  what: "The pages you open, the steps you take and your time in Merlin. Never your contacts, notes, messages or searches.",
  soon: "Nothing is recorded yet. Merlin shows you a card 14 days before it starts.",
  from: (day: string) => `Starts ${day}.`,
  off: "Nothing is recorded.",
  turnedOn: "On. Merlin records the steps you take, never what you type.",
  turnedOff: "Off. Merlin records nothing you do, and deleted what it had.",
} as const;
/** The card on Home for whatever is new in their settings. */
export const CHANGES_CARD = { tab: "Privacy", head: "Your privacy settings are updated.", see: "See settings", later: "Not now", close: "Close" } as const;
/** The same card when the policy itself is all that is new. */
export const POLICY_CARD = { head: "The privacy policy is updated.", line: (day: string) => `The new one starts ${day}. Nothing to agree to.`, lineNow: "Nothing to agree to. See what changed.", also: (day: string | null) => (day ? `The new privacy policy starts ${day}.` : "The privacy policy is updated too.") } as const;
/** Settings, Privacy: what a member let Merlin send to Anthropic. Its rows are lib/policy/yeses.ts YES_WORDS. */
export const YES_SETTING = { label: "What you let Merlin send to Anthropic", none: "Nothing. Merlin asks you before it sends anything.", some: "Anthropic writes or reads these for Merlin.", back: "Take it back", again: "Merlin asks once more before the next use, and names Anthropic.", policy: "Privacy policy", policyLine: "What Merlin keeps, who gets it and how to remove it.", read: "Read it" } as const;
/** The same card when the recording of steps is all that is new. `day` reads "January 18"; past it, the card says it as it is. */
export const STEPS_CARD = { head: "Merlin will start recording the steps you take.", line: (day: string) => `Starts ${day}. Turn it off any time.`, headNow: "Merlin records the steps you take.", lineNow: "Turn it off any time." } as const;
/** Beside each Connect Google, for a member whose pods see names. */
export const GOOGLE_POD_LINE = "Your pod sees names from Google too. Turn it off any time.";
/** The one switch, in Settings and on the pod. */
export const NAMES_SWITCH = { label: "Names in my pods", on: "Your pods see names of people you know.", off: "Your pods see no names.", turnOn: "Your pods will see names of people you know, Google contacts included. Turn it off any time." } as const;

/**
 * Who sees the people a member knows, wherever a page says so: only them, or their pods too once names show there. The page
 * sets it from Me.pods.names before it draws (app/Root.tsx); the server never does.
 */
let podsSee = false;
export const setPodsSee = (names: boolean) => void (podsSee = names);
export const onlyYou = (what = "them") => (podsSee ? `Only you and your pods see ${what}.` : `Only you see ${what}.`);
export const seenBy = () => (podsSee ? "You and your pods" : "Only you");
export const beyond = () => (podsSee ? "outside your pods" : "to another member");
export const contactsShown = () => (podsSee ? "your contacts outside your pods" : "your contacts to anyone");
export const notShown = () => `Show it ${beyond()}`;

/** On Workflows, to a member with a workflow and no yes for workflows (lib/policy/yeses.ts workflowsAsk): a workflow runs with nobody there to ask. `again`: they said one yes for proposals and workflows before. */
export const WF_ASK = { tab: "Your workflows", tabAgain: "Asked once more", head: "Can Anthropic write for your workflows?", line: "Merlin sends the words each step needs, and a call's whole transcript.", yes: "Yes, go ahead", yesAgain: "Yes, keep writing", no: "Not now", more: "This yes is for your workflows only. A proposal asks for its own. Until you say yes, Merlin uses its own rules: a call is read more simply and notes come from a template. You can take your yes back in Settings, under Privacy." } as const;
