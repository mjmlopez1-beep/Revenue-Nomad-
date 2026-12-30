"use client";

/**
 * What was proposed (owner, Dec 29, 2026): the price, the month work starts, how long it runs and what comes after, with "More
 * terms" closed under them (paid by the quarter, hour or day, exact days, notice, a later price, commission or equity). The
 * small card says what it adds to Best case, counted by the engine Money's page counts with (lib/pipeToday.ts whatItAdds).
 */
import { useRef, useState, type ReactNode } from "react";
import { PAID_BY, monthOfDeal, shiftMore, startsApart, type DealMore, type DealSays } from "@/lib/dealMore";
import { monthLong } from "@/lib/dealNext";
import { heldMonths, isDay, monthOf, plusDays, plusMonths, sameDay, type AfterTerm } from "@/lib/money";
import { SMALL_MONTH, dayWords, dollars, proposalTotal, startMonths, uncountedOf, whatItAdds } from "@/lib/pipeToday";
import { cleanTerms, cleanValue, startNow, typedPrice, type MoreSent, type PipelineRec } from "@/lib/pipeline";
import { LENGTH_SAY, Length, ONGOING, lengthOf, monthsOf, monthsText } from "../../Length";
import { useForm } from "./Ask";
import { nameOf, useHost, type Sh } from "./host";
import { Dock } from "./keyboard";
import { Big, Choices, DollarsIn, Say, Seg } from "./kit";

type By = "month" | "quarter" | "hour" | "day";
const A_UNIT: Record<By, string> = { month: "A month", quarter: "A quarter", hour: "An hour", day: "A day" };
const BYS: { k: By; t: string }[] = [
  { k: "month", t: "Month" },
  { k: "quarter", t: "Quarter" },
  { k: "hour", t: "Hour" },
  { k: "day", t: "Day" },
];
export const AFTERS: { k: AfterTerm; t: string }[] = [
  { k: "monthly", t: "Month to month" },
  { k: "renews", t: "Renews" },
  { k: "ends", t: "Ends" },
];
/** Some pay in cents: an hour at $187.50. */
export const typed = (n: number | null | undefined) => (n ? n.toLocaleString("en-US", Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");
/** The dollars in what was typed, for the total. "Per month" and "once" are the buttons' to say. */
export const amountIn = (v: string, once: boolean): number | null => {
  const c = cleanValue(typedPrice(v, once), once);
  return "value" in c ? (c.value?.amount ?? null) : null;
};
/** The price a deal has, as the server compares it with what a form showed. */
export const priceKept = (r: PipelineRec): [number | null, number | null] => [r.value ?? null, r.once ?? null];

/** The price ("9000", "$9,000", "9k") and whether it is paid each month or once. */
export function Money({ amount, set, once, setOnce, label, unit = "month" }: { amount: string; set: (v: string) => void; once: boolean; setOnce: (v: boolean) => void; label: string; unit?: By }) {
  return (
    <div className="pn-two">
      <DollarsIn label={label} value={amount} set={set} placeholder={unit === "hour" ? "250" : unit === "day" ? "1,500" : undefined} />
      <Seg
        label={`Paid ${A_UNIT[unit].toLowerCase()} or once`}
        items={[
          { k: "month", t: A_UNIT[unit] },
          { k: "once", t: "Once" },
        ]}
        on={once ? "once" : "month"}
        set={(k) => setOnce(k === "once")}
      />
    </div>
  );
}

/** The month work starts: three as buttons, the rest behind "Other". */
export function Months({ on, set, signed, today }: { on: string | null; set: (m: string) => void; signed?: boolean; today: string }) {
  const { near, other } = startMonths(today, signed);
  const far = !!on && !near.some((m) => m.k === on);
  const [open, setOpen] = useState(far);
  return (
    <>
      <Choices label="The month work starts" cols={4} items={[...near, { k: "other", t: "Other" }]} on={open || far ? "other" : on} set={(k) => (k === "other" ? setOpen(true) : (setOpen(false), set(k)))} />
      {(open || far) && (
        <select className="pn-in" aria-label="Another month" value={far ? on! : ""} onChange={(e) => e.target.value && set(e.target.value)}>
          <option value="">Pick a month</option>
          {/* A month of its own that is past the list (a start typed long ago) stays pickable. */}
          {far && !other.some((m) => m.k === on) && <option value={on!}>{monthLong(on!)}</option>}
          {other.map((m) => (
            <option key={m.k} value={m.k}>
              {m.t}
            </option>
          ))}
        </select>
      )}
    </>
  );
}

/**
 * A price under $100 a month is nearly always thousands typed short ("9" for 9,000): asked once, right where the button was.
 * `pass(price)`: true when it may be saved. Else the question is up, and `ask` is what stands in the button's place.
 */
export function useSmall(go: () => void) {
  const [asked, setAsked] = useState<number | null>(null);
  const [fine, setFine] = useState<number | null>(null);
  return {
    pass: (price: number | null, once: boolean) => {
      if (once || price === null || price >= SMALL_MONTH || price === fine) return true;
      setAsked(price);
      return false;
    },
    /** Null while nothing is asked, or the price was changed since. */
    ask: (price: number | null, once: boolean) =>
      asked === null || once || price !== asked || fine === asked ? null : (
        <div className="pn-smallask" role="group" aria-label={`Is that ${dollars(asked)} a month?`}>
          <Say>Is that {dollars(asked)} a month?</Say>
          <div className="pn-pair">
            <Big onClick={() => (setFine(asked), go())}>Yes, {dollars(asked)}</Big>
            <Big soft onClick={(e) => (setAsked(null), e.currentTarget.closest(".pn-bottom")?.querySelector<HTMLInputElement>(".pn-money input")?.focus())}>
              Change it
            </Big>
          </div>
        </div>
      ),
  };
}

interface Draft {
  amount: string;
  once: boolean;
  start: string | null;
  /** How long: "4", "on" for ongoing, "" for not said. */
  long: string;
  then: AfterTerm | null;
  /** How many payments, as typed. */
  pays: string;
  by: By;
  many: string;
  /** Exact days, only where they are not the 1st and a whole number of months. */
  from: string;
  to: string;
  notice: string;
  /** The new price, and the month it starts. */
  price2: string;
  from2: string;
  extra: string;
}
/** Parts of a draft that are sent together as "More terms". */
const MORE = ["pays", "by", "many", "from", "to", "notice", "price2", "from2", "extra"] as const;
const wholeOf = (first: string, last: string): boolean => plusDays(sameDay(first, heldMonths(first, last, 1)), -1) === last;

/** The months a new price can start in: every one after the first, and the one that was picked. */
const laterMonths = (start: string, on: string): string[] => [...new Set([...Array.from({ length: 36 }, (_, i) => plusMonths(start, i + 1)), ...(on ? [on] : [])])].sort();
/** One of a few numbers as buttons, any other in a box under them. */
function Few({ label, items, value, set, unit }: { label: string; items: { k: string; t: string }[]; value: string; set: (v: string) => void; unit: string }) {
  const own = !!value && !items.some((x) => x.k === value);
  const [open, setOpen] = useState(own);
  return (
    <>
      <Choices label={label} cols={4} items={[...items, { k: "other", t: "Other" }]} on={open || own ? "other" : value} set={(k) => (k === "other" ? (setOpen(true), set("")) : (setOpen(false), set(k)))} />
      {(open || own) && <input className="pn-in" inputMode="numeric" autoComplete="off" aria-label={unit} placeholder={unit} maxLength={3} value={value} onChange={(e) => set(e.target.value.replace(/\D/g, ""))} />}
    </>
  );
}
const Row = ({ look, t, n }: { look?: "sign" | "after" | "once"; t: string; n: number }) => (
  <p className={look ? undefined : "is-total"}>
    {look && <i className={`is-${look}`} aria-hidden="true" />}
    <span>{t}</span>
    <span>{dollars(n)}</span>
  </p>
);

export function Terms({ r, list }: { r: PipelineRec; list: boolean }) {
  const { today } = useHost().x;
  /** Nothing is missing yet: this changes what was saved, and there is nothing to skip. */
  const full = !!(r.once ?? r.value ?? r.more?.price) && !!r.start;
  const price0 = priceKept(r);
  // A month that passed by itself moves its exact days along.
  const begin = startNow(r, today)?.start ?? null;
  const m0: DealMore = r.more ? shiftMore(r.more, startsApart(r.start, begin)) : {};
  const { h, v, put, was, err, busy, run, lacks } = useForm<Draft>(
    `${r.id}:terms`,
    {
      amount: typed(m0.by ? m0.price : (r.once ?? r.value)),
      once: !!r.once,
      start: begin,
      // A deal with a start month and no length runs on; one with neither has not been asked.
      long: r.once ? String(m0.span ?? 1) : lengthOf(r.months, !!r.start),
      then: r.then ?? null,
      pays: String(m0.pays ?? 1),
      by: m0.by ?? "month",
      many: m0.many ? String(m0.many) : "",
      from: m0.from ?? "",
      to: m0.to ?? "",
      notice: m0.notice === undefined ? "" : String(m0.notice),
      price2: typed(m0.later?.price),
      from2: m0.later?.from ?? "",
      extra: m0.extra ?? "",
    },
    {
      base: { amount: price0, once: price0, start: r.start ?? null, long: r.months ?? null, then: r.then ?? null, ...Object.fromEntries(MORE.map((k) => [k, r.more ?? null])) },
      needs: (d) => [
        !d.amount.trim() && "Type the price first.",
        !d.start && "Pick the month work starts.",
        !d.long && "Pick how long it runs.",
        monthsOf(d.long) === null && LENGTH_SAY,
        !d.once && d.long !== ONGOING && !d.then && `Pick what happens after ${monthsText(monthsOf(d.long) || 1)}.`,
        d.once && !d.pays && "Type how many payments, from 1 to 24.",
        !d.once && !!d.price2.trim() && !d.from2 && "Pick the month the new price starts.",
        !d.once && !!d.from2 && !d.price2.trim() && "Type the new price.",
      ],
    },
  );
  const { once, start, then } = v;
  const by: By = once ? "month" : v.by;
  const months = monthsOf(v.long);
  const amount = amountIn(v.amount, once);

  /* ---- the days, shown from the month and the length until others are picked ---- */
  const first = v.from || (start ? `${start}-01` : "");
  const last = v.to || (first && months ? plusDays(sameDay(first, months), -1) : "");
  const setFrom = (day: string) => {
    if (!isDay(day)) return;
    put({ from: day.endsWith("-01") ? "" : day, start: monthOf(day), ...(v.to && v.to > day && !wholeOf(day, v.to) ? { long: String(heldMonths(day, v.to, 1)) } : {}) });
  };
  const setTo = (day: string) => {
    if (!isDay(day)) return;
    // A day before the first is kept as it is: saving says what is wrong with it.
    if (!first || day <= first) return put({ to: day });
    const n = heldMonths(first, day, 1);
    put({ to: wholeOf(first, day) ? "" : day, long: String(n) });
  };
  const setStart = (m: string) => {
    const s = shiftMore({ ...(v.from ? { from: v.from } : {}), ...(v.to ? { to: v.to } : {}), ...(v.from2 ? { later: { price: 1, from: v.from2 } } : {}) }, startsApart(start, m));
    put({ start: m, from: s.from ?? "", to: s.to ?? "", from2: s.later?.from ?? "" });
    // The prices put aside for another way of being paid move along too.
    const n = startsApart(start, m);
    for (const p of Object.values(kept.current)) if (p.from2 && n) p.from2 = plusMonths(p.from2, n);
  };

  /**
   * Each way of being paid keeps its own prices while the sheet is open: a price a month is never read as one an hour, and going
   * back brings both prices back. Only a price typed before the first switch goes along ("250", then Hour).
   */
  const saved = typed(m0.by ? m0.price : (r.once ?? r.value));
  const kept = useRef<Partial<Record<By, Pick<Draft, "amount" | "many" | "price2" | "from2">>>>({ [m0.by ?? "month"]: { amount: saved, many: m0.many ? String(m0.many) : "", price2: typed(m0.later?.price), from2: m0.later?.from ?? "" } });
  const switched = useRef(false);
  const paidBy = (k: By) => {
    if (k === v.by) return;
    kept.current[v.by] = { amount: v.amount, many: v.many, price2: v.price2, from2: v.from2 };
    const fresh = !switched.current && v.amount !== saved ? v.amount : "";
    switched.current = true;
    put({ by: k, ...(kept.current[k] ?? { amount: fresh, many: "", price2: "", from2: "" }) });
  };

  /* ---- what goes, and what it comes to ---- */
  const more: MoreSent = {
    ...(by !== "month" ? { by, price: v.amount, ...(by !== "quarter" && v.many.trim() ? { many: v.many.trim() } : {}) } : {}),
    ...(v.from ? { from: v.from } : {}),
    ...(v.to ? { to: v.to } : {}),
    ...(!once && v.notice ? { notice: v.notice } : {}),
    ...(!once && v.price2.trim() && v.from2 ? { later: { price: v.price2, from: v.from2 } } : {}),
    ...(once ? { pays: v.pays, span: v.long } : {}),
    ...(v.extra.trim() ? { extra: v.extra } : {}),
  };
  const has = Object.keys(more).length > 0;
  const read = v.amount.trim() && start && months !== null ? cleanTerms({ ...(by === "month" ? { amount: v.amount, per: once ? "once" : "month" } : {}), start, ...(once ? {} : { months: months || null, then: months ? then : null }), more }, today) : null;
  const says: DealSays | null = read && !("error" in read) ? { value: read.value?.amount ?? null, once: read.once ?? null, start: read.start, months: read.months ?? null, then: read.then ?? null, more: read.more ?? null } : null;
  const adds = says && whatItAdds(says, today);
  const plain = h.money || once ? null : proposalTotal(says ? monthOfDeal(says) : null, months);
  const [open, setOpen] = useState(() => !!r.more && Object.keys(r.more).some((k) => k !== "pays" && k !== "span"));

  /** The next one to finish: by itself when it is the last, else the list again. */
  const next = (): Sh | null => {
    const rest = (list && uncountedOf(h.deals.filter((d) => d.id !== r.id), today)?.recs) || [];
    return rest.length > 1 ? { k: "uncounted" } : rest.length ? { k: "terms", id: rest[0].id, list: true } : null;
  };
  const priced = "amount" in was || "once" in was;
  const smallAsk = priced && by === "month";
  const save = async () => {
    if (lacks() || (smallAsk && !small.pass(amount, once))) return;
    // Only what is new goes, with what this form showed for it. A month that passed is new too: it shows as this one.
    const runs = !once && ("long" in was || "once" in was);
    const after = !once && ("then" in was || (runs && !months && !!r.then));
    const begins = "start" in was || start !== (r.start ?? null);
    const touched = MORE.find((k) => k in was);
    const unit = "by" in was;
    const extra = !!touched || (once && (priced || "long" in was)) || (!!(r.more || has) && (priced || begins || runs || after));
    if (!priced && !runs && !after && !begins && !extra) return h.sheet(next());
    const pays = (priced || unit) && by === "month";
    const a = {
      ...(pays ? { amount: v.amount, per: once ? ("once" as const) : ("month" as const) } : {}),
      ...(begins ? { start: start! } : {}),
      ...(runs ? { months: months || null } : {}),
      ...(after ? { then: months ? then : null } : {}),
      ...(extra ? { more: has ? more : null } : {}),
      was: {
        ...(pays || (extra && priced) ? { price: (was.amount ?? was.once ?? price0) as [number | null, number | null] } : {}),
        ...(begins ? { start: "start" in was ? (was.start as string | null) : (r.start ?? null) } : {}),
        ...(runs ? { months: ("long" in was ? was.long : (r.months ?? null)) as number | null } : {}),
        ...(after ? { then: ("then" in was ? was.then : (r.then ?? null)) as AfterTerm | null } : {}),
        ...(extra ? { more: (touched ? was[touched] : (r.more ?? null)) as DealMore | null } : {}),
      },
    };
    if (await run({ type: "pipeline.terms", id: r.id, ...a })) h.sheet(next());
  };
  const small = useSmall(() => void go.current());
  const go = useRef(save);
  go.current = save;
  const ask = smallAsk ? small.ask(amount, once) : null;
  const q = (t: string) => <h2 className="pn-q">{t}</h2>;
  const day = (t: string, value: string, set: (d: string) => void) => (
    <label>
      {t}
      <input className="pn-in" type="date" value={value} min={`${startMonths(today).near[0].k}-01`} onChange={(e) => set(e.target.value)} />
    </label>
  );
  const sum: ReactNode = plain ? (
    <Row t="Adds up to" n={plain} />
  ) : !h.money || !adds ? null : once ? (
    <Row look="once" t="One-time project" n={adds.once} />
  ) : adds.after && adds.sign ? (
    <>
      <Row look="sign" t="If they sign" n={adds.sign} />
      <Row look="after" t={then === "renews" ? "Renews after" : "Month to month after"} n={adds.after} />
      <Row t="Adds to Best case" n={adds.best} />
    </>
  ) : (
    <Row t="Adds to Best case" n={adds.best} />
  );
  return (
    <form
      className="pn-terms"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Money label={`What you ask ${nameOf(r)} for`} amount={v.amount} set={(x) => put({ amount: x })} once={once} setOnce={(x) => put({ once: x, ...(x && (!v.long || v.long === ONGOING) ? { long: "1" } : {}) })} unit={once ? "month" : v.by} />
      {q("When does work start?")}
      <Months on={start} set={setStart} today={today} />
      {q("For how long?")}
      <Length look="sheet" label="How long it runs." value={v.long} set={(long) => put({ long, to: "" })} off={!!v.to} {...(once ? { quick: [1, 3, 6, 12] } : { ongoing: "Ongoing" })} />
      {!once && !!months && (
        <>
          {q(`What happens after ${v.to ? dayWords(v.to, today) : monthsText(months)}?`)}
          <Choices label="What happens after" cols={3} items={AFTERS} on={then} set={(k) => put({ then: k })} />
        </>
      )}
      {once && (
        <>
          {q("How many payments?")}
          <Few label="How many payments" items={["1", "2", "3"].map((k) => ({ k, t: k }))} value={v.pays} set={(pays) => put({ pays })} unit="Payments" />
        </>
      )}
      {open && (
        <div className="pn-morebox" id={`more-${r.id}`}>
          {!once && (
            <>
              {q("Paid by")}
              <Choices label="Paid by" cols={4} items={BYS} on={v.by} set={paidBy} />
              {(by === "hour" || by === "day") && (
                <>
                  {q(by === "hour" ? "Hours a month" : "Days a month")}
                  <input className="pn-in" inputMode="decimal" autoComplete="off" aria-label={by === "hour" ? "Hours a month" : "Days a month"} placeholder={by === "hour" ? "20" : "8"} maxLength={6} value={v.many} onChange={(e) => put({ many: e.target.value.replace(/[^\d.]/g, "") })} />
                </>
              )}
            </>
          )}
          {q("Exact days")}
          <div className="pn-half">
            {day("First day", first, setFrom)}
            {day("Last day", last, setTo)}
          </div>
          {!once && (
            <>
              {q("Notice to opt out")}
              <Few
                label="Notice to opt out"
                items={[
                  { k: "0", t: "None" },
                  { k: "30", t: "30 days" },
                  { k: "60", t: "60 days" },
                ]}
                value={v.notice}
                set={(notice) => put({ notice })}
                unit="Days of notice"
              />
              {q("Price changes later")}
              <div className="pn-half">
                <label>
                  {`New price ${v.by === "month" ? "a month" : PAID_BY[v.by].one}`}
                  <DollarsIn label="New price" value={v.price2} set={(price2) => put({ price2 })} placeholder={by === "hour" ? "300" : by === "day" ? "1,800" : "6,000"} />
                </label>
                <label>
                  From
                  <select className="pn-in" aria-label="New price from" value={v.from2} onChange={(e) => put({ from2: e.target.value })}>
                    <option value="">Pick a month</option>
                    {laterMonths(start ?? monthOf(today), v.from2).map((m) => (
                      <option key={m} value={m}>
                        {monthLong(m, today)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          )}
          {q("Commission or equity")}
          <input className="pn-in" autoComplete="off" aria-label="Commission or equity" placeholder="Share of new revenue" maxLength={120} value={v.extra} onChange={(e) => put({ extra: e.target.value })} />
        </div>
      )}
      {sum && <div className="pn-adds">{sum}</div>}
      <button type="button" className="pn-link pn-moreterms" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Fewer terms" : "More terms"}
      </button>
      <Dock>
        {ask ?? (
          <>
            <Say>{err}</Say>
            <Big type="submit" busy={busy}>
              Save proposal
            </Big>
          </>
        )}
      </Dock>
      {!full && !ask && (
        <Big soft busy={busy} onClick={() => h.sheet(null)}>
          Skip for now
        </Big>
      )}
    </form>
  );
}
