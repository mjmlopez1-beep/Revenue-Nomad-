"use client";

/**
 * The renewal helper, the monthly goal, a deal that was won, and a deal whose month passed.
 * Nothing on any of them is sent to anyone: the renewal is a note the member changes and sends themselves.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { monthsApart, plusMonths } from "@/lib/money";
import { renewalOf } from "@/lib/moneyLook";
import { renewalPlan } from "@/lib/moneyPlan";
import type { MoneyOp, PlanChoice, RenewalPlan, TermInput } from "@/lib/moneyTypes";
import { AFTER_WORDS, ASK, BUTTON, CLIENT, FORM, FORM_MORE, GOAL, MOVE, PICK, SAY, dayFull, everyWord, monthWord, payLine } from "@/lib/moneyWords";
import { copyText } from "../../../hooks";
import { useToast } from "../../../../ui/shared";
import { Beside } from "./Beside";
import { usd } from "./chart";
import { LENGTH_SAY, Length, lengthOf, monthsOf } from "../Length";
import { Who } from "./Client";
import { Acts, MoveCard } from "./Home";
import { Squares } from "./Months";
import { useMo } from "./nav";
import { B, Back, Card, Choices, DayChoice, Dollars, Fact, Instead, Lab, Logo, MonthBox, MonthCell, Num, Pair, dollars, monthWords, nextMonths, replacesOf, useThere, useTop } from "./parts";
import { money, refusal, whatIf } from "./store";
import { TermForm } from "./TermForm";

/* ---------- "What will you ask for?" ---------- */

type PlanOp = Extract<MoneyOp, { op: "renewalPlan" }>;

/**
 * The renewal's choices. They come from the server's own code, run on the page (lib/moneyPlan.ts), so they are there with the
 * tap and follow the boxes as they are typed in. Only the note is asked of the server: it writes it in the member's voice.
 */
export function Renewal({ id, months, retainer }: { id: string; months?: number; retainer?: boolean }) {
  const { page, wide, back, backTo, go } = useMo();
  const toast = useToast();
  const x = page.clients.find((c) => c.id === id);
  const [tapped, setTapped] = useState<PlanChoice | null>(null);
  const [hours, setHours] = useState("");
  const [amount, setAmount] = useState("");
  /** After a project: how long the retainer runs. Null: with no end. */
  const [long, setLong] = useState<number | null>(months ?? 6);
  const [lasts, setLasts] = useState(lengthOf(months ?? 6, true));
  /** The button was tapped before it had a price. */
  const [need, setNeed] = useState(false);
  const [note, setNote] = useState<RenewalPlan["note"]>(null);
  const [busy, setBusy] = useState(false);
  const top = useTop(note ? "note" : "ask");
  // Nothing they pay goes on: it is an offer after a project.
  const offers = useMemo(() => {
    const c = page.source.clients.find((k) => k.id === id);
    return !!c && !renewalOf(c, page.today).base;
  }, [page.source, page.today, id]);
  const opOf = (choice: PlanChoice | null, typed = true): PlanOp => ({
    op: "renewalPlan",
    client: id,
    ...(offers ? { months: long } : months ? { months } : {}),
    ...(typed && hours.trim() ? { hours } : {}),
    ...(typed && amount.trim() ? { amount } : {}),
    ...(choice ? { choice } : {}),
  });
  const { plan, no, asksHours } = useMemo(() => {
    // What was typed may not make a price yet: the choices stay as they were, and the box says what is missing.
    const [full, ...rest] = [opOf(tapped), opOf(null), opOf(null, false)].map((o) => renewalPlan(page.source, o));
    const good = [full, ...rest].find((r) => r.ok);
    // Hours that are not on file are asked for, and the box stays while they are typed.
    const file = rest[1];
    return { plan: good?.ok ? good.plan : null, no: full.ok ? null : full, asksHours: file.ok && file.plan.needsHours };
  }, [page.source, id, months, long, offers, tapped, hours, amount]); // eslint-disable-line react-hooks/exhaustive-deps
  useThere(!!x, back);
  if (!x) return <Back to={backTo} onClick={back} />;
  if (note)
    return (
      <div className="mo-narrow">
        <Back to="Your choices" onClick={() => setNote(null)} />
        <Who x={x} />
        <h1 className="mo-h1" ref={top} tabIndex={-1}>
          Your note is ready to send.
        </h1>
        <label className="mo-q" htmlFor="mo-subject">
          Subject
        </label>
        <input id="mo-subject" className="mo-in" value={note.subject} onChange={(e) => setNote({ ...note, subject: e.target.value })} />
        <label className="mo-q" htmlFor="mo-body">
          Message
        </label>
        <textarea id="mo-body" className="mo-note" value={note.body} onChange={(e) => setNote({ ...note, body: e.target.value })} rows={10} />
        <B go full onClick={() => (window.location.href = `mailto:${encodeURIComponent(note.to ?? "")}?subject=${encodeURIComponent(note.subject)}&body=${encodeURIComponent(note.body)}`)}>
          Open in email
        </B>
        <B full onClick={() => void copyText(`${note.subject}\n\n${note.body}`).then((ok) => toast(ok ? "Copied." : "Copy didn't work. Select the text and copy it.", !ok))}>
          Copy note
        </B>
        <p className="mo-foot">{SAY.plan}</p>
      </div>
    );
  if (!plan)
    return (
      <div className="mo-narrow">
        <Back to={backTo} onClick={back} />
        <Who x={x} />
        <h1 className="mo-h1" ref={top} tabIndex={-1}>
          {no?.say ?? CLIENT.addPay(x.face.name)}
        </h1>
        <B go full onClick={() => go({ k: "pay", ids: [x.id], n: 0 })}>
          {BUTTON.addPay}
        </B>
      </div>
    );
  const on = tapped ?? plan.choices.find((o) => o.on)?.id ?? "same";
  const picked = plan.choices.find((o) => o.id === on) ?? plan.choices[0];
  const project = plan.ask === ASK.projectPrice;
  /** The sentence for a box: once something is typed in it that is no price, or when the button is tapped without one. */
  const say = (field: string, typed: string, empty: string) => (typed.trim() ? (no && no.field === field ? no.say : null) : need ? empty : null);
  const facts = no ? plan.facts.filter((f) => !f.good) : plan.facts;
  const ready = !no && picked.cents !== null && (!plan.ask || project || monthsOf(lasts) !== null);
  const draft = async () => {
    if (!ready) return setNeed(true);
    setBusy(true);
    const a = await money(opOf(on));
    setBusy(false);
    if (a.ok && a.plan?.note) setNote(a.plan.note);
    else toast(a.ok ? "The note didn't come back. Try again." : a.say, true);
  };
  const face = (o: RenewalPlan["choices"][number]) => (
    <>
      <span>
        {o.title}
        <small>{o.line}</small>
      </span>
      {o.amount ? <span>{o.amount}</span> : <span className="set">Add hours</span>}
    </>
  );
  // What it does to the year, on a computer, tried and not saved. Nobody has said yes: it is a proposal, blue, for the months it
  // is asked for. What it adds to what they would pay by then anyway is all that is new.
  const ends = x.terms.find((t) => !t.past)?.value;
  const offer = (): MoneyOp | null => {
    const c = page.source.clients.find((k) => k.id === id);
    if (!c || picked.cents === null || project) return null;
    const from = renewalOf(c, page.today).from;
    // After a project the retainer starts with the next whole month.
    const start = plan.ask && !from.endsWith("-01") ? `${plusMonths(from.slice(0, 7), 1)}-01` : from;
    const then = page.rows.find((r) => r.id === id)?.cells[page.months.findIndex((m) => m.month === start.slice(0, 7))];
    const same = plan.choices.find((o) => o.id === "same")?.cents ?? 0;
    const cents = plan.ask ? picked.cents : (then ? then.committed + then.forecast : x.cents) + (picked.cents - same) / (ends?.every ?? 1);
    return { op: "addTerm", client: id, set: { kind: "retainer", amount: Math.round(cents) / 100, start, ...(plan.months ? { months: plan.months, then: "ends" } : { until: null }), unsigned: true } };
  };
  const op = ready && wide ? offer() : null;
  const yes = op ? whatIf(op) : null;
  return (
    <Beside
      then={yes}
      title={yes && yes.sum.best !== page.sum.best ? "If they say yes" : undefined}
      head={
        <>
          <Back to={backTo} onClick={back} />
          <Who x={x} />
          <h1 className="mo-h1" ref={top} tabIndex={-1}>
            {plan.title}
          </h1>
        </>
      }
    >
      {!plan.ask && (
        <div className="mo-opts" role="group" aria-label={plan.title}>
          {plan.choices.map((o) => (
            <button key={o.id} type="button" className="mo-opt" data-choice={o.id} aria-pressed={on === o.id} onClick={() => (setTapped(o.id), setAmount(""), setNeed(false))}>
              {face(o)}
            </button>
          ))}
        </div>
      )}
      {asksHours && on === "hours" && <Num q={ASK.hoursNow} value={hours} onChange={setHours} placeholder="20" after="hours" autoFocus error={say("hours", hours, "Add the hours first.")} />}
      {plan.ask && <Dollars q={plan.ask} value={amount} onChange={setAmount} placeholder={project ? "$15,000" : undefined} autoFocus error={say("amount", amount, "Add a price first.")} />}
      {plan.ask && !project && (
        <>
          <p className="mo-q">{ASK.long}</p>
          <Length look="form" label={ASK.long} ongoing="Ongoing" value={lasts} set={(v) => (setLasts(v), monthsOf(v) !== null && setLong(monthsOf(v) || null))} />
          {need && monthsOf(lasts) === null && (
            <p className="mo-err" role="alert">
              {LENGTH_SAY}
            </p>
          )}
        </>
      )}
      {facts.length > 0 && (
        <Card className="tight">
          {facts.map((f) => (
            <Pair key={f.label} label={f.label} value={f.value} good={f.good} />
          ))}
        </Card>
      )}
      <B go full disabled={busy} aria-busy={busy || undefined} onClick={() => void draft()}>
        {busy ? "Writing the note" : project ? "Draft offer" : plan.ask || retainer ? BUTTON.retainer : BUTTON.renewal}
      </B>
    </Beside>
  );
}

/* ---------- the goal ---------- */

export function Goal() {
  const { page, wide, back, backTo, act, home } = useMo();
  const g = page.goal;
  const now = page.today.slice(0, 7);
  const first = g.steps[0];
  const [amount, setAmount] = useState(first ? usd(first.cents) : "");
  const [from, setFrom] = useState<string>(first && first.from.slice(0, 7) > now ? first.from.slice(0, 7) : now);
  const [steps, setSteps] = useState<{ from: string | null; amount: string }[]>(g.steps.slice(1).map((s) => ({ from: s.from.slice(0, 7), amount: usd(s.cents) })));
  const [say, setSay] = useState<{ say: string; field: string } | null>(null);
  const n = dollars(amount);
  const togo = n === null ? null : n * 100 - g.committed;
  const starts = g.starts.slice(0, 2);
  const own = !starts.some((s) => s.month === from);
  const op: MoneyOp = { op: "setGoal", amount, from, steps: steps.filter((s) => s.from && s.amount.trim()).map((s) => ({ from: s.from!, amount: s.amount })) };
  const save = () => {
    const no = refusal(op);
    if (no) return setSay(no);
    home();
    void act(op);
  };
  return (
    <Beside
      then={wide && n ? whatIf(op) : null}
      sums={false}
      head={
        <>
          <Back to={backTo} onClick={back} />
          <h1 className="mo-h1" tabIndex={-1}>
            {GOAL.ask}
          </h1>
        </>
      }
    >
      <Dollars label={GOAL.ask} big value={amount} onChange={(t) => (setAmount(t), setSay(null))} placeholder="$20,000" error={say?.field === "steps" || say?.field === "from" ? null : say?.say} />
      {g.ideas.length > 0 && <Choices label="Round amounts" items={g.ideas.slice(0, 3).map((i) => ({ k: i.cents, label: i.words }))} on={n === null ? undefined : n * 100} set={(c) => (setAmount(usd(c)), setSay(null))} cols={3} />}
      <Choices q={GOAL.when} cols={3} items={[...starts.map((s) => ({ k: s.month, label: s.words })), { k: "own", label: own ? monthWord(from, page.today) : PICK.other }]} on={own ? "own" : from} set={(k) => setFrom(k === "own" ? (g.starts[2]?.month ?? now) : k)} />
      {own && <MonthBox label="Starting month" from={now} near={page.today} value={from} onChange={setFrom} />}
      <Card>
        <Pair label={GOAL.today} value={usd(g.committed)} />
        {togo !== null && <Pair label={togo > 0 ? GOAL.toGo : "Over your goal by"} value={usd(Math.abs(togo))} good={togo <= 0} />}
      </Card>
      {steps.map((s, i) => (
        <div key={i} className="mo-step">
          <MonthBox bare label="From which month" from={now} near={page.today} value={s.from} onChange={(m) => setSteps(steps.map((v, k) => (k === i ? { ...v, from: m } : v)))} />
          <Dollars label={`Goal from ${s.from ? monthWords(s.from, page.today) : "then"}`} placeholder="$25,000" value={s.amount} onChange={(t) => setSteps(steps.map((v, k) => (k === i ? { ...v, amount: t } : v)))} />
          <button type="button" className="mo-del" aria-label="Remove this step" onClick={() => setSteps(steps.filter((_, k) => k !== i))}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      ))}
      <Card className="slim">
        <button type="button" className="mo-link" onClick={() => setSteps([...steps, { from: null, amount: "" }])}>
          {GOAL.raise}
        </button>
      </Card>
      {say && (say.field === "steps" || say.field === "from") && (
        <p className="mo-err" role="alert">
          {say.say}
        </p>
      )}
      <B go full onClick={save}>
        {first ? "Save my goal" : GOAL.set}
      </B>
      {first && (
        <B
          full
          onClick={() => {
            home();
            void act({ op: "clearGoal" });
          }}
        >
          {GOAL.clear}
        </B>
      )}
      <p className="mo-foot">{GOAL.private}</p>
    </Beside>
  );
}

/* ---------- "Did Larkfield Energy sign?" ---------- */

/** What is on file for a deal: its proposal here, or a won deal waiting for its pay. */
function useDeal(id: string) {
  const { page } = useMo();
  return useMemo(() => {
    const deal = page.proposals.deals.find((d) => d.id === id) ?? page.leftOut?.deals.find((d) => d.id === id) ?? null;
    const src = page.source.deals.find((d) => d.id === id) ?? null;
    const won = page.needPay.find((s) => s.id === id) ?? null;
    // The agreement it became, when it is one on the list already.
    const on = page.source.clients.find((c) => c.terms.some((t) => t.deal === id));
    const client = on && [...page.clients, ...page.past].find((c) => c.id === on.id);
    const mine = on?.terms.find((t) => t.deal === id && t.kind !== "project")?.id ?? on?.terms.find((t) => t.deal === id)?.id;
    const face = deal?.face ?? won?.face ?? client?.face ?? page.uncounted?.deals.find((d) => d.id === id)?.face ?? null;
    const term: TermInput = deal?.term ?? won?.term ?? client?.terms.find((t) => t.id === mine)?.value ?? { kind: "retainer" };
    // Won, as Money knows it: `counts` once nothing is missing.
    return { deal, src, face, term, replaces: replacesOf(deal) ?? replacesOf(won), won: !!won || !!on, counts: !won && !!on };
  }, [page, id]);
}
/** The last day of the `n`th month from this one. */
const lastDay = (month: string, n: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 0)).toISOString().slice(0, 10);
/** The day it runs to, said as a day or as a number of months. */
const endOf = (t: TermInput): string | null => t.until ?? (t.start && typeof t.months === "number" ? lastDay(t.start.slice(0, 7), t.months) : null);

/** What is on file for a deal's agreement, a line each with its own way to the form. `but`: what is asked right above has no line. */
function Facts({ t, but = [], change }: { t: TermInput; but?: readonly string[]; change: (at: string) => void }) {
  const project = t.kind === "project";
  const cents = Math.round((dollars(String(t.amount ?? "")) ?? 0) * 100);
  const until = endOf(t);
  const day = (d: string) => dayFull(d.length === 7 ? `${d}-01` : d);
  const line = (at: string, what: string, label: string, value: string, tap = "Change") =>
    !but.includes(at) && (
      <Fact
        label={label}
        value={value}
        end={
          <button type="button" className="mo-link" aria-label={`${tap}: ${what}`} onClick={() => change(at)}>
            {tap}
          </button>
        }
      />
    );
  const notice = typeof t.notice === "number";
  const pay = project ? { label: "The whole project", value: usd(cents) } : t.kind === "hourly" ? { label: t.hoursPer === "day" ? "A day" : "An hour", value: usd(cents) } : payLine(t, `${usd(cents)} ${everyWord(t.every ?? 1)}`);
  return (
    <Card>
      {line("amount", "what you earn", pay.label, cents ? pay.value : "No price yet")}
      {line("start", "the start", FORM.start, t.start ? day(t.start) : "No start date yet")}
      {line("until", project ? "the end" : "how long", project ? FORM_MORE.projectEnds : until ? FORM.until : FORM_MORE.open, until ? day(until) : project ? "No end date yet" : PICK.monthToMonth)}
      {/* What the forecast counts after the last day, said where it can be put right. */}
      {!project && until && line("then", `what happens after ${day(until)}`, FORM.then, AFTER_WORDS[t.then ?? "monthly"])}
      {!project && line("notice", "the notice", FORM.notice, notice ? (t.notice ? `${t.notice} days` : CLIENT.none) : PICK.notKnown, notice ? "Change" : "Add")}
    </Card>
  );
}

export function Won({ deal: id }: { deal: string }) {
  const { page, back, backTo, act, home, go } = useMo();
  const { face, term, replaces } = useDeal(id);
  const [signed, setSigned] = useState(true);
  /** Typed here. Until then the deal's own terms stand, as Money last read them. */
  const [typed, setTyped] = useState<TermInput | null>(null);
  const t = typed ?? term;
  /** Work on top of what this client pays already, not in place of it. */
  const [extra, setExtra] = useState(false);
  /** The question the form opens on, and why it had to. */
  const [change, setChange] = useState<{ at: string; say?: string } | null>(null);
  useThere(!!face, home);
  if (!face) return <Back to={backTo} onClick={back} />;
  const instead = t.kind === "project" ? null : replaces;
  const op: MoneyOp = { op: "wonTerms", deal: id, signed, ...(typed ? { term: typed } : {}), ...(instead && extra ? { extra: true } : {}) };
  const then = whatIf(op);
  const cents = Math.round((dollars(String(t.amount ?? "")) ?? 0) * 100);
  const plus = then && signed ? then.sum.committed + then.sum.once - page.sum.committed - page.sum.once : 0;
  const until = endOf(t);
  if (change)
    return (
      <TermForm
        face={face}
        start={{ ...t, ...(until ? { until } : {}) }}
        at={change.at}
        say={change.say}
        started
        today={page.today}
        back={() => setChange(null)}
        backTo={ASK.signed(face.name)}
        op={(x) => ({ op: "wonTerms", deal: id, signed, term: x })}
        save="Use these terms"
        onSave={(o) => {
          if (o && o.op === "wonTerms" && o.term) setTyped(o.term);
          setChange(null);
        }}
      />
    );
  const save = () => {
    const no = cents ? refusal(op) : { field: "amount", say: "" };
    if (no) return setChange({ at: no.field || "amount", ...(no.say ? { say: no.say } : {}) });
    home();
    void act(op);
  };
  return (
    <Beside
      then={then}
      head={
        <>
          <Back to={backTo} onClick={back} />
          <h1 className="mo-h1" tabIndex={-1}>
            {ASK.signed(face.name)}
          </h1>
        </>
      }
    >
      <Choices label="Signed or not" items={PICK.signed.map((x) => ({ k: x.v ? "yes" : "no", label: x.t }))} on={signed ? "yes" : "no"} set={(k) => setSigned(k === "yes")} />
      <Facts t={t} change={(at) => setChange({ at })} />
      {instead && <Instead words={instead} extra={extra} set={setExtra} />}
      {plus > 0 && (
        <Card>
          <Pair tone="c" label="Signed" value={`+${usd(plus)}`} />
        </Card>
      )}
      <B go full onClick={save}>
        {!cents ? BUTTON.addPay : signed ? ASK.addSigned : "Keep as forecast"}
      </B>
      {page.start.ways.sow && signed && (
        <B full onClick={() => go({ k: "sow" })}>
          {ASK.uploadSow}
        </B>
      )}
    </Beside>
  );
}

/** "Change it" on a deal that was won, and the same page by itself after a win that misses something (`missing`). */
export function Agreed({ deal: id, missing }: { deal: string; missing?: boolean }) {
  const { back, backTo, home } = useMo();
  const { won, counts } = useDeal(id);
  // What is missing is told by Money's own page of the deal as won. Nothing is: Money itself shows its card.
  const all = !!missing && counts;
  useThere(won, home);
  useEffect(() => {
    if (all) home();
  }, [all]); // eslint-disable-line react-hooks/exhaustive-deps
  return !won || all ? <Back to={backTo} onClick={back} /> : <AgreedForm id={id} />;
}
/** What the deal last said, filled in. While its agreement misses something, that alone is asked, and what is on file stands under it. */
function AgreedForm({ id }: { id: string }) {
  const { page, back, backTo, act, home } = useMo();
  const { face, term, replaces } = useDeal(id);
  const [asks] = useState(() => [...(term.amount ? [] : ["amount"]), ...(term.start ? [] : ["start"]), ...(term.kind === "project" && !endOf(term) ? ["until"] : [])]);
  const [typed, setTyped] = useState<TermInput>({});
  const [extra, setExtra] = useState(false);
  const [bad, setBad] = useState<{ field: string; say: string } | null>(null);
  /** The whole form, and the question it opens on. */
  const [form, setForm] = useState<{ at?: string } | null>(asks.length ? null : {});
  const top = useTop(form ? "form" : "ask");
  if (!face) return <Back to={backTo} onClick={back} />;
  const t: TermInput = { ...term, ...typed };
  const until = endOf(t);
  const opOf = (x: TermInput): MoneyOp => ({ op: "wonTerms", deal: id, signed: true, term: { ...typed, ...x }, ...(replaces && extra && (x.kind ?? t.kind) !== "project" ? { extra: true } : {}) });
  const send = (op: MoneyOp) => {
    home();
    void act(op);
  };
  const title = asks[0] === "start" ? MOVE.won.start(face.name) : asks[0] === "until" ? MOVE.won.end(face.name) : MOVE.won.pay(face.name);
  if (form)
    return (
      <TermForm
        face={face}
        title={MOVE.won.pay(face.name)}
        start={{ ...t, ...(until ? { until } : {}) }}
        at={form.at}
        edit
        started
        today={page.today}
        back={asks.length ? () => setForm(null) : back}
        backTo={asks.length ? title : backTo}
        op={opOf}
        last={(x) => replaces && x.kind !== "project" && <Instead words={replaces} extra={extra} set={setExtra} />}
        save="Save"
        onSave={(op) => (op ? send(op) : asks.length ? setForm(null) : send({ op: "wonTerms", deal: id, signed: true, ...(replaces && extra ? { extra: true } : {}) }))}
      />
    );
  const set = (x: TermInput) => {
    setTyped((was) => ({ ...was, ...x }));
    setBad(null);
  };
  const err = (field: string) => (bad?.field === field ? bad.say : null);
  const first = page.today.slice(0, 7);
  const near = nextMonths(first, 3);
  const month = typed.start?.slice(0, 7) ?? null;
  const op = opOf({});
  const full = !!t.amount && !!t.start && !(asks.includes("until") && !t.until);
  return (
    <Beside
      then={full ? whatIf(op) : null}
      head={
        <>
          <Back to={backTo} onClick={back} />
          <h1 className="mo-h1" ref={top} tabIndex={-1}>
            {title}
          </h1>
        </>
      }
    >
        <Card>
          <Lab hot>Not added yet</Lab>
          {asks.map((k, i) => (
            <Fragment key={k}>
              {k === "amount" && <Dollars q={ASK.amount(t.kind ?? "retainer")} value={String(typed.amount ?? "")} onChange={(amount) => set({ amount })} placeholder={t.kind === "project" ? "$15,000" : "$8,500"} error={err(k)} />}
              {k === "start" && (
                <>
                  <Choices q={i ? ASK.start : undefined} label={ASK.start} items={near.map((m) => ({ k: m, label: monthWords(m, page.today) }))} on={month ?? undefined} set={(start) => set({ start })} cols={3} />
                  <MonthCell label="Another month" from={plusMonths(first, -12)} n={36} near={page.today} value={month && !near.includes(month) ? month : null} onChange={(start) => set({ start })} />
                </>
              )}
              {k === "until" && <DayChoice q={i ? ASK.ends : undefined} label={ASK.ends} alone day={typed.until ?? null} on={typed.until ? "day" : null} onDay={(day) => set({ until: day })} near={page.today} />}
              {k !== "amount" && err(k) && (
                <p className="mo-err" role="alert">
                  {err(k)}
                </p>
              )}
            </Fragment>
          ))}
        </Card>
        <Facts t={t} but={asks} change={(at) => setForm({ at })} />
        {replaces && t.kind !== "project" && <Instead words={replaces} extra={extra} set={setExtra} />}
        {bad && !asks.includes(bad.field) && (
          <p className="mo-err" role="alert">
            {bad.say}
          </p>
        )}
        <B
          go
          full
          onClick={() => {
            const lacks = asks.find((k) => !t[k as keyof TermInput]);
            const no = lacks ? { field: lacks, say: NEEDS[lacks] } : refusal(op);
            if (no) return setBad(no);
            send(op);
          }}
        >
          Save
        </B>
    </Beside>
  );
}

/** "Save" was tapped before the question over it was answered. */
const NEEDS: Record<string, string> = { amount: "Add a price first.", start: "Pick a month first.", until: "Pick a day first." };

/* ---------- "Larkfield Energy moved to March." ---------- */

/** A deal whose month passed, by itself: where it stood and where it stands now, and its answers (page.late has them). */
export function Moved({ deal: id }: { deal: string }) {
  const { page, tabs, home } = useMo();
  const { deal, src } = useDeal(id);
  const m = page.late.find((x) => x.deal === id);
  // Answered: Money itself, with the new numbers.
  const there = !!m && !!deal && !!src;
  useThere(there, home);
  if (!there) return <>{tabs}</>;
  // Both rows start with the month the deal left, so it is seen to move and not to grow.
  const months = nextMonths([src.start.slice(0, 7), page.months[0].month].sort()[0], 12);
  const cells = (from: string) =>
    months.map((x) => {
      const k = monthsApart(from.slice(0, 7), x);
      return { committed: 0, once: 0, forecast: k >= 0 && k < (deal.once ? 1 : src.then === "monthly" || src.then === "renews" ? Infinity : (src.months ?? Infinity)) ? deal.cents : 0 };
    });
  const [was, now] = [monthWords(src.start.slice(0, 7), page.today), monthWords(deal.start.slice(0, 7), page.today)];
  return (
    <div className="mo-narrow">
      {tabs}
      <h1 className="mo-h1" tabIndex={-1}>
        {m.title}
      </h1>
      <Card>
        <div className="mo-row">
          <Logo f={deal.face} />
          <div>
            <Lab hot={m.hot}>{m.label}</Lab>
          </div>
        </div>
        {deal.out ? (
          <p className="mo-line one">{m.line}</p>
        ) : (
          <>
            <p className="mo-over">Before</p>
            <Squares row={{ kind: "deal", cells: cells(src.start) }} months={months} line={`Before from ${was}`} letters={false} faint />
            <p className="mo-over">Now</p>
            <Squares row={{ kind: "deal", cells: cells(deal.start) }} months={months} line={`Now from ${now}`} />
            <div className="mo-gapped">
              <Pair label="Still in your forecast" value={`${deal.amount}${deal.once ? " once" : " a month"}`} />
            </div>
          </>
        )}
        <Acts m={m} />
      </Card>
    </div>
  );
}

/** "Go one by one": each deal whose month passed, with its own answers. One that was answered leaves the page. */
export function Each({ ids }: { ids: string[] }) {
  const { page, back, backTo } = useMo();
  const list = page.late.filter((m) => m.deal && ids.includes(m.deal));
  return (
    <>
      <Back to={backTo} onClick={back} />
      <h1 className="mo-h1" tabIndex={-1}>
        {list.length ? `${list.length === 1 ? "1 deal needs" : `${list.length} deals need`} an answer.` : "Every deal is up to date."}
      </h1>
      <div className="mo-many">
        {list.map((m) => (
          <MoveCard key={m.id} m={m} />
        ))}
      </div>
      {!list.length && (
        <B full onClick={back}>
          Back to Money
        </B>
      )}
    </>
  );
}
