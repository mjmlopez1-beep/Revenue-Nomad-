"use client";

/**
 * One client: their year, the days that matter, the next thing to do, and "Something changed", which asks one question and keeps
 * it with one save: they are leaving, they renewed, there is a new price, or the work is on pause. A detail typed wrong is fixed
 * in the same sheet, and that is also where a client comes off the list.
 */
import { useState, type ReactNode } from "react";
import type { ClientView, MoneyOp, MonthView } from "@/lib/moneyTypes";
import { ASK, CLIENT, PICK, own as whose, said } from "@/lib/moneyWords";
import { usd, usdShort } from "./chart";
import { Bars, Legend, Strip } from "./Months";
import { useMo } from "./nav";
import { B, Back, Card, Choices, DayChoice, Dollars, Logo, Low, MonthBox, Num, Pair, dayWords, dollars, monthWords, nextMonths } from "./parts";
import { refusal, whatIf } from "./store";

/** The logo, the name and one line, over a client's own screens. */
export const Who = ({ x }: { x: Pick<ClientView, "face" | "sub"> }) => (
  <div className="mo-who">
    <Logo f={x.face} />
    <div>
      <b>{x.face.name}</b>
      <small>{x.sub}</small>
    </div>
  </div>
);

const ICONS = {
  leaving: "M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5M10 8l-4 4 4 4M6 12h9",
  renewed: "M20 11a8 8 0 0 0-14.5-4L3 9.5M4 13a8 8 0 0 0 14.5 4L21 14.500M3 4.500v5h5M21 19.500v-5h-5",
  price: "M12 3v18M16.500 7.500C16 6 14.300 5 12 5 9.500 5 7.500 6.200 7.500 8.300c0 4.700 9.300 2.300 9.300 7.200 0 2.200-2.100 3.500-4.800 3.500-2.600 0-4.400-1.100-4.900-2.900",
  pause: "M9 5v14M15 5v14",
} as const;
const Ic = ({ n }: { n: keyof typeof ICONS }) => (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={ICONS[n]} />
  </svg>
);

/** The number a change moves, now and after, worked out before anything is saved: Best case, or what is committed. */
function After({ op, label, before, of = "best" }: { op: MoneyOp | null; label: string; before?: ReactNode; of?: "best" | "committed" }) {
  const { page } = useMo();
  const then = op ? whatIf(op) : null;
  if (!then && !before) return null;
  return (
    <Card className="tight">
      {before}
      {then && <Pair label={of === "best" ? ASK.bestNow : "Committed now"} value={usd(page.sum[of])} />}
      {then && <Pair label={label} value={usd(then.sum[of])} good={then.sum[of] > page.sum[of]} />}
    </Card>
  );
}
/** The end of every question here: one save. Refused by the rules, it says why and stays open. */
function Save({ op, children, onDone }: { op: MoneyOp | null; children: ReactNode; onDone: () => void }) {
  const { act } = useMo();
  const [say, setSay] = useState<string | null>(null);
  return (
    <>
      {say && (
        <p className="mo-err" role="alert">
          {say}
        </p>
      )}
      <B
        go
        full
        disabled={!op}
        onClick={() => {
          if (!op) return;
          const no = refusal(op);
          if (no) return setSay(no.say);
          onDone();
          void act(op);
        }}
      >
        {children}
      </B>
    </>
  );
}

/** "When is Norwood Dental's last day?" */
export function LeavingSheet({ x, onClose }: { x: ClientView; onClose: () => void }) {
  const { page } = useMo();
  const [day, setDay] = useState<string>(x.earliest.day);
  const own = day !== x.earliest.day;
  const op: MoneyOp = { op: "leaving", client: x.id, day };
  return (
    <Low title={ASK.lastDay(x.face.name)} onClose={onClose}>
      <DayChoice
        label={`${whose(x.face.name)} last day`}
        first="other"
        day={own ? day : null}
        on={own ? "day" : "other"}
        onDay={setDay}
        near={page.today}
        empty="Pick a day"
        other={
          <>
            {x.earliest.words}
            <small>{CLIENT.earliest}</small>
          </>
        }
        onOther={() => setDay(x.earliest.day)}
      />
      <After op={op} label={ASK.bestAfter} />
      <Save op={op} onDone={onClose}>
        {ASK.saveLastDay}
      </Save>
    </Low>
  );
}

/** "They renewed": for how long, and at what price. Both start as they are now. */
function RenewedSheet({ x, onClose }: { x: ClientView; onClose: () => void }) {
  const [months, setMonths] = useState<number | null>(6);
  const [other, setOther] = useState("");
  const [on, setOn] = useState<string>("6");
  const live = x.terms.find((t) => !t.past) ?? x.terms[0];
  const [amount, setAmount] = useState(live?.value.amount ? usd(live.value.amount * 100) : "");
  const long = on === "other" ? Number(other) || null : months;
  const op: MoneyOp | null = on === "other" && !long ? null : { op: "renewed", client: x.id, months: on === "none" ? null : long, ...(dollars(amount) !== null && dollars(amount) !== live?.value.amount ? { amount } : {}) };
  return (
    <Low title={ASK.renewed(x.face.short)} onClose={onClose}>
      <Choices
        label="Renewed for"
        cols={5}
        items={[...PICK.renews.map((r) => ({ k: String(r.v), label: r.t as string })), { k: "none", label: PICK.monthToMonth }, { k: "other", label: PICK.other }]}
        on={on}
        set={(k) => (setOn(k), setMonths(Number(k) || null))}
      />
      {on === "other" && <Num label="Months" value={other} onChange={setOther} placeholder="Months" after="months" />}
      <Dollars q={live?.value.kind === "hourly" ? "An hour now costs" : "They pay a month"} value={amount} onChange={setAmount} />
      <After op={op} of="committed" label="With the renewal" before={<Pair label="Starts" value={x.renewsFrom.words} />} />
      <Save op={op} onDone={onClose}>
        Save renewal
      </Save>
    </Low>
  );
}

function PriceSheet({ x, onClose }: { x: ClientView; onClose: () => void }) {
  const { page } = useMo();
  const live = x.terms.find((t) => !t.past) ?? x.terms[0];
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState(x.renewsFrom.day.slice(0, 7) > page.today.slice(0, 7) ? x.renewsFrom.day.slice(0, 7) : nextMonths(page.today, 2)[1]);
  const op: MoneyOp | null = dollars(amount) === null ? null : { op: "newPrice", client: x.id, amount, from, ...(live ? { term: live.id } : {}) };
  return (
    <Low title={ASK.newPrice(x.face.name)} onClose={onClose}>
      <Dollars q={live?.value.kind === "hourly" ? "An hour" : "Each month"} value={amount} onChange={setAmount} placeholder={live?.value.amount ? usd(live.value.amount * 100) : "$8,500"} autoFocus />
      <MonthBox q={ASK.newPriceFrom} from={page.today.slice(0, 7)} near={page.today} value={from} onChange={setFrom} />
      <After op={op} label="At the new price" />
      <Save op={op} onDone={onClose}>
        Save new price
      </Save>
    </Low>
  );
}

function PauseSheet({ x, onClose }: { x: ClientView; onClose: () => void }) {
  const { page } = useMo();
  const now = page.today.slice(0, 7);
  const [from, setFrom] = useState(nextMonths(now, 2)[1]);
  const [to, setTo] = useState<string | null>(null);
  const [known, setKnown] = useState<"yes" | "no">("no");
  const last = known === "yes" ? (to && to >= from ? to : from) : null;
  const op: MoneyOp = { op: "pause", client: x.id, from, to: last };
  return (
    <Low title={ASK.pause(x.face.name)} onClose={onClose}>
      <MonthBox q="First month off" from={now} near={page.today} value={from} onChange={setFrom} />
      <Choices
        q={ASK.back}
        items={[
          { k: "yes" as const, label: "Pick a month" },
          { k: "no" as const, label: PICK.notKnown },
        ]}
        on={known}
        set={setKnown}
      />
      {known === "yes" && <MonthBox q="Last month off" from={from} near={page.today} value={last} onChange={setTo} />}
      <After op={op} label="With the pause" />
      <Save op={op} onDone={onClose}>
        Save pause
      </Save>
    </Low>
  );
}

type Part = "ask" | "leaving" | "renewed" | "price" | "pause" | "remove";
/** "What changed with Norwood Dental?" */
export function Changed({ x, at = "ask", onClose }: { x: ClientView; at?: Part; onClose: () => void }) {
  const { go, act, back } = useMo();
  const [part, setPart] = useState<Part>(at);
  const live = x.terms.filter((t) => !t.past);
  if (part === "leaving") return <LeavingSheet x={x} onClose={onClose} />;
  if (part === "renewed") return <RenewedSheet x={x} onClose={onClose} />;
  if (part === "price") return <PriceSheet x={x} onClose={onClose} />;
  if (part === "pause") return <PauseSheet x={x} onClose={onClose} />;
  if (part === "remove")
    return (
      <Low title={`Take ${said(x.face.name)} off your list?`} onClose={onClose}>
        <p className="mo-line">What you added for them goes too.</p>
        <B
          full
          className="danger"
          onClick={() => {
            onClose();
            back();
            void act({ op: "removeClient", client: x.id });
          }}
        >
          Take them off
        </B>
        <B full onClick={onClose}>
          Keep them
        </B>
      </Low>
    );
  const tiles: { k: Part; n: keyof typeof ICONS; t: string; go?: () => void }[] = [
    x.leaving ? { k: "leaving", n: "renewed", t: "They are staying", go: () => (onClose(), void act({ op: "leaving", client: x.id, day: null })) } : { k: "leaving", n: "leaving", t: "They are leaving" },
    { k: "renewed", n: "renewed", t: "They renewed" },
    { k: "price", n: "price", t: "New price" },
    x.paused ? { k: "pause", n: "renewed", t: "Work is back on", go: () => (onClose(), void act({ op: "pause", client: x.id, from: null })) } : { k: "pause", n: "pause", t: "On pause" },
  ];
  const more: { t: string; go: () => void }[] = [
    ...live.map((t, i) => ({ t: live.length > 1 ? `Fix agreement ${i + 1}` : "Fix a detail", go: () => (onClose(), go({ k: "terms", id: x.id, term: t.id })) })),
    { t: "Add another agreement", go: () => (onClose(), go({ k: "terms", id: x.id, term: null })) },
    { t: `Remove ${said(x.face.name)}`, go: () => setPart("remove") },
  ];
  return (
    <Low title={ASK.changed(x.face.name)} onClose={onClose}>
      <div className="mo-tiles4">
        {tiles.map((t) => (
          <button key={t.k} type="button" data-changed={t.k} onClick={t.go ?? (() => setPart(t.k))}>
            <Ic n={t.n} />
            {t.t}
          </button>
        ))}
      </div>
      <ul className="mo-links">
        {more.map((m) => (
          <li key={m.t}>
            <button type="button" className="mo-link" onClick={m.go}>
              {m.t}
            </button>
          </li>
        ))}
      </ul>
    </Low>
  );
}

/** The quarters of one client's year, under its bars: "$25.5k Q1". */
function ClientQuarters({ sums }: { sums: number[] }) {
  const { page } = useMo();
  const q = page.quarters.filter((x) => x.whole);
  if (!q.length) return null;
  const at = (m: string) => page.months.findIndex((x) => x.month === m);
  return (
    <div className="mo-vq" style={{ gridTemplateColumns: "repeat(12, minmax(0, 1fr))" }}>
      {q.map((x) => (
        <span key={x.quarter} style={{ gridColumn: `${at(x.from) + 1} / ${at(x.to) + 2}` }}>
          {usdShort(sums.slice(at(x.from), at(x.to) + 1).reduce((n, v) => n + v, 0))}
          <small>{x.label}</small>
        </span>
      ))}
    </div>
  );
}

export function ClientPage({ id }: { id: string }) {
  const { page, wide, back, backTo, press } = useMo();
  const [changed, setChanged] = useState(false);
  const x = page.clients.find((c) => c.id === id);
  const row = page.rows.find((r) => r.id === id);
  if (!x) return <Back to={backTo} onClick={back} />;
  const months: MonthView[] = page.months.map((m, i) => {
    const c = row?.cells[i] ?? { committed: 0, forecast: 0, once: 0 };
    return { ...m, committed: c.committed, renewals: c.forecast, pipeline: 0, best: c.committed + c.forecast, once: c.once, onceMaybe: 0, goal: null, over: null };
  });
  const paid = months.some((m) => m.best > 0);
  const year =
    row && (page.sky || !paid) ? (
      <Card className="chart">
        <Strip row={row} months={page.months} marks={row.marks} h={46} line={row.words} axis once={page.sky ? "o" : "c"} />
      </Card>
    ) : row ? (
      <Card className="chart">
        <Bars months={months} h={wide ? 190 : 118} label={`${x.face.name}, next 12 months`} letters={!wide} labels={false} />
        <ClientQuarters sums={months.map((m) => m.best)} />
        <Legend items={[...(months.some((m) => m.committed) ? [{ tone: "c" as const, t: "Committed" }] : []), ...(months.some((m) => m.renewals) ? [{ tone: "r" as const, t: "Forecast: client stays" }] : [])]} />
      </Card>
    ) : null;
  const facts = (
    <>
      {x.facts.length > 0 && (
        <Card>
          {x.facts.map((f) => (
            <Pair key={f.label} label={f.label} value={f.value} />
          ))}
        </Card>
      )}
      {x.next && (
        <B go full onClick={() => press({ id: "", client: x.id, deal: null, face: x.face }, x.next!)}>
          {x.next.label}
        </B>
      )}
      <B full className="big" onClick={() => setChanged(true)}>
        Something changed
      </B>
    </>
  );
  return (
    <div>
      <Back to={backTo} onClick={back} />
      <Who x={x} />
      <h1 className="mo-h1" tabIndex={-1}>
        {x.title}
      </h1>
      {wide && year ? (
        <div className="mo-two page">
          {year}
          <div>{facts}</div>
        </div>
      ) : (
        <div className="mo-narrow">
          {year}
          {facts}
        </div>
      )}
      {changed && <Changed x={x} onClose={() => setChanged(false)} />}
    </div>
  );
}

/** "Pick a day" on a move: when the card comes back. */
export function LaterSheet({ move, onClose }: { move: string; onClose: () => void }) {
  const { page, act } = useMo();
  const plus = (n: number) => new Date(Date.parse(`${page.today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const week = new Date(`${page.today}T00:00:00Z`).getUTCDay();
  const monday = plus(((8 - week) % 7) || 7);
  const [day, setDay] = useState<string | null>(monday);
  const items = [
    { k: plus(1), label: "Tomorrow" },
    { k: monday, label: "Monday" },
    { k: plus(14), label: "In 2 weeks" },
  ].filter((x, i, a) => a.findIndex((y) => y.k === x.k) === i);
  const own = !!day && !items.some((x) => x.k === day);
  return (
    <Low title="When should Merlin show this again?" onClose={onClose}>
      <Choices label="When" items={items} on={day ?? undefined} set={setDay} cols={3} />
      <DayChoice label="Another day" alone day={own ? day : null} on={own ? "day" : null} onDay={setDay} near={page.today} empty="Pick a day" min={plus(1)} />
      <Save op={day ? { op: "later", move, day } : null} onDone={onClose}>
        {day ? `Show it ${items.find((x) => x.k === day)?.label.replace(/^(Tomorrow|In)/, (t) => t.toLowerCase()).replace(/^Monday$/, "on Monday") ?? `on ${dayWords(day, page.today)}`}` : "Pick a day"}
      </Save>
    </Low>
  );
}

/** "When does work with Larkfield Energy start?" The month is the deal's own, so Pipeline keeps it. */
export function MonthSheet({ name, start, onClose, save }: { name: string; start: string; onClose: () => void; save: (month: string) => void }) {
  const { page } = useMo();
  const [month, setMonth] = useState<string | null>(null);
  const now = page.today.slice(0, 7);
  const near = nextMonths(start > now ? start : now, 4).filter((m) => m !== start).slice(0, 3);
  const own = month !== null && !near.includes(month);
  return (
    <Low title={`When does ${said(name)} start?`} onClose={onClose}>
      <Choices label="Start month" items={near.map((m) => ({ k: m, label: monthWords(m, page.today) }))} on={month ?? undefined} set={setMonth} cols={3} />
      <MonthBox label="Another month" from={now} near={page.today} value={own ? month : null} onChange={setMonth} />
      <B go full disabled={!month} onClick={() => month && (onClose(), save(month))}>
        {month ? `Move to ${monthWords(month, page.today)}` : "Pick a month"}
      </B>
    </Low>
  );
}
