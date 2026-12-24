"use client";

/**
 * Money: what is committed, the one fact worth knowing, the months ahead, up to three dated moves, and the clients.
 * A phone reads it top to bottom; a computer puts four numbers over it, the moves beside the chart, and the clients in a table.
 *
 * `page.sky` (a switch, off) draws the twelve months as one skyline in place of the six bars.
 */
import { useState, type ReactNode } from "react";
import type { ClientView, MonthView, MoveView } from "@/lib/moneyTypes";
import { GOAL } from "@/lib/moneyWords";
import { usd } from "./chart";
import { Bars, Sky } from "./Months";
import { useMo } from "./nav";
import { B, Back, Card, Lab, Logo } from "./parts";

/** The colors on this chart, in words: only the ones it shows. One proposal is named: "Forecast: Larkfield signs". */
export function useLegend(months: MonthView[]) {
  const { page } = useMo();
  const deals = page.rows.filter((r) => r.kind === "deal" && r.sum > 0);
  const has = (k: "committed" | "renewals" | "pipeline") => months.some((m) => m[k] > 0);
  return [
    ...(has("committed") ? [{ tone: "c" as const, t: "Committed" }] : []),
    ...(has("renewals") ? [{ tone: "r" as const, t: "Forecast: clients stay" }] : []),
    ...(has("pipeline") ? [{ tone: "p" as const, t: deals.length === 1 ? `Forecast: ${deals[0].face.short} signs` : "Forecast: proposals sign" }] : []),
  ];
}

/** One dated move: who, how soon, one sentence, and the buttons. The first is the one to tap. */
export function MoveCard({ m }: { m: MoveView }) {
  const { press } = useMo();
  return (
    <section className="mo-card mo-move" data-move={m.kind}>
      <div className="mo-row">
        {m.face && <Logo f={m.face} />}
        <div>
          <Lab hot={m.hot}>{m.label}</Lab>
        </div>
      </div>
      <h2 className="mo-h2">{m.title}</h2>
      {m.line && <p className="mo-line">{m.line}</p>}
      {m.deals && m.deals.length > 1 && (
        <ul className="mo-list mo-in-move">
          {m.deals.slice(0, 5).map((d) => (
            <li key={d.id}>
              <Logo f={d.face} s={26} />
              <b>{d.face.name}</b>
              <span>{d.amount}</span>
            </li>
          ))}
        </ul>
      )}
      <div className={`mo-acts${m.buttons.length === 3 ? " three" : m.buttons.length > 3 ? " four" : ""}`}>
        {m.buttons.map((b, i) => (
          <B key={b.act + b.label} go={i === 0} data-act={b.act} onClick={() => press(m, b)}>
            {b.label}
          </B>
        ))}
      </div>
    </section>
  );
}

/** A line with one thing to do beside it: "2 clients need pay", "Add pay". */
export const Quiet = ({ children, act, onClick }: { children: ReactNode; act: string; onClick: () => void }) => (
  <div className="mo-quiet">
    <span>{children}</span>
    <button type="button" className="mo-link" onClick={onClick}>
      {act}
    </button>
  </div>
);
/** Read from an SOW or sent by Claude or ChatGPT, and waiting for the member: the first thing on the page. */
export function Found() {
  const { page, wide, go } = useMo();
  if (!page.draftsWords) return null;
  const check = page.drafts.length === 1 ? "Check the terms" : "Check them";
  const words = page.draftsWords.replace(/ Check (?:them|the terms)\.$/, "");
  if (wide)
    return (
      <Quiet act={check} onClick={() => go({ k: "sow" })}>
        {words}
      </Quiet>
    );
  return (
    <section className="mo-card mo-move" data-found>
      <Lab hot>Ready to check</Lab>
      <h2 className="mo-h2">{words}</h2>
      <div className="mo-acts">
        <B go onClick={() => go({ k: "sow" })}>
          {check}
        </B>
      </div>
    </section>
  );
}
function Asks() {
  const { page, go, openDeal } = useMo();
  return (
    <>
      {page.needPayWords && (
        <Quiet act="Add pay" onClick={() => go({ k: "add" })}>
          {page.needPayWords}
        </Quiet>
      )}
      {page.uncounted && (
        <Quiet act="Add a price" onClick={() => openDeal(page.uncounted!.deals[0].id)}>
          {page.uncounted.words}
        </Quiet>
      )}
    </>
  );
}

/** This many clients stand on Money before "Show all". */
const SHOWN = 8;
export function useAll<T>(list: readonly T[], n = SHOWN) {
  const [all, setAll] = useState(false);
  // One more is a row, never a button that says "Show 1 more".
  const cut = !all && list.length > n + 1;
  return { shown: cut ? list.slice(0, n) : list, left: cut ? list.length : 0, more: () => setAll(true) };
}

function ClientRow({ x }: { x: ClientView }) {
  const { go } = useMo();
  return (
    <li>
      <button type="button" className={`mo-cl${x.over ? " over" : ""}`} data-client={x.id} onClick={() => go(x.pay ? { k: "client", id: x.id } : { k: "pay", ids: [x.id], n: 0 })}>
        <Logo f={x.face} />
        <span className="n">
          <b>{x.face.name}</b>
          <small>{x.line}</small>
        </span>
        {x.pay ? (
          <span className="v">
            {x.amount}
            <small>{x.per}</small>
          </span>
        ) : (
          <span className="v need">Add pay</span>
        )}
      </button>
    </li>
  );
}
function Clients() {
  const { page, go } = useMo();
  const { shown, left, more } = useAll(page.clients);
  return (
    <Card>
      <div className="mo-headrow">
        <h2 className="mo-h2">Your clients</h2>
        <button type="button" className="mo-link" onClick={() => go({ k: "start" })}>
          + Add a client
        </button>
      </div>
      <ul className="mo-list">
        {shown.map((x) => (
          <ClientRow key={x.id} x={x} />
        ))}
      </ul>
      {left > 0 && (
        <B full onClick={more}>
          Show all {left}
        </B>
      )}
    </Card>
  );
}

/** Only proposals so far: the clients who pay today are what is missing. */
function FirstClient() {
  const { page, go } = useMo();
  return (
    <section className="mo-card mo-move" data-first>
      <Lab>Your clients</Lab>
      <h2 className="mo-h2">Add the clients who pay you today.</h2>
      {page.start.already && <p className="mo-line">{page.start.already}</p>}
      <div className="mo-acts">
        <B go onClick={() => go({ k: "start" })}>
          Add a client
        </B>
      </div>
    </section>
  );
}
/** No goal yet, and room on the page for the question itself. */
function GoalCard() {
  const { go } = useMo();
  return (
    <section className="mo-card mo-move" data-goal-ask>
      <Lab>Your goal</Lab>
      <h2 className="mo-h2">{GOAL.ask}</h2>
      <div className="mo-acts">
        <B go onClick={() => go({ k: "goal" })}>
          Set a goal
        </B>
      </div>
    </section>
  );
}
/** The same in one line, where the cards are spoken for. */
function GoalLine() {
  const { go } = useMo();
  return (
    <Quiet act="Set a goal" onClick={() => go({ k: "goal" })}>
      No monthly goal yet
    </Quiet>
  );
}
/** The months the first chart shows: six, or all twelve when nothing is paid in the first six. None: no monthly pay is ahead, and an empty chart says nothing. */
function useFirst(): MonthView[] {
  const { page } = useMo();
  const six = page.months.slice(0, 6);
  return six.some((m) => m.best > 0) ? six : page.months.some((m) => m.best > 0) ? page.months : [];
}

/** The two totals of the twelve months, Committed with its color. */
export function Totals() {
  const { page, press } = useMo();
  const out = page.leftOut;
  return (
    <div className="mo-pairs">
      <div>
        <small className="c">Committed</small>
        <b className="mo-n">{usd(page.sum.committed)}</b>
      </div>
      <div>
        <small>Best case</small>
        <b className="mo-n">{usd(page.sum.best)}</b>
        {out && (
          <button type="button" className="mo-link hot" onClick={() => press({ id: "", client: null, deal: out.deals[0].id, deals: out.deals }, { label: "", act: "openDeal" })}>
            {out.words}
          </button>
        )}
      </div>
    </div>
  );
}
const SetGoal = () => {
  const { page, go } = useMo();
  return (
    <button type="button" className="mo-link" onClick={() => go({ k: "goal" })}>
      {page.goal.cents === null ? "Set a goal" : "Change goal"}
    </button>
  );
};
/** A project of a month, by name, for the chart's small card. */
export function useOnce() {
  const { page } = useMo();
  return (i: number) => {
    const names = page.rows.filter((r) => r.cells[i]?.once).map((r) => r.face.short);
    return names.length === 1 ? `${names[0]}, once` : undefined;
  };
}

export function Head() {
  const { page } = useMo();
  return (
    <>
      <h1 className="mo-h1" tabIndex={-1}>
        {page.head.title}
      </h1>
      {page.head.line && <p className="mo-line strong">{page.head.line}</p>}
    </>
  );
}

function SkyCard({ h }: { h: number }) {
  const { page, go } = useMo();
  const once = useOnce();
  return (
    <Card className="chart">
      <div className="mo-headrow">
        <h2 className="mo-h3">Next 12 months</h2>
        <SetGoal />
      </div>
      <Totals />
      <Sky months={page.months} rows={page.rows} today={page.today} h={h} onceWords={once} />
      <B full onClick={() => go({ k: "year", by: "client" })}>
        See by client
      </B>
    </Card>
  );
}

function Phone() {
  const { page, tabs, go } = useMo();
  const first = useFirst();
  const legend = useLegend(first);
  const once = useOnce();
  const ask = first.length > 0 && !page.sky && page.goal.cents === null;
  const none = !page.clients.length;
  const card = ask && !none && page.moves.length < 2;
  return (
    <>
      {tabs}
      {!first.length ? (
        <Head />
      ) : page.sky ? (
        <>
          <Head />
          <SkyCard h={160} />
        </>
      ) : (
        <>
          <p className="mo-over">{page.now.label}</p>
          <p className="mo-big">{page.now.amount}</p>
          <h1 className="mo-h2 mo-say" tabIndex={-1}>
            {page.head.title}
          </h1>
          {page.head.line && <p className="mo-line">{page.head.line}</p>}
          <Card className="chart">
            <Bars months={first} h={138} label={`Next ${first.length} months`} letters={first.length > 6} onceWords={once} goalWords={goalShort(first)} legend={legend} />
            <B full onClick={() => go({ k: "year" })}>
              See 12 months
            </B>
          </Card>
        </>
      )}
      <Found />
      {page.moves.map((m) => (
        <MoveCard key={m.id} m={m} />
      ))}
      {card && <GoalCard />}
      {page.more && (
        <Quiet act="See them" onClick={() => go({ k: "moves" })}>
          {page.more.words}
        </Quiet>
      )}
      {none && <FirstClient />}
      <Asks />
      {ask && !card && <GoalLine />}
      {!none && <Clients />}
    </>
  );
}
/** "Goal $20k", when the months on show have one. */
export function goalShort(months: MonthView[], n = 12): string | undefined {
  const last = [...months.slice(0, n)].reverse().find((m) => m.goal !== null);
  return last ? `Goal ${short(last.goal!)}` : undefined;
}
const short = (cents: number) => {
  const k = cents / 100_000;
  return cents >= 100_000 ? `$${Number(k.toFixed(k < 100 ? 1 : 0))}k` : usd(cents);
};

function Table() {
  const { page, go, press } = useMo();
  const { shown, left, more } = useAll(page.clients, 10);
  return (
    <Card className={`table${left ? " cut" : ""}`}>
      <table className="mo-table">
        <colgroup>
          {[24, 11, 17, 17, 14, 17].map((w, i) => (
            <col key={i} style={{ width: `${w}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {["Client", "Type", "Pays you", "Committed to", "Opt-out date", "Next move"].map((t) => (
              <th key={t} scope="col">
                {t}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((x) => (
            <tr key={x.id} className={x.over ? "over" : undefined} data-client={x.id}>
              <th scope="row">
                <button type="button" className="who" title={x.face.name} onClick={() => go(x.pay ? { k: "client", id: x.id } : { k: "pay", ids: [x.id], n: 0 })}>
                  <Logo f={x.face} s={26} />
                  <span>{x.face.name}</span>
                </button>
              </th>
              <td>{x.pay ? x.type : ""}</td>
              <td>{x.pays}</td>
              {x.over ? (
                <td colSpan={2}>{x.line}</td>
              ) : (
                <>
                  <td>{x.pay ? (x.committedTo?.words ?? "None") : ""}</td>
                  <td>{x.pay ? (x.optOut?.words ?? "None") : ""}</td>
                </>
              )}
              <td>
                {!x.pay ? (
                  <button type="button" className="mo-link" onClick={() => go({ k: "pay", ids: [x.id], n: 0 })}>
                    Add pay
                  </button>
                ) : x.next ? (
                  <button type="button" className="mo-link" onClick={() => press({ id: "", client: x.id, deal: null, face: x.face }, x.next!)}>
                    {x.next.label}
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {left > 0 && (
        <B full onClick={more}>
          Show all {left}
        </B>
      )}
    </Card>
  );
}

function Computer() {
  const { page, go, toBoard, press } = useMo();
  const first = useFirst();
  const legend = useLegend(first);
  const once = useOnce();
  const live = first.length > 0;
  const none = !page.clients.length;
  const ask = live && !page.sky && page.goal.cents === null;
  const beside = page.moves.slice(0, 2);
  // Two cards stand beside the chart: the moves, then what is still missing.
  const cards = [
    ...beside.map((m) => <MoveCard key={m.id} m={m} />),
    ...(none ? [<FirstClient key="first" />] : []),
    ...(ask ? [<GoalCard key="goal" />] : []),
  ].slice(0, live ? 2 : 3);
  const said = cards.some((c) => c.key === "goal");
  // The table says each client's own next move, so only what isn't in it is said again.
  const rest = page.moves.slice(2).filter((m) => !m.client || !page.clients.slice(0, 10).some((x) => x.id === m.client && x.next));
  return (
    <>
      <div className="mo-top">
        <div>
          <Head />
        </div>
        <B onClick={toBoard}>Board</B>
        {!none && (
          <B go onClick={() => go({ k: "start" })}>
            + Add a client
          </B>
        )}
      </div>
      <Found />
      {live && (
        <div className="mo-tiles">
          {page.tiles.map((t) => (
            <Card key={t.id}>
              <small>{t.label}</small>
              <b className="mo-n">{t.value}</b>
              {t.line && <small>{t.line}</small>}
            </Card>
          ))}
        </div>
      )}
      <div className={live ? `mo-two${cards.length ? "" : " one"}` : "mo-many"}>
        {!live ? null : page.sky ? (
          <SkyCard h={150} />
        ) : (
          <Card className="chart">
            <div className="mo-headrow">
              <h2 className="mo-h2">Your next {first.length} months</h2>
              <button type="button" className="mo-link" onClick={() => go({ k: "year" })}>
                See 12 months <span aria-hidden="true">›</span>
              </button>
            </div>
            <div className="mo-pic">
              <div>
                <Bars months={first} h={228} label={`Next ${first.length} months`} onceWords={once} goalWords={goalShort(first)} legend={legend} />
              </div>
              <dl>
                <dt className="c">Committed</dt>
                <dd>{usd(first.reduce((n, m) => n + m.committed, 0))}</dd>
                <dt>Best case</dt>
                <dd>{usd(first.reduce((n, m) => n + m.best, 0))}</dd>
              </dl>
            </div>
          </Card>
        )}
        {!live ? cards : cards.length > 0 && <div className={`mo-stk${cards.length === 1 ? " one" : ""}`}>{cards}</div>}
      </div>
      {rest.map((m) => (
        <Quiet key={m.id} act={m.buttons[0].label} onClick={() => press(m, m.buttons[0])}>
          {m.title}
        </Quiet>
      ))}
      {page.more && (
        <Quiet act="See them" onClick={() => go({ k: "moves" })}>
          {page.more.words}
        </Quiet>
      )}
      <Asks />
      {ask && !said && <GoalLine />}
      {!none && <Table />}
    </>
  );
}

export const Home = () => (useMo().wide ? <Computer /> : <Phone />);

/** "See them": the cards that didn't fit on Money. */
export function Moves() {
  const { page, back, backTo } = useMo();
  const all = [...page.moves, ...(page.more?.moves ?? [])];
  const { shown, left, more } = useAll(all, 12);
  return (
    <>
      <Back to={backTo} onClick={back} />
      <h1 className="mo-h1" tabIndex={-1}>
        {all.length ? `${all.length} ${all.length === 1 ? "thing needs" : "things need"} a look.` : "Nothing needs a look."}
      </h1>
      <div className="mo-many">
        {shown.map((m) => (
          <MoveCard key={m.id} m={m} />
        ))}
      </div>
      {left > 0 && (
        <B full onClick={more}>
          Show all {left}
        </B>
      )}
    </>
  );
}
