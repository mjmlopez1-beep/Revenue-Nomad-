/**
 * "See it as a member": an admin who looks at Merlin as a member changes none of their own deals from that view. Requests
 * made while looking run inside `looking` (lib/apiGuard.ts), and bringing the admin's own pipeline up to date waits for
 * their own view (lib/pipelineActions.ts detectNow). It goes by member, never by request alone: work done for other members
 * inside the same request goes on as always.
 */
import { AsyncLocalStorage } from "node:async_hooks";

/** One for every copy of this module in the process. */
const g = globalThis as { __merlinLook?: AsyncLocalStorage<string> };
const look = (g.__merlinLook ??= new AsyncLocalStorage<string>());
/** Run `fn` as this admin's look. */
export const looking = <T>(adminId: string, fn: () => T): T => look.run(adminId, fn);
/** Is this member the admin who is only looking? */
export const isLooking = (memberId: string): boolean => look.getStore() === memberId;
