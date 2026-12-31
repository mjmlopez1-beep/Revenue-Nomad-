/**
 * The new Pipeline and Money for the owner's own account first: RN_PIPE2=owner, RN_MONEY=owner, RN_BI=owner (each beside =1, on
 * for everyone; anything else is off). RN_MONEY_BUILD=owner is a fourth, on top of them. RN_GDRIVE=owner (lib/gdrive) is on its own.
 *
 * A switch that says "owner" is off everywhere (lib/pipeline.ts pipe2On, moneyOn, biOn), and on only inside `asOwner`. These
 * go inside it, and only for the owner's own member record (lib/table.ts isOwner: the first address in RN_ADMIN_EMAILS):
 *
 *   ownerPage     the owner's own requests for their Pipeline and Money, from their own session. Never while they see Merlin as
 *                 a member, and never by an address, a header or a setting of the browser.
 *   ownerRules    bringing the owner's own deals up to date with their calendar and email, whoever asks (lib/pipelineActions.ts
 *                 detectNow), so a deal's days are kept by one set of rules.
 *   a proposal    one of the owner's sent, signed or declined, whoever's request that is (lib/table.ts setPipelineHook): their deal
 *                 gets its price, how long it runs and a price paid once.
 *
 *   their clients   whether the owner's own Claude or ChatGPT is offered draft_my_clients (lib/moneyBuild.ts, RN_MONEY_BUILD=owner).
 *                   Nothing else of the connector.
 *   their files     Google Drive's own addresses, the way back from Google, and whether their pages offer it (lib/gdrive/who.ts).
 *
 *   their Messages  the new Messages (RN_MSG2=owner, lib/ui3.ts msg2On): what the page is told, and what an answer carries for the
 *                   member who reads it (lib/table.ts msg2For). Another member reads a company the owner shared as words.
 *
 *   timed work      what the clock does to one member's Pipeline or Money goes by the rules that member's pages have (`byTheirRules`,
 *                   `ownerRules`): "Remind me" on Money, an Undo past its minutes, the follow-ups in the morning email, a note
 *                   that went at its time, and a workflow's step that adds or moves a deal.
 *
 * RN_SETUP3=owner (lib/setup3.ts) is on its own: the shorter set-up for the owner and the test members the owner made.
 * RN_HOME3=owner (lib/home3.ts) and RN_HOME4=owner (lib/home4.ts) are too: a new Home, for the same people.
 * RN_PIPE_START=owner (lib/pipeStart.ts) as well: how Pipeline and Money begin. It is drawn where RN_BI is on, so with
 * RN_BI=owner it reaches the owner alone.
 *
 * So what nobody thought of stays off: the rest of the connector, other emails, Slack, the bell, admin, other members and other
 * admins. Work for everyone that such a request starts leaves it again (`everyones`): the state's one writer, a list that is
 * kept for later, a workflow. Server only.
 */
import { AsyncLocalStorage } from "node:async_hooks";

/** One for every copy of this module in the process. lib/pipeline.ts is in the browser too, so it reads it from here by name. */
const g = globalThis as { __merlinOwnerFirst?: AsyncLocalStorage<string | undefined> };
const scope = (g.__merlinOwnerFirst ??= new AsyncLocalStorage<string | undefined>());

/** Does any of the switches say "owner"? */
export const ownerFirst = (): boolean => [process.env.RN_PIPE2, process.env.RN_MONEY, process.env.RN_BI, process.env.RN_MONEY_BUILD, process.env.RN_GDRIVE, process.env.RN_MSG2].includes("owner");
/** Run `fn` with the new parts on, as the owner. */
export const asOwner = <T>(ownerId: string, fn: () => T): T => scope.run(ownerId, fn);
/** Run `fn` as it runs for everyone. */
export const everyones = <T>(fn: () => T): T => (scope.getStore() === undefined ? fn() : scope.run(undefined, fn));
/** `fn`, to be run later in another's turn, still as it was asked here: changes queue, and one writer runs them all. */
export function askedHere<A extends unknown[], T>(fn: (...a: A) => T): (...a: A) => T {
  if (!ownerFirst()) return fn;
  const who = scope.getStore();
  return (...a) => scope.run(who, () => fn(...a));
}

const cookieOf = (req: Request, name: string): string | null => {
  const m = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.get("cookie") ?? "");
  try {
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return m![1];
  }
};
/** The owner's own request for their Pipeline or Money runs with the new parts on. Everyone else's runs as it is. */
export async function ownerPage<T>(req: Request, fn: () => Promise<T>): Promise<T> {
  if (!ownerFirst()) return fn();
  const token = cookieOf(req, "rn_table");
  if (!token || cookieOf(req, "rn_as_member") === "1" || new URL(req.url).searchParams.get("as") === "member") return fn();
  const { isOwner, memberForToken } = await import("./table");
  const me = await memberForToken(token);
  return me && isOwner(me) ? asOwner(me.id, fn) : fn();
}
/** Work on one member's Pipeline or Money, whoever's turn it runs in, by the rules their own pages have. `owner`: lib/table.ts isOwner. */
export const byTheirRules = <T>(memberId: string, owner: boolean, fn: () => T): T => (!ownerFirst() ? fn() : owner ? asOwner(memberId, fn) : everyones(fn));
/** This member's own deals are moved by the rules their pages have. */
export async function ownerRules<T>(me: { id: string } & Parameters<typeof import("./table").isOwner>[0], fn: () => Promise<T>): Promise<T> {
  if (!ownerFirst()) return fn();
  const { isOwner } = await import("./table");
  return byTheirRules(me?.id ?? "", isOwner(me), fn);
}
