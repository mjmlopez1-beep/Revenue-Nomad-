/**
 * My signal engine (RN_SIGNALS): the member's own signals ("My signals" settings), the Act now list in
 * Crystal Ball, and the workflow trigger "A company enters my Act now list". Unset: nothing here runs,
 * nothing is shown, and the API answers 404.
 *
 *   RN_SIGNALS=1       on for every member
 *   RN_SIGNALS=optin   on for admins only (RN_ADMIN_EMAILS), while it is tried out
 *
 * Pure: no Node imports, so the server, the routes and the tests read the same rule.
 */
export type SignalsMode = "off" | "optin" | "on";
export function signalsMode(): SignalsMode {
  const v = (typeof process !== "undefined" ? process.env.RN_SIGNALS ?? "" : "").trim().toLowerCase();
  return /^(1|on|true|yes)$/.test(v) ? "on" : v === "optin" ? "optin" : "off";
}
const adminEmail = (email: string | null | undefined) => {
  const admins = (process.env.RN_ADMIN_EMAILS || "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  return !!email && admins.includes(email.toLowerCase());
};
/** Is My signal engine on for this member (by their email: an admin, under optin). */
export const signalsFor = (email: string | null | undefined, mode: SignalsMode = signalsMode()): boolean => mode === "on" || (mode === "optin" && adminEmail(email));
/** Said with the 404 while it is off for the member. */
export const SIGNALS_OFF = "My signals isn't switched on for you yet.";
