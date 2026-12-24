"use client";

/**
 * The renewal helper, the monthly goal, a deal that was won, and a deal whose month passed.
 * Nothing on any of them is sent to anyone: the renewal is a note the member changes and sends themselves.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { MoneyOp, PlanChoice, RenewalPlan, TermInput } from "@/lib/moneyTypes";
import { BUTTON, MOVE } from "@/lib/moneyWords";
import { copyText } from "../../../hooks";
import { useToast } from "../../../../ui/shared";
import { usd } from "./chart";
import { Who } from "./Client";
import { Squares } from "./Months";
import { useMo } from "./nav";
import { B, Back, Card, Choices, Dollars, Fact, Lab, Logo, MonthBox, Num, Pair, dollars, monthWords, useTop } from "./parts";
import { money, whatIf } from "./store";
import { TermForm } from "./TermForm";

/* ---------- "What will you ask for?" ---------- */

export function Renewal({ id, months, retainer }: { id: string; months?: number; retainer?: boolean }) {
  const { page, back, backTo } = useMo();
  const toast = useToast();
  const x = page.clients.find((c) => c.id === id);
  const [plan, setPlan] = useState<RenewalPlan | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [choice, setChoice] = useState<PlanChoice | null>(null);
  const [hours, setHours] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState<RenewalPlan["note"]>(null);
  const [busy, setBusy] = useState(false);
  const ask = (more: Partial<Extract<MoneyOp, { op: "renewalPlan" }>> = {}) => money({ op: "renewalPlan", client: id, ...(months ? { months } : {}), ...(hours ? { hours } : {}), ...(amount ? { amount } : {}), ...more });
  const asked = useRef(0);
  const load = () => {
    const mine = ++asked.current;
    setFailed(null);
    void ask().then((a) => {
      if (mine !== asked.current) return;
      if (a.ok && a.plan) {
        setPlan(a.plan);
        setChoice((c) => c ?? a.plan!.choices.find((o) => o.on)?.id ?? null);
      } else setFailed(a.ok ? "That didn't load." : a.say);
    });
  };
  useEffect(load, [id, months]); // eslint-disable-line react-hooks/exhaustive-deps
  // The hours or the price typed change what the choices come to.
  useEffect(() => {
    if (!plan || (!hours && !amount)) return;
    const t = setTimeout(load, 350);
    return () => clearTimeout(t);
  }, [hours, amount]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = useTop(note ? "note" : "ask");
  if (!x) return <Back to={backTo} onClick={back} />;
  const picked = plan?.choices.find((o) => o.id === choice);
  const draft = async () => {
    if (!choice) return;
    setBusy(true);
    const a = await ask({ choice });
    setBusy(false);
    if (a.ok && a.plan?.note) setNote(a.plan.note);
    else toast(a.ok ? "The note didn't come back. Try again." : a.say, true);
  };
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
        <p className="mo-foot">Merlin sends nothing for you.</p>
      </div>
    );
  return (
    <div className="mo-narrow">
      <Back to={backTo} onClick={back} />
      <Who x={x} />
      <h1 className="mo-h1" ref={top} tabIndex={-1}>
        {plan?.title ?? (retainer ? "What will you offer?" : "What will you ask for?")}
      </h1>
      {failed && !plan ? (
        <Card>
          <h2 className="mo-h2">{failed}</h2>
          <div className="mo-acts">
            <B go onClick={load}>
              Try again
            </B>
          </div>
        </Card>
      ) : (
        <div className="mo-opts" role="group" aria-label="What to ask for">
          {plan
            ? plan.choices.map((o) => (
                <button key={o.id} type="button" className="mo-opt" data-choice={o.id} aria-pressed={choice === o.id} onClick={() => setChoice(o.id)}>
                  <span>
                    {o.title}
                    <small>{o.line}</small>
                  </span>
                  {o.amount && <span>{o.amount}</span>}
                </button>
              ))
            : [0, 1, 2].map((i) => <div key={i} className="mo-bone opt" aria-hidden="true" />)}
        </div>
      )}
      {plan?.needsHours && choice === "hours" && <Num q="How many hours a month now?" value={hours} onChange={setHours} placeholder="20" after="hours" />}
      {plan && picked && picked.cents === null && choice !== "hours" && <Dollars q="How much each month?" value={amount} onChange={setAmount} autoFocus />}
      {plan && plan.facts.length > 0 && (
        <Card className="tight">
          {plan.facts.map((f) => (
            <Pair key={f.label} label={f.label} value={f.good && picked?.amount ? picked.amount : f.value} good={f.good} />
          ))}
        </Card>
      )}
      {plan && (
        <B go full disabled={!picked || picked.cents === null || busy} aria-busy={busy || undefined} onClick={() => void draft()}>
          {busy ? "Writing the note" : retainer ? "Draft retainer" : "Draft renewal"}
        </B>
      )}
    </div>
  );
}

/* ---------- the goal ---------- */

export function Goal() {
  const { page, back, backTo, act, home } = useMo();
  const g = page.goal;
  const now = page.today.slice(0, 7);
  const first = g.steps[0];
  const [amount, setAmount] = useState(first ? usd(first.cents) : "");
  const [from, setFrom] = useState<string>(first && first.from.slice(0, 7) > now ? first.from.slice(0, 7) : now);
  const [steps, setSteps] = useState<{ from: string | null; amount: string }[]>(g.steps.slice(1).map((s) => ({ from: s.from.slice(0, 7), amount: usd(s.cents) })));
  const [say, setSay] = useState<string | null>(null);
  const n = dollars(amount);
  const togo = n === null ? null : n * 100 - g.committed;
  const starts = g.starts.slice(0, 2);
  const own = !starts.some((s) => s.month === from);
  const save = () => {
    if (n === null || n <= 0) return setSay("Type what you want to earn each month.");
    const list = steps.filter((s) => s.from && dollars(s.amount) !== null).map((s) => ({ from: s.from!, amount: s.amount }));
    home();
    void act({ op: "setGoal", amount, from, steps: list });
  };
  return (
    <div className="mo-narrow">
      <Back to={backTo} onClick={back} />
      <h1 className="mo-h1" tabIndex={-1}>
        What do you want to earn each month?
      </h1>
      <Dollars label="Your goal a month" big value={amount} onChange={(t) => (setAmount(t), setSay(null))} placeholder="$20,000" error={say} />
      {g.ideas.length > 0 && <Choices label="Round amounts" items={g.ideas.slice(0, 3).map((i) => ({ k: i.cents, label: i.words }))} on={n === null ? undefined : n * 100} set={(c) => (setAmount(usd(c)), setSay(null))} cols={3} />}
      <Choices q="Starting when?" cols={3} items={[...starts.map((s) => ({ k: s.month, label: s.words })), { k: "own", label: own ? monthWords(from, page.today) : "Pick" }]} on={own ? "own" : from} set={(k) => setFrom(k === "own" ? (g.starts[2]?.month ?? now) : k)} />
      {own && <MonthBox label="Starting month" from={now} near={page.today} value={from} onChange={setFrom} />}
      <Card>
        <Pair label="Committed today" value={usd(g.committed)} />
        {togo !== null && <Pair label={togo > 0 ? "To go" : "Past your goal by"} value={usd(Math.abs(togo))} good={togo <= 0} />}
      </Card>
      {steps.map((s, i) => (
        <div key={i} className="mo-step">
          <MonthBox bare label="From which month" from={now} near={page.today} value={s.from} onChange={(m) => setSteps(steps.map((v, k) => (k === i ? { ...v, from: m } : v)))} />
          <Dollars label={`Goal from ${s.from ? monthWords(s.from, page.today) : "then"}`} placeholder="$25,000" value={s.amount} onChange={(t) => setSteps(steps.map((v, k) => (k === i ? { ...v, amount: t } : v)))} />
          <button type="button" className="mo-del" aria-label="Take this step off" onClick={() => setSteps(steps.filter((_, k) => k !== i))}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      ))}
      <Card>
        <button type="button" className="mo-link" onClick={() => setSteps([...steps, { from: null, amount: "" }])}>
          + Raise the goal later in the year
        </button>
      </Card>
      <B go full onClick={save}>
        {first ? "Save my goal" : "Set my goal"}
      </B>
      {first && (
        <B
          full
          onClick={() => {
            home();
            void act({ op: "clearGoal" });
          }}
        >
          Take my goal off
        </B>
      )}
      <p className="mo-foot">Only you see your goal.</p>
    </div>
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
    const client = page.source.clients.find((c) => c.dealId === id) ?? null;
    const face = deal?.face ?? won?.face ?? (client ? page.clients.find((c) => c.id === client.id)?.face : null) ?? page.uncounted?.deals.find((d) => d.id === id)?.face ?? null;
    const term: TermInput = won?.term ?? (src ? { kind: src.once ? "project" : "retainer", ...(src.cents ? { amount: src.cents / 100 } : {}), ...(src.noStart ? {} : { start: deal?.start ?? src.start }), ...(src.months ? { months: src.months } : {}) } : { kind: "retainer" });
    return { deal, src, face, term };
  }, [page, id]);
}
/** The last day of the `n`th month from this one. */
const lastDay = (month: string, n: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 0)).toISOString().slice(0, 10);

export function Won({ deal: id }: { deal: string }) {
  const { page, back, act, home, go } = useMo();
  const { face, term } = useDeal(id);
  const [signed, setSigned] = useState(true);
  const [t, setT] = useState<TermInput>(term);
  const [change, setChange] = useState(false);
  if (!face) return <Back to="Money" onClick={back} />;
  const op: MoneyOp = { op: "wonTerms", deal: id, signed, term: t };
  const then = whatIf(op);
  const cents = Math.round((dollars(String(t.amount ?? "")) ?? 0) * 100);
  const plus = then && signed ? then.sum.committed + then.sum.once - page.sum.committed - page.sum.once : 0;
  const until = t.until ?? (t.start && t.months ? lastDay(t.start.slice(0, 7), t.months) : null);
  const day = (d: string) => new Date(`${d.length === 7 ? `${d}-01` : d}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  if (change)
    return (
      <TermForm
        face={face}
        start={{ ...t, ...(until ? { until } : {}) }}
        today={page.today}
        back={() => setChange(false)}
        backTo={face.name}
        op={(x) => ({ op: "wonTerms", deal: id, signed, term: { ...(t.start ? { start: t.start } : {}), ...x } })}
        save="Use these terms"
        onSave={(o) => {
          if (o && o.op === "wonTerms" && o.term) setT(o.term);
          setChange(false);
        }}
      />
    );
  const edit = (what: string) => (
    <button type="button" className="mo-link" aria-label={`Change: ${what}`} onClick={() => setChange(true)}>
      Change
    </button>
  );
  return (
    <div className="mo-narrow">
      <Back to={face.name} onClick={back} />
      <h1 className="mo-h1" tabIndex={-1}>
        Did {face.name} sign?
      </h1>
      <Choices
        label="Signed or not"
        items={[
          { k: "yes", label: "Yes, signed" },
          { k: "no", label: "Said yes, not signed" },
        ]}
        on={signed ? "yes" : "no"}
        set={(k) => setSigned(k === "yes")}
      />
      <Card>
        <Fact label={t.kind === "project" ? "The whole project" : t.kind === "hourly" ? "An hour costs" : "Pays you"} value={cents ? `${usd(cents)}${t.kind === "retainer" ? " a month" : ""}` : "No price yet"} end={edit("pay")} />
        <Fact label="Starts" value={t.start ? day(t.start) : "No start day yet"} end={edit("start")} />
        <Fact label={t.kind === "project" ? "Ends" : "Locked in until"} value={until ? day(until) : t.kind === "project" ? "No end day yet" : "Month to month"} end={edit("end")} />
        {t.kind !== "project" && <Fact label="Notice to opt out" value={typeof t.notice === "number" ? (t.notice ? `${t.notice} days` : "None") : "Not on file yet"} end={edit("notice")} />}
      </Card>
      {plus > 0 && (
        <Card>
          <Pair tone="c" label="Committed" value={`+${usd(plus)}`} />
        </Card>
      )}
      <B
        go
        full
        disabled={!cents}
        onClick={() => {
          home();
          void act(op);
        }}
      >
        {signed ? "Add to committed" : "Keep as forecast"}
      </B>
      {page.start.ways.sow && signed && (
        <B full onClick={() => go({ k: "sow" })}>
          Upload the SOW
        </B>
      )}
    </div>
  );
}

/* ---------- "Larkfield Energy moved to March." ---------- */

export function Moved({ deal: id }: { deal: string }) {
  const { page, tabs, press } = useMo();
  const { deal, src } = useDeal(id);
  if (!deal || !src) return <>{tabs}</>;
  const cells = (from: string) =>
    page.months.map((m) => {
      const k = (Number(m.month.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(m.month.slice(5, 7)) - Number(from.slice(5, 7));
      return { committed: 0, once: 0, forecast: k >= 0 && k < (deal.once ? 1 : (src.months ?? Infinity)) ? deal.cents : 0 };
    });
  const [was, now] = [monthWords(src.start.slice(0, 7), page.today), monthWords(deal.start.slice(0, 7), page.today)];
  const m = { id: "", client: null, deal: id, face: deal.face };
  return (
    <div className="mo-narrow">
      {tabs}
      <h1 className="mo-h1" tabIndex={-1}>
        {deal.face.name} moved to {now}.
      </h1>
      <Card>
        <div className="mo-row">
          <Logo f={deal.face} />
          <div>
            <Lab hot>Not signed in {was}</Lab>
          </div>
        </div>
        <p className="mo-over" style={{ marginTop: 16 }}>
          Before
        </p>
        <Squares row={{ kind: "deal", cells: cells(src.start) }} months={page.months} line={`Before: from ${was}`} letters={false} faint />
        <p className="mo-over" style={{ marginTop: 12 }}>
          Now
        </p>
        <Squares row={{ kind: "deal", cells: cells(deal.start) }} months={page.months} line={`Now: from ${now}`} />
        <div className="mo-gapped">
          <Pair label="Still in your forecast" value={`${deal.amount}${deal.once ? " once" : " a month"}`} />
        </div>
        <div className="mo-acts four">
          <B go onClick={() => press(m, { label: "", act: "signed" })}>
            They signed
          </B>
          <B onClick={() => press(m, { label: "", act: "followUp" })}>Follow up</B>
          <B onClick={() => press(m, { label: "", act: "month" })}>Change month</B>
          <B onClick={() => press(m, { label: "", act: "lost" })}>Deal is lost</B>
        </div>
      </Card>
    </div>
  );
}

/** "Go one by one": each deal whose month passed, with its own four answers. */
export function Each({ ids }: { ids: string[] }) {
  const { page, back, backTo, press } = useMo();
  const list = ids.flatMap((id) => {
    const src = page.source.deals.find((d) => d.id === id);
    const d = [...page.proposals.deals, ...(page.leftOut?.deals ?? [])].find((x) => x.id === id);
    // One that was answered (signed, or moved to a month ahead) leaves the page.
    return d && src && src.start.slice(0, 7) < page.today.slice(0, 7) ? [{ d, src }] : [];
  });
  return (
    <>
      <Back to={backTo} onClick={back} />
      <h1 className="mo-h1" tabIndex={-1}>
        {list.length ? `${list.length === 1 ? "1 deal needs" : `${list.length} deals need`} an answer.` : "Every deal has an answer."}
      </h1>
      <div className="mo-many">
        {list.map(({ d, src }) => {
          const m = { id: "", client: null, deal: d.id, face: d.face };
          return (
            <section key={d.id} className="mo-card mo-move" data-deal={d.id}>
              <div className="mo-row">
                <Logo f={d.face} />
                <div>
                  <Lab hot>{MOVE.notSigned(src.start, page.today)}</Lab>
                </div>
              </div>
              <h2 className="mo-h2">{MOVE.moved(d.face.name, d.start, page.today)}</h2>
              <p className="mo-line">{MOVE.runs(d.cents, d.once, d.start, src.months, page.today)}</p>
              <div className="mo-acts four">
                <B go onClick={() => press(m, { label: "", act: "signed" })}>
                  {BUTTON.signed}
                </B>
                <B onClick={() => press(m, { label: "", act: "followUp" })}>{BUTTON.followUp}</B>
                <B onClick={() => press(m, { label: "", act: "month" })}>{BUTTON.month}</B>
                <B onClick={() => press(m, { label: "", act: "lost" })}>{BUTTON.lost}</B>
              </div>
            </section>
          );
        })}
      </div>
      {!list.length && (
        <B full onClick={back}>
          Back to Money
        </B>
      )}
    </>
  );
}
