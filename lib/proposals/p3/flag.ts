/**
 * Proposals, rebuilt (RN_PROPOSALS3): intake in one box, an outline first, then the block page, the
 * client's branded page, accept to contract. Unset: nothing here runs and Proposals is as it was.
 *
 *   RN_PROPOSALS3=1       on for every member
 *   RN_PROPOSALS3=optin   on for admins only (RN_ADMIN_EMAILS), while it is tried out
 */
export type P3Mode = "off" | "optin" | "on";
export function p3Mode(): P3Mode {
  const v = (typeof process !== "undefined" ? process.env.RN_PROPOSALS3 ?? "" : "").trim().toLowerCase();
  return /^(1|on|true|yes)$/.test(v) ? "on" : v === "optin" ? "optin" : "off";
}
const adminEmail = (email: string | null | undefined) => {
  const admins = (process.env.RN_ADMIN_EMAILS || "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  return !!email && admins.includes(email.toLowerCase());
};
/** Is the rebuilt Proposals on for this member (by their email: an admin, under optin). */
export const p3For = (email: string | null | undefined, mode: P3Mode = p3Mode()): boolean => mode === "on" || (mode === "optin" && adminEmail(email));

/** Any company's branding on a proposal, read from its website and changed by hand (lib/proposals/brand). On top of RN_PROPOSALS3. Unset: a page's colors come from ./brand.ts, as before. */
export const p3BrandOn = (): boolean => /^(1|on|true|yes)$/i.test((typeof process !== "undefined" ? process.env.RN_P3_BRAND ?? "" : "").trim());
