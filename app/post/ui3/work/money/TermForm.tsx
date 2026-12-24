"use client";

/**
 * "How does Coppervale Health pay you?" One agreement, in as few taps as it takes: the kind of pay, the amount, how long it is
 * locked in, what happens after, and the notice. The next question shows only once the one before it makes sense, and a save
 * with only an amount is fine: what was not said stays unsaid.
 *
 * Under the questions a small card says what the answers come to ("Committed to February 28"), worked out by the same code as
 * the page (store.ts whatIf), before anything is saved. Editing sends only the parts that were changed.
 */
import { useMemo, useState, type ReactNode } from "react";
import { plusDays, sameDay } from "@/lib/money";
import type { AfterTerm, Face, MoneyOp, PayKind, TermInput, WantNext } from "@/lib/moneyTypes";
import { usd } from "./chart";
import { Back, B, Card, Choices, DayBox, DayChoice, Dollars, Lab, MonthBox, Num, Pair, asDollars, dayShort, dayWords, dollars, isDay, monthWords, useTop } from "./parts";
import { refusal, whatIf } from "./store";

interface Draft {
  kind: PayKind;
  amount: string;
  every: 1 | 3 | 6 | 12;
  hours: string;
  minHours: string;
  lock: "day" | "monthly" | null;
  until: string | null;
  canLeave: boolean | null;
  early: number | null;
  earlyOther: boolean;
  then: AfterTerm | null;
  renew: number | null;
  renewOther: boolean;
  notice: number | "unsure" | null;
  noticeOther: boolean;
  next: string | null;
  steps: { from: string | null; amount: string }[];
  want: WantNext | null;
}

const text = (v: string | number | null | undefined): string => (v == null ? "" : typeof v === "number" ? asDollars(v) : v);
const NOTICES = [0, 30, 60];
const EARLIES = [15, 30, 60];
const draftOf = (t: TermInput | null): Draft => ({
  kind: t?.kind ?? "retainer",
  amount: text(t?.amount),
  every: t?.every ?? 1,
  hours: t?.hours == null ? "" : String(t.hours),
  minHours: t?.minHours == null ? "" : String(t.minHours),
  lock: isDay(t?.until) ? "day" : t && t.until === null ? "monthly" : null,
  until: isDay(t?.until) ? t!.until! : null,
  canLeave: t?.early === undefined ? null : t.early !== null,
  early: typeof t?.early === "number" ? t.early : null,
  earlyOther: typeof t?.early === "number" && !EARLIES.includes(t.early),
  then: t?.then ?? null,
  renew: t?.renewMonths ?? null,
  renewOther: t?.renewMonths != null && ![3, 6, 12].includes(t.renewMonths),
  notice: t?.notice ?? null,
  noticeOther: typeof t?.notice === "number" && !NOTICES.includes(t.notice),
  next: isDay(t?.next) ? t!.next! : null,
  steps: (t?.steps ?? []).map((s) => ({ from: s.from.slice(0, 7), amount: text(s.amount) })),
  want: t?.want ?? null,
});
const whole = (t: string): number | null => {
  const n = Number(t.replace(/[^\d.]/g, ""));
  return t.trim() && Number.isFinite(n) ? n : null;
};
/** The answers, as the form sends them. What the kind of pay has no use for is left out. */
function inputOf(d: Draft): TermInput {
  const t: TermInput = { kind: d.kind, amount: d.amount };
  if (d.kind === "project") {
    if (d.until) t.until = d.until;
    if (d.want) t.want = d.want;
    return t;
  }
  if (d.kind === "hourly") {
    if (d.hours) t.hours = d.hours;
    if (d.minHours) t.minHours = d.minHours;
  } else {
    if (d.every !== 1) t.every = d.every;
    const steps = d.steps.filter((s) => s.from && s.amount.trim());
    if (steps.length) t.steps = steps.map((s) => ({ from: s.from!, amount: s.amount }));
  }
  if (d.lock === "day" && d.until) {
    t.until = d.until;
    if (d.canLeave !== null) t.early = d.canLeave ? (d.early ?? "unsure") : null;
    if (d.then) t.then = d.then;
    if (d.then === "renews" && d.renew) t.renewMonths = d.renew;
  } else if (d.lock === "monthly") {
    t.until = null;
    if (d.next) t.next = d.next;
  }
  if (d.notice !== null) t.notice = d.notice;
  return t;
}
/** Only the parts that were changed, with a null for each that was taken away. */
function changed(was: TermInput, now: TermInput): TermInput {
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(was), ...Object.keys(now)]) as Set<keyof TermInput>) {
    if (JSON.stringify(was[k]) === JSON.stringify(now[k])) continue;
    out[k] = now[k] === undefined ? null : now[k];
  }
  return out as TermInput;
}

const PER: Record<number, string> = { 1: "each month", 3: "every 3 months", 6: "every 6 months", 12: "each year" };

export function TermForm({
  face,
  over,
  title,
  start,
  edit,
  shared,
  today,
  back,
  backTo = "Money",
  op,
  save,
  onSave,
  top,
  foot,
}: {
  face: Face;
  /** "Client 1 of 3". */
  over?: string | null;
  title?: string;
  start: TermInput | null;
  /** An agreement already on file: only what changed is sent. */
  edit?: boolean;
  /** The pay came from their seat, where members can open it. */
  shared?: boolean;
  today: string;
  back: () => void;
  backTo?: string;
  /** The tap these answers make: used for the save, and for the small card before it. */
  op: (t: TermInput) => MoneyOp;
  save: string;
  /** Passed the rules: save it and go on at once. Null: nothing was changed. */
  onSave: (op: MoneyOp | null) => void;
  /** Something above the questions (the client's name, when a file's draft is being changed). */
  top?: ReactNode;
  foot?: ReactNode;
}) {
  const [d, setD] = useState<Draft>(() => draftOf(start));
  const [was] = useState<TermInput>(() => inputOf(draftOf(start)));
  const [bad, setBad] = useState<{ field: string; say: string } | null>(null);
  const [moreEvery, setMoreEvery] = useState(d.every !== 1);
  const head = useTop(face.name);
  const set = (p: Partial<Draft>) => {
    setD((x) => ({ ...x, ...p }));
    setBad(null);
  };
  const input = useMemo(() => inputOf(d), [d]);
  const sent = edit ? changed(was, input) : input;
  const err = (...f: string[]) => (bad && f.includes(bad.field) ? bad.say : null);

  /* ---- what the answers come to ---- */
  const amount = dollars(d.amount);
  // `op` is a new function on every draw; what it makes depends on the answers alone.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const then = useMemo(() => (amount ? whatIf(op(edit ? changed(was, input) : input)) : null), [input, amount, edit, was]);
  const row = then?.clients.find((x) => x.face.name === face.name) ?? null;
  const pairs: ReactNode[] = [];
  if (amount && d.kind === "hourly") {
    const [full, sure] = [whole(d.hours) ?? 0, whole(d.minHours) ?? 0];
    if (full || sure) {
      pairs.push(<Pair key="c" tone="c" label="Committed" value={`${usd(amount * sure * 100)} a month`} />);
      if (full > sure) pairs.push(<Pair key="r" tone="r" label="Forecast" value={`${usd(amount * (full - sure) * 100)} a month`} />);
    }
  } else if (row && d.kind === "retainer") {
    if (d.lock === "monthly" && d.next && row.committedTo) {
      const sure = row.committedTo.day;
      pairs.push(<Pair key="c" tone="c" label="Committed" value={`${dayShort(d.next <= sure ? d.next : today)} to ${dayShort(sure)}`} />);
      pairs.push(<Pair key="r" tone="r" label="Forecast" value={`${dayShort(plusDays(sure, 1))} on`} />);
    } else if (d.lock === "day" && d.canLeave && d.early !== null && row.committedTo) pairs.push(<Pair key="e" tone="c" label="Committed to" value={row.committedTo.words} />);
    if (input.steps?.length) pairs.push(<Pair key="s" label="Next 12 months" value={usd(row.best)} />);
  }
  if (d.lock === "day" && d.until && d.then === "renews" && d.renew) {
    const from = plusDays(d.until, 1);
    pairs.push(<Pair key="t" label="Next term" value={`${dayShort(from)} to ${dayShort(plusDays(sameDay(from, d.renew), -1))}`} />);
  }

  const go = () => {
    if (!d.amount.trim()) return setBad({ field: "amount", say: "Type what they pay you." });
    if (edit && !Object.keys(sent).length) return onSave(null);
    const no = refusal(op(sent));
    if (no) return setBad(no);
    onSave(op(sent));
  };

  return (
    <div className="mo-narrow">
      <Back to={backTo} onClick={back} />
      {over && <p className="mo-over">{over}</p>}
      <h1 className="mo-h1" ref={head} tabIndex={-1}>
        {title ?? `How does ${face.name} pay you?`}
      </h1>
      {top}
      <Choices
        items={[
          { k: "retainer" as PayKind, label: "Retainer" },
          { k: "project" as PayKind, label: "Project" },
          { k: "hourly" as PayKind, label: "Hourly" },
        ]}
        on={d.kind}
        set={(kind) => set({ kind })}
      />
      {d.kind === "retainer" && (
        <>
          <Dollars q={`How much ${PER[d.every]}?`} value={d.amount} onChange={(t) => set({ amount: t })} autoFocus={!start} error={err("amount")} />
          {shared && start?.amount != null && (
            <p style={{ marginTop: 8 }}>
              <Lab quiet>Shared on Merlin</Lab>
            </p>
          )}
          {moreEvery ? (
            <Choices
              q="How often do they pay?"
              small
              cols={2}
              items={[
                { k: 1, label: "Every month" },
                { k: 3, label: "Every 3 months" },
                { k: 6, label: "Every 6 months" },
                { k: 12, label: "Once a year" },
              ]}
              on={d.every}
              set={(k) => set({ every: k as Draft["every"] })}
            />
          ) : null}
          {d.steps.map((s, i) => (
            <div key={i} style={{ marginTop: i ? 0 : 20 }}>
              {i === 0 && <p className="mo-q" style={{ marginTop: 0 }}>Price changes later</p>}
              <div className="mo-step">
                <MonthBox bare label="From which month" from={today.slice(0, 7)} near={today} value={s.from} onChange={(from) => set({ steps: d.steps.map((x, k) => (k === i ? { ...x, from } : x)) })} />
                <Dollars label={`What they pay from ${s.from ? monthWords(s.from, today) : "then"}`} placeholder="$9,350" value={s.amount} onChange={(amount) => set({ steps: d.steps.map((x, k) => (k === i ? { ...x, amount } : x)) })} />
                <button type="button" className="mo-del" aria-label="Take this change off" onClick={() => set({ steps: d.steps.filter((_, k) => k !== i) })}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
            </div>
          ))}
          {d.steps.length > 0 && <p className="mo-foot" style={{ textAlign: "left", marginTop: 8 }}>A month off is $0.</p>}
          {err("steps") && (
            <p className="mo-err" role="alert">
              {err("steps")}
            </p>
          )}
          <p className="mo-more">
            <button type="button" className="mo-link" onClick={() => set({ steps: [...d.steps, { from: null, amount: "" }] })}>
              {d.steps.length ? "+ Add another change" : "+ Price changes later"}
            </button>
          </p>
          {!moreEvery && (
            <p style={{ marginTop: 4 }}>
              <button type="button" className="mo-link" onClick={() => setMoreEvery(true)}>
                + Paid quarterly or yearly
              </button>
            </p>
          )}
        </>
      )}
      {d.kind === "hourly" && (
        <>
          <Dollars q="What does an hour cost?" value={d.amount} onChange={(t) => set({ amount: t })} placeholder="$250" autoFocus={!start} error={err("amount")} />
          <Num q="Hours in a usual month" value={d.hours} onChange={(hours) => set({ hours })} placeholder="25" />
          <Num q="Fewest hours they pay for" value={d.minHours} onChange={(minHours) => set({ minHours })} placeholder="0" />
        </>
      )}
      {d.kind === "project" && (
        <>
          <Dollars q="What is the whole project worth?" value={d.amount} onChange={(t) => set({ amount: t })} placeholder="$15,000" autoFocus={!start} error={err("amount")} />
          <DayBox q="When does the project end?" value={d.until} onChange={(until) => set({ until, lock: "day" })} error={err("until")} />
          <Choices
            q="What do you want next?"
            items={[
              { k: "retainer" as WantNext, label: "Retainer" },
              { k: "project" as WantNext, label: "New project" },
              { k: "nothing" as WantNext, label: "Nothing" },
            ]}
            on={d.want ?? undefined}
            set={(want) => set({ want })}
          />
        </>
      )}
      {d.kind !== "project" && (
        <>
          <DayChoice q="Locked in until when?" day={d.until} on={d.lock === "day" && d.until ? "day" : d.lock === "monthly" ? "other" : null} onDay={(until) => set({ until, lock: "day" })} other="Month to month" onOther={() => set({ lock: "monthly" })} />
          {err("until", "months") && (
            <p className="mo-err" role="alert">
              {err("until", "months")}
            </p>
          )}
          {d.lock === "day" && d.until && (
            <>
              <Choices
                q={`Can ${face.short} leave before ${dayWords(d.until, today)}?`}
                items={[
                  { k: "no", label: "No" },
                  { k: "yes", label: "Yes, with notice" },
                ]}
                on={d.canLeave === null ? undefined : d.canLeave ? "yes" : "no"}
                set={(k) => set({ canLeave: k === "yes" })}
              />
              {d.canLeave && (
                <>
                  <Choices
                    q="How much notice?"
                    cols={4}
                    items={[
                      { k: "15", label: "15 days" },
                      { k: "30", label: "30 days" },
                      { k: "60", label: "60 days" },
                      { k: "other", label: "Other" },
                    ]}
                    on={d.earlyOther ? "other" : d.early === null ? undefined : String(d.early)}
                    set={(k) => set(k === "other" ? { earlyOther: true, early: null } : { earlyOther: false, early: Number(k) })}
                  />
                  {d.earlyOther && <Num label="Days of notice to leave early" value={d.early === null ? "" : String(d.early)} onChange={(t) => set({ early: whole(t) })} placeholder="Days" after="days" />}
                </>
              )}
              <Choices
                q={`What happens after ${dayWords(d.until, today)}?`}
                items={[
                  { k: "monthly" as AfterTerm, label: "Month to month" },
                  { k: "renews" as AfterTerm, label: "Renews" },
                  { k: "ends" as AfterTerm, label: "Ends" },
                ]}
                on={d.then ?? undefined}
                set={(k) => set({ then: k })}
              />
              {d.then === "renews" && (
                <>
                  <Choices
                    q="Renews for how long?"
                    cols={4}
                    items={[
                      { k: "3", label: "3 months" },
                      { k: "6", label: "6 months" },
                      { k: "12", label: "12 months" },
                      { k: "other", label: "Other" },
                    ]}
                    on={d.renewOther ? "other" : d.renew === null ? undefined : String(d.renew)}
                    set={(k) => set(k === "other" ? { renewOther: true, renew: null } : { renewOther: false, renew: Number(k) })}
                  />
                  {d.renewOther && <Num label="Months it renews for" value={d.renew === null ? "" : String(d.renew)} onChange={(t) => set({ renew: whole(t) })} placeholder="Months" after="months" />}
                </>
              )}
            </>
          )}
          {d.lock === "monthly" && <DayBox q="Next month starts" near={today} value={d.next} onChange={(next) => set({ next })} error={err("next")} />}
          <Choices
            q="How much notice to opt out?"
            cols={5}
            items={[
              { k: "0", label: "None" },
              { k: "30", label: "30 days" },
              { k: "60", label: "60 days" },
              { k: "other", label: "Other" },
              { k: "unsure", label: "Not sure" },
            ]}
            on={d.noticeOther ? "other" : d.notice === null ? undefined : String(d.notice)}
            set={(k) => set(k === "other" ? { noticeOther: true, notice: null } : { noticeOther: false, notice: k === "unsure" ? "unsure" : Number(k) })}
          />
          {d.noticeOther && <Num label="Days of notice to opt out" value={typeof d.notice === "number" ? String(d.notice) : ""} onChange={(t) => set({ notice: whole(t) })} placeholder="Days" after="days" />}
        </>
      )}
      {pairs.length > 0 && <Card className="tight">{pairs}</Card>}
      {bad && !["amount", "until", "months", "next", "steps"].includes(bad.field) && (
        <p className="mo-err" role="alert">
          {bad.say}
        </p>
      )}
      <B go full onClick={go}>
        {save}
      </B>
      {foot}
    </div>
  );
}
