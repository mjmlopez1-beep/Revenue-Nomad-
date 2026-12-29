/**
 * Which plan each part of the Proof page needs. THE ONE LINE to change when the owner decides (Dec 29, 2026: not decided yet).
 *   page    the case study pages and the Proof page on Merlin's address. "free": a Free member's one case study has them too.
 *   domain  the member's own web address.
 */
export const PROOF_PLANS: { page: "free" | "pro"; domain: "free" | "pro" } = { page: "free", domain: "pro" };
