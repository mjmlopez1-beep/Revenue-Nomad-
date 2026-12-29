/**
 * A member's deals, as their own Money counts them (server only: it reads the Pipeline's own record).
 *
 *   booked(...)     the clients as they count today: every won deal is one agreement with one client, however it came in
 *   signedAs(...)   deals still on their way whose agreement is on file already
 *   dealFrom(...)   a proposal, with what was agreed about it in Money
 *   tieDeal(...)    a won deal's own terms are about to change: what it was signed as is noted first (lib/pipelineActions.ts)
 *   dropDeal(...)   a deal taken out of the pipeline leaves nothing here (lib/pipelineActions.ts)
 *   noteTakenBack(...)  a deal stopped being won: its agreement is marked in the same save (lib/pipelineActions.ts, lib/moneyStore.ts)
 *   mergedWins(...)     two copies of a company become one: a win at each counts beside the other (lib/companyMerge.ts)
 *   mergedDeals(...)    two deals at one company became one (lib/companyMerge.ts)
 *
 * The rules (owner and lead, Dec 24, 2026):
 *   One deal is one agreement, `mt_<deal>`. A deal that was won counts at once, by what the deal says and what was agreed in
 *   Money, until the member has looked at it (`fresh`). From then on it is the member's own agreement, and only what is typed on
 *   the deal later changes it: the newest one typed wins, wherever it was typed.
 *   A signature taken back leaves nothing behind: its agreement counts nowhere from that moment, waits only as long as that tap
 *   can be undone, and never comes back by itself. Signed again, the newest terms win.
 *   Pay typed in Money stays in Money: nothing here writes a price on a deal.
 */
import { peek } from "./cow";
import { agreementOf, inputOf, monthOfDeal, wonSays, type DealSays } from "./dealMore";
import { dealMonths, monthOf, monthsApart, plusDays, plusMonths, sameDay, type AfterTerm } from "./money";
import { hostOf } from "./companyDirectory";
import { besideTyped, dealTerm, dealWith, goesOn, oneRow, readTerm } from "./moneyBook";
import { asCounted, asLeft, finder, joined, monthOfPay, underneath } from "./moneyLook";
import type { Agreed, BookTerm, MoneyBook, SourceClient, SourceDeal, Suggestion, TermInput } from "./moneyTypes";
import { lastDayOf } from "./moneyWords";
import { parseOwn } from "./ownKeys";
import { goingNow } from "./seatNow";
import * as P from "./pipeline";
import type { State } from "./table";

/** A company as this member may see it: a locked one has its page and no name. */
export interface OnFile {
  name: string;
  site?: string;
  /** Its public id. */
  company: string;
  hidden?: true;
}
type Entry = P.PipelineEntry;
const omit = <V extends object, K extends string>(v: V, ...keys: K[]): Omit<V, K> => {
  const out = { ...v } as Record<string, unknown>;
  for (const k of keys) delete out[k];
  return out as Omit<V, K>;
};

/** When it was won. Won again, it is another day: another signature. */
export const wonAt = (e: Entry): string => e.dates.won ?? e.won?.at ?? "";
/** The signing a "not a client" was said about. */
export const signingOf = (e: Entry): string => `${e.id}|${wonAt(e)}`;
/** Paid once for the whole project. Terms typed on the win by the month are what it is then. */
const isOnce = (e: Entry): boolean => !!e.once && (!e.won || (e.won.pricing === "monthly" && e.won.rate === e.once && ((e.won.months ?? 1) === 1 || !!e.won.project)));
/** What happens after the months agreed, where the deal says so. */
const thenOf = (e: Entry): AfterTerm | undefined => (e.won ? (e.won.months ? (e.won.then ?? e.then) : undefined) : e.months ? e.then : undefined);
/** What was said on the proposal beside the plain terms, for as long as the win says the same. Null: nothing was. */
const saidOf = (e: Entry): DealSays | null => (e.more ? wonSays({ ...P.saysNow(e), then: thenOf(e) ?? null }, e.won, isOnce(e)) : null);
/** What the deal itself says about its pay, its start, its length and what comes after it, as marks: a mark that is another one later was typed on the deal since. */
export function saysOf(e: Entry): string[] {
  const w = e.won;
  const more = saidOf(e);
  if (more) {
    const m = more.more!;
    const own = m.by ? `${m.by} ${m.price} ${m.many ?? ""}` : "";
    const pay = more.once ? `once ${more.once}` : own || (more.value ? `month ${more.value}` : "");
    const plain = [`${pay}${m.later ? ` ${m.later.from}:${m.later.price}` : ""}`, m.from ?? more.start ?? "", m.to ?? String((more.once ? m.span : more.months) ?? ""), more.once ? "" : (more.then ?? "")];
    const rest = [m.notice === undefined ? "" : `notice ${m.notice}`, m.pays ? `pays ${m.pays}` : "", m.extra ?? ""];
    while (rest.length && !rest[rest.length - 1]) rest.pop();
    return [...plain, ...rest];
  }
  const amount = w?.rate ?? e.value?.amount;
  const plan = `${w?.schedule?.length ? ` ${w.schedule.map((x) => `${x.from}:${x.amount}`).join(",")}` : ""}${w?.once ? ` +${w.once}` : ""}`;
  const pay = isOnce(e) ? `once ${e.once}` : w?.pricing === "hourly" ? `hour ${w.rate} ${w.hours ?? ""}` : amount ? `month ${amount}${plan}` : "";
  return [pay, w?.start ?? e.start ?? "", isOnce(e) ? "" : String(w?.months ?? e.months ?? ""), isOnce(e) ? "" : (thenOf(e) ?? "")];
}
/** The marks an agreement keeps of its deal. */
export const stampOf = (e: Entry): Pick<BookTerm, "won" | "saw"> => ({ won: wonAt(e), saw: saysOf(e).join("|") });

type Plan = NonNullable<Suggestion["plan"]>;
/** The deal's own terms, as a form would send them. Its start month and its length are asked together: a start with no length runs on. */
function ownTerm(e: Entry): { term: TermInput; plan?: Plan } {
  const w = e.won;
  const more = saidOf(e);
  if (more && !w?.once && !w?.schedule?.length) return { term: inputOf(more) };
  const start = w?.start ?? e.start ?? null;
  const from = start ? { start } : {};
  if (isOnce(e)) return { term: { kind: "project", amount: e.once, ...from } };
  const months = w?.months ?? e.months ?? null;
  const after = thenOf(e);
  const long = months || start ? { months, ...(after ? { then: after } : {}) } : {};
  if (w?.pricing === "hourly") return { term: { kind: "hourly", amount: w.rate, ...(w.hours ? { hours: Math.round((w.hours * 52) / 12) } : {}), ...from, ...long } };
  const amount = w?.schedule?.[0]?.amount ?? w?.rate ?? e.value?.amount;
  const steps = (w?.schedule ?? []).filter((x) => x.from > 1).map((x) => ({ month: x.from, amount: x.amount }));
  const plan = { ...(steps.length ? { steps } : {}), ...(w?.once ? { once: w.once } : {}) };
  return { term: { kind: "retainer", ...(amount ? { amount } : {}), ...from, ...long }, ...(Object.keys(plan).length ? { plan } : {}) };
}
const PAY = ["kind", "amount", "hours", "hoursPer", "hoursAre", "minHours", "every", "steps"] as const;
/** The parts of a deal, in the order of its marks (saysOf). */
const GROUPS: readonly (readonly (keyof TermInput)[])[] = [PAY, ["start", "next"], ["until", "months"], ["then", "renewMonths"], ["notice"], ["payments"], ["share"]];
/** What was agreed in Money goes over what the deal says, part by part, but for a part that was typed on the deal since. */
function withAgreed(e: Entry, a: Agreed | undefined): { term: TermInput; plan?: Plan } {
  const own = ownTerm(e);
  if (!a?.term) return own;
  const [says, saw] = [saysOf(e), (a.saw ?? "").split("|")];
  const out: Record<string, unknown> = { ...a.term };
  let paid = true;
  GROUPS.forEach((keys, k) => {
    if ((says[k] ?? "") === (saw[k] ?? "") && keys.some((x) => a.term![x] !== undefined)) return;
    if (!k) paid = false;
    // A project has a last day, not a length.
    if (k >= 2 && a.term!.kind !== own.term.kind && (a.term!.kind === "project" || own.term.kind === "project") && a.term!.kind) return;
    for (const x of keys) {
      delete out[x];
      if (own.term[x] !== undefined) out[x] = own.term[x];
    }
  });
  if (out.kind === undefined) out.kind = own.term.kind;
  return { term: out as TermInput, ...(own.plan && !paid ? { plan: own.plan } : {}) };
}

/** A won deal as agreements, or null while something is missing: its price, the month work starts, a project's last day. */
function whole(e: Entry, x: { term: TermInput; plan?: Plan }, name: string, today: string, old = false): BookTerm[] | null {
  const once = x.term.kind === "project";
  if (once ? !x.term.until : !x.term.start) return null;
  const r = readTerm(null, x.term, { id: `mt_${e.id}`, name, today });
  if (!r.ok) return null;
  const t: BookTerm = { ...r.term, deal: e.id, fresh: true };
  // Agreed in Money before a part of a month paid by its days: it counts as it did.
  if (old) delete t.byDays;
  const start = t.start;
  if (start && x.plan?.steps) t.steps = x.plan.steps.map((s) => ({ from: `${plusMonths(monthOf(start), s.month - 1)}-01`, cents: Math.round(s.amount * 100) }));
  return start && x.plan?.once ? [t, { id: `${t.id}_2`, kind: "project", cents: Math.round(x.plan.once * 100), start, until: lastDayOf(start, 1), want: "nothing", deal: e.id, fresh: true }] : [t];
}
/**
 * Is this agreement, typed by hand or read from a SOW, the very work the deal is about? The same facts are. So is one put on file
 * since that starts in the deal's month, or that pays its price from another one: what was agreed after the proposal is the
 * newest, whatever else has changed. Pay of more than twice as much, or less than half, is other work. For a deal still on its
 * way, what ran before the proposal went out is their present pay, never this. "They renewed" goes on with what they had: it is
 * the deal only at the deal's own price. Anything else with this client is asked about.
 */
function sameWork(c: Pick<SourceClient, "at">, t: BookTerm, e: Entry, x: TermInput, today: string): "same" | "near" | null {
  if (t.deal || t.left || (t.kind === "project") !== (x.kind === "project")) return null;
  const from = typeof x.start === "string" ? monthOf(x.start) : null;
  const typed = c.at >= e.createdAt;
  const out = (e.dates.proposal ?? e.createdAt).slice(0, 10);
  const after = !!t.start && (t.start >= out || (typed && monthOf(t.start) === monthOf(out)));
  if (e.stage !== "won" && !after) return null;
  const since = after || typed;
  const near = (yes: boolean) => (yes ? "near" : null);
  const asks = Math.round(Number(x.amount) * 100);
  if (!(asks > 0)) return near(since && !t.told);
  const day = t.start && t.start > today ? t.start : today;
  const alike = (a: number, b: number) => a > 0 && b > 0 && a <= 2 * b && b <= 2 * a;
  if (t.kind === "project") {
    const inside = !from || !t.start || (from >= monthOf(t.start) && (!t.until || from <= monthOf(t.until)));
    return t.cents !== asks ? near(inside && alike(t.cents, asks) && (from ? since : after)) : inside ? "same" : near(after);
  }
  // By the hour it is the price of an hour, and by the month what the usual hours come to.
  const hourly = t.kind === "hourly" && x.kind === "hourly";
  const plain = { ...t, steps: undefined };
  const [has, wants] = hourly ? [t.cents, asks] : [monthOfPay(plain, day), x.kind === "hourly" ? asks * (Number(x.hours) || 0) : Math.round(asks / (Number(x.every) || 1))];
  const starts = !from || (!!t.start && monthOf(t.start) === from);
  if (has !== wants) return near(!t.told && starts && alike(has, wants) && (from ? since : after));
  // The same pay: for as long, for longer, or from a month that has moved. Work that began well before the deal's month is other work.
  if (starts) return !x.months || (!!t.until && !!t.start && lastDayOf(t.start, Number(x.months)) === t.until) ? "same" : near(since);
  return near(after && monthsApart(from!, monthOf(t.start!)) >= -1);
}
/** The agreement on file the deal was signed as: the very same facts first. */
function ownOf(c: Pick<SourceClient, "terms" | "at"> | undefined, e: Entry, x: TermInput, today: string): BookTerm | undefined {
  const all = c?.terms.map((t) => ({ t, how: sameWork(c, t, e, x, today) })) ?? [];
  return (all.find((w) => w.how === "same") ?? all.find((w) => w.how))?.t;
}
/**
 * Deals still on their way, at any stage, whose agreement is on file already: the SOW was kept, or the client typed by hand,
 * before the deal was moved. That work is no proposal any more. By deal, the agreement's id.
 */
export function signedAs(entries: readonly Entry[], book: MoneyBook, clientOf: (e: Entry) => SourceClient | undefined, today: string): Map<string, string> {
  const out = new Map<string, string>();
  const taken = new Set<BookTerm>();
  const open = entries.flatMap((e) => ((c) => ((P.isOpen(e.stage) || e.stage === "quiet") && c?.terms.length && !book.agreed?.[e.id]?.extra ? [{ e, c, x: withAgreed(e, book.agreed?.[e.id]).term }] : []))(clientOf(e)));
  // One agreement is one deal's: the very same facts come first.
  for (const how of ["same", "near"] as const)
    for (const { e, c, x } of open) {
      const t = out.has(e.id) ? undefined : c.terms.find((y) => !taken.has(y) && sameWork(c, y, e, x, today) === how);
      if (t) out.set(e.id, t.id), taken.add(t);
    }
  return out;
}
/** What was typed on the deal since the agreement was last touched goes onto it, part by part. */
function follow(t: BookTerm, e: Entry, name: string, today: string): BookTerm {
  if (t.saw === undefined || t.id.endsWith("_2")) return t;
  const [says, saw] = [saysOf(e), t.saw.split("|")];
  if (GROUPS.every((_, k) => (says[k] ?? "") === (saw[k] ?? ""))) return t;
  const { term: own } = ownTerm(e);
  const set: TermInput = {};
  if (says[0] !== saw[0] && says[0]) {
    if (own.kind !== t.kind) Object.assign(set, omit(own, "start"));
    // By the quarter it is three of those months.
    else if (own.kind === "retainer") Object.assign(set, own.every ? { amount: own.amount, every: own.every } : { amount: `${own.amount} a month` });
    else Object.assign(set, { amount: own.amount }, own.hours ? { hours: own.hours, hoursPer: own.hoursPer ?? null } : {});
    if (own.kind !== "project") set.steps = own.steps ?? null;
  }
  if (says[1] !== (saw[1] ?? "") && says[1]) {
    set.start = says[1];
    // As long as before, from its new first month.
    if (t.start && t.until && t.byDays) set.until = plusDays(sameDay(plusDays(t.until, 1), monthsApart(monthOf(t.start), monthOf(says[1]))), -1);
    else if (t.start && t.until && t.kind !== "project") set.months = Math.max(1, monthsApart(monthOf(t.start), monthOf(plusDays(t.until, 1))));
  }
  if (says[2] !== (saw[2] ?? "") && t.kind !== "project") {
    delete set.until;
    delete set.months;
    if (own.until) set.until = own.until;
    else set.months = own.months ?? null;
  }
  // A project's days and payments go together: they are worked out from its price, its start and its length.
  if (t.kind === "project" && own.kind === "project" && own.until && [0, 1, 2, 5].some((k) => (says[k] ?? "") !== (saw[k] ?? ""))) Object.assign(set, { until: own.until, payments: own.payments ?? null });
  if ((says[4] ?? "") !== (saw[4] ?? "") && t.kind !== "project") set.notice = own.notice ?? null;
  if ((says[6] ?? "") !== (saw[6] ?? "")) set.share = own.share ?? null;
  if (says[3] !== (saw[3] ?? "") && t.kind !== "project") set.then = says[3] ? (says[3] as AfterTerm) : null;
  const r = readTerm(t, set, { id: t.id, name, today });
  return r.ok ? r.term : t;
}

/** The Undo of the tap that closed this deal still runs, and brings the signature back: what it was before. */
function mayReturn(e: Entry | undefined, nowMs: number): boolean {
  const u = e?.markUndo;
  if (!u?.prev || !(nowMs - Date.parse(P.undoAtOf(u)) <= P.MARK_UNDO_MS)) return false;
  return (parseOwn(u.prev) as { stage?: unknown } | null)?.stage === "won";
}
/** The agreement a deal made itself, not one typed by hand or kept from a paper that the deal was signed as. */
const madeBy = (t: BookTerm): boolean => !!t.deal && (t.id === `mt_${t.deal}` || t.id === `mt_${t.deal}_2`);
/** Its signature was taken back, or given again since. The deal says so, and once the deal itself is gone the mark it left. */
function unsaid(t: BookTerm, deals: ReadonlyMap<string, Entry>): boolean {
  const e = madeBy(t) ? deals.get(t.deal!) : undefined;
  return e ? e.stage !== "won" || (t.won !== undefined && wonAt(e) > t.won) : !!t.revoked;
}
/** Agreements whose signature was taken back, or given again since: the deal's own, and the renewals that go on from them. One the member typed by hand is theirs, whatever became of the deal. */
function takenBack(terms: readonly BookTerm[], deals: ReadonlyMap<string, Entry>): Set<string> {
  const out = new Set<string>();
  for (const t of terms) if (unsaid(t, deals)) out.add(t.id);
  for (let n = -1; n !== out.size; ) {
    n = out.size;
    for (const t of terms) if (t.told && !t.deal && t.replaces && out.has(t.replaces)) out.add(t.id);
  }
  return out;
}

export interface Win {
  e: Entry;
  term: TermInput;
  plan?: Plan;
  /** The client on the list at the same company. */
  client?: SourceClient;
}
export interface Booked {
  /** The clients as they count today, their won deals in place. */
  clients: SourceClient[];
  /** Agreements in the record that count nowhere: their signature was taken back. By client. */
  away: Map<string, BookTerm[]>;
  /** Won deals that miss something before they can count, the newest first. */
  wins: Win[];
}
/** How long after its end a win nobody has looked at is still news. */
const OLD = 90;
/**
 * `clients`: the record's own, with their page and website as this member may see them. `face`: a company as this member may see
 * it. `over`: this member's own seat that ended, by its id.
 */
export function booked(book: MoneyBook, clients: readonly SourceClient[], entries: readonly Entry[], face: (companyId: string) => OnFile | null, over: (seatId: string) => boolean, today: string): Booked {
  const deals = new Map(entries.map((e) => [e.id, e]));
  const away = new Map<string, BookTerm[]>();
  const onFile = new Set<string>();
  const shown: SourceClient[] = [];
  for (const c of clients) {
    const back = takenBack(c.terms, deals);
    let terms: BookTerm[] = c.terms;
    if (c.terms.some((t) => t.deal))
      terms = c.terms.flatMap((t) => {
        if (back.has(t.id)) return [];
        const e = t.deal ? deals.get(t.deal) : undefined;
        if (!t.deal) return [t];
        // Typed by hand, for a deal that is not won now: it is their own agreement, and that deal's no more.
        if (e && (e.stage !== "won" || (t.won !== undefined && wonAt(e) > t.won))) return [omit(t, "deal", "won", "saw") as BookTerm];
        onFile.add(t.deal);
        return [e ? follow(t, e, c.name, today) : t];
      });
    if (back.size) {
      away.set(c.id, c.terms.filter((t) => back.has(t.id)));
      terms = terms.filter((t) => !back.has(t.id));
    }
    const mine = c.dealId ? deals.get(c.dealId) : undefined;
    const off = !!mine && mine.stage !== "won";
    if (!terms.length && c.from === "won" && (c.terms.length > 0 || off)) continue;
    shown.push(terms === c.terms && !off ? c : { ...(off ? (omit(c, "dealId") as SourceClient) : c), terms });
  }

  const place = new Map(shown.map((c, i) => [c.id, i]));
  let find = finder(shown);
  const put = (c: SourceClient) => {
    const i = place.get(c.id);
    if (i === undefined) {
      place.set(c.id, shown.length);
      shown.push(c);
      find.add(c);
    } else {
      shown[i] = c;
      find = finder(shown);
    }
  };
  const not = new Set(book.not);
  const since = book.since ?? today;
  const wins: Win[] = [];
  const news = entries.filter((e) => e.stage === "won" && !onFile.has(e.id) && !not.has(signingOf(e)) && !(e.seatId && over(e.seatId)));
  for (const e of news.sort((a, b) => wonAt(a).localeCompare(wonAt(b)) || a.id.localeCompare(b.id))) {
    const f = face(e.companyId);
    if (!f) continue;
    const agreed = book.agreed?.[e.id];
    const x = withAgreed(e, agreed);
    const c = find(f) ?? shown[place.get(`mc_${e.id}`) ?? -1];
    const twin = agreed?.extra ? undefined : ownOf(c, e, x.term, today);
    if (c && twin) {
      // Typed by hand already: one agreement, and now it is signed.
      put({ ...c, terms: c.terms.map((t) => (t === twin ? { ...(omit(t, "unsigned", "moved", "begun") as BookTerm), deal: e.id } : t)) });
      continue;
    }
    const terms = whole(e, x, f.name, today, !!agreed?.term && !agreed.days);
    const end = terms?.[0].until;
    if (end && plusDays(end, OLD) < since) continue;
    if (!terms) {
      if (P.wonActive(e.won, Date.parse(`${since}T12:00:00Z`))) wins.push({ e, ...x, ...(c ? { client: c } : {}) });
      continue;
    }
    const on: SourceClient = c ? goesOn(c, terms[0], today) : { id: `mc_${e.id}`, name: f.name, ...(f.site ? { site: f.site } : {}), company: f.company, terms: [], from: "won", dealId: e.id, at: wonAt(e) || e.createdAt };
    put(terms.reduce((n, t) => ({ ...n, terms: [...n.terms, joined(n.terms, t, today, !!agreed?.extra)] }), on));
  }
  return { clients: shown, away, wins: wins.reverse() };
}

/** A deal as Money counts it: its price, the month work starts and for how long, as the member last set them, there or here. */
export function dealFrom(e: Entry, agreed: Agreed | undefined, face: OnFile | null, clientAt: (v: OnFile) => SourceClient | undefined, today: string): SourceDeal | null {
  if (!face) return null;
  const c = clientAt(face);
  const own = ownTerm(e).term;
  const once = own.kind === "project";
  const start = typeof own.start === "string" ? monthOf(own.start) : null;
  const said = saidOf(e);
  const as = said && agreementOf(said);
  // The months it touches, where its last day is no whole month on.
  const long = said && !once ? said.months : own.months;
  let d: SourceDeal = {
    id: e.id,
    name: face.name,
    cents: Math.round(Number(once ? e.once : said ? (monthOfDeal(said) ?? 0) : (e.won?.rate ?? e.value?.amount ?? 0)) * 100),
    ...(once ? { once: true } : {}),
    start: start ?? monthOf(today),
    ...(start ? {} : { noStart: true as const }),
    ...(long && !once ? { months: Number(long), ...(own.then ? { then: own.then } : {}) } : {}),
    ...(e.moved ? { moved: e.moved } : {}),
    ...(as ? { as } : {}),
    ...(said ? { says: own } : {}),
    company: face.company,
    ...(face.site ? { site: face.site } : {}),
    ...(c ? { client: c.id } : {}),
    ...(agreed?.extra ? { extra: true as const } : {}),
    ...(e.saidYes ? { saidYes: e.saidYes } : {}),
  };
  if (agreed?.term) {
    const { term } = withAgreed(e, agreed);
    const r = dealWith(d, dealTerm(d, today), term, agreed.extra, face.name, today);
    if ("deal" in r) d = { ...(omit(r.deal, "saidYes") as SourceDeal), ...(e.saidYes ? { saidYes: e.saidYes } : {}) };
  }
  // Offered to a client who pays by the month: in place of all they pay from then on, unless it is extra work.
  const from = dealMonths(d, today, []).start;
  const now = c && asLeft(asCounted(c, today));
  const pays = now && !d.once && !d.extra && !(now.leaving && now.leaving < `${from}-01`) && underneath(now.terms, { id: d.id, kind: "retainer", cents: d.cents, start: `${from}-01`, ...(d.months ? { until: lastDayOf(`${from}-01`, d.months), then: d.then ?? ("ends" as const) } : {}) }, today).length > 0;
  return { ...(omit(d, "replaces") as SourceDeal), ...(pays ? { replaces: now.id } : {}) };
}

/* ---------- what goes ---------- */

const keepsAgreed = (b: MoneyBook, id: string, e: Entry | undefined, nowMs: number): boolean =>
  !!e && !b.clients.some((c) => c.terms.some((t) => t.deal === id)) && (P.isOpen(e.stage) || e.stage === "quiet" || e.stage === "won" || (!!e.markUndo && nowMs - Date.parse(P.undoAtOf(e.markUndo)) <= P.MARK_UNDO_MS));
/** Is something here only because a tap could still be undone, and no longer can be? */
export function hasTakenBack(b: MoneyBook, entries: readonly Entry[], nowMs: number): boolean {
  if (!b.agreed && !b.clients.some((c) => c.terms.some((t) => t.deal))) return false;
  const deals = new Map(entries.map((e) => [e.id, e]));
  if (Object.keys(b.agreed ?? {}).some((id) => !keepsAgreed(b, id, deals.get(id), nowMs))) return true;
  return b.clients.some((c) => ((back) => c.terms.some((t) => back.has(t.id) && !(t.deal && mayReturn(deals.get(t.deal), nowMs)) && !(t.told && !t.deal && c.terms.some((x) => x.deal && back.has(x.id) && mayReturn(deals.get(x.deal), nowMs)))))(takenBack(c.terms, deals)));
}
/**
 * A deal that stopped being won leaves a mark on its agreement in the very same save, and one that is won again takes it off. So
 * the agreement never counts again by itself once that deal is gone, whatever took it: the pipeline's limit, a company that was
 * on file twice, a Google account forgotten. A deal that is gone and never was taken back says nothing: what was signed stays.
 */
export function markTakenBack(b: MoneyBook, entries: readonly Entry[]): boolean {
  if (!b.clients.some((c) => c.terms.some((t) => t.deal))) return false;
  const deals = new Map(entries.map((e) => [e.id, e]));
  const wrong = (t: BookTerm) => !!t.deal && unsaid(t, deals) !== !!t.revoked;
  if (!b.clients.some((c) => c.terms.some(wrong))) return false;
  b.clients = b.clients.map((c) => (c.terms.some(wrong) ? { ...c, terms: c.terms.map((t) => (!wrong(t) ? t : t.revoked ? (omit(t, "revoked") as BookTerm) : { ...t, revoked: true as const })) } : c));
  return true;
}
/** The same for one member, at the end of a change to their pipeline. With Money off too. */
export function noteTakenBack(s: State, memberId: string): void {
  const held = peek(s.money)?.[memberId];
  if (!held) return;
  const entries = peek(peek(peek(s.pipeline)?.[memberId])?.entries) ?? [];
  const b: MoneyBook = { clients: held.clients };
  if (markTakenBack(b, entries)) s.money![memberId].clients = b.clients;
}
/** The parts of the seed a merge has at hand. */
interface MergeFacts {
  companies: { id: string; fields: Record<string, string | undefined> }[];
  engagements?: { id: string; fields?: Record<string, string | undefined> }[];
}
/**
 * A company that was on file twice is about to be one (lib/companyMerge.ts, before it is). Each deal won there stays a deal of its
 * own, with its own terms. One the member has not looked at in Money would now take the place of what the other copy pays: they were
 * two pays and stay two, so it is marked as work on top. And where a month was typed on Earned for one of them, what the other one's
 * agreement says of that month is noted as its own amount, so the one row they become has both. Only with Money on.
 */
export function mergedWins(s: State, from: string, to: string, x: { today: string; seed: MergeFacts; pubId: (id: string) => string }): void {
  // A company by its name and website. Used for nothing but telling whose row a deal is on: nothing of it is kept or shown.
  const seen = new Map<string, OnFile | null>();
  const face = (id: string): OnFile | null => {
    if (!seen.has(id)) {
      const own = s.companies.find((c) => c.id === id);
      const seeded = own ? undefined : x.seed.companies.find((c) => c.id === id)?.fields;
      const v = s.values[`${id}.website`];
      const site = hostOf((v ? (v.status === "live" ? v.value : "") : seeded?.website) ?? "");
      const name = own?.name ?? seeded?.name;
      seen.set(id, name ? { name, company: x.pubId(id), ...(site ? { site } : {}) } : null);
    }
    return seen.get(id)!;
  };
  const over = (seatId: string): boolean => {
    const old = x.seed.engagements?.find((e) => e.id === seatId)?.fields;
    const [status, start, end] = ["status", "start", "end"].map((f) => s.values[`${seatId}.${f}`]?.value ?? old?.[f]);
    return (!!old || s.engagements.some((e) => e.id === seatId)) && !goingNow(status, start, end);
  };
  for (const [id, log] of Object.entries(peek(s.pipeline) ?? {})) {
    const held = peek(s.money)?.[id];
    if (!P.moneyKept(!!held)) continue;
    if (held && Object.keys(held.got ?? {}).length) {
      const mine = (log?.entries ?? []).filter((e) => e.companyId === from || e.companyId === to);
      const listed = held.clients.map((c): SourceClient => ({ ...omit(c, "companyId", "seatId"), ...(c.companyId ? { company: x.pubId(c.companyId) } : {}) }));
      const now = mine.some((e) => e.stage === "won") ? booked(held, listed, mine, face, over, x.today).clients : [];
      // The rows at either copy, amounts of deals that joined them before included.
      const row = finder(now);
      const both = new Set([from, to].flatMap((co) => ((f) => (f && row(f)?.id) || [])(face(co))));
      const pair = new Set([x.pubId(from), x.pubId(to)]);
      const rows = now.filter((c) => both.has(c.id) || (c.company && pair.has(c.company)));
      if (rows.length > 1) {
        const { got } = oneRow({ today: x.today, clients: rows, deals: [], goal: [], suggestions: [], later: {}, drafts: [], got: held.got });
        // As it is once they are one: the row that is there no more is the one that joins.
        const one = listed.map((c) => (c.company === x.pubId(from) ? { ...c, company: x.pubId(to) } : c));
        const left = new Set(booked(held, one, mine.map((e) => (e.companyId === from ? { ...e, companyId: to } : e)), face, over, x.today).clients.map((c) => c.id));
        const more = besideTyped(got, rows, new Set(rows.flatMap((c) => (left.has(c.id) ? [] : [c.id]))), x.today);
        if (Object.keys(more).length) s.money![id].got = { ...got, ...more };
      }
    }
    const at = (co: string) => {
      const won = (log?.entries ?? []).filter((e) => e.companyId === co && e.stage === "won");
      const filed = (held?.clients ?? []).some((c) => c.companyId === co);
      return { filed, fresh: won.filter((e) => !held?.clients.some((c) => c.terms.some((t) => t.deal === e.id && !t.revoked))) };
    };
    const [a, b] = [at(from), at(to)];
    const more = a.fresh.length && (b.filed || b.fresh.length) ? a.fresh : a.filed && !b.filed ? b.fresh : [];
    if (!more.length) continue;
    const book = ((s.money ??= {})[id] ??= { clients: [] });
    book.agreed = { ...book.agreed, ...Object.fromEntries(more.map((e) => [e.id, { ...book.agreed?.[e.id], extra: true as const }])) };
  }
}
/**
 * Two deals at one company became one (lib/companyMerge.ts): `swap`, the deal that went to the one that stays. Each that was won
 * is an agreement of its own and stays one: no word on the deal that is left changes it. What was agreed on a proposal that went
 * is not laid over what was agreed on the one that stays.
 */
export function mergedDeals(s: State, swap: ReadonlyMap<string, string>): void {
  for (const [id, held] of Object.entries(peek(s.money) ?? {})) {
    const own = (t: BookTerm) => !!t.deal && swap.has(t.deal) && !t.revoked;
    const two = Object.keys(held.agreed ?? {}).filter((k) => swap.has(k) && held.agreed![swap.get(k)!]);
    if (held.clients.some((c) => c.terms.some(own))) s.money![id].clients = held.clients.map((c) => (c.terms.some(own) ? { ...c, terms: c.terms.map((t) => (own(t) ? (omit(t, "deal", "won", "saw") as BookTerm) : t)) } : c));
    if (two.length) s.money![id].agreed = Object.fromEntries(Object.entries(held.agreed!).filter(([k]) => !two.includes(k)));
  }
}
/** Take out for good what a signature that was taken back left: its agreement, the client when that was all, and what was agreed on a deal that closed. `now`: at once, its Undo or not. */
export function dropTakenBack(b: MoneyBook, entries: readonly Entry[], nowMs: number): void {
  const deals = new Map(entries.map((e) => [e.id, e]));
  b.clients = b.clients.flatMap((c) => {
    const back = takenBack(c.terms, deals);
    if (!back.size || c.terms.some((t) => t.deal && back.has(t.id) && mayReturn(deals.get(t.deal), nowMs))) return [c];
    const terms = c.terms.filter((t) => !back.has(t.id));
    return terms.length || c.from !== "won" ? [{ ...c, terms }] : [];
  });
  if (b.agreed) {
    b.agreed = Object.fromEntries(Object.entries(b.agreed).filter(([id]) => keepsAgreed(b, id, deals.get(id), nowMs)));
    if (!Object.keys(b.agreed).length) delete b.agreed;
  }
}
/**
 * The terms of a won deal are about to be typed on the deal (lib/pipelineActions.ts, pipeline.won). An agreement kept or typed by
 * hand that the deal was signed as is tied to it first, with what the deal says now: so what is typed next is known to be the newest.
 */
export function tieDeal(s: State, memberId: string, e: Entry, today: string): void {
  const held = peek(s.money)?.[memberId];
  if (!held || e.stage !== "won" || held.agreed?.[e.id]?.extra || held.clients.some((c) => c.terms.some((t) => t.deal === e.id))) return;
  const c = held.clients.find((x) => x.companyId === e.companyId);
  const own = ownOf(c, e, withAgreed(e, held.agreed?.[e.id]).term, today);
  if (!c || !own) return;
  const terms = c.terms.map((t) => (t === own ? { ...(omit(t, "unsigned", "moved", "begun") as BookTerm), deal: e.id, ...stampOf(e) } : t));
  s.money![memberId].clients = held.clients.map((x) => (x === c ? { ...x, terms, dealId: x.dealId ?? e.id } : x));
}
/** The deal was taken out of the pipeline (lib/pipelineActions.ts, pipeline.remove; there is no Undo of that): what it left in Money goes with it, in the same change. With Money off too. */
export function dropDeal(s: State, memberId: string, id: string): void {
  const held = peek(s.money)?.[memberId];
  if (!held || (!held.agreed?.[id] && !held.clients.some((c) => c.terms.some((t) => t.deal === id)))) return;
  const b = s.money![memberId];
  b.clients = b.clients.flatMap((c) => {
    if (!c.terms.some((t) => t.deal === id)) return [c];
    const gone = new Set(c.terms.filter((t) => t.deal === id && (madeBy(t) || t.revoked)).map((t) => t.id));
    for (let n = -1; n !== gone.size; ) {
      n = gone.size;
      for (const t of c.terms) if (t.told && !t.deal && t.replaces && gone.has(t.replaces)) gone.add(t.id);
    }
    const terms = c.terms.filter((t) => !gone.has(t.id)).map((t) => (t.deal === id ? (omit(t, "deal", "won", "saw") as BookTerm) : t));
    return terms.length || c.from !== "won" ? [{ ...c, terms }] : [];
  });
  if (b.agreed?.[id]) {
    delete b.agreed[id];
    if (!Object.keys(b.agreed).length) delete b.agreed;
  }
}
