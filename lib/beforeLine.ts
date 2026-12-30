/**
 * One line in the log as the server starts (lib/table.ts, the web process): of the members with a saved "who gets hired before you",
 * how many hold exactly the usual order for their function (app/onboard/firstView.ts BEFORE_DEFAULTS), which set-up once filled in
 * for them. Numbers only: no id, no name, no function. It changes nothing.
 */
import { usualBefore } from "../app/onboard/firstView";
import type { State } from "./table";

export function beforeLine(s: Pick<State, "profiles">): string {
  let any = 0;
  let same = 0;
  let unsure = 0;
  for (const p of Object.values(s.profiles ?? {})) {
    if (!Array.isArray(p?.before)) continue;
    any++;
    if (!p.before.length) unsure++;
    else if (p.before.join("|") === usualBefore(p.function ?? null).join("|")) same++;
  }
  return `hired before you: ${same} of ${any} saved answers equal the usual order (${unsure} said not sure)`;
}
