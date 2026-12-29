/**
 * What a member told their own Claude or ChatGPT about who pays them, as the connector's draft_my_clients sends it (lib/moneyBuild.ts),
 * read as Money's own boxes read what is typed. Only what was said: a part that can't be read is left out and said back, and the
 * client is still a draft. Pure: no state, no member and no clock in it.
 */
import { z } from "zod";
import { hostOf } from "./companyDirectory";
import { monthOf, sinceDay } from "./money";
import type { BookTerm, SourceClient, SowDraft, ToldAmount } from "./moneyTypes";
import { dayIn, daysIn, monthIn, nameIn, priceIn } from "./moneyTyped";
import { MONEY_LIMITS } from "./moneyWords";
import type { Own } from "./moneySow/names";
import { sameClient, saidName } from "./moneySow/same";
import { AppProblem } from "./moneySow/words";
import { isFreeMail } from "./starter/types";

/** The most clients in one call. */
export const TOLD_MAX = 20;
const NONE_SAVED = "Nothing was saved.";
const text = (say: string) => z.string().max(200).nullish().describe(say);
/** One client. Only these fields: anything else refuses the call. */
const MONTH_FIELDS = {
  month: z.string().max(40).describe("The month it was paid for, YYYY-MM."),
  amount: z.union([z.string().max(60), z.number()]).describe('What the client paid the member for that month, all of it together, in US dollars, e.g. "$2,500".'),
  source: z.string().max(300).describe('Where the amount comes from, e.g. "Invoice 1042". An amount with no source is left out.'),
};
const FIELDS = {
  client: z.string().max(200).describe("The client's name, as the member says it."),
  website: text("The client's website, if the member gives it."),
  pays_a_month: z.union([z.string().max(60), z.number()]).nullish().describe('What the member earns monthly from the client, in US dollars, e.g. "$2,500". Leave it out for a client who pays by the hour or once.'),
  signed_until: text('The last day the client is signed for, YYYY-MM-DD (or YYYY-MM for the end of that month), or "month to month".'),
  notice_days: z.union([z.string().max(60), z.number()]).nullish().describe('The notice the client gives to opt out, in days, e.g. 30. 0 when the member says there is none.'),
  paying_since: text("The start date: the month the client started paying the member, YYYY-MM."),
  source: z.string().max(300).nullish().describe('Where this comes from when the member asked you to look it up, e.g. "Agreement, March 2026". Leave it out for what the member told you.'),
  earned: z.array(z.looseObject(MONTH_FIELDS)).max(24).nullish().describe("Only when the member asks to fill in what they earned: one entry for each month this client paid, this year or last year."),
};
export const TOLD_INPUT = z.array(z.looseObject(FIELDS)).describe(`Up to ${TOLD_MAX} clients, one entry for each. Call again for more.`);
type Told = z.infer<typeof TOLD_INPUT>[number];
export type ToldDraft = Omit<SowDraft, "id" | "at" | "from" | "app" | "name" | "told"> & { name: string; told: NonNullable<SowDraft["told"]> };

/** An amount for Earned, as it was sent (lib/moneyHeard.ts). */
export type Heard = Omit<ToldAmount, "id" | "at" | "app" | "row">;
const SOURCE_MAX = 120;

function sentTold(raw: unknown): Told[] {
  const top = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  if (Object.keys(top).some((k) => k !== "clients")) throw new AppProblem(`Only clients is taken, and they are always the signed-in member's own. ${NONE_SAVED}`);
  const list = top.clients;
  if (!Array.isArray(list) || !list.length) throw new AppProblem(`Send clients: one entry for each client, with at least the name. ${NONE_SAVED}`);
  if (list.length > TOLD_MAX) throw new AppProblem(`Send up to ${TOLD_MAX} clients in one call, then call again for the rest. ${NONE_SAVED}`);
  const got = TOLD_INPUT.safeParse(list);
  if (!got.success) {
    const at = got.error.issues[0]?.path ?? [];
    throw new AppProblem(`Client ${Number(at[0] ?? 0) + 1}${at[1] !== undefined ? `, ${String(at[1])}` : ""}: check the fields and send it again. ${NONE_SAVED}`);
  }
  got.data.forEach((c, i) => {
    if (Object.keys(c).some((k) => !Object.hasOwn(FIELDS, k))) throw new AppProblem(`Client ${i + 1}: only these fields are taken: ${Object.keys(FIELDS).join(", ")}. ${NONE_SAVED}`);
    if ((c.earned ?? []).some((e) => Object.keys(e).some((k) => !Object.hasOwn(MONTH_FIELDS, k)))) throw new AppProblem(`Client ${i + 1}, earned: only these fields are taken: ${Object.keys(MONTH_FIELDS).join(", ")}. ${NONE_SAVED}`);
    const name = saidName(nameIn(c.client));
    if (name.length < 2) throw new AppProblem(`Client ${i + 1}: send the client's name. ${NONE_SAVED}`);
    if (name.length > MONEY_LIMITS.name) throw new AppProblem(`Client ${i + 1}: that name is too long. ${NONE_SAVED}`);
  });
  return got.data;
}
const MONTHLY = /^\W*(?:month(?:ly)?[\s-]*(?:to|by)[\s-]*month(?:ly)?|monthly|rolling)\W*$/i;
const none = (v: unknown) => v === undefined || v === null || (typeof v === "string" && !v.trim());

/** The drafts, and each part that can't be used, with why. One client named twice in a call is one draft, as it was said last. */
export function readTold(raw: unknown, x: { own: Own; today: string }): { drafts: ToldDraft[]; amounts: Heard[]; left: string[] } {
  const left: string[] = [];
  const amounts: Heard[] = [];
  const drafts: ToldDraft[] = [];
  for (const c of sentTold(raw)) {
    const name = saidName(nameIn(c.client));
    if ([...x.own.people, ...x.own.firms].some((o) => sameClient(o, name))) {
      left.push(`${name}: that is the member, not a client.`);
      continue;
    }
    const no = (why: string) => void left.push(`${name}: ${why}`);
    const site = none(c.website) ? null : hostOf(c.website!);
    const at = site && !isFreeMail(site) ? { site } : {};
    for (const e of c.earned ?? []) {
      const month = monthIn(e.month, x.today);
      const from = nameIn(e.source).slice(0, SOURCE_MAX);
      const paid = priceIn(e.amount, { kind: "retainer", name });
      if (!month) no("a month can't be read. Send YYYY-MM.");
      else if (month > monthOf(x.today)) no(`${month} has not started yet.`);
      else if (Number(month.slice(0, 4)) < Number(x.today.slice(0, 4)) - 1) no(`${month} is too long ago. Merlin keeps this year and last year.`);
      else if (from.length < 2) no(`${month} has no source, so it is left out.`);
      else if (typeof paid === "string") no(`the amount for ${month} can't be read as US dollars.`);
      else {
        const twice = amounts.findIndex((a) => a.month === month && sameClient(a.name, name));
        const had = amounts[twice];
        if (!had) amounts.push({ name, ...at, month, cents: paid.cents, source: from });
        // Two invoices in one month are both paid. The same one again is not a second one, and is as it was sent last.
        else if (had.source === from) had.cents = paid.cents;
        else Object.assign(had, { cents: had.cents + paid.cents, source: `${had.source}, ${from}`.slice(0, SOURCE_MAX) });
      }
    }
    // Only what was earned: nothing about what they pay now, so no draft of a client.
    if (c.earned?.length && [c.pays_a_month, c.signed_until, c.notice_days, c.paying_since].every(none)) continue;
    const term: Partial<BookTerm> = { kind: "retainer" };
    const source = nameIn(c.source).slice(0, SOURCE_MAX);
    const told: ToldDraft["told"] = source.length < 2 ? {} : { source };
    if (!none(c.pays_a_month)) {
      const p = priceIn(c.pays_a_month, { kind: "retainer", name });
      if (typeof p === "string") no("the price can't be read as US dollars a month. The member can type it on Merlin.");
      else if (p.cents > 0) term.cents = p.cents;
    }
    if (!none(c.signed_until)) {
      const day = MONTHLY.test(c.signed_until!) ? "monthly" : dayIn(c.signed_until, true, x.today);
      if (day === "monthly") told.monthly = true;
      else if (!day) no("the day they are signed until can't be read. Send YYYY-MM-DD.");
      else if (day < x.today) no("the day they are signed until has passed. Ask the member whether it is month to month now.");
      else term.until = day;
    }
    if (!none(c.notice_days)) {
      const n = daysIn(c.notice_days);
      if (n === null || n > MONEY_LIMITS.notice) no("the notice can't be read. Send a number of days.");
      else term.notice = n;
    }
    if (!none(c.paying_since)) {
      const month = monthIn(c.paying_since, x.today);
      if (!month) no("the month they started can't be read. Send YYYY-MM.");
      else term.start = month > monthOf(x.today) ? `${month}-01` : sinceDay(month, { until: term.until }, x.today);
    }
    const draft: ToldDraft = { name, ...at, term, told, rows: [], asks: [] };
    const twice = drafts.findIndex((d) => sameClient(d.name, name));
    if (twice >= 0) drafts[twice] = draft;
    else drafts.push(draft);
  }
  return { drafts, amounts, left };
}

/** On the member's list already with everything that was said: nothing new to check. */
export const knownTold = (clients: readonly Pick<SourceClient, "name" | "terms" | "said">[], d: ToldDraft): boolean =>
  clients.some(
    (c) =>
      sameClient(c.name, d.name) &&
      ((d.term.cents === undefined && d.term.until === undefined && d.term.notice === undefined && !d.told.monthly) ||
        // Kept before with no price, and the same is said again.
        (!c.terms.length && !!c.said && d.term.cents === undefined && (d.told.monthly ? c.said.until === null : d.term.until === undefined || c.said.until === d.term.until) && (d.term.notice === undefined || c.said.notice === d.term.notice)) ||
        c.terms.some((t) => (["cents", "until", "notice"] as const).every((k) => d.term[k] === undefined || t[k] === d.term[k]) && (!d.told.monthly || !t.until))),
  );
