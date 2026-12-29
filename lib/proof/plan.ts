/**
 * Which plan each part of the Proof page needs (owner, Dec 29, 2026). THE ONE LINE to change.
 *   page    the case study pages and the Proof page. "free": a Free member's one case study has them too.
 *   domain  the member's own web address.
 *   talk    the Talk button and its form. Without it the page leads to the member's own website. Messages already received stay readable on every plan.
 */
export const PROOF_PLANS: Record<"page" | "domain" | "talk", "free" | "pro"> = { page: "free", domain: "free", talk: "pro" };
