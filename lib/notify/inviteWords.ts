/**
 * The invite loop's words, shared by the app, the email and the alerts (lib/notify/format.ts
 * re-exports them). Nothing is imported here: the pages read these, and through format.ts they
 * loaded the email code and Node's crypto, stream and util polyfills with it, one of which probes
 * with Function() and is reported by a Content-Security-Policy without 'unsafe-eval' (owner QA
 * audit 2026-12-10, SEC-3).
 */

export const flat = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
export const cut = (v: string, n: number) => ([...v].length > n ? `${[...v].slice(0, n).join("").trimEnd()}…` : v);
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
export const listWords = (xs: string[]) => (xs.length <= 1 ? xs[0] ?? "" : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** "Sam joined Merlin from your invite": the alert's headline and the email's subject. */
export const joinedHeadline = (first: string) => `${cut(flat(first), 40) || "A fractional"} joined Merlin from your invite`;

/**
 * The inviter's line when fractionals joined from their invite, in the app and in an alert. `both`:
 * they both get `bonus` credits when that one adds a first fact (else no bonus is promised).
 * "Sam joined Merlin from your invite. You both get 10 credits when Sam adds a first fact."
 */
export function joinedLine(joined: { first: string; both: boolean }[], bonus: number): string {
  const firsts = joined.map((j) => cut(flat(j.first), 40) || "A fractional");
  if (!firsts.length) return "";
  if (firsts.length === 1) return `${joinedHeadline(firsts[0])}.${joined[0].both ? ` You both get ${bonus} credits when ${firsts[0]} adds a first fact.` : ""}`;
  const names = firsts.length > 3 ? `${firsts.slice(0, 3).join(", ")} and ${plural(firsts.length - 3, "other")}` : listWords(firsts);
  return `${names} joined Merlin from your invite.${joined.every((j) => j.both) ? ` Each time one of them adds a first fact, you both get ${bonus} credits.` : ""}`;
}

/**
 * The invitee's line on onboarding's first step: "Ivy invited you. You both get 10 credits when you
 * add your first fact." `both` false (the inviter is past REFERRAL_LIMIT): only the invitee's bonus.
 */
export function invitedLine(first: string, both: boolean, bonus: number): string {
  return invitedParts(first, both, bonus).join(" ");
}
/** invitedLine in its two sentences, so the page can set the first one in bold. */
export function invitedParts(first: string, both: boolean, bonus: number): [string, string] {
  return [`${cut(flat(first), 40) || "A member"} invited you.`, `${both ? "You both get" : "You get"} ${bonus} credits when you add your first fact.`];
}

