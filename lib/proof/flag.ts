import { casesOn } from "../cases/flag";

const on = (v: string | undefined) => /^(1|on|true)$/i.test((v ?? "").trim());
const env = (k: "RN_CASE_PAGES" | "RN_PROOF_DOMAINS") => (typeof process !== "undefined" ? process.env[k] : "");
/**
 * Public case study pages and the Proof page (RN_CASE_PAGES=1, off by default, and only with RN_CASES). Off, every address
 * under /proof answers "not found" and no screen offers one.
 */
export const casePagesOn = (): boolean => casesOn() && on(env("RN_CASE_PAGES"));
/** The member's own web address for their Proof page (RN_PROOF_DOMAINS=1, off by default, and only with RN_CASE_PAGES). */
export const proofDomainsOn = (): boolean => casePagesOn() && on(env("RN_PROOF_DOMAINS"));
