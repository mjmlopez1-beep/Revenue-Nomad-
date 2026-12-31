/**
 * "Coming soon" (owner decisions 2026-11-30 and 2026-12-15): features shown by name with a "Coming soon"
 * tag, behind switches:
 *
 *   RN_SOON=evidence           a comma list of features soon for members (an admin in RN_ADMIN_EMAILS keeps them).
 *   RN_PROPOSALS=on            reopens Proposals. Unset (the code default): Proposals is soon for EVERYONE, admins too.
 *   RN_CONTRACTS_OPEN=on       reopens Contracts. Unset (the code default): Contracts is soon for EVERYONE, admins too.
 *
 *   proposals   Proposals (old and rebuilt), Merlin drafting from a call, an SOW, a deck, Prepare it
 *               for Claude, the proposal triggers and the Deal desk.
 *   contracts   Contracts: uploading an agreement, Merlin placing its fields, sending it for e-signature,
 *               saved contracts.
 *   evidence    Evidence Bank: the cases, matching, the workflow steps that use them. A test member the owner made has it while RN_CASES is on.
 *
 * Owner, 2026-12-15: "Proposals and Contracts should be just not available right now. Neither of them
 * have been stress tested. I don't want anyone to be able to get into those pages." So while their
 * switch is off nobody gets in, admins included: the nav entry shows the name with "Coming soon" and
 * opens the product's Coming soon page (app/post/ComingSoon.tsx) with Request beta access; the APIs
 * and connector tools that make, change or send one refuse; the workflow steps and triggers that need
 * it are hidden and refused; the plans, the landing page, upsells, onboarding and emails stop selling
 * it. What a member already made is kept, untouched, and a client's signing link for a document
 * already sent (/sign, /check, /signed) keeps working, so nobody is stuck mid-signature.
 *
 * Shared by server and client: the server reads the switches, the app reads Me.soon and View.live.soon.
 */

import { freeSlackOn } from "./radar/freeSlack";

export const SOON_KEYS = ["proposals", "contracts", "evidence"] as const;
export type SoonKey = (typeof SOON_KEYS)[number];
export const isSoonKey = (v: unknown): v is SoonKey => (SOON_KEYS as readonly unknown[]).includes(v);

const envOn = (name: string): boolean => /^(1|on|true|yes)$/i.test((typeof process !== "undefined" ? process.env[name] ?? "" : "").trim());

/**
 * The proposal builder (owner decisions 2026-12-12 and 2026-12-15): held back until it is ready. Off
 * unless RN_PROPOSALS=on: Proposals is then "Coming soon" for everyone, admins and the trial included,
 * and nothing leads into the builder. Its code and every proposal already made are kept.
 */
export const proposalsOn = (): boolean => envOn("RN_PROPOSALS");
/** Contracts (owner decision 2026-12-15): held back until it is stress tested. Off unless RN_CONTRACTS_OPEN=on, for everyone, admins included. */
export const contractsOn = (): boolean => envOn("RN_CONTRACTS_OPEN");

/** Soon for everyone, admins included, while its own switch is off (Proposals and Contracts). */
export const soonForAll = (k: SoonKey): boolean => (k === "proposals" ? !proposalsOn() : k === "contracts" ? !contractsOn() : false);

/** RN_SOON as the server reads it, with Proposals and Contracts soon unless their switch is on: the features that are soon for members, in SOON_KEYS order. */
export function soonList(): SoonKey[] {
  const raw = (typeof process !== "undefined" ? process.env.RN_SOON ?? "" : "").toLowerCase();
  const want = new Set(raw.split(",").map((x) => x.trim()).filter(Boolean));
  for (const k of SOON_KEYS) if (soonForAll(k)) want.add(k);
  return SOON_KEYS.filter((k) => want.has(k));
}

const adminEmail = (email: string | null | undefined) => {
  const admins = (typeof process !== "undefined" ? process.env.RN_ADMIN_EMAILS ?? "" : "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  return !!email && admins.includes(email.toLowerCase());
};

/**
 * Who Evidence Bank is open to though RN_SOON names it, besides an admin: the test members the owner made, while the two-page case studies are
 * on (RN_CASES, lib/table.ts says who they are). Kept by name, one for every copy of this module in the process. Unset in the browser, which reads Me.soon.
 */
const g = globalThis as { __merlinSoonPast?: (email: string) => boolean };
export const setSoonPast = (fn: (email: string) => boolean): void => void (g.__merlinSoonPast = fn);
const past = (k: SoonKey, email: string | null | undefined): boolean => k === "evidence" && !!email && !!g.__merlinSoonPast?.(email.toLowerCase());

/** The features that are soon for this member (by their email): for an admin, only those soon for everyone (Proposals and Contracts while their switch is off). */
export const soonOf = (email: string | null | undefined, list: SoonKey[] = soonList()): SoonKey[] => (adminEmail(email) ? list.filter(soonForAll) : list.filter((k) => !past(k, email)));
/** Is this feature soon for this member: on the list, and they are not an admin unless it is soon for everyone. */
export const soonFor = (key: SoonKey, email: string | null | undefined, list: SoonKey[] = soonList()): boolean => list.includes(key) && (soonForAll(key) || (!adminEmail(email) && !past(key, email)));

/** The tag on a nav entry, a plan row or a card. */
export const SOON_TAG = "Coming soon";

/**
 * Each product's Coming soon page (app/post/ComingSoon.tsx): its name as the headline, one line on what
 * it will do (12 words or fewer), up to 3 short benefit tiles, and what the member already made, kept.
 */
export interface SoonPage {
  name: string;
  /** One line, 12 words or fewer. */
  does: string;
  /** Up to 3 tiles: a short title and one short line. */
  tiles: { t: string; d: string }[];
  kept: (n: number) => string | null;
}
export const SOON_PAGE: Record<SoonKey, SoonPage> = {
  proposals: {
    name: "Proposals",
    does: "Turn a sales call into a signed proposal in minutes.",
    tiles: [
      { t: "Drafted from your call", d: "What the client said fills your template." },
      { t: "In your own words", d: "Your template, your voice, your prices." },
      { t: "Signed online", d: "Your client signs from one link." },
    ],
    kept: (n) => (n > 0 ? `Your ${n === 1 ? "proposal is" : `${n.toLocaleString("en-US")} proposals are`} kept.` : null),
  },
  contracts: {
    name: "Contracts",
    does: "Send your own agreement for e-signature from Merlin.",
    tiles: [
      { t: "Drop in your PDF", d: "Upload the agreement you already use." },
      { t: "Fields placed for you", d: "Merlin finds where everyone signs." },
      { t: "Track every signature", d: "See when it is opened and signed." },
    ],
    kept: (n) => (n > 0 ? `Your ${n === 1 ? "contract is" : `${n.toLocaleString("en-US")} contracts are`} kept.` : null),
  },
  evidence: {
    name: "Evidence Bank",
    does: "Your past results as cases, matched to each company you pursue.",
    tiles: [
      { t: "Your wins, kept", d: "What the client needed and what changed." },
      { t: "Matched to a company", d: "The closest cases for each company." },
      { t: "Client names hidden", d: "Shown only when you say so." },
    ],
    kept: (n) => (n > 0 ? `Your ${n === 1 ? "case is" : `${n.toLocaleString("en-US")} cases are`} kept.` : null),
  },
};
/** The page's button, and what it says once the member is on the list. */
export const SOON_ASK = "Request beta access";
export const SOON_ON_LIST = "Merlin will email you when the beta opens.";

/**
 * Ultra, the third plan (stored and in code as "close"; owner decisions 2026-11-30 and 2026-12-12):
 * not on sale at launch. Until RN_ULTRA=on it shows as "Coming soon" with no price or button, it can't
 * be bought or moved to anywhere (checkout and the tier move refuse it, admins too), and every gate
 * that was Close's and works today (Contracts and e-signature, Evidence Bank, Merlin placing fields)
 * opens on Pro and in the trial, which is then named after Pro. A member already paying for the old
 * Close plan keeps it exactly as it is, under its new name.
 *
 *   RN_ULTRA=on         Ultra on sale, as Close was.
 *   unset               Ultra coming soon (the code default).
 *   RN_CLOSE_HIDDEN=1   Ultra coming soon even with RN_ULTRA=on (the old switch, kept so it still hides).
 */
export const ultraOn = (): boolean => envOn("RN_ULTRA");
/** Ultra is not on sale (the old "Close hidden"): the code default. */
export const closeHiddenOn = (): boolean => !ultraOn() || envOn("RN_CLOSE_HIDDEN");
/** Ultra is not on sale for this member: the same for everyone, admins included, so nobody can buy it. */
export const closeHiddenFor = (_email?: string | null): boolean => closeHiddenOn();

/**
 * What the plan words shown here follow: Close hidden, and the features "Coming soon". The server
 * starts from its switches (the emails, the Terms); the app sets them from Me (closeHidden, soon) or,
 * signed out, from View.live, before it draws (lib/billing/rules.ts showPlans).
 */
export interface PlanShow {
  closeHidden: boolean;
  soon: SoonKey[];
  /** Free gets one company a day in Slack, its name hidden (Me.freeSlack). */
  freeSlack?: boolean;
}
/** The server's own switches, for its first draw (the Terms, the landing page). */
export const planShowNow = (): PlanShow => ({ closeHidden: closeHiddenOn(), soon: soonList(), ...(freeSlackOn() ? { freeSlack: true } : {}) });
let shown: PlanShow = planShowNow();
export const planShow = (): PlanShow => shown;
export const setPlanShow = (x: PlanShow) => void (shown = { closeHidden: !!x.closeHidden, soon: [...x.soon], ...(x.freeSlack ? { freeSlack: true } : {}) });

/** What an API says to a member when they ask for a feature that is soon (403). */
export const soonRefusal = (key: SoonKey) => `${SOON_PAGE[key].name} is coming soon. Merlin kept what you made.`;

/** The status and body of that refusal, for a route. */
export const SOON_STATUS = 403;

/** Proposals is "Coming soon" in what is shown now (the app sets it from Me before it draws): every entry point into the builder hides. */
export const proposalsSoonNow = (): boolean => planShow().soon.includes("proposals");
/** Contracts is "Coming soon" in what is shown now: every entry point into it (upload, send for signature, saved contracts) hides. */
export const contractsSoonNow = (): boolean => planShow().soon.includes("contracts");
/** Evidence Bank is "Coming soon" in what is shown now: every button and card that leads into it hides (tester report 2026-12-12). */
export const evidenceSoonNow = (): boolean => planShow().soon.includes("evidence");
