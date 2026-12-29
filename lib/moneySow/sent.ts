/**
 * What the member's own Claude or ChatGPT sent of their SOWs (app.ts), checked and read by the rules, in the process a member's
 * file is read in (lib/apart). Pure: no state, no member and no clock in it.
 */
import { z } from "zod";
import { hostOf } from "../companyDirectory";
import type { SowDraft } from "../moneyTypes";
import { MONEY_LIMITS } from "../moneyWords";
import { isFreeMail } from "../starter/types";
import { build, type Claims } from "./build";
import { check, Reading } from "./check";
import { keyOf } from "./key";
import type { Own } from "./names";
import { saidName, sameClient } from "./same";
import { quotesText } from "./text";
import { AppProblem, TAB, TAB_APP } from "./words";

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
  share_of_revenue: z.looseObject({ quote }).nullish().describe("A commission, a bonus or a share of revenue, on top of the fee or alone. Merlin shows it and never counts it."),
  payments: z
    .array(
      z.looseObject({
        when: z.enum(["start", "end"]).nullish().describe('"start": on signing, upfront or on the first day. "end": when the project is done.'),
        date: day("YYYY-MM-DD, when the SOW gives the day.").nullish(),
        amount: z.union([z.string().max(60), z.number()]).nullish().describe('How much, e.g. "$4,000". Leave out when all of it is paid at once.'),
        quote,
      }),
    )
    .max(MONEY_LIMITS.payments)
    .nullish()
    .describe("When a project is paid: one entry for each payment. They add up to its price."),
  first_payment: z.looseObject({ amount: z.union([z.string().max(60), z.number()]).describe('As written, e.g. "$3,000".'), full_months_from: day("YYYY-MM-DD: the day full months start.").nullish(), quote }).nullish().describe("The first payment of a monthly fee, when it is another amount than the rest."),
  first_day: z.looseObject({ date: day("YYYY-MM-DD, or YYYY-MM when only the month is given."), quote }).nullish().describe("The first day of work."),
  last_day: z.looseObject({ date: day("YYYY-MM-DD"), quote }).nullish().describe("The last day, only when the SOW writes that date itself."),
  length: z.looseObject({ number: z.number().positive().max(1000), unit, quote }).nullish().describe('How long the first term runs, e.g. "6 months".'),
  after: z.looseObject({ what: z.enum(["month_to_month", "renews", "ends"]), quote }).nullish().describe("What happens when that term ends."),
  notice: z.looseObject({ number: z.number().min(0).max(1000), unit, quote }).nullish().describe('The notice the client gives to stop. Never payment terms such as "net 30".'),
  hours: z.looseObject({ number: z.number().positive().max(MONEY_LIMITS.jobHours), per: z.enum(["month", "week", "job"]).nullish().describe("What they are for. job: the whole job. Leave out for a month."), at_most: z.boolean().nullish().describe('true for "up to 40 hours".'), quote }).nullish().describe("The hours, when the client pays by the hour. Leave out when the SOW gives none."),
  opt_out_day: z.looseObject({ date: day("YYYY-MM-DD"), quote }).nullish().describe("The one day by which the client can opt out, when there is only one."),
  cut_notice: z.looseObject({ number: z.number().min(0).max(1000), unit, quote }).nullish().describe("The notice the client gives to cut the hours, when the SOW lets them."),
  remember: z.looseObject({ quote }).nullish().describe("One other term worth remembering that changes no month's pay."),
  signed: z.looseObject({ date: day("YYYY-MM-DD"), quote }).nullish().describe("The later signature date, only when both sides signed."),
};
export const CLIENTS_INPUT = z.array(z.looseObject(CLIENT_FIELDS)).describe(`Up to ${APP_CLIENTS_MAX} clients, one entry for each signed SOW. Call again for more.`);

export const NONE_SAVED = "Nothing was saved.";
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
  hours: ["number", "per", "at_most", "quote"],
  payments: ["when", "date", "amount", "quote"],
  first_payment: ["amount", "full_months_from", "quote"],
  opt_out_day: ["date", "quote"],
  cut_notice: ["number", "unit", "quote"],
  remember: ["quote"],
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
  ["first", "the first payment"],
  ["optOut", "the opt-out day"],
  ["cut", "the notice to cut the hours"],
  ["note", "the term to remember"],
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
        payments: (c.payments ?? []).map((p) => ({ when: p.when ?? null, date: p.date ?? null, amount: p.amount === null || p.amount === undefined ? null : String(p.amount), quote: clean(p.quote) })),
        first_payment: c.first_payment ? { ...one("first_payment"), amount: String(c.first_payment.amount) } : null,
        ...Object.fromEntries((["first_day", "last_day", "length", "after", "notice", "hours", "signed", "opt_out_day", "cut_notice", "remember"] as const).map((k) => [k, one(k)])),
      }),
      x.today,
    );
    const got = build({ f, own: x.own, today: x.today, claims, client: name });
    if (!got.ok) continue;
    const missing = [...(claims.badPrice ? ["a price"] : []), ...(claims.badPayments ? ["the payments"] : []), ...NOT_SAID.filter(([k]) => claims[k] === "not there").map(([, w]) => w)];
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
