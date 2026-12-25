/**
 * The words of the after-trial cards (lib/afterTrial.ts has the lanes and numbers). Nothing is
 * imported here: the pages read these, and anything this file imported would ship to the browser.
 * Before this split the pages loaded Node's crypto, stream and util polyfills through
 * lib/afterTrial.ts -> lib/billing/emails.ts -> lib/email.ts, and one of them probes for
 * generator functions with Function(), which a Content-Security-Policy without 'unsafe-eval'
 * reports (owner QA audit 2026-12-10, SEC-3).
 */

/** The earning card's lead: what a fact is worth, said once. */
export const EARN_LEAD = "Add a fact, earn a credit";
/** The locked pair's one line (Free, a company that fits their ideal client). */
export const LOCKED_LINE = "Pro opens every company, no credits.";
export const LOCKED_PRO = "Open every company with Pro";
/** The confirm queue: its title, and the cap said at the moment it applies. */
export const CONFIRM_TITLE = "Confirm what you know";
export const capWords = (cap: number) => `You've earned ${cap} credits today, and you can earn more tomorrow.`;
