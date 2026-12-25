/**
 * "See it as a member": an admin who looks at Merlin as a member changes none of their own deals from that view. Requests
 * made while looking run inside `looking` (lib/apiGuard.ts), and bringing the admin's own pipeline up to date waits for
 * their own view (lib/pipelineActions.ts detectNow). It goes by member, never by request alone: work done for other members
 * inside the same request goes on as always.
 *
 * What a member does that changes their deals is refused from that view: the actions in `changesDeals`, and at their own
 * routes the sends of proposals, documents and notes, and a workflow run by hand.
 */
import { AsyncLocalStorage } from "node:async_hooks";

/** One for every copy of this module in the process. */
const g = globalThis as { __merlinLook?: AsyncLocalStorage<string> };
const look = (g.__merlinLook ??= new AsyncLocalStorage<string>());
/** Run `fn` as this admin's look. */
export const looking = <T>(adminId: string, fn: () => T): T => look.run(adminId, fn);
/** Is this member the admin who is only looking? Ask before `mutate`, never in it: writes queue, and one can run in another request's turn. */
export const isLooking = (memberId: string): boolean => look.getStore() === memberId;
/** Does this request come from an admin who is only looking? */
export const lookingNow = (): boolean => look.getStore() !== undefined;
/** Does this action change its member's own deals: a deal, one of today's moves, a message about a seat, a lead taken or a team joined? */
export const changesDeals = (a: unknown): boolean => {
  const { type, take, join, yes } = (a ?? {}) as { type?: unknown; take?: unknown; join?: unknown; yes?: unknown };
  const t = String(type);
  return /^(move$|pipeline\.|message\.start$)/.test(t) || (t === "peer.answer" && !!take) || (t === "peer.teamAnswer" && !!join) || (t === "workflow.approve" && yes === true);
};
