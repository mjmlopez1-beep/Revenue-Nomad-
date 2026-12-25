"use client";

/**
 * "How does Coppervale Health pay you?" One agreement, in as few taps as it takes: the kind of pay, the amount, how long it is
 * locked in, what happens after, and the notice. The next question shows only once the one before it makes sense. Each opens
 * with the answer that no answer counts as, already chosen, so a save with only an amount keeps what the screen says.
 *
 * Under the questions a small card says what the answers come to ("Committed to February 28"), worked out by the same code as
 * the page (store.ts whatIf), before anything is saved. Editing sends only the parts that were changed.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { plusDays, plusMonths, sameDay } from "@/lib/money";
import type { AfterTerm, Face, MoneyOp, PayKind, TermInput, WantNext } from "@/lib/moneyTypes";
import { hoursIn, monthsIn } from "@/lib/moneyTyped";
import { ASK, FORM, PICK } from "@/lib/moneyWords";
import { Beside } from "./Beside";
import { usd } from "./chart";
import { useMo } from "./nav";
import { Back, B, Card, Choices, DayBox, DayChoice, Dollars, Lab, ListBox, MonthBox, Num, Pair, asDollars, dayShort, dollars, isDay, monthWords, useTop } from "./parts";
import { refusal, whatIf } from "./store";

interface Draft {
  kind: PayKind;
  /** The first day of work, or its month: asked for a new agreement beside one on file. */
  start: string | null;
  amount: string;
  every: 1 | 3 | 6 | 12;
  hours: string;
  minHours: string;
  lock: "day" | "monthly";
  until: string | null;
  canLeave: boolean;
  /** A number is one of the answers; what was typed under "Other" stays as it was typed, "2 weeks" too. */
  early: number | string | null;
  earlyOther: boolean;
  then: AfterTerm;
  renew: number | string | null;
  renewOther: boolean;
  /** Null until it is answered: noticeNow says what counts till then. */
  notice: number | string | null;
  noticeOther: boolean;
  next: string | null;
  steps: { from: string | null; amount: string }[];
  want: WantNext | null;
}

const text = (v: string | number | null | undefined): string => (v == null ? "" : typeof v === "number" ? asDollars(v) : v);
const NOTICES = [0, 30, 60];
const EARLIES = [15, 30, 60];
/** `from`: the first day of work until another is picked, for a new agreement beside one on file. */
const draftOf = (t: TermInput | null, from: string | null = null): Draft => ({
  kind: t?.kind ?? "retainer",
  // A deal says a month: work starts on its first day until another is picked.
  start: t?.start ? (t.start.length === 7 ? `${t.start}-01` : t.start) : from,
  amount: text(t?.amount),
  every: t?.every ?? 1,
  hours: t?.hours == null ? "" : String(t.hours),
  minHours: t?.minHours == null ? "" : String(t.minHours),
  lock: isDay(t?.until) ? "day" : "monthly",
  until: isDay(t?.until) ? t!.until! : null,
  canLeave: t?.early != null,
  early: typeof t?.early === "number" ? t.early : null,
  earlyOther: typeof t?.early === "number" && !EARLIES.includes(t.early),
  then: t?.then ?? "monthly",
  renew: t?.renewMonths ?? null,
  renewOther: t?.renewMonths != null && ![3, 6, 12].includes(t.renewMonths as number),
  notice: t?.notice ?? null,
  noticeOther: typeof t?.notice === "number" && !NOTICES.includes(t.notice),
  next: isDay(t?.next) ? t!.next! : null,
  steps: (t?.steps ?? []).map((s) => ({ from: s.from.slice(0, 7), amount: text(s.amount) })),
  want: t?.want ?? null,
});
const said = (v: string | number | null): v is string | number => v !== null && v !== "";
/** The notice to opt out. Until it is answered: what they need to leave early, else not known. */
const noticeNow = (d: Draft): number | string | null => (d.noticeOther ? d.notice : (d.notice ?? (d.lock === "day" && d.canLeave && said(d.early) ? d.early : "unsure")));
/** The answers, as the form sends them. What the kind of pay has no use for is left out. */
function inputOf(d: Draft): TermInput {
  const t: TermInput = { kind: d.kind, amount: d.amount, ...(d.start ? { start: d.start } : {}) };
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
    t.early = d.canLeave ? (said(d.early) ? d.early : "unsure") : null;
    t.then = d.then;
    if (d.then === "renews" && said(d.renew)) t.renewMonths = d.renew;
  } else {
    t.until = null;
    if (d.next) t.next = d.next;
  }
  // An agreement that just ends takes no notice to end.
  const notice = t.until && d.then === "ends" ? null : noticeNow(d);
  if (said(notice)) t.notice = notice;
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

/**
 * The one lime button of a form. On a phone it waits over the bottom menu until its own place at the form's end comes into view:
 * a long form never hides it.
 */
function Pinned({ children }: { children: ReactNode }) {
  const { wide } = useMo();
  const ref = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState<string | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || wide) return setUp(null);
    const read = () => {
      const menu = document.querySelector("nav.m-tabbar")?.getBoundingClientRect();
      const floor = (menu?.height ? menu.top : window.innerHeight) - 12;
      const r = el.getBoundingClientRect();
      setUp(r.bottom > floor ? JSON.stringify({ left: r.left, width: r.width, bottom: window.innerHeight - floor }) : null);
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(document.body);
    window.addEventListener("scroll", read, { passive: true, capture: true });
    window.addEventListener("resize", read);
    return () => {
      watch.disconnect();
      window.removeEventListener("scroll", read, { capture: true });
      window.removeEventListener("resize", read);
    };
  }, [wide]);
  return (
    <div className={`mo-pin${up ? " up" : ""}`} ref={ref}>
      <div style={up ? (JSON.parse(up) as { left: number; width: number; bottom: number }) : undefined}>{children}</div>
    </div>
  );
}

export function TermForm({
  face,
  over,
  title,
  start,
  edit,
  started,
  shared,
  at,
  say,
  today,
  back,
  backTo = "Money",
  op,
  save,
  onSave,
  who,
  top,
  last,
  foot,
}: {
  face: Face;
  /** "Client 1 of 3". */
  over?: string | null;
  title?: string;
  start: TermInput | null;
  /** An agreement already on file: only what changed is sent. */
  edit?: boolean;
  /** Ask when it starts: a new agreement beside one on file. */
  started?: boolean;
  /** The pay came from their seat, where members can open it. */
  shared?: boolean;
  /** Open at this question ("start", "until"), with what is missing there when something is. */
  at?: string;
  say?: string;
  today: string;
  back: () => void;
  backTo?: string;
  /** The tap these answers make: used for the save, and for the small card before it. */
  op: (t: TermInput) => MoneyOp;
  save: string;
  /** Passed the rules: save it and go on at once. Null: nothing was changed. */
  onSave: (op: MoneyOp | null) => void;
  /** The client this is about, over the headline: a page of their own. */
  who?: ReactNode;
  /** Something above the questions (the client's name, when a file's draft is being changed). */
  top?: ReactNode;
  /** One more answer under the questions, for these answers. */
  last?: (t: TermInput) => ReactNode;
  /** The links under the button. `keep` hands over what is typed so far, as the button does; null while no amount is typed. */
  foot?: ReactNode | ((keep: (then: (op: MoneyOp | null) => void) => void) => ReactNode);
}) {
  const [d, setD] = useState<Draft>(() => draftOf(start, started && !edit ? `${plusMonths(today.slice(0, 7), 1)}-01` : null));
  const [was] = useState<TermInput>(() => inputOf(draftOf(start)));
  /** The first day of work: for a new agreement, and where one is on file or stands in the SOW, so that it can be put right. */
  const first = !!started || (!!edit && !!start?.start);
  const began = isDay(start?.start) && start.start < today;
  /** A month to month agreement counts its months from the first day of work. Without one, or beside one on file, the next month's first day is asked. */
  const monthly = !first || (!!edit && isDay(start?.next));
  const [bad, setBad] = useState<{ field: string; say: string } | null>(say ? { field: at ?? "", say } : null);
  const box = useRef<HTMLDivElement>(null);
  // What is missing is said at its own question, which may be out of sight by the time the button is tapped.
  useEffect(() => {
    const el = bad && box.current?.querySelector(".mo-err");
    const r = el && el.getBoundingClientRect();
    if (r && (r.top < 60 || r.bottom > window.innerHeight - 150)) void el.scrollIntoView({ block: "center" });
  }, [bad]);
  useEffect(() => {
    if (!at) return;
    const part = box.current?.querySelector(`[data-part="${at}"]`);
    if (at === "amount" || !part) window.scrollTo({ top: 0 });
    else part.scrollIntoView({ block: "center" });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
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
  const amount = dollars(d.amount, d.kind === "retainer" ? d.every : 1);
  const made = amount ? JSON.stringify(op(sent)) : null;
  const then = useMemo(() => (made ? whatIf(JSON.parse(made) as MoneyOp) : null), [made]);
  const row = then?.clients.find((x) => x.face.name === face.name) ?? null;
  const pairs: ReactNode[] = [];
  if (amount && d.kind === "hourly") {
    const [full, sure] = [hoursIn(d.hours) ?? 0, hoursIn(d.minHours) ?? 0];
    if (full || sure) {
      pairs.push(<Pair key="c" tone="c" label="Committed" value={`${usd(amount * sure * 100)} a month`} />);
      if (full > sure) pairs.push(<Pair key="r" tone="r" label="Forecast" value={`${usd(amount * (full - sure) * 100)} a month`} />);
    }
  } else if (row && d.kind === "retainer") {
    const from = d.next ?? d.start;
    if (d.lock === "monthly" && isDay(from) && row.committedTo) {
      const sure = row.committedTo.day;
      pairs.push(<Pair key="c" tone="c" label="Committed" value={`${dayShort(from >= today && from <= sure ? from : today)} to ${dayShort(sure)}`} />);
      pairs.push(<Pair key="r" tone="r" label="Forecast" value={`${dayShort(plusDays(sure, 1))} on`} />);
    } else if (d.lock === "day" && d.canLeave && said(d.early) && row.committedTo) pairs.push(<Pair key="e" tone="c" label="Committed to" value={row.committedTo.words} />);
    if (input.steps?.length) pairs.push(<Pair key="s" label={ASK.next12} value={usd(row.best)} />);
  }
  const renew = said(d.renew) ? monthsIn(d.renew) : null;
  if (d.lock === "day" && d.until && d.then === "renews" && renew) {
    const from = plusDays(d.until, 1);
    pairs.push(<Pair key="t" label={ASK.nextTerm} value={`${dayShort(from)} to ${dayShort(plusDays(sameDay(from, renew), -1))}`} />);
  }

  const keep = (leave: (op: MoneyOp | null) => void) => {
    if (edit && !Object.keys(sent).length) return leave(null);
    const no = refusal(op(sent));
    if (no) return setBad(no);
    leave(op(sent));
  };
  const go = () => (d.amount.trim() ? keep(onSave) : setBad({ field: "amount", say: "Type what they pay you." }));

  /* ---- the notice: buttons under a contract, one box beside "Next month starts" for month to month ---- */
  const notice = noticeNow(d);
  const days = typeof notice === "string" && notice !== "unsure" ? notice : typeof notice === "number" && !NOTICES.includes(notice) ? String(notice) : d.noticeOther ? "" : null;
  const notices = {
    items: [...PICK.notice.slice(0, 3).map((x) => ({ k: String(x.v), label: x.t as string })), { k: "other", label: PICK.other as string }, { k: "unsure", label: "Not sure" }],
    on: days !== null ? "other" : String(notice),
    set: (k: string) => set(k === "other" ? { noticeOther: true, notice: days } : { noticeOther: false, notice: k === "unsure" ? "unsure" : Number(k) }),
  };
  const daysBox = days !== null && <Num label="Days of notice to opt out" value={days} onChange={(notice) => set({ notice, noticeOther: true })} placeholder="Days" after="days" error={err("notice")} />;

  const more = last?.(input);
  const begins = first && (
    <div data-part="start">
      <DayBox q={began ? ASK.began : ASK.start} near={today} value={isDay(d.start) ? d.start : null} onChange={(day) => set({ start: day })} error={err("start")} />
    </div>
  );
  return (
    <Beside
      then={then}
      box={box}
      head={
        <>
          <Back to={backTo} onClick={back} />
          {over && <p className="mo-over">{over}</p>}
          {who}
          <h1 className="mo-h1" ref={head} tabIndex={-1}>
            {title ?? ASK.pays(face.name)}
          </h1>
        </>
      }
    >
      {top}
      <Choices
        label={ASK.pays(face.name)}
        items={PICK.kinds.map((x) => ({ k: x.v as PayKind, label: x.t }))}
        on={d.kind}
        set={(kind) => set({ kind })}
      />
      {d.kind === "retainer" && (
        <>
          <Dollars q={ASK.amount("retainer", d.every)} value={d.amount} onChange={(t) => set({ amount: t })} autoFocus={!start} error={err("amount")} />
          {shared && start?.amount != null && (
            <p style={{ marginTop: 8 }}>
              <Lab quiet>Shared on Merlin</Lab>
            </p>
          )}
          {moreEvery ? (
            <Choices
              q={ASK.every}
              small
              cols={2}
              items={PICK.every.map((x) => ({ k: x.v as number, label: x.t }))}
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
          {d.steps.length > 0 && <p className="mo-foot left" style={{ marginTop: 8 }}>{ASK.stepOff}</p>}
          {err("steps") && (
            <p className="mo-err" role="alert">
              {err("steps")}
            </p>
          )}
          <div className="mo-links row small">
            <button type="button" className="mo-link" onClick={() => set({ steps: [...d.steps, { from: null, amount: "" }] })}>
              {d.steps.length ? "+ Add another change" : ASK.steps}
            </button>
            {!moreEvery && (
              <button type="button" className="mo-link" onClick={() => setMoreEvery(true)}>
                + Paid quarterly or yearly
              </button>
            )}
          </div>
        </>
      )}
      {d.kind === "hourly" && (
        <>
          <Dollars q={ASK.amount("hourly")} value={d.amount} onChange={(t) => set({ amount: t })} placeholder="$250" autoFocus={!start} error={err("amount")} />
          <Num q={ASK.hours} value={d.hours} onChange={(hours) => set({ hours })} placeholder="25" />
          <Num q={ASK.minHours} value={d.minHours} onChange={(minHours) => set({ minHours })} placeholder="0" />
        </>
      )}
      {d.kind === "project" && (
        <>
          <Dollars q={ASK.amount("project")} value={d.amount} onChange={(t) => set({ amount: t })} placeholder="$15,000" autoFocus={!start} error={err("amount")} />
          {begins}
          <div data-part="until">
            <DayBox q={ASK.ends} value={d.until} onChange={(until) => set({ until, lock: "day" })} error={err("until")} />
          </div>
          <Choices
            q={ASK.want}
            items={PICK.want.map((x) => ({ k: x.v as WantNext, label: x.t }))}
            on={d.want ?? undefined}
            set={(want) => set({ want })}
          />
        </>
      )}
      {d.kind !== "project" && (
        <>
          {begins}
          <div data-part="until">
            <DayChoice q={ASK.until} day={d.until} on={d.lock === "day" && d.until ? "day" : "other"} onDay={(until) => set({ until, lock: "day" })} other={PICK.monthToMonth} onOther={() => set({ lock: "monthly" })} />
            {err("until", "months") && (
              <p className="mo-err" role="alert">
                {err("until", "months")}
              </p>
            )}
          </div>
          {d.lock === "day" && d.until && (
            <>
              <Choices
                q={ASK.early(face.short, d.until, today)}
                items={PICK.early.map((x) => ({ k: x.v === null ? "no" : "yes", label: x.t }))}
                on={d.canLeave ? "yes" : "no"}
                set={(k) => set({ canLeave: k === "yes" })}
              />
              {d.canLeave && (
                <>
                  <Choices
                    q={ASK.earlyNotice}
                    cols={4}
                    items={[...PICK.earlyNotice.map((x) => ({ k: String(x.v), label: x.t as string })), { k: "other", label: PICK.other }]}
                    on={d.earlyOther ? "other" : d.early === null ? undefined : String(d.early)}
                    set={(k) => set(k === "other" ? { earlyOther: true, early: null } : { earlyOther: false, early: Number(k) })}
                  />
                  {d.earlyOther && <Num label="Days of notice to leave early" value={d.early === null ? "" : String(d.early)} onChange={(early) => set({ early })} placeholder="Days" after="days" />}
                </>
              )}
              <div data-part="then">
                <Choices q={ASK.after(d.until, today)} items={PICK.after.map((x) => ({ k: x.v as AfterTerm, label: x.t }))} on={d.then} set={(k) => set({ then: k })} />
              </div>
              {d.then === "renews" && (
                <>
                  <Choices
                    q={ASK.renews}
                    cols={4}
                    items={[...PICK.renews.map((x) => ({ k: String(x.v), label: x.t as string })), { k: "other", label: PICK.other }]}
                    on={d.renewOther ? "other" : d.renew === null ? undefined : String(d.renew)}
                    set={(k) => set(k === "other" ? { renewOther: true, renew: null } : { renewOther: false, renew: Number(k) })}
                  />
                  {d.renewOther && <Num label="Months it renews for" value={d.renew === null ? "" : String(d.renew)} onChange={(renew) => set({ renew })} placeholder="Months" after="months" />}
                </>
              )}
            </>
          )}
          {d.lock === "monthly" ? (
            <div data-part="notice">
              <div className={monthly ? "mo-side" : undefined}>
                {monthly && <DayBox q={FORM.next} near={today} value={d.next} onChange={(next) => set({ next })} error={err("next")} />}
                <ListBox q={FORM.notice} {...notices} />
              </div>
              {daysBox}
            </div>
          ) : d.then === "ends" ? null : (
            <div data-part="notice">
              <Choices q={ASK.notice} cols={5} {...notices} />
              {daysBox}
            </div>
          )}
        </>
      )}
      {/* No question over it: room says that it belongs to the whole agreement, not to the notice. */}
      {more && <div style={{ marginTop: 24 }}>{more}</div>}
      {pairs.length > 0 && <Card className="tight">{pairs}</Card>}
      {bad && !["amount", "until", "months", "next", "steps", ...(first ? ["start"] : []), ...(days !== null ? ["notice"] : [])].includes(bad.field) && (
        <p className="mo-err" role="alert">
          {bad.say}
        </p>
      )}
      <Pinned>
        <B go full onClick={go}>
          {save}
        </B>
      </Pinned>
      {typeof foot === "function" ? foot((leave) => (d.amount.trim() ? keep(leave) : leave(null))) : foot}
    </Beside>
  );
}
