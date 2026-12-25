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
const SCALE: Record<string, number> = { thousand: 1000, grand: 1000, k: 1000, mil: 1_000_000, million: 1_000_000, billion: 1_000_000_000 };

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
const DIGITS = /(\$\s?)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s?(k|m|mm|bn|hundred|thousand|mil|million|billion|grand)?\b(\s?%| percent)?/gi;
const MONEY_AFTER = /^\s*(?:dollars?|bucks|usd|a month|per month|\/\s?mo|monthly|each month|a year|retainer|deposit|fee)\b/i;
const scale = (u: string | undefined) => (!u ? 1 : /^hundred$/i.test(u) ? 100 : /^(k|thousand|grand)$/i.test(u) ? 1000 : /^(m|mm|mil|million)$/i.test(u) ? 1_000_000 : /^(bn|billion)$/i.test(u) ? 1_000_000_000 : 1);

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
  /** No row was sure enough, and this one figure may be the fee: "Is this your price?". Never a budget, a refused or withdrawn figure, or another currency. */
  maybe?: { amount: number; cadence: SaidCadence | null; quote: string; at?: string; who?: string };
  /** Amounts taken back, or in another currency: never this deal's price. */
  gone?: number[];
}

/* Who is speaking. */

export interface Turn {
  who: string;
  /** Where the words start in the text. */
  index: number;
  text: string;
  at: string | null;
}
/** Openings that label a note, not somebody talking. */
const NOT_A_NAME = /^(?:note|notes|next|next steps?|goals?|deliverables?|action items?|fees?|pric(?:e|es|ing)|budget|retainer|terms?|scope|start|deposit|set-?up|kick-?off|add[- ]?ons?|options?|timeline|investment|rates?|costs?|total|summary|problem|signer|who|client|company|date|time|title|subject|re|also|ps|monthly|optional|so|well|ok|okay|look|and|but|phase \d+|month \d+|day \d+|week \d+|https?)$/i;
const CLOCK = String.raw`(?:[[(]?\d{1,2}:\d{2}(?::\d{2})?(?:[ \t]?[AP]M)?[\])]?)`;
/** "Vera Tran:", "Zoë:", "王芳:", "vera:", "Vera Tran, CFO:", "Vera Tran (Harborline) 00:12:", in any script. */
const NAMED = new RegExp(String.raw`^[ \t]*(?:[-*>][ \t]+)?((?:\p{Lu}|\p{Lo}|\d)[\p{L}\p{M}\p{N}.'’-]*(?:[ \t]+(?:[\p{Lu}\p{Lo}][\p{L}\p{M}\p{N}.'’-]*|\d+|de|del|della|da|do|dos|van|von|der|den|la|le|bin|al|y)){0,4}(?:,[ \t]*[\p{L}][\p{L}\p{M} &/-]{1,40})?(?:[ \t]*\([^)\n]{1,40}\))?|\p{Ll}[\p{L}\p{M}'’-]{1,20})[ \t]*${CLOCK}?[ \t]*[:：][ \t]*(?=\S)`, "u");
const VOICE = /^[ \t]*<v(?:\.[^ >]{1,40})?[ \t]+([^>\n]{1,80})>/;
/** "Something else: words". Whoever it is, it isn't the person before. */
const OPENS = /^[ \t]*[^:：.!?\n]{1,60}[:：][ \t]+(?=\S)/;
/** A name on a line of its own above its words, with a time beside it ("Rachel Lind  00:12"). */
const NAME_LINE = new RegExp(String.raw`^[ \t]*([\p{Lu}\p{Lo}][\p{L}\p{M}.'’-]*(?:[ \t]+[\p{Lu}\p{Lo}][\p{L}\p{M}.'’-]*){0,3})[ \t]*${CLOCK}[ \t]*$`, "u");
const BARE_NAME = /^[ \t]*[\p{Lu}\p{Lo}][\p{L}\p{M}.'’-]*(?:[ \t]+[\p{Lu}\p{Lo}][\p{L}\p{M}.'’-]*){0,3}[ \t]*$/u;

/** The call as turns. A line with no name goes on from the line before; with no names at all, each line is its own. */
export function turnsOf(raw: string): Turn[] {
  const out: Turn[] = [];
  let who = "";
  let named = false;
  let at: string | null = null;
  let alone = false;
  let i = 0;
  for (const line of raw.split("\n")) {
    const start = i;
    i += line.length + 1;
    const head = line.slice(0, 200);
    if (!head.trim() || /-->/.test(head) || /^WEBVTT/.test(head)) {
      at = head.match(/^\s*(\d{1,2}:\d{2}(?::\d{2})?)/)?.[1] ?? at;
      alone = alone || /-->/.test(head);
      continue;
    }
    const st = head.match(STAMP);
    // A time on its own line, a name on the next, then the words.
    if (st && !head.slice(st[0].length).trim() && line.length < 200) {
      at = st[1];
      alone = true;
      continue;
    }
    const nl = line.length < 200 ? head.match(NAME_LINE) : null;
    if (nl && !NOT_A_NAME.test(nl[1])) {
      who = nl[1].trim();
      named = true;
      at = head.match(/(\d{1,2}:\d{2}(?::\d{2})?)/)?.[1] ?? null;
      alone = false;
      continue;
    }
    if (alone && BARE_NAME.test(head) && line.length < 60 && !NOT_A_NAME.test(head.trim())) {
      who = head.trim();
      named = true;
      alone = false;
      continue;
    }
    alone = false;
    let skip = st ? st[0].length : 0;
    if (st) at = st[1];
    const rest = head.slice(skip);
    const v = rest.match(VOICE);
    const n = v ?? rest.match(NAMED);
    const isName = !!n && !NOT_A_NAME.test(n[1].trim());
    const other = !isName && named && OPENS.test(rest);
    if (isName) (who = n![1].trim()), (named = true), (skip += n![0].length);
    else if (other) who = "";
    const last = out[out.length - 1];
    // The same person going on, on a new line: one turn, so an answer is read against all of it.
    if (!isName && !other && last && who && last.who === who && !st) last.text = raw.slice(last.index, start + line.length);
    else out.push({ who, index: start + skip, text: line.slice(skip), at: st || who ? at : null });
    if (!who) at = null;
  }
  return out;
}
const low = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'");
const nameWords = (s: string) =>
  low(s)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\(.*?\)|,.*$/g, "")
    .replace(/[^\p{L}' -]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
/** Is this speaker the member? "Jordan", "Jordan R." and "Me" are Jordan Reyes; "Jordan Bell" is not. */
export function isMe(who: string, me: string): boolean {
  const w = nameWords(who);
  const m = nameWords(me);
  if (w.join(" ") === "me" || w.join(" ") === "myself") return true;
  if (!w.length || !m.length) return false;
  // "J. Reyes", "J Reyes".
  if (w.length > 1 && m.length > 1 && w[0].length === 1 && w[0] === m[0][0] && w[w.length - 1] === m[m.length - 1]) return true;
  if (w[0] !== m[0]) return false;
  return w.length === 1 || m.length === 1 || m[m.length - 1].startsWith(w[w.length - 1]);
}
const SELLS = /\b(?:(?:i|we)(?:'d| would| usually| normally| typically)? (?:charge|bill|invoice)|my (?:fees?|rates?|retainer|price|clients|standard|usual)|our (?:fees?|rates?|retainer) (?:is|are|would|starts)|i(?:'d| would| could| can) (?:be (?:at|in|around|there)|do (?:it|this|that) for|start with you|come in)|the retainer (?:is|would be)|when i (?:ran|led|built)|i've (?:run|led|done) this)\b/g;
const BUYS = /\b(?:our budget|we(?:'ve| have) budgeted|what (?:do|would) you charge|how much (?:would|do|does|is|are)|what(?:'s| is| are| would| does) (?:your|the|it|that) (?:fees?|rates?|price|pricing|cost)|your (?:fees?|rates?|retainer|price|pricing)|could you do|would you (?:do|take)|too (?:much|high|expensive|steep)|we (?:need|hired|are looking|'re looking)|our (?:ceo|board|cfo|reps|founder))\b/g;

type Side = SaidPrice["side"];
/** Whose side each speaker is on. The member's name decides; without it, only a call where one speaker plainly sells. */
function sidesOf(turns: Turn[], me: string | undefined): Map<string, Side> {
  const names = [...new Set(turns.map((t) => t.who))].filter(Boolean);
  const out = new Map<string, Side>(names.map((n) => [n, "unknown"]));
  const mine = new Set(names.filter((n) => (me && isMe(n, me)) || /^me$/i.test(n)));
  if (!mine.size && names.length > 1 && names.length <= 12) {
    const text = new Map<string, string[]>(names.map((n) => [n, []]));
    for (const t of turns) if (t.who && text.get(t.who)!.length < 400) text.get(t.who)!.push(t.text.slice(0, SENTENCE));
    const score = names.map((n) => {
      const t = low(text.get(n)!.join("\n"));
      return { n, v: (t.match(SELLS)?.length ?? 0) - (t.match(BUYS)?.length ?? 0) };
    });
    const best = [...score].sort((a, b) => b.v - a.v);
    if (best[0].v > 0 && best[0].v > best[1].v) mine.add(best[0].n);
    // One plainly buys and only one other person is there.
    else if (names.length === 2 && best[1].v < 0 && best[0].v >= 0) mine.add(best[0].n);
  }
  // The member is named, everyone here has a name, and none is theirs: nobody here speaks for them.
  if (me && ![...mine].some((n) => isMe(n, me)) && names.length && names.every((n) => !/^(?:speaker|unknown|host|guest|me|them|you|caller|user)\b|^\d/i.test(n))) {
    for (const n of names) out.set(n, "client");
    return out;
  }
  // The member is named and isn't here: whoever talks alone is the other side.
  if (!mine.size && me && names.length === 1 && !/^(?:speaker|unknown|host|guest)\b/i.test(names[0])) out.set(names[0], "client");
  if (mine.size) for (const n of names) out.set(n, mine.has(n) ? "member" : "client");
  return out;
}

/* Which numbers are prices. */

/** A sentence is read to here, and a call to this many prices: more is noise. */
const SENTENCE = 2000;
const PRICES = 300;
const CADENCE: [RegExp, SaidCadence][] = [
  [/^\W{0,4}(?:dollars?|bucks|usd|eur|gbp|cad|aud|nzd|chf|euros?|pounds?(?: sterling)?|sterling|quid|canadian(?: dollars)?|australian(?: dollars)?|yen|rupees?|francs?)?\s{0,4}(?:(?:a|per|each|every|the)\s+(?:month|mo)\b|\/\s?mo(?:nth)?\b|monthly\b|p\.?m\.?(?=\W|$)(?!\s+on\b))/, "monthly"],
  [/^\W{0,4}(?:dollars?|bucks|usd|eur|gbp|cad|aud|nzd|chf|euros?|pounds?(?: sterling)?|sterling|quid|canadian(?: dollars)?|australian(?: dollars)?|yen|rupees?|francs?)?\s{0,4}(?:(?:a|per|each|every)\s+quarter\b|\/\s?q(?:uarter|tr)?\b|quarterly\b)/, "quarterly"],
  [/^\W{0,4}(?:dollars?|bucks|usd|eur|gbp|cad|aud|nzd|chf|euros?|pounds?(?: sterling)?|sterling|quid|canadian(?: dollars)?|australian(?: dollars)?|yen|rupees?|francs?)?\s{0,4}(?:(?:a|per|each|every)\s+year\b|\/\s?(?:yr|year)\b|annually\b|yearly\b|per annum\b)/, "annually"],
  [/^\W{0,4}(?:dollars?|bucks|usd|eur|gbp|cad|aud|nzd|chf|euros?|pounds?(?: sterling)?|sterling|quid|canadian(?: dollars)?|australian(?: dollars)?|yen|rupees?|francs?)?\s{0,4}(?:(?:an|per|each|every)\s+hour\b|\/\s?h(?:ou)?r\b|hourly\b)/, "hourly"],
  [/^\W{0,4}(?:dollars?|bucks|usd|eur|gbp|cad|aud|nzd|chf|euros?|pounds?(?: sterling)?|sterling|quid|canadian(?: dollars)?|australian(?: dollars)?|yen|rupees?|francs?)?\s{0,4}(?:(?:a|per|each|every)\s+day\b|\/\s?day\b|daily\b)/, "daily"],
  [/^\W{0,4}(?:dollars?|bucks|usd|eur|gbp|cad|aud|nzd|chf|euros?|pounds?(?: sterling)?|sterling|quid|canadian(?: dollars)?|australian(?: dollars)?|yen|rupees?|francs?)?\s{0,4}(?:(?:a|per|each|every)\s+week\b|\/\s?w(?:ee)?k\b|weekly\b)/, "weekly"],
];
const HOW_OFTEN = String.raw`(?:\W{0,3}(?:dollars?|bucks|usd|eur|gbp|cad|aud|nzd|chf|euros?|pounds?(?: sterling)?|sterling|quid|canadian(?: dollars)?|australian(?: dollars)?|yen|rupees?|francs?)?\s{0,3}(?:(?:a|per|each|every) (?:month|quarter|year)|monthly|quarterly|annually|\/\s?mo(?:nth)?)\b)?`;
/** Words that make the talk about money. */
const FEE = /\b(?:fees?|retainers?|pric(?:e|es|ed|ing)|rates?|costs?|charg(?:e|es|ing|ed)|budget(?:ed)?|invoices?|bill(?:ed|ing)?|quot(?:e|ed|ing)|pay(?:ing|s)?|paid|dollars?|bucks|cash|investment|money|afford|how much|spend(?:ing)?|expensive|cheaper|ballpark|commercials?|numbers?|come in at|come down|deposit|discount)\b/;
/** What the client makes or wants is never a fee. */
const REVENUE = /\b(?:revenues?|bookings|arr|mrr|nrr|pipeline|quota|run[- ]rate|raised|funding|valuation|deal sizes?|average (?:deal|contract|order)|acvs?|(?:in|of) sales|sales (?:are|is|were|of|at)|turnover|ebitda|profit|margin|burn|target|sign-?ups|savings|churn)\b/;
const COUNTED = /\b(?:how many|meetings?|demos?|calls|deals?|hires|new hires?|leads?|opportunit(?:y|ies)|opps?|tickets?|accounts?|customers?|logos?|reps?|people|heads?|headcount|candidates?|interviews?|emails?|posts?|articles?|blog|events?|visits?|users?|sign-?ups?|units?|orders?|appointments?|sqls?|mqls?|proposals?|pilots|trials|renewals?|features?|releases?|bugs?|webinars?|new ones|patients?|shipments?|loads?|seats?|installs?|jobs|repairs?|bookings)\b/;
/** What may follow a bare number that is a price: a pause, or a word that goes on about the price, never a thing being counted. */
const AFTER_BARE = /^\s{0,4}(?:$|[,.;:!?)"”\n–—]|-(?!\w)|(?:for|as|all in|all-in|flat|total|to|on|if|and|or|but|with|plus|then|from|starting|until|through|works?|is|isn't|was|would|sounds|feels|seems|max|maximum|tops|at|because|since|instead|right|too|even|given|when|so|that|it|once|one[- ]time|up ?front|setup|set-up|kick ?off|diagnostic|workshop|onboarding|project|we|i|you|then|maybe|probably|doesn't|won't|okay|ok|fee|fees|retainer|deposit|total|minimum|not|just|now|today)\b)/;
const PIECE_NOUN = String.raw`(?:deposit|diagnostic|kick ?-?off|set ?-?up|workshops?|onboarding|assessment|audit|project|pilot|discovery|sprint|engagement|advisory|role|work|scope|package|seat)`;
/** Someone else's price, or an old one: never this deal's. */
const ELSEWHERE = [
  /\b(?:last|previous|prior|former|old|other|another|different|current)\s+(?:\w+\s+)?(?:place|company|clients?|jobs?|gigs?|engagements?|firms?|vendors?|agency|agencies|consultants?|consultancy|guys?|person|people|one|cro|cfo|cmo|coo|providers?|shops?|teams?|startup|candidates?|quotes?|proposals?|bids?|fractionals?|freelancers?|advisors?)\b/,
  /\b(?:they|he|she|the agency|the vendor|the firm|the consultants?|the recruiter|somebody|someone|others|a friend|competitors?|most (?:people|firms|fractionals|folks|companies)|an? (?:agency|firm|consultant|consultancy|competitor|vendor|recruiter|friend))\b(?!'ll| will| would)/,
  /\b(?:used to|(?:we|you)(?:'re| are| were|'ve been| have been) (?:paying|spending|burning|losing)(?! (?:me|us)\b)|(?<!\b(?:could|can|would|should|will|might) )we (?:paid|pay|spent|spend|burn|lose)|\bpays\b|i (?:charged|billed|was charging|was billing|did|was (?:at|on|paid)|made|got|earned)|paid (?:them|him|her)|(?:got|had|have|been|was|were) (?:a )?quoted?|quoted us|market rate|going rate|average|full[- ]time|salary|salaries|base (?:pay|salary)|, base|ote|fully loaded|per head|each rep|per rep|per seat|recruiter)\b/,
];
const USUAL = /\b(?:usually|normally|typically|ordinarily|generally|list price|rack rate|full price)\b/;
const REFUSES_IT = /\b(?:no way|can't|cannot|can not|couldn't|could not|won't|will not|wouldn't|would not|not going to|never|not able to|unable to|don't (?:have|want|think)|not (?:doing|paying)|said no to|turned down|pass(?:ed)? on|no to)\b/;
const FLOOR = /\b(?:below|under|less than|lower than|beneath|north of|at least)\s*(?:about |around )?\$?$/;
const CEILING = /\b(?:above|over|more than|past|beyond|higher than|exceed)\s*(?:about |around )?\$?$/;
const COMPARED = /\b(?:not|isn't|wasn't|never|rather than|instead of|versus|vs|compared (?:to|with)|as opposed to|worth|ignore the|ignore|sav(?:e|es|ing))\s*(?:about |around )?\$?$/;
const TURNED_DOWN = new RegExp(String.raw`^${HOW_OFTEN}\W{0,4}(?:(?:is|was|would be|feels|seems|sounds|that's|it's|would)\s+)?(?:just |still |way |a bit |a little |pretty |really |definitely |probably ){0,3}(?:too (?:much|high|rich|steep|expensive|low|little)|steep|high\b|a lot|a no\b|out of|over (?:our )?budget|more than (?:we|i)\b|a stretch|not going to|isn't going to|doesn't work|won't work|not possible|impossible|won't fly|off the table)`);
/** "Ten a month won't get you a CRO": a price waved away, not offered. */
const WAVED = new RegExp(String.raw`^${HOW_OFTEN}\W{0,4}(?:won't|wouldn't|doesn't|isn't|is not|can't|will not|would not|does not|never|gets you (?:a junior|nothing|nobody))\b`);
/** Costs beside the fee: travel, an extra. */
const BESIDE = /\b(?:on top|extra|additional|another|travel|expenses|per diem|reimburs\w+)\b/;
const FITS = new RegExp(String.raw`^${HOW_OFTEN}\W{0,4}(?:(?:is|sounds|would be|seems|feels|that)\s+)?(?:totally |just |perfectly ){0,2}(?:works\b|fine|good|great|perfect|fair|reasonable|doable|okay|ok|it is\b|agreed|deal\b)`);
const SAYS_YES = /\b(?:okay|ok|yes|yep|yeah|sure|deal|agreed|fine|perfect|great|done|alright|all right|let's do|let's go with|good with|good at|happy with|happy at|comfortable with|go with|agree to|agreed on|agree on|settle on|settled on|confirm(?:ed)?|sign up for|we'll do|i'll do|i'll take)\b/;
/** A yes that commits: "okay" and "got it" only say it was heard. */
const COMMITS = /\b(?:deal|agreed|done|let's (?:do|go|start|stay|call|say|shake)|works|i can (?:do|make|live)|i could (?:do|make|live)|i'll (?:do|take)|happy (?:with|at|to)|fine|sold|it is|yes|sure|perfect|absolutely|i accept|same)\b/;
const BUDGET = /\b(?:budget(?:ed)?|set aside|allocated|earmarked|approved|signed off(?: on)?|we have|we've got|we've only got|can spend|to spend|max|maximum|ceiling|tops|at most|no more than|not more than|up to|capped|needs? (?:board )?approval|need board approval)\b/;
const COUNTERS = /\b(?:(?:could|can|would|will) (?:you|we|that|it|this)|what about|how about|hop(?:ing|ed) (?:for|to)|thinking|i (?:thought|figured|expected|assumed|guessed)|we (?:can|could|would) (?:only |maybe |probably )?(?:do|pay|go|stretch|get|offer|manage)|we'd (?:do|pay|go|be|like|want|offer|need)|closer to|more like|meet (?:me|us|you|in the middle)|come down|get (?:it|you|this|that) (?:down )?to|counter|do it for|let's (?:do|say|call|go|make|split)|make it|want to (?:pay|be)|i (?:can|could) (?:do|pay|offer|go)|i'd (?:do|pay|go|say)|if we said|knock)\b/;
const YOU_SAID = /\b(?:you (?:said|mentioned|quoted|told|charge|proposed|offered|were at|put)|you(?:'re| are) (?:at|around|asking)|you want|you'd want|your (?:fee|rate|price|retainer|number|proposal|quote)|like you said|as you said|as discussed|we (?:said|discussed|talked about|agreed))\b/;
/** Money in anything but US dollars. */
const FOREIGN_NEAR = /(?:(?![$])\p{Sc}|\b(?:c|a|au|ca|nz|s|hk|r)\$|\b(?:eur|gbp|cad|aud|nzd|chf|jpy|inr|sek|nok|dkk|pln|zar|sgd|hkd|cny|rmb|mxn|brl|aed|ils|krw|thb|myr|czk|huf)\b|\b(?:pounds?|quid|sterling|euros?|yen|rupees?|francs?|kron(?:a|or|er)|pesos?|reais|shekels?|zloty|yuan|renminbi|dirhams?|ringgit|baht)\b|\b(?:canadian|australian|aussie|new zealand|singapore|hong kong)\b)/iu;
const DOLLARS = /(?<![a-z])(?:us)?\$|\b(?:us )?dollars?\b|\bbucks\b|\busd\b/i;
const CLEARED = /\b(?:approved|cleared|signed off on|came back with|agreed (?:to|on)|changed (?:our|my) minds?|after all)\b/;
const CLEARED_AFTER = new RegExp(String.raw`^${HOW_OFTEN}\W{0,4}(?:it is\b|(?:is|was|got|has been|'s)?\s{0,3}(?:now |all )?(?:approved|cleared|agreed|signed off|confirmed|a go|a yes|okay|ok|fine)\b)`);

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
  /** The sentences before it in the same turn. */
  prior: string;
  stance: Stance;
  /** What says this is the fee for this work: "own" words, or nothing yet but a yes away from it. */
  proof: "own" | "open";
  /** The same before any answer: only the member's own words can set it. */
  own?: boolean;
  /** Not firm: hedged on a condition, a range, a usual price. A row only once agreed. */
  soft: boolean;
  /** "Ten works if it's two days". */
  cond?: boolean;
  /** The other side's figure, or the member's, only repeated. */
  echo: boolean;
  /** Answered with something short of a yes. */
  cold?: boolean;
  /** Taken back by whoever said it. */
  back?: boolean;
  /** In another currency. */
  foreign?: boolean;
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
  const push = (to: number, asks: boolean) => {
    const text = t.slice(from, Math.min(to, from + SENTENCE));
    if (text.trim()) out.push({ index: from, text, asks });
  };
  for (const m of t.matchAll(/[.!?;]+(?=\s|$)|\n+|(?:,|\s-)\s{0,3}(?=then\b)/g)) {
    push(m.index, m[0].includes("?"));
    from = m.index + m[0].length;
  }
  push(t.length, false);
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
/** "Month four", "option two", "day 30": a place in a list, not an amount. */
const LABELLED = /\b(?:months?|options?|tiers?|packages?|plans?|days?|weeks?|years?|phases?|steps?|stages?|quarters?|parts?|versions?|numbers?|q)\s+(?:(?:\d+|[a-z]+)\s*(?:to|through|and|-|–)\s*)?$/i;
/** The numbers of a sentence as a price would say them: "eighteen five" is one figure, "twelve five hundred" is 12,500. */
function figuresOf(s: string): Raw[] {
  const xs = numbersIn(s).filter((x) => !x.pct && !LABELLED.test(s.slice(Math.max(0, x.index - 30), x.index)) && !(x.index > 0 && /[A-Za-z\d.:/#-]/.test(s[x.index - 1]) && /\d/.test(s[x.index])) && !/^(?:st|nd|rd|th|x)\b|^:\d/i.test(s.slice(x.end, x.end + 4)));
  const out: Raw[] = [];
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const said = s.slice(x.index, x.end);
    const spoken = !/\d/.test(said);
    const y = xs[i + 1];
    const gap = y ? s.slice(x.end, y.index) : "";
    const whole = x.value >= 500 || /\$|\b(?:dollars?|bucks|hundred|thousand|grand|k)\b|\dk\b/i.test(said);
    const money = x.money && (/^\$/.test(said) || /(?:k|grand)$/i.test(said) || /^\s?(?:dollars?|bucks|usd)\b/i.test(s.slice(x.end, x.end + 10)));
    if (y && spoken && /^(?:\s+|-)$/.test(gap) && !/\d/.test(s.slice(y.index, y.end)) && x.value >= 1 && x.value < 100 && Number.isInteger(x.value)) {
      i++;
      if (y.value >= 1 && y.value <= 9 && Number.isInteger(y.value)) out.push({ index: x.index, end: y.end, value: x.value + y.value / 10, bare: true, sure: false });
      else if (y.value % 100 === 0 && y.value >= 100 && y.value < 1000) out.push({ index: x.index, end: y.end, value: x.value * 1000 + y.value, bare: false, sure: true });
      else out.push({ index: x.index, end: y.end, value: NaN, bare: true, sure: false, ...(x.value < 10 && y.value >= 10 && y.value < 100 ? { small: x.value * 100 + y.value } : {}) });
      continue;
    }
    out.push({ index: x.index, end: x.end, value: x.value, bare: !whole && x.value < 100, sure: whole || money });
  }
  for (let i = 0; i + 1 < out.length; i++) {
    const [a, b] = [out[i], out[i + 1]];
    const gap = low(s.slice(a.end, b.index));
    // "Sixteen, sixteen five a month": said again, better.
    if (/^\s*(?:,|\.\.\.|…)\s*(?:uh|um|sorry|no|or rather)?,?\s*$/.test(gap) && a.bare === b.bare && Math.floor(a.value) === Math.floor(b.value)) {
      out.splice(i, 2, { ...b, index: a.index });
      i--;
      continue;
    }
    // A range is one thing said: "between ten and twelve", "ten to twelve", "10-12k", "eight, maybe nine".
    const between = /\b(?:between|somewhere from|from)\s*\$?$/.test(low(s.slice(Math.max(0, a.index - 30), a.index)));
    if (!(/^\s*(?:-|–|to|or)\s*\$?$/.test(gap) || /^\s*,?\s*(?:or |to )?(?:maybe|possibly|perhaps|even)\s*\$?$/.test(gap) || (between && /^\s*(?:a month\s+)?and\s*\$?$/.test(gap)))) continue;
    let av = a.value;
    if (!b.bare && a.bare && b.value >= 1000 && av < 1000) av *= 1000;
    if (!(b.value > av)) continue;
    out.splice(i, 2, { index: a.index, end: b.end, value: av, upTo: b.value, bare: a.bare && b.bare, sure: a.sure || b.sure });
  }
  return out;
}

/* What says a figure is this work's fee. A row needs one of these, or the client's clear yes to a figure nothing speaks against. */

const APPROX = String.raw`(?:(?:about|around|roughly|like|probably|maybe|only|just|more like|closer to|exactly|actually|still|now|also|kind of|a|an|a flat|flat|at|right at)\s+){0,3}`;
const COPULA = String.raw`(?:'s|'re)?\s*(?:(?:is|are|was|will be|would be|'d be|comes? (?:out )?(?:to|at)|works out (?:to|at)|runs?|starts? at|sits? at|stays? at|of|at|to|goes (?:up |down )?to|:)\s*){0,2}`;
const FEE_NOUN = String.raw`(?:fees?|retainer|price|pricing|rate|investment|number|quote|ask)`;
const ends = (p: string) => new RegExp(`${p}\\s*\\$?\\s*$`);
/** "my fee is", "the monthly retainer would be", "your investment is"; not "your price", not "their fee". */
const P_FEE = ends(String.raw`(?:\bmine(?:'s| is| would be)\s+${APPROX}|(?:^|\b(?:my|our|the|this|that|so|and|plus|a|total|for you|your(?= (?:investment|monthly fee|fee))|,)\s+)(?:(?:my|our|the|a|monthly|flat|base|total|full|standard|new|current|day|one[- ]time|engagement|setup|set-up|kick-?off|onboarding|advisory|project)\s+){0,3}${FEE_NOUN}(?:\s+for (?:this|that|it|you|a \w+ seat|the \w+ (?:seat|role|work|scope)|this \w+|(?:one|two|three|four|five) days?(?: a week)?|the first \w+ months?))?${COPULA}${APPROX})`);
/** "The number is", "the rate is": whose, unless the talk was already about the fee. */
const P_THE = /\b(?:the|this|that)\s+(?:number|rate|quote|ask|pricing)\b/;
/** "We're at sixty thousand a month": how the business is doing, as often as a price. */
const P_WE_ARE = /\bwe(?:'re| are|'d be| would be)(?: (?:now|still|currently|already|only|sitting|running|doing|about|around))?(?: at)?\s*\$?\s*$/;
/** "I'd be", "I charge", "I'd do it for", "I could go to": a price is the only thing that verb can take here. */
const P_FIRST = ends(String.raw`\b(?:i|we)(?:(?:'d| would|'ll| will| could| can| might|'m| am|'re| are)?\s+(?:(?:usually|normally|typically|also|probably|only|just|still|actually|then|be able to|have to|need to|want to|like to|love to)\s+){0,2}(?:be|do|charge|bill|invoice|quote|quoted|come in|come down|go|go (?:up|down|as low as)|ask|ask for|propose|suggest|land|take|accept|offer|stay|live with|agree to|drop|settle)|(?:'d| would)(?:\s+(?:probably|really|still|just))?\s+(?:need|want|say|have)|(?:'m| am| are|'re)(?:\s+(?:thinking|firm|asking|asking for|proposing|quoting|sitting|the same))?)(?:\s+(?:it|this|that|you|the same(?: thing| work| job)?|everything|the whole thing|all of (?:it|this|that)|somewhere|down))?(?:\s+(?:for|at|to|around|with|in at|down to))?\s+${APPROX}`);
/** "I'd be with you two days a week at", "I'd come in Tuesdays for": the seller's own time, then the price. */
const P_TIME = ends(String.raw`\b(?:i|we)(?:'d| would|'ll| will|'m| can| could)\s+(?:\w+\s+)?(?:be|come|work|start|join|help|run|sit|do)(?:\s+(?:with|you|your|team|the|a|an|and|half|one|two|three|four|five|six|nine|twelve|\d+|days?|week|weeks|months?|per|in|on|to|by|site|onsite|on-site|remotely?|person|this|it|that|part[- ]time|full[- ]time|as|fractional|interim|c[a-z]o|role|seat|work|scope|next|for|first|whole|thing|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|january|february|march|april|may|june|july|august|september|october|november|december|probably)){1,16}?\s+(?:at|for)\s+${APPROX}`);
/** "you'd pay", "you'd be looking at", "it'll run you", "that puts you at": the price, said from the client's side of the table. */
const P_YOU = ends(String.raw`\b(?:you(?:'d| would)\s+(?:be\s+)?(?:pay|paying|looking at|at)(?: me| us)?|(?:you\s+)?(?:pay|wire|send) me|it(?:'ll| will|'d| would)\s+(?:run|cost|set)\s+you(?: back)?|we(?:'re| are)\s+(?:looking at|talking)|that\s+(?:puts|gets) (?:you|us) (?:at|to))\s+${APPROX}`);
/** "Two days is", "the full role is", "option one is", "the first three months are", "the audit is", "hands-on is". */
const P_SCOPE = ends(String.raw`(?:^|\b(?:and|so|then|for|but|or|the|a|our|my|plus|that)\s+)(?:(?:half a|one|two|three|four|five|\d(?:\.\d)?)(?: and a half)? days?(?: a week)?|(?:option|tier|package|plan) (?:one|two|three|[abc123])|(?:the )?(?:first|second|smaller|bigger|lighter|full(?:er)?|advisory|hands-on|part[- ]time|operating|whole|base|optional|initial)(?: (?:option|one|package|version|phase|tier|month|\w+ months|side|bit|thing))?(?: ${PIECE_NOUN})?|(?:\w+ )?${PIECE_NOUN}(?: fee)?|add[- ]?on(?: for [\w ]{1,30})?)\s*${COPULA}(?:a one-time fee of\s+)?${APPROX}`);
/** "it's", "that'd be", "call it", "so": no subject but the talk itself. */
const P_IT = ends(String.raw`(?:^|\b(?:and|so|then|but|because|well|look|means|think|sure)\s+|,\s*)(?:(?:it|that|this)(?:(?:'d| would|'ll| will)(?: \w+)?\s+(?:be|run|cost|come (?:out )?to)|'s| is| was| costs?| comes? (?:out )?to| works out (?:to|at)| goes (?:up |down )?to| has to be| drops? to)|call it|make it|let's (?:just )?(?:say|do|call it|settle (?:at|on)|go with|stay at|meet at|make it)|how about|what about|what if (?:it (?:was|were)|we (?:did|said))|i(?:'d| would)? (?:say|think|thought)|i(?:'m| was| am) thinking|meet in the middle(?: at)?|(?:drops?|steps? down|goes (?:up |down )?|falls) to|say)\s*(?:you\s+)?${APPROX}`);
const P_BARE = /^(?:\W{0,4}(?:okay|ok|well|so|then|no|yes|yeah|fine|maybe|say|about|around|honestly|look|sorry|and|but|or|probably|roughly|just|only|a|at|for|sure|alright|now|today|actually|ballpark|also|plus|a flat|flat|perfect|great|good|noted|right|between|from|somewhere|sorry no|scratch that|scrap that|no wait|wait|would|does|how does|how would|between you and me|meet in the middle|tell you what|you know what|call it|same)\b){0,12}\W*\$?$/;
/** What comes right after says it: "a month is my price", "a month gets you two days", "a month fee", "dollar setup fee". */
const T_FEE = new RegExp(String.raw`^${HOW_OFTEN}\W{0,4}(?:(?:is|'s|would be|was) (?:my|our|the|where i|what i|fair|right for|a fair)\b|(?:gets you|buys you|covers)\b|(?:for (?:the |a )?)?(?:dollar |flat |one[- ]time )?(?:monthly |setup |set-up |kick-?off |onboarding |project )?(?:fee|retainer|deposit)\b|(?:for the )?(?:dollar )?${PIECE_NOUN}\b)`);
/** The seller's terms beside it: "two days a week, six months, thirty days' notice". */
const TERMS = /\b(?:days? a week|days? per week|(?:\d+|two|three|four|five|six|nine|twelve|eighteen|few|couple of)[ -](?:months?|mo)\b|months?'? (?:to start|minimum|term|engagement|commitment)|minimum of|notice|month to month|to start with|billed|plus expenses|starting (?:in |on )?(?:january|february|march|april|may|june|july|august|september|october|november|december|monday)|retainer|all in\b|all-in|for (?:you|this|that)\b|equity)\b/;
/** Money going somewhere else: a cost, a salary, a bill, somebody's price. */
const SPENT = /\b(?:costs?|costing|charges?|charging|pays?|paid|paying|spends?|spent|spending|salary|wages?|earns?|makes?|rents?|bills?|lease|mortgage|tuition|payroll|hir(?:e|es|ing)|buy|software|subscription|licen[cs]es?|ads?|freelancers?|vendors?|tools?|premium|loan|insurance)\b/;
/** A question about this work's price, and one about anything else's. */
const ASKS_OURS = /\b(?:what (?:do|would|will|did|'d) (?:you|it|this|that|two|three|one)(?: \w+)? (?:charge|cost|run|be|look like|want|need|take)|what(?:'s| is| are| would)? (?:it going to cost|this going to cost|your (?:\w+ )?(?:fees?|rates?|price|pricing|number|retainer|ask|cost|quote)|the (?:damage|number|fee|price|ask|cost|investment|rate)|it now|that a month|we (?:looking at|talking))|how much (?:do you|would (?:you|it|this|that|two|three)|are you|is (?:it|this|that)|does (?:it|this|that)|per month|a month|for (?:you|this|that))|how much\W*$|ballpark|your (?:fees?|rates?|price|pricing|number|retainer)|give me a (?:number|price|figure)|what does (?:it|this|that|something like that|two days|three days)|price-?wise|\b(?:the|your) (?:fees?|retainer|price|pricing|rate)\W*$|and (?:for )?(?:one|two|three|four|five)(?: days)?\W*$|what (?:would|do) (?:that|it|this|you|i|we|(?:one|two|three|four|five) days?) (?:be|cost|charge|look like|want|need|run|take|owe you|pay you)|what would (?:that|it|this|you)\W*$)(?:\b|$)/;
/** "What does it cost to run the plant?", "What would you charge Marcus?" */
const ASKS_ANOTHER = /\b(?:cost|charge|run|take|need)\s+(?:to\s+(?!(?:have|hire|bring|get|work with|keep|use) (?:you|this|started|going)|do (?:this|it|that)|start)\w+|(?!me\b|us\b|for\b|a month|per\b|to\b|you\b|the client|if\b|and\b|or\b|then\b|like\b|this\b|that\b|it\b|all\b|each\b|monthly|on\b|at\b|here\b|today|now)[a-z]+)|\b(?:per|each) (?:clinic|seat|user|customer|store|rep|head|unit)\b|\bcost (?:you|them|him|her|if|when)\b|\bdid (?:it|this|that)\b|\b(?:in|for|on|of|with|from)\s+(?!(?:you|this|that|it|me|us|all|one|two|three|four|five|here|having|\d+)\b|a month|the (?:work|role|seat|job|whole|full|month|engagement|project|cfo|cro|cmo|coo)|your (?:time|work|help)|something|terms|total|price|hiring you|working with)[a-z]+/;
const LEAST = new RegExp(String.raw`^${HOW_OFTEN}\W{0,4}(?:is|'s|would be)\s+(?:my|the|our)\s+(?:floor|minimum|least|lowest|bottom)\b`);

/** Up to where a clause of its own begins: after a comma or a joining word. */
const ownClause = (s: string) => s.split(/[,;:—–]|\s-\s|\b(?:but|because|which|while|and then|so then)\b/).pop() ?? "";
/** The words as they'd read without the ums. */
const plainly = (s: string) => s.replace(/(^|[\s,])(?:um+|uh+|erm?|hmm+|you know|i mean|(?<!'d |would |looks |feels )like|i guess|let's see|let me see|kind of|sort of|i don't know)(?=[\s,]|$)/g, "$1 ").replace(/,(?=\s*,)/g, "").replace(/\s+/g, " ").replace(/\s,/g, ",").trim();

/** "Ten thousand a month for Kestrel Bio", "a project for the city": for somebody or something that isn't this work. */
const FOR_OTHER = new RegExp(String.raw`^${HOW_OFTEN}\W{0,4}(?:(?:dollars?|flat|fee|retainer|${PIECE_NOUN})\s+){0,3}for\s+(?!(?:this|that|it|you|me|us|everything|all|both|now|months?|half|(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|eighteen)\b|as long|(?:the|a|an|my|your|our)\s+(?:\w+\s+){0,2}?(?:${PIECE_NOUN}|retainer|months?|weeks?|days?|year|quarter|thing|minimum|term|phase|option|time|team|company|business|kind|size|sort|lot|type|coaching|leadership|board reporting|build|plan)|(?:board|sales|team|weekly|monthly|coaching|hands-on|part|full)\b)\b)`);
const GOES = new RegExp(String.raw`^${HOW_OFTEN}\W{0,4}(?:per (?!month|quarter|year)|by (?!the first)|across|among|into|out of|from (?!month|the first|day|week|january|february|march|april|may|june|july|august|september|october|november|december|then|now|me\b)|in (?!total|all|cash|advance|fees?|month|dollars|us|january|february|march|april|may|june|july|august|september|october|november|december)\w+|on (?!top|a|the first|your side|retainer|average)\w+|for (?:ads|advertising|events|software|tools|content|freelancers|hosting|rent|travel|media|licen[cs]es))\b`);
/** What may follow an "it's twelve a month" for it to be the fee: a stop, the terms, or who it is for. */
const CLEAN = new RegExp(String.raw`^${HOW_OFTEN}\s*(?:$|[.!?]|[,;]?\s*(?:and|but|plus|with|then|so|all in|all-in|flat|to start|total|billed|starting|from|minimum|month to month|if|as|because|since|which|not|no|now|today|instead|when|depending|give or take|or|okay|ok|right|yes|it is\b|works?|would (?:work|do it|cover|be (?:fair|right|my|the|enough))|is (?:fair|fine|my|the|where|what i|right|good)|covers|gets|on (?:top|a|the first|average)|once|one[- ]time|up ?front|cash|in (?:total|all|cash|advance|fees?)|until|through|after|before|over|a flat|per|\d+|half a|one|two|three|four|five|six|seven|eight|nine|ten|twelve|thirty|sixty|ninety)\b|[,;]?\s*for (?:this|that|it|you|everything|all|months?|the (?:${PIECE_NOUN}|retainer|first|next|whole|full|\w+ (?:seat|role|work|scope))|a (?:minimum|\w+ (?:seat|role))|(?:\d+|half|one|two|three|four|five|six|nine|twelve)\b)|[,;]\s*(?:um|uh|like|honestly|roughly|i|we|you|it|that's|this)\b)`);
const WOULD_BE = /\b(?:it|that|this)(?:'d| would|'ll| will)(?: \w+)? (?:be|run|cost|come)\b|^\W*(?:how )?(?:would|does|about)\b|\bwhat if\b|\bhow about\b|\bmeet in the middle\b|\bcall it\b|\blet's (?:say|call|do|make)\b/;
const OURS = /\b(?:my|our|the) (?:monthly |flat )?(?:fee|retainer|rate|price)\b|\bi (?:charge|bill|price)\b|\bi(?:'d| would) (?:be|do|come in|charge)\b|\bfee\b|\bretainer\b|\bcommercials\b/;
const WHEN = /^\W*(?:(?:from|until|after|for|in|by|over|starting)\s+(?:(?:that|then|now|on|the|first|next|months?|days?|weeks?|years?|half|a|an|this|you|week|phase|scope|work|role|seat|start|one|two|three|four|five|six|january|february|march|april|may|june|july|august|september|october|november|december)\s+){1,7}|(?:today|these days|right now|now|currently)\s+)(?=(?:it|that|i|we)\b)/;

interface Place {
  /** The turn's sentences before this one, then the last of the turn before. */
  prior: string;
  before1: string;
  asked: string;
  haggling: boolean;
  bare: boolean;
  reply: string;
  /** Another thing's price was just on the table. */
  elsewhere: boolean;
  full: string;
  cad: boolean;
  asks: boolean;
  /** Nothing was said before that "it" could stand for. */
  fresh: boolean;
  /** The end of what the other person had just said. */
  topic: string;
}
/** Is this figure this work's fee? "own": the words say so. "open": nothing says so, nothing speaks against it. null: it is something else's. */
function proofOf(before: string, after: string, p: Place): "own" | "open" | null {
  const lead = `${plainly(before).replace(/,\s*$/, "")} `;
  const smooth = lead.replace(/,/g, "");
  // "After that it's", "for the first three months it's": when, not what.
  const clause = /[,;:]\s*$/.test(plainly(before)) ? " " : `${ownClause(lead).trim().replace(WHEN, "")} `;
  // Money crossing something: "across clients", "into content", "in signups".
  if (GOES.test(after) || LEAST.test(after) || FOR_OTHER.test(after)) return null;
  const theirs = /\b(?:your|their|his|her|its)\s+(?:\w+\s+){0,2}$/.test(lead);
  if (T_FEE.test(after) && !theirs && (P_BARE.test(clause) || P_BARE.test(lead) || /\b(?:an?|the|charge|do)\s*$/.test(lead))) return "own";
  const against = SPENT.test(lead.replace(/\bi(?:'d| would)? (?:usually |normally )?(?:charge|bill)\b|\byou(?:'d| would)(?: be)? pay(?:ing)?\b|\bit(?:(?:'ll| will|'d| would)(?: \w+)? cost| costs)\b|\byou pay me\b/g, ""));
  // A question about something else was asked: only words that can't be the answer to it count.
  const oursAsked = ASKS_OURS.test(p.asked) && !ASKS_ANOTHER.test(p.asked);
  const elseAsked = !!p.asked && !oursAsked && (/\b(?:what|how|who|which|where)\b/.test(p.asked) || COUNTED.test(p.asked));
  const unclaimed = P_THE.test(lead) && !/\bmy\b|\bour\b/.test(lead) && !p.haggling && !oursAsked && !TERMS.test(p.full);
  if (unclaimed) return null;
  if (P_WE_ARE.test(smooth) && !p.haggling && !oursAsked) return null;
  if (P_FEE.test(clause) || P_FEE.test(smooth)) {
    if (p.asks && !/\b(?:my|our)\b/.test(lead)) return null;
    if (/\b(?:your|their|his|her|its|\w+'s)\s+(?:\w+\s+){0,2}(?:fees?|retainer|price|pricing|rate|number|quote)\b/.test(lead) && !/\byour (?:investment|fee|monthly fee)\b/.test(lead)) return null;
    return /\b(?:retainer|fee|rate|price|number|quote) (?:for|of|on) (?:your|their|the) (?!first |\w+ (?:seat|role|work|scope))/.test(lead) ? null : "own";
  }
  if (/\bwhat i(?:'d)? (?:charge|ask|bill|need|quote)(?: \w+){0,3} is\s+(?:about |around |just )?\$?\s*$/.test(lead)) return "own";
  if (P_YOU.test(smooth) && !against) return "own";
  if (elseAsked && !/\bi(?:'d| would)? (?:charge|bill)\b/.test(lead)) return null;
  if (P_FIRST.test(smooth)) return against && !P_FIRST.test(clause) ? null : /\bi(?:'d| would) (?:say|have|think)\b/.test(clause) && against ? null : "own";
  if (P_TIME.test(smooth) && !against) return "own";
  if (/\b(?:diagnostic|assessment|audit|workshop|kick ?-?off|set ?-?up|deposit)\b/.test(smooth) && !against && (P_IT.test(clause) || P_BARE.test(clause)) && !/\b(?:your|their)\b/.test(smooth)) return "own";
  if (/\badd[- ]?on\b[\w\s-]{0,40}\b(?:at|for|is|would be)\s*\$?\s*$/.test(lead) && !against) return "own";
  if (P_SCOPE.test(smooth) || P_SCOPE.test(clause)) return against || /\b(?:your|their)\b/.test(lead) ? null : p.elsewhere ? "open" : "own";
  const it = P_IT.test(clause) || P_IT.test(smooth);
  const empty = P_BARE.test(clause) || P_BARE.test(smooth) || /\b(?:days?(?: a week)?|months?|weeks?|flat|a month|(?:months?|days?(?: a week)?|weeks?)(?: deal| term| engagement| minimum| commitment)? (?:at|for)|cash|commercials|total|once|one[- ]time|mornings|afternoons|(?:mon|tues|wednes|thurs|fri)days?)\W*$/.test(clause);
  if (!it && !empty) return null;
  const would = WOULD_BE.test(lead);
  if (against || !CLEAN.test(after) || (p.asks && !p.haggling && !would)) return null;
  if (oursAsked) return "own";
  // "Google, five thousand a month": the word before the comma is what it is for.
  if (!it && !P_BARE.test(smooth) && !clause.trim() && !OURS.test(smooth) && !/\b(?:days?|weeks?|months?|mornings|afternoons|once|total|cash|flat|commercials|first|scope|work)\W*$/.test(smooth) && !p.haggling) return null;
  // The rest of the sentence already named the fee.
  if (/\b(?:my|our|the) (?:monthly |flat )?(?:fee|retainer|rate|price)\b|\bi (?:charge|bill|price)\b|\bi(?:'d| would) (?:be|do|come in|charge)\b|\bcommercials\b/.test(smooth) && !/\bbefore my fee\b/.test(smooth)) return "own";
  if (p.haggling) return "own";
  if (p.elsewhere) return null;
  const talk = `${p.before1} ${p.prior}`;
  if (/\b(?:my|the|our|your) (?:fees?|retainer|rates?|pric(?:e|ing)|commercials)\b|\bso,? fee\b|\bprice this\b|\bi charge\b|\bhow i work\b/.test(talk) && !/\bseparate\b/.test(talk)) return "own";
  if (SPENT.test(talk) && !TERMS.test(p.full)) return "open";
  if (TERMS.test(p.full) || TERMS.test(p.prior)) return "own";
  if (p.bare && (COUNTED.test(p.full) || COUNTED.test(talk))) return null;
  if (would && p.cad) return "own";
  // The first thing said about money, and nothing before it that "it" could be.
  if (p.cad && p.fresh) return "own";
  // "It is eighteen thousand five hundred a month.", whole, in the member's own turn, with no other cost in the talk just before.
  if (p.cad && !p.bare && /\bit(?: is|'s) (?:\w+ )?\$?\s*$/.test(lead) && !p.asks && !SPENT.test(`${talk} ${p.topic}`) && !REVENUE.test(p.topic.replace(/\b(?:pipeline|quota|target) (?:reviews?|meetings?|calls?|hygiene|setting)\b/g, ""))) return "own";
  if (NO.test(p.reply) || FEE.test(talk)) return p.cad ? "own" : "open";
  return p.cad || !p.bare ? "open" : null;
}

/** Every price said, read by rules: whole money, and thousands said short ("twelve a month") only where the talk is plainly about the fee. */
function mentionsIn(turns: Turn[], sides: Map<string, Side>): Mention[] {
  const out: Mention[] = [];
  const texts = turns.map((t) => low(t.text));
  const sents = texts.map(sentencesIn);
  const lastOf = (k: number, n: number) => (k >= 0 ? sents[k].slice(-n).map((x) => x.text.slice(-300)).join(" . ") : "");
  const firstOf = (k: number, n: number) => (k < turns.length ? sents[k].slice(0, n).map((x) => x.text.slice(0, 300)).join(" . ") : "");
  let elsewhere = -9;
  for (let k = 0; k < turns.length && out.length < PRICES; k++) {
    const side = sides.get(turns[k].who) ?? "unknown";
    // The last question put by somebody else, through a nod.
    let asked = "";
    for (let j = k - 1; j >= Math.max(0, k - 2); j--) {
      if (turns[j].who === turns[k].who && turns[j].who) continue;
      if (FILLER.test(texts[j].slice(0, 200))) continue;
      const s = sents[j][sents[j].length - 1];
      if (s && (s.asks || /^\W*(?:so |and |ok |okay )?(?:what|how)\b|\bgive me a\b|\bballpark\b/.test(s.text))) asked = s.text.slice(-300);
      break;
    }
    for (let q = 0; q < sents[k].length && out.length < PRICES; q++) {
      const s = sents[k][q];
      const found: Mention[] = [];
      const figs = figuresOf(s.text).slice(0, 12);
      const base = turns[k].index + s.index;
      const undo = side === "client" ? -1 : s.text.search(TAKEN_BACK);
      if (!figs.length && undo < 0) continue;
      const prior = sents[k].slice(Math.max(0, q - 2), q).map((x) => x.text.slice(-300)).join(" . ");
      const next = sents[k].slice(q + 1, q + 3).map((x) => x.text.slice(0, 300)).join(" . ");
      const shorts = new Set<number>();
      for (const f of figs) {
        const rest = s.text.slice(f.end, f.end + 300);
        const pre = s.text.slice(Math.max(0, f.index - 300), f.index);
        // "Fifteen." "A month?" "Yes.", and "fifteen for the first six months".
        const cad = CADENCE.find(([re]) => re.test(rest))?.[1] ?? (/^\W{0,4}$/.test(rest) && [1, 2].some((d) => /^\W{0,4}(?:so )?(?:a|per) month\W{0,4}$/.test((texts[k + d] ?? "").slice(0, 40))) ? "monthly" : /^\s+for (?:the )?(?:first |next )?(?:\d+|[a-z]+) months?\b/.test(rest) ? "monthly" : null);
        const rate = cad === "hourly" || cad === "daily";
        if (MADE_AFTER.test(rest) || MADE_BEFORE.test(pre)) continue;
        let amount: number;
        let upTo = f.upTo;
        if (!f.bare) {
          if (!f.sure) continue;
          amount = f.value;
          const again = out.concat(found).some((x) => x.amount === Math.round(amount));
          const plain = /\$|\b(?:dollars?|bucks|grand)\b|\d\s?k\b|\bk$/.test(s.text.slice(f.index, f.end)) || /^\s?(?:dollars?|bucks|usd)\b/.test(rest);
          if (!plain && !cad && !AFTER_BARE.test(rest)) continue;
          if (side === "client" && !plain && !cad && !again && !FEE.test(`${pre} ${rest}`) && !COUNTERS.test(pre) && !P_BARE.test(plainly(ownClause(pre)))) continue;
          if (!plain && COUNTED_AFTER.test(rest)) continue;
          if (amount < 500 && !rate) continue;
        } else {
          amount = f.small && rate ? f.small : rate ? (f.value >= 40 ? f.value : NaN) : f.value * 1000;
          if (!Number.isFinite(amount) || (!rate && (amount < 2000 || amount > 99_999))) continue;
          if (upTo) upTo *= 1000;
          if (/^\$/.test(s.text.slice(f.index, f.index + 1)) && !cad) continue;
          if (!cad && !AFTER_BARE.test(rest)) continue;
          if (DOES.test(pre) && !/\b(?:fees?|retainers?|pric(?:e|ing)|rates?|charge|budget|dollars?|pay|cost)\b/.test(`${pre} ${rest}`)) continue;
        }
        if (amount > 10_000_000 || /^\W{0,3}(?:each|apiece|a (?:head|seat|trip|user|rep|piece)|per (?!month|quarter|year|hour|day|week|annum)\w+)\b/.test(rest)) continue;
        if (f.bare) shorts.add(base + f.index);
        found.push({ index: base + f.index, end: base + f.end, amount: Math.round(amount), ...(upTo ? { upTo: Math.round(upTo) } : {}), cadence: cad, turn: k, sent: s.text, asks: s.asks, before: pre, after: rest, tail: rest, prior, stance: "offered", proof: "open", soft: !!upTo, echo: false });
      }
      // Each price's own words: the talk between two prices belongs to the first up to a join, then to the next.
      const cut = (from: string) => {
        const c = CADENCE.map(([re]) => from.match(re)?.[0].length ?? 0).reduce((a, b) => Math.max(a, b), 0);
        const j = from.slice(c).search(/[,;]|\s(?:plus|and|with|but|or|then|versus|so)\s/);
        return j < 0 ? from.length : c + j;
      };
      for (let i = 0; i < found.length; i++) {
        const m = found[i];
        const nx = found[i + 1];
        if (nx) {
          const mid = s.text.slice(m.end - base, nx.index - base);
          const at = cut(mid);
          m.after = m.tail = mid.slice(0, at);
          nx.before = mid.slice(at);
        } else m.tail = m.after.slice(0, cut(m.after));
      }
      for (let f = 0; f < found.length; f++) {
        const m = found[f];
        const bare = shorts.has(m.index);
        const own = `${m.before} ${m.tail}`;
        const near = s.text.slice(Math.max(0, m.index - base - 60), m.index - base);
        m.foreign = FOREIGN_NEAR.test(`${m.before.slice(-24)}${s.text.slice(m.index - base, m.end - base)}${m.after.slice(0, 40)}`);
        const was = /\b(?:was|were|used to be)\s*(?:at |about |around )?\$?$/.test(near) && !/\bif it (?:was|were)\s*$/.test(near) && side !== "client";
        if (was || COMPARED.test(near)) continue;
        if (ELSEWHERE.some((re) => re.test(own)) || /\bwhich was wrong\b|\bit's (?:old|out of date)\b/.test(m.after)) {
          elsewhere = k;
          continue;
        }
        const floor = FLOOR.test(near);
        const roof = CEILING.test(near);
        const optional = OPTIONAL.test(own) || (found.length === 1 && OPTIONAL.test(m.sent));
        const known = f ? out.concat(found.slice(0, f)) : out;
        const earlier = known.filter((x) => x.amount === m.amount && !x.upTo);
        const haggling = known.some((x) => x.turn >= k - 8 && !x.foreign && x.proof === "own" && m.amount >= x.amount * 0.4 && m.amount <= x.amount * 2.5);
        const place: Place = { prior, before1: turns[k - 1]?.who === turns[k].who && turns[k].who ? lastOf(k - 1, 1) : "", asked: q === 0 || (q === 1 && sents[k][0].text.length <= 60) ? asked : "", haggling, bare, reply: `${next} . ${firstOf(k + 1, 2)}`, elsewhere: elsewhere >= k - 1, full: s.text.slice(0, 600), cad: !!m.cadence, asks: m.asks, topic: q === 0 ? lastOf(k - 1, 2) : "", fresh: !prior && (k === 0 || texts.slice(Math.max(0, k - 2), k).every((t) => FILLER.test(t.slice(0, 200)) || /^\W*(?:hi|hey|hello)\b/.test(t))) };
        if ((/\bif\b(?! (?:that|this|it) (?:works|helps|'s))/.test(m.before) && !optional && !/\bwhat if\b/.test(m.before)) || USUAL.test(m.before) || (BESIDE.test(own) && !optional)) m.soft = true;
        if (/^\W{0,3}(?:-?ish\b|or so\b)/.test(m.tail) || /\b(?:somewhere|maybe|perhaps|possibly|might be|not sure)\b[^,]*$/.test(near) || /\bor\W{0,2}$/.test(near)) m.soft = true;
        m.cond = /^[^,]*\b(?:if|as long as|provided|assuming)\b(?! (?:that|this|it) (?:works|helps|'s ok))/.test(m.tail);
        if (side === "client") {
          const met = earlier.find((x) => sides.get(turns[x.turn].who) !== "client" || x.echo || x.stance === "refused");
          m.proof = "own";
          if (REFUSES_IT.test(m.before)) {
            if (floor) continue;
            m.stance = roof ? "budget" : "refused";
            // "We can't go above twelve" turns down the fifteen before it.
            if (roof) for (const x of out) if (x.amount > m.amount && x.stance === "offered" && sides.get(turns[x.turn].who) !== side && pieceOf(x) < 0) (x.stance = "refused"), (x.set = k);
          } else if (met && !m.asks && (CLEARED.test(m.before) || CLEARED_AFTER.test(m.tail))) m.stance = "agreed";
          else if (TURNED_DOWN.test(m.tail) || WAVED.test(m.tail)) m.stance = "refused";
          else if (met && !m.asks && (SAYS_YES.test(m.before) || FITS.test(m.tail) || /\bwe can do\b/.test(m.before))) m.stance = "agreed";
          else if ((YOU_SAID.test(m.before) && !/\bif we said\b/.test(m.before)) || /\b(?:come|go|get|move) down\b.*\bfrom\s*\$?$/.test(m.before)) m.echo = true;
          else if (roof || BUDGET.test(own)) m.stance = "budget";
          else if (floor) continue;
          else if (P_BARE.test(plainly(m.before)) && NO.test(next)) m.stance = "refused";
          else if (m.asks && m.cadence && (P_IT.test(plainly(m.before)) || /\bso\W*$/.test(m.before)) && !COUNTERS.test(own)) m.echo = true;
          else if ((COUNTERS.test(own) || (haggling && (SAYS_YES.test(m.before) || FITS.test(m.tail) || P_BARE.test(plainly(ownClause(m.before)))))) && !SPENT.test(m.before.replace(/\b(?:pay|spend)\b/g, ""))) m.stance = "asked";
          else {
            elsewhere = k;
            if (!m.cadence || SPENT.test(m.before)) continue;
            (m.stance = "asked"), (m.proof = "open");
          }
          if (bare && !BUDGET.test(own) && !haggling && !FEE.test(`${s.text} ${prior}`) && COUNTED.test(`${s.text} ${prior} ${lastOf(k - 1, 2)}`)) continue;
        } else {
          const theirs = earlier.find((x) => sides.get(turns[x.turn].who) === "client");
          const yesNow = COMMITS.test(m.before) || COMMITS.test(m.tail) || FITS.test(m.tail);
          if (REFUSES_IT.test(m.before)) {
            if (floor || roof || (!earlier.length && side === "member")) continue;
            m.stance = "refused";
            m.proof = "own";
          } else if (TURNED_DOWN.test(m.tail) && earlier.length) (m.stance = "refused"), (m.proof = "own");
          else if (WAVED.test(m.tail) || floor || roof || TURNED_DOWN.test(m.tail)) continue;
          else if (side === "unknown" && earlier.length && !m.asks && (CLEARED.test(m.before) || CLEARED_AFTER.test(m.tail))) (m.stance = "agreed"), (m.proof = "own");
          else if (side === "unknown" && BUDGET.test(own)) (m.stance = "budget"), (m.proof = "own");
          else {
            const proof = m.foreign ? "open" : proofOf(m.before, m.after, place);
            if (!proof) {
              if (!/\b(?:fees?|retainer|set ?-?up|discount|waive)\b/.test(m.before)) elsewhere = k;
              continue;
            }
            m.proof = proof;
            m.own = proof === "own";
            if (theirs) {
              // The client's own figure, said back: only a yes makes it the price.
              const after = sents[k][q + 1];
              const committed = yesNow || (!!after && !after.asks && (YES.test(after.text) || /^\W*(?:let's (?:start|go|do)|deal|done)\b/.test(after.text)));
              const saidBack = P_BARE.test(plainly(ownClause(m.before))) || P_IT.test(plainly(m.before));
              if (m.cond) m.soft = true;
              else if (!m.asks && (committed || !saidBack)) m.stance = "agreed";
              else m.echo = theirs.stance !== "refused";
            } else if (side === "unknown" && earlier.length && !m.asks && (CLEARED.test(m.before) || CLEARED_AFTER.test(m.tail) || FITS.test(m.tail) || SAYS_YES.test(m.before))) m.stance = "agreed";
          }
        }
        out.push(m);
      }
      // Taken back in the same breath or later: "forget I said that", "don't hold me to that".
      if (undo >= 0) for (const m of out) if (m.stance !== "refused" && m.stance !== "agreed" && m.turn >= k - 4 && (sides.get(turns[m.turn].who) ?? "unknown") === side && m.index < base + undo) m.back = true;
    }
    // "You said twelve a month. That works for us": the yes is in the same breath.
    for (const m of out)
      if (m.turn === k && m.echo && side === "client") {
        const then = sents[k].filter((x) => turns[k].index + x.index > m.index).slice(0, 2);
        if (then.some((x) => !x.asks && YES.test(x.text) && !MAYBE.test(x.text.replace(YES, ""))) && !LATER.test(then.map((x) => x.text).join(" . "))) (m.stance = "agreed"), (m.echo = false);
      }
    settle(turns, texts, sents, sides, out, k);
  }
  lastWord(out);
  return out;
}
const MADE_AFTER = new RegExp(`^${HOW_OFTEN}\\W{0,4}(?:(?:in|of|worth of) )?(?:new |net |annual |monthly |net new |recurring ){0,3}${REVENUE.source}`);
const MADE_BEFORE = new RegExp(`${REVENUE.source}\\W{1,3}(?:(?:is|are|was|were|of|at|about|around|near|hit|from|to|by|has|have|sat|sits|target|goal|roughly|only|just|still|like|a|the)\\W{1,3}){0,6}\\$?$`);
const COUNTED_AFTER = new RegExp(`^\\W{0,3}(?:\\w+\\W+)?${COUNTED.source}`);
const DOES = /\b(?:clos(?:e|ed|ing)|book(?:ed|ing)?|r[ua]n(?:ning)?|ship(?:ped|ping)?|hir(?:e|ed|ing)|see(?:ing|s)?|write|do(?:ing)? about|land(?:ed|ing)?|sign(?:ed|ing)?|los(?:e|t|ing)|onboard(?:ed|ing)?|interview(?:ed|ing)?|host(?:ed|ing)?|publish(?:ed|ing)?|s[ea]nd?(?:ing|t)?|handl(?:e|ed|ing)|w[io]n(?:ning)?|add(?:ed|ing)?|visit(?:ed|ing)?)\s+(?:about |around |maybe |like |roughly |only ){0,2}$/;
const OPTIONAL = /\b(?:optional|add[- ]?on|if you want(?: (?:it|that|one))?(?=\W*$|\W+(?:for|at))|could add|can add)\b/;
const TAKEN_BACK = /\b(?:forget (?:that|it|i said|what i said)|scratch that|strike that|never ?mind (?:that|the number)?|ignore that|disregard|hold off on|(?:let me |want to |need to |have to )(?:rethink|redo|rework|run the numbers)|i misspoke|(?:that|it) was wrong|that's wrong|(?:don't|do not) (?:quote|hold) me|take that back|scrap that|or (?:was|is) (?:that|it)\b|let me check\b|actually,? no\b(?!,? (?:\$|\d|make|call|let's|it's|twelve|ten|eleven|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|nine|eight|seven|six|five|four|three))|let me (?:send you|get back|come back|look again|think again|check (?:that|the number))|that's (?:old|out of date))\b/;
/** Which piece of the deal a price is for, so five thousand for the kickoff and five thousand a month stay two things. */
const pieceOf = (m: Mention): number => PIECE.slice(0, 6).findIndex(([say]) => say.test(`${m.before} ${m.tail}`));
/** The last word on an amount decides: a yes after a no is a yes, and a no after a yes is a no. Naming it again undoes neither, except that the member putting it back opens it. */
function lastWord(ms: Mention[]): void {
  const groups = new Map<string, Mention[]>();
  for (const m of ms)
    if (!m.upTo) {
      const key = `${m.amount}/${pieceOf(m)}`;
      const g = groups.get(key);
      if (g) g.push(m);
      else groups.set(key, [m]);
    }
  for (const g of groups.values()) {
    let last: Mention | null = null;
    for (const m of [...g].sort((a, b) => (a.set ?? a.turn) - (b.set ?? b.turn) || a.index - b.index)) if (m.stance === "agreed" || m.stance === "refused" || (last?.stance === "refused" && m.stance === "offered" && !m.echo)) last = m;
    if (last && last.stance !== "offered") for (const m of g) (m.stance = last.stance), (m.proof = last.stance === "agreed" ? "own" : m.proof);
  }
}
/** The member saying the client's figure is theirs too. */
const MATCHES = /\b(?:match(?:es)? (?:my|our|what i)|that's (?:exactly |also |right at |just )?(?:my (?:fee|rate|price|number|retainer|figure)|what i(?:'d)? (?:charge|had|ask|would|need|want))|(?:the )?same (?:number|figure|amount|as (?:my|mine|what i))|exactly (?:my|what i)|in line with (?:my|what i)|lines up|we're aligned|right (?:at|on) my)\b/;
/** "Correct." to a price put as a question. */
const CONFIRMS = /^\W*(?:(?:yes|yeah|yep|yup|oh|well|sure|that's|it's|it is|that is)\W+){0,3}(?:correct|right|exactly|indeed|spot on|bingo|it|you(?:'ve)? got it|yes|yeah|yep|yup|agreed|deal|done)\b/;

const YES = /\b(?:(?:that|this|it|that one|that number|all of (?:that|it)|both)(?:'ll| will| would| should)? works?|works for (?:us|me)|(?:it's a|you(?:'ve| have) (?:got )?a|we have a) deal|^\W*(?:okay |ok |great |perfect |alright |fine )?(?:deal|agreed|done|sold)\b|(?:let's|we'll|i'll|we will|i will) (?:just )?(?:do|take|sign) (?:it|that|this)|let's go(?: ahead)?(?: with (?:that|it|this))?|(?:we|i) (?:can|could|'ll|will) (?:do|live with|work with|take|make|sell) (?:that|it|this)|sounds (?:good|fair|great|reasonable|right)|(?:that|it)(?:'s| is| seems| feels| sounds) (?:\w+ )?(?:fine|fair|good|great|perfect|reasonable|doable|okay|ok|acceptable)|(?:happy|good|fine|okay|ok|comfortable) (?:with (?:that|it|this)|by me)|we're (?:in|good)\b|we accept|i accept|you're hired|consider it done|send (?:me|over|it|us)\b.{0,30}\b(?:sign|paperwork|contract|over)|i'll sign|where do i sign|book it|(?:shake|go) on it|no (?:problem|objection|issue)s?(?: with (?:that|it))?)\b/;
const MAYBE = /\b(?:not|never|if|once|unless|until|have to|need to|let me|think about|get back|depends|maybe|probably|might|almost|except|but|although|though|would be|assuming|provided)\b|n't\b/;
const LATER = /\b(?:check|run (?:it|this|that)|talk|ask|confirm|clear|take (?:it|this|that))\b.{0,30}\b(?:with|by|to|past)\b|\bthink (?:about|on|it over)|\bget back to you\b|\bsign[- ]?off\b|\bapproval\b|\bsleep on\b/;
const NO = /(?<!\bnot )(?<!n't )(?<!\bnever )\b(?:(?:too|bit|little|pretty|really|awfully|very|quite|so) (?:much|high|rich|expensive|steep|pricey)|(?:that|this|it)(?:'s| is) (?:\w+ )?(?:steep|high|a lot|pricey|expensive|a stretch|a no\b|a non-?starter|a deal ?breaker)|(?:can't|cannot|couldn't|won't|can not|not going to|unable to) (?:do|afford|justify|swing|stretch to|manage|approve|pay|accept|make) (?:that|it|this)\b|can't (?:get there|go that (?:high|low)|stretch|afford)|no way|out of (?:our |the )?(?:budget|range|reach|question)|(?:over|above|beyond|outside) (?:our |the |my )?(?:budget|range|what we)|(?:that|this|it) (?:won't|doesn't|wouldn't|isn't going to|can't|is not going to|will not|does not)(?: really| quite)? (?:work|fly|happen|be possible)|hard no|have to pass|let's pass|not (?:doable|feasible|possible|a chance|going to (?:work|fly|happen))|way (?:over|above|beyond)|we(?:'ll| will|'d) pass|hard pass|no chance|non-?starter|deal ?breaker|walk away|(?:more|higher) than (?:we|i|what)|(?:don't|do not) think (?:that|it|this)(?:'s| is|'ll| will)? (?:works?|going to work|work|doable|possible))\b/;
/** Short of a no, and no yes either: the price is still to be settled. */
const COLD = /\b(?:no|nope|not|never|nobody|can't|cannot|couldn't|won't|wouldn't|unfortunately|afraid|ouch|oof|yikes|ooh|whoa|wow|gulp|hoping for|had in mind|were thinking|was thinking|expecting|half that|double|triple|less|lower|cheaper|sharpen|discount|negotia\w+|do better|better (?:price|number|rate)|best (?:price|you can)|come down|wiggle|flexib\w+|talk about (?:that|it|the price|the number)|otherwise|maybe|joke|kidding|seriously?|that much|we'll see|pass|steep|high|expensive|a lot|budget)\b|n't\b/;
const WARM = /\b(?:in line with|as expected|not bad|no problem|no worries|expected more|not too bad|more than fair|won't be a problem|(?:less|lower|better) than i (?:thought|expected|feared))\b/;
/** A word on it that says nothing against it. */
const NEUTRAL = /\b(?:makes sense|helpful|good to know|clear|noted|understood?|i (?:see|hear you|follow)(?=\W*$|,)|thought|figured|expected|like (?:it|that)|love (?:it|that)|remember|think about|get back|check|need to (?:ask|run|talk|check)|have (?:a|one|another|two)|wonder|guess(?:ed)?)\b/;
const GOOD = /\b(?:good|great|perfect\w*|fantastic|brilliant|lovely|excellent|cool|nice|sure|alright|all right|fine|you're on|worth|lets?|amazing|awesome|wonderful|super|deal|agreed|done|yes|absolutely|when|start|send|bravo)\b/;
const FILLER = /^(?:\W{0,4}(?:um+|uh+|hm+|mm+|mhm|mm-hm+|yeah|yep|okay|ok|right|sure|so|well|oh|ah|got it|i see|i hear you|interesting|makes sense|cool|thanks|thank you|understood|noted|fair enough|sorry,? go on|go on)\b){1,8}\W{0,8}$/;
const A_MONTH = /^\W{0,4}(?:yes\W+|per |a )?(?:month|quarter|year)?\W{0,4}$/;
const PIECE: [RegExp, RegExp][] = [
  [/\bkick ?-?off\b/, /\bkick ?-?off\b/],
  [/\bdeposit\b|\bup ?front\b/, /\bdeposit\b|\bup ?front\b|\bat signing\b/],
  [/\bdiagnostic\b|\bassessment\b|\baudit\b/, /\bdiagnostic\b|\bassessment\b|\baudit\b/],
  [/\bset ?-?up\b/, /\bset ?-?up\b/],
  [/\bworkshops?\b/, /\bworkshops?\b/],
  [/\badd[- ]?on\b/, /\badd[- ]?on\b|\boptional\b/],
  [/\bretainer\b|\bmonthly\b/, /\bretainer\b|\ba month\b|\bmonthly\b|\bper month\b/],
];
/** What a price is for, when it says ("one day", "option two", "advisory"): a price for another shape of work doesn't replace the first. */
const SCOPE = /\b(?:half a|one|two|three|four|five|\d(?:\.\d)?)(?: and a half)?(?= days?\b)|\b(?:option|tier|package|plan) (?:one|two|three|[abc123])\b|\b(?:advisory|hands-on|lighter|full(?:er)?|smaller|part[- ]time)\b|\byear (?:one|two|three|\d)\b/g;
const scopesIn = (s: string): string[] => s.match(SCOPE) ?? [];
const scopeOf = (m: Mention, asked = ""): string => {
  const own = scopesIn(`${m.before} ${m.tail}`);
  const all = scopesIn(m.sent);
  return (own.length ? own : new Set(all).size === 1 ? all.slice(0, 1) : scopesIn(asked)).join("|");
};
/** The question a turn answers, with "And two?" read as days. */
const askedBefore = (sents: Sentence[][], k: number): string => {
  const s = k > 0 ? sents[k - 1][sents[k - 1].length - 1] : undefined;
  return s?.asks ? s.text.replace(/\b(one|two|three|four|five)\s*$/, "$1 days") : "";
};
/** An answer with no figure in it ("yes, that works", "that's too much") settles the prices the other side just put. */
function settle(turns: Turn[], texts: string[], sents: Sentence[][], sides: Map<string, Side>, all: Mention[], k: number): void {
  if (!all.length || !sents[k].length) return;
  const mine = sides.get(turns[k].who) ?? "unknown";
  const other = (j: number) => (turns[j].who ? (mine !== "unknown" ? (sides.get(turns[j].who) ?? "unknown") !== mine : turns[j].who !== turns[k].who) : j !== k);
  const nod = (j: number) => texts[j].length < 120 && (FILLER.test(texts[j]) || A_MONTH.test(texts[j]));
  const back = Math.max(0, k - 40);
  let j = k - 1;
  while (j >= back && (!other(j) || nod(j))) {
    // This side already answered with more than a nod: the prices before that are not what is being answered, unless this is a second thought.
    if (!nod(j) && turns[k].who) return secondThought(turns, texts, sents, all, k, other, nod);
    j--;
  }
  const block = new Set<number>();
  for (; j >= back && (turns[j].who ? other(j) || nod(j) : !block.size); j--) block.add(j);
  const open = all.filter((m) => block.has(m.turn) && m.turn < k && m.stance !== "refused" && m.stance !== "agreed" && !m.back);
  const first = sents[k].slice(0, 3);
  // Two prices for two shapes of work, and one of them picked: "Let's go with the two days", "Option one, please".
  if (mine !== "member") {
    const near = all.filter((m) => m.turn < k && m.turn >= k - 6 && !m.upTo && !m.back && m.stance === "offered" && !m.echo && m.proof === "own");
    const shape = (m: Mention) => scopeOf(m, askedBefore(sents, m.turn));
    const shapes = near.filter(shape);
    if (new Set(shapes.map(shape)).size > 1 && !first.some((s) => s.asks)) {
      const text = first.map((s) => s.text).join(" . ").slice(0, 300);
      const picks = new Set(scopesIn(/\bdays?\b/.test(text) ? text : text.replace(/(?<!(?:option|tier|package|plan) )\b(one|two|three|four|five)\b/g, "$1 days")));
      const hit = picks.size === 1 && !MAYBE.test(text) ? shapes.filter((m) => shape(m).split("|").includes([...picks][0])) : [];
      if (hit.length === 1) {
        (hit[0].stance = "agreed"), (hit[0].set = k);
        return;
      }
    }
  }
  if (!open.length) return secondThought(turns, texts, sents, all, k, other, nod);
  const askedLast = open.filter((m) => m.asks && !m.upTo);
  let answered = false;
  for (let i = 0; i < first.length; i++) {
    const s = first[i];
    if (s.asks) continue;
    const hasPrice = all.some((m) => m.turn === k && m.index >= turns[k].index + s.index && m.index < turns[k].index + s.index + s.text.length);
    const named = PIECE.filter(([say]) => say.test(s.text)).map(([, is]) => is);
    const about = (m: Mention) => !named.length || named.some((is) => is.test(`${m.before} ${m.tail}`));
    const clause = (hasPrice ? s.text.split(/,|\bbut\b/)[0] : s.text).slice(0, 300);
    // "So you're at fifteen a month?" "Correct.": the member's own price, said by the client.
    const put = open.filter((m) => m.echo && m.asks);
    if (i === 0 && put.length && mine !== "client" && CONFIRMS.test(clause) && !NO.test(clause)) {
      for (const m of put) (m.echo = false), (m.stance = "agreed"), (m.proof = "own"), (m.by = k), (m.set = k);
      return;
    }
    if (NO.test(clause) || (named.length > 0 && /\b(?:skip|drop|leave out|don't need|do not need|without|hold off on|pass on|not the)\b/.test(clause)) || (i === 0 && /^\W*(?:no|nope|absolutely not|no thanks?|no,? sorry|sorry,? no|god no|not a chance|not really|not at all)\W*$/.test(clause)) || (i === 0 && askedLast.length && /^\W*(?:no|nope|sorry|unfortunately not|not really)\b/.test(clause))) {
      for (const m of open.filter(about)) (m.stance = "refused"), (m.set = k);
      answered = true;
      // "The retainer works. The kickoff is too much": each piece has its own answer.
      if (named.length) continue;
      return;
    }
    const pieceYes = named.length > 0 && /\b(?:works?|(?:is|sounds|looks) (?:totally |all )?(?:fine|good|great|fair|okay|ok|reasonable))\b/.test(clause);
    const matches = mine !== "client" && MATCHES.test(clause) && !/\b(?:not|never|nowhere|below|half)\b|n't\b/.test(clause);
    const yes = YES.test(clause) || pieceYes || matches || (i === 0 && askedLast.some((m) => !m.echo) && /^\W*(?:yes|yep|yeah|absolutely|sure|definitely|of course|it does|it would|i can|i could|we can|we could)\b/.test(clause));
    if (!yes) continue;
    if (MAYBE.test(clause.replace(YES, "")) || /\b(?:not|n't)\b/.test(clause.match(YES)?.[0] ?? "") || LATER.test(first.slice(i).map((x) => x.text).join(" . ").slice(0, 600))) return;
    // What the yes is about, when it names something else ("that works for the start date").
    if (/\b(?:start date|date|(?:mon|tues|wednes|thurs|fri)day|january|february|march|april|june|july|august|september|october|november|december|schedule|time|term|notice)\b/.test(clause) && !FEE.test(clause)) continue;
    let hit = open.filter((m) => about(m) && !m.upTo && !m.echo);
    const main = hit.filter((m) => pieceOf(m) < 0 && !phased(m));
    // Two prices for the same thing were open: the yes doesn't say which.
    if (new Set(main.map((m) => m.amount)).size > 1) {
      const end = main[main.length - 1];
      const together = main[0].turn === end.turn && !corrects(end);
      const firm = main.filter((m) => !m.soft);
      if (together && firm.length !== 1) return;
      hit = hit.filter((m) => !main.includes(m) || (together ? m === firm[0] : m.amount === end.amount));
    }
    for (const m of hit) (m.stance = "agreed"), (m.set = k), (m.proof = "own");
    if (!named.length) return;
    answered = true;
  }
  // Neither a yes nor a no, but not warm: nobody has said yes to that figure.
  const words = first.map((s) => s.text).join(" . ").slice(0, 400);
  // A word on "that" or "it" that is no yes: "That made me choke a little."
  const about = first.find((s) => !FILLER.test(s.text));
  const remark = !!about && !about.asks && about.text.length < 90 && !NEUTRAL.test(about.text) && !(GOOD.test(about.text) && !COLD.test(about.text) && !/\bluck\b/.test(about.text) && (about.text.trim().split(/\s+/).length <= 4 || /\b(?:when|start|send|let's|next|works?|deal|worth)\b/.test(about.text))) && /[a-z]/.test(about.text) && !numbersIn(about.text).length;
  // Another figure back is a counter, not a yes.
  const counter = all.some((m) => m.turn === k && (m.stance === "asked" || m.stance === "budget"));
  if (!answered && mine !== "member" && !counter && (remark || COLD.test(words)) && !YES.test(words) && !WARM.test(words)) for (const m of open) if (!m.upTo && sides.get(turns[m.turn].who) !== "client") m.cold = true;
}
/** A yes that comes after a no, with nothing new put in between: "Understood." "Okay, fine, we will do it." The price turned down last is the one taken. */
function secondThought(turns: Turn[], texts: string[], sents: Sentence[][], all: Mention[], k: number, other: (j: number) => boolean, nod: (j: number) => boolean): void {
  if (!turns[k].who || all[all.length - 1].turn === k) return;
  let last: Mention | undefined;
  for (let i = all.length - 1; i >= 0 && !last; i--) if (!all[i].upTo && !all[i].echo && !all[i].back) last = all[i];
  if (!last || last.stance === "agreed" || (last.stance !== "refused" && !last.cold) || k - (last.set ?? last.turn) > 6) return;
  // Something else was put since the no: the yes may be to that.
  for (let j = (last.set ?? last.turn) + 1; j < k; j++) if (other(j) && !nod(j) && (sents[j].some((s) => s.asks) || /\b(?:how about|what if|instead|could|pilot|start with|let's|i'd|i can|we can|option|trial|shorter|fewer|days?|weeks?)\b/.test(texts[j].slice(0, 2000)))) return;
  const first = sents[k].slice(0, 3).filter((s) => !s.asks);
  const said = first.map((s) => s.text.slice(0, 300)).join(" . ");
  const yes = first.some((s) => (YES.test(s.text) || /^\W*(?:\w+\W+){0,5}deal\W*$/.test(s.text)) && !MAYBE.test(s.text.replace(YES, "")));
  if (!yes || NO.test(said) || LATER.test(said) || /\b(?:monday|tuesday|wednesday|thursday|friday|date|call|meeting|agenda)\b/.test(said)) return;
  const at = last.set;
  for (const m of all) if ((m.stance === "refused" || m.cold) && !m.upTo && (m === last || (at !== undefined && m.set === at))) (m.stance = "agreed"), (m.set = k), (m.cold = false), (m.proof = "own");
}
const STEPS = new RegExp(`\\bmonths?\\s+${N}\\s+(?:to|through|-)\\s+${N}|\\bfirst\\s+${N}\\s+months|\\b(?:from|starting|after|in|until|by)\\s+(?:in\\s+)?month\\s+${N}|\\b(?:drops?|steps? (?:down|up)|goes (?:to|down|up)|after that|after\\s*$|afterwards?|thereafter|(?<!(?:ok|okay|well|alright|fine|right|so) )then)\\b(?! (?:let's|how|i\\b|we\\b|could|can|would|what))`);
const phased = (m: Mention) => STEPS.test(`${m.before} ${m.after}`.trimEnd());
const CORRECTS = /\b(?:actually|sorry|make (?:it|that)|let's (?:do|say|call|go|settle|stay)|instead|scratch that|i mean|call it|for (?:this|you|that)(?: one)?,?|but|no,|wait|i'd do|i could|i can|down to|knock|these days|now|today|bigger so|goes (?:up )?to|moves to)\b/;
const corrects = (m: Mention) => CORRECTS.test(m.before) || /^\W{0,3}(?:(?:a|per) month)?\W{0,3}(?:instead|actually|now)\b/.test(m.tail) || (P_BARE.test(plainly(m.before)) && /\b(?:sorry|no|scratch that|scrap that|wait|misspoke)\b/.test(m.prior));

/** Every price a call or a note states: how much, who said it, and whether it was offered, asked, agreed or refused. Anything unsure is left out. */
export function pricesIn(text: string, me?: string): SaidPrice[] {
  const turns = turnsOf(text);
  const sides = sidesOf(turns, me);
  return saidFrom(turns, sides, mentionsIn(turns, sides));
}
/** The words a price was said in, as the call has them. */
const quoteOf = (t: Turn, m: Mention): string => {
  const i = low(t.text).indexOf(m.sent);
  return (i >= 0 ? t.text.slice(i, i + m.sent.length) : m.sent).replace(/\s+/g, " ").trim().slice(0, 240);
};
function saidFrom(turns: Turn[], sides: Map<string, Side>, ms: Mention[]): SaidPrice[] {
  return cadenced(ms)
    .filter((m) => !m.echo && !m.back && !m.foreign && (m.proof === "own" || (m.stance !== "offered" && m.stance !== "asked")))
    .map((m) => {
      const t = turns[m.turn];
      const by = turns[m.by ?? m.turn].who;
      return { amount: m.amount, ...(m.upTo ? { upTo: m.upTo } : {}), cadence: m.cadence, who: by, side: sides.get(by) ?? "unknown", stance: m.stance, quote: quoteOf(t, m), ...(t.at ? { at: t.at } : {}) };
    });
}
/** What a price is, by its own words. */
function shapeOf(m: Mention): { kind: "deposit" | "once" | "recurring" | "none"; label: string; optional: boolean } {
  const near = `${m.before} ${m.after}`;
  const optional = OPTIONAL.test(near);
  const recurs = m.cadence === "monthly" || m.cadence === "quarterly" || m.cadence === "annually";
  if (!recurs && (!m.cadence || m.cadence === "one-time")) {
    if (/\b(?:deposit|diagnostic|up ?front|to start|at signing)\b/.test(near)) return { kind: "deposit", label: /diagnostic/.test(near) ? "Diagnostic" : "Deposit", optional: false };
    if (/\b(?:kick ?-?off|one[- ]time|once|set ?-?up|workshop|onboarding fee|flat|project)\b/.test(near)) return { kind: "once", label: /kick ?-?off/.test(near) ? "Kickoff" : /workshop/.test(near) ? "Workshop" : /set ?-?up/.test(near) ? "Setup" : "One-time fee", optional };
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

/* The gate: what may be a row. Everything above only finds prices and reads the talk around them. */

/** "My fee is", "I charge", "the retainer would be", "I'd be at", and nothing softer. */
const EXPLICIT = ends(String.raw`(?:\bmy (?:(?:monthly|flat|standard|usual|full) )?(?:fee|rate|retainer|price)(?: for (?:this|that|it|you|the (?:role|seat|work)))?(?: is|'s| would be| will be|:)|\bthe (?:monthly )?retainer(?: for (?:this|that|it|you))?(?: is|'s| would be| will be|:)|\bi(?:'d| would)? (?:charge|bill)(?: you)?(?: for (?:this|that|it))?|\bi(?:'d| would) (?:be|come in)(?: at)?)\s+(?:(?:a flat|flat|now|just|still) )?`);
/** "Eleven thousand a month would be my fee." */
const MY_FEE_AFTER = new RegExp(String.raw`^${HOW_OFTEN}\W{0,3}(?:is|would be|'s) my (?:monthly )?(?:fee|rate|retainer|price)\b`);
/** Words that make the talk about the member's own price. */
const FEE_TALK = /\b(?:my|your|our|the|monthly) (?:monthly |flat )?(?:fees?|retainer|rates?|pric(?:e|ing))\b|\b(?:you|i)(?:'d| would)? charge\b|\bi(?:'d| would) (?:be|come in|do|want|need)\b|\bi(?:'m| am) (?:at|asking|proposing)\b|\bi (?:could|can) (?:do|go)\b|\bpay(?:ing)? me\b|\b(?:could|would|can) you (?:do|take|go|live with|come (?:down|in))\b/;
/** The member's own note of the fee: "- $8,000 a month", "Fee: $8,000 a month". */
const NOTED = /(?:^|\n)[\s\-*•]*(?:(?:my |the )?(?:monthly )?(?:fee|retainer|price)\s*(?::|is|=|-)\s*)?\$?$/;
/** A condition on it, or money beside it that isn't counted here. */
const CONDITION = /\b(?:if|unless|until|provided|assuming|as long as|depend\w*|subject to|once (?:we|you|i|the|it)|except|plus (?:\w+ ){0,3}(?:percent|points?|equity|commission))\b/;
/** "A six-month term to start works, with thirty days notice": the terms, and nothing about the price. */
const JUST_TERMS = /^\W*(?:(?:and|okay|ok|good|great|yes)\W+)?(?:an? )?[\w-]+[ -](?:month|year)(?:s|'s|s')?(?: (?:initial|minimum))?(?: term| minimum| commitment)?\b[\w ',-]{0,70}$|^\W*(?:and )?(?:with )?[\w-]+ days'? (?:written )?notice\b[\w ',-]{0,30}$/;
const CLEAR_YES = /^\W*(?:(?:yes|yeah|yep|yup|okay|ok|great|brilliant|perfect|alright|all right|fine|good),? (?:that\W*$)?)?(?:$|yes|yeah|yep|yup|deal|agreed|done|sold|absolutely|you're on|book it|(?:let's|lets) (?:do (?:it|that|this)|get (?:going|started|the paperwork going)|start|go)|it's a deal|we have a deal|you(?:'ve got| have) a deal|let's do (?:it|that|this)|(?:that|this|it)(?: works| is fine|'s fine| sounds good)(?: for (?:us|me))?|works for (?:us|me)|that(?: a month)? it is|(?:we|i) (?:can|could|'ll|will) (?:do|live with|take) (?:that|it|this)|(?:we|i) accept|i'll take it|we'll take it)\W*$/;
/** An answer with nothing cool, hedged or new in it. */
const EASY = /^\W*(?:(?:um+|oh|yes|yeah|yep|okay|ok|right|sure|so|got it|i see|makes sense|cool|thanks|thank you|understood|noted|good|great|perfect|fantastic|excellent|lovely|alright|all right|fine|good to know|that's (?:helpful|clear|good to know)|sounds good)\W*){1,6}$/;
const LOGISTICS = /^\W*(?:(?:and|so|great|okay|ok|good)\W+)?(?:when (?:can|could|would|do) (?:you|we) (?:start|begin)|can you start\b[\w ]{0,20}|who signs|send (?:me|us|over) (?:the|an?) (?:paperwork|contract|agreement|proposal)|what(?:'s| is) next|where do i sign)\W*$/;
/** Money is still being talked about. */
const STILL = /\b(?:too much|budget|afford|pric(?:e|es|ey|ing)|fees?|rates?|expensive|cheaper|discount|cost|steep|high|less|lower)\b/;
const ABOUT_IT = /^\W*(?:(?:and|so) )?(?:does|would|how does|how would|is|will) (?:that|this|it)(?: number)? (?:work|sound|okay|ok|fine|land|feel)\b[\w ]{0,20}$/;

/** "Months one to three", "from month four": the months a price runs, when it says both in numbers. */
function stepOf(m: Mention): { from?: number; to?: number } | null {
  const near = `${m.before} ${m.after}`;
  const span = near.match(SPAN);
  if (span) return { from: monthNo(span[1]) ?? 1, to: monthNo(span[2]) ?? undefined };
  const from = near.match(FROM_MONTH);
  return from ? { from: monthNo(from[1]) ?? 1 } : null;
}
/** The gate: one figure, every mention of it, and whether the talk around it leaves no doubt that it is the fee. */
function gateOf(turns: Turn[], sides: Map<string, Side>, ms: Mention[], known: boolean): (m: Mention) => boolean {
  const texts = turns.map((t) => low(t.text));
  const sents = texts.map(sentencesIn);
  const side = (k: number): Side => (known && turns[k].who && !/^(?:speaker|unknown|guest|host|caller|user|participant)\b|^\d/i.test(turns[k].who) ? sides.get(turns[k].who) ?? "unknown" : "unknown");
  const piece = (m: Mention) => shapeOf(m).kind === "deposit" || shapeOf(m).kind === "once";
  const kind = (m: Mention) => (shapeOf(m).optional ? "optional" : piece(m) ? shapeOf(m).label : m.cadence);
  const yes = (t: string) => CLEAR_YES.test(t) || (YES.test(t) && t.trim().split(/\s+/).length <= 9 && ![MAYBE, LATER, COLD, NO, CONDITION].some((re) => re.test(t)) && !/\b(?:date|day|\w+day|time|term|notice|start|call|meeting|agenda|schedule)\b/.test(t));
  const easy = (k: number) => sents[k].length > 0 && sents[k].every((s) => JUST_TERMS.test(s.text) || EASY.test(s.text) || yes(s.text) || LOGISTICS.test(s.text));
  const nod = (k: number) => FILLER.test(texts[k]) || A_MONTH.test(texts[k]);
  /** The other side's answer to turn k: the first of their turns that is more than a nod, with nothing but nods between. */
  const answerTo = (k: number): number => {
    for (let j = k + 1, theirs = false; j < turns.length; j++) {
      if (side(j) === "unknown") return -1;
      if (side(j) !== side(k)) theirs = true;
      if (nod(j)) continue;
      if (side(j) !== side(k)) return j;
      // More prices from the same person, before anyone answered, are one statement.
      if (theirs || !ms.some((x) => x.turn === j && x.own) || sents[j].some((s) => s.asks)) return -1;
    }
    return -1;
  };
  const talks = (m: Mention) => {
    if (m.own && (piece(m) || ms.some((x) => x.own && piece(x) && x.turn < m.turn && x.turn >= m.turn - 2))) return true;
    if (ms.some((x) => x.turn < m.turn && side(x.turn) === "client" && side(m.turn) === "member" && x.stance !== "budget" && x.proof === "own" && x.amount !== m.amount && ms.some((y) => y.turn < x.turn && y.own))) return true;
    for (let j = m.turn; j >= Math.max(0, m.turn - 4); j--) if (FEE_TALK.test(texts[j].slice(0, SENTENCE)) || (side(j) === "client" && sents[j].some((s) => s.asks && ASKS_OURS.test(s.text) && !ASKS_ANOTHER.test(s.text)))) return true;
    return false;
  };
  /** Nothing after the price in its own turn that an answer could be to. */
  const last = (m: Mention) => sents[m.turn].every((s) => turns[m.turn].index + s.index <= m.index || !s.text.trim() || !s.asks || ABOUT_IT.test(s.text));
  /** Their clear yes, and nothing beside it. The same figure said again ("Okay, twelve works") reads as "that". */
  const plainYes = (k: number, amount: number) => {
    if (k < 0) return false;
    let t = texts[k];
    for (const x of ms.filter((q) => q.turn === k).sort((a, b) => b.index - a.index)) if (x.amount === amount && !x.upTo) t = `${t.slice(0, x.index - turns[k].index)}that${t.slice(x.end - turns[k].index).replace(/^\s*(?:a|per) month\b/, "")}`;
    const said = sentencesIn(t).filter((s) => !JUST_TERMS.test(s.text) || yes(s.text));
    t = said.map((s) => s.text).join(". ");
    return !numbersIn(t).length && said.some((s) => !s.asks && yes(s.text)) && said.every((s) => yes(s.text) || EASY.test(s.text) || LOGISTICS.test(s.text));
  };
  return (m) => {
    const who = side(m.turn);
    if (who === "unknown" || m.upTo || m.back || m.soft || m.cond || m.foreign || m.stance === "refused") return false;
    if (CONDITION.test(m.sent) || SPENT.test(m.sent.replace(/\b(?:charge|bill|pay you)\b/g, "")) || GOES.test(m.after) || FOR_OTHER.test(m.after) || !CLEAN.test(m.after.replace(/^\s*(?:dollars?|bucks)\b/, ""))) return false;
    // Another figure for the same thing: later, or in the same breath.
    const others = ms.filter((x) => x.amount !== m.amount && kind(x) === kind(m));
    const steps = others.length > 0 && !!stepOf(m) && others.every((x) => x.turn === m.turn && !!stepOf(x));
    if (!steps && (stepOf(m) || STEPS.test(m.sent) || others.some((x) => x.index > m.index || (x.turn === m.turn && x.stance !== "refused")))) return false;
    const rest = turns.map((_, k) => k).filter((k) => k > m.turn);
    if (rest.some((k) => side(k) === "unknown" || NO.test(texts[k]) || TAKEN_BACK.test(texts[k]))) return false;
    const same = ms.filter((x) => x.amount === m.amount && !x.upTo);
    const reply = answerTo(m.turn);
    if (who === "client") return !m.asks || COUNTERS.test(m.sent) ? talks(m) && last(m) && plainYes(reply, m.amount) : false;
    if (!m.own) return false;
    const explicit = EXPLICIT.test(`${plainly(m.before)} `) || MY_FEE_AFTER.test(m.after);
    // Agreed: the client's clear yes, right after, to a price the member put as their own.
    if ((explicit || talks(m)) && last(m) && plainYes(reply, m.amount)) return true;
    // Both said it: the client as the member's fee.
    if (explicit && same.some((x) => x.index > m.index && side(x.turn) === "client" && !x.asks && FEE_TALK.test(x.sent) && !COLD.test(texts[x.turn]) && !MAYBE.test(texts[x.turn]))) return true;
    // Said in so many words, the only price on the call, and nobody was cool about it.
    return explicit && !steps && !m.asks && ms.every((x) => x.amount === m.amount || shapeOf(x).optional) && rest.every((k) => side(k) !== "client" || (k === rest.find((j) => side(j) === "client") ? easy(k) : !STILL.test(texts[k]) && !numbersIn(texts[k]).some((x) => x.money)));
  };
}
/**
 * The fee rows, the term and the notice a call states, by rules alone. A figure is a row only when
 * something says it is this work's fee: the member's own words for it ("my fee", "I'd be", "it'd be",
 * "two days is"), an answer to a question about their price, or the client's clear yes. Everything
 * else is left out, so the member sees "to confirm" instead of a guess: a missing price is a
 * question, a wrong one is a mistake in front of a client. When no row was sure and one figure may
 * well be the fee, it is in `maybe`, for the member to be asked. `me` is the member's name as the
 * call has it: they sell, everyone else buys. Without it the seller is worked out from the talk, or
 * left unknown. The price is the one agreed, else the member's last offer nobody has cooled on. A
 * budget, a counter, a refusal, an old price, someone else's, one taken back and one in another
 * currency never make a row. Each row carries the call's timestamp when the line has one.
 */
export function moneyFromCall(text: string, me?: { name?: string; /** The member typed this text themselves: notes or bullets, with nobody speaking in it. */ notes?: boolean } | string | null): CallMoney {
  const turns = turnsOf(text);
  const notes = typeof me === "object" && !!me?.notes && !turns.some((t) => t.who);
  const name = (typeof me === "string" ? me : me?.name)?.trim() || undefined;
  const sides = sidesOf(turns, name);
  // Whose words are whose has to be certain for a row: the member is on the call by name, once.
  const known = new Set(turns.filter((t) => t.who && ((name && isMe(t.who, name)) || /^me$/i.test(t.who))).map((t) => low(t.who))).size === 1;
  const raw = mentionsIn(turns, sides);
  const ms = cadenced(raw);
  const at = (m: Mention) => sides.get(turns[m.by ?? m.turn].who) ?? "unknown";
  // Somebody pays in another money: only a figure said in dollars is in dollars.
  const abroad = ms.some((m) => m.foreign) || turns.some((t) => FOREIGN_TALK.test(t.text.slice(0, SENTENCE)) || (FOREIGN_NEAR.test(t.text) && sentencesIn(low(t.text)).some((s) => s.text.length < 80 && FOREIGN_WORD.test(s.text))));
  const dollars = (m: Mention) => !m.foreign && DOLLARS.test(text.slice(m.index - Math.min(12, m.before.length), m.end + Math.min(24, m.after.length)));
  const src = (m: Mention) => (turns[m.turn].at ? `call ${turns[m.turn].at}` : "call");
  const sure = abroad ? [] : notes ? ms.filter((m) => NOTED.test(m.before) && CLEAN.test(m.after) && !m.upTo && !m.soft && !CONDITION.test(m.sent) && !STEPS.test(m.sent) && ms.every((x) => x.amount === m.amount || shapeOf(x).optional)) : ms.filter(gateOf(turns, sides, ms, known));
  let n = 0;
  const rows: { m: Mention; row: MoneyRow }[] = [];
  for (const m of sure) {
    const sh = shapeOf(m);
    const once = sh.kind === "deposit" || sh.kind === "once";
    if (!once && !(m.cadence && m.cadence in EVERY && m.cadence !== "one-time")) continue;
    const label = once ? sh.label : sh.optional ? "Add-on" : m.cadence === "monthly" ? "Monthly retainer" : m.cadence === "quarterly" ? "Quarterly retainer" : "Annual fee";
    const step = once ? null : stepOf(m);
    const was = rows.findIndex((r) => r.row.label === label && !(step && r.m.turn === m.turn && r.row.amount !== m.amount));
    if (was >= 0) rows.splice(was, 1);
    rows.push({ m, row: { id: "", label, amount: m.amount, cadence: once ? "one-time" : (m.cadence as Cadence), ...(sh.kind === "deposit" ? (/\bcredit/.test(m.sent) ? { credit: true } : {}) : sh.optional ? { optional: true, defaultOn: false } : {}), ...(step?.from && step.from > 1 ? { fromMonth: step.from } : {}), ...(step?.to ? { toMonth: step.to } : {}), source: src(m) } });
  }
  // An add-on, off until the client ticks it, comes along with a fee that is sure.
  if (rows.length) for (const m of ms) if (m.own && shapeOf(m).optional && !m.upTo && !m.back && m.stance === "offered" && !m.cold && !rows.some((r) => r.m === m) && rows.some((r) => r.m.turn === m.turn || r.m.turn === m.turn - 1)) rows.push({ m, row: { id: "", label: "Add-on", amount: m.amount, cadence: m.cadence && m.cadence in EVERY ? (m.cadence as Cadence) : "one-time", optional: true, defaultOn: false, source: src(m) } });
  rows.sort((a, b) => a.m.index - b.m.index);
  const t = unstamped(text).toLowerCase();
  const term = t.match(TERM_NAMED) ?? t.match(TERM_FOR);
  const notice = t.match(NOTICE);
  const termMonths = term ? monthNo(term[1]) : null;
  const list = rows.map((r) => ({ ...r.row, id: `r${++n}` }));
  for (const r of list) if (r.toMonth && termMonths && r.toMonth >= termMonths) delete r.toMonth;
  const kept = new Set([...list.map((r) => r.amount), ...ms.filter((m) => m.stance === "agreed" && !m.foreign && !abroad).map((m) => m.amount)]);
  const gone = [...new Set(ms.filter((m) => m.back || m.foreign || (abroad && !dollars(m) && m.proof === "own")).map((m) => m.amount))].filter((a) => !kept.has(a));
  // Nothing sure enough, and one figure the member put forward that may well be it: a question for them, never a row.
  let maybe: CallMoney["maybe"];
  if (!list.some((r) => !r.optional && r.cadence !== "one-time")) {
    const may = ms.filter((m) => !m.upTo && !m.back && !m.foreign && !abroad && m.stance !== "refused" && m.stance !== "budget" && m.stance !== "asked" && !m.echo && (at(m) !== "client" || m.stance === "agreed") && !shapeOf(m).optional && !BESIDE.test(`${m.before} ${m.tail}`) && !gone.includes(m.amount) && !list.some((r) => r.amount === m.amount));
    const best = may.filter((m) => m.stance === "agreed").pop() ?? may.filter((m) => m.proof === "own").pop() ?? may.pop();
    if (best) {
      const by = turns[best.by ?? best.turn];
      maybe = { amount: best.amount, cadence: best.cadence, quote: quoteOf(turns[best.turn], best), ...(turns[best.turn].at ? { at: turns[best.turn].at! } : {}), ...(by.who ? { who: by.who } : {}) };
    }
  }
  return { rows: list, termMonths: termMonths && termMonths > 0 ? termMonths : null, noticeDays: notice ? monthNo(notice[1]) : null, said: saidFrom(turns, sides, raw), ...(maybe ? { maybe } : {}), ...(gone.length ? { gone } : {}) };
}
const SPAN = new RegExp(`months?\\s+${N}\\s+(?:to|through|-)\\s+${N}`);
const FIRST_MONTHS = new RegExp(`first\\s+${N}\\s+months`);
const FROM_MONTH = new RegExp(`(?:from|starting|after|in)\\s+(?:in\\s+)?month\\s+${N}`);
const RUNS = new RegExp(`\\b${N}\\s+months?\\s+at\\W*$`);
const TERM_NAMED = new RegExp(`\\b${N}[\\s-]{1,3}months?\\b(?=[^.\\n]{0,40}\\b(?:term|to start|initial|minimum|engagement|commit))`);
const TERM_FOR = new RegExp(`\\b(?:for|term of|initial term of|minimum of)\\s{1,3}${N}[\\s-]{1,3}months?\\b`);
const NOTICE = /\b(\d{1,3}|thirty|sixty|ninety|fifteen)\s{1,3}days'?\s{1,3}(?:written\s{1,3})?notice/;
/** Talk of paying in another money, away from any figure ("We pay everyone in pounds"). */
const FOREIGN_WORD = /^(?:\W*[\p{L}']+){0,3}\W*\b(?:pounds|sterling|quid|euros?|canadian(?: dollars)?|australian(?: dollars)?|swiss francs|rupees|yen)\b(?:\W+[\p{L}']+){0,3}\W*$/iu;
const FOREIGN_TALK = /\b(?:in|pay|paid|bill|invoice|charge|quote|price|currency)\b.{0,20}\b(?:pounds|sterling|euros|canadian|australian|aussie dollars|swiss francs|rupees|yen)\b|^\W*(?:pounds|euros|sterling)\b[^.]{0,10}[.?!]?\s*$/im;

/**
 * Amounts the call named that are not the price, so a model's row with one of them is to confirm. The
 * last word on an amount decides: one turned down and left there is out, and so is one taken back or
 * in another currency. A budget or a counter is out only when another amount was put forward by the
 * member or agreed: on its own, it may be the fee. A figure the member is to be asked about is out
 * until they say yes.
 */
export function notThePrice(m: CallMoney): number[] {
  const rows = new Set(m.rows.map((r) => r.amount));
  const by = new Map<number, Set<Stance>>();
  const open = new Set<number>();
  let live = false;
  for (const x of m.said) {
    if (x.upTo) continue;
    by.set(x.amount, (by.get(x.amount) ?? new Set<Stance>()).add(x.stance));
    if (x.stance === "offered" || x.stance === "agreed") open.add(x.amount);
    if (x.stance === "offered" || x.stance === "agreed" || (x.stance === "refused" && x.side === "member")) live = true;
  }
  return [...new Set([...(m.gone ?? []), ...(m.maybe && !by.get(m.maybe.amount)?.has("agreed") ? [m.maybe.amount] : []), ...[...by].filter(([a, s]) => !open.has(a) && (s.has("refused") || live)).map(([a]) => a)])].filter((a) => !rows.has(a));
}
