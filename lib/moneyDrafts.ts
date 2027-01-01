/**
 * Clients read from an SOW, or sent by Claude or ChatGPT, waiting for "Looks right" (lib/moneySow/draft.ts):
 *
 *   freshDrafts   the ones still waiting (14 days), as they read today beside the clients on file
 *   sweepDrafts   takes the old ones out of the book
 *   finishDraft   the agreement, once every question is answered; or the question that is still open
 *
 * Pure: the browser runs the same code.
 */
export { finishDraft, freshDrafts, sweepDrafts } from "./moneySow/draft";
