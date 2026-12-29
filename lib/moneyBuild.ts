/**
 * "Build it with Claude or ChatGPT" on Money's first step (RN_MONEY_BUILD=1, on top of RN_PIPE2, RN_MONEY and RN_BI). The member
 * asks their own Claude or ChatGPT for help. It asks them who pays them, and sends what they answer through the connector's
 * draft_my_clients (lib/mcp/clients.ts).
 *
 * Drafts only, private to the member (State.money[memberId].drafts, gone after 14 days). A draft is in no total, chart, headline
 * or reminder, and no company is added to Merlin for it: all of that comes with the member's own tap on Keep. Server only.
 */
import { randomBytes } from "crypto";
import { localDay } from "./localDay";
import { appsConnected } from "./mcp/oauth";
import { knownTold, readTold } from "./moneyTold";
import type { SowDraft } from "./moneyTypes";
import { BUILD, dollars } from "./moneyWords";
import { appWord } from "./moneySow/app";
import { freshDrafts, SOW_DRAFTS_MAX } from "./moneySow/draft";
import { ownNames } from "./moneySow/own";
import { sameClient } from "./moneySow/same";
import { addDraftsIn } from "./moneySow/store";
import { asOwner, ownerFirst } from "./ownerFirst";
import { moneyBuildOn } from "./pipeline";
import { isOwner, loadState, memberForToken, tableInternals as T, zoneOf, type Member } from "./table";

/** Whether this member's own Claude or ChatGPT is offered draft_my_clients: with "owner", the owner's alone (lib/ownerFirst.ts). */
export const buildFor = (me: Member): boolean => (ownerFirst() && isOwner(me) ? asOwner(me.id, moneyBuildOn) : moneyBuildOn());

/** draft_my_clients: saves the drafts for the signed-in member, and says what was saved and what was left out. */
export async function toldFromApp(me: Member, app: string | undefined, raw: unknown, nowMs = Date.now()): Promise<Record<string, unknown>> {
  const s = await loadState();
  const { drafts, left } = readTold(raw, { own: ownNames(s, me), today: localDay(nowMs, zoneOf(s, me.id)) });
  const at = new Date(nowMs).toISOString();
  const { kept, had, full } = drafts.length
    ? await T.mutate((d) => {
        const book = d.money?.[me.id];
        const had = drafts.filter((x) => knownTold(book?.clients ?? [], x));
        const fresh: (SowDraft & { name: string })[] = drafts.filter((x) => !had.includes(x)).map((x) => ({ id: `sd_${randomBytes(6).toString("hex")}`, at, from: "app" as const, app: appWord(app), ...x }));
        // Said again, it takes the place of what was said before. A draft that was read from an SOW stays beside it.
        if (fresh.length && book?.drafts) book.drafts = book.drafts.filter((y) => !y.told || !fresh.some((x) => sameClient(x.name, y.name ?? "")));
        const full = fresh.length ? addDraftsIn(d, me.id, fresh, nowMs) : [];
        return { kept: fresh.filter((x) => !full.includes(x)), had: had.map((x) => x.name), full: full.map((x) => x.name) };
      })
    : { kept: [], had: [], full: [] };
  const asks = (d: SowDraft) => [...(d.term.cents ? [] : ["what they pay a month"]), ...(d.term.until || d.told?.monthly ? [] : ["until when they are signed"]), ...(d.term.notice === undefined ? ["their notice"] : [])];
  return {
    saved_as_drafts: kept.length,
    drafts: kept.map((d) => ({
      client: d.name,
      ...(d.term.cents ? { pays_a_month: dollars(d.term.cents) } : {}),
      ...(d.term.until || d.told?.monthly ? { signed_until: d.term.until ?? "month to month" } : {}),
      ...(d.term.notice === undefined ? {} : { notice_days: d.term.notice }),
      ...(d.term.start ? { paying_since: d.term.start.slice(0, 7) } : {}),
      ...(asks(d).length ? { still_missing: asks(d) } : {}),
    })),
    ...(had.length ? { on_their_list_already: had } : {}),
    ...(left.length ? { left_out: left } : {}),
    ...(full.length ? { no_room: `${SOW_DRAFTS_MAX} clients are waiting to be checked. Once the member has checked a few, send these again: ${full.join(", ")}.` } : {}),
    next: kept.length ? "Saved as drafts only. Tell the member to open Money on Merlin, check each row and tap Keep. Nothing counts until they do." : "Nothing new was saved.",
  };
}

/** GET /api/money/build: which of the two is connected, and what waits to be checked. Asked every few seconds while the member is in Claude or ChatGPT, so it reads only what is in memory. */
export interface BuildPage {
  claude: boolean;
  chatgpt: boolean;
  drafts: number;
  words: string | null;
}
export async function buildPage(token: string | null, nowMs = Date.now()): Promise<BuildPage | null> {
  const me = await memberForToken(token);
  if (!me) return null;
  const [s, on] = await Promise.all([loadState(), appsConnected(me.id)]);
  const told = freshDrafts({ drafts: s.money?.[me.id]?.drafts }, nowMs).filter((d) => d.told);
  return { ...on, drafts: told.length, words: told.length ? BUILD.waiting(told.length, told.map((d) => d.app)) : null };
}
