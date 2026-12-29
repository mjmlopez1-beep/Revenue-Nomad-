/**
 * Clients the member's own Claude or ChatGPT found in their files (the connector's add_my_clients, lib/mcp/clients.ts):
 * "Find my signed SOWs and add my clients to Merlin." Merlin never sees the files. The app sends each term with the sentence it
 * stands in, and the same rules that read an uploaded SOW read those sentences: a value that isn't in its own sentence is left
 * out and said back, and becomes a question for the member.
 *
 * Drafts only. Nothing here writes a client: each one waits in Money until the member taps "Looks right".
 */
import { randomBytes } from "crypto";
import { aside } from "../apart/files";
import { localDay } from "../localDay";
import type { MoneyBook } from "../moneyTypes";
import { loadState, tableInternals as T, zoneOf, type Member } from "../table";
import { SOW_DRAFTS_MAX } from "./draft";
import { ownNames } from "./own";
import { sameClient } from "./same";
import { NONE_SAVED, type AppDraft } from "./sent";
import { addDraftsIn } from "./store";
import { AppProblem } from "./words";

export { APP_CLIENTS_MAX, CLIENTS_INPUT } from "./sent";
export { AppProblem };

/** On the member's list with the same pay and days already: nothing new to check. */
const onList = (b: MoneyBook | undefined, d: AppDraft): boolean =>
  !!b?.clients.some((c) => sameClient(c.name, d.name) && (d.term.cents === undefined || c.terms.some((t) => t.cents === d.term.cents && (!d.term.start || t.start === d.term.start) && (!d.term.until || t.until === d.term.until))));
/** Claude and ChatGPT by name. The name any other app registered under is its own word, so it is never shown. */
export const appWord = (raw: string | undefined): string => (/chatgpt|openai/i.test(raw ?? "") ? "ChatGPT" : /claude|anthropic/i.test(raw ?? "") ? "Claude" : "your app");

/** add_my_clients: saves the drafts for the signed-in member, and says what was read, what is left to ask and what was left out. */
export async function clientsFromApp(me: Member, app: string | undefined, raw: unknown, nowMs = Date.now()): Promise<Record<string, unknown>> {
  const s = await loadState();
  const { drafts, left } = await aside("readClients", [raw, { own: ownNames(s, me), today: localDay(nowMs, zoneOf(s, me.id)) }], { late: () => new AppProblem(`Merlin did not finish reading these in time. Send one client in each call. ${NONE_SAVED}`), who: me.id });
  const at = new Date(nowMs).toISOString();
  const { kept, had, full } = drafts.length
    ? await T.mutate((d) => {
        const had = drafts.filter((x) => onList(d.money?.[me.id], x));
        const fresh = drafts.filter((x) => !had.includes(x)).map((x) => ({ id: `sd_${randomBytes(6).toString("hex")}`, at, from: "app" as const, app: appWord(app), ...x }));
        const full = fresh.length ? addDraftsIn(d, me.id, fresh, nowMs) : [];
        return { kept: fresh.filter((x) => !full.includes(x)), had: had.map((x) => x.name), full: full.map((x) => x.name) };
      })
    : { kept: [], had: [], full: [] };
  return {
    saved_as_drafts: kept.length,
    drafts: kept.map((d) => ({ client: d.name, reads: d.rows.map((r) => `${r.label}: ${r.value}`), merlin_will_ask: d.asks.map((a) => a.q) })),
    ...(had.length ? { on_their_list_already: had } : {}),
    ...(left.length ? { left_out: left } : {}),
    ...(full.length ? { no_room: `${SOW_DRAFTS_MAX} clients are waiting to be checked. Once the member has checked a few, send these again: ${full.join(", ")}.` } : {}),
    next: kept.length ? "Saved as drafts only. Tell the member to open Money on Merlin and check each client. Nothing is on their list until they tap Looks right." : "Nothing new was saved.",
  };
}
