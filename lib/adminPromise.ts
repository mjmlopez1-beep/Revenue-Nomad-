/**
 * What the privacy page promises about what admins see (app/privacy/Privacy.tsx).
 *
 * A member who joined with Privacy 1.9, and everyone else from January 1, 2027 (lib/policy/steps.ts, Privacy 1.12), is told Revenue Nomad's admins see
 * the steps they take, such as "Added a company to the pipeline", and never which company. Before a member's own start the promise is
 * still "as totals only": no deal step shows beside their name, and nothing says a named member has none. The switch off
 * puts a member back under it at once. Totals over every member stay.
 *
 * scripts/test-admin-promise.mts fails when a named step shows for a member the wording doesn't cover.
 */
import { recordsNow } from "./policy/steps";
import type { State } from "./table";

export const namedStepsOk = (s: Pick<State, "grow">, id: string, nowMs: number): boolean => recordsNow(s, id, nowMs);
