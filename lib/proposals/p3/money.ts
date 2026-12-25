/**
 * The money in a proposal (RN_PROPOSALS3), as structured rows. Every total here is worked out by
 * code, never by the model: what is due at signing, each period's monthly amount, the total
 * scheduled fees for the term, and the pipeline's value. Pure: the server, the editor, the client's
 * page, the contract and the tests all read this one file, so a figure is the same everywhere.
 *
 * A row is one fee: monthly or one-time, for some months of the term, optional or not (an add-on,
 * off unless `defaultOn`), a credit or not (a deposit paid at signing and credited against the
 * first invoices: shown as a credit, never added to the total, never charged twice). `amount` null
 * means the call did not settle it: "to confirm", which blocks sharing.
 *
 * Also here: reading numbers the way people say them ("eighteen thousand five hundred", "8k",
 * "two and a half days a week"), so a fee said on a call is found whether or not it had digits.
 */
export type Cadence = "monthly" | "one-time" | "quarterly" | "annually";
export const CADENCES: readonly Cadence[] = ["one-time", "monthly", "quarterly", "annually"];
/** Months between two bills of a recurring fee. */
export const EVERY: Record<Cadence, number> = { "one-time": 0, monthly: 1, quarterly: 3, annually: 12 };
export const PER: Record<Cadence, string> = { "one-time": "once", monthly: "a month", quarterly: "a quarter", annually: "a year" };
/** A discount: a percentage off, or whole dollars off. */
export interface Discount {
  kind: "percent" | "amount";
  value: number;
}
/** A table section of the quote ("Fees", "Optional add-ons"). Optional: the client may select the whole section, off unless `defaultOn`. */
export interface MoneySection {
  id: string;
  title: string;
  optional?: boolean;
  defaultOn?: boolean;
  /** A percentage comes off every fee in the section; an amount comes off once. */
  discount?: Discount;
}
export const QUOTE_COLUMNS = ["item", "qty", "price"] as const;
export type QuoteColumn = (typeof QUOTE_COLUMNS)[number];
export interface MoneyRow {
  id: string;
  label: string;
  /** Whole dollars. Null: not settled, shown as "to confirm". */
  amount: number | null;
  cadence: Cadence;
  /** Monthly rows: the first and last month of the term they apply to (1-based). Absent: the whole term. */
  fromMonth?: number;
  toMonth?: number;
  /** The client may turn it on or off. */
  optional?: boolean;
  defaultOn?: boolean;
  /** Paid at signing and credited against the first invoices (a deposit, a paid diagnostic). */
  credit?: boolean;
  /** Where the figure came from: "call 12:40", "member" or "to confirm". Private to the member. */
  source: string;
  /** Only when the proposal has options: the option this row belongs to. Absent: every option. */
  option?: string;
  /** How many, for a one-time fee only (two workshops). A recurring fee never has a quantity: months belong to the term. */
  qty?: number;
  /** Off this row: a percentage, or dollars off each billing. */
  discount?: Discount;
  /** The table section it sits in, when the quote has sections. */
  section?: string;
}
export interface MoneyOption {
  id: string;
  name: string;
  about?: string;
  /** The plan card wears "Recommended". One at most. */
  recommended?: boolean;
  /** The ticks under the plan card. */
  features?: string[];
}
export interface Money {
  rows: MoneyRow[];
  /** The initial term in months. Null: to confirm. */
  termMonths: number | null;
  /** Notice to end, in days. Null: not said. */
  noticeDays: number | null;
  /** Ways to work together, most complete first. Absent or one: no picker. */
  options?: MoneyOption[];
  /** The quote's table sections, in order. Absent: "Fees", and "Optional add-ons" when a row is optional (sectionsOf). */
  sections?: MoneySection[];
  /** Off the whole quote: a percentage off every fee, or an amount off once. */
  discount?: Discount;
  /** Table columns the member hid. How it looks only: no total reads this. */
  hide?: QuoteColumn[];
  /** The billing tabs' own names ("Monthly", "One-time"), when the member renamed them. */
  tabNames?: { recurring?: string; once?: string };
  /** The one plan card, when there are no options to pick between: its name (else the role), its ticks. */
  plan?: { name?: string; features?: string[] };
}
/** What the client picked: an option (when there are any) and the optional rows and optional sections turned on. */
export interface MoneyPick {
  optionId: string | null;
  on: string[];
}
export interface Period {
  from: number;
  to: number;
  amount: number;
}
export interface Totals {
  /** Each stretch of the term with one monthly amount, in order. */
  periods: Period[];
  /** Each month after the first term from which another monthly amount holds: "From month 4". Never part of the term's total. */
  after: Period[];
  /** One-time fees, each named. */
  once: { label: string; amount: number }[];
  onceTotal: number;
  /** Deposits paid at signing and credited. */
  credits: { label: string; amount: number }[];
  creditTotal: number;
  /** Only what is due when they sign: the stated deposit, else the first month and any one-time fee billed with it. */
  dueAtSigning: number;
  dueParts: { label: string; amount: number }[];
  /** Every scheduled fee over the initial term: the months' fees plus one-time fees. Credits are not added. Null without a term. */
  termTotal: number | null;
  termMonths: number | null;
  /** The first month's fee. */
  firstMonth: number;
  /** Fees billed every quarter or every year: one bill's amount, what the first bill at signing comes to, and all its bills over the term. */
  every: { cadence: "quarterly" | "annually"; amount: number; first: number; total: number }[];
  /** Amounts taken off once (a section's or the whole quote's). Never more than the fees themselves. */
  discounts: { label: string; amount: number }[];
  discountTotal: number;
}

export const TERMINATION = "subject to the agreed termination provisions";
export const money$ = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const real = (r: MoneyRow): r is MoneyRow & { amount: number } => typeof r.amount === "number" && Number.isFinite(r.amount) && r.amount > 0;

/** The pick a page opens with: the recommended option (else the first), and only the optional rows and sections the member marked selected by default. */
export function defaultPick(m: Money): MoneyPick {
  const optionId = m.options && m.options.length > 1 ? (m.options.find((o) => o.recommended) ?? m.options[0]).id : null;
  return { optionId, on: [...m.rows.filter((r) => r.optional && r.defaultOn && (!r.option || r.option === optionId)).map((r) => r.id), ...(m.sections ?? []).filter((s) => s.optional && s.defaultOn).map((s) => s.id)] };
}
/** A pick that holds against this money: a known option, known optional rows of that option, each once. */
export function cleanPick(m: Money, raw: unknown): MoneyPick {
  const d = defaultPick(m);
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Record<string, unknown>;
  const optionId = m.options && m.options.length > 1 ? (m.options.find((o) => o.id === r.optionId)?.id ?? d.optionId) : null;
  const want = new Set(Array.isArray(r.on) ? r.on.map(String) : []);
  return { optionId, on: [...m.rows.filter((x) => x.optional && want.has(x.id) && (!x.option || x.option === optionId)).map((x) => x.id), ...(m.sections ?? []).filter((x) => x.optional && want.has(x.id)).map((x) => x.id)] };
}
const off = (n: number, d: Discount | undefined, amountToo: boolean) => (!d ? n : d.kind === "percent" ? Math.round(n * (1 - Math.min(100, d.value) / 100)) : amountToo ? Math.max(0, n - d.value) : n);
/** One billing of a row, after its quantity (one-time fees only), its own discount, and its section's and the quote's percentage. */
export function rowPrice(m: Money, r: MoneyRow): number {
  if (!real(r)) return 0;
  const sec = r.section ? m.sections?.find((s) => s.id === r.section) : undefined;
  return off(off(off(r.amount * (r.cadence === "one-time" && !r.credit ? r.qty ?? 1 : 1), r.discount, true), sec?.discount, false), m.discount, false);
}
export const QTY_NOTE = "A recurring fee has no quantity. Use the term for months: the fee is charged each period and is never multiplied into one number.";
/** Why a quantity is refused on a recurring fee, or null when it is fine. */
export const qtyProblem = (cadence: Cadence, qty: unknown): string | null => (cadence !== "one-time" && Number(qty) > 1 ? QTY_NOTE : null);
/** The quote's table sections with their rows. Without saved sections: "Fees", and "Optional add-ons" for the optional rows. */
export function sectionsOf(m: Money): (MoneySection & { rows: MoneyRow[] })[] {
  if (m.sections?.length) return m.sections.map((s, i) => ({ ...s, rows: m.rows.filter((r) => r.section === s.id || (i === 0 && !m.sections!.some((q) => q.id === r.section))) }));
  const opt = m.rows.filter((r) => r.optional);
  return [{ id: "fees", title: "Fees", rows: m.rows.filter((r) => !r.optional) }, ...(opt.length ? [{ id: "addons", title: "Optional add-ons", rows: opt }] : [])];
}
/**
 * A set of rows in words, one figure per billing frequency: "$4,000 a month + $2,000 once". Monthly fees that
 * cover different months are never added together: a step-down reads "$18,500 a month, then $14,000 a month".
 */
export function subtotalWords(m: Money, rows: MoneyRow[]): string {
  const parts = (["monthly", "quarterly", "annually", "one-time"] as Cadence[]).flatMap((c) => {
    const rs = rows.filter((r) => r.cadence === c && !r.credit);
    if (c === "monthly") {
      const priced = rs.map((r) => ({ from: r.fromMonth ?? 1, to: r.toMonth ?? null, amount: rowPrice(m, r) })).filter((r) => r.amount > 0);
      if (!priced.length) return [];
      const span = Math.max(m.termMonths && m.termMonths > 0 ? Math.round(m.termMonths) : 1, ...priced.map((r) => r.to ?? r.from));
      const steps: number[] = [];
      for (let mo = 1; mo <= span; mo++) {
        const a = priced.filter((r) => r.from <= mo && mo <= (r.to ?? span)).reduce((n, r) => n + r.amount, 0);
        if (a > 0 && steps[steps.length - 1] !== a) steps.push(a);
      }
      return steps.length ? [steps.map((a) => `${money$(a)} ${PER.monthly}`).join(", then ")] : [];
    }
    const n = rs.reduce((a, r) => a + rowPrice(m, r), 0);
    return n > 0 ? [`${money$(n)} ${PER[c]}`] : [];
  });
  return parts.join(" + ");
}
/** A plan card's big figure for one pick: the first period's fee and its frequency, never a fee times the term. */
export function headline(m: Money, pick: MoneyPick = defaultPick(m)): { amount: number; per: string; cadence: Cadence } {
  const t = totals(m, pick);
  if (t.firstMonth) return { amount: t.firstMonth, per: "/ month", cadence: "monthly" };
  const e = t.every[0];
  if (e) return { amount: e.amount, per: e.cadence === "quarterly" ? "/ quarter" : "/ year", cadence: e.cadence };
  return { amount: t.onceTotal || t.creditTotal, per: "one-time", cadence: "one-time" };
}
/** The rows that count for a pick: the option's own, the fixed ones, and the optional ones turned on. Rows with no figure never count. */
export function activeRows(m: Money, pick: MoneyPick = defaultPick(m)): (MoneyRow & { amount: number })[] {
  const secOff = new Set((m.sections ?? []).filter((s) => s.optional && !pick.on.includes(s.id)).map((s) => s.id));
  return m.rows.filter(real).filter((r) => (!r.option || !m.options || m.options.length < 2 || r.option === pick.optionId) && (!r.optional || pick.on.includes(r.id)) && !(r.section && secOff.has(r.section)));
}

/** Every total, for one pick. */
export function totals(m: Money, pick: MoneyPick = defaultPick(m)): Totals {
  const live = activeRows(m, pick);
  const rows = live.map((r) => ({ ...r, amount: rowPrice(m, r) })).filter((r) => r.amount > 0);
  const term = m.termMonths && m.termMonths > 0 ? Math.round(m.termMonths) : null;
  const monthly = rows.filter((r) => r.cadence === "monthly" && !r.credit);
  const span = term ?? Math.max(1, ...rows.filter((r) => r.cadence !== "one-time" && !r.credit).map((r) => r.toMonth ?? r.fromMonth ?? 1));
  // Quarterly and yearly fees bill at their first month and every 3 or 12 months after, inside the term.
  const every = (["quarterly", "annually"] as const).flatMap((c) => {
    const rs = rows.filter((r) => r.cadence === c && !r.credit);
    if (!rs.length) return [];
    let total = 0;
    let first = 0;
    for (const r of rs) {
      const f = r.fromMonth ?? 1;
      const to = Math.min(r.toMonth ?? span, span);
      total += (to >= f ? Math.floor((to - f) / EVERY[c]) + 1 : 0) * r.amount;
      if (f === 1) first += r.amount;
    }
    return [{ cadence: c, amount: rs.reduce((n, r) => n + r.amount, 0), first, total }];
  });
  const at = (month: number) => monthly.filter((r) => (r.fromMonth ?? 1) <= month && month <= (r.toMonth ?? span)).reduce((n, r) => n + r.amount, 0);
  const periods: Period[] = [];
  for (let mo = 1; mo <= span; mo++) {
    const a = at(mo);
    const last = periods[periods.length - 1];
    if (last && last.amount === a) last.to = mo;
    else periods.push({ from: mo, to: mo, amount: a });
  }
  // "A first term of three months at $9,000, from month 4 it is $4,000": the client reads both, and the term adds up without the second.
  const later = term ? [...new Set(monthly.map((r) => r.fromMonth ?? 1).filter((f) => f > term))].sort((a, b) => a - b) : [];
  const after = later.map((f) => ({ from: f, to: f, amount: monthly.filter((r) => (r.fromMonth ?? 1) <= f && f <= (r.toMonth ?? Infinity)).reduce((n, r) => n + r.amount, 0) }));
  const once = rows.filter((r) => r.cadence === "one-time" && !r.credit).map((r) => ({ label: r.label, amount: r.amount }));
  const credits = rows.filter((r) => r.credit).map((r) => ({ label: r.label, amount: r.amount }));
  const onceTotal = once.reduce((n, r) => n + r.amount, 0);
  const creditTotal = credits.reduce((n, r) => n + r.amount, 0);
  const firstMonth = at(1);
  const everyTotal = every.reduce((n, e) => n + e.total, 0);
  const gross = periods.reduce((n, p) => n + p.amount * (p.to - p.from + 1), 0) + everyTotal + onceTotal;
  const grossDue = firstMonth + every.reduce((n, e) => n + e.first, 0) + onceTotal;
  // Amounts off, once: a section's (when the section counts) and the whole quote's. Never more than the fees.
  const flat = [...(m.sections ?? []).filter((s) => s.discount?.kind === "amount" && live.some((r) => r.section === s.id)).map((s) => ({ label: `${s.title} discount`, amount: s.discount!.value })), ...(m.discount?.kind === "amount" ? [{ label: "Discount", amount: m.discount.value }] : [])];
  const discountTotal = Math.min(flat.reduce((n, d) => n + d.amount, 0), term ? gross : grossDue);
  const discounts = discountTotal > 0 ? flat : [];
  const dueParts =
    creditTotal > 0
      ? credits
      : [...(firstMonth > 0 ? [{ label: "First month", amount: firstMonth }] : []), ...every.filter((e) => e.first > 0).map((e) => ({ label: e.cadence === "quarterly" ? "First quarter" : "First year", amount: e.first })), ...once, ...(discountTotal > 0 ? [{ label: "Discount", amount: -Math.min(discountTotal, grossDue) }] : [])];
  return {
    every,
    discounts,
    discountTotal,
    periods: periods.filter((p) => p.amount > 0),
    after,
    once,
    onceTotal,
    credits,
    creditTotal,
    dueAtSigning: dueParts.reduce((n, r) => n + r.amount, 0),
    dueParts,
    termTotal: term ? Math.max(0, gross - discountTotal) : null,
    termMonths: term,
    firstMonth,
  };
}

const monthsWords = (p: Period) => (p.from === p.to ? `Month ${p.from}` : `Months ${p.from} to ${p.to}`);
/** Each stretch of months in words. With no term set, the last one has no end: "From month 4". */
export function periodWords(m: Money, t: Totals, pick: MoneyPick = defaultPick(m)): string[] {
  const open = !t.termMonths && activeRows(m, pick).some((r) => r.cadence === "monthly" && !r.credit && !r.toMonth);
  return t.periods.map((p, i) => (open && p.from > 1 && i === t.periods.length - 1 ? `From month ${p.from}` : monthsWords(p)));
}
/** The full economics, one line each, as the client reads them before accepting. */
export function scheduleLines(m: Money, pick: MoneyPick = defaultPick(m)): string[] {
  const t = totals(m, pick);
  const out: string[] = [];
  const whole = !t.after.length && t.periods.length === 1 && t.periods[0].from === 1 && (!t.termMonths || t.periods[0].to === t.termMonths);
  const said = periodWords(m, t, pick);
  t.periods.forEach((p, i) => out.push(whole ? `${money$(p.amount)} a month` : `${said[i]}: ${money$(p.amount)} a month`));
  for (const p of t.after) out.push(`From month ${p.from}: ${money$(p.amount)} a month`);
  for (const e of t.every) out.push(`${money$(e.amount)} ${PER[e.cadence]}`);
  for (const o of t.once) out.push(`${o.label}: ${money$(o.amount)} once`);
  for (const d of t.discounts) out.push(`${d.label}: ${money$(d.amount)} off, once`);
  for (const c of t.credits) out.push(`${c.label}: ${money$(c.amount)} at signing, credited against your first invoices`);
  out.push(`Due at signing: ${money$(t.dueAtSigning)}`);
  if (t.termMonths) out.push(`Initial term: ${t.termMonths} ${t.termMonths === 1 ? "month" : "months"}${m.noticeDays ? `, then ${m.noticeDays} days' notice` : ""}`);
  if (t.termTotal !== null) out.push(`Total scheduled fees for the term: ${money$(t.termTotal)}, ${TERMINATION}`);
  return out;
}
/** One sentence of the same, for the signed record, the emails and the PDF. */
export const scheduleSentence = (m: Money, pick?: MoneyPick) => scheduleLines(m, pick).join(". ");

/** What the pipeline counts for a won deal: the first month's fee as the monthly value, with the term, one-time fees and the term total alongside. */
export function pipelineValue(m: Money, pick: MoneyPick = defaultPick(m)): { monthly: number; months: number | null; once: number; total: number | null; words: string } {
  const t = totals(m, pick);
  const e = t.every[0];
  return { monthly: t.firstMonth || (e ? Math.round(e.amount / EVERY[e.cadence]) : 0), months: t.termMonths, once: t.onceTotal, total: t.termTotal, words: scheduleLines(m, pick).filter((l) => !/^(Due at signing|Initial term)/.test(l)).join(". ") };
}

/** What stops the money going to a client: a row with no figure, no priced row at all, no term. */
export function moneyProblems(m: Money): string[] {
  const out: string[] = [];
  for (const r of m.rows) if (!real(r)) out.push(`${r.label || "A fee"}: amount to confirm`);
  const opts = m.options && m.options.length > 1 ? m.options : [null];
  const optSec = new Set((m.sections ?? []).filter((s) => s.optional).map((s) => s.id));
  for (const o of opts) if (!m.rows.some((r) => real(r) && !r.optional && !r.credit && !(r.section && optSec.has(r.section)) && (!o || !r.option || r.option === o.id))) out.push(o ? `${o.name}: no fee yet` : "The fee");
  if (!m.termMonths) out.push("Minimum term");
  return out;
}

/** Rows as they are kept: named, whole dollars, no $0 filler, months inside the term, ids unique. */
export function cleanMoney(raw: unknown, was?: Money): Money {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, max: number) => {
    const n = typeof v === "number" ? v : v === null || v === undefined || v === "" ? NaN : Number(String(v).replace(/[$,\s]/g, ""));
    return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n) : null;
  };
  const line = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  const termMonths = num(o.termMonths, 120);
  const used = new Set<string>();
  const id = (v: unknown, p: string) => {
    let x = line(v, 24).replace(/[^A-Za-z0-9_-]/g, "") || `${p}${Math.random().toString(36).slice(2, 8)}`;
    while (used.has(x)) x += "x";
    used.add(x);
    return x;
  };
  const options = (Array.isArray(o.options) ? o.options : []).slice(0, 3).map((x) => {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const about = line(r.about, 200);
    const features = (Array.isArray(r.features) ? r.features : []).map((f) => line(f, 90)).filter(Boolean).slice(0, 8);
    return { id: id(r.id, "o"), name: line(r.name, 80) || "Option", ...(about ? { about } : {}), ...(r.recommended === true ? { recommended: true } : {}), ...(features.length ? { features } : {}) };
  });
  // One plan at most is recommended.
  options.forEach((p, i) => i !== options.findIndex((q) => q.recommended) && delete p.recommended);
  const disc = (v: unknown): Discount | null => {
    const d = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    const n = num(d.value, d.kind === "percent" ? 100 : 10_000_000);
    return n && (d.kind === "percent" || d.kind === "amount") ? { kind: d.kind, value: n } : null;
  };
  const sections: MoneySection[] = (Array.isArray(o.sections) ? o.sections : []).slice(0, 8).map((x) => {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const d = disc(r.discount);
    return { id: id(r.id, "s"), title: line(r.title, 60) || "Section", ...(r.optional === true ? { optional: true, defaultOn: r.defaultOn === true } : {}), ...(d ? { discount: d } : {}) };
  });
  const total = disc(o.discount);
  const hide = QUOTE_COLUMNS.filter((c) => Array.isArray(o.hide) && o.hide.includes(c));
  const tn = (o.tabNames && typeof o.tabNames === "object" ? o.tabNames : {}) as Record<string, unknown>;
  const tabNames = { ...(line(tn.recurring, 30) ? { recurring: line(tn.recurring, 30) } : {}), ...(line(tn.once, 30) ? { once: line(tn.once, 30) } : {}) };
  /** A row that starts after the first term: the row before it ends with the term, and says so. */
  const goesOn = !!termMonths && (Array.isArray(o.rows) ? o.rows : []).some((r) => (num((r as Record<string, unknown> | null)?.fromMonth, 120) ?? 1) > termMonths);
  const rows: MoneyRow[] = (Array.isArray(o.rows) ? o.rows : []).slice(0, 24).flatMap((x) => {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const label = line(r.label, 80);
    const amount = num(r.amount, 10_000_000);
    // No $0 filler rows: a row with a typed 0 is dropped; one with no figure at all is kept as "to confirm".
    if (!label || (amount === null && (r.amount === 0 || r.amount === "0"))) return [];
    const cadence: Cadence = r.cadence === "one-time" || r.credit === true ? "one-time" : r.cadence === "quarterly" || r.cadence === "annually" ? r.cadence : "monthly";
    const from = cadence !== "one-time" ? num(r.fromMonth, 120) : null;
    const to = cadence !== "one-time" ? num(r.toMonth, 120) : null;
    // A quantity belongs to a one-time fee. On a recurring fee it is refused: months are the term's, never a multiplier.
    const qty = cadence === "one-time" && r.credit !== true ? num(r.qty, 999) : null;
    const d = disc(r.discount);
    const section = sections.length ? (sections.find((q) => q.id === r.section) ?? sections[0]).id : undefined;
    const option = options.length > 1 ? options.find((p) => p.id === r.option)?.id : undefined;
    const prev = was?.rows.find((p) => p.id === r.id);
    const source = amount === null ? "to confirm" : prev ? (prev.amount === amount ? prev.source : "member") : line(r.source, 40) || "member";
    return [{ id: id(r.id, "r"), label, amount, cadence, ...(from && from > 1 ? { fromMonth: from } : {}), ...(to && (!termMonths || to < termMonths || goesOn) && to >= (from ?? 1) ? { toMonth: to } : {}), ...(r.optional === true ? { optional: true, defaultOn: r.defaultOn === true } : {}), ...(r.credit === true ? { credit: true } : {}), source, ...(option ? { option } : {}), ...(qty && qty > 1 ? { qty } : {}), ...(d ? { discount: d } : {}), ...(section ? { section } : {}) }];
  });
  const pr = (o.plan && typeof o.plan === "object" ? o.plan : {}) as Record<string, unknown>;
  const pf = (Array.isArray(pr.features) ? pr.features : []).map((f) => line(f, 90)).filter(Boolean).slice(0, 8);
  const plan = options.length > 1 ? {} : { ...(line(pr.name, 80) ? { name: line(pr.name, 80) } : {}), ...(pf.length ? { features: pf } : {}) };
  return { rows, termMonths, noticeDays: num(o.noticeDays, 365), ...(Object.keys(plan).length ? { plan } : {}), ...(options.length > 1 ? { options } : {}), ...(sections.length ? { sections } : {}), ...(total ? { discount: total } : {}), ...(hide.length ? { hide } : {}), ...(Object.keys(tabNames).length ? { tabNames } : {}) };
}

/* ---------- numbers as people say them ---------- */

const UNITS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const WORD = `(?:${[...Object.keys(UNITS), ...Object.keys(TENS)].join("|")}|hundred|thousand|million|grand|half|quarter|a|and)`;
const SPOKEN = new RegExp(`\\b(?:${Object.keys(UNITS).filter((w) => w !== "zero").concat(Object.keys(TENS)).join("|")}|half a|a (?:hundred|thousand|million|grand))(?:[\\s-]+${WORD})*\\b`, "gi");

/** "eighteen thousand five hundred" -> 18500, "two and a half" -> 2.5, "eight grand" -> 8000. Null when the words are no number. */
export function wordsToNumber(raw: string): number | null {
  const ws = raw.toLowerCase().replace(/-/g, " ").split(/\s+/).filter(Boolean);
  let total = 0;
  let cur = 0;
  let seen = false;
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    if (w in UNITS) (cur += UNITS[w]), (seen = true);
    else if (w in TENS) (cur += TENS[w]), (seen = true);
    else if (w === "hundred") (cur = (cur || 1) * 100), (seen = true);
    else if (w === "thousand" || w === "grand") (total += (cur || 1) * 1000), (cur = 0), (seen = true);
    else if (w === "million") (total += (cur || 1) * 1_000_000), (cur = 0), (seen = true);
    else if (w === "half" || w === "quarter") {
      const f = w === "half" ? 0.5 : 0.25;
      // "two and a half thousand": the half joins the number before the scale word.
      cur += f;
      seen = true;
    } else if (w === "a" || w === "and") continue;
    else return null;
  }
  return seen ? total + cur : null;
}

export interface Said {
  value: number;
  /** Where in the text. */
  index: number;
  end: number;
  /** Said as money ("$", "dollars", "k", "grand", "a month"). */
  money: boolean;
  /** A percentage. */
  pct?: boolean;
}
const DIGITS = /(\$\s?)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s?(k|m|mm|bn|thousand|million|grand)?\b(\s?%| percent)?/gi;
const MONEY_AFTER = /^\s*(?:dollars?|bucks|usd|a month|per month|\/\s?mo|monthly|each month|a year|retainer|deposit|fee)\b/i;
const scale = (u: string | undefined) => (!u ? 1 : /^(k|thousand|grand)$/i.test(u) ? 1000 : /^(m|mm|million)$/i.test(u) ? 1_000_000 : /^bn$/i.test(u) ? 1_000_000_000 : 1);

/** Every number in a text, in digits or in words, with where it is and whether it was said as money. */
export function numbersIn(text: string): Said[] {
  const out: Said[] = [];
  for (const m of text.matchAll(DIGITS)) {
    const v = Number(`${m[2].replace(/,/g, "")}${m[3] ?? ""}`) * scale(m[4]);
    if (!Number.isFinite(v)) continue;
    const end = m.index + m[0].length;
    out.push({ value: v, index: m.index, end, money: !!m[1] || /^(k|grand)$/i.test(m[4] ?? "") || MONEY_AFTER.test(text.slice(end, end + 24)), ...(m[5] ? { pct: true } : {}) });
  }
  for (const m of text.matchAll(SPOKEN)) {
    const words = m[0].replace(/[\s-]+(?:a|and)$/i, "");
    const v = wordsToNumber(words);
    if (v === null) continue;
    const end = m.index + words.length;
    out.push({ value: v, index: m.index, end, money: /grand\b/i.test(words) || MONEY_AFTER.test(text.slice(end, end + 24)), ...(/^\s*(?:percent|%)/i.test(text.slice(end, end + 10)) ? { pct: true } : {}) });
  }
  return out.sort((a, b) => a.index - b.index);
}
/** The distinct values said in a text. */
export const figuresIn = (text: string): number[] => [...new Set(numbersIn(text).map((x) => x.value))];

/** "two and a half days a week" -> "2.5 days a week"; "2 to 3 days" is left for the member (never the higher one picked for them). */
export function daysAWeek(text: string): string | null {
  const t = text.toLowerCase();
  const re = new RegExp(`((?:\\d+(?:\\.\\d+)?)|(?:${WORD}(?:[\\s-]+${WORD})*))\\s+days?\\s+(?:a|per|each)\\s+week`, "gi");
  for (const m of t.matchAll(re)) {
    const before = t.slice(Math.max(0, m.index - 12), m.index);
    if (/\b(to|or)\s*$/.test(before)) continue;
    const v = /^\d/.test(m[1]) ? Number(m[1]) : wordsToNumber(m[1].replace(/^(?:a|and)\s+/, ""));
    if (v && v > 0 && v <= 7) return `${v} ${v === 1 ? "day" : "days"} a week`;
  }
  return null;
}

/* ---------- fees a call states, read by rules (the path with no AI, and the check on the model's rows) ---------- */

const STAMP = /^\s*\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?/;
const sentenceAt = (text: string, i: number) => {
  const a = Math.max(text.lastIndexOf("\n", i - 1), text.lastIndexOf(". ", i - 1), text.lastIndexOf("; ", i - 1), text.lastIndexOf(", then", i - 1)) + 1;
  const ends = [text.indexOf("\n", i), text.indexOf(". ", i), text.indexOf("; ", i), text.indexOf(", then", i + 1)].filter((x) => x >= 0);
  return text.slice(a, ends.length ? Math.min(...ends) : text.length);
};
const stampFor = (text: string, i: number) => {
  const line = text.slice(text.lastIndexOf("\n", i - 1) + 1, i);
  return line.match(STAMP)?.[1] ?? null;
};
const monthNo = (w: string) => (/^\d+$/.test(w) ? Number(w) : wordsToNumber(w));
const N = `(\\d+|${Object.keys(UNITS).join("|")})`;

/**
 * The fee rows, the term and the notice a call states, by rules alone. Conservative: a figure is a
 * fee only when it was said as money and is at least $500; anything it can't place is left out, so
 * the member sees "to confirm" instead of a guess. Each row carries the call's timestamp when the
 * line has one.
 */
export function moneyFromCall(text: string): Money {
  const rows: MoneyRow[] = [];
  let n = 0;
  const src = (i: number) => {
    const s = stampFor(text, i);
    return s ? `call ${s}` : "call";
  };
  let lastMonthly: MoneyRow | null = null;
  for (const x of numbersIn(text)) {
    if (!x.money || x.value < 500 || x.value > 10_000_000) continue;
    const sent = sentenceAt(text, x.index).toLowerCase();
    // The clause the figure sits in decides what it is: the lines around it are other fees.
    const near = sent;
    // What the client makes or wants (revenue, bookings, ARR, pipeline) is not a fee.
    if (/\b(revenue|bookings|arr|pipeline|quota|run rate|raised|funding|valuation|deal size|budget of)\b/.test(sent) && !/\b(fee|retainer|deposit|kickoff|invoice)\b/.test(sent)) continue;
    const after = text.slice(x.end, x.end + 40).toLowerCase();
    const id = `r${++n}`;
    const optional = /\b(optional|add[- ]?on|if you want|could add|can add)\b/.test(near);
    if (/\b(deposit|diagnostic|up ?front|to start|at signing)\b/.test(near) && !/\ba month\b|per month|monthly/.test(after)) {
      rows.push({ id, label: /diagnostic/.test(near) ? "Diagnostic" : "Deposit", amount: x.value, cadence: "one-time", ...(/\bcredit/.test(sent) || /\bcredit/.test(near) ? { credit: true } : {}), source: src(x.index) });
      continue;
    }
    if (/\b(kick ?off|one[- ]time|once|set ?up|workshop|onboarding fee|flat)\b/.test(near) && !/\ba month\b|per month|monthly/.test(after)) {
      rows.push({ id, label: /kick ?off/.test(near) ? "Kickoff" : /workshop/.test(near) ? "Workshop" : /set ?up/.test(near) ? "Setup" : "One-time fee", amount: x.value, cadence: "one-time", ...(optional ? { optional: true, defaultOn: false } : {}), source: src(x.index) });
      continue;
    }
    if (!/\ba month\b|per month|monthly|\/\s?mo|each month|retainer/.test(near)) continue;
    const row: MoneyRow = { id, label: optional ? "Add-on" : "Monthly retainer", amount: x.value, cadence: "monthly", ...(optional ? { optional: true, defaultOn: false } : {}), source: src(x.index) };
    const span = near.match(new RegExp(`months?\\s+${N}\\s+(?:to|through|-)\\s+${N}`)) ?? near.match(new RegExp(`first\\s+${N}\\s+months`));
    const from = near.match(new RegExp(`(?:from|starting|after|in)\\s+month\\s+${N}`));
    if (span && span[2]) (row.fromMonth = monthNo(span[1]) ?? 1), (row.toMonth = monthNo(span[2]) ?? undefined);
    else if (span) row.toMonth = monthNo(span[1]) ?? undefined;
    else if (from) row.fromMonth = (monthNo(from[1]) ?? 1) + (/after\s+month/.test(from[0]) ? 1 : 0);
    else if (!optional && lastMonthly && /\b(then|drops?|steps? down|after that|goes to)\b/.test(near)) row.fromMonth = (lastMonthly.toMonth ?? 0) + 1 || undefined;
    if (row.fromMonth === 1) delete row.fromMonth;
    // A step-down closes the row before it.
    if (!optional && lastMonthly && row.fromMonth && row.fromMonth > 1 && !lastMonthly.toMonth) lastMonthly.toMonth = row.fromMonth - 1;
    if (!optional && !rows.some((r) => r.cadence === "monthly" && !r.optional && r.amount === row.amount && r.fromMonth === row.fromMonth)) lastMonthly = row;
    else if (!optional) continue;
    rows.push(row);
  }
  const t = text.toLowerCase();
  const term = t.match(new RegExp(`\\b${N}[\\s-]+months?\\b(?=[^.\\n]{0,40}\\b(?:term|to start|initial|minimum|engagement|commit))`)) ?? t.match(new RegExp(`\\b(?:for|term of|initial term of|minimum of)\\s+${N}[\\s-]+months?\\b`));
  const notice = t.match(new RegExp(`\\b(\\d+|thirty|sixty|ninety|fifteen)\\s+days'?\\s+(?:written\\s+)?notice`));
  const termMonths = term ? monthNo(term[1]) : null;
  if (!rows.some((r) => termMonths && (r.fromMonth ?? 1) > termMonths)) for (const r of rows) if (r.toMonth && termMonths && r.toMonth >= termMonths) delete r.toMonth;
  return { rows, termMonths: termMonths && termMonths > 0 ? termMonths : null, noticeDays: notice ? monthNo(notice[1]) : null };
}
