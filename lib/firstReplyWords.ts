/**
 * "Your first reply": its switch, its limits and its fixed words. Nothing is imported here, because
 * lib/table.ts and the steps recorder load it before anything else. The plan is in lib/firstReply.ts.
 */
import { isFormerName } from "./formerName";
export const firstReplyOn = (): boolean => process.env.RN_FIRST_REPLY === "1";

/** Emails opened free for the plan's own picks, once a person and this many a member, ever (lib/table.ts "unlock"). */
export const FREE_EMAILS = 3;

export const PLAN_TAB = "Your first reply";
/** Where a reply, a call or a client is on file from before. */
export const PLAN_TAB_NEXT = "Your next reply";

/** The rule: the Terms, and How credits work in the trial. */
export const FREE_EMAILS_SAY = `In a trial, ${FREE_EMAILS} emails open free at companies Merlin picks for you. Set a company aside and use the free email on the next one.`;
const DAY_WORDS = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
/** How credits work: the rule with what is left of it, and for a member who pays before the trial's end, that the rest are still theirs. */
export function freeEmailsWords(p: { name: string; freeEmails?: number; trialEndsAt?: string | null } | null | undefined): string {
  const n = p?.freeEmails ?? 0;
  if (!p || !n) return "";
  if (p.name === "trial") return `${FREE_EMAILS_SAY}${n < FREE_EMAILS ? ` You have ${n} left.` : ""}`;
  return `You still have ${n} free ${n === 1 ? "email" : "emails"} from your trial${p.trialEndsAt ? `, until ${DAY_WORDS.format(new Date(p.trialEndsAt))}` : ""}, at companies Merlin picks for you.`;
}
/** The credit history's reason for an email opened free (app/post/ledger.ts writes the line), and the refusal when one no longer is. */
export const FREE_EMAIL_LINE = "Free email in your trial";
export const FREE_EMAIL_GONE = "That email isn't free anymore, so nothing was spent. Reload to see its price.";

/** A title that says who they are, and not only what Merlin has them down as. */
export const isJob = (title: string): boolean => !/\b(hired|managed)\b|^(a leader|decision maker)$/i.test(title);
/** The longest title of a note's sheet that keeps who they are: one line on a phone. */
const TITLE_FITS = 30;
/** The sheet's title from Home's plan: "A note to Tom, the CEO", or "A note to Tom" where no title is on file or it would not fit. */
export function noteTitle(first: string, title: string | null | undefined): string {
  const job = (title ?? "").replace(/\s+/g, " ").trim();
  const full = `A note to ${first}, the ${job}`;
  return job && isJob(job) && full.length <= TITLE_FITS ? full : `A note to ${first}`;
}

/** A role, "Someone you know" or "A former member" in place of a name: kept whole. */
export const noName = (who: string): boolean => /^(the|[Tt]heir|[Ss]omeone|[Ww]hoever)\s/.test(who) || isFormerName(who);
/** A person by name. The words say a role in full; a button says "they", so it stays short. */
export const isName = (who: string | null | undefined): who is string => !!who && !noName(who);

/** Who, by first name: "Dana" for "Dr. Dana Whitfield", and "Dr. Whitfield" where that is all there is. */
export const callName = (n: string): string => {
  const w = n.trim().split(/\s+/);
  return !/^(dr|mr|mrs|ms|mx|miss|prof|rev|sir|dame)\.?$/i.test(w[0]) || w.length < 2 ? w[0] || n : w.length > 2 ? w[1] : w.join(" ");
};

/* The note it opens asks to meet a person by name. "Whoever leads Sales" can be the very seat that is empty. */
/** A person on a way in, as its route has them (lib/paths/types.ts RouteNode). */
type OnWay = { label: string; sub?: string | null; locked?: boolean; company?: boolean; at?: string };
/** "CEO · decides" is a CEO. */
export const titleOf = (n: Pick<OnWay, "sub">): string => (n.sub ?? "").replace(/(\s*·\s*|^)decides\b.*$/i, "").trim();
/** Who on file decides there, in the introducer's words: "Tom, your CEO" to someone who works there too. Null with nobody named. */
export function meetWords(nodes: readonly OnWay[], company: string): string | null {
  const last = nodes[nodes.length - 1];
  if (nodes.length < 3 || last.locked || last.company || /^(their|who|whoever|this|someone)\b/i.test(last.label)) return null;
  const title = titleOf(last);
  if (!title) return `${last.label} at ${company}`;
  return nodes[nodes.length - 2].at === "works" ? `${last.label.split(" ")[0]}, your ${title}` : `${last.label}, the ${title} at ${company}`;
}
export const meetAnyone = (company: string): string => `the right person at ${company}`;
/** A route's own note (lib/paths/words.ts), asking to meet that person. */
export function askByName(body: string, meet: string | null, company: string): string {
  const to = `introducing me to ${meet ?? meetAnyone(company)}?`;
  const t = body.replace(/pointing me to the person who leads [^?\n]+ there\?/, to).replace(/introducing us\?/, to);
  return meet ? t.replace(/to meet the team at [^\n]+?(?=\. If it feels right)/, `to meet ${meet}`) : t;
}

/** Fixed labels only (lib/steps/spec.ts "first_reply"): never who, never which company. */
export const PLAN_STEPS = ["shown", "note", "sent", "follow", "reply", "call"] as const;

export type PlanStep = (typeof PLAN_STEPS)[number];
