/**
 * Billing's emails: the value receipt 3 days before the trial ends (day 11 of 14, with Choose Pro or Keep Close, in place of a countdown), the last-day note, the value receipt when the
 * trial ends (with the plans, monthly first), and the value receipt at each renewal. Counts only:
 * never another member's name, never a company the member hasn't unlocked.
 *
 * A member who said "Not now" to "Are you looking for a new client?" gets the soft form: staying
 * on Free is a fine answer, a pause is there, and nothing pushes.
 */
import { MAIL, escHtml, footerNote, mailButton, mailCallout, mailH, mailList, mailP, mailShell, oneLine } from "../email";
import { closeHidden, CLOSE_STOPS, PRICES, PRO_STORY, PRO_STORY_BARE, PRO_STORY_PRO, PRO_STORY_SOON, TOPUP_CREDITS, TRIAL_NAME, keepVerb, keepWords, paidName, type Tier } from "./rules";
import { FOUNDING_PRICE_LINE } from "./founding";
import { COMPANY_PRICE_SAY, functionOf } from "../tableFields";
import { FEATURE_NAME } from "../radar/types";

/** What a member got in a period, as counts. */
export interface ValueCounts {
  conversations: number;
  invites: number;
  unlocks: number;
  /** New open roles in their function while they were on Pro. */
  roles: number;
  function: string | null;
  /** Companies they opened for no credits (Pro's free opens, Crystal Ball's, the free one of the day). */
  companiesFree?: number;
  /** Notes that went out: deals that reached Sent in their pipeline. */
  notes?: number;
  /** Proposals of theirs out for signature now (sent, not signed, declined, voided or expired). */
  proposalsOut?: number;
  /** Their saved views now (the second and later stop emailing on Free). */
  savedViews?: number;
}

/** The parts of the state the counts read (lib/table.ts State). */
interface CountState {
  profiles: Record<string, { function?: string; title?: string }>;
  conversations?: { a: string; createdAt: string }[];
  seatInvites?: { by: string; at: string }[];
  ledger: { memberId: string; reason: string; at: string; ref?: string; delta?: number }[];
  pipeline?: Record<string, { entries: { dates: { sent?: string } }[] }>;
  proposals?: { memberId: string; sends: { sentAt: string; expiresAt: string | null; signed?: unknown; declined?: unknown; voided?: unknown }[] }[];
  connector?: { alerts?: Record<string, unknown[]> };
}

/** What a member got between two times: conversations they opened, intros they sent, unlocks, new roles in their function. */
export function valueCounts(s: CountState, seedTracks: Map<string, { firstSeen: string; engagementId: string }> | null, fnOfEng: ((engId: string) => string | null) | null, memberId: string, fromIso: string, toIso: string): ValueCounts {
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  const inside = (iso?: string | null) => {
    const t = Date.parse(iso ?? "");
    return Number.isFinite(t) && t >= from && t < to;
  };
  const prof = s.profiles[memberId] ?? {};
  const fn = prof.function ?? functionOf(prof.title ?? "") ?? null;
  let roles = 0;
  if (seedTracks && fnOfEng && fn)
    for (const t of seedTracks.values()) if (inside(t.firstSeen) && fnOfEng(t.engagementId) === fn) roles++;
  return {
    conversations: (s.conversations ?? []).filter((c) => c.a === memberId && inside(c.createdAt)).length,
    invites: (s.seatInvites ?? []).filter((x) => x.by === memberId && inside(x.at)).length,
    unlocks: s.ledger.filter((l) => l.memberId === memberId && l.reason === "unlock" && inside(l.at)).length,
    roles,
    function: fn,
    companiesFree: s.ledger.filter((l) => l.memberId === memberId && l.reason === "unlock" && l.delta === 0 && !!l.ref?.endsWith(".identity") && inside(l.at)).length,
    notes: (s.pipeline?.[memberId]?.entries ?? []).filter((e) => inside(e.dates?.sent)).length,
    proposalsOut: (s.proposals ?? []).filter((p) => {
      if (p.memberId !== memberId) return false;
      const x = p.sends[p.sends.length - 1];
      return !!x && !x.signed && !x.declined && !x.voided && (x.expiresAt === null || Date.parse(x.expiresAt) > to);
    }).length,
    savedViews: (s.connector?.alerts?.[memberId] ?? []).length,
  };
}

/**
 * The trial's end as a loss in plain terms: what they used in it, and what locks when it ends.
 * `days`: whole days left (1: it ends tomorrow). "You opened 16 companies free and sent 3 notes;
 * 1 proposal is out." and "After your trial ends, a company costs 3 credits on Free, and your second saved view stops emailing."
 */
export function trialSummary(v: ValueCounts, days: number): { used: string | null; locks: string } {
  const did: string[] = [];
  if (v.companiesFree) did.push(`opened ${plural(v.companiesFree, "company", "companies")} free`);
  if (v.notes) did.push(`sent ${plural(v.notes, "note")}`);
  const out = v.proposalsOut ? `${plural(v.proposalsOut, "proposal")} ${v.proposalsOut === 1 ? "is" : "are"} out` : "";
  const used = did.length ? `You ${did.join(" and ")}${out ? `; ${out}` : ""}.` : out ? `${out.charAt(0).toUpperCase()}${out.slice(1)}.` : null;
  // Messaging audit M37: plainly what changes when the trial ends, never "cost 2 credits again" (which sounds like credits were spent).
  void days;
  const views = (v.savedViews ?? 0) >= 2 ? `, and your ${v.savedViews === 2 ? "second saved view stops" : "saved views after the first stop"} emailing` : "";
  return { used, locks: `After your trial ends, a company costs ${COMPANY_PRICE_SAY} on Free${views}.` };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The receipt's lines, only the ones with something in them. */
export function valueLines(v: ValueCounts): string[] {
  const out: string[] = [];
  if (v.roles) out.push(`${plural(v.roles, `new open ${v.function ? `${v.function} ` : ""}role`)} as they opened`);
  // Companies opened free first, by name of what they are; never "unlocks used" for opens that spent nothing (audit M37).
  if (v.companiesFree) out.push(`${plural(v.companiesFree, "company", "companies")} opened free`);
  else if (v.unlocks) out.push(`${plural(v.unlocks, "company or fact", "companies and facts")} opened`);
  if (v.conversations) out.push(`${plural(v.conversations, "conversation")} opened`);
  if (v.invites) out.push(`${plural(v.invites, "intro")} sent`);
  return out;
}

const listHtml = (lines: string[]) => mailList(lines);

const WHY = "You get this because you're a Merlin member with a plan. Merlin is a data exchange for fractional operators, from Revenue Nomad.";

function shell(subject: string, lead: string, bodyParts: string[], link: string) {
  const note = footerNote();
  return mailShell({ title: subject, preheader: lead.slice(0, 120), body: bodyParts.join("\n"), link, art: "plan", footer: [escHtml(WHY), note ? escHtml(note) : ""] });
}

const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
/** Pro framed by return, as the landing page says it. */
export const ONE_CLIENT = "One client pays for years of Pro.";

/**
 * What the trial emails say about the plans, for one member: `soon` (Proposals "Coming soon" for them, lib/soon.ts:
 * Close is sold as their own contracts sent and signed, never as proposals). A beta member gets the same
 * words and prices as everyone (no discount is listed anywhere).
 */
export interface PlanWords {
  soon?: boolean;
  /** Contracts "Coming soon" for them too (lib/soon.ts, owner 2026-12-15): no plan is sold with contracts or e-signature. */
  contractsSoon?: boolean;
  /** A founding account (lib/billing/founding.ts): Pro monthly is said at its founding price. Never for anyone else. */
  founding?: boolean;
}
/** Proposals and Contracts both coming soon: nothing about either is sold. */
const bothSoon = (w: PlanWords = {}) => !!w.soon && !!w.contractsSoon;
/** What Close adds, in a few words, for the emails. */
const closeWhat = (w: PlanWords = {}) => (bothSoon(w) ? "with everything in Pro and more workflows" : w.soon ? "with your own contracts sent and signed" : "with proposals sent and signed");
/** Pro sold as winning clients, without proposals (or contracts) while they are coming soon. */
const storyOf = (w: PlanWords = {}) => (bothSoon(w) ? PRO_STORY_BARE : closeHidden() ? PRO_STORY_PRO : w.soon ? PRO_STORY_SOON : PRO_STORY);

/** Monthly first (owner decision 2026-11-30), then yearly. `rateLine`: "Less than an hour of your time a month." when their rate says so. */
const priceWords = (rateLine: string | null, w: PlanWords = {}) =>
  `${w.founding ? `As a founding member, Pro is ${FOUNDING_PRICE_LINE}, or $${PRICES.year} a year.` : `Pro is $${PRICES.month} a month, or $${PRICES.year} a year, which is 2 months free.`}${closeHidden() ? "" : ` Ultra, ${closeWhat(w)}, is $${PRICES.closeMonth} a month or $${PRICES.closeYear} a year.`}${rateLine ? ` ${rateLine}` : ""}`;

/** What to keep, in the trial-ending emails: Pro by default, Close for an active Close user (lib/billing/rules.ts keepTier). */
const keepLine = (keep: Tier | undefined, w: PlanWords = {}) =>
  keep === "close"
    ? bothSoon(w)
      ? `After it ends you're on Free, unless you ${keepVerb("close")}. Ultra keeps everything you use now, with everything in Pro.`
      : w.soon
      ? `After it ends you're on Free, unless you ${keepVerb("close")}. You've been sending contracts for signature in Merlin: Ultra keeps them going, with everything in Pro.`
      : `After it ends you're on Free, unless you ${keepVerb("close")}. You've been building proposals in Merlin: Ultra keeps them going, drafted from your call, sent and signed, with everything in Pro.`
    : `After it ends you're on Free, unless you ${keepVerb("pro")}. Pro is how you win the client: ${lowerFirst(storyOf(w))}`;

/** The trial ends in `days` days (3, or 1 on the last day). `keep`: the plan it names (Pro unless they used Close for real). */
export function trialEndingEmail(o: { first: string; days: number; notLooking: boolean; rateLine: string | null; link: string; keep?: Tier } & PlanWords) {
  const first = oneLine(o.first).slice(0, 40) || "there";
  const when = o.days <= 1 ? "tomorrow" : `in ${o.days} days`;
  const subject = o.days <= 1 ? `Your ${TRIAL_NAME} ends tomorrow` : `Your ${TRIAL_NAME} ends in ${o.days} days`;
  const link = oneLine(o.link);
  const lead = o.notLooking
    ? `Nothing to do: when it ends you stay on Free, with your saved view and the weekly email. No card, no charge.`
    : keepLine(o.keep, o).replace("After it ends", "After that");
  const offer = o.notLooking ? `If your book fills up again later, Pro is a click away.` : `${priceWords(o.rateLine, o)} ${ONE_CLIENT}`;
  const text = [`Hi ${first},`, "", `Your Merlin ${TRIAL_NAME} ends ${when}.`, "", lead, "", offer, "", link, "", "--", WHY].join("\n");
  const html = shell(subject, lead, [mailH(escHtml(subject)), mailP(`Hi ${escHtml(first)},`), mailP(escHtml(lead)), mailCallout(escHtml(offer), "sand", "margin:0 0 24px"), mailButton(link, o.notLooking ? "Open Merlin" : keepWords(o.keep ?? "pro"), "margin:0 0 8px")], link);
  return { subject, text, html };
}

/**
 * The value receipt before the decision: 3 days before the trial ends (day 11 of 14), what it gave
 * them so far, then Choose Pro (or Keep Close). It takes the place of the 3-day note, so there is one email, not two.
 */
export function trialReceiptEmail(o: { first: string; days: number; counts: ValueCounts; rateLine: string | null; link: string; keep?: Tier } & PlanWords) {
  const first = oneLine(o.first).slice(0, 40) || "there";
  const lines = valueLines(o.counts);
  const subject = `Your ${TRIAL_NAME} ends in ${o.days} days`;
  const link = oneLine(o.link);
  const lead = lines.length ? "Here's what your trial gave you so far:" : `Your trial is still yours for a few days. ${storyOf(o)}`;
  // The loss in plain terms: what they used, and what locks when it ends.
  const sum = trialSummary(o.counts, o.days);
  const loss = [sum.used, sum.locks].filter(Boolean).join(" ");
  const after = `${keepLine(o.keep, o)} ${priceWords(o.rateLine, o)} ${ONE_CLIENT}`;
  const text = [`Hi ${first},`, "", lead, ...(lines.length ? lines.map((l) => `- ${l}`) : []), "", loss, "", after, "", link, "", "--", WHY].join("\n");
  const html = shell(
    subject,
    lead,
    [
      mailH(escHtml(subject)),
      mailP(`Hi ${escHtml(first)},`),
      mailP(escHtml(lead), lines.length ? "margin-bottom:8px;" : ""),
      ...(lines.length ? [listHtml(lines)] : []),
      mailP(escHtml(loss), "font-weight:700;"),
      mailP(escHtml(keepLine(o.keep, o))),
      mailCallout(escHtml(`${priceWords(o.rateLine, o)} ${ONE_CLIENT}`), "sand", "margin:0 0 24px"),
      mailButton(link, keepWords(o.keep ?? "pro"), "margin:0 0 8px"),
    ],
    link,
  );
  return { subject, text, html };
}

/** The trial ended: what it gave them, then the plans, monthly first (or, not looking, nothing to push). */
export function trialEndedEmail(o: { first: string; counts: ValueCounts; notLooking: boolean; rateLine: string | null; link: string } & PlanWords) {
  const first = oneLine(o.first).slice(0, 40) || "there";
  const lines = valueLines(o.counts);
  const subject = `Your ${TRIAL_NAME} is over`;
  const link = oneLine(o.link);
  const lead = `You're on Free now. Your credits, your saved view and the weekly email stay, and every morning your first move opens free, with all but rates, emails and phones. Nothing was charged.`;
  const got = lines.length ? "In your trial:" : null;
  const offer = o.notLooking
    ? `Not looking for a client right now? Free is the right plan. Pro is here when you are.`
    : `Pro is how you win the client: ${lowerFirst(storyOf(o))} ${priceWords(o.rateLine, o)} ${ONE_CLIENT} Credits run out? ${TOPUP_CREDITS} more are $${PRICES.topup}, once.`;
  const text = [`Hi ${first},`, "", lead, "", ...(got ? [got, ...lines.map((l) => `- ${l}`), ""] : []), offer, "", link, "", "--", WHY].join("\n");
  const html = shell(
    subject,
    lead,
    [mailH(subject), mailP(`Hi ${escHtml(first)},`), mailP(escHtml(lead)), ...(got ? [mailP(escHtml(got), "margin-bottom:8px;font-weight:700;"), listHtml(lines)] : []), mailP(escHtml(offer), "margin-bottom:24px;"), mailButton(link, o.notLooking ? "Open Merlin" : "See the plans", "margin:0 0 8px")],
    link,
  );
  return { subject, text, html };
}

/** A renewal: what the last period gave them. */
export function renewalEmail(o: { first: string; counts: ValueCounts; interval: "month" | "year"; link: string; tier?: Tier }) {
  const first = oneLine(o.first).slice(0, 40) || "there";
  const lines = valueLines(o.counts);
  // The plan they pay for, by name: Pro or Close.
  const name = paidName(o.tier);
  const subject = `Your ${o.interval} on Merlin ${name}`;
  const link = oneLine(o.link);
  const lead = `${name} renewed. Here's what the last ${o.interval} gave you.`;
  const none = `A quiet stretch. ${name} keeps watching your markets, and a pause is there in Plan and billing if your book is full.`;
  const text = [`Hi ${first},`, "", lead, "", ...(lines.length ? lines.map((l) => `- ${l}`) : [none]), "", link, "", "--", WHY].join("\n");
  const html = shell(subject, lead, [mailH(subject), mailP(`Hi ${escHtml(first)},`), mailP(escHtml(lead)), lines.length ? listHtml(lines) : mailP(escHtml(none)), mailButton(link, "Open Merlin", "margin:0 0 8px")], link);
  return { subject, text, html };
}

/**
 * A payment didn't go through (invoice.payment_failed), once until one is paid: update the card in Stripe's
 * portal, reached from Plan and billing. The plan carries on while Stripe tries again.
 */
export function paymentFailedEmail(o: { first: string; link: string; tier?: Tier }) {
  const first = oneLine(o.first).slice(0, 40) || "there";
  const name = paidName(o.tier);
  const subject = `Your payment for Merlin ${name} didn't go through`;
  const link = oneLine(o.link);
  const lead = `Your payment didn't go through. Update your card to keep ${name}.`;
  const body = `${name} carries on while the payment is tried again over the next few days. If it can't be paid, ${name} ends and you're on Free. Open Plan and billing and choose Update your card. It opens Stripe, where your card is kept. Merlin never sees it.`;
  const text = [`Hi ${first},`, "", lead, "", body, "", link, "", "--", WHY].join("\n");
  const html = shell(subject, lead, [mailH(escHtml(lead)), mailP(`Hi ${escHtml(first)},`), mailP(escHtml(body), "margin-bottom:24px;"), mailButton(link, "Update your card", "margin:0 0 8px")], link);
  return { subject, text, html };
}

/**
 * Pro bought during the Close trial, Close features used in it: 3 days before the trial ends and on
 * its last day, what stops then and how to keep it (Upgrade to Close, on the same subscription).
 */
export function closeEndingEmail(o: { first: string; days: number; endsOn: string; link: string }) {
  const first = oneLine(o.first).slice(0, 40) || "there";
  const when = o.days <= 1 ? "tomorrow" : `in ${o.days} days`;
  const subject = o.days <= 1 ? "Ultra stops tomorrow on your Pro plan" : `Ultra stops in ${o.days} days on your Pro plan`;
  const link = oneLine(o.link);
  const lead = `Your ${TRIAL_NAME} ends ${when}, on ${o.endsOn}. You're on Pro, so then ${CLOSE_STOPS}.`;
  const offer = `To keep them, upgrade to Ultra: $${PRICES.closeMonth} a month or $${PRICES.closeYear} a year, on the plan you have. Nothing else changes.`;
  const text = [`Hi ${first},`, "", lead, "", offer, "", link, "", "--", WHY].join("\n");
  const html = shell(subject, lead, [mailH(escHtml(subject)), mailP(`Hi ${escHtml(first)},`), mailP(escHtml(lead)), mailP(escHtml(offer), "margin-bottom:24px;"), mailButton(link, "Upgrade to Ultra", "margin:0 0 8px")], link);
  return { subject, text, html };
}
