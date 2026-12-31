"use client";

/**
 * Plans, only while billing is live (Me.plan is set; lib/billing). With billing off none of this
 * renders and the app is as it was.
 *
 *   BillingPage   Plan and billing (the account menu, Settings): the plan, trial days left, renew,
 *                 cancel, pause, the top-up, and invoices and the card in Stripe's portal.
 *   PlansHost     the plans sheet, opened with openPlans(from): the top bar's Upgrade, the account
 *                 menu, the trial, a second saved view, the full benchmarks, Slack and Claude limits,
 *                 out of credits. Free against Pro in plain words, monthly first (owner decision 2026-11-30).
 *   PlanPill      the top bar's way in: "Close trial · 12 days left" with Upgrade, or Upgrade to Pro.
 *   TrialBanner   the trial's last 3 days, over the table.
 *   UpgradeNote   one calm line where Free stops (with a lock), or, in the trial, where Pro is in use.
 *   ProTag, ProLock, ProRow   a Pro feature marked where it sits: on Free locked, with a lock and
 *                 "Pro" that opens the plans; in the trial "Pro · in your trial"; nothing on Pro.
 *
 * Prices and the plans show on every plan, the trial included: Pro can be bought any day of it, and
 * with more than 48 hours left nothing is charged until it ends (PlanView.firstChargeAt).
 * A member who said they aren't looking for a client hears the soft form: Free is a fine answer.
 */
import { step } from "./recorder";
import { checkoutDaysLine, endOn, endsClause, trialEnd, trialEndLine } from "@/lib/trialEnd";
import { HowThis } from "./HowThis";
import { ServiceIcon } from "../ui/ServiceIcon";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Me, PlanView, View } from "@/lib/tableTypes";
import { IconCheck, IconLock, IconX, useToast, spoken, Spoken, errorText, post } from "../ui/shared";
import { LeavingAsk } from "./LeavingAsk";
import type { LeavingReason } from "@/lib/leaving";
import { Sheet, useUi } from "./ui";
import { sendSignal } from "./ProOffer";
import { FEATURE_NAME } from "@/lib/radar/types";
import { FOUNDING_CARD_NOTE, FOUNDING_PRICE, FOUNDING_PRICE_LINE, FOUNDING_TAG, FOUNDING_TRIAL_DAYS } from "@/lib/billing/founding";
import { PLAN_ROWS, PRO_NO, featureRows, freeList, landingMoreRows, planCards, proLeavesOut, rowsSoon, type FeatureCell, type FreeCell } from "@/lib/billing/compare";
import { planShow } from "@/lib/soon";
import { NAMES_MONTH_MAX } from "@/lib/visitors/core";
import { COMPANY_PRICE, COMPANY_PRICE_SAY, OPEN_LINE, OPEN_SHORT, RATES_PRO } from "@/lib/tableFields";
import { AI_PACK_LINE, aboutMonthly, CLOSE_AI_LINE, CLOSE_PROPOSALS, CLOSE_STOPS, PACK_BUTTON, PRICES, TIER_NAME, TRIAL_DAYS, TRIAL_PROPOSALS, TRIAL_NAME, PRO_STORY, closeHidden, agentPlans, proStory, keepVerb, keepWords, paidName, planName } from "@/lib/billing/rules";

/**
 * The plan the trial nudges toward (PlanView.keep, lib/billing/rules.ts keepTier): Pro by default,
 * Close once the member is an active Close user in the trial. Its name and its button.
 */
const keepOf = (plan: PlanView): "pro" | "close" => (plan.keep === "close" ? "close" : "pro");
export const keepName = (plan: PlanView) => TIER_NAME[keepOf(plan)];
export const keepCta = (plan: PlanView) => keepWords(keepOf(plan));
/** Back from checkout: the plan just bought, by name ("Thanks. Close is yours."). */
export const paidThanks = (plan: PlanView | undefined) => {
  const name = paidName(plan?.paidTier ?? (plan?.name === "pro" ? plan.tier : null));
  return plan?.firstChargeAt || plan?.proStartsAt ? `${name} is yours. Nothing is charged until your trial ends.` : `${name} is yours.`;
};
/** "keep Close" or "choose Pro", in a sentence. */
export const keepSay = (plan: PlanView) => keepVerb(keepOf(plan));
/** The paid plan a subscription is on, paused or not: "Pro" or "Close" (PlanView.paidTier, else the tier now). */
export const paidOf = (plan: PlanView) => paidName(plan.paidTier ?? plan.tier);
/** The compare table's column that is the member's: Pro, or Ultra for a plan paid for as Close (the table always has all three). */
export const yourColumn = (plan: PlanView) => paidName(plan.tier);
import { EARN_ONE, PRO_COMPANIES_FREE, topupWords, useMarkTrialShowing, useTrialShowing } from "./nudges";
import "./billing.css";
import "./planCompare.css";
import "./leaving.css";
import { radioKeys, radioTab } from "./radioGroup";
import { NomadArt, Prop, Scene } from "../ui/fractions/lazy";
import { PageHead } from "../ui/system";

/** Where the plans were opened from: an upgrade moment. */
export type PlansFrom = "trial" | "views" | "bench" | "credits" | "slack" | "claude" | "radar" | "crystal" | "proposals" | "billing" | "locked" | "followup" | "looking";
type Ask = { from: PlansFrom; caught?: number; free?: boolean };

let asked: Ask | null = null;
const subs = new Set<() => void>();
const setAsk = (a: Ask | null) => {
  asked = a;
  subs.forEach((f) => f());
};
/** Open the plans sheet. `caught`: a second saved view's new roles in the last 30 days. `free`: "See what stays on Free", so that list leads. */
export function openPlans(from: PlansFrom, extra: { caught?: number; free?: boolean } = {}) {
  setAsk({ from, ...extra });
  sendSignal("pro_view", `plans_${from}`);
  step("plan", { stage: "plans_opened" });
}

/** "November 18", with the year when it isn't this one. */
const day = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
};
/** The same day words, for the Pro tags' lines elsewhere ("December 3"). */
export const planDay = day;
/** The trial's end in the one sentence every screen uses (lib/trialEnd.ts trialEndLine): "Your Close trial ends on December 14, in 3 days." */
export const endLine = (plan: PlanView) => trialEndLine(plan, TRIAL_NAME) ?? `Your ${TRIAL_NAME} ends on ${day(plan.trialEndsAt)}.`;
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

/** POST /api/billing. A Stripe address opens in this tab; anything else comes back as words. */
async function billing(op: string, extra: Record<string, unknown> = {}): Promise<{ url?: string; message?: string; error?: string }> {
  try {
    const r = await fetch("/api/billing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op, ...extra }) });
    return (await r.json().catch(() => ({ error: "That didn't go through. Try again in a moment." }))) as { url?: string; message?: string; error?: string };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
function useBilling() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (op: string, extra: Record<string, unknown> = {}, after?: () => Promise<void> | void) => {
    setBusy(op + String(extra.interval ?? ""));
    const r = await billing(op, extra);
    if (r.url) {
      window.location.assign(r.url);
      return;
    }
    setBusy(null);
    if (r.error) toast(r.error, true);
    else {
      if (r.message) toast(r.message);
      await after?.();
    }
  };
  return { busy, run };
}

/* ---------- Free against Pro ---------- */

/**
 * Free, Pro and Close, row by row (lib/billing/compare.ts, shared with the landing page's pricing).
 * In the app the agent row names no app (any agent connects, from Agent access) and saved views are lists; the Terms keep PLAN_ROWS as written.
 */
const IN_APP: Record<string, string> = { Claude: "Your agent", "Saved views": "Lists" };
/** The rows that came with alerts, workflows and Evidence Bank (the landing page's, from the same rules); the lists row reads as the alerts row. */
const MORE = new Map(landingMoreRows(true).map((r) => [r[0], r] as const));
export const ROWS = [
  ...PLAN_ROWS.map((r) => (r[0] === "Saved views" ? MORE.get("Alerts on your lists")! : IN_APP[r[0]] ? ([IN_APP[r[0]], ...r.slice(1)] as typeof r) : r)),
  ...["Workflows (Beta)", "Evidence Bank"].flatMap((k) => (MORE.has(k) ? [MORE.get(k)!] : [])),
];

/** A cell of the feature table: a check, a dash, or a few words. */
function Cell({ v }: { v: FeatureCell }) {
  if (v === true) return <span className="pc-yes" aria-label="Included"><IconCheck size={16} /></span>;
  if (v === false) return <span className="pc-no" aria-label="Not included">&ndash;</span>;
  return <span className={v === "Coming soon" ? "pc-soonword" : "pc-word"}>{v}</span>;
}

/**
 * Every feature, plan by plan (lib/billing/compare.ts featureRows): short labels with a check or a dash,
 * folded under "Compare every feature" so the cards above stay the decision. Ultra's column says
 * "Coming soon" while it isn't on sale. yours: the member's own line under it.
 */
export function CompareTable({ current, yours }: { current?: "free" | "pro" | "close"; yours?: string }) {
  const cards = planCards();
  const on = current;
  return (
    <details className="pc-more" data-compare>
      <summary className="pc-more-s">Compare every feature</summary>
      <div className="pc-table-wrap">
        <table className="pc-table">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Feature</span>
              </th>
              {cards.map((p) => (
                <th key={p.key} scope="col" className={on === p.key ? "on" : undefined}>
                  {p.name}
                  {p.soon ? <span className="pc-th-soon">Coming soon</span> : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {featureRows().map(([what, ...cells]) => (
              <tr key={what}>
                <th scope="row">{what}</th>
                {cells.map((c, i) => (
                  <td key={cards[i].key} data-cap={cards[i].name}>
                    <Cell v={c} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {yours ? (
        <p className="tp-small muted bl-check">
          <IconCheck size={13} /> {yours}
        </p>
      ) : null}
    </details>
  );
}

/** "See what stays on Free", in the trial's last days: two short lists, what stays and what needs Pro (compare.ts freeList). */
function FreeTable() {
  const { stays, pro } = freeList();
  const part = (xs: [string, FreeCell][]) =>
    xs.map(([what, v]) => (
      <tr key={what}>
        <th scope="row">{what}</th>
        <td>
          {v === "lock" ? (
            <span className="pc-lock" role="img" aria-label={`Needs ${TIER_NAME.pro}`}>
              <IconLock size={14} />
            </span>
          ) : (
            <Cell v={v} />
          )}
        </td>
      </tr>
    ));
  return (
    <table className="pc-table pc-free" data-free-list>
      <tbody>{part(stays)}</tbody>
      <tbody>
        <tr>
          <th scope="rowgroup" colSpan={2} className="pc-free-h">
            What needs Pro
          </th>
        </tr>
        {part(pro)}
      </tbody>
    </table>
  );
}

/* ---------- the Pro welcome on Home ---------- */

/**
 * Once, on Home, right after the plan became Pro (PlanView.proWelcome). A short card (owner, Dec 15,
 * 2026: the long list was "hideous"): the plan's tab, "You're on Pro. Every part of Merlin is open to you.", one
 * line and Got it; what opened up, in the plans' own words, sits behind "What Pro opens". "Got it" puts it away for good (the noticeSeen
 * action, kept with the plan's notices like the trial-ended card). The plans sheet keeps its own.
 */
export function ProWelcome({ plan, onSeen, find }: { plan: PlanView; onSeen: () => void; find?: { href?: string; go: () => void } }) {
  // What their tier adds over Free, from the comparison's own rows (the ones that differ). Close: its own column.
  // Close hidden: Pro has what Close had that is live. "Coming soon" rows are left out (nothing opened there), and so are Close's own ("Close only" on Pro).
  const close = plan.tier === "close" || closeHidden();
  const opened = rowsSoon(ROWS)
    .map(([what, free, pro, cl]) => [what, free, close ? cl : pro] as const)
    .filter(([, free, got]) => free !== got && got !== "Coming soon" && got !== PRO_NO);
  const name = planName(plan);
  return (
    <section className="bl-hello" aria-labelledby="bl-hello-h">
      <img className="bl-hello-art" src="/brand/skin/garden/garden-dark.svg" alt="" aria-hidden="true" />
      <div className="bl-hello-t">
        <span className="bl-hello-tab">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M8 1.5l1.9 4.1 4.6.5-3.4 3.1.9 4.5L8 11.4l-4 2.3.9-4.5L1.5 6.1l4.6-.5z" fill="currentColor" />
          </svg>
          {name}
        </span>
        <h2 className="bl-hello-h" id="bl-hello-h">
          {plan.proStartsAt ? (
            <>
              You&apos;re on {name}.<br />
              It starts <em>{day(plan.proStartsAt)}</em>.
            </>
          ) : (
            <>
              You&apos;re on {name}.<br />
              Everything here is <em>yours</em>.
            </>
          )}
        </h2>
        <p className="bl-hello-story">
          {plan.proStartsAt ? `${name} starts when your trial ends.` : "Every company, seat, rate and person is open to you."}
        </p>
        <div className="bl-hello-acts">
          {find ? (
            <button
              type="button"
              className="btn bl-hello-go"
              onClick={() => {
                onSeen();
                find.go();
              }}
            >
              Find companies
            </button>
          ) : null}
          <button type="button" className="btn bl-hello-ok" onClick={onSeen}>
            Got it
          </button>
        </div>
        <HowThis label={`What ${name} opens`}>
          <ul className="bl-hello-list">
            {opened.map(([what, , pro]) => (
              <li key={what}>
                <b>{what}.</b> {pro}
              </li>
            ))}
          </ul>
        </HowThis>
      </div>
    </section>
  );
}

/* ---------- the plans sheet ---------- */

const TITLE: Record<PlansFrom, string> = {
  trial: keepWords("pro"),
  views: "Watch a second market",
  bench: "See the full benchmarks",
  credits: "More credits",
  slack: "Every alert in Slack",
  claude: "Claude without the daily cap",
  radar: `${FEATURE_NAME} as it happens`,
  crystal: "All 3 moves open",
  followup: "Follow-ups drafted for you",
  looking: "See who looked at you",
  locked: "Every company open",
  proposals: "Send it and get it signed",
  billing: "Plans",
};
/** Pro sold as winning clients (rules.ts PRO_STORY), with nothing hidden or coming soon. */
export const VALUE_LINE = PRO_STORY;
/** The same as shown now (rules.ts proStory: Close hidden, Proposals coming soon). Every screen draws this one. */
export const valueLine = () => proStory();

function leadFor(plan: PlanView, a: Ask): string {
  if (plan.name === "trial") {
    const ends = endLine(plan);
    if (plan.notLooking) return `${ends} Nothing to do: you stay on Free, with no charge. Pro is here for when you want it, and it pauses any month your book is full.`;
    if ((a.from === "trial" || a.from === "billing") && closeHidden())
      return `${ends} Choose Pro now and it starts straight after, with nothing to do that day.`;
    if (a.from === "trial" || a.from === "billing")
      return keepOf(plan) === "close"
        ? `${ends} All of Ultra is yours until then. You've been building proposals in Merlin: keep Ultra now and it carries straight on after, with nothing to do that day.`
        : planShow().soon.includes("contracts")
          ? `${ends} Choose Pro now and it starts straight after, with nothing to do that day.`
          : `${ends} Choose Pro now and it starts straight after, with nothing to do that day. Sending for signature and the rest of Ultra stop then, unless you keep Ultra.`;
    if (a.from === "credits") return `${OPEN_SHORT} Pro adds ${plan.prices.proCredits} credits each paid month for them, on top of what you earn. They start with your first paid month.`;
    return `${leadFor({ ...plan, name: "free", notLooking: false }, a)} It's yours in the trial. ${ends}`;
  }
  if (plan.notLooking) return "Not looking for a client right now? Free is a fine plan. Pro is here for when you are, and it pauses any month your book is full.";
  if (a.from === "views")
    return a.caught
      ? `A second view here would have caught ${a.caught} new ${a.caught === 1 ? "role" : "roles"} in the last 30 days. Free keeps one view; Pro keeps one for every market you work, with alerts as roles open.`
      : "Free keeps one saved view. Pro keeps one for every market you work, with alerts as roles open.";
  if (a.from === "bench") return "Rates are on Pro: the median and the range, by function and by client size.";
  if (a.from === "credits") return `Buy ${plan.prices.topupCredits} credits once, or get Pro. ${OPEN_SHORT}`;
  if (a.from === "slack" && planShow().freeSlack) return "Free posts one company a day to Slack, name hidden, and the weekly roles. Pro posts every company, with names.";
  if (a.from === "slack") return "Free posts the weekly roles to Slack. Pro posts every alert: messages, your seats, and new roles as they open.";
  if (a.from === "claude") return `Agent access is on ${agentPlans()}. Move to Pro to connect your assistant, such as Claude, with no daily cap.`;
  if (a.from === "radar") return `Free opens your first move each day, with all but rates, emails and phones. ${OPEN_SHORT} Pro opens all 3 moves, names your whole ${FEATURE_NAME}, and posts signals to Slack as they happen.`;
  if (a.from === "crystal") return `Free opens your first move each day, with all but rates, emails and phones. ${OPEN_SHORT} Pro opens all 3 moves and names your whole ${FEATURE_NAME}.`;
  if (a.from === "followup") return `Pro drafts every follow-up and outreach to any company. ${OPEN_SHORT}`;
  if (a.from === "looking") return `Pro names ${NAMES_MONTH_MAX.pro} companies a month that looked at you.`;
  if (a.from === "locked") return `On Free a company opens for ${COMPANY_PRICE_SAY}. ${OPEN_SHORT}`;
  // Proposals and Contracts coming soon (owner, 2026-12-15): nothing sells either, so the plan line is the plain one.
  if (a.from === "proposals" && planShow().soon.includes("proposals") && planShow().soon.includes("contracts")) return valueLine();
  if (a.from === "proposals" && closeHidden()) return `Pro sends your own contracts for e-signature, and gets them signed. ${OPEN_SHORT}`;
  if (a.from === "proposals" && planShow().soon.includes("proposals")) return "Sending your own contracts for e-signature is on Ultra: Merlin places where everyone signs, sends it, and tells you when they open it.";
  if (a.from === "proposals")
    return plan.hadTrial || plan.name !== "free"
      ? "Building proposals in Merlin is on Ultra: new ones, from Merlin's templates or your own. It drafts them from your call, opens your own templates and contracts, and sends them for e-signature. Your proposals and saved templates are kept, and come back when you upgrade."
      : `Your ${TRIAL_DAYS}-day trial is Ultra: build proposals, save your own templates, draft from your call, send, and get it signed. After it, building proposals is on Ultra.`;
  return valueLine();
}

/**
 * The three plans side by side, yearly or monthly: Free, Pro and Close, each with its price and
 * one line on what you get. Buying starts Checkout; a member already paying moves between Pro and
 * Close on the same subscription (the tier op, prorated). From a Close moment (proposals) Close
 * leads. In the trial (which is Close) the Pro card lists what Pro leaves out (PRO_LEAVES_OUT), so
 * choosing Pro says what stops when the trial ends.
 */
/** The trial's full length for this member: the founding trial for a founding account (lib/billing/founding.ts). */
const trialDaysOf = (plan: PlanView) => (plan.founding ? FOUNDING_TRIAL_DAYS : TRIAL_DAYS);

export function PlanCards({ plan, from, looking = false, onDone, chargeSaid }: { plan: PlanView; from: PlansFrom; /** Who's looking is on for them (Me.visitors): each plan says its names. */ looking?: boolean; onDone?: () => void; /** The plan status card above already says when the first charge is: the trial's note is not repeated. */ chargeSaid?: boolean }) {
  const { busy, run } = useBilling();
  // Monthly first, for everyone (owner decision 2026-11-30): never a remembered yearly default. Checkout takes what is selected.
  const [interval, setBilled] = useState<"year" | "month">("month");
  // Checkout applies no discount on its own: a code is typed in Stripe's promotion code box there.
  const buy = (tier: "pro" | "close") => run("checkout", { interval, tier, from }, onDone);
  // A move between Pro and Close charges (or credits) the card at once: first the confirm step, with what today costs (Stripe's preview, else the plain difference).
  const [moveAsk, setMoveAsk] = useState<{ tier: "pro" | "close"; words: string | null } | null>(null);
  const move = (tier: "pro" | "close") => run("tier", { tier }, async () => (setMoveAsk(null), await onDone?.()));
  const askMove = async (tier: "pro" | "close") => {
    setMoveAsk({ tier, words: null });
    const r = await billing("tierPreview", { tier });
    setMoveAsk((a) => (a && a.tier === tier ? { tier, words: r.message ?? r.error ?? null } : a));
  };
  // Paying now (not in the trial): the other paid tier is a move on the same subscription.
  const paying = plan.subscribed && plan.name === "pro";
  // In the trial the lead plan (its tag, the highlight and the primary button) is the one the trial nudges toward: Pro, or Close for an active Close user.
  const lead: "pro" | "close" = closeHidden() ? "pro" : from === "proposals" ? "close" : plan.name === "trial" ? keepOf(plan) : plan.tier === "pro" ? "close" : "pro";
  const yearly = interval === "year";
  // The founding price shows on Pro monthly only, and only for a founding account (PlanView.founding).
  const founding = (key: string) => !!plan.founding && key === "pro" && !yearly;
  // Free, Pro and Ultra, always three (lib/billing/compare.ts planCards): Ultra "Coming soon" with no price or button while it isn't on sale.
  const plans = planCards(undefined, looking);
  // The trial reads as Pro while Ultra isn't on sale (it carries what Pro has); a plan paid for as Close before is Ultra, and theirs.
  const tierOn = plan.name === "pro" ? (plan.tier === "close" ? "close" : "pro") : null;
  return (
    <>
      <div className="pc-top">
        <div className="bl-interval pc-interval" role="radiogroup" aria-label="Billed" onKeyDown={radioKeys}>
          {(["month", "year"] as const).map((k, i) => (
            <button key={k} type="button" role="radio" aria-checked={interval === k} tabIndex={radioTab(i, interval === "month" ? 0 : 1)} className={`chip${interval === k ? " chip-on" : ""}`} onClick={() => setBilled(k)}>
              {k === "year" ? "Yearly, 2 months free" : "Monthly"}
            </button>
          ))}
        </div>
      </div>
      <div className="bl-plans bl-plans-3 pc-grid" role="list" aria-label="Plans">
        {plans.map((p) => {
          const mine = p.key === "free" ? plan.name === "free" : paying && tierOn === p.key;
          const paid = p.key !== "free";
          // Ultra can't be bought while it is coming soon, by anyone (the server refuses it too). A member already on it keeps "Your plan".
          const offered = !p.soon && (p.key !== "close" || plan.closeOpen || mine);
          const label =
            p.key === "free"
              ? null
              : mine
                ? "Your plan"
                : paying
                  ? p.key === "close"
                    ? `Upgrade to ${p.name}`
                    : `Switch to ${p.name}`
                  : `Choose ${p.name}`;
          const op = `${paying ? "tier" : "checkout"}${paying ? "" : interval}`;
          const isLead = paid && p.key === lead && !p.soon;
          return (
            <div key={p.key} role="listitem" className={`bl-plan bl-plan-${p.key}${isLead ? " bl-plan-lead" : ""}${mine ? " mine" : ""} pc-card${p.soon ? " pc-soon" : ""}`} data-plan-card={p.key} {...(p.soon ? { "data-soon": "" } : {})}>
              {isLead && !mine ? <span className="bl-plan-tag">{founding(p.key) ? FOUNDING_TAG : p.key === "close" && plan.name !== "trial" ? "Wins the client" : "Most chosen"}</span> : null}
              <p className="bl-plan-h pc-name">{p.name}</p>
              {p.soon ? (
                <p className="pc-price pc-price-soon">Coming soon</p>
              ) : (
                <p className="bl-plan-price pc-price num">
                  {usd(yearly ? p.year : founding(p.key) ? FOUNDING_PRICE : p.month)}
                  {paid && <span> {yearly ? "a year" : "a month"}</span>}
                </p>
              )}
              {/* A founding account (lib/billing/founding.ts): Pro monthly at $29 for 12 months, then $59. Nobody else sees it. */}
              {founding(p.key) && (
                <p className="bl-plan-note" data-founding-price>
                  {FOUNDING_CARD_NOTE}
                </p>
              )}
              {!p.soon && paid && yearly && (
                <p className="bl-plan-note" data-year-month={p.key}>
                  Billed once a year, {aboutMonthly(p.year)}.
                </p>
              )}
              {/* What the plan gives, in one short line (the tester's three currencies at once, Dec 12): never stacked rules. */}
              <p className="pc-allow" data-allowance={p.key}>{p.allowance}</p>
              <ul className="pc-list">
                {p.items.map((x) => (
                  <li key={x}>
                    <IconCheck size={16} />
                    <span>{x}</span>
                  </li>
                ))}
              </ul>
              {p.key === "pro" && plan.name === "trial" && proLeavesOut().length > 0 && (
                <div className="bl-plan-out" data-pro-leaves-out>
                  <p className="bl-plan-out-h">Not in {TIER_NAME.pro}, only in {TIER_NAME.close}:</p>
                  <ul>
                    {proLeavesOut().map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}
              {p.key === "close" && !p.soon && !planShow().soon.includes("proposals") && (
                plan.name === "trial" || plan.ai?.trial ? (
                  // In the trial the card says what the trial gives, with how many are left, then what Ultra gives after it.
                  <>
                    <p className="bl-plan-ai" data-close-ai data-close-ai-trial>
                      {aiAllowanceLine(plan)}
                    </p>
                    <p className="bl-plan-note bl-plan-pack" data-close-ai-after>
                      {CLOSE_AFTER_TRIAL}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="bl-plan-ai" data-close-ai>
                      {CLOSE_AI_LINE}
                    </p>
                    <p className="bl-plan-note bl-plan-pack" data-ai-pack>
                      {AI_PACK_LINE}
                    </p>
                  </>
                )
              )}
              <div className="pc-act">
                {label && offered && paying && !mine && plan.moveWaits ? (
                  <p className="bl-plan-note pc-note" data-move-waits>You can change your plan when your year renews on {day(plan.moveWaits)}.</p>
                ) : label && offered && paying && !mine && plan.renewing && !plan.payFailed ? (
                  // The invoice on its way names the plan they have: a move waits for it (the server refuses it too).
                  <p className="bl-plan-note pc-note" data-move-waits>You can change your plan once your payment goes through.</p>
                ) : label && offered ? (
                  <button
                    type="button"
                    className={`btn bl-plan-btn${isLead && !mine ? " btn-pine" : ""}`}
                    disabled={!!busy || mine}
                    aria-busy={busy === op}
                    aria-label={mine ? `${p.name} is your plan` : `${label}: ${p.items.join(", ")}`}
                    onClick={() => (paying ? void askMove(p.key as "pro" | "close") : buy(p.key as "pro" | "close"))}
                  >
                    {busy === op ? (paying ? "Changing" : "Opening checkout") : label}
                  </button>
                ) : p.key === "free" ? (
                  <p className="bl-plan-note pc-note">{plan.name === "free" ? "Your plan" : plan.name === "trial" ? "Where you land when the trial ends, with no card" : "Where you land if you cancel"}</p>
                ) : p.soon ? null : (
                  <p className="bl-plan-note pc-note">Opens soon</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {moveAsk && paying && (
        <div className="bl-tierask" role="dialog" aria-label={moveAsk.tier === "close" ? "Upgrade to Ultra" : "Switch to Pro"} data-tier-confirm={moveAsk.tier}>
          <p className="cr-note" role="status">
            {moveAsk.words ?? "Checking what this costs today."}
          </p>
          <div className="bl-acts">
            <button type="button" className="btn btn-pine" disabled={!!busy || !moveAsk.words} aria-busy={busy === "tier"} onClick={() => move(moveAsk.tier)}>
              {busy === "tier" ? "Changing" : moveAsk.tier === "close" ? "Upgrade to Ultra" : "Switch to Pro"}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setMoveAsk(null)}>
              Keep {paidOf(plan)}
            </button>
          </div>
        </div>
      )}
      {yearly && plan.annualLine ? <p className="bl-charge">{plan.annualLine}</p> : null}
      {plan.name === "trial" && !(chargeSaid && plan.firstChargeAt) && (
        <p className="bl-charge" role="note">
          <IconCheck size={14} />
          {plan.firstChargeAt
            ? `${closeHidden() ? "" : "Your trial is Ultra. "}You won't be charged until it ends on ${day(plan.firstChargeAt)}, and you keep every day of it.${checkoutDaysLine(plan.firstChargeAt, trialDaysOf(plan)) ? ` ${checkoutDaysLine(plan.firstChargeAt, trialDaysOf(plan))}` : ""}`
            : `${endLine(plan)} A plan you choose now is charged today, and carries on without a break.`}
        </p>
      )}
    </>
  );
}

/**
 * The proposal pack: 10 more proposals for $15, once (POST /api/billing/ai-pack). On Close and the trial a
 * button; anyone else is shown the Close upgrade instead. Nothing until its price is set up.
 */
/** The proposal pack is offered: Stripe has its price, and Proposals is live (nothing while it is coming soon, lib/soon.ts). Its card and its line follow this one test. */
export const aiPackShown = (plan: PlanView) => !!plan.aiPack && !planShow().soon.includes("proposals");
/** New proposals left (PlanView.ai) is said only while Proposals is live: never "15 of 15 proposals left" beside a Coming soon page. */
export const aiLeftShown = (plan: PlanView | undefined | null): plan is PlanView & { ai: NonNullable<PlanView["ai"]> } => !!plan?.ai && !planShow().soon.includes("proposals");

/**
 * What the member's plan includes, in the numbers the API returns (PlanView.ai, lib/proposals/aiUsage.ts aiMeter).
 * In the Close trial that is the trial's few in all, with how many are left: never the paid plan's "15 a month".
 */
/** Under the trial's own count on the Close card: what the plan gives once it is bought. */
export const CLOSE_AFTER_TRIAL = `After your trial, ${TIER_NAME.close} drafts ${CLOSE_PROPOSALS} new proposals a month.`;

export function aiAllowanceLine(plan: Pick<PlanView, "name" | "ai">): string {
  if (plan.ai?.trial) return `Merlin drafts ${plan.ai.of} ${plan.ai.of === 1 ? "proposal" : "proposals"} in your trial from your calls. ${plan.ai.left} left.`;
  if (plan.name === "trial") return `Merlin drafts ${TRIAL_PROPOSALS} proposals in your trial from your calls.`;
  return `${CLOSE_AI_LINE}.`;
}

export function AiPackLine({ plan }: { plan: PlanView }) {
  const toast = useToast();
  const trial = !!plan.ai?.trial || plan.name === "trial";
  const [busy, setBusy] = useState(false);
  if (!aiPackShown(plan)) return null;
  const buy = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/billing/ai-pack", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (j.url) return window.location.assign(j.url);
      toast(errorText(r.status, j.error, "That didn't go through. Try again in a moment."), true);
    } catch {
      toast("Merlin couldn't be reached. Check your connection and try again.", true);
    }
    setBusy(false);
  };
  return (
    <div className="bl-topup" data-ai-pack-buy>
      <p className="bl-topup-t">
        <strong data-ai-allowance={trial ? "trial" : "month"}>{aiAllowanceLine(plan)}</strong> {plan.canClose ? AI_PACK_LINE : "On Ultra."}
      </p>
      {plan.canClose ? (
        <button type="button" className="btn btn-sm" disabled={busy} aria-busy={busy} onClick={() => void buy()}>
          {busy ? "Opening checkout" : PACK_BUTTON}
        </button>
      ) : (
        <button type="button" className="btn btn-sm btn-pine" onClick={() => openPlans("proposals")}>
          See the Ultra plan
        </button>
      )}
    </div>
  );
}

export function TopupLine({ plan, emphasis }: { plan: PlanView; emphasis?: boolean }) {
  const { busy, run } = useBilling();
  if (!plan.topup) return null;
  return (
    <div className={`bl-topup${emphasis ? " on" : ""}`}>
      <p className="bl-topup-t">
        <strong>
          {plan.prices.topupCredits} credits for {usd(plan.prices.topup)}.
        </strong>{" "}
        Once, on any plan. They don&apos;t expire.
      </p>
      <button type="button" className={`btn btn-sm${emphasis ? " btn-pine" : ""}`} disabled={!!busy} aria-busy={busy === "topup"} onClick={() => run("topup")}>
        {busy === "topup" ? "Opening checkout" : `Buy ${plan.prices.topupCredits} credits`}
      </button>
    </div>
  );
}

function PricingSheet({ plan, a, onClose, looking }: { plan: PlanView; a: Ask; onClose: () => void; looking: boolean }) {
  // The plans show on the trial too, any day of it: bought then, nothing is charged until it ends (PlanView.firstChargeAt).
  const onPro = plan.name === "pro";
  // On Pro (not Close): Close is still there to move to.
  // Bought during the Close trial (not charged yet): Close is a move on the same subscription too, so its Close carries on.
  const canMove = onPro && plan.tier === "pro" && (!plan.proStartsAt || !!plan.closeFromTrial) && !closeHidden();
  const trial = plan.name === "trial";
  // "Your trial ends soon" only in the trial's last 3 days: on day 1 it would read as a countdown.
  const title = a.free ? "What stays on Free" : plan.notLooking && a.from === "trial" ? (plan.ending ? "Your trial ends soon" : "Plans") : trial && (a.from === "billing" || a.from === "trial") ? keepCta(plan) : TITLE[a.from];
  return (
    <Sheet title={title} onClose={onClose} dialog className="bl-sheet">
      <div className="bl-sheet-in">
        {/* The Pro welcome: The keep (Fractions, quiet, on its white field), the trail ending at its door, violets on the hill. The scene's one home, and the only violet in the app. */}
        {onPro ? <Scene kind="castle" pro on="white" className="bl-welcome-art" /> : null}
        {a.free ? <FreeTable /> : (
        <p className="bl-lead">
          {onPro
            ? plan.proStartsAt
              ? `You're on ${planName(plan)}. It starts with its first charge on ${day(plan.proStartsAt)}, when your trial ends.`
              : plan.tier === "close" || closeHidden()
                ? `You're on ${planName(plan)}. Every part of Merlin is open to you.`
                : `You're on Pro. Ultra adds proposals drafted from your call, sent and signed${plan.closeUntil ? `, and it's yours until ${day(plan.closeUntil)}` : ""}.`
            : leadFor(plan, a)}
        </p>
        )}
        {!onPro && a.from === "credits" && <TopupLine plan={plan} emphasis />}
        {(!onPro || canMove || plan.subscribed) && <PlanCards plan={plan} from={a.from} looking={looking} onDone={onClose} />}
        {/* Open data on paid plans: the one line, on every plans sheet, small under the cards. */}
        <p className="pc-foot">{OPEN_LINE}</p>
        {a.free ? null : <CompareTable current={plan.name === "pro" ? plan.tier : plan.name === "free" ? "free" : undefined} />}
        {!onPro && a.from !== "credits" && <TopupLine plan={plan} />}
        <div className="bl-sheet-foot">
          <p className="tp-small muted">
            {trial && plan.firstChargeAt
              ? `Cancel before ${day(plan.firstChargeAt)} and nothing is charged. After that, ${closeHidden() ? "Pro cancels or pauses" : "Pro and Ultra cancel or pause"} any month.`
              : onPro
                ? `${planName(plan)} cancels or pauses any month, and Free stays free.`
                : `${closeHidden() ? "Pro cancels or pauses" : "Pro and Ultra cancel or pause"} any month, and Free stays free.`}
          </p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            {plan.name === "free" ? "Stay on Free" : "Done"}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/** The plans sheet, mounted once by the app. Opens with openPlans(). */
export function PlansHost({ me }: { me: Me }) {
  const a = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => asked,
    () => null,
  );
  // ?plans=1 in the address (an email's or the radar's link): the plans open once.
  useEffect(() => {
    if (!me.plan) return;
    const q = new URLSearchParams(window.location.search);
    if (q.get("plans") === "1") {
      const from = q.get("from") ?? "";
      openPlans((["trial", "views", "bench", "credits", "slack", "claude", "radar", "crystal", "proposals", "locked", "looking"] as string[]).includes(from) ? (from as PlansFrom) : me.plan.name === "trial" ? "trial" : "billing");
      try {
        const u = new URL(window.location.href);
        u.searchParams.delete("plans");
        u.searchParams.delete("from");
        window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
      } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!a || !me.plan) return null;
  return <PricingSheet plan={me.plan} a={a} looking={!!me.visitors} onClose={() => setAsk(null)} />;
}

/* ---------- the top bar's way in ---------- */

/**
 * Always one tap from Pro, in the top bar next to the credits: on the trial "Close trial · 12 days
 * left" with Upgrade (stronger in its last 3 days), on Free "Upgrade to Pro", nothing on Pro.
 * Phones get a short "Upgrade" chip. Nothing while billing is off. Mounted in the top bar (TopBar.tsx).
 */
export function PlanPill({ plan, phone }: { plan?: PlanView; phone?: boolean }) {
  // One nudge at a time: while the trial's own line is on screen (the trial nudge or banner), it carries Keep Pro and the pill steps back.
  const trialLine = useTrialShowing();
  if (!plan) return null;
  // Pro members have nothing to upgrade to: the pill isn't there.
  if (plan.name === "pro") return null;
  if (plan.name === "trial" && trialLine) return null;
  if (plan.name === "trial") {
    const left = trialEnd(plan)?.left ?? "";
    const cls = `tp-plan tp-plan-trial${plan.ending ? " end" : ""}`;
    const label = `${TRIAL_NAME}, ${left}. Upgrade to Pro`;
    if (phone)
      return (
        <button type="button" className={`${cls} tp-plan-phone`} onClick={() => openPlans("trial")} aria-label={label} title={`${TRIAL_NAME}, ${left}`}>
          <PhoneWords />
        </button>
      );
    return (
      <button type="button" className={cls} onClick={() => openPlans("trial")} aria-label={label} title={endLine(plan)}>
        <span className="tp-plan-t">
          {TRIAL_NAME} · <span className="num">{left}</span>
        </span>
        <span className="tp-plan-go">Upgrade</span>
      </button>
    );
  }
  return (
    <button type="button" className={`tp-plan tp-plan-free${phone ? " tp-plan-phone" : ""}`} onClick={() => openPlans("billing")} aria-label="Upgrade to Pro">
      {phone ? <PhoneWords /> : "Upgrade to Pro"}
    </button>
  );
}
/** The phone chip's words: "Upgrade", "Go Pro" on narrower phones (billing.css). Under 370px the chip gives way; the menu's first item is Upgrade to Pro. */
const PhoneWords = () => (
  <>
    <span className="tp-plan-long">Upgrade</span>
    <span className="tp-plan-short">Go Pro</span>
  </>
);

/* ---------- a payment that didn't go through ---------- */

/** Stripe's portal, where the card is updated. Words back on a refusal. */
function usePortal() {
  const { busy, run } = useBilling();
  return { busy: busy === "portal", open: () => run("portal") };
}

/**
 * PlanView.payFailed: "Your payment didn't go through. Update your card", over every page, until the
 * payment goes through (or the plan ends). The button opens Stripe's portal.
 */
export function PaymentBanner({ plan }: { plan?: PlanView }) {
  const portal = usePortal();
  if (!plan?.payFailed) return null;
  const name = paidOf(plan);
  return (
    <div className="tp-strip bl-banner bl-banner-pay" role="alert" data-pay-failed>
      <span className="tp-strip-t">
        <strong>Your payment didn&apos;t go through. Update your card</strong>
        {plan.payFailed.retrying ? ` to keep ${name}. It's tried again over the next few days, and ${name} carries on meanwhile.` : ` to keep ${name}.`}
      </span>
      <span className="tp-strip-acts">
        <button type="button" className="btn btn-sm btn-pine" disabled={portal.busy} aria-busy={portal.busy} onClick={portal.open}>
          {portal.busy ? "Opening" : "Update your card"}
        </button>
      </span>
    </div>
  );
}

/**
 * PlanView.closeEnding: Pro bought during the Close trial, Close used in it, the trial's last 3 days.
 * What stops when it ends, by name, and Upgrade to Close (the plans, with the confirm step).
 */
export function CloseEndingBanner({ plan }: { plan?: PlanView }) {
  if (!plan?.closeEnding) return null;
  const e = endOn(plan.closeEnding.at);
  const when = e ? endsClause(e) : `on ${day(plan.closeEnding.at)}`;
  return (
    <div className="tp-strip bl-banner bl-banner-pay" role="status" data-close-ending>
      <span className="tp-strip-t">
        <strong>Your {TRIAL_NAME} ends {when}.</strong> You&apos;re on Pro, so then {CLOSE_STOPS}. Upgrade to Ultra to keep them.
      </span>
      <span className="tp-strip-acts">
        <button type="button" className="btn btn-sm btn-pine" onClick={() => openPlans("proposals")}>
          Upgrade to Ultra
        </button>
      </span>
    </div>
  );
}

/* ---------- the trial banner ---------- */

const BANNER_KEY = "tp_trial_banner";
/** "12 unlocks used and 3 conversations opened": the receipt's lines in one sentence. */
const receiptWords = (lines: string[]) => (lines.length > 1 ? `${lines.slice(0, -1).join(", ")} and ${lines[lines.length - 1]}` : lines[0] ?? "");
/**
 * The trial's last 3 days (from day 11 of 14), over the table: the value receipt, what the trial
 * gave them so far, with Keep Pro. Closed with the X, it stays closed for that trial (one time).
 */
export function TrialBanner({ plan }: { plan?: PlanView }) {
  const end = plan?.trialEndsAt ?? "";
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    try {
      setClosed(localStorage.getItem(BANNER_KEY) === end || sessionStorage.getItem(BANNER_KEY) === end);
    } catch {}
  }, [end]);
  useMarkTrialShowing(!!plan?.ending && !closed);
  if (!plan || !plan.ending || closed) return null;
  const close = () => {
    setClosed(true);
    try {
      localStorage.setItem(BANNER_KEY, end);
    } catch {}
  };
  const ends = endLine(plan);
  // The loss in plain terms when the server has it (PlanView.summary), else what it gave so far.
  const got = plan.summary ? ` ${[plan.summary.used, plan.summary.locks].filter(Boolean).join(" ")}` : plan.receipt?.length ? ` So far: ${receiptWords(plan.receipt)}.` : "";
  return (
    <div className="tp-strip bl-banner" role="status">
      <span className="bl-banner-tag" aria-hidden>
        {TRIAL_NAME}
      </span>
      <span className="tp-strip-t">
        {plan.notLooking ? (
          <>{ends} Nothing to do: you stay on Free, with no charge.</>
        ) : plan.summary ? (
          <>
            {ends}
            {got}
          </>
        ) : (
          <>
            {ends}
            {got} Then you&apos;re on Free, unless you {keepSay(plan)}.
          </>
        )}
      </span>
      <span className="tp-strip-acts">
        <button type="button" className={`btn btn-sm${plan.notLooking ? "" : " btn-pine"}`} onClick={() => openPlans("trial")}>
          {plan.notLooking ? "See plans" : keepCta(plan)}
        </button>
      </span>
      <button type="button" className="tp-iconbtn tp-iconbtn-dark tp-iconbtn-sm" aria-label="Dismiss" onClick={close}>
        <IconX size={14} />
      </button>
    </div>
  );
}

/**
 * Home, in the trial's last 4 days (PlanView.summary): the trial's end as a loss in plain terms.
 * "So far: You opened 16 companies free and sent 3 notes; 1 proposal is out." then what locks,
 * and Keep Pro. A member who said they aren't looking gets nothing here (the soft form elsewhere).
 */
/**
 * The trial card's one line on what Pro keeps, true to the plan rules (lib/billing/compare.ts PLAN_ROWS): on Pro every
 * company opens with no credits and no daily cap. The trial itself is capped (TRIAL_OPENS_DAILY), so the line never says "unlimited" (audit c6).
 */
export const TRIAL_KEEP_LINE = "Choose Pro and every company stays open, with no daily cap.";

export function TrialSummaryCard({ plan }: { plan?: PlanView }) {
  const on = !!plan && plan.name === "trial" && !!plan.summary && !plan.notLooking;
  useMarkTrialShowing(on);
  if (!on || !plan?.summary) return null;
  return (
    <section className="bl-sum" aria-labelledby="bl-sum-h" data-trial-summary>
      <div className="bl-sum-t">
        <p className="bl-sum-h" id="bl-sum-h">
          {endLine(plan)}
        </p>
        {plan.summary.used && (
          <p className="bl-sum-p">
            <strong>So far:</strong> {plan.summary.used}
          </p>
        )}
        {/* One clear line on what choosing Pro keeps (owner, 2026-12-01: "be more specific"), from the plan rules: Pro opens every company, no credits, no daily cap. */}
        <p className="bl-sum-p" data-trial-keep>
          {TRIAL_KEEP_LINE}
        </p>
      </div>
      <button type="button" className="btn btn-sm btn-pine" onClick={() => openPlans("trial")} data-keep={keepOf(plan)}>
        {keepCta(plan)}
      </button>
    </section>
  );
}

/* ---------- out of credits: three ways to get them ---------- */

/** Start the top-up's checkout (Stripe opens in this tab). Words back on a refusal. */
export async function buyTopup(): Promise<string | null> {
  const r = await billing("topup");
  if (r.url) {
    window.location.assign(r.url);
    return null;
  }
  return r.error ?? r.message ?? null;
}

/**
 * Out of credits, in one line: "Earn one: add a fact" · "50 for $19" · "Pro: companies free". The
 * top-up shows only when it is set up and Pro only off Pro; with billing off, only earning does.
 * `onEarn`: where earning one goes (the member's seats, or Add what you know); left out at today's
 * earning cap, where earning can't help.
 */
export function GetCredits({ plan, onEarn, className }: { plan?: PlanView; onEarn?: () => void; className?: string }) {
  const { busy, run } = useBilling();
  return (
    <div className={`bl-get${className ? ` ${className}` : ""}`} role="group" aria-label="Ways to get credits">
      {onEarn && (
        // One lime here (docs/brand.md): Pro is the primary way to get credits; earning one is the quiet button beside it.
        <button type="button" className="btn btn-sm" onClick={onEarn}>
          {EARN_ONE}
        </button>
      )}
      {plan?.topup && (
        <button type="button" className="btn btn-sm" disabled={!!busy} aria-busy={busy === "topup"} onClick={() => run("topup")}>
          {busy === "topup" ? "Opening checkout" : topupWords(plan)}
        </button>
      )}
      {plan && plan.name !== "pro" && (
        <button type="button" className="btn btn-sm btn-pine" onClick={() => openPlans("credits")}>
          {PRO_COMPANIES_FREE}
        </button>
      )}
    </div>
  );
}

/* ---------- one line at a limit ---------- */

/** "Pro · in your trial", with the day it ends for a title. */
const trialTitle = (plan: PlanView) => `Pro, yours in the trial. ${endLine(plan)}`;

/**
 * A calm line where Free stops: what Pro adds there, with a lock, and a way to see it. In the trial
 * the same spot says Pro is in use there ("Pro · in your trial", `trial` for its words) and offers
 * Keep Pro. `inTrial` false: the trial doesn't include it (the monthly credits), so the tag is "Pro".
 * Nothing while billing is off or on Pro.
 */
/**
 * No rates on Free (owner decision, Dec 16, 2026): where the rate benchmarks or a rate would be, one short line and the
 * plans, never a blank. The trial, Pro and Ultra never see it (the server sends rates there).
 */
export function RatesOnPro({ from = "bench" }: { from?: PlansFrom }) {
  return (
    <p className="bl-quiet" data-rates-pro data-upgrade={from}>
      <span>{RATES_PRO}.</span>{" "}
      <button type="button" className="btn btn-sm" onClick={() => openPlans(from)}>
        See Pro
      </button>
    </p>
  );
}

export function UpgradeNote({ from, children, trial, inTrial = true }: { from: PlansFrom; children?: ReactNode; trial?: ReactNode; inTrial?: boolean }) {
  const ui = useUi();
  const plan = ui.me.plan;
  if (!plan || plan.name === "pro") return null;
  // In the trial, where Pro is in use: a quiet "Pro" tag, its end day in the title. No box and no Keep Pro (one nudge at a time).
  if (plan.name === "trial" && inTrial)
    return (
      <p className="bl-quiet" data-upgrade={from} data-plan="trial">
        <ProTag plan={plan} />
      </p>
    );
  if (plan.name === "trial")
    return (
      <div className="bl-note bl-note-trial" data-upgrade={from} data-plan="trial">
        <span className="bl-tag bl-tag-trial" title={inTrial ? trialTitle(plan) : undefined}>
          {inTrial ? "Pro · in your trial" : "Pro"}
        </span>
        <p className="bl-note-t">{trial ?? `This is Pro, yours in the trial. ${endLine(plan)}`}</p>
        <button type="button" className="btn btn-sm" onClick={() => openPlans(from)}>
          {plan.notLooking ? "See plans" : keepWords("pro")}
        </button>
      </div>
    );
  return (
    <div className="bl-note" data-upgrade={from} data-plan="free">
      <span className="bl-note-tag bl-tag-lock" aria-hidden>
        <IconLock size={11} />
        Pro
      </span>
      <p className="bl-note-t">{children}</p>
      <button type="button" className="btn btn-sm" onClick={() => openPlans(from)}>
        See Pro
      </button>
    </div>
  );
}

/** A Pro feature's mark where it sits: on Free a lock and "Pro", in the trial "Pro · in your trial". Nothing on Pro or with billing off. */
export function ProTag({ plan }: { plan?: PlanView }) {
  if (!plan || plan.name === "pro") return null;
  if (plan.name === "trial")
    return (
      <span className="bl-tag bl-tag-trial" title={trialTitle(plan)}>
        Pro
      </span>
    );
  return (
    <span className="bl-tag bl-tag-lock">
      <IconLock size={11} />
      Pro
    </span>
  );
}

/** In place of a Pro control on Free: a lock and "Pro" that opens the plans at that feature. */
export function ProLock({ from, what }: { from: PlansFrom; what: string }) {
  return (
    <button type="button" className="bl-lock" onClick={() => openPlans(from)} aria-label={`${what}: Pro. See Pro`} title="Part of Pro. See Pro">
      <IconLock size={12} />
      Pro
    </button>
  );
}

/**
 * One Pro feature as a row where it lives: its name and what it does, then on Free a lock (the
 * plans open there), in the trial "Pro · in your trial" with Keep Pro. Nothing on Pro (it's simply
 * theirs) or while billing is off.
 */
export function ProRow({ from, title, desc, free }: { from: PlansFrom; title: string; desc: ReactNode; free?: ReactNode }) {
  const plan = useUi().me.plan;
  if (!plan || plan.name === "pro") return null;
  const onFree = plan.name === "free";
  return (
    <div className={`bl-row${onFree ? " locked" : ""}`} data-upgrade={from} data-plan={plan.name}>
      <div className="bl-row-t">
        <span className="bl-row-h">
          {/* On Free the lock at the end says Pro; the title carries the tag only in the trial. */}
          {title} {!onFree && <ProTag plan={plan} />}
        </span>
        <span className="bl-row-d">{onFree && free ? free : desc}</span>
      </div>
      {onFree ? <ProLock from={from} what={title} /> : null}
    </div>
  );
}

/** Out of credits, with billing live: the top-up first, then Pro. Shown in the zero-credits popover. */
export function CreditsWall({ plan }: { plan: PlanView }) {
  const { busy, run } = useBilling();
  return (
    <div className="bl-wall">
      {plan.topup && (
        <button type="button" className="btn btn-sm btn-pine" disabled={!!busy} aria-busy={busy === "topup"} onClick={() => run("topup")}>
          {busy === "topup" ? "Opening checkout" : `Buy ${plan.prices.topupCredits} credits for ${usd(plan.prices.topup)}`}
        </button>
      )}
      {plan.name !== "pro" && (
        <button type="button" className="tp-flink" onClick={() => openPlans("credits")}>
          Or {plan.name === "trial" ? keepVerb("pro") : "Pro"}: {plan.prices.proCredits} credits each paid month
        </button>
      )}
    </div>
  );
}

/* ---------- Plan and billing ---------- */

/** What a paid plan's end takes away, said before it ends (the cancel confirm): the companies it opened lock again, but not a client you won. */
export const LOCKS_AGAIN = "On Free, the companies you opened on your plan lock again: their names and people cost credits once more, and rates are on Pro. A company you won in your pipeline, or where a proposal or contract was signed, stays open.";

/** Where "Add 10 proposals for $15" posts (lib/proposals/aiUsage.ts AI_PACK_ROUTE). */
const AI_PACK_ROUTE = "/api/billing/ai-pack";

/**
 * New proposals left (PlanView.ai, lib/proposals/aiUsage.ts aiMeter): "4 of 15 proposals left this month"
 * (and from packs), and when none is left the words and the pack. Never dollars or percentages.
 */
export function AiUsageCard({ ai }: { ai: NonNullable<PlanView["ai"]> }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const buy = async () => {
    setBusy(true);
    setSaid(null);
    try {
      const r = await fetch(AI_PACK_ROUTE, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (r.ok && j.url) return void (window.location.href = j.url);
      setSaid(r.status === 404 ? "Proposal packs aren't on sale yet." : j.error ?? "That didn't go through. Try again.");
    } catch {
      setSaid("That didn't go through. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="tp-card bl-ai" aria-labelledby="bl-ai-h">
      <h2 className="tp-card-h" id="bl-ai-h">
        {ai.trial ? "Proposals in your trial" : "Proposals this month"}
      </h2>
      <p className="cr-note bl-ai-line" data-proposals-left>
        {ai.line}
      </p>
      {ai.usedUp && <p className="cr-note">You can still edit your proposals by hand.</p>}
      {ai.canAddPack && (
        <div className="bl-acts">
          <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => void buy()}>
            {PACK_BUTTON}
          </button>
          <span className="tp-small muted" role="status">
            {said}
          </span>
        </div>
      )}
    </section>
  );
}

export function Status({ plan }: { plan: PlanView }) {
  if (plan.name === "trial")
    return (
      <>
        <p className="bl-status-h">
          {TRIAL_NAME} <span className="bl-days num">{trialEnd(plan)?.left}</span>
        </p>
        {plan.founding && (
          <p className="bl-status-p" data-founding-status>
            Founding member: Pro is {FOUNDING_PRICE_LINE}.
          </p>
        )}
        <p className="bl-status-p">
          {endLine(plan)} {planShow().soon.includes("contracts") && planShow().soon.includes("proposals") ? "Everything is open." : closeHidden() ? "Contracts included." : planShow().soon.includes("proposals") ? "Contracts included." : "Proposals included."}
        </p>
        <HowThis label="When it ends">
          Nothing to do: when it ends you&apos;re on Free, and no card is asked.
          {plan.trialExtended ? " Merlin added a week because you were in the middle of something." : ""}
          {plan.firstChargeAt && !plan.notLooking ? ` ${keepCta(plan)} now and nothing is charged until ${day(plan.firstChargeAt)}.${checkoutDaysLine(plan.firstChargeAt, trialDaysOf(plan)) ? ` ${checkoutDaysLine(plan.firstChargeAt, trialDaysOf(plan))}` : ""}` : ""}
        </HowThis>
        {/* The value receipt before the decision (the trial's last 3 days): what it gave them so far. */}
        {!!plan.receipt?.length && (
          <>
            <p className="bl-status-p">
              <strong>What your trial gave you so far:</strong>
            </p>
            <ul className="bl-receipt">
              {plan.receipt.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </>
        )}
        {/* The trial's last 4 days: the loss in plain terms (PlanView.summary). */}
        {plan.summary && !plan.notLooking && (
          <p className="bl-status-p bl-status-sum" data-trial-summary>
            {plan.summary.used ? <>{plan.summary.used} </> : null}
            <strong>{plan.summary.locks}</strong>
          </p>
        )}
      </>
    );
  if (plan.name === "pro") {
    const kind = plan.interval === "year" ? "yearly" : "monthly";
    // The plan they pay for, by name, in every line: Pro or Close.
    const name = paidOf(plan);
    return (
      <>
        <p className="bl-status-h">{plan.proStartsAt ? `${name} starts ${day(plan.proStartsAt)}, ${kind}` : `${name}, ${kind}`}</p>
        {plan.closeUntil && !closeHidden() && (
          <p className="bl-status-p">
            {plan.closeFromTrial
              ? `Ultra is yours until ${day(plan.closeUntil)}, when your trial ends. Then you're on Pro, unless you move to Ultra.`
              : `Ultra is yours until ${day(plan.closeUntil)}, your next renewal. Then you're on Pro, unless you move to Ultra.`}
          </p>
        )}
        {plan.payFailed && (
          <p className="bl-status-p bl-status-fail" data-pay-failed>
            <strong>Your payment didn&apos;t go through. Update your card</strong> to keep {name}. It&apos;s tried again over the next few days, and {name} carries on meanwhile.
          </p>
        )}
        <p className="bl-status-p">
          {plan.payFailed && plan.cancelAt && plan.renewing
            ? `Cancelled. ${stillTried(plan)}`
            : plan.payFailed
            ? `${name} renews once the payment goes through, with ${plan.prices.proCredits} credits.`
            : plan.proStartsAt
            ? plan.cancelAt
              ? `Cancelled before it started. Nothing is charged. You keep ${name} until ${day(plan.proStartsAt)}, then you're on Free.`
              : `Your trial runs to ${day(plan.proStartsAt)}, and ${name} carries straight on. The first charge comes that day, with your first ${plan.prices.proCredits} credits.`
            : plan.cancelAt
            ? plan.renewing
              ? `Cancelled. This ${plan.interval === "year" ? "year" : "month"}'s payment is already on its way. You keep ${name} until ${day(plan.renewing.until)}, then you're on Free.`
              : `Cancelled. You keep ${name} until ${day(plan.proUntil)}, then you're on Free. Nothing more is charged.`
            : plan.pause === "booked"
              ? `Paused from ${day(plan.pausedFrom)} to ${day(plan.pausedUntil)}: Free with no charge, then ${name} comes back.`
              : plan.renewing
                ? `Your payment is on its way. ${plan.prices.proCredits} credits come with it.`
                : `Renews on ${day(plan.proUntil)}. ${plan.prices.proCredits} credits come with each paid month.`}
        </p>
        {plan.founding && plan.interval !== "year" && plan.paidTier !== "close" && (
          <p className="bl-status-p" data-founding-status>
            Founding member: {FOUNDING_PRICE_LINE}.
          </p>
        )}
      </>
    );
  }
  if (plan.pause === "now")
    return (
      <>
        <p className="bl-status-h">Paused</p>
        <p className="bl-status-p">You&apos;re on Free until {day(plan.pausedUntil)}, with no charge. Then {paidOf(plan)} comes back on its own.</p>
        {plan.pauseUnpaid ? <p className="bl-status-p">End the pause sooner and your new year is charged that day.</p> : plan.interval === "year" && <p className="bl-status-p">Your plan renews on {day(plan.proUntil)}.</p>}
      </>
    );
  return (
    <>
      <p className="bl-status-h">Free</p>
      {plan.payFailed && (
        <p className="bl-status-p bl-status-fail" data-pay-failed>
          <strong>Your payment didn&apos;t go through. Update your card</strong> to keep {paidOf(plan)}.
        </p>
      )}
      <p className="bl-status-p">
        {plan.paidEnded ? `Your ${paidName(plan.paidEnded.tier)} plan ended on ${day(plan.paidEnded.at)}.` : plan.hadTrial ? "Your trial is over." : "Add facts to earn credits."}
      </p>
      <HowThis label="What Free includes">
        You earn a credit for each fact you add, keep 1 saved view with the weekly email, see the median rates, and open your first move each day, fully.
      </HowThis>
    </>
  );
}

/* ---------- Visitors+ (lib/billing/lookPlus.ts) ---------- */

const PLUS = "Visitors+";

/** Said where the month's names are used, when the payment for more of them failed. */
export const NAMES_FAILED = "Your Visitors+ payment didn't go through.";
/** The way to more names, beside Visitors' own line: get Visitors+, or put the card right. No price here (owner): Stripe's page and Plan and billing say it. Null when there is neither. */
export function MoreNames({ plan, quiet }: { plan?: PlanView; quiet?: boolean }) {
  const { busy, run } = useBilling();
  const x = plan?.lookPlus;
  if (!x || (!x.sells && x.state !== "failed")) return null;
  const failed = x.state === "failed";
  const get = `Get ${PLUS}`;
  return (
    <span className="bl-more-names" data-more-names>
      <button type="button" className={`m-btn ${quiet ? "m-btn-secondary" : "m-btn-primary"}`} disabled={!!busy} aria-busy={!!busy} aria-label={busy || failed ? undefined : spoken(get)} onClick={() => run(failed ? "portal" : "names")}>
        {busy ? "Opening" : failed ? "Update your card" : get}
      </button>
      {failed ? null : <small>Identify up to {x.names} companies a month</small>}
    </span>
  );
}
/** Its row on Plan and billing, for a member who has it, or who may get it (`offer`: they have the page Visitors). */
export function NamesPlanCard({ plan, offer, refresh }: { plan: PlanView; offer: boolean; refresh: () => Promise<void> }) {
  const { busy, run } = useBilling();
  const x = plan.lookPlus;
  if (!x || (!x.state && !(x.sells && offer))) return null;
  const btn = (words: string) => ({ "aria-label": spoken(words), children: words });
  return (
    <section className="tp-card" aria-labelledby="bl-names-h" data-names-plan={x.state ?? "offer"}>
      <h2 className="tp-card-h" id="bl-names-h">
        <Spoken>{PLUS}</Spoken>
      </h2>
      <p className="cr-note">{!x.state ? `${x.names} companies a month. $${x.price} a month.` : x.state === "on" ? `${x.names} companies a month. The next payment is $${x.price} on ${day(x.at)}.` : x.state === "ending" ? `You keep ${x.names} companies a month until ${day(x.at)}.` : "The last payment didn't go through."}</p>
      <div className="bl-acts">
        {x.state === "failed" && (
          <button type="button" className="btn btn-pine" disabled={!!busy} aria-busy={busy === "portal"} onClick={() => run("portal")}>
            {busy === "portal" ? "Opening" : "Update your card"}
          </button>
        )}
        {!x.state ? (
          <button type="button" className="btn btn-pine" disabled={!!busy} aria-busy={busy === "names"} onClick={() => run("names", { from: "billing" })} {...btn(`Get ${PLUS}`)} />
        ) : x.state === "ending" ? (
          x.keeps && (
            <button type="button" className="btn" disabled={!!busy} aria-busy={busy === "namesKeep"} onClick={() => run("namesKeep", {}, refresh)} {...btn(`Keep ${PLUS}`)} />
          )
        ) : (
          <button type="button" className={x.state === "failed" ? "btn btn-ghost" : "btn"} disabled={!!busy} aria-busy={busy === "namesCancel"} onClick={() => run("namesCancel", {}, refresh)} {...btn(`Cancel ${PLUS}`)} />
        )}
      </div>
    </section>
  );
}
/** Back from Stripe with it paid (?names=1): Stripe tells the server a moment later, so look a few times and say it once it is on. */
export function useNamesReturn(plan: PlanView | undefined, refresh: () => Promise<void> | void) {
  const toast = useToast();
  const now = useRef(plan?.lookPlus);
  now.current = plan?.lookPlus;
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.get("names") !== "1") return;
    u.searchParams.delete("names");
    try {
      window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    } catch {}
    let n = 0;
    let t: ReturnType<typeof setTimeout> | null = null;
    const look = () => {
      if (now.current?.state === "on") return toast(`You have ${PLUS} now.`);
      if (n++ >= 8) return toast("Your payment is being confirmed. Visitors+ opens as soon as it is.");
      void refresh();
      t = setTimeout(look, 1000 + n * 500);
    };
    look();
    return () => {
      if (t) clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** Back from Stripe (?paid=1, ?topup=1): say what happened, once, and take the flag out of the address. Plan and billing, and Credits and usage's Plans. */
export function useStripeReturn(plan: PlanView | undefined, refresh: () => Promise<void>) {
  const toast = useToast();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const paid = q.get("paid") === "1";
    const top = q.get("topup") === "1";
    if (!paid && !top) return;
    const bought = q.get("plan");
    toast(paid ? paidThanks(plan && (bought === "close" || bought === "pro") ? { ...plan, paidTier: bought } : plan) : "Your credits are on the way.");
    void refresh();
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete("paid");
      u.searchParams.delete("plan");
      u.searchParams.delete("topup");
      window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** The plan now, with its one button: See Pro, Keep Pro or Close, Keep a cancelled plan, End the pause. `art`: Plan and billing's picture of the trial's last days. */
export function PlanStatusCard({ plan, refresh, art = true, className, cardsHere }: { plan: PlanView; refresh: () => Promise<void>; art?: boolean; className?: string; /** The plan cards are on this page: the button goes to its card there, never a sheet that repeats them. */ cardsHere?: boolean }) {
  const { busy, run } = useBilling();
  // With the cards on the page, Choose Pro (or See Pro) scrolls to that plan's card and puts focus on its button, and is
  // the secondary style there: the card's own button is the one primary.
  const choose = (from: PlansFrom, tier: "pro" | "close") => {
    const card = cardsHere && typeof document !== "undefined" ? document.querySelector<HTMLElement>(`[data-plan-card="${tier}"]`) : null;
    const btn = card?.querySelector<HTMLButtonElement>("button:not([disabled])");
    if (!card || !btn) return openPlans(from);
    card.scrollIntoView({ behavior: "smooth", block: "center" });
    btn.focus({ preventScroll: true });
    // Already in view, a scroll alone changes nothing: the card lights up so the tap always shows where Pro is.
    card.classList.remove("bl-plan-flash");
    void card.offsetWidth;
    card.classList.add("bl-plan-flash");
    window.setTimeout(() => card.classList.remove("bl-plan-flash"), 1800);
  };
  return (
    <section className={`tp-card bl-status bl-status-${plan.name}${className ? ` ${className}` : ""}`} aria-label="Your plan">
      <div className="bl-status-t">
        <Status plan={plan} />
      </div>
      <div className="bl-status-acts">
        {/* The trial's last days: the Nomad knocks. It holds the page's ember, so the calendar above is drawn calm. */}
        {art && plan.name === "trial" && plan.ending ? <NomadArt pose="knock" height={52} className="bl-status-art" /> : null}
        {plan.payFailed && plan.portal && (
          <button type="button" className="btn btn-pine" disabled={!!busy} aria-busy={busy === "portal"} onClick={() => run("portal")} data-update-card>
            {busy === "portal" ? "Opening" : "Update your card"}
          </button>
        )}
        {plan.name === "free" && plan.pause !== "now" && !plan.payFailed && (
          <button type="button" className={`btn${plan.notLooking || cardsHere ? "" : " btn-pine"}`} onClick={() => choose("billing", plan.paidEnded?.tier === "close" && !closeHidden() ? "close" : "pro")}>
            {plan.paidEnded ? `Back to ${paidName(plan.paidEnded.tier)}` : "See Pro"}
          </button>
        )}
        {plan.name === "trial" && (
          <button type="button" className={`btn${plan.notLooking || cardsHere ? "" : " btn-pine"}`} onClick={() => choose("trial", keepOf(plan))}>
            {plan.notLooking ? "See plans" : keepCta(plan)}
          </button>
        )}
        {plan.cancelAt && plan.subscribed && (
          <button type="button" className="btn btn-pine" disabled={!!busy} aria-busy={busy === "keep"} onClick={() => run("keep", {}, refresh)}>
            Keep {paidOf(plan)}
          </button>
        )}
        {plan.pause && plan.subscribed && (
          <button type="button" className="btn" disabled={!!busy} aria-busy={busy === "resume"} onClick={() => run("resume", {}, refresh)}>
            End the pause
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * What a member does with a plan they pay for: cancel before it starts, pause or cancel ("Book
 * full?"), the proposal pack, the top-up, and the card and invoices in Stripe's portal. `ai`: the
 * proposals-left card too (Credits and usage draws it on its Overview instead).
 */
/** Cancelled, or about to be, while a payment that failed is tried again. */
const stillTried = (plan: PlanView): string => `Your card is still tried for this ${plan.interval === "year" ? "year" : "month"}. You keep ${paidOf(plan)} until ${day(plan.renewing!.until)} at the latest, then you're on Free.`;
/** Before the cancel: what it costs and when it ends. With a payment on its way, the month (or year) being charged is said, and its last day. */
export const cancelLine = (plan: PlanView): string => {
  const name = paidOf(plan);
  if (plan.renewing && plan.payFailed) return stillTried(plan);
  if (plan.renewing) return `This ${plan.interval === "year" ? "year" : "month"} is charged. You keep ${name} until ${day(plan.renewing.until)}, then you're on Free.`;
  if (plan.pauseMoves) return `Pause instead of cancelling: you're on Free from today to ${day(plan.pauseMoves.until)}, then ${name} comes back, and your renewal moves from ${day(plan.proUntil)} to ${day(plan.pauseMoves.renews)}. Or cancel: ${name} runs to ${day(plan.proUntil)}, then Free.`;
  return `Pause instead of cancelling: you keep ${name} until ${day(plan.proUntil)}, then a month on Free with no charge, then ${name} comes back. Or cancel: ${name} runs to ${day(plan.proUntil)}, then Free.`;
};
export const cancelButton = (plan: PlanView): string => `Cancel at ${day(plan.renewing?.until ?? plan.proUntil)}`;

export function PlanManageCards({ plan, refresh, ai = true, visitors = false }: { plan: PlanView; refresh: () => Promise<void>; ai?: boolean; /** They have the page Visitors (Me.visitors). */ visitors?: boolean }) {
  const { busy, run } = useBilling();
  const [confirm, setConfirm] = useState(false);
  const paidPlan = plan.subscribed && (plan.name === "pro" || plan.pause === "now");
  // Why are you leaving? (lib/leaving.ts): asked once the cancel went through, so it never stands in the way. Optional.
  const [askWhy, setAskWhy] = useState(false);
  const [why, setWhy] = useState<LeavingReason | null>(null);
  const [whySaid, setWhySaid] = useState<string | null>(null);
  const [whyBusy, setWhyBusy] = useState(false);
  const cancelled = async () => {
    setConfirm(false);
    setAskWhy(true);
    await refresh();
  };
  const tell = async (r: LeavingReason) => {
    setWhy(r);
    setWhyBusy(true);
    const x = await post<{ message?: string }>({ action: { type: "leaving", reason: r } });
    setWhyBusy(false);
    setWhySaid(x.error ?? x.message ?? null);
  };
  return (
    <>
      {askWhy && (
        <section className="tp-card bl-manage" aria-label="Why are you leaving?" data-leaving>
          <LeavingAsk picked={why} onPick={(r) => void tell(r)} line="You can skip this. Your plan is cancelled either way." said={whySaid} busy={whyBusy} />
        </section>
      )}
      <NamesPlanCard plan={plan} offer={visitors} refresh={refresh} />
      {ai && aiLeftShown(plan) && <AiUsageCard ai={plan.ai} />}
      {plan.aiPackKept && (
        <section className="tp-card bl-ai" aria-labelledby="bl-ai-kept-h" data-ai-kept>
          <h2 className="tp-card-h" id="bl-ai-kept-h">
            Your proposal pack is kept
          </h2>
          <p className="cr-note">{planShow().soon.includes("proposals") ? "Your pack never expires: it is kept until Proposals opens in Merlin." : `New proposals are on ${closeHidden() ? "Pro" : "Ultra"}. Your pack never expires: it\u2019s used once you\u2019re on ${closeHidden() ? "Pro" : "Ultra"}.`}</p>
        </section>
      )}

      {paidPlan && plan.proStartsAt && !plan.cancelAt && (
        <section className="tp-card bl-manage" aria-labelledby="bl-manage-h">
          <h2 className="tp-card-h" id="bl-manage-h">
            Changed your mind?
          </h2>
          <p className="cr-note">Cancel before {day(plan.proStartsAt)} and nothing is charged. You keep {paidOf(plan)} until then, then you&apos;re on Free.</p>
          <div className="bl-acts">
            <button type="button" className="btn btn-ghost" disabled={!!busy} aria-busy={busy === "cancel"} onClick={() => run("cancel", {}, cancelled)}>
              Cancel {paidOf(plan)}
            </button>
          </div>
        </section>
      )}

      {paidPlan && !plan.proStartsAt && !plan.cancelAt && !plan.pause && (
        <section className="tp-card bl-manage" aria-labelledby="bl-manage-h">
          <h2 className="tp-card-h" id="bl-manage-h">
            Book full?
          </h2>
          {confirm ? (
            <>
              <p className="cr-note" data-cancel-line>
                {cancelLine(plan)}
              </p>
              <p className="cr-note" data-cancel-locks>
                {LOCKS_AGAIN}
              </p>
              <div className="bl-acts">
                {!plan.renewing && (
                  <button type="button" className="btn btn-pine" disabled={!!busy} aria-busy={busy === "pause"} onClick={() => run("pause", {}, async () => (setConfirm(false), await refresh()))}>
                    Pause for a month
                  </button>
                )}
                <button type="button" className="btn" disabled={!!busy} aria-busy={busy === "cancel"} onClick={() => run("cancel", {}, cancelled)}>
                  {cancelButton(plan)}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirm(false)}>
                  Keep {paidOf(plan)}
                </button>
              </div>
            </>
          ) : (
            <>
              {plan.renewing ? (
                <p className="cr-note" data-pause-waits>You can pause once your payment goes through.</p>
              ) : (
                <>
                  {plan.pauseMoves ? (
                    <p className="cr-note" data-pause-moves>
                      Pause {paidOf(plan)} for a month, at no charge. Your renewal moves to {day(plan.pauseMoves.renews)}.
                    </p>
                  ) : (
                    <p className="cr-note">Pause {paidOf(plan)} for a month, at no charge.</p>
                  )}
                  <HowThis>{plan.pauseMoves ? `You are on Free from today until ${day(plan.pauseMoves.until)}, and ${paidOf(plan)} comes back on its own. You lose no day you paid for.${plan.pauseMoves.names ? ` Visitors+ pauses too, and renews on ${day(plan.pauseMoves.names)}.` : ""}` : `You are on Free meanwhile, and ${paidOf(plan)} comes back on its own.`}</HowThis>
                </>
              )}
              <div className="bl-acts">
                {!plan.renewing && (
                  <button type="button" className="btn" disabled={!!busy} aria-busy={busy === "pause"} onClick={() => run("pause", {}, refresh)}>
                    Pause for a month
                  </button>
                )}
                <button type="button" className={`btn${plan.renewing ? "" : " btn-ghost"}`} onClick={() => setConfirm(true)}>
                  Cancel {paidOf(plan)}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {aiPackShown(plan) && (
        <section className="tp-card" aria-labelledby="bl-aipack-h">
          <h2 className="tp-card-h" id="bl-aipack-h">
            Proposals from Merlin
          </h2>
          <AiPackLine plan={plan} />
        </section>
      )}

      {plan.topup && (
        <section className="tp-card" aria-labelledby="bl-topup-h">
          <h2 className="tp-card-h" id="bl-topup-h">
            Need more credits?
          </h2>
          <TopupLine plan={plan} />
        </section>
      )}

      {plan.portal && (
        <section className="tp-card bl-portal" aria-labelledby="bl-portal-h">
          <h2 className="tp-card-h" id="bl-portal-h">
            Card and invoices
          </h2>
          <p className="cr-note">Change your card, see your invoices, or switch monthly and yearly.</p>
          <HowThis>It opens Stripe, where your payments are kept. Merlin never sees your card.</HowThis>
          <div className="bl-acts">
            <button type="button" className="btn" disabled={!!busy} aria-busy={busy === "portal"} onClick={() => run("portal")}>
              <ServiceIcon service="stripe" size={16} /> {busy === "portal" ? "Opening" : "Manage billing"}
            </button>
          </div>
        </section>
      )}
    </>
  );
}

export function BillingPage({ view, refresh }: { view: View; refresh: () => Promise<void> }) {
  const plan = view.me?.plan;
  useStripeReturn(plan, refresh);
  if (!plan) return null;
  // The cards, unless a paid plan is mid-change (starting after the trial, or cancelling): then the status card above says what happens.
  const showCards = !(plan.subscribed && plan.name === "pro" && (!!plan.proStartsAt || !!plan.cancelAt));
  return (
    <div className="page-narrow bl-page">
      {/* Pro is the door with the saffron lining; a trial is its calendar. */}
      <PageHead
        title="Plan and billing"
        art={plan.name === "pro" ? <Prop name="doorOpen" pro height={72} on="bg" /> : plan.name === "trial" ? <Prop name="calendar" height={72} on="bg" ember={!plan.ending} /> : <Prop name="doorAjar" pro height={72} on="bg" />}
      />

      <PlanStatusCard plan={plan} refresh={refresh} cardsHere={showCards} />
      <PlanManageCards plan={plan} refresh={refresh} visitors={!!view.me?.visitors} />

      <section className="tp-card bl-what" aria-labelledby="bl-what-h">
        <h2 className="tp-card-h" id="bl-what-h">
          Plans
        </h2>
        {/* Every plan as a card: choose one, or, paying now, move between Pro and Ultra on the same subscription. */}
        {showCards && <PlanCards plan={plan} from="billing" looking={!!view.me?.visitors} onDone={refresh} chargeSaid />}
        <CompareTable current={plan.name === "pro" ? plan.tier : plan.name === "free" ? "free" : undefined} yours={plan.name === "pro" ? `Everything in the ${yourColumn(plan)} column is yours.` : undefined} />
      </section>
    </div>
  );
}
