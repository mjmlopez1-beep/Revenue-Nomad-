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

/** RN_SOON as the server reads it: the features that are soon for members, in SOON_KEYS order. */
export function soonList(): SoonKey[] {
  const raw = (typeof process !== "undefined" ? process.env.RN_SOON ?? "" : "").toLowerCase();
  const want = new Set(raw.split(",").map((x) => x.trim()).filter(Boolean));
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
    does: "Merlin will draft your proposal from your call, in your own template and voice, with your fees and dates filled in. You will check it, send it for e-signature and see when they open it.",
    kept: (n) => (n > 0 ? `Your ${n === 1 ? "proposal is" : `${n.toLocaleString("en-US")} proposals are`} kept. They will be here when Proposals opens.` : null),
  },
  evidence: {
    name: "Evidence Bank",
    does: "Your past results, kept as cases: what the client needed, what you did and what changed. Merlin will match the closest ones to a company, so you can show a client work like theirs.",
    kept: (n) => (n > 0 ? `Your ${n === 1 ? "case is" : `${n.toLocaleString("en-US")} cases are`} kept. They will be here when Evidence Bank opens.` : null),
  },
};
/** The page's line under what it will do. */
export const SOON_ON_WAY = "It is on its way. We will tell you when it opens. Nothing for you to do until then.";
/** Contracts stays live: the Proposals page says where it is. */
export const SOON_CONTRACTS = "Contracts is open now: drop in your own agreement and send it for e-signature.";

/**
 * Close hidden (owner decision 2026-11-30, for the beta): one paid plan, Pro, and it includes Contracts.
 *
 *   RN_CLOSE_HIDDEN=1   no Close card or "Upgrade to Close" anywhere (landing, plans, billing, upsells,
 *                       emails, FAQ, Terms); every Close gate still live (Contracts, and whatever is not
 *                       "Coming soon") opens on Pro and in the trial, which is then named after Pro. A member
 *                       already paying for Close keeps it exactly as it is. Admins still see Close.
 *   unset               today's behaviour.
 */
export const closeHiddenOn = (): boolean => /^(1|on|true|yes)$/i.test((typeof process !== "undefined" ? process.env.RN_CLOSE_HIDDEN ?? "" : "").trim());
/** Close is hidden for this member (by their email): never for an admin. */
export const closeHiddenFor = (email: string | null | undefined): boolean => closeHiddenOn() && !adminEmail(email);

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
