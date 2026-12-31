/**
 * Free, Pro and Close, row by row: the plans sheet and Plan and billing (app/post/Billing.tsx
 * CompareTable), the Pro welcome, and the landing page's pricing (app/landing/Pricing.tsx) read
 * these rows, so they never say different things. Pure (no I/O), shared by server and client.
 *
 * Pro is sold as winning clients: opening the company and the person who held the seat. Close
 * adds the proposal they sign. Flat prices only: no fee on what a member wins, anywhere. The Terms
 * of Service (app/terms/Terms.tsx) draw Pro and Close from these too.
 */
import { CONTACT_CONFIRMED_SAY, CONTACT_EARN, CONTACT_SAY } from "../priceWords";
import { FEATURE_NAME } from "../radar/types";
import { COMPANY_PRICE, OPEN_LINE, RATES_PRO, TRIAL_OPENS_DAILY } from "../tableFields";
import { CLOSE_PROPOSALS, FREE_SAVED_VIEWS, PRICES, PRO_CREDITS, TIER_NAME, WORKFLOW_PLAN } from "./rules";
import { NAMES_MONTH_MAX } from "../visitors/core";
import { SOON_TAG, planShow, type PlanShow } from "../soon";

/** What adding a fact earns, on every plan: Free's list and the comparison's row. */
const EARN_ROW = `1 credit for each fact you add, ${CONTACT_EARN} for an email or phone, and ${CONTACT_CONFIRMED_SAY} once confirmed`;

/** The one line on what the paid plans open (tableFields OPEN_LINE), and the trial's daily companies, for the plan pages. */
export const OPEN_SAY = OPEN_LINE;
export const TRIAL_SAY = `Your trial is like Pro for up to ${TRIAL_OPENS_DAILY} companies a day, each opened with everything on it.`;

/** Pro's cell on a row only Close has: Free gets it in the trial, Pro does not get it at all. */
export const PRO_NO = "Ultra only";
/** Free's cell on a row Free doesn't have at all (not even in the trial's days after it ends). */
export const FREE_NO = "Not included";
/** Agent access: the member's own assistant over the connector. Pro and Close, never Free (lib/mcp/server.ts AGENT_PLAN). */
export const AGENT_ROW: [string, string, string, string] = ["Your own assistant, such as Claude (Agent access)", FREE_NO, "Included, no daily cap", "Included, no daily cap"];
/** The monthly credits, said one way wherever plans are described: they come with each paid month (lib/table.ts grantPlanCredits), not in the trial. */
export const CREDITS_SAY = `${PRO_CREDITS} credits each paid month`;

/** The three plans in order, with what each costs and one line on what you get. */
export const PLANS = [
  { key: "free", name: "Free", month: 0, year: 0, line: `Credits to start, 1 for each fact you add, your first move each day open in full.` },
  { key: "pro", name: TIER_NAME.pro, month: PRICES.month, year: PRICES.year, line: `Everything opens: every company, seat, rate and person. Every alert, and ${CREDITS_SAY} for email and phone numbers.` },
  { key: "close", name: TIER_NAME.close, month: PRICES.closeMonth, year: PRICES.closeYear, line: "Everything in Pro, plus proposals drafted from your call, sent and signed, and your Evidence Bank." },
] as const;

/** RN_FREE_SLACK: what Slack gets of Crystal Ball. */
export const FREE_SLACK = "One company a day, name hidden";
export const PRO_SLACK = "Every company, with names";
/** [what, Free, Pro, Close]. */
export const PLAN_ROWS: [string, string, string, string][] = [
  // The same rule as OPEN_LINE, cell-sized.
  ["Companies, seats, rates and people", `Your first move each day, others ${COMPANY_PRICE} credits each with everything on it but rates`, "Everything opens, no credits, no daily cap", "Everything opens, no credits, no daily cap"],
  ["Email and phone numbers", `${CONTACT_SAY} each where one is on file, from fellow fractionals and Merlin's starter set`, `${CONTACT_SAY} each where one is on file, from fellow fractionals and Merlin's starter set`, `${CONTACT_SAY} each where one is on file, from fellow fractionals and Merlin's starter set`],
  ["Fellow fractionals", "Free", "Free", "Free"],
  ["Proposals and e-signature", "In your trial only", PRO_NO, "Every template, send and get signed, unlimited"],
  ["Merlin drafting and your own contracts", "In your trial only", PRO_NO, `${CLOSE_PROPOSALS} new proposals a month drafted from your calls, your own templates and contracts with signature fields`],
  ["Pipeline after a signature", "You move it", "You move it", "Moves to Won when they sign"],
  ["Drop in a contract, fields placed for you", "In your trial only", PRO_NO, "Merlin finds where everyone signs, places the fields and drafts the note"],
  ["Change it by talking", "In your trial only", PRO_NO, "Say or type a change: Merlin rewrites the sections, checks the numbers and keeps each version"],
  ["Start from the call", "In your trial only", PRO_NO, "Paste the transcript or say what was agreed: a draft in your template, the blanks labelled"],
  ["Open roles", "Alerts: weekly email", "Alerts as they open", "Alerts as they open"],
  // After it goes out (lib/close). Below the landing page's six rows, so the landing page leads as before.
  ["Know when they open it and what they read", "In your trial only", PRO_NO, "Opens, new readers and time on each section and price, with when to follow up"],
  ["Reminders until they sign", "In your trial only", PRO_NO, "Sent for you on day 2 and day 7, and before the link closes"],
  ["Renewal reminders", "In your trial only", PRO_NO, "30 days before the term ends, with the renewal drafted"],
  ["Give them options to pick from", "In your trial only", PRO_NO, "Up to 3 options and add-ons: they pick one, see the total and sign it"],
  ["Sealed PDF anyone can check", "In your trial only", PRO_NO, "Every signed proposal and document, sealed and emailed to both sides"],
  ["Saved views", "1, with the weekly email", "As many as you want, with alerts", "As many as you want, with alerts"],
  [FEATURE_NAME, "Your first move each day, open free; your top 10 described", "All 3 moves open, every company named, signals in Slack as they happen", "All 3 moves open, every company named, signals in Slack as they happen"],
  ["Rate benchmarks", RATES_PRO, "Ranges by function and client size", "Ranges by function and client size"],
  ["Slack", "The weekly roles post", "Every alert", "Every alert"],
  ["Claude", FREE_NO, AGENT_ROW[2], AGENT_ROW[3]],
  ["Credits", "1 for each fact you add", `Plus ${CREDITS_SAY}`, `Plus ${CREDITS_SAY}`],
  ["Messages, Recently hired", "Included", "Included", "Included"],
];

/** Close's ways of getting a contract out, in the plans sheet and the Terms; the landing page keeps its six. */
const CLOSE_DETAIL = new Set(["Drop in a contract, fields placed for you", "Change it by talking", "Start from the call"]);
/** The rows the landing page leads with: what opens (everything on Pro, email and phone for credits), then the ones that win a client. */
export const LANDING_ROWS = PLAN_ROWS.filter((r) => !CLOSE_DETAIL.has(r[0])).slice(0, 7);

/** The rows where Close does more than Pro: [what, Pro, Close]. The Terms of Service list them under Close. */
export const CLOSE_ADDS: [string, string, string][] = PLAN_ROWS.filter((r) => r[2] !== r[3]).map(([what, , pro, close]) => [what, pro, close]);

/**
 * What Pro doesn't include that Close does, in a few words each: the Pro card on the trial's plans
 * sheet and the Terms of Service. Each is one of CLOSE_ADDS (scripts/test-prices.mts checks it).
 */
export const PRO_LEAVES_OUT = ["Sending for signature", "Your own templates", "Merlin drafting", "The pipeline moving to Won when they sign"] as const;

/**
 * The landing page's rows after LANDING_ROWS: what came with alerts, workflows, Evidence Bank and
 * Agent access, read from the same rules the app gates them with (lib/billing/rules.ts
 * FREE_SAVED_VIEWS, FREE_ALERT_EVERY and alertOnPlan, WORKFLOW_PLAN, AGENT_ROW; Evidence Bank
 * is Close's, like proposals), and the app's own Rate benchmarks row. Workflows are Beta, behind
 * RN_WORKFLOWS: the row shows only when the server says they are on. Not part of PLAN_ROWS, so the
 * plans sheet and the Terms read as before.
 */
export function landingMoreRows(workflows: boolean): [string, string, string, string][] {
  const [f, p, c] = [WORKFLOW_PLAN.free, WORKFLOW_PLAN.pro, WORKFLOW_PLAN.close];
  const rates = PLAN_ROWS.find((r) => r[0] === "Rate benchmarks");
  return [
    ["Alerts on your lists", `${FREE_SAVED_VIEWS} list, by email and the bell, each morning or weekly`, "Every list, as it happens, in Slack too", "Every list, as it happens, in Slack too"],
    // Free's one company a day in Slack (RN_FREE_SLACK), beside Pro's.
    ...(planShow().freeSlack ? ([["Company alerts in Slack", FREE_SLACK, PRO_SLACK, PRO_SLACK]] as [string, string, string, string][]) : []),
    ...(workflows
      ? ([
          [
            "Workflows (Beta)",
            `${f.flows} workflow, free steps only`,
            `Up to ${p.flows}, with the steps that cost credits`,
            `Up to ${c.flows}, plus proposal triggers and the Evidence Bank step`,
          ],
        ] as [string, string, string, string][])
      : []),
    ["Evidence Bank", "In your trial only", PRO_NO, "Your past results, matched to a proposal"],
    AGENT_ROW,
    ...(rates ? [rates] : []),
  ];
}

/* ---------- what is shown now: Close hidden, and Proposals and Evidence Bank "Coming soon" ---------- */

/** A plan as shown now: its key, name, prices and line. */
export type ShownPlan = { key: "free" | "pro" | "close"; name: string; month: number; year: number; line: string };
/** [what, then one cell for each shown plan]. */
export type ShownRow = [string, ...string[]];

/** The rows that are proposals ("Coming soon" while Proposals is), and the one that is Evidence Bank. */
const PROPOSAL_ROWS = new Set(["Change it by talking", "Start from the call", "Give them options to pick from", "Renewal reminders"]);
const soonCells = (): [string, string, string] => [SOON_TAG, SOON_TAG, SOON_TAG];
/** The rows that are Contracts and e-signature ("Coming soon" while Contracts is, lib/soon.ts). */
const CONTRACT_ROWS = new Set(["Drop in a contract, fields placed for you", "Sealed PDF anyone can check", "Pipeline after a signature", "Know when they open it and what they read"]);

/**
 * The rows with what is "Coming soon" said so (lib/soon.ts planShow): proposals' rows read "Coming soon"
 * in every column, e-signature is its own row (Contracts stays), and Close's lines name contracts, not
 * proposals. As PLAN_ROWS ([what, Free, Pro, Close]) otherwise.
 */
export function rowsSoon(rows: [string, string, string, string][], show: PlanShow = planShow()): [string, string, string, string][] {
  const props = show.soon.includes("proposals");
  const ev = show.soon.includes("evidence");
  const cts = show.soon.includes("contracts");
  const c = WORKFLOW_PLAN.close;
  return rows.flatMap(([what, f, p, cl]): [string, string, string, string][] => {
    if (ev && what === "Evidence Bank") return [[what, ...soonCells()]];
    // Contracts coming soon (owner, 2026-12-15): every row about sending for signature reads "Coming soon", so no plan sells it.
    if (cts && CONTRACT_ROWS.has(what)) return [[what, ...soonCells()]];
    if (cts && what === "Proposals and e-signature") return props ? [["Proposals", ...soonCells()], ["Contracts and e-signature", ...soonCells()]] : [[what, f, p, cl]];
    if (cts && props && what === "Merlin drafting and your own contracts") return [["Merlin drafting from your call", ...soonCells()]];
    if (cts && props && what === "Workflows (Beta)") return [[what, f, p, `Up to ${c.flows}, with the steps that cost credits`]];
    if (!props) return [[what, f, p, cl]];
    if (what === "Proposals and e-signature") return [["Proposals", ...soonCells()], ["Contracts and e-signature", f, p, "Send your own contracts for e-signature, unlimited"]];
    if (what === "Merlin drafting and your own contracts") return [["Merlin drafting from your call", ...soonCells()]];
    if (PROPOSAL_ROWS.has(what)) return [[what, ...soonCells()]];
    if (what === "Know when they open it and what they read") return [["Know when they open it", f, p, "An alert when they open it, with when to follow up"]];
    if (what === "Sealed PDF anyone can check") return [[what, f, p, "Every signed contract, sealed and emailed to both sides"]];
    if (what === "Workflows (Beta)") return [[what, f, p, `Up to ${c.flows}, with the steps that cost credits`]];
    return [[what, f, p, cl]];
  });
}

/** The plans shown now: Free, Pro and Close, or Free and Pro while Close is hidden (Pro then carries what Close had that is live). */
export function plansShown(show: PlanShow = planShow()): ShownPlan[] {
  const props = show.soon.includes("proposals");
  const ev = show.soon.includes("evidence");
  const cts = show.soon.includes("contracts");
  // Proposals held back (RN_PROPOSALS off) is never teased on a card that is on sale (owner, rel40). While Ultra is coming soon,
  // what is coming is said on Ultra's own Coming soon card (ultraLineSoon, planLadder), never on Pro's line (owner, 2026-12-19).
  const soonSay = ev && !show.closeHidden ? " Evidence Bank is coming soon." : "";
  const out = PLANS.map((p) => ({ ...p }) as ShownPlan);
  if (show.closeHidden) {
    const pro = out.find((p) => p.key === "pro")!;
    pro.line = cts
      ? `Everything opens: every company, seat, rate and person. Every alert, and ${CREDITS_SAY} for email and phone numbers.${soonSay}`
      : `Everything opens: every company, seat, rate and person. Every alert, ${CREDITS_SAY} for email and phone numbers, and your own contracts sent for e-signature.${soonSay}`;
    return out.filter((p) => p.key !== "close");
  }
  if (cts) {
    const close = out.find((p) => p.key === "close")!;
    close.line = ultraLineSoon(show);
  } else if (props || ev) {
    const close = out.find((p) => p.key === "close")!;
    close.line = `Everything in Pro, plus your own contracts sent for e-signature and signed.${soonSay}`;
  }
  return out;
}

/**
 * Ultra's line while Contracts is coming soon. Ultra coming soon (no price, no button): it names proposals and contracts, as
 * coming (owner, 2026-12-19: "Proposal and contract are coming soon so we should show those as ultra features"). Ultra on
 * sale with Contracts held back (owner, 2026-12-15): a card that can be bought sells neither a proposal nor a contract.
 */
export function ultraLineSoon(show: PlanShow = planShow()): string {
  const ev = show.soon.includes("evidence");
  if (show.closeHidden) {
    const coming = [show.soon.includes("proposals") ? "proposals" : null, show.soon.includes("contracts") ? "contracts" : null].filter(Boolean);
    if (coming.length) return `Everything in Pro, plus ${coming.join(" and ")}, sent and signed.`;
  }
  return `Everything in Pro, plus ${ev ? `up to ${WORKFLOW_PLAN.close.flows} workflows` : "your Evidence Bank"}.${ev ? " Evidence Bank is coming soon." : ""}`;
}

/**
 * Rows ([what, Free, Pro, Close]) as the shown plans read them: "Coming soon" said (rowsSoon), and
 * while Close is hidden two cells ([what, Free, Pro]) with Pro taking Close's cell (Pro has every
 * Close gate that is still live). A row that is the same on every shown plan stays.
 */
export function rowsShown(rows: [string, string, string, string][], show: PlanShow = planShow()): ShownRow[] {
  const r = rowsSoon(rows, show);
  return show.closeHidden ? r.map(([w, f, , c]) => [w, f, c] as ShownRow) : (r as ShownRow[]);
}

/**
 * The plan table's rows that are shipping (features audit #22): a row that is "Coming soon" on every
 * shown plan is left out, and what is coming is named once under the table (soonTableLine).
 */
export function rowsLive(rows: ShownRow[]): ShownRow[] {
  return rows.filter((r) => !r.slice(1).every((c) => c === SOON_TAG));
}
/** The one line under the plan table: "Coming soon: Evidence Bank." Null when nothing is coming. Proposals held back is never teased (owner, rel40). */
export function soonTableLine(show: PlanShow = planShow()): string | null {
  return show.soon.includes("evidence") ? `${SOON_TAG}: Evidence Bank.` : null;
}

/** What Pro leaves out that Close has (the trial's Pro card): none while Close is hidden; contracts, not proposals, while Proposals is coming soon. */
export function proLeavesOut(show: PlanShow = planShow()): string[] {
  if (show.closeHidden) return [];
  if (show.soon.includes("contracts")) return show.soon.includes("evidence") ? [] : ["Evidence Bank"];
  if (show.soon.includes("proposals")) return ["Sending your contracts for signature", "The pipeline moving to Won when they sign"];
  return [...PRO_LEAVES_OUT];
}

/* ---------- the homepage's plan cards: each plan's own list, growing from Free to Close ---------- */

/** A cell that is not something the plan has: only in the trial, not included, Close's, or not built yet. */
const NOT_HAD = new Set(["In your trial only", FREE_NO, PRO_NO, SOON_TAG, "You move it"]);
/** What each "Coming soon" row will be on Close, for the Close card while it is coming soon (each item marked Coming soon there). */
export const SOON_SAY: Record<string, string> = {
  Proposals: "Drafted from your call, every template",
  "Contracts and e-signature": "Sent and signed",
  "Merlin drafting from your call": `${CLOSE_PROPOSALS} new proposals a month drafted from your calls`,
  "Evidence Bank": "Your past results, matched to a proposal",
};

/**
 * The homepage's cards as a ladder (owner, 2026-12-03: no trial features on any card, and you get more
 * as you move along): Free lists what Free has; each later card says "Everything in <the one before>,
 * plus" and lists only what it adds. Rows are rowsShown's for the shown plans; with soonClose, Close is
 * added last from its "Coming soon" rows, said as what they will be.
 */
export function planLadder(plans: ShownPlan[], rows: ShownRow[], soonClose: boolean): { key: string; plus: string | null; items: [string, string][] }[] {
  const out = plans.map((p, i) => ({
    key: p.key as string,
    plus: i ? plans[i - 1].name : null,
    items: rows.filter((r) => !NOT_HAD.has(r[i + 1]) && (i === 0 || r[i + 1] !== r[i])).map((r) => [r[0], r[i + 1]] as [string, string]),
  }));
  if (soonClose && plans.length) {
    const last = plans.length;
    // Ultra coming soon (owner, 2026-12-19): its card SHOWS proposals, contracts and Evidence Bank, each marked Coming soon, and
    // is never sold (no price, no button). With Contracts held back too, drafting is said once, on Proposals.
    const quiet = planShow().soon.includes("contracts") ? new Set(["Merlin drafting from your call"]) : new Set<string>();
    const items = rows
      .filter((r) => r[last] === SOON_TAG && SOON_SAY[r[0]] && !quiet.has(r[0]))
      .map((r) => [r[0], SOON_SAY[r[0]]] as [string, string]);
    out.push({ key: "close", plus: plans[last - 1].name, items });
  }
  return out;
}

/* ---------- the plan cards and the feature table (owner, 2026-12-12) ---------- */

/**
 * One plan card, wherever plans are listed (the plans sheet, Plan and billing, Your credits, Settings):
 * its price, a short checklist of what matters, and whether it is coming soon. Ultra (stored as
 * "close") is always the third card: "Coming soon" with no price or button until it is on sale
 * (lib/soon.ts closeHiddenOn), when Pro carries everything that works today.
 */
/** A plan card: `allowance` is what the plan gives, in one short line (never stacked rules); `items` is what else it has. */
export type PlanCard = { key: "free" | "pro" | "close"; name: string; month: number; year: number; soon: boolean; allowance: string; items: string[] };

/** `looking`: Who's looking is on for this member (Me.visitors), and each paid plan says how many names it has a month. */
export function planCards(show: PlanShow = planShow(), looking = false): PlanCard[] {
  const names = (plan: "pro" | "ultra") => (looking ? [`Up to ${NAMES_MONTH_MAX[plan]} companies identified a month in Visitors`] : []);
  const props = !show.soon.includes("proposals");
  const ev = !show.soon.includes("evidence");
  const cts = !show.soon.includes("contracts");
  const ultraSoon = show.closeHidden;
  // While Ultra isn't on sale, Pro has every gate that was Close's and works today (lib/billing/rules.ts canClose).
  const proHas = ultraSoon;
  return [
    {
      key: "free",
      name: "Free",
      month: 0,
      year: 0,
      soon: false,
      allowance: "Your first move each day, free",
      items: [EARN_ROW, `${FREE_SAVED_VIEWS} saved list, with a weekly email`, `${COMPANY_PRICE} credits opens a company, rates aside`, ...(show.freeSlack ? ["One company a day in Slack, name hidden"] : []), ...(looking ? ["What kind of company looked at you"] : [])],
    },
    {
      key: "pro",
      name: TIER_NAME.pro,
      month: PRICES.month,
      year: PRICES.year,
      soon: false,
      allowance: `Everything open, and ${PRO_CREDITS} credits a month`,
      items: [
        "Every alert, in Slack too",
        ...names("pro"),
        ...(proHas && cts ? ["Your contracts sent for e-signature"] : []),
        ...(proHas && ev ? ["Evidence Bank"] : []),
        "Use Merlin from Claude or ChatGPT",
      ],
    },
    {
      key: "close",
      name: TIER_NAME.close,
      month: PRICES.closeMonth,
      year: PRICES.closeYear,
      soon: ultraSoon,
      // Ultra coming soon with Proposals and Contracts held back (owner, 2026-12-19): the card shows them as Ultra's, with no
      // price or button, so it is never sold. Ultra on sale with both held back (owner, 2026-12-15): it sells neither.
      allowance: ultraSoon && (!props || !cts) ? `Everything in Pro, plus ${[!props ? "proposals" : null, !cts ? "contracts" : null].filter(Boolean).join(" and ")}` : !props && !cts ? "Everything in Pro, and more" : ultraSoon || props ? "Everything in Pro, and proposals" : "Everything in Pro, and your contracts",
      items: [...(ultraSoon ? [] : names("ultra")), ...(ultraSoon && (!props || !cts)
        ? [...(!props ? ["Proposals drafted from your call"] : []), ...(!cts ? ["Contracts sent and signed"] : []), ...(!ev ? ["Evidence Bank"] : [])]
        : !props && !cts
        ? [`Up to ${WORKFLOW_PLAN.close.flows} workflows`, ...(ev ? ["Evidence Bank"] : [])]
        : ultraSoon
        ? ["Proposals drafted from your call", "Sent, signed and tracked", "Your pipeline moves to Won when they sign"]
        : [
            "Your contracts sent for e-signature",
            ...(ev ? ["Evidence Bank"] : []),
            ...(props ? ["Proposals drafted from your call", "Your pipeline moves to Won when they sign"] : ["Your pipeline moves to Won when they sign"]),
          ].slice(0, 5))],
    },
  ];
}

/** A cell in the feature table: included, not included, or a few words. */
export type FeatureCell = boolean | string;
const CONTACT_ROW = "Email and phone numbers";
const CREDITS_ROW = "Credits each month";
/** [label, Free, Pro, Ultra]: every feature, short labels, for "Compare every feature". */
export function featureRows(show: PlanShow = planShow()): [string, FeatureCell, FeatureCell, FeatureCell][] {
  const proHas = show.closeHidden;
  const ev = show.soon.includes("evidence") ? SOON_TAG : true;
  const props = show.soon.includes("proposals") ? SOON_TAG : true;
  const [f, p, c] = [WORKFLOW_PLAN.free, WORKFLOW_PLAN.pro, WORKFLOW_PLAN.close];
  return [
    ["Companies, seats, people", `First move each day, others ${COMPANY_PRICE} credits`, true, true],
    ["Seat and posted rates", false, true, true],
    [CONTACT_ROW, `${CONTACT_SAY} each, where added`, `${CONTACT_SAY} each, where added`, `${CONTACT_SAY} each, where added`],
    [CREDITS_ROW, false, String(PRO_CREDITS), String(PRO_CREDITS)],
    [EARN_ROW, true, true, true],
    ["Saved lists", String(FREE_SAVED_VIEWS), "Unlimited", "Unlimited"],
    ["Alerts as they happen", false, true, true],
    ["Slack", "Weekly roles", "Every alert", "Every alert"],
    show.freeSlack ? ["Company alerts in Slack", FREE_SLACK, PRO_SLACK, PRO_SLACK] : [`${FEATURE_NAME} signals in Slack`, false, true, true],
    ["Rate benchmarks", false, "Ranges", "Ranges"],
    ["Claude or ChatGPT, no daily cap", false, true, true],
    ["Workflows (Beta)", String(f.flows), String(proHas ? c.flows : p.flows), String(c.flows)],
    // Contracts coming soon: no plan sells it (owner, 2026-12-15); Ultra shows it as Coming soon (owner, 2026-12-19).
    ["Contracts and e-signature", false, show.soon.includes("contracts") ? false : proHas, show.soon.includes("contracts") ? SOON_TAG : true],
    ["Evidence Bank", false, ev === SOON_TAG ? SOON_TAG : proHas, ev],
    ["Proposals from your call", false, false, props],
    ["Messages and fellow fractionals", true, true, true],
  ];
}

/** A cell of the Free list: what Free has, or "lock" for what needs Pro. */
export type FreeCell = FeatureCell | "lock";
/**
 * "What stays on Free", in the trial's last days (app/post/Billing.tsx FreeTable): the comparison's own rows as two short lists. The
 * second starts with the main thing Pro gives, and a lock marks what goes; the credits keep their number.
 */
export function freeList(show: PlanShow = planShow()): { stays: [string, FreeCell][]; pro: [string, FreeCell][] } {
  const rows = featureRows(show);
  const short = (what: string, free: FeatureCell): [string, FreeCell] => (what === EARN_ROW ? ["Earn credits for facts you add", free] : what === CONTACT_ROW ? [what, `${CONTACT_SAY} each, on Pro too`] : [what, free]);
  return {
    stays: rows.flatMap(([what, free]) => (free ? [short(what, free)] : [])),
    pro: [["All companies, seats and people", "lock"], ...rows.flatMap(([what, free, pro]): [string, FreeCell][] => (free || !pro || pro === SOON_TAG ? [] : [[what, what === CREDITS_ROW ? pro : "lock"]]))],
  };
}
