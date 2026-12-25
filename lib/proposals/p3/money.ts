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
/** The full economics, one line each, as the client reads them before accepting. */
export function scheduleLines(m: Money, pick: MoneyPick = defaultPick(m)): string[] {
  const t = totals(m, pick);
  const out: string[] = [];
  const whole = t.periods.length === 1 && t.periods[0].from === 1 && (!t.termMonths || t.periods[0].to === t.termMonths);
  for (const p of t.periods) out.push(whole ? `${money$(p.amount)} a month` : `${monthsWords(p)}: ${money$(p.amount)} a month`);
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
    return [{ id: id(r.id, "r"), label, amount, cadence, ...(from && from > 1 ? { fromMonth: from } : {}), ...(to && (!termMonths || to < termMonths) && to >= (from ?? 1) ? { toMonth: to } : {}), ...(r.optional === true ? { optional: true, defaultOn: r.defaultOn === true } : {}), ...(r.credit === true ? { credit: true } : {}), source, ...(option ? { option } : {}), ...(qty && qty > 1 ? { qty } : {}), ...(d ? { discount: d } : {}), ...(section ? { section } : {}) }];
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
const SCALE: Record<string, number> = { thousand: 1000, grand: 1000, k: 1000, million: 1_000_000, billion: 1_000_000_000 };

interface Token {
  w: string;
  index: number;
  end: number;
}
/** Is there only a space or a hyphen between two words? */
const joined = (text: string, a: Token, b: Token | undefined) => !!b && /^(?:\s+|\s?-\s?)$/.test(text.slice(a.end, b.index));

/**
 * One number read from the words at `i`, as English builds it: "eighteen thousand five hundred", "two
 * and a half", "a hundred and fifty", "eight K". It stops where the words can't be one number, so
 * "eighteen five" is 18 and then 5, never 23.
 */
function spokenAt(text: string, ts: Token[], i: number): { value: number; next: number } | null {
  let at = i;
  const word = (k: number) => (k === i || joined(text, ts[k - 1], ts[k]) ? ts[k]?.w : undefined);
  /** 1 to 999, or a count of hundreds ("forty-five hundred"). */
  const small = (): number | null => {
    const w = word(at);
    if (w === undefined) return null;
    let v: number;
    if (w in TENS) {
      v = TENS[w];
      at++;
      const u = word(at);
      if (u !== undefined && UNITS[u] >= 1 && UNITS[u] <= 9) (v += UNITS[u]), at++;
    } else if (w in UNITS) (v = UNITS[w]), at++;
    else if (w === "a" && /^(hundred|thousand|million|billion|grand)$/.test(word(at + 1) ?? "")) (v = 1), at++;
    else return null;
    if (word(at) === "hundred" && v > 0) {
      v *= 100;
      at++;
      let k = at;
      if (word(k) === "and") k++;
      const t = word(k);
      if (t !== undefined && (t in TENS || UNITS[t] >= 1)) {
        at = k + 1;
        let r = TENS[t] ?? UNITS[t];
        const u = word(at);
        if (t in TENS && u !== undefined && UNITS[u] >= 1 && UNITS[u] <= 9) (r += UNITS[u]), at++;
        v += r;
      }
    }
    return v;
  };
  /** "and a half", "and a quarter". */
  const part = (): number => {
    if (word(at) !== "and" || word(at + 1) !== "a") return 0;
    const f = word(at + 2) === "half" ? 0.5 : word(at + 2) === "quarter" ? 0.25 : 0;
    if (f) at += 3;
    return f;
  };
  if (word(at) === "half" && word(at + 1) === "a" && SCALE[word(at + 2) ?? ""]) return { value: SCALE[ts[at + 2].w] / 2, next: at + 3 };
  if (word(at) === "a" && word(at + 1) === "quarter" && SCALE[word(at + 2) ?? ""] >= 1_000_000) return { value: SCALE[ts[at + 2].w] / 4, next: at + 3 };
  let v = small();
  if (v === null) return null;
  v += part();
  let total = 0;
  let below = Infinity;
  for (;;) {
    const sc = SCALE[word(at) ?? ""];
    if (!sc || sc >= below || v === 0) {
      total += v;
      break;
    }
    at++;
    total += v * sc + part() * sc;
    below = sc;
    // "eighteen thousand five hundred", "a thousand and fifty": what follows must be smaller.
    const back = at;
    if (word(at) === "and") at++;
    const r = small();
    if (r === null || r >= sc) {
      at = back;
      break;
    }
    v = r;
  }
  return { value: total, next: at };
}
const tokensOf = (text: string): Token[] => [...text.matchAll(/[A-Za-z]+/g)].map((m) => ({ w: m[0].toLowerCase(), index: m.index, end: m.index + m[0].length }));

/** "eighteen thousand five hundred" -> 18500, "two and a half" -> 2.5, "eight grand" -> 8000. Null when the words are no number, or more than one ("eighteen five"). */
export function wordsToNumber(raw: string): number | null {
  const t = raw.trim();
  const ts = tokensOf(t);
  if (!ts.length || /[^A-Za-z\s-]/.test(t)) return null;
  const r = spokenAt(t, ts, 0);
  return r && r.next === ts.length ? r.value : null;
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
const DIGITS = /(\$\s?)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s?(k|m|mm|bn|hundred|thousand|million|billion|grand)?\b(\s?%| percent)?/gi;
const MONEY_AFTER = /^\s*(?:dollars?|bucks|usd|a month|per month|\/\s?mo|monthly|each month|a year|retainer|deposit|fee)\b/i;
const scale = (u: string | undefined) => (!u ? 1 : /^hundred$/i.test(u) ? 100 : /^(k|thousand|grand)$/i.test(u) ? 1000 : /^(m|mm|million)$/i.test(u) ? 1_000_000 : /^(bn|billion)$/i.test(u) ? 1_000_000_000 : 1);

/** Every number in a text, in digits or in words, with where it is and whether it was said as money. */
export function numbersIn(text: string): Said[] {
  const out: Said[] = [];
  for (const m of text.matchAll(DIGITS)) {
    const v = Number(`${m[2].replace(/,/g, "")}${m[3] ?? ""}`) * scale(m[4]);
    if (!Number.isFinite(v)) continue;
    const end = m.index + m[0].trimEnd().length;
    out.push({ value: v, index: m.index, end, money: !!m[1] || /^(k|grand)$/i.test(m[4] ?? "") || MONEY_AFTER.test(text.slice(end, end + 24)), ...(m[5] || /^\s?percent\b/i.test(text.slice(end)) ? { pct: true } : {}) });
  }
  const ts = tokensOf(text);
  for (let i = 0; i < ts.length; ) {
    const r = ts[i].w === "zero" ? null : spokenAt(text, ts, i);
    if (!r) {
      i++;
      continue;
    }
    const end = ts[r.next - 1].end;
    // "12 hundred" and "8 thousand" were read with their digits.
    if (!/\d\s?$/.test(text.slice(Math.max(0, ts[i].index - 2), ts[i].index))) out.push({ value: r.value, index: ts[i].index, end, money: /(?:grand|\bk)$/i.test(text.slice(ts[i].index, end)) || MONEY_AFTER.test(text.slice(end, end + 24)), ...(/^\s*(?:percent|%)/i.test(text.slice(end, end + 10)) ? { pct: true } : {}) });
    i = r.next;
  }
  return out.sort((a, b) => a.index - b.index);
}
/** The distinct values said in a text: its numbers, and the amounts its spoken prices mean ("twelve a month" is 12 and 12,000). A line's own timestamp is not one. */
export const figuresIn = (text: string): number[] => [...new Set([...numbersIn(unstamped(text)).map((x) => x.value), ...pricesIn(text).flatMap((x) => (x.upTo ? [x.amount, x.upTo] : [x.amount]))])];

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

const STAMP = /^[ \t]*[[(]?(\d{1,2}:\d{2}(?::\d{2})?)(?:[.,]\d+)?[\])]?/;
/** A text with each line's leading timestamp blanked, every other character where it was. */
export const unstamped = (text: string): string => text.replace(new RegExp(STAMP.source, "gm"), (x) => " ".repeat(x.length));
const monthNo = (w: string) => (/^\d+$/.test(w) ? Number(w) : wordsToNumber(w));
const N = `(\\d+|${Object.keys(UNITS).join("|")})`;

export type SaidCadence = Cadence | "weekly" | "daily" | "hourly";
export type Stance = "offered" | "asked" | "budget" | "agreed" | "refused";
/** One price said on the call: how much, by whom, and where it stood when the call ended. */
export interface SaidPrice {
  amount: number;
  /** The top of a range ("between ten and twelve"): never a price on its own. */
  upTo?: number;
  /** How often, when the call made it clear. */
  cadence: SaidCadence | null;
  /** The speaker's name as the call has it, or "". */
  who: string;
  /** The member sells; the client buys. */
  side: "member" | "client" | "unknown";
  /** offered: put forward by the seller. asked: the client's counter. budget: what the client can spend. agreed: the other side said yes. refused: turned down. */
  stance: Stance;
  /** The sentence it was said in, for the member alone. */
  quote: string;
  /** The line's timestamp, when it had one. */
  at?: string;
}
export interface CallMoney extends Money {
  said: SaidPrice[];
}

/* Who is speaking. */

export interface Turn {
  who: string;
  /** Where the words start in the text. */
  index: number;
  text: string;
  at: string | null;
}
const NOT_A_NAME = /^(?:note|notes|next|next steps?|goal|goals|deliverable|action items?|fee|fees|price|pricing|budget|retainer|term|terms|scope|start|deposit|setup|kickoff|add[- ]?ons?|options?|timeline|investment|rate|rates|cost|total|summary|problem|signer|who|client|company|date|time|title|subject|re|also|ps|monthly|optional|phase \d+|month \d+|day \d+|http|https)$/i;
const NAMED = /^[ \t]*(?:[-*>][ \t]+)?((?:[A-Z][\w.'’-]*|\d+)(?:[ \t]+(?:[A-Z(][\w.'’)-]*|\d+|de|van|von|da|del|la)){0,4})[ \t]*(?:[[(]?\d{1,2}:\d{2}(?::\d{2})?[\])]?)?[ \t]*:[ \t]+(?=\S)/;
const VOICE = /^[ \t]*<v(?:\.[^ >]+)?[ \t]+([^>]+)>/;
/** A name on a line of its own above its words, with a time beside it ("Rachel Lind  00:12"). */
const NAME_LINE = /^[ \t]*((?:[A-Z][\w.'’-]*)(?:[ \t]+[A-Z][\w.'’-]*){0,3})[ \t]*(?:[[(]?\d{1,2}:\d{2}(?::\d{2})?(?:[ \t]?[AP]M)?[\])]?)[ \t]*$/;

/** The call as turns. A line with no name goes on from the line before; with no names at all, each line is its own. */
export function turnsOf(raw: string): Turn[] {
  const out: Turn[] = [];
  let who = "";
  let at: string | null = null;
  let i = 0;
  for (const line of raw.split("\n")) {
    const start = i;
    i += line.length + 1;
    if (!line.trim() || /-->/.test(line) || /^WEBVTT/.test(line)) {
      at = line.match(/^\s*(\d{1,2}:\d{2}(?::\d{2})?)/)?.[1] ?? at;
      continue;
    }
    const nl = line.match(NAME_LINE);
    if (nl && !NOT_A_NAME.test(nl[1])) {
      who = nl[1].trim();
      at = line.match(/(\d{1,2}:\d{2}(?::\d{2})?)/)?.[1] ?? null;
      continue;
    }
    const st = line.match(STAMP);
    let skip = st ? st[0].length : 0;
    if (st) at = st[1];
    const rest = line.slice(skip);
    const v = rest.match(VOICE);
    const n = v ?? rest.match(NAMED);
    const named = !!n && !NOT_A_NAME.test(n[1].trim());
    if (named) (who = n![1].trim()), (skip += n![0].length);
    const t = line.slice(skip);
    const last = out[out.length - 1];
    // The same person going on, on a new line: one turn, so an answer is read against all of it.
    if (!named && last && who && last.who === who && !st) last.text = raw.slice(last.index, start + line.length);
    else out.push({ who, index: start + skip, text: t, at: st || who ? at : null });
    if (!who) at = null;
  }
  return out;
}
const low = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'");
/** Is this speaker the member? "Jordan", "Jordan R." and "Me" are Jordan Reyes; "Jordan Bell" is not. */
export function isMe(who: string, me: string): boolean {
  const w = low(who).replace(/\(.*\)/g, "").replace(/[^a-z' ]+/g, " ").trim().split(/\s+/).filter(Boolean);
  const m = low(me).replace(/[^a-z' ]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (w.join(" ") === "me" || w.join(" ") === "myself") return true;
  if (!w.length || !m.length || w[0] !== m[0]) return false;
  return w.length === 1 || m.length === 1 || m[m.length - 1].startsWith(w[w.length - 1]);
}
const SELLS = /\b(?:(?:i|we)(?:'d| would| usually| normally| typically)* (?:charge|bill|invoice)|my (?:fees?|rates?|retainer|price|clients|standard|usual)|our (?:fees?|rates?|retainer) (?:is|are|would|starts)|i(?:'d| would| could| can) (?:be (?:at|in|around|there)|do (?:it|this|that) for|start with you|come in)|the retainer (?:is|would be)|when i (?:ran|led|built)|i've (?:run|led|done) this)\b/g;
const BUYS = /\b(?:our budget|we(?:'ve| have) budgeted|what (?:do|would) you charge|how much (?:would|do|does|is|are)|what(?:'s| is| are| would) (?:your|the|it|that) (?:fees?|rates?|price|pricing|cost)|your (?:fees?|rates?|retainer|price|pricing)|could you do|would you (?:do|take)|too (?:much|high|expensive|steep)|we (?:need|hired|are looking|'re looking)|our (?:ceo|board|cfo|reps|founder))\b/g;

/** Whose side each speaker is on. The member's name decides; without it, only a call where one speaker plainly sells. */
function sidesOf(turns: Turn[], me: string | undefined): Map<string, SaidPrice["side"]> {
  const names = [...new Set(turns.map((t) => t.who))].filter(Boolean);
  const out = new Map<string, SaidPrice["side"]>(names.map((n) => [n, "unknown"]));
  let mine = names.filter((n) => (me && isMe(n, me)) || /^me$/i.test(n));
  if (!mine.length) {
    const score = names.map((n) => {
      const t = low(turns.filter((x) => x.who === n).map((x) => x.text).join("\n"));
      return { n, v: (t.match(SELLS)?.length ?? 0) - (t.match(BUYS)?.length ?? 0) };
    });
    const best = [...score].sort((a, b) => b.v - a.v);
    if (names.length > 1 && best[0].v > 0 && best[0].v > (best[1]?.v ?? 0)) mine = [best[0].n];
    // One plainly buys and only one other person is there.
    else if (names.length === 2 && best[1].v < 0 && best[0].v >= 0) mine = [best[0].n];
  }
  // The member is named and isn't here: whoever talks alone is the other side.
  if (!mine.length && me && names.length === 1 && /^[A-Z][a-z]/.test(names[0]) && !/^(?:speaker|unknown|host|guest)\b/i.test(names[0])) out.set(names[0], "client");
  if (mine.length) for (const n of names) out.set(n, mine.includes(n) ? "member" : "client");
  return out;
}

/* Which numbers are prices. */

const CADENCE: [RegExp, SaidCadence][] = [
  [/^\W*(?:dollars?|bucks|usd)?\s*(?:(?:a|per|each|every|the)\s+(?:month|mo)\b|\/\s?mo(?:nth)?\b|monthly\b|p\.?m\.?(?=\W|$)(?!\s+on\b))/, "monthly"],
  [/^\W*(?:dollars?|bucks|usd)?\s*(?:(?:a|per|each|every)\s+quarter\b|\/\s?q(?:uarter|tr)?\b|quarterly\b)/, "quarterly"],
  [/^\W*(?:dollars?|bucks|usd)?\s*(?:(?:a|per|each|every)\s+year\b|\/\s?(?:yr|year)\b|annually\b|yearly\b|per annum\b)/, "annually"],
  [/^\W*(?:dollars?|bucks|usd)?\s*(?:(?:an|per|each|every)\s+hour\b|\/\s?h(?:ou)?r\b|hourly\b)/, "hourly"],
  [/^\W*(?:dollars?|bucks|usd)?\s*(?:(?:a|per|each|every)\s+day\b|\/\s?day\b|daily\b)/, "daily"],
  [/^\W*(?:dollars?|bucks|usd)?\s*(?:(?:a|per|each|every)\s+week\b|\/\s?w(?:ee)?k\b|weekly\b)/, "weekly"],
];
/** Words that make the talk about money the client pays. */
const FEE = /\b(?:fees?|retainers?|pric(?:e|es|ed|ing)|rates?|costs?|charg(?:e|es|ing|ed)|budget(?:ed)?|invoices?|bill(?:ed|ing)?|quot(?:e|ed|ing)|pay(?:ing|s)?|paid|dollars?|bucks|investment|money|afford|how much|spend(?:ing)?|expensive|cheaper|ballpark|commercials|the numbers?|come in at|come down|deposit|discount)\b/;
/** What the client makes or wants is never a fee. */
const REVENUE = /\b(?:revenues?|bookings|arr|mrr|nrr|pipeline|quota|run[- ]rate|raised|funding|valuation|deal sizes?|acvs?|(?:in|of) sales|sales (?:are|is|were|of|at)|turnover|ebitda|profit|margin|burn|target)\b/;
const COUNTED = /\b(?:how many|meetings?|demos?|calls|deals?|hires|new hires?|leads?|opportunit(?:y|ies)|opps?|tickets?|accounts?|customers?|logos?|reps?|people|heads?|headcount|candidates?|interviews?|emails?|posts?|articles?|events?|visits?|users?|sign-?ups?|units?|orders?|appointments?|sqls?|mqls?|proposals?|pilots|trials|renewals?|features?|releases?|bugs?|webinars?|new ones|patients?|shipments?|loads?|seats?)\b/;
/** What may follow a bare number that is a price: a pause, or a word that goes on about the price, never a thing being counted. */
const AFTER_BARE = /^\s*(?:$|[,.;:!?)"”\n–—-]|(?:for|as|all in|all-in|flat|total|to|on|if|and|or|but|with|plus|then|from|starting|until|through|works?|is|isn't|was|would|sounds|feels|seems|max|maximum|tops|at|because|since|instead|right|too|even|given|when|so|that|it|once|one[- ]time|up ?front|setup|set-up|kick ?off|diagnostic|workshop|onboarding|we|i|you|then|maybe|probably|doesn't|won't|okay|ok|fee|fees|retainer|deposit|total|minimum|not|just|now|today)\b)/;
/** Price words standing right before a bare number. */
const LEADS_PRICE = /(?:\b(?:budget|fee|retainer|price|pricing|rate|cost|number|investment|deposit|setup|kick ?off|total)(?:'s| is| was| would be| will be| comes to| around| about| of| at|:)*(?: (?:around|about|roughly|like|probably|maybe|only|just|more like|closer to|at|up to))*|\b(?:charge|pay|bill|quote|offer|spend|afford|do (?:it|this|that) (?:for|at)|come (?:in|down|up) (?:at|to)|go (?:to|up to|down to|as high as|as low as|with|for)|meet (?:you|me|us) at|settle (?:on|at)|agree (?:on|to)|get (?:it |you |this |that )?(?:down )?to|be (?:at|around|about|looking at)|call it|make it|let's (?:do|say|go with)|(?:i|we)(?:'d| would| could| can| will|'ll) (?:only |maybe |probably )?(?:do|pay|offer|manage|accept|take|live with|stretch to|go to|go up to|go down to|come down to|get to)|(?:i'm|we're|we are|i am) at|need to be at|(?:can't|cannot|couldn't|won't|wouldn't|not going to|no way (?:i|we)(?: can|'ll| could)?|no way (?:i'm|we're) (?:doing|paying)) ?(?:do|go|pay|accept|take|spend|approve)?|(?:could|can|would) (?:you|we) (?:do|take|accept|live with|go|stretch to|manage)|what about|how about|hoping for|thinking(?: more like| around| about| of)?|closer to|more like|(?:drops?|steps?(?: down| up)?|goes(?: down| up)?|falls|moves|comes down) to|happy (?:with|at)|good (?:with|at)|have|got|between|at|max(?:es)? out at|cap(?:ped)? at)(?: (?:around|about|roughly|like|probably|maybe|only|just))*)\s*$/;

interface Mention {
  index: number;
  end: number;
  amount: number;
  upTo?: number;
  cadence: SaidCadence | null;
  turn: number;
  /** The sentence it is in, and whether that sentence asks. */
  sent: string;
  asks: boolean;
  /** The words of this price alone: up to the price before it, and to the next. */
  before: string;
  after: string;
  tail: string;
  last: boolean;
  stance: Stance;
  /** Not firm: hedged on a condition, a range, a usual price. A row only once agreed. */
  soft: boolean;
  /** "Ten works if it's two days". */
  cond?: boolean;
  echo: boolean;
  /** The turn whose words settled it: its own, or the answer's. */
  set?: number;
  /** The turn that owned up to a price the other side put as a question ("So you're at fifteen?" "Correct."). */
  by?: number;
}
interface Sentence {
  index: number;
  text: string;
  asks: boolean;
}
function sentencesIn(t: string): Sentence[] {
  const out: Sentence[] = [];
  let from = 0;
  for (const m of t.matchAll(/[.!?;]+(?=\s|$)|\n+|(?:,|\s-)\s*(?=then\b)/g)) {
    const text = t.slice(from, m.index);
    if (text.trim()) out.push({ index: from, text, asks: m[0].includes("?") });
    from = m.index + m[0].length;
  }
  if (t.slice(from).trim()) out.push({ index: from, text: t.slice(from), asks: false });
  return out;
}
interface Raw {
  index: number;
  end: number;
  /** The amount when it is already whole money, else the bare figure said ("twelve", "eighteen five" as 18.5). */
  value: number;
  bare: boolean;
  /** "one fifty" by the hour or the day: 150. */
  small?: number;
  upTo?: number;
  sure: boolean;
}
/** The numbers of a sentence as a price would say them: "eighteen five" is one figure, "twelve five hundred" is 12,500. */
function figuresOf(s: string): Raw[] {
  const xs = numbersIn(s).filter((x) => !x.pct && !(x.index > 0 && /[A-Za-z\d.:/#-]/.test(s[x.index - 1]) && /\d/.test(s[x.index])) && !/^(?:st|nd|rd|th|x)\b|^:\d/i.test(s.slice(x.end)));
  const out: Raw[] = [];
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const spoken = !/\d/.test(s.slice(x.index, x.end));
    const y = xs[i + 1];
    const gap = y ? s.slice(x.end, y.index) : "";
    const whole = (r: (typeof xs)[number]) => r.value >= 500 || /\$|\b(?:dollars?|bucks|hundred|thousand|grand|k)\b|\dk\b/i.test(s.slice(r.index, r.end));
    const money = x.money && (/^\$/.test(s.slice(x.index)) || /(?:k|grand)$/i.test(s.slice(x.index, x.end)) || /^\s*(?:dollars?|bucks|usd)\b/i.test(s.slice(x.end)));
    if (y && spoken && /^(?:\s+|-)$/.test(gap) && !/\d/.test(s.slice(y.index, y.end)) && x.value >= 1 && x.value < 100 && Number.isInteger(x.value)) {
      i++;
      if (y.value >= 1 && y.value <= 9 && Number.isInteger(y.value)) out.push({ index: x.index, end: y.end, value: x.value + y.value / 10, bare: true, sure: false });
      else if (y.value % 100 === 0 && y.value >= 100 && y.value < 1000) out.push({ index: x.index, end: y.end, value: x.value * 1000 + y.value, bare: false, sure: true });
      else out.push({ index: x.index, end: y.end, value: NaN, bare: true, sure: false, ...(x.value < 10 && y.value >= 10 && y.value < 100 ? { small: x.value * 100 + y.value } : {}) });
      continue;
    }
    // "$12" alone is twelve dollars; "12.5" and "twelve" may be thousands.
    const bare = !whole(x) && x.value < 100;
    out.push({ index: x.index, end: x.end, value: x.value, bare, sure: whole(x) || money });
  }
  // A range is one thing said: "between ten and twelve", "ten to twelve", "10-12k", "eight, maybe nine".
  for (let i = 0; i + 1 < out.length; i++) {
    const [a, b] = [out[i], out[i + 1]];
    const gap = low(s.slice(a.end, b.index));
    const between = /\b(?:between|somewhere from|from)\s*\$?$/.test(low(s.slice(0, a.index)));
    if (!(/^\s*(?:-|–|to|or)\s*\$?$/.test(gap) || /^\s*,?\s*(?:or |to )?(?:maybe|possibly|perhaps|even)\s*\$?$/.test(gap) || (between && /^\s*(?:a month\s+)?and\s*\$?$/.test(gap)))) continue;
    let av = a.value;
    if (!b.bare && a.bare && b.value >= 1000 && av < 1000) av *= 1000;
    if (!(b.value > av)) continue;
    out.splice(i, 2, { index: a.index, end: b.end, value: av, upTo: b.value, bare: a.bare && b.bare, sure: a.sure || b.sure });
  }
  return out;
}

const PRICED = /\b(?:deposit|diagnostic|up ?front|at signing|kick ?off|one[- ]time|once|set ?up|workshop|onboarding|flat|add[- ]?on|optional|retainer)\b/;
/** Someone else's price, or an old one: never this deal's. */
const ELSEWHERE = [
  /\b(?:last|previous|prior|former|old|other|another|different|first)\s+(?:\w+\s+)?(?:place|company|clients?|jobs?|gigs?|engagements?|firms?|vendors?|agency|agencies|consultants?|consultancy|guys?|person|people|one|cro|cfo|cmo|coo|providers?|shops?|teams?|startup|candidates?|quotes?|proposals?|bids?|fractionals?|freelancers?|advisors?)\b/,
  /\b(?:they|he|she|the agency|the vendor|the firm|the consultants?|the recruiter|somebody|someone|others|a friend|competitors?|most (?:people|firms|fractionals|folks|companies)|an? (?:agency|firm|consultant|consultancy|competitor|vendor|recruiter|friend))\b(?!'ll| will| would)/,
  /\b(?:used to|(?:we|you)(?:'re| are| were|'ve been| have been) (?:paying|spending|burning|losing)|(?<!\b(?:could|can|would|should|will|might) )we (?:paid|pay|spent|spend|burn|lose)|\bpays\b|i (?:charged|billed|was charging|was billing|did|was|made|got|earned)|we (?:did|charged|billed|were|made|got|had)|paid (?:them|him|her)|(?:got|had|have|been|was|were) (?:a )?quoted?|quoted us|market rate|going rate|average|full[- ]time|salary|salaries|base (?:pay|salary)|, base|ote|fully loaded|a hire|per head|each rep|per rep|per seat|recruiter|ads?|ad spend|software|licen[cs]es?|tools?|rent|payroll)\b/,
];
const THIRD_PARTY = /\b(?:charges|quoted|bids?|wants|wanted|asked for|came in at|is asking|are asking|were asking)\b/;
const OWN = /\b(?:my|our) (?:firm|company|practice|team|partner)\b|\bi\b|\bwe\b/;
const USUAL = /\b(?:usually|normally|typically|ordinarily|generally|would normally|list price|rack rate|full price)\b/;
const REFUSES_IT = /\b(?:no way|can't|cannot|can not|couldn't|could not|won't|will not|wouldn't|would not|not going to|never|not able to|unable to|don't (?:have|want|think)|not (?:doing|paying))\b/;
const FLOOR = /\b(?:below|under|less than|lower than|beneath)\s*(?:about |around )?\$?$/;
const CEILING = /\b(?:above|over|more than|past|beyond|higher than|exceed)\s*(?:about |around )?\$?$/;
const COMPARED = /\b(?:not|isn't|wasn't|never|rather than|instead of|versus|vs|compared (?:to|with)|as opposed to|worth|(?:sav(?:e|es|ing)|cost(?:ing|s)?|los(?:e|es|ing)|mak(?:e|es|ing)) (?:you|them)|sav(?:e|es|ing))\s*(?:about |around )?\$?$/;
const TURNED_DOWN = /^\W*(?:(?:a|per|each) (?:month|quarter|year)|monthly)?\W*(?:(?:is|was|would be|feels|seems|sounds|that's|it's|would)\s+)?(?:just |still |way |a bit |a little |pretty |really |definitely |probably )*(?:too (?:much|high|rich|steep|expensive|low|little)|steep|high|a lot|out of|over (?:our )?budget|more than (?:we|i)\b|a stretch|not going to|isn't going to|doesn't work|won't work|not possible|impossible|won't fly|off the table)/;
/** "Ten a month won't get you a CRO": a price waved away, not offered. */
const WAVED = /^\W*(?:(?:a|per|each) (?:month|quarter|year)|monthly)?\W*(?:won't|wouldn't|doesn't|isn't|is not|can't|will not|would not|does not|never|gets you (?:a junior|nothing|nobody))\b/;
/** Costs beside the fee: travel, an extra. */
const BESIDE = /\b(?:on top|extra|additional|another|travel|expenses|per diem|reimburs\w+)\b/;
const FITS = /^\W*(?:(?:a|per|each) (?:month|quarter|year)|monthly)?\W*(?:(?:is|sounds|would be|seems|feels|that)\s+)?(?:totally |just |perfectly )*(?:works\b|fine|good|great|perfect|fair|reasonable|doable|okay|ok\b|it is\b|agreed|deal\b)/;
const SAYS_YES = /\b(?:okay|ok|yes|yep|yeah|sure|deal|agreed|fine|perfect|great|done|alright|all right|let's do|let's go with|good with|good at|happy with|happy at|comfortable with|go with|agree to|agreed on|agree on|settle on|settled on|confirm(?:ed)?|sign up for|we'll do|i'll do|i'll take)\b/;
const BUDGET = /\b(?:budget(?:ed)?|set aside|allocated|earmarked|approved|signed off on|we have|we've got|we've only got|can spend|to spend|max|maximum|ceiling|tops|at most|no more than|not more than|up to|capped)\b/;
const COUNTERS = /\b(?:(?:could|can|would|will) (?:you|we|that|it|this)|what about|how about|hop(?:ing|ed) (?:for|to)|thinking|we (?:can|could|would) (?:do|pay|go|stretch|get|offer|manage)|we'd (?:do|pay|go|be|like|want|offer|need)|closer to|more like|meet (?:me|us|you|in the middle)|come down|get (?:it|you|this|that) (?:down )?to|counter|do it for|let's (?:do|say|call|go|make)|make it|want to (?:pay|be)|i (?:can|could) (?:do|pay|offer|go)|i'd (?:do|pay|go))\b/;
const YOU_SAID = /\b(?:you (?:said|mentioned|quoted|told|charge|proposed|offered|were at|put)|your (?:fee|rate|price|retainer|number|proposal|quote)|like you said|as you said|as discussed|we (?:said|discussed|talked about|agreed))\b/;
const YOURS = /\b(?:you(?:'re| are| were|'ve been) (?:paying|spending|burning|losing|at|making|doing)|you (?:pay|paid|spend|spent|lose|burn|make|have|had|said|mentioned|told|need|close|do)|your (?:budget|burn|spend|team|revenue|board|current|range|number))\b/;

/** Every price said, read by rules: whole money, and thousands said short ("twelve a month") only where the talk is plainly about the fee. */
function mentionsIn(turns: Turn[], sides: Map<string, SaidPrice["side"]>): Mention[] {
  const out: Mention[] = [];
  const texts = turns.map((t) => low(t.text));
  const sents = texts.map(sentencesIn);
  for (let k = 0; k < turns.length; k++) {
    for (let q = 0; q < sents[k].length; q++) {
      const s = sents[k][q];
      const figs = figuresOf(s.text);
      const side = sides.get(turns[k].who) ?? "unknown";
      const found: Mention[] = [];
      for (const f of figs) {
        const rest = s.text.slice(f.end, f.end + 400);
        const pre = s.text.slice(Math.max(0, f.index - 400), f.index);
        const cad = CADENCE.find(([re]) => re.test(rest))?.[1] ?? null;
        const rate = cad === "hourly" || cad === "daily";
        // The talk before this sentence, nearest first: the rest of the turn, then the two turns before, then the reply after.
        const near = [sents[k].slice(Math.max(0, q - 2), q).map((x) => x.text).join(" . "), texts[k - 1] ?? "", texts[k - 2] ?? ""];
        const same = `${pre} ${rest}`;
        const closeTo = new RegExp(`^\\W*(?:(?:a|per|each) (?:month|quarter|year)|monthly|annually|quarterly)?\\W*(?:(?:in|of|worth of) )?(?:new |net |annual |monthly |net new |recurring )*${REVENUE.source}`).test(rest) || new RegExp(`${REVENUE.source}\\W+(?:(?:is|are|was|were|of|at|about|around|near|hit|from|to|by|has|have|sat|sits|target|goal|roughly|only|just|still|like|a|the)\\W+)*\\$?$`).test(pre);
        if (closeTo) continue;
        let amount: number;
        let upTo = f.upTo;
        if (!f.bare) {
          amount = f.value;
          // A whole amount needs to be money: a sign, a word for it, or a price's words around it.
          if (!f.sure) continue;
          if (REVENUE.test(same) && !FEE.test(same) && !COUNTERS.test(pre) && !/\b(?:i'd|i would|i could|it's|it is|it would|it'd)\b/.test(pre)) continue;
          const again = out.concat(found).some((x) => x.amount === Math.round(amount)) && AFTER_BARE.test(rest);
          const plain = again || /\$|\b(?:dollars?|bucks|grand)\b|\d\s?k\b|\bk$/.test(s.text.slice(f.index, f.end)) || /^\s*(?:dollars?|bucks|usd)\b/.test(rest);
          if (!plain && !cad && !FEE.test(same) && !LEADS_PRICE.test(pre) && !PRICED.test(same)) continue;
          if (!plain && !AFTER_BARE.test(rest) && !cad) continue;
          if (new RegExp(`^\\W*(?:\\w+\\W+)?${COUNTED.source}`).test(rest) && !plain) continue;
          if (amount < 500 && !rate) continue;
        } else {
          if (f.small && rate) amount = f.small;
          else if (rate) amount = f.value >= 40 ? f.value : NaN;
          else amount = f.value * 1000;
          if (!Number.isFinite(amount) || (!rate && (amount < 2000 || amount > 99_999))) continue;
          if (upTo) upTo *= 1000;
          if (/^\$/.test(s.text.slice(f.index)) && !cad) continue;
          if (!cad && !AFTER_BARE.test(rest)) continue;
          const lead = LEADS_PRICE.test(pre);
          // "And your fee?" "Ten."
          const prior = q === 0 ? sents[k - 1] : undefined;
          const answers = /^\W*(?:(?:it's|that's|about|around|probably|say|just)\s+)*$/.test(pre) && /^\W*$/.test(rest) && !!prior?.length && prior[prior.length - 1].asks && /\b(?:fees?|retainer|rates?|pric(?:e|ing)|charge|cost|budget)\b/.test(prior[prior.length - 1].text);
          // Mid-negotiation, a figure on its own: "Eleven, max.", "No. Twelve five and we start in January."
          const haggling = /^\W*(?:(?:okay|ok|well|so|then|no|yes|fine|maybe|say|about|around|honestly|look)\W+)*$/.test(pre) && out.some((m) => m.turn >= k - 5);
          if (!cad && !lead && !answers && !haggling && !(out.length && (TURNED_DOWN.test(rest) || FITS.test(rest)))) continue;
          // What is being counted? A thing named in the same breath, or asked about just before, is not a fee.
          const feeHere = FEE.test(same);
          if (!feeHere) {
            if (COUNTED.test(same)) continue;
            const told = near.find((x) => FEE.test(x) || COUNTED.test(x)) ?? "";
            if (COUNTED.test(told) && !/\bhow much\b|\b(?:fees?|retainer|pric(?:e|ing)|rates?|charge|budget|cost)\b/.test(told)) continue;
            const talk = FEE.test(near.join(" ")) || out.some((m) => m.turn >= k - 4) || found.length > 0;
            const next = `${sents[k].slice(q + 1, q + 3).map((x) => x.text).join(" . ")} . ${texts[k + 1] ?? ""}`;
            const reply = NO.test(next) || (!!cad && YES.test(next)) || /\b(?:sold|deal|justify|my (?:number|rate))\b/.test(next) || (FEE.test(next) && !COUNTED.test(next)) || (!!cad && YOU_SAID.test(pre) && YES.test(next));
            const offers = !!cad && (/^\W*(?:(?:a|per) month|monthly) (?:gets you|buys you|covers|includes|(?:is|seems|feels|sounds) (?:\w+ )?(?:fair|reasonable|my price|the price|the fee))\b/.test(rest) || /\b(?:i'd|i would|i could|i can|i'm|i am|we're|it'd|it would|it's|it is|that's|that is|that would|we'd|we would|call it|say|be|comes? (?:out )?(?:to|at)|thinking|do (?:it|this|that) for|(?:could|can|would) you do|works out (?:to|at)|(?:days?|week|that|role|engagement|package|scope|version|option \w+|work) (?:is|are)|(?:days?|weeks?|months?|pilot|engagement)\b[^.]{0,30} at|would|does|how does|how about|what about|we're looking at)\s+(?:be |do |say |come in |go |at |around |about |like |probably |looking at |just |it |to )*$/.test(pre));
            if (!talk && !reply && !offers) continue;
            if (/\b(?:clos(?:e|ed|ing)|book(?:ed|ing)?|r[ua]n(?:ning)?|ship(?:ped|ping)?|hir(?:e|ed|ing)|see(?:ing|s)?|gett?(?:ing)?|land(?:ed|ing)?|sign(?:ed|ing)?|los(?:e|t|ing)|churn(?:ed|ing)?|onboard(?:ed|ing)?|interview(?:ed|ing)?|host(?:ed|ing)?|publish(?:ed|ing)?|s[ea]nd?(?:ing|t)?|handl(?:e|ed|ing)|w[io]n(?:ning)?|add(?:ed|ing)?|need(?:ed)?|visit(?:ed|ing)?)\s+(?:about |around |maybe |like |roughly |only )*$/.test(pre)) continue;
          }
          // Without its own "a month", a short number is a price only near one already said.
          if (!cad) {
            const known = out.concat(found).filter((m) => m.cadence !== "hourly" && m.cadence !== "daily");
            const budget = answers || /\b(?:budget|fee|retainer|price|rate|charge|deposit|setup|kick ?off|pay|spend)\b/.test(pre);
            if (!budget && !known.some((m) => amount >= m.amount * 0.4 && amount <= m.amount * 2.5)) continue;
          }
        }
        if (amount > 10_000_000 || /^\W*(?:each|apiece|per (?!month|quarter|year|hour|day|week|annum)\w+)\b/.test(rest)) continue;
        found.push({ index: turns[k].index + s.index + f.index, end: turns[k].index + s.index + f.end, amount: Math.round(amount), ...(upTo ? { upTo: Math.round(upTo) } : {}), cadence: cad, turn: k, sent: s.text, asks: s.asks, before: pre, after: rest, tail: rest, last: false, stance: "offered", soft: !!upTo, echo: false });
      }
      // Each price's own words: the talk between two prices belongs to the first up to a join, then to the next.
      for (let i = 0; i < found.length; i++) {
        const m = found[i];
        const base = turns[k].index + s.index;
        const cut = (from: string) => {
          const c = CADENCE.map(([re]) => from.match(re)?.[0].length ?? 0).reduce((a, b) => Math.max(a, b), 0);
          const j = from.slice(c).search(/,|\s(?:plus|and|with|but|or|then|versus|so)\s/);
          return j < 0 ? from.length : c + j;
        };
        const next = found[i + 1];
        if (next) {
          const mid = s.text.slice(m.end - base, next.index - base);
          const at = cut(mid);
          m.after = m.tail = mid.slice(0, at);
          next.before = mid.slice(at);
        } else {
          m.last = true;
          m.tail = m.after.slice(0, cut(m.after));
        }
      }
      for (const m of found) {
        const own = `${m.before} ${m.tail}`;
        const near1 = m.before.slice(-60);
        // "It was fifteen before, it's twelve now": the old figure is not on the table.
        if (/\b(?:was|were|used to be)\s*(?:at |about |around )?\$?$/.test(near1) && !m.last) continue;
        // Someone else's money, or an old price.
        if (ELSEWHERE.some((re) => re.test(own)) || (THIRD_PARTY.test(own) && !OWN.test(own))) continue;
        if (COMPARED.test(near1)) continue;
        const floor = FLOOR.test(near1);
        const roof = CEILING.test(near1);
        const optional = /\b(?:optional|add[- ]?on|if you want|could add|can add)\b/.test(m.sent);
        if (/\bif\b(?! (?:that|this|it) (?:works|helps|'s))/.test(m.before) && !optional) m.soft = true;
        if (USUAL.test(m.before) || (BESIDE.test(`${m.before} ${m.tail}`) && !optional)) m.soft = true;
        if (/^\W*(?:-?ish\b|or so\b|give or take)/.test(m.tail) || /\b(?:somewhere|maybe|perhaps|possibly|might be|not sure)\b[^,]*$/.test(near1)) m.soft = true;
        // A yes with a condition on it settles nothing.
        m.cond = /^[^,]*\b(?:if|as long as|provided|assuming)\b(?! (?:that|this|it) (?:works|helps|'s ok))/.test(m.tail);
        const before = out.concat(found.slice(0, found.indexOf(m))).filter((x) => x.amount === m.amount && !x.upTo);
        if (REFUSES_IT.test(m.before) && !(side !== "client" && floor)) {
          if (roof && side !== "member") {
            m.stance = "budget";
            // "We can't go above twelve" turns down the fifteen before it.
            for (const x of out) if (x.amount > m.amount && x.stance === "offered" && sides.get(turns[x.turn].who) !== side && !PRICED.test(`${x.before} ${x.tail}`)) x.stance = "refused";
          }
          else if (floor || roof) continue;
          else m.stance = "refused";
        } else if (TURNED_DOWN.test(m.tail)) m.stance = "refused";
        else if (WAVED.test(m.tail)) {
          if (side !== "client") continue;
          m.stance = "refused";
        } else if (floor || (roof && side !== "client")) continue;
        else if (side === "client") {
          // Turning a price down is owning that it was put to them.
          const met = before.find((x) => sides.get(turns[x.turn].who) !== "client" || x.echo || x.stance === "refused");
          if ((YOU_SAID.test(m.before) || /\byou(?:'re| are) (?:at|around|asking)\b/.test(m.before)) && !BUDGET.test(m.before.replace(/your \w+/g, ""))) m.echo = true;
          if (/\b(?:come|go|get|move) down\b.*\bfrom\s*\$?$/.test(m.before)) m.echo = true;
          if (met && !m.asks && (CLEARED.test(m.before) || CLEARED_AFTER.test(m.tail))) m.stance = "agreed";
          else if ((SAYS_YES.test(m.before) || FITS.test(m.tail) || /\bwe can do\b/.test(m.before)) && !m.asks && met) m.stance = "agreed";
          else if (m.echo) m.stance = "offered";
          else if (BUDGET.test(own) || roof) m.stance = "budget";
          else if (COUNTERS.test(own) || SAYS_YES.test(m.before) || FITS.test(m.tail) || LEADS_PRICE.test(m.before)) m.stance = "asked";
          else if (m.asks && m.cadence && !NO.test(sents[k].slice(q + 1, q + 2).map((x) => x.text).join(" "))) m.echo = true;
          else if (NO.test(sents[k].slice(q + 1, q + 2).map((x) => x.text).join(" "))) m.stance = "refused";
          else continue;
        } else if (side === "member") {
          const met = before.find((x) => sides.get(turns[x.turn].who) === "client");
          if (YOURS.test(m.before) || (YOU_SAID.test(m.before) && !/\bwe (?:said|discussed|talked about|agreed)\b/.test(m.before))) continue;
          if (met && !m.asks && (SAYS_YES.test(m.before) || FITS.test(m.tail) || /\bi (?:can|could|will) (?:do|take|accept|make|live|work)|i'll (?:do|take|accept)\b/.test(m.before))) {
            if (m.cond) m.soft = true;
            else m.stance = "agreed";
          }
        } else if (before.length && !m.asks && (CLEARED.test(m.before) || CLEARED_AFTER.test(m.tail) || FITS.test(m.tail) || SAYS_YES.test(m.before))) m.stance = "agreed";
        else if (BUDGET.test(own)) m.stance = "budget";
        else if (YOURS.test(m.before)) continue;
        out.push(m);
        // A yes that names the figure settles the same figure said before it.
        if (m.stance === "agreed" || m.stance === "refused") for (const x of before) if (x.stance !== "refused" || m.stance === "agreed") x.stance = m.stance;
      }
    }
    // "You said twelve a month. That works for us": the yes is in the same breath.
    for (const m of out) if (m.turn === k && m.echo && m.stance === "offered") {
      const next = sents[k].filter((x) => turns[k].index + x.index > m.index).slice(0, 2);
      if (next.some((x) => !x.asks && YES.test(x.text) && !MAYBE.test(x.text.replace(YES, ""))) && !LATER.test(next.map((x) => x.text).join(" . "))) m.stance = "agreed";
    }
    settle(turns, texts, sents, sides, out, k);
  }
  lastWord(out);
  return out;
}
/** Which piece of the deal a price is for, so five thousand for the kickoff and five thousand a month stay two things. */
const pieceOf = (m: Mention): number => PIECE.slice(0, 6).findIndex(([say]) => say.test(`${m.before} ${m.tail}`));
/** The last word on an amount decides: a yes after a no is a yes, and a no after a yes is a no. Naming it again undoes neither, except that the member putting it back opens it. */
function lastWord(ms: Mention[]): void {
  const groups = new Map<string, Mention[]>();
  for (const m of ms)
    if (!m.upTo) {
      const key = `${m.amount}/${pieceOf(m)}`;
      groups.set(key, [...(groups.get(key) ?? []), m]);
    }
  for (const g of groups.values()) {
    let last: Mention | null = null;
    for (const m of [...g].sort((a, b) => (a.set ?? a.turn) - (b.set ?? b.turn) || a.index - b.index)) if (m.stance === "agreed" || m.stance === "refused" || (last?.stance === "refused" && m.stance === "offered" && !m.echo)) last = m;
    if (last && last.stance !== "offered") for (const m of g) m.stance = last.stance;
  }
}
/** "The board approved it, 18,000 it is." */
const CLEARED = /\b(?:approved|cleared|signed off on|came back with|agreed (?:to|on)|changed (?:our|my) minds?|after all)\b/;
const CLEARED_AFTER = /^\W*(?:(?:a|per|each) (?:month|quarter|year)|monthly)?\W*(?:it is\b|(?:is|was|got|has been|'s)?\s*(?:now |all )?(?:approved|cleared|agreed|signed off|confirmed|a go|a yes|okay|ok|fine)\b)/;
/** The member saying the client's figure is theirs too. */
const MATCHES = /\b(?:match(?:es)? (?:my|our|what i)|that's (?:exactly |also |right at |just )?(?:my (?:fee|rate|price|number|retainer|figure)|what i (?:charge|had|ask|would))|(?:the )?same (?:number|figure|amount|as (?:my|mine|what i))|exactly (?:my|what i)|in line with (?:my|what i)|lines up|we're aligned|right (?:at|on) my)\b/;
/** "Correct." to a price put as a question. */
const CONFIRMS = /^\W*(?:(?:yes|yeah|yep|yup|oh|well|sure|that's|it's|it is|that is)\W+)*(?:correct|right|exactly|indeed|spot on|bingo|it|you(?:'ve)? got it|yes|yeah|yep|yup)\b/;

const YES = /\b(?:(?:that|this|it|that one|that number|all of (?:that|it)|both)(?:'ll| will| would| should)? works?|works for (?:us|me)|(?:it's a|you(?:'ve| have) (?:got )?a|we have a) deal|^\W*(?:okay |ok |great |perfect )?(?:deal|agreed|done|sold)\b|let's do (?:it|that|this)|let's go(?: ahead)? with (?:that|it|this)|(?:we|i) (?:can|could|'ll|will) (?:do|live with|work with|take|make) (?:that|it|this)|(?:we|i)(?:'ll| will) (?:do|take) (?:it|that)|sounds (?:good|fair|great|reasonable|right)|(?:that|it)(?:'s| is| seems| feels| sounds) (?:\w+ )?(?:fine|fair|good|great|perfect|reasonable|doable|okay|ok|acceptable)|(?:happy|good|fine|okay|ok|comfortable) with (?:that|it|this)|we're (?:in|good)\b|we accept|i accept|you're hired|consider it done|no (?:problem|objection|issue)s?(?: with (?:that|it))?)\b/;
const MAYBE = /\b(?:not|n't|never|if|once|unless|until|have to|need to|let me|think about|get back|depends|maybe|probably|might|almost|except|but|except|although|though|would be|assuming|provided)\b|n't\b/;
const LATER = /\b(?:check|run (?:it|this|that)|talk|ask|confirm|clear|take (?:it|this|that))\b.{0,30}\b(?:with|by|to|past)\b|\bthink (?:about|on|it over)|\bget back to you\b|\bsign[- ]?off\b|\bapproval\b|\bsleep on\b/;
const NO = /(?<!\bnot )(?<!n't )(?<!\bnever )\b(?:(?:too|bit|little|pretty|really|awfully|very|quite|so) (?:much|high|rich|expensive|steep|pricey)|(?:that|this|it)(?:'s| is) (?:\w+ )?(?:steep|high|a lot|pricey|expensive|a stretch)|(?:can't|cannot|couldn't|won't|can not|not going to|unable to) (?:do|afford|justify|swing|stretch to|manage|approve|pay|accept|make) (?:that|it|this)\b|can't (?:get there|go that high|stretch|afford)|no way|out of (?:our |the )?(?:budget|range|reach|question)|(?:over|above|beyond|outside) (?:our |the |my )?(?:budget|range|what we)|(?:that|this|it) (?:won't|doesn't|wouldn't|isn't going to|can't|is not going to|will not|does not)(?: really| quite)? (?:work|fly|happen|be possible)|hard no|have to pass|not (?:doable|feasible|possible|going to (?:work|fly|happen))|way (?:over|above|beyond)|we(?:'ll| will|'d) pass|hard pass|no chance|(?:more|higher) than (?:we|i|what)|(?:don't|do not) think (?:that|it|this)(?:'s| is|'ll| will)? (?:works?|going to work|work|doable|possible))\b/;
const FILLER = /^(?:\W*(?:um+|uh+|hm+|mm+|mhm|mm-hm+|yeah|yep|okay|ok|right|sure|so|well|oh|ah|got it|i see|interesting|makes sense|cool|thanks|thank you|understood)\b)+\W*$/;
const PIECE: [RegExp, RegExp][] = [
  [/\bkick ?off\b/, /\bkick ?off\b/],
  [/\bdeposit\b|\bup ?front\b/, /\bdeposit\b|\bup ?front\b|\bat signing\b/],
  [/\bdiagnostic\b/, /\bdiagnostic\b/],
  [/\bset ?up\b/, /\bset ?up\b/],
  [/\bworkshops?\b/, /\bworkshops?\b/],
  [/\badd[- ]?on\b/, /\badd[- ]?on\b|\boptional\b/],
  [/\bretainer\b|\bmonthly\b/, /\bretainer\b|\ba month\b|\bmonthly\b|\bper month\b/],
];
/** An answer with no figure in it ("yes, that works", "that's too much") settles the prices the other side just put. */
function settle(turns: Turn[], texts: string[], sents: Sentence[][], sides: Map<string, SaidPrice["side"]>, all: Mention[], k: number): void {
  const mine = sides.get(turns[k].who) ?? "unknown";
  const other = (j: number) => (turns[j].who ? (mine !== "unknown" ? (sides.get(turns[j].who) ?? "unknown") !== mine : turns[j].who !== turns[k].who) : j !== k);
  let j = k - 1;
  while (j >= 0 && (!other(j) || FILLER.test(texts[j]))) {
    // This side already answered with more than a nod: the prices before that are not what is being answered, unless this is a second thought.
    if (!FILLER.test(texts[j]) && turns[k].who) return secondThought(turns, texts, sents, all, k, other);
    j--;
  }
  const block = new Set<number>();
  for (; j >= 0 && (turns[j].who ? other(j) || FILLER.test(texts[j]) : !block.size); j--) block.add(j);
  const open = all.filter((m) => block.has(m.turn) && m.turn < k && m.stance !== "refused" && m.stance !== "agreed");
  if (!open.length) return secondThought(turns, texts, sents, all, k, other);
  // A question answered in one word.
  const askedLast = open.filter((m) => m.asks && !m.upTo);
  const first = sents[k].slice(0, 3);
  for (let i = 0; i < first.length; i++) {
    const s = first[i];
    if (s.asks) continue;
    const hasPrice = all.some((m) => m.turn === k && m.index >= turns[k].index + s.index && m.index < turns[k].index + s.index + s.text.length);
    const named = PIECE.filter(([say]) => say.test(s.text)).map(([, is]) => is);
    const about = (m: Mention) => !named.length || named.some((is) => is.test(`${m.before} ${m.tail}`));
    const clause = hasPrice ? s.text.split(/,|\bbut\b/)[0] : s.text;
    // "So you're at fifteen a month?" "Correct.": the member's own price, said by the client.
    const put = open.filter((m) => m.echo && m.asks);
    if (i === 0 && put.length && mine !== "client" && CONFIRMS.test(clause) && !NO.test(clause)) {
      for (const m of put) (m.echo = false), (m.by = k), (m.set = k);
      return;
    }
    if (NO.test(clause) || (named.length > 0 && /\b(?:skip|drop|leave out|don't need|do not need|without|hold off on|pass on|not the)\b/.test(clause)) || (i === 0 && /^\W*(?:no|nope|absolutely not|no thanks?|no,? sorry|sorry,? no|god no|not a chance)\W*$/.test(clause)) || (i === 0 && askedLast.length && /^\W*(?:no|nope|sorry|unfortunately not)\b/.test(clause))) {
      for (const m of open.filter(about)) (m.stance = "refused"), (m.set = k);
      // "The retainer works. The kickoff is too much": each piece has its own answer.
      if (named.length) continue;
      return;
    }
    const pieceYes = named.length > 0 && /\b(?:works?|(?:is|sounds|looks) (?:totally |all )?(?:fine|good|great|fair|okay|ok|reasonable))\b/.test(clause);
    const matches = mine !== "client" && MATCHES.test(clause) && !/\b(?:not|never|nowhere|below|half)\b|n't\b/.test(clause);
    const yes = YES.test(clause) || pieceYes || matches || (i === 0 && askedLast.length > 0 && /^\W*(?:yes|yep|yeah|absolutely|sure|definitely|of course|it does|it would)\b/.test(clause));
    if (!yes) continue;
    if (MAYBE.test(clause.replace(YES, "")) || /\b(?:not|n't)\b/.test(clause.match(YES)?.[0] ?? "") || LATER.test(first.slice(i).map((x) => x.text).join(" . "))) return;
    // What the yes is about, when it names something else ("that works for the start date").
    if (/\b(?:start date|date|monday|tuesday|wednesday|thursday|friday|january|february|march|april|june|july|august|september|october|november|december|days|schedule|time|term|notice|months)\b/.test(clause) && !FEE.test(clause)) continue;
    let hit = open.filter((m) => about(m) && !m.upTo);
    // Two prices for the same thing were open: the yes doesn't say which.
    const main = hit.filter((m) => !PRICED.test(`${m.before} ${m.tail}`) && !phased(m));
    if (new Set(main.map((m) => m.amount)).size > 1 && main[main.length - 1].turn === main[0].turn && !corrects(main[main.length - 1])) hit = hit.filter((m) => !main.includes(m) || !m.soft);
    for (const m of hit) if (m.stance !== "refused") (m.stance = "agreed"), (m.set = k);
    if (!named.length) return;
  }
}
/** A yes that comes after a no, with nothing new put in between: "Understood." "Okay, fine, we will do it." The price turned down last is the one taken. */
function secondThought(turns: Turn[], texts: string[], sents: Sentence[][], all: Mention[], k: number, other: (j: number) => boolean): void {
  if (!turns[k].who) return;
  const last = all.filter((m) => m.turn < k && !m.upTo && !m.echo).pop();
  if (!last || last.stance !== "refused" || k - (last.set ?? last.turn) > 6 || all.some((m) => m.turn === k)) return;
  // Something else was put since the no: the yes may be to that.
  const since: number[] = [];
  for (let j = (last.set ?? last.turn) + 1; j < k; j++) if (other(j) && !FILLER.test(texts[j])) since.push(j);
  if (since.some((j) => sents[j].some((s) => s.asks) || /\b(?:how about|what if|instead|could|pilot|start with|let's|i'd|i can|we can|option|trial|shorter|fewer|days?|weeks?)\b/.test(texts[j]))) return;
  const first = sents[k].slice(0, 3).filter((s) => !s.asks);
  const said = first.map((s) => s.text).join(" . ");
  const yes = first.some((s) => (YES.test(s.text) || /^\W*(?:\w+\W+){0,5}deal\W*$/.test(s.text)) && !MAYBE.test(s.text.replace(YES, "")));
  if (!yes || NO.test(said) || LATER.test(said) || /\b(?:monday|tuesday|wednesday|thursday|friday|date|call|meeting|agenda)\b/.test(said)) return;
  const at = last.set;
  for (const m of all) if (m.stance === "refused" && !m.upTo && (m === last || (at !== undefined && m.set === at))) (m.stance = "agreed"), (m.set = k);
}
const STEPS = new RegExp(`\\bmonths?\\s+${N}\\s+(?:to|through|-)\\s+${N}|\\bfirst\\s+${N}\\s+months|\\b(?:from|starting|after|in|until|by)\\s+(?:in\\s+)?month\\s+${N}|\\b(?:drops?|steps? (?:down|up)|goes (?:to|down|up)|after that|afterwards?|thereafter|(?<!(?:ok|okay|well|alright|fine|right|so) )then)\\b(?! (?:let's|how|i\\b|we\\b|could|can|would|what))`);
/** What a price is for, when it says ("one day", "option two", "advisory"): a price for another shape of work doesn't replace the first. */
const scopeOf = (m: Mention): string => (m.sent.match(/\b(?:half a|one|two|three|four|five|\d(?:\.\d)?)(?: and a half)?(?= days?\b)|\b(?:option|tier|package|plan) (?:one|two|three|[abc123])\b|\b(?:advisory|lighter|full(?:er)?|smaller|part[- ]time)\b/g) ?? []).join("|");
const phased = (m: Mention) => STEPS.test(m.sent) && STEPS.test(`${m.before} ${m.after}`);
const corrects = (m: Mention) => /\b(?:actually|sorry|make (?:it|that)|let's (?:do|say|call|go)|instead|scratch that|i mean|call it|for (?:this|you|that)(?: one)?,?|but|no,|i'd do|i could do|down to|knock)\b/.test(m.before) || /^\W*(?:(?:a|per) month)?\W*(?:instead|actually|now)\b/.test(m.tail);

/** Every price a call or a note states: how much, who said it, and whether it was offered, asked, agreed or refused. Anything unsure is left out. */
export function pricesIn(text: string, me?: string): SaidPrice[] {
  const turns = turnsOf(text);
  const sides = sidesOf(turns, me);
  return saidFrom(text, turns, sides, mentionsIn(turns, sides));
}
function saidFrom(text: string, turns: Turn[], sides: Map<string, SaidPrice["side"]>, ms: Mention[]): SaidPrice[] {
  return cadenced(ms).filter((m) => !(m.echo && m.stance === "offered")).map((m) => {
    const t = turns[m.turn];
    const i = low(t.text).indexOf(m.sent);
    return { amount: m.amount, ...(m.upTo ? { upTo: m.upTo } : {}), cadence: m.cadence, who: turns[m.by ?? m.turn].who, side: sides.get(turns[m.by ?? m.turn].who) ?? "unknown", stance: m.stance, quote: (i >= 0 ? t.text.slice(i, i + m.sent.length) : m.sent).replace(/\s+/g, " ").trim().slice(0, 240), ...(t.at ? { at: t.at } : {}) };
  });
}
/** What a price is, by its own words. */
function shapeOf(m: Mention): { kind: "deposit" | "once" | "recurring" | "none"; label: string; optional: boolean } {
  const near = `${m.before} ${m.after}`;
  const optional = /\b(?:optional|add[- ]?on|if you want|could add|can add)\b/.test(near);
  const recurs = m.cadence === "monthly" || m.cadence === "quarterly" || m.cadence === "annually";
  if (!recurs && (!m.cadence || m.cadence === "one-time")) {
    if (/\b(?:deposit|diagnostic|up ?front|to start|at signing)\b/.test(near)) return { kind: "deposit", label: /diagnostic/.test(near) ? "Diagnostic" : "Deposit", optional: false };
    if (/\b(?:kick ?off|one[- ]time|once|set ?up|workshop|onboarding fee|flat)\b/.test(near)) return { kind: "once", label: /kick ?off/.test(near) ? "Kickoff" : /workshop/.test(near) ? "Workshop" : /set ?up/.test(near) ? "Setup" : "One-time fee", optional };
    if (/\b(?:a|per|each) month\b|\bmonthly\b|\/\s?mo\b|\bretainer\b/.test(near)) return { kind: "recurring", label: "", optional };
    return { kind: "none", label: "", optional };
  }
  return { kind: recurs ? "recurring" : "none", label: "", optional };
}
/** A price with no "a month" of its own takes it from its own words, or from the price it answers. */
function cadenced(ms: Mention[]): Mention[] {
  let last: SaidCadence | null = null;
  return ms.map((m) => {
    const sh = shapeOf(m);
    const cadence = m.cadence ?? (sh.kind === "deposit" || sh.kind === "once" ? ("one-time" as const) : sh.kind === "recurring" ? ("monthly" as const) : last);
    if (cadence && cadence !== "one-time" && !sh.optional) last = cadence;
    return { ...m, cadence };
  });
}

/**
 * The fee rows, the term and the notice a call states, by rules alone. Conservative: anything it
 * can't place is left out, so the member sees "to confirm" instead of a guess. `me` is the member's
 * name as the call has it: they sell, everyone else buys. Without it the seller is worked out from
 * the talk, or left unknown. The price is the one agreed, else the member's last standing offer. A
 * client's budget or counter, a refused price, an old one and someone else's never make a row; the
 * first three are kept in `said`. Each row carries the call's timestamp when the line has one.
 */
export function moneyFromCall(text: string, me?: { name?: string } | string | null): CallMoney {
  const turns = turnsOf(text);
  const sides = sidesOf(turns, (typeof me === "string" ? me : me?.name)?.trim() || undefined);
  const raw = mentionsIn(turns, sides);
  const ms = cadenced(raw);
  const noNames = !turns.some((t) => t.who);
  const can = ms.filter((m) => !m.upTo && (m.stance === "agreed" || (m.stance === "offered" && !m.soft && !m.echo && sides.get(turns[m.by ?? m.turn].who) !== "client")));
  const src = (m: Mention) => (turns[m.turn].at ? `call ${turns[m.turn].at}` : "call");
  let n = 0;
  const rows: { m: Mention; row: MoneyRow }[] = [];
  // One-time fees: the last figure given for each.
  for (const m of can) {
    const sh = shapeOf(m);
    if (sh.kind !== "deposit" && sh.kind !== "once") continue;
    const was = rows.findIndex((r) => r.row.label === sh.label && !!r.row.optional === sh.optional);
    if (was >= 0 && rows[was].m.stance === "agreed" && m.stance !== "agreed") continue;
    if (was >= 0 && (rows[was].row.amount === m.amount || sh.label !== "One-time fee")) rows.splice(was, 1);
    rows.push({ m, row: { id: "", label: sh.label, amount: m.amount, cadence: "one-time", ...(sh.kind === "deposit" ? (/\bcredit/.test(m.sent) ? { credit: true } : {}) : sh.optional ? { optional: true, defaultOn: false } : {}), source: src(m) } });
  }
  // The recurring fee: what was agreed, else the last offer standing. Later figures replace earlier ones unless they are its next period.
  const recurring = can.filter((m) => shapeOf(m).kind === "recurring" || (shapeOf(m).kind === "none" && !!m.cadence && m.cadence in EVERY && m.cadence !== "one-time"));
  const main = recurring.filter((m) => !shapeOf(m).optional);
  const pool = main.some((m) => m.stance === "agreed") ? main.filter((m) => m.stance === "agreed") : main;
  let cur: { m: Mention; row: MoneyRow }[] = [];
  let unsure = -1;
  for (const m of pool) {
    const near = `${m.before} ${m.after}`;
    const row: MoneyRow = { id: "", label: "Monthly retainer", amount: m.amount, cadence: m.cadence as Cadence, source: src(m) };
    if (row.cadence !== "monthly") row.label = row.cadence === "quarterly" ? "Quarterly retainer" : "Annual fee";
    const span = near.match(new RegExp(`months?\\s+${N}\\s+(?:to|through|-)\\s+${N}`)) ?? near.match(new RegExp(`first\\s+${N}\\s+months`));
    const from = near.match(new RegExp(`(?:from|starting|after|in)\\s+(?:in\\s+)?month\\s+${N}`));
    const prev = cur[cur.length - 1]?.row;
    // "Three months at eight, then twelve after that": the first price runs as long as it said.
    const runs = prev && phased(m) && !prev.toMonth ? cur[cur.length - 1].m.before.match(new RegExp(`\\b${N}\\s+months?\\s+at\\W*$`)) : null;
    if (runs) prev!.toMonth = monthNo(runs[1]) ?? undefined;
    if (span && span[2]) (row.fromMonth = monthNo(span[1]) ?? 1), (row.toMonth = monthNo(span[2]) ?? undefined);
    else if (span) row.toMonth = monthNo(span[1]) ?? undefined;
    else if (from) row.fromMonth = (monthNo(from[1]) ?? 1) + (/after\s+(?:in\s+)?month/.test(from[0]) ? 1 : 0);
    else if (prev && phased(m)) row.fromMonth = (prev.toMonth ?? 0) + 1 || undefined;
    if (row.fromMonth === 1) delete row.fromMonth;
    if (cur.some((c) => c.row.amount === row.amount && c.row.cadence === row.cadence && (c.row.fromMonth === row.fromMonth || !row.fromMonth))) continue;
    if (prev && phased(m) && row.fromMonth && row.fromMonth > 1) {
      // A step-down closes the row before it.
      if (!prev.toMonth) prev.toMonth = row.fromMonth - 1;
      cur.push({ m, row });
    } else if (cur.length && noNames && !corrects(m)) cur.push({ m, row });
    else if (cur.length && cur[cur.length - 1].m.turn === m.turn && !corrects(m)) (cur = []), (unsure = m.turn);
    else if (unsure === m.turn && !corrects(m)) continue;
    // A price of quite another size is for something else, unless it is said to be the fee.
    else if (cur.length && m.stance !== "agreed" && !corrects(m) && !!prev?.amount && (m.amount < prev.amount * 0.45 || m.amount > prev.amount * 2.2)) {
      if (/\b(?:fee|retainer|rate|price)\b/.test(near)) (cur = []), (unsure = m.turn);
    }
    // "One day is ten a month" beside "two days is eighteen five": both stand, and nobody picked.
    else if (cur.length && m.stance !== "agreed" && scopeOf(m) && scopeOf(m) !== scopeOf(cur[cur.length - 1].m)) (cur = []), (unsure = m.turn);
    else cur = [{ m, row }];
  }
  // The member took the client's figure with a condition: the price is still open.
  const last = cur[cur.length - 1];
  if (last && last.m.stance !== "agreed" && ms.some((m) => m.cond && m.soft && m.index > last.m.index && sides.get(turns[m.turn].who) === "member")) cur = [];
  rows.push(...cur);
  for (const m of recurring.filter((x) => shapeOf(x).optional)) if (!rows.some((r) => r.row.optional && r.row.amount === m.amount)) rows.push({ m, row: { id: "", label: "Add-on", amount: m.amount, cadence: m.cadence as Cadence, optional: true, defaultOn: false, source: src(m) } });
  rows.sort((a, b) => a.m.index - b.m.index);
  const t = unstamped(text).toLowerCase();
  const term = t.match(new RegExp(`\\b${N}[\\s-]+months?\\b(?=[^.\\n]{0,40}\\b(?:term|to start|initial|minimum|engagement|commit))`)) ?? t.match(new RegExp(`\\b(?:for|term of|initial term of|minimum of)\\s+${N}[\\s-]+months?\\b`));
  const notice = t.match(new RegExp(`\\b(\\d+|thirty|sixty|ninety|fifteen)\\s+days'?\\s+(?:written\\s+)?notice`));
  const termMonths = term ? monthNo(term[1]) : null;
  const list = rows.map((r) => ({ ...r.row, id: `r${++n}` }));
  for (const r of list) if (r.toMonth && termMonths && r.toMonth >= termMonths) delete r.toMonth;
  return { rows: list, termMonths: termMonths && termMonths > 0 ? termMonths : null, noticeDays: notice ? monthNo(notice[1]) : null, said: saidFrom(text, turns, sides, raw) };
}

/**
 * Amounts the call named that are not the price, so a model's row with one of them is to confirm. The
 * last word on an amount decides: one turned down and left there is out. A budget or a counter is out
 * only when another amount was offered or agreed: on its own, it may be the fee.
 */
export function notThePrice(m: CallMoney): number[] {
  const rows = new Set(m.rows.map((r) => r.amount));
  const by = new Map<number, Set<Stance>>();
  for (const x of m.said) if (!x.upTo) by.set(x.amount, (by.get(x.amount) ?? new Set()).add(x.stance));
  const live = [...by].filter(([, s]) => s.has("offered") || s.has("agreed")).map(([a]) => a);
  return [...by].filter(([a, s]) => !rows.has(a) && !live.includes(a) && (s.has("refused") || live.length > 0)).map(([a]) => a);
}
