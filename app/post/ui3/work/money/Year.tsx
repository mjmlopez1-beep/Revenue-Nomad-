"use client";

/**
 * The next 12 months. A phone shows them by month (a chart, the quarters, and the month picked) or by client (each one's own
 * year). A computer has room for the schedule: every client's twelve months in rows under the chart, and the totals under them.
 * Time runs left to right on all of them, and every row adds up to the number at its end.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { MonthView, RowView } from "@/lib/moneyTypes";
import { usd, usdShort } from "./chart";
import { Bars, Legend, Sky, Squares, Strip, monthLine } from "./Months";
import { goalShort, useAll, useLegend, useOnce } from "./Home";
import { useMo } from "./nav";
import { B, Back, Card, Lab, Logo, Pair } from "./parts";

const z = (cents: number) => (cents ? usdShort(cents) : "$0");
const dash = (cents: number) => (cents ? usdShort(cents) : "–");
const long = (cents: number) => (cents ? usd(cents) : "–");
/** Six figures a month: every cell in fewer signs and a smaller size, so twelve of them never touch. */
const dense = (months: MonthView[]) => months.some((m) => usdShort(m.best).length > 6 || (m.over !== null && usdShort(Math.abs(m.over)).length > 5));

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
      {m.over !== null && <Pair label={m.over < 0 ? "Short of your goal" : "Over your goal"} value={usd(Math.abs(m.over))} />}
      {shown.length > 0 && (
        <ul className="mo-list lined">
          {shown.map((r) => {
            const c = r.cells[i];
            const all = c.committed + c.forecast;
            return (
              <li key={r.id}>
                <Row r={r} onClick={() => r.kind === "client" && go({ k: "client", id: r.id })}>
                  <span className="n">
                    <b>{r.face.name}</b>
                    <small>{!all ? r.lines.once : c.committed ? r.lines.committed : r.lines.forecast}</small>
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

/** "By client": each one's year, the largest first. */
function ByClient() {
  const { page, go, openDeal } = useMo();
  const { shown, left, more } = useAll(page.rows, 10);
  const legend = useLegend(page.months);
  return (
    <>
      {shown.map((r) => {
        const only = !r.sum && r.once > 0;
        const at = only ? page.months[r.cells.findIndex((c) => c.once)] : null;
        return (
          <section key={r.id} className="mo-card mo-yc" data-row={r.id}>
            <button type="button" className="mo-cl" onClick={() => (r.kind === "deal" ? openDeal(r.id) : go({ k: "client", id: r.id }))}>
              <Logo f={r.face} />
              <span className="n">
                <b>{r.face.name}</b>
                <small>{r.line}</small>
              </span>
              <span className="v">
                {usd(only ? r.once : r.sum)}
                <small>{at ? at.name : "12 months"}</small>
              </span>
            </button>
            {!only && (page.sky ? <Strip row={r} months={page.months} marks={r.marks} line={`${r.face.name}: ${r.words}`} axis once="o" /> : <Squares row={r} months={page.months} line={`${r.face.name}: ${r.words}`} />)}
          </section>
        );
      })}
      {left > 0 && (
        <B full onClick={more}>
          Show all {left}
        </B>
      )}
      <Legend items={legend} tint={!!page.sky} />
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
  return (
    <>
      <Back to={backTo} onClick={back} />
      <h1 className="mo-h1" tabIndex={-1}>
        {goal && by === "month" ? page.head.title : "Your next 12 months."}
      </h1>
      <div className="mo-sums">
        <Card>
          <small>Committed</small>
          <b className="mo-n">{usd(page.sum.committed)}</b>
        </Card>
        <Card>
          <small>Best case</small>
          <b className="mo-n">{usd(page.sum.best)}</b>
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
            {page.sky ? <Sky months={page.months} rows={page.rows} today={page.today} h={150} sel={at} onPick={setAt} onceWords={once} /> : <Bars months={page.months} h={150} label="Next 12 months" letters labels={false} sel={at} onPick={setAt} goalWords={goalShort(page.months)} onceWords={once} />}
            <Quarters />
            <Legend items={legend} tint={!!page.sky} />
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
                    setAt(page.months.findIndex((m) => m.month === gap.month));
                    card.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                >
                  See {page.months.find((m) => m.month === gap.month)?.name}
                </B>
              </div>
            </section>
          )}
          <div ref={card} className="mo-anchor">
            <Month i={at} set={setAt} />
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
  const cells = months.map((_, i) => rows.reduce((n, r) => ({ committed: n.committed + r.cells[i].committed, forecast: n.forecast + r.cells[i].forecast, once: 0 }), { committed: 0, forecast: 0, once: 0 }));
  return {
    row: { kind: "client", cells },
    sum: rows.reduce((n, r) => n + r.sum, 0),
    months: months.map((m, i) => ({ ...m, committed: cells[i].committed, renewals: cells[i].forecast, pipeline: 0, best: cells[i].committed + cells[i].forecast, once: 0, onceMaybe: 0, goal: null, over: null })),
  };
}

function Schedule({ month }: { month?: string }) {
  const { page, back, backTo, go, openDeal, findClient } = useMo();
  // Next month is marked. A month picked on the chart or in the row under it opens its card.
  const [at, setAt] = useMonth(month ?? page.months[1]?.month);
  const card = useOpen();
  const [all, setAll] = useState(false);
  const once = useOnce();
  const legend = useLegend(page.months);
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
  const Name = ({ r, once }: { r: RowView; once?: boolean }) => (
    <button type="button" className="name" data-row={r.id} title={r.face.name} onClick={() => open(r)}>
      <Logo f={r.face} s={26} />
      <span>
        {once ? r.face.short : r.face.name}
        {once && ", once"}
      </span>
    </button>
  );
  const strip = (r: RowView) => (
    <div key={r.id} className="mo-sg rule client">
      <Name r={r} />
      <Strip row={r} months={months} marks={r.marks} line={`${r.face.name}: ${r.words}`} />
      <span>{usd(r.sum)}</span>
    </div>
  );
  const years = months[0].year === months[11].year ? String(months[0].year) : "12 months";
  const tight = dense(months);
  const wideEnd = usd(page.sum.best).length > 8;
  const amount = months.some((m) => m.best >= 10_000_000) ? dash : long;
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
      {page.sky ? (
        <Card className="mo-sch sky" style={wideEnd ? ({ "--end": "100px" } as CSSProperties) : undefined}>
          <div className="mo-sg top">
            <div className="mo-side-sums">
              <small className="c">Committed</small>
              <b className="mo-n">{usd(page.sum.committed)}</b>
              <small>Best case</small>
              <b className="mo-n">{usd(page.sum.best)}</b>
            </div>
            <Sky months={months} rows={page.rows} today={page.today} h={clients.length > 12 ? 110 : 172} by="kind" num={14} axis="big" lane={false} onceWords={once} />
            <small className="foot">12 months</small>
          </div>
          {(["committed", "best"] as const).map((k) => (
            <div key={k} className={`mo-sg sum${k === "committed" ? " rule" : ""}`}>
              <b>{k === "best" ? "Best case" : "Committed"}</b>
              <div className="mo-m12">
                {months.map((m) => (
                  <span key={m.month} className={m[k] ? undefined : "z"}>
                    {amount(m[k])}
                  </span>
                ))}
              </div>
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
          {singles.map((r) => (
            <div key={r.id} className="mo-sg rule client">
              <Name r={r} />
              <Strip row={r} months={months} marks={r.marks} line={`${r.face.name}: ${r.words}`} />
              <span className="out">
                {usd(r.once)}
                <small>not in totals</small>
              </span>
            </div>
          ))}
        </Card>
      ) : (
        <Card className={`mo-sch cells${tight ? " dense" : ""}`} style={wideEnd ? ({ "--end": "92px" } as CSSProperties) : undefined}>
          <div className="mo-gchart" data-months>
            <Legend items={KINDS.filter((k) => legend.some((l) => l.tone === k.tone))} />
            <Bars months={months} h={128} label="Next 12 months" labels={false} sel={at} onPick={setAt} open={card} goalWords={goalShort(months)} onceWords={once} axis={false} />
            <span />
          </div>
          <div className="mo-gr hd" data-months>
            <span>Client</span>
            {months.map((m, i) => (
              <button key={m.month} type="button" className={i === at ? "sel" : undefined} aria-pressed={i === at} aria-label={monthLine(m)} onClick={() => (card.set(i !== at || !card.on), setAt(i))}>
                {m.short}
              </button>
            ))}
            <span>{years}</span>
          </div>
          {shown.map((r) => (
            <Cells key={r.id} r={r} head={<Name r={r} />} sum={usd(r.sum)} />
          ))}
          {more && (
            <Cells
              r={more.row}
              sum={usd(more.sum)}
              head={
                <div className="more">
                  <b>{rest.length} more clients</b>
                  <button type="button" className="mo-link" onClick={() => setAll(true)}>
                    Show all {clients.length}
                  </button>
                </div>
              }
            />
          )}
          {deals.map((r) => (
            <Cells key={r.id} r={r} head={<Name r={r} />} sum={usd(r.sum)} />
          ))}
          <Line name="Committed" cls="tot green" of={(m) => z(m.committed)} sum={usd(page.sum.committed)} />
          <Line name="+ Renewals" cls="ln" of={(m) => dash(m.renewals)} sum={usd(page.sum.renewals)} />
          <Line name="+ Pipeline" cls="ln" of={(m) => dash(m.pipeline)} sum={usd(page.sum.pipeline)} />
          <Line name="Best case" cls="tot" of={(m) => z(m.best)} sum={usd(page.sum.best)} />
          {goal && (
            <div className="mo-gr vs">
              <span>Best case vs goal</span>
              <Against />
              <span />
            </div>
          )}
          {q.length > 0 &&
            (["committed", "best"] as const).map((k) => (
              <div key={k} className={`mo-gq${k === "committed" ? " first" : ""}`}>
                <span>{k === "best" ? "Best case" : "Committed"}</span>
                {q.map((x) => (
                  <span key={x.quarter} className="q" style={spanOf(x, months)}>
                    <em>{x.label}</em>
                    {usd(x[k])}
                  </span>
                ))}
              </div>
            ))}
          {singles.map((r, i) => (
            <Cells key={r.id} r={r} head={<Name r={r} once />} sum={usd(r.once)} cls={i ? undefined : "first"} once />
          ))}
          {singles.length > 0 && <p className="mo-foot">One-time projects are not in the totals.</p>}
        </Card>
      )}
    </>
  );
}
/** Whether the picked month's card is open. A tap away from the months, or Escape, puts it away. */
function useOpen() {
  const [on, set] = useState(false);
  useEffect(() => {
    if (!on) return;
    const away = (e: Event) => !(e.target as Element | null)?.closest?.("[data-months]") && set(false);
    const key = (e: globalThis.KeyboardEvent) => e.key === "Escape" && set(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => (document.removeEventListener("pointerdown", away), document.removeEventListener("keydown", key));
  }, [on]);
  return useMemo(() => ({ on, set }), [on]);
}
const NONE: RowView[] = [];
const KINDS = [
  { tone: "p" as const, t: "Pipeline" },
  { tone: "r" as const, t: "Renewals" },
  { tone: "c" as const, t: "Committed" },
];
const monthsIn = (x: { from: string; to: string }, months: MonthView[]) => [months.findIndex((m) => m.month === x.from), months.findIndex((m) => m.month === x.to)];
/** The quarters stand under their own months, also when the first month is not a quarter's first. */
const quarterGrid = (q: { from: string; to: string }[], months: MonthView[]) => ({ gridTemplateColumns: `repeat(${q.length}, minmax(0, 1fr))`, marginLeft: `${(monthsIn(q[0], months)[0] / 12) * 100}%`, marginRight: `${((11 - monthsIn(q[q.length - 1], months)[1]) / 12) * 100}%` });
const spanOf = (x: { from: string; to: string }, months: MonthView[]) => {
  const [a, b] = monthsIn(x, months);
  return { gridColumn: `${a + 2} / ${b + 3}` };
};

function Line({ name, cls, of, sum }: { name: string; cls: string; of: (m: MonthView) => string; sum: string }) {
  const { page } = useMo();
  return (
    <div className={`mo-gr ${cls}`}>
      <span>{name}</span>
      {page.months.map((m) => (
        <span key={m.month}>{of(m)}</span>
      ))}
      <span>{sum}</span>
    </div>
  );
}
/** Each month's best case against the goal: "+$4.5k", "−$7.5k". */
function Against() {
  const { page } = useMo();
  return page.months.map((m) => (
    <span key={m.month} className={m.over === null ? "z" : m.over < 0 ? "short" : "past"}>
      {m.over === null ? "–" : m.over === 0 ? "$0" : `${m.over < 0 ? "−" : "+"}${usdShort(Math.abs(m.over))}`}
    </span>
  ));
}
function Cells({ r, head, sum, cls, once }: { r: Pick<RowView, "kind" | "cells">; head: React.ReactNode; sum: string; cls?: string; once?: boolean }) {
  const { page } = useMo();
  return (
    <div className={`mo-gr${cls ? ` ${cls}` : ""}`}>
      {head}
      {r.cells.map((c, i) => {
        const all = c.committed + c.forecast;
        const tone = once ? (c.once ? (r.kind === "deal" ? "p" : "c") : "e") : c.committed && !c.forecast ? "c" : all ? (r.kind === "deal" ? "p" : "r") : "e";
        // Part committed, part forecast: the forecast's color, and a green foot as wide as the part that is committed.
        const part = !once && c.committed > 0 && c.forecast > 0;
        return (
          <span key={page.months[i].month} className={`${tone}${part ? " part" : ""}`} style={part ? ({ "--part": `${Math.round((c.committed / all) * 100)}%` } as CSSProperties) : undefined} title={part ? `${usd(c.committed)} committed, ${usd(c.forecast)} forecast` : undefined}>
            {once ? (c.once ? usdShort(c.once) : "") : all ? usdShort(all) : ""}
          </span>
        );
      })}
      <span>{sum}</span>
    </div>
  );
}
export function Year({ by, month }: { by?: "month" | "client"; month?: string }) {
  const { wide } = useMo();
  return wide ? <Schedule month={month} /> : <Phone by={by} month={month} />;
}
