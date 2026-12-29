/**
 * What a member told their own Claude or ChatGPT about who pays them, as the connector's draft_my_clients sends it (lib/moneyBuild.ts),
 * read as Money's own boxes read what is typed. Only what was said: a part that can't be read is left out and said back, and the
 * client is still a draft. Pure: no state, no member and no clock in it.
 */
import { z } from "zod";
import { hostOf } from "./companyDirectory";
import { monthOf, sinceDay } from "./money";
import type { BookTerm, SourceClient, SowDraft } from "./moneyTypes";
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
const FIELDS = {
  client: z.string().max(200).describe("The client's name, as the member says it."),
  website: text("The client's website, if the member gives it."),
  pays_a_month: z.union([z.string().max(60), z.number()]).nullish().describe('What the client pays the member a month, in US dollars, e.g. "$2,500". Leave it out for a client who pays by the hour or once.'),
  signed_until: text('The last day the client is signed for, YYYY-MM-DD (or YYYY-MM for the end of that month), or "month to month".'),
  notice_days: z.union([z.string().max(60), z.number()]).nullish().describe('The notice the client gives to opt out, in days, e.g. 30. 0 when the member says there is none.'),
  paying_since: text("The month the client started paying the member, YYYY-MM."),
};
export const TOLD_INPUT = z.array(z.looseObject(FIELDS)).describe(`Up to ${TOLD_MAX} clients, one entry for each. Call again for more.`);
type Told = z.infer<typeof TOLD_INPUT>[number];
export type ToldDraft = Omit<SowDraft, "id" | "at" | "from" | "app" | "name" | "told"> & { name: string; told: NonNullable<SowDraft["told"]> };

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
    const name = saidName(nameIn(c.client));
    if (name.length < 2) throw new AppProblem(`Client ${i + 1}: send the client's name. ${NONE_SAVED}`);
    if (name.length > MONEY_LIMITS.name) throw new AppProblem(`Client ${i + 1}: that name is too long. ${NONE_SAVED}`);
  });
  return got.data;
}
const MONTHLY = /^\W*(?:month(?:ly)?[\s-]*(?:to|by)[\s-]*month(?:ly)?|monthly|rolling)\W*$/i;
const none = (v: unknown) => v === undefined || v === null || (typeof v === "string" && !v.trim());

/** The drafts, and each part that can't be used, with why. One client named twice in a call is one draft, as it was said last. */
export function readTold(raw: unknown, x: { own: Own; today: string }): { drafts: ToldDraft[]; left: string[] } {
  const left: string[] = [];
  const drafts: ToldDraft[] = [];
  for (const c of sentTold(raw)) {
    const name = saidName(nameIn(c.client));
    if ([...x.own.people, ...x.own.firms].some((o) => sameClient(o, name))) {
      left.push(`${name}: that is the member, not a client.`);
      continue;
    }
    const no = (why: string) => void left.push(`${name}: ${why}`);
    const term: Partial<BookTerm> = { kind: "retainer" };
    const told: ToldDraft["told"] = {};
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
    const site = none(c.website) ? null : hostOf(c.website!);
    const draft: ToldDraft = { name, ...(site && !isFreeMail(site) ? { site } : {}), term, told, rows: [], asks: [] };
    const twice = drafts.findIndex((d) => sameClient(d.name, name));
    if (twice >= 0) drafts[twice] = draft;
    else drafts.push(draft);
  }
  return { drafts, left };
}

/** On the member's list already with everything that was said: nothing new to check. */
export const knownTold = (clients: readonly Pick<SourceClient, "name" | "terms">[], d: ToldDraft): boolean =>
  clients.some(
    (c) =>
      sameClient(c.name, d.name) &&
      ((d.term.cents === undefined && d.term.until === undefined && d.term.notice === undefined && !d.told.monthly) ||
        c.terms.some((t) => (["cents", "until", "notice"] as const).every((k) => d.term[k] === undefined || t[k] === d.term[k]) && (!d.told.monthly || !t.until))),
  );
