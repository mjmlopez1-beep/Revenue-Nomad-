import { casesOn, switchSays } from "../cases/flag";

const on = (v: string | undefined) => /^(1|on|true)$/i.test((v ?? "").trim());
const env = (k: "RN_PROOF_DOMAINS" | "RN_PROOF_TRACK" | "RN_PROOF_LEADS") => (typeof process !== "undefined" ? process.env[k] : "");
/**
 * Public case study pages and the Proof page (RN_CASE_PAGES=1, off by default, and only with RN_CASES). Off, every address
 * under /proof answers "not found" and no screen offers one. RN_CASE_PAGES=owner: the owner's and their test members' alone.
 * Whether one member has them is lib/table.ts casePagesFor (lib/cases/who.ts pagesOpen).
 */
export const casePagesOn = (): boolean => casesOn() && !!switchSays("RN_CASE_PAGES");
/** The Talk button, its form and what comes of it (RN_PROOF_LEADS=1, off by default, and only with RN_CASE_PAGES). Off, a page leads to the member's own website. */
export const proofLeadsOn = (): boolean => casePagesOn() && on(env("RN_PROOF_LEADS"));
/** Who read a public page (RN_PROOF_TRACK=1, off by default, and only with RN_CASE_PAGES; ./seen.ts needs RN_LOOK_HOME too). Off, a page tells Merlin nothing. */
export const proofTrackOn = (): boolean => casePagesOn() && on(env("RN_PROOF_TRACK"));
/** The member's own web address for their Proof page (RN_PROOF_DOMAINS=1, off by default, and only with RN_CASE_PAGES). */
export const proofDomainsOn = (): boolean => casePagesOn() && on(env("RN_PROOF_DOMAINS"));
