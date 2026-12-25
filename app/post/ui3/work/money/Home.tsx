"use client";

/**
 * Money: the one fact worth knowing, the next twelve months as one skyline with a band for each client, up to three dated moves,
 * the clients, and the ones who left. A phone reads it top to bottom; a computer puts four numbers over it, the moves beside the
 * chart, and the clients in a table.
 */
import { useEffect, useState, type ReactNode } from "react";
import type { ClientView, MonthView, MoveView } from "@/lib/moneyTypes";
import { BUTTON } from "@/lib/moneyWords";
import { signsOf, usd } from "./chart";
import { Sky } from "./Months";
import { useMo } from "./nav";
import { B, Back, Card, Lab, Logo } from "./parts";

/** The colors on this chart, in words: only the ones it shows. One that waits for a signature is named: "Forecast: Larkfield signs". */
export function useLegend(months: MonthView[]) {
  const { page } = useMo();
  const deals = page.rows.filter((r) => r.cells.some((_, i) => signsOf(r, i)));
  const has = (k: "committed" | "renewals" | "pipeline") => months.some((m) => m[k] > 0);
  return [
    ...(has("committed") ? [{ tone: "c" as const, t: "Committed" }] : []),
    ...(has("renewals") ? [{ tone: "r" as const, t: "Forecast: clients stay" }] : []),
    ...(has("pipeline") ? [{ tone: "p" as const, t: deals.length === 1 ? `Forecast: ${deals[0].face.short} signs` : "Forecast: proposals sign" }] : []),
  ];
}

/** A move's buttons. The first is the one to tap. */
export function Acts({ m }: { m: MoveView }) {
  const { press } = useMo();
  const n = m.buttons.length;
  // Three stand in one row while their words are short. With "They signed" or "It's extra work" the first one goes over the other two.
  return (
    <div className={`mo-acts${n > 3 ? " four" : n < 3 ? "" : m.buttons.some((b) => b.label.length > 10) ? " four top" : " three"}`}>
      {m.buttons.map((b, i) => (
        <B key={b.act + b.label} go={i === 0} data-act={b.act} onClick={() => press(m, b)}>
          {b.label}
        </B>
      ))}
    </div>
  );
}
/** One dated move: who, how soon, one sentence, and the buttons. */
export function MoveCard({ m }: { m: MoveView }) {
  return (
    <section className="mo-card mo-move" data-move={m.kind}>
      <div className="mo-row">
        {m.face && <Logo f={m.face} />}
        {!m.face && m.clients && (
          <span className="mo-faces" aria-hidden="true">
            {m.clients.slice(0, 3).map((c) => (
              <Logo key={c.id} f={c.face} />
            ))}
          </span>
        )}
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
      <Acts m={m} />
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
  return (
    <section className={`mo-card mo-move${wide ? " mo-found" : ""}`} data-found>
      <div>
        <Lab hot>Ready to check</Lab>
        <h2 className="mo-h2">{words}</h2>
      </div>
      <div className="mo-acts">
        <B go onClick={() => go({ k: "sow" })}>
          {check}
        </B>
      </div>
    </section>
  );
}
/** "1 proposal isn't counted yet. Add a price.": the fact, and its last sentence as the button beside it. */
export const parted = (words: string): [fact: string, button: string] => {
  const m = /^(.+[.]) ([^.]+)[.]$/.exec(words);
  return m ? [m[1], m[2]] : [words, "Open"];
};
function Asks() {
  const { page, go, openDeal } = useMo();
  const [blank, add] = parted(page.uncounted?.words ?? "");
  return (
    <>
      {page.needPayWords && (
        <Quiet act={BUTTON.addPay} onClick={() => go({ k: "add" })}>
          {page.needPayWords}.
        </Quiet>
      )}
      {page.uncounted && (
        <Quiet act={add} onClick={() => openDeal(page.uncounted!.deals[0].id)}>
          {blank}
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

function ClientRow({ x, line }: { x: ClientView; /** Under the name, in a list about something else. */ line?: string }) {
  const { go } = useMo();
  return (
    <li>
      <button type="button" className={`mo-cl${x.over ? " over" : ""}`} data-client={x.id} onClick={() => go(x.pay ? { k: "client", id: x.id } : { k: "pay", ids: [x.id], n: 0 })}>
        <Logo f={x.face} />
        <span className="n">
          <b>{x.face.name}</b>
          <small>{(line ?? x.line).replace(/ (\d{1,2})$/, "\u00a0$1")}</small>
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

/** Everyone who left, or whose work ended: the same page and the same button, for good. */
function Past() {
  const { page } = useMo();
  const { shown, left, more } = useAll(page.past, 3);
  if (!page.past.length) return null;
  return (
    <Card>
      <h2 className="mo-h2">Past clients</h2>
      <ul className="mo-list" data-past>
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
/** The two totals of the twelve months, Committed with its color. */
export function Totals() {
  const { page, go } = useMo();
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
          <button type="button" className="mo-link hot" onClick={() => go({ k: "each", ids: out.deals.map((d) => d.id) })}>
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

/** Some month pays: an empty chart says nothing. */
const useLive = () => useMo().page.months.some((m) => m.best > 0);

function Phone() {
  const { page, tabs, go } = useMo();
  const live = useLive();
  const none = !page.clients.length;
  return (
    <>
      {tabs}
      <Head />
      {live && <SkyCard h={160} />}
      <Found />
      {page.moves.map((m) => (
        <MoveCard key={m.id} m={m} />
      ))}
      {page.more && (
        <Quiet act="See them" onClick={() => go({ k: "moves" })}>
          {page.more.words}
        </Quiet>
      )}
      {none && <FirstClient />}
      <Asks />
      {!none && <Clients />}
      <Past />
    </>
  );
}
/** One line each: everyone on the list, the ones a card is about (`only`), or the ones who left (`past`). */
function Table({ only, past }: { only?: ClientView[]; past?: boolean }) {
  const { page, go, press } = useMo();
  const { shown, left, more } = useAll(only ?? (past ? page.past : page.clients), past ? 5 : only ? 30 : 10);
  const open = (x: ClientView) => go(x.pay ? { k: "client", id: x.id } : { k: "pay", ids: [x.id], n: 0 });
  return (
    <table className="mo-table" data-past={past || undefined}>
      <colgroup>
        {[23, 11, 17, 17, 14, 18].map((w, i) => (
          <col key={i} style={{ width: `${w}%` }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {["Client", "Type", ...(past ? ["Paid you", "Last day", ""] : ["Pays you", "Committed to", "Opt-out date"]), past ? "" : "Next move"].map((t, i) => (
            <th key={i} scope="col">
              {t}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {shown.map((x) => (
          <tr key={x.id} data-client={x.id}>
            <th scope="row">
              <button type="button" className="who" title={x.face.name} onClick={() => open(x)}>
                <Logo f={x.face} s={26} />
                <span>{x.face.name}</span>
              </button>
            </th>
            <td>{x.pay ? x.type : ""}</td>
            <td>{x.pays}</td>
            <td>{past ? x.lastDays[0]?.words : x.pay ? (x.committedTo?.words ?? "None") : ""}</td>
            <td>{past ? "" : x.pay ? (x.optOut?.words ?? "None") : ""}</td>
            <td>
              {past ? (
                <button type="button" className="mo-link" aria-label={`Something changed with ${x.face.name}`} onClick={() => go({ k: "client", id: x.id, changed: true })}>
                  Something changed
                </button>
              ) : !x.pay ? (
                <button type="button" className="mo-link" onClick={() => open(x)}>
                  Add pay
                </button>
              ) : x.next ? (
                <button type="button" className="mo-link" onClick={() => press({ id: "", client: x.id, deal: x.deal, face: x.face }, x.next!)}>
                  {x.next.label}
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
      {left > 0 && (
        <tfoot>
          <tr>
            <td colSpan={6}>
              <B full onClick={more}>
                Show all {left}
              </B>
            </td>
          </tr>
        </tfoot>
      )}
    </table>
  );
}
function Computer() {
  const { page, go, toBoard, press } = useMo();
  const live = useLive();
  const none = !page.clients.length;
  // Two cards stand beside the chart: the moves, or what is still missing.
  const cards = [...page.moves.slice(0, 2).map((m) => <MoveCard key={m.id} m={m} />), ...(none ? [<FirstClient key="first" />] : [])].slice(0, live ? 2 : 3);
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
      <div className={live ? `mo-two${cards.length ? "" : " one"}` : `mo-many${cards.length === 1 ? " one" : ""}`}>
        {live && <SkyCard h={150} />}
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
      {!none && (
        <Card className="table">
          <Table />
        </Card>
      )}
      {page.past.length > 0 && (
        <Card className="table">
          <h2 className="mo-h2">Past clients</h2>
          <Table past />
        </Card>
      )}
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

/** "See them" on a card about several clients: one line each, the soonest day first. A tap opens the client. */
export function Outs({ id }: { id: string }) {
  const { page, wide, back, backTo } = useMo();
  const m = [...page.moves, ...(page.more?.moves ?? [])].find((x) => x.id === id);
  const list = (m?.clients ?? []).flatMap((c) => {
    const x = page.clients.find((y) => y.id === c.id);
    return x ? [{ x, until: c.until }] : [];
  });
  const { shown, left, more } = useAll(list, 30);
  // Answered from this list until fewer than four are left: each has its own card on Money again.
  useEffect(() => {
    if (!m) back();
  }, [m]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!m) return null;
  return (
    <>
      <Back to={backTo} onClick={back} />
      <h1 className="mo-h1" tabIndex={-1}>
        {m.title}
      </h1>
      {wide ? (
        <Card className="table">
          <Table only={list.map((c) => c.x)} />
        </Card>
      ) : (
        <Card>
          <ul className="mo-list">
            {shown.map((c) => (
              <ClientRow key={c.x.id} x={c.x} line={c.until} />
            ))}
          </ul>
          {left > 0 && (
            <B full onClick={more}>
              Show all {left}
            </B>
          )}
        </Card>
      )}
    </>
  );
}
