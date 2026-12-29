"use client";

/**
 * The next 12 months. A phone shows them by month (the skyline, the quarters, and the month picked) or by client (each one's own
 * year). A computer has room for the schedule: the skyline, its totals a month, and every client's year in a row of its own.
 * Time runs left to right on all of them, and every row adds up to the number at its end.
 */
import { useMemo, useRef, useState, type CSSProperties } from "react";
import type { MonthView, RowView } from "@/lib/moneyTypes";
import { signsOf, usd, usdShort } from "./chart";
import { Amounts, Cut, Legend, ONCE, Sky, Strip, Total, beside, vsGoal } from "./Months";
import { useAll, useLegend, useOnce } from "./Home";
import { useMo } from "./nav";
import { B, Back, Card, Lab, Logo, Pair } from "./parts";

const z = (cents: number) => (cents ? usdShort(cents) : "$0");
/** The month to open on: where the goal is first missed, else next month. */
function useMonth(asked?: string): [number, (i: number) => void] {
  const { page } = useMo();
  const [at, setAt] = useState(() => {
    const i = page.months.findIndex((m) => m.month === (asked ?? page.goal.gap?.month));
    return i >= 0 ? i : 1;
  });
  return [Math.min(at, page.months.length - 1), setAt];
}

/** Committed and Best case for each whole quarter. */
function Quarters() {
  const { page } = useMo();
  const q = page.quarters.filter((x) => x.whole);
  if (!q.length) return null;
  return (
    <div className="mo-qt" style={{ gridTemplateColumns: `84px repeat(${q.length}, minmax(0, 1fr))` }} role="table" aria-label="By quarter">
      <div role="row">
        <span role="columnheader">
          <span className="w-sr">Quarter</span>
        </span>
        {q.map((x) => (
          <em key={x.quarter} role="columnheader">
            {x.label}
          </em>
        ))}
      </div>
      {(["committed", "best"] as const).map((k) => (
        <div role="row" key={k}>
          <span role="rowheader">{k === "best" ? "Best case" : "Committed"}</span>
          {q.map((x) => (
            <span role="cell" key={x.quarter}>
              {z(x[k])}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/** One month's parts: its two totals, then who pays what. */
function Month({ i, set }: { i: number; set: (i: number) => void }) {
  const { page, go } = useMo();
  const m = page.months[i];
  const next = (i + 1) % page.months.length;
  const rows = page.rows.filter((r) => r.cells[i].committed || r.cells[i].forecast || r.cells[i].once);
  const { shown, left, more } = useAll(rows, 8);
  return (
    <Card className="month">
      <div className="mo-headrow">
        <h2 className="mo-h2" aria-live="polite">
          {m.name}
          {m.year !== page.months[0].year && ` ${m.year}`}
        </h2>
        <button type="button" className="mo-link" aria-label={`See ${page.months[next].name}`} onClick={() => set(next)}>
          {page.months[next].short} <span aria-hidden="true">›</span>
        </button>
      </div>
      <Pair label="Committed" value={usd(m.committed)} />
      <Pair label="Best case" value={usd(m.best)} />
      {m.over !== null && <Pair label="Best case vs goal" value={vsGoal(m.over)} />}
      {m.pipeline > 0 && <Pair label="If all sign" value={usd(m.all)} />}
      {shown.length > 0 && (
        <ul className="mo-list lined">
          {shown.map((r) => {
            const c = r.cells[i];
            const all = c.committed + c.forecast;
            return (
              <li key={r.id}>
                <Row r={r} onClick={() => r.kind === "client" && go({ k: "client", id: r.id })}>
                  <span className="n">
                    <b>
                      <Cut t={r.face.name} />
                    </b>
                    <small>{!all ? r.lines.once : c.committed ? r.lines.committed : (c.optOut ?? r.lines.forecast)}</small>
                  </span>
                  <span className="v">
                    {usd(all || c.once)}
                    <small>{!all ? "once" : !c.forecast ? "committed" : c.committed ? `${usd(c.committed)} committed` : "forecast"}</small>
                  </span>
                </Row>
              </li>
            );
          })}
        </ul>
      )}
      {left > 0 && (
        <B full onClick={more}>
          Show all {left}
        </B>
      )}
    </Card>
  );
}
/** A client's row opens their page; a proposal's opens the deal in Pipeline. */
function Row({ r, onClick, children }: { r: RowView; onClick: () => void; children: React.ReactNode }) {
  const { openDeal } = useMo();
  return (
    <button type="button" className="mo-cl" data-row={r.id} onClick={() => (r.kind === "deal" ? openDeal(r.id) : onClick())}>
      <Logo f={r.face} />
      {children}
    </button>
  );
}

/** "By client": each one's year, the largest first. What waits for a signature comes after the clients, however many those are. */
function ByClient() {
  const { page, go, openDeal } = useMo();
  const { shown, left, more } = useAll(
    page.rows.filter((r) => r.kind === "client"),
    10,
  );
  const legend = useLegend(page.months);
  const card = (r: RowView) => {
    const only = !r.sum && r.once > 0;
    const at = only ? page.months[r.cells.findIndex((c) => c.once)] : null;
    return (
      <section key={r.id} className="mo-card mo-yc" data-row={r.id}>
        <button type="button" className="mo-cl" onClick={() => (r.kind === "deal" ? openDeal(r.id) : go({ k: "client", id: r.id }))}>
          <Logo f={r.face} />
          <span className="n">
            <b>
              <Cut t={r.face.name} />
            </b>
            <small>{r.line}</small>
          </span>
          <span className="v">
            {usd(only ? r.once : r.sum)}
            <small>{at ? at.name : "12 months"}</small>
          </span>
        </button>
        {!only && <Strip row={r} months={page.months} marks={r.marks} line={`${r.face.name}: ${r.words}`} axis />}
      </section>
    );
  };
  return (
    <>
      {shown.map(card)}
      {left > 0 && (
        <B full onClick={more}>
          Show all {left}
        </B>
      )}
      {page.rows.filter((r) => r.kind === "deal").map(card)}
      <Legend items={shown.some(beside) ? [...legend, ONCE] : legend} />
    </>
  );
}

const Goal = () => {
  const { page, go } = useMo();
  return (
    <div className="mo-headrow">
      {page.goal.words ? <h2 className="mo-h3">Goal: {page.goal.words}</h2> : <span />}
      <button type="button" className="mo-link" onClick={() => go({ k: "goal" })}>
        {page.goal.words ? "Change" : "Set a goal"}
      </button>
    </div>
  );
};

function Phone({ by: first, month }: { by?: "month" | "client"; month?: string }) {
  const { page, back, backTo, findClient } = useMo();
  const [by, setBy] = useState(first ?? "month");
  const [at, setAt] = useMonth(month);
  const once = useOnce();
  const legend = useLegend(page.months);
  const card = useRef<HTMLDivElement>(null);
  const gap = page.goal.gap;
  const goal = page.goal.cents !== null;
  // Under a goal that is missed the page ends with what to do about it. The month's own list opens when it is asked for.
  const [listed, setListed] = useState(!gap || !!month);
  const see = (i: number) => {
    setAt(i);
    setListed(true);
  };
  return (
    <>
      <Back to={backTo} onClick={back} />
      <h1 className="mo-h1" tabIndex={-1}>
        {goal && by === "month" ? page.head.title : "Your next 12 months."}
      </h1>
      <div className="mo-sums">
        <Card>
          <small>Committed</small>
          <Total cents={page.sum.committed} all={[page.sum.committed, page.sum.best]} />
        </Card>
        <Card>
          <small>Best case</small>
          <Total cents={page.sum.best} all={[page.sum.committed, page.sum.best]} />
          {page.sum.pipeline > 0 && <small>+{usd(page.sum.pipeline)} if proposals sign</small>}
        </Card>
      </div>
      <div className="mo-seg" role="group" aria-label="Show the 12 months">
        {(["month", "client"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)}>
            By {k}
          </button>
        ))}
      </div>
      {by === "client" ? (
        <ByClient />
      ) : (
        <>
          <Card className="chart">
            <Goal />
            <Sky months={page.months} rows={page.rows} today={page.today} h={150} sel={at} onPick={see} onceWords={once} />
            <Quarters />
            <Legend items={legend} />
          </Card>
          {gap && (
            <section className="mo-card mo-move" data-gap>
              <Lab hot>{page.months.find((m) => m.month === gap.month)?.name}</Lab>
              <h2 className="mo-h2">{gap.card}</h2>
              <div className="mo-acts">
                <B go onClick={findClient}>
                  Find a client
                </B>
                <B
                  onClick={() => {
                    see(page.months.findIndex((m) => m.month === gap.month));
                    requestAnimationFrame(() => void card.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
                  }}
                >
                  See {page.months.find((m) => m.month === gap.month)?.name}
                </B>
              </div>
            </section>
          )}
          <div ref={card} className="mo-anchor">
            {(listed || !gap) && <Month i={at} set={setAt} />}
          </div>
        </>
      )}
    </>
  );
}

/* ---------- the computer's schedule ---------- */

/** Clients and proposals with a row of their own before "Show all". */
const ROWS = 8;
/** Several rows as one: "32 more clients". */
function together(rows: RowView[], months: MonthView[]): { months: MonthView[]; sum: number; row: Pick<RowView, "kind" | "cells"> } {
  const cells = months.map((_, i) => rows.reduce((n, r) => ({ committed: n.committed + r.cells[i].committed, forecast: n.forecast + r.cells[i].forecast, signs: n.signs + signsOf(r, i), once: 0 }), { committed: 0, forecast: 0, signs: 0, once: 0 }));
  return {
    row: { kind: "client", cells },
    sum: rows.reduce((n, r) => n + r.sum, 0),
    months: months.map((m, i) => ({ ...m, committed: cells[i].committed, renewals: cells[i].forecast - cells[i].signs, pipeline: cells[i].signs, best: cells[i].committed + cells[i].forecast - cells[i].signs, all: cells[i].committed + cells[i].forecast, once: 0, onceMaybe: 0, goal: null, over: null })),
  };
}

function Schedule() {
  const { page, back, backTo, go, openDeal, findClient } = useMo();
  const [all, setAll] = useState(false);
  const once = useOnce();
  const goal = page.goal.cents !== null;
  const { months } = page;
  const paid = page.rows.filter((r) => r.sum > 0);
  const singles = page.rows.filter((r) => !r.sum && r.once > 0);
  const clients = paid.filter((r) => r.kind === "client");
  const deals = paid.filter((r) => r.kind === "deal");
  const room = Math.max(4, ROWS - Math.min(deals.length, 4));
  const cut = !all && clients.length > room + 1;
  const shown = cut ? clients.slice(0, room - 1) : clients;
  const rest = cut ? clients.slice(room - 1) : [];
  const more = useMemo(() => (rest.length ? together(rest, months) : null), [rest.length, months, page.rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = page.quarters.filter((x) => x.whole);
  const open = (r: RowView) => (r.kind === "deal" ? openDeal(r.id) : go({ k: "client", id: r.id }));
  const row = (r: RowView, sum: React.ReactNode) => (
    <div key={r.id} className="mo-sg rule client">
      <button type="button" className="name" data-row={r.id} onClick={() => open(r)}>
        <Logo f={r.face} s={26} />
        <Cut t={r.face.name} size={14} />
      </button>
      <Strip row={r} months={months} marks={r.marks} line={`${r.face.name}: ${r.words}`} />
      {sum}
    </div>
  );
  const strip = (r: RowView) => row(r, <span>{usd(r.sum)}</span>);
  const wideEnd = usd(page.sum.all).length > 8;
  return (
    <>
      <Back to={backTo} onClick={back} />
      <div className="mo-top">
        <div>
          <h1 className="mo-h1" tabIndex={-1}>
            {goal ? page.head.title : "Your next 12 months."}
          </h1>
          {goal && page.head.line && <p className="mo-line strong">{page.head.line}</p>}
        </div>
        <B onClick={() => go({ k: "goal" })}>{goal ? `Goal: ${usd(page.goal.cents!)}` : "Set a goal"}</B>
        {page.goal.gap && (
          <B go onClick={findClient}>
            Find a client
          </B>
        )}
      </div>
      <Card className="mo-sch" style={wideEnd ? ({ "--end": "100px" } as CSSProperties) : undefined}>
        <div className="mo-sg top">
          <div className="mo-side-sums">
            <small className="c">Committed</small>
            <Total cents={page.sum.committed} all={[page.sum.committed, page.sum.best]} />
            <small>Best case</small>
            <Total cents={page.sum.best} all={[page.sum.committed, page.sum.best]} />
          </div>
          <Sky months={months} rows={page.rows} today={page.today} h={clients.length > 12 ? 110 : 172} by="kind" num={14} axis="big" lane={false} onceWords={once} />
          <small className="foot">12 months</small>
        </div>
        {([...(["committed", "best"] as const), ...(page.sum.pipeline > 0 ? (["all"] as const) : [])]).map((k) => (
          <div key={k} className={`mo-sg sum${k === "committed" ? " rule" : ""}`}>
            <b>{k === "all" ? "If all sign" : k === "best" ? "Best case" : "Committed"}</b>
            <Amounts values={months.map((m) => m[k])} all={months.flatMap((m) => [m.committed, m.all])} />
            <b>{usd(page.sum[k])}</b>
          </div>
        ))}
        {q.length > 0 && (
          <div className="mo-sg qs">
            <span className="soft">By quarter</span>
            <div className="mo-qs" style={quarterGrid(q, months)}>
              {q.map((x) => (
                <div key={x.quarter}>
                  <em>{x.label}</em>
                  <b>{usd(x.best)}</b>
                  <small>{x.committed ? `${usd(x.committed)} committed` : "Nothing committed"}</small>
                </div>
              ))}
            </div>
            <span />
          </div>
        )}
        {shown.map(strip)}
        {more && (
          <div className="mo-sg rule client rest">
            <div>
              <b>{rest.length} more clients</b>
              <button type="button" className="mo-link" onClick={() => setAll(true)}>
                Show all {clients.length}
              </button>
            </div>
            <Sky months={more.months} rows={NONE} today={page.today} h={36} by="kind" axis={false} lane={false} label={`${rest.length} more clients`} bare />
            <span>{usd(more.sum)}</span>
          </div>
        )}
        {deals.map(strip)}
        {singles.map((r) =>
          row(
            r,
            <span className="out">
              {usd(r.once)}
              <small>not in totals</small>
            </span>,
          ),
        )}
      </Card>
    </>
  );
}
const NONE: RowView[] = [];
const monthsIn = (x: { from: string; to: string }, months: MonthView[]) => [months.findIndex((m) => m.month === x.from), months.findIndex((m) => m.month === x.to)];
/** The quarters stand under their own months, also when the first month is not a quarter's first. */
const quarterGrid = (q: { from: string; to: string }[], months: MonthView[]) => ({ gridTemplateColumns: `repeat(${q.length}, minmax(0, 1fr))`, marginLeft: `${(monthsIn(q[0], months)[0] / 12) * 100}%`, marginRight: `${((11 - monthsIn(q[q.length - 1], months)[1]) / 12) * 100}%` });

export function Year({ by, month }: { by?: "month" | "client"; month?: string }) {
  const { wide } = useMo();
  return wide ? <Schedule /> : <Phone by={by} month={month} />;
}
