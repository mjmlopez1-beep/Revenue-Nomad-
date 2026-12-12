/**
 * "Coming soon" (owner decision 2026-11-30): features a member sees by name with a "Coming soon"
 * tag, and an admin keeps in full, behind one switch:
 *
 *   RN_SOON=proposals,evidence   a comma list. Unset (or empty): nothing changes for anyone.
 *
 *   proposals   Proposals (old and rebuilt), Merlin drafting from a call, an SOW, a deck, Prepare it
 *               for Claude, the proposal triggers and the Deal desk. The contract tool (Contracts,
 *               e-signature of an uploaded document) is not part of it and stays live on its own.
 *   evidence    Evidence Bank: the cases, matching, the workflow steps that use them.
 *
 * For a member (not an admin in RN_ADMIN_EMAILS) a feature that is soon: its nav entry shows the name
 * with "Coming soon" and opens a short page saying what it will do; its APIs refuse; the workflow
 * steps and triggers that need it are hidden and refused; the plans, the landing page, upsells,
 * onboarding and emails stop selling it. What a member already made is kept, untouched.
 *
 * Shared by server and client: the server reads the switch, the app reads Me.soon and View.live.soon.
 */

export const SOON_KEYS = ["proposals", "evidence"] as const;
export type SoonKey = (typeof SOON_KEYS)[number];
export const isSoonKey = (v: unknown): v is SoonKey => (SOON_KEYS as readonly unknown[]).includes(v);

const envOn = (name: string): boolean => /^(1|on|true|yes)$/i.test((typeof process !== "undefined" ? process.env[name] ?? "" : "").trim());

/**
 * The proposal builder (owner decision 2026-12-12): held back until it is ready. Off unless
 * RN_PROPOSALS=on: Proposals is then "Coming soon" for every member, the trial included, and nothing
 * leads into the builder. Its code and every proposal already made are kept. Off is the code default.
 */
export const proposalsOn = (): boolean => envOn("RN_PROPOSALS");

/** RN_SOON as the server reads it, with Proposals soon unless RN_PROPOSALS=on: the features that are soon for members, in SOON_KEYS order. */
export function soonList(): SoonKey[] {
  const raw = (typeof process !== "undefined" ? process.env.RN_SOON ?? "" : "").toLowerCase();
  const want = new Set(raw.split(",").map((x) => x.trim()).filter(Boolean));
  if (!proposalsOn()) want.add("proposals");
  return SOON_KEYS.filter((k) => want.has(k));
}

const adminEmail = (email: string | null | undefined) => {
  const admins = (typeof process !== "undefined" ? process.env.RN_ADMIN_EMAILS ?? "" : "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  return !!email && admins.includes(email.toLowerCase());
};

/** The features that are soon for this member (by their email): none for an admin. */
export const soonOf = (email: string | null | undefined, list: SoonKey[] = soonList()): SoonKey[] => (adminEmail(email) ? [] : list);
/** Is this feature soon for this member: on the switch, and they are not an admin. */
export const soonFor = (key: SoonKey, email: string | null | undefined, list: SoonKey[] = soonList()): boolean => list.includes(key) && !adminEmail(email);

/** The tag on a nav entry, a plan row or a card. */
export const SOON_TAG = "Coming soon";

/** What each one will do, on its Coming soon page, in plain words. */
export const SOON_PAGE: Record<SoonKey, { name: string; does: string; kept: (n: number) => string | null }> = {
  proposals: {
    name: "Proposals",
    does: "Merlin will draft your proposal from your call, in your own template, ready for you to check and send for signature.",
    kept: (n) => (n > 0 ? `Your ${n === 1 ? "proposal is" : `${n.toLocaleString("en-US")} proposals are`} kept. They will be here when Proposals opens.` : null),
  },
  evidence: {
    name: "Evidence Bank",
    does: "Your past results, kept as cases: what the client needed, what you did and what changed. Merlin will match the closest ones to a company, so you can show a client work like theirs.",
    kept: (n) => (n > 0 ? `Your ${n === 1 ? "case is" : `${n.toLocaleString("en-US")} cases are`} kept. They will be here when Evidence Bank opens.` : null),
  },
};
/** The page's line under what it will do. */
export const SOON_ON_WAY = "It is on its way. Nothing for you to do until then.";
/** Contracts stays live: the Proposals page says where it is. */
export const SOON_CONTRACTS = "Contracts is open now: drop in your own agreement and send it for e-signature.";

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
}
let shown: PlanShow = { closeHidden: closeHiddenOn(), soon: soonList() };
export const planShow = (): PlanShow => shown;
export const setPlanShow = (x: PlanShow) => void (shown = { closeHidden: !!x.closeHidden, soon: [...x.soon] });

/** What an API says to a member when they ask for a feature that is soon (403). */
export const soonRefusal = (key: SoonKey) => `${SOON_PAGE[key].name} is coming soon. What you already made is kept.`;

/** The status and body of that refusal, for a route. */
export const SOON_STATUS = 403;

/** Proposals is "Coming soon" in what is shown now (the app sets it from Me before it draws): every entry point into the builder hides. */
export const proposalsSoonNow = (): boolean => planShow().soon.includes("proposals");
/** Evidence Bank is "Coming soon" in what is shown now: every button and card that leads into it hides (tester report 2026-12-12). */
export const evidenceSoonNow = (): boolean => planShow().soon.includes("evidence");
