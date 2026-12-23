/**
 * Agreeing to Privacy 1.8 turns names on in a member's pods (owner, Dec 22, 2026). These are the words beside each button that
 * does it, and in the places that turn it off. No Node imports: the pages, the server and the tests read them as they are.
 */
/** Sign up, under the button. */
export const JOIN_AGREE = { lead: "By joining, you agree to the", line: "Your pod sees names of people you know. Turn it off any time." } as const;
/** The screen a member sees on their next visit once the policy is in effect. */
export const AGREE = {
  tab: "New Privacy Policy",
  head: "Agree, and your pod sees names of people you know",
  line: "Turn it off any time.",
  google: "Google contacts included. Turn it off any time.",
  yes: "Agree",
  no: "Not now",
  read: "Read the policy",
  how: "Your pod sees a name, title and company, and how well you know someone. Never an email or phone. A pod or person you turned off stays off. With Not now, Merlin works as before and no name shows.",
} as const;
/** The same screen for Google connected without its line: they agreed already, so it asks about Google alone. */
export const AGREE_GOOGLE = { tab: "Your pod", head: "Show your pod names from Google too?", line: "Turn it off any time.", yes: "Agree", no: "Not now" } as const;
/** Beside each Connect Google, for a member whose pods see names. */
export const GOOGLE_POD_LINE = "Your pod sees names from Google too. Turn it off any time.";
/** The one switch, in Settings and on the pod. */
export const NAMES_SWITCH = { label: "Names in my pods", on: "Your pods see names of people you know.", off: "Your pods see no names.", turnOn: "Your pods will see names, Google contacts included." } as const;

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
