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

/**
 * Templates that hold the member's own words (RN_P3_TEMPLATES=1, on top of the rebuilt Proposals): upload a proposal that
 * won, check what Merlin read, and start the next one from it; or start from one of Merlin's six kinds. Unset: the
 * library, the list, the blank page and every answer are as they were.
 *
 * It never goes on for members without the closer reader. Merlin's rules alone left an old client's name in some proposals they
 * had never seen, so RN_P3_TEMPLATES=1 is refused, and all of it stays off, unless RN_P3_SECOND=1 is set and the reader can work
 * (RN_AI_DRAFTS=1, ANTHROPIC_API_KEY, RN_AI_MODEL). Only a test server (RN_SCAN_TEST=1) has templates without it.
 */
const env = (k: string) => (typeof process !== "undefined" ? process.env[k] ?? "" : "").trim();
const yes = (k: string) => /^(1|on|true|yes)$/i.test(env(k));
export const closerReader = (): boolean => yes("RN_P3_SECOND") && env("RN_AI_DRAFTS") === "1" && !!env("ANTHROPIC_API_KEY") && !!env("RN_AI_MODEL");
let told = false;
export function p3TemplatesOn(): boolean {
  if (!yes("RN_P3_TEMPLATES")) return false;
  if (closerReader() || env("RN_SCAN_TEST") === "1") return true;
  if (!told) (told = true), console.error("RN_P3_TEMPLATES is refused: it needs RN_P3_SECOND=1, RN_AI_DRAFTS=1, ANTHROPIC_API_KEY and RN_AI_MODEL. Templates stay off.");
  return false;
}
export const p3TemplatesFor = (email: string | null | undefined): boolean => p3TemplatesOn() && p3For(email);
/** Any company's branding on a proposal, read from its website and changed by hand (lib/proposals/brand). On top of RN_PROPOSALS3. Unset: a page's colors come from ./brand.ts, as before. */
export const p3BrandOn = (): boolean => /^(1|on|true|yes)$/i.test((typeof process !== "undefined" ? process.env.RN_P3_BRAND ?? "" : "").trim());
