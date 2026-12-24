/**
 * Clients the member's own Claude or ChatGPT found in their files (the connector's add_my_clients, lib/mcp/clients.ts):
 * "Find my signed SOWs and add my clients to Merlin." Merlin never sees the files. The app sends each term with the sentence it
 * stands in, and the same rules that read an uploaded SOW read those sentences: a value that isn't in its own sentence is left
 * out and said back, and becomes a question for the member.
 *
 * Drafts only. Nothing here writes a client: each one waits in Money until the member taps "Looks right".
 */
import { randomBytes } from "crypto";
import { z } from "zod";
import { hostOf } from "../companyDirectory";
import { localDay } from "../localDay";
import type { MoneyBook, SowDraft } from "../moneyTypes";
import { isFreeMail } from "../starter/types";
import { loadState, tableInternals as T, zoneOf, type Member } from "../table";
import { build, type Claims } from "./build";
import { check, Reading } from "./check";
import { SOW_DRAFTS_MAX } from "./draft";
import type { Own } from "./names";
import { ownNames } from "./own";
import { saidName, sameClient } from "./same";
import { addDraftsIn, keyOf } from "./store";
import { quotesText } from "./text";
import { TAB, TAB_APP } from "./words";

/** The most clients in one call. */
export const APP_CLIENTS_MAX = 10;

const quote = z.string().max(600).describe("The sentence of the SOW that says it, copied word for word. The value must be written in it.");
const unit = z.enum(["day", "week", "month", "year"]);
const month = z.number().int().min(1).max(120).nullish();
const day = (say: string) => z.string().max(20).describe(say);
/** One client. Only these fields: anything else refuses the call. */
export const CLIENT_FIELDS = {
  client: z.string().max(200).describe("The client's name, as the SOW writes it."),
  website: z.string().max(200).nullish().describe("The client's website, e.g. norwooddental.com, when you know it."),
  file: z.string().max(200).nullish().describe("The name of the file the terms are in. Send one entry for each SOW."),
  prices: z
    .array(
      z.looseObject({
        amount: z.union([z.string().max(60), z.number()]).describe('As written, e.g. "$8,500".'),
        per: z.enum(["month", "quarter", "year", "week", "day", "hour", "once", "total"]).describe("How often it is paid. once: a one-time or fixed fee. total: the sum of the whole contract."),
        from_month: month.describe('The first month it is paid for, counted from 1, when the SOW says so ("months 2 to 12").'),
        to_month: month.describe("The last month it is paid for."),
        quote,
      }),
    )
    .max(8)
    .nullish()
    .describe("What the client pays the member now. Leave out a price that was replaced, expenses, extra work and budgets."),
  share_of_revenue: z.looseObject({ quote }).nullish().describe("A share of revenue or a bonus on top of the fee. Merlin shows it and never counts it."),
  first_day: z.looseObject({ date: day("YYYY-MM-DD, or YYYY-MM when only the month is given."), quote }).nullish().describe("The first day of work."),
  last_day: z.looseObject({ date: day("YYYY-MM-DD"), quote }).nullish().describe("The last day, only when the SOW writes that date itself."),
  length: z.looseObject({ number: z.number().positive().max(1000), unit, quote }).nullish().describe('How long the first term runs, e.g. "6 months".'),
  after: z.looseObject({ what: z.enum(["month_to_month", "renews", "ends"]), quote }).nullish().describe("What happens when that term ends."),
  notice: z.looseObject({ number: z.number().min(0).max(1000), unit, quote }).nullish().describe('The notice the client gives to stop. Never payment terms such as "net 30".'),
  hours: z.looseObject({ number: z.number().positive().max(744), quote }).nullish().describe("Hours in a usual month, when the client pays by the hour."),
  signed: z.looseObject({ date: day("YYYY-MM-DD"), quote }).nullish().describe("The later signature date, only when both sides signed."),
};
export const CLIENTS_INPUT = z.array(z.looseObject(CLIENT_FIELDS)).describe(`Up to ${APP_CLIENTS_MAX} clients, one entry for each signed SOW. Call again for more.`);

/** Why nothing was saved, in words the app can act on. */
export class AppProblem extends Error {}
const NONE_SAVED = "Nothing was saved.";
type Sent = z.infer<typeof CLIENTS_INPUT>[number];
/** The terms, and the parts each one has. */
const PARTS = {
  prices: ["amount", "per", "from_month", "to_month", "quote"],
  share_of_revenue: ["quote"],
  first_day: ["date", "quote"],
  last_day: ["date", "quote"],
  length: ["number", "unit", "quote"],
  after: ["what", "quote"],
  notice: ["number", "unit", "quote"],
  hours: ["number", "quote"],
  signed: ["date", "quote"],
} as const;
type Term = keyof typeof PARTS;
const TERMS = Object.keys(PARTS) as Term[];
const clean = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, " ").replace(/\s+/g, " ").trim() : "");
/** Every part an app sent for one term: a list of them for the prices. */
const sentFor = (c: Sent, k: Term): Record<string, unknown>[] => [c[k]].flat().filter((x): x is NonNullable<typeof x> => !!x) as Record<string, unknown>[];

/** What was sent, or the reason it can't be used: a field Merlin has no place for (another member, a person, a note) is never dropped unsaid. */
function sentClients(raw: unknown): Sent[] {
  const top = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  if (Object.keys(top).some((k) => k !== "clients")) throw new AppProblem(`Only clients is taken, and they are always the signed-in member's own. ${NONE_SAVED}`);
  const list = top.clients;
  if (!Array.isArray(list) || !list.length) throw new AppProblem(`Send clients: one entry for each signed SOW, with at least the client's name. ${NONE_SAVED}`);
  if (list.length > APP_CLIENTS_MAX) throw new AppProblem(`Send up to ${APP_CLIENTS_MAX} clients in one call, then call again for the rest. ${NONE_SAVED}`);
  const got = CLIENTS_INPUT.safeParse(list);
  if (!got.success) {
    const at = got.error.issues[0]?.path ?? [];
    throw new AppProblem(`Client ${Number(at[0] ?? 0) + 1}${at[1] !== undefined ? `, ${String(at[1])}` : ""}: check the fields and send it again. ${NONE_SAVED}`);
  }
  got.data.forEach((c, i) => {
    const other = Object.keys(c).some((k) => !Object.hasOwn(CLIENT_FIELDS, k)) || TERMS.some((k) => sentFor(c, k).some((x) => Object.keys(x).some((p) => !(PARTS[k] as readonly string[]).includes(p))));
    if (other) throw new AppProblem(`Client ${i + 1}: only these fields are taken: ${Object.keys(CLIENT_FIELDS).join(", ")}. ${NONE_SAVED}`);
    if (saidName(clean(c.client)).length < 2) throw new AppProblem(`Client ${i + 1}: send the client's name. ${NONE_SAVED}`);
  });
  return got.data;
}

const NOT_SAID: [keyof Claims, string][] = [
  ["start", "the first day"],
  ["end", "the last day"],
  ["length", "how long it runs"],
  ["after", "what happens after"],
  ["notice", "the notice"],
  ["hours", "the hours"],
  ["signed", "the signing date"],
];
export type AppDraft = Omit<SowDraft, "id" | "at" | "from" | "app" | "name"> & { name: string };

/** The drafts, and each value that its own sentence doesn't hold. Pure: no state and no clock in it. */
export function readClients(raw: unknown, x: { own: Own; today: string }): { drafts: AppDraft[]; left: string[] } {
  const left: string[] = [];
  const drafts: AppDraft[] = [];
  const seen = new Map<string, number>();
  for (const c of sentClients(raw)) {
    const name = saidName(clean(c.client)).slice(0, 120);
    if ([...x.own.people, ...x.own.firms].some((o) => sameClient(o, name))) {
      left.push(`${name}: that is the member, not a client.`);
      continue;
    }
    const one = (k: Term) => {
      const v = sentFor(c, k)[0];
      return v ? { ...Object.fromEntries(PARTS[k].map((p) => [p, v[p]])), quote: clean(v.quote) } : null;
    };
    const f = quotesText(TERMS.flatMap((k) => sentFor(c, k).map((v) => clean(v.quote))));
    const claims = check(
      f,
      Reading.parse({
        client: null,
        signer: null,
        prices: (c.prices ?? []).map((p) => ({ amount: String(p.amount), per: p.per, from_month: p.from_month ?? null, to_month: p.to_month ?? null, quote: clean(p.quote) })),
        ...Object.fromEntries((["first_day", "last_day", "length", "after", "notice", "hours", "signed"] as const).map((k) => [k, one(k)])),
      }),
      x.today,
    );
    const got = build({ f, own: x.own, today: x.today, claims, client: name });
    if (!got.ok) continue;
    const missing = [...(claims.badPrice ? ["a price"] : []), ...NOT_SAID.filter(([k]) => claims[k] === "not there").map(([, w]) => w)];
    if (missing.length) left.push(`${name}: ${missing.join(", ")} (not in the sentence you quoted).`);
    const site = hostOf(clean(c.website)) ?? undefined;
    const file = clean(c.file).replace(/^.*[\\/]/, "").slice(0, 160);
    // The same SOW sent again takes the place of the draft it made before. Two from one client, or two with no file name, stay two.
    const which = `${name}\n${file}`.toLowerCase();
    const n = (seen.get(which) ?? 0) + 1;
    seen.set(which, n);
    drafts.push({
      ...got.draft,
      name,
      ...(site && !isFreeMail(site) ? { site } : {}),
      ...(file ? { file } : {}),
      key: keyOf("c", `${which}\n${n}`),
      asks: got.draft.asks.map((a) => (a.tab === TAB.none || a.tab === TAB.noPrice ? { ...a, tab: TAB_APP } : a)),
    });
  }
  return { drafts, left };
}

/** On the member's list with the same pay and days already: nothing new to check. */
const onList = (b: MoneyBook | undefined, d: AppDraft): boolean =>
  !!b?.clients.some((c) => sameClient(c.name, d.name) && (d.term.cents === undefined || c.terms.some((t) => t.cents === d.term.cents && (!d.term.start || t.start === d.term.start) && (!d.term.until || t.until === d.term.until))));
/** Claude and ChatGPT by name. The name any other app registered under is its own word, so it is never shown. */
const appWord = (raw: string | undefined): string => (/chatgpt|openai/i.test(raw ?? "") ? "ChatGPT" : /claude|anthropic/i.test(raw ?? "") ? "Claude" : "your app");

/** add_my_clients: saves the drafts for the signed-in member, and says what was read, what is left to ask and what was left out. */
export async function clientsFromApp(me: Member, app: string | undefined, raw: unknown, nowMs = Date.now()): Promise<Record<string, unknown>> {
  const s = await loadState();
  const { drafts, left } = readClients(raw, { own: ownNames(s, me), today: localDay(nowMs, zoneOf(s, me.id)) });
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
