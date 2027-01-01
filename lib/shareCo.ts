/**
 * A company shared in a message (RN_MSG2). The message keeps the company's internal id and a line that names nothing, so an email,
 * Slack, a workflow or a draft that reads the text learns no more than that something was shared. Who may see which company is asked
 * again for every reader, each time it is read.
 */
import { ActionError, tableInternals as T, type Member, type Seed, type State } from "./table";
import { HIDDEN_COMPANY } from "./tableFields";
import type { SharedCo } from "./tableTypes";

/** What is stored as the message's words. */
export const SHARED_SAY = "Shared a company.";

/** The company as `me` may see it: named, else "Locked company" with its industry and size. Null once it is off Merlin. */
export function sharedCo(seed: Seed, s: State, me: Member, internal: string): SharedCo | null {
  const g = T.graph(seed, s);
  const node = g.companies.get(internal);
  if (!node) return null;
  const locked = T.identityHidden(g, s, T.memberIndex(seed, s), T.tracksOf(seed, s), me, internal);
  return { id: T.pubId(internal), name: locked ? HIDDEN_COMPANY : node.name, ...(locked ? { locked: true as const } : {}), industry: T.live(node, s, "industry") ?? null, size: T.live(node, s, "employees") ?? null };
}
/** The same in words, for a reader whose page draws no card. */
export const sharedSay = (co: SharedCo | null): string => (!co ? SHARED_SAY : co.locked ? "Shared a locked company." : `Shared ${co.name}.`);

/** The company a member asks to share, by its public id: only one they can name themselves. */
export function shareable(seed: Seed, s: State, me: Member, pub: unknown): string {
  const want = String(pub ?? "").slice(0, 80);
  const g = T.graph(seed, s);
  for (const id of g.companies.keys())
    if (T.pubId(id) === want) {
      if (T.identityHidden(g, s, T.memberIndex(seed, s), T.tracksOf(seed, s), me, id)) throw new ActionError("Unlock this company first. Then you can share it.");
      return id;
    }
  throw new ActionError("That company isn't on Merlin anymore.");
}
