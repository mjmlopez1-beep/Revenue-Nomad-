"use client";

/**
 * Money: the one fact worth knowing, the next twelve months as one skyline with a band for each client, up to three dated moves,
 * the clients, and the ones who left. A phone reads it top to bottom; a computer puts four numbers over it, the moves beside the
 * chart, and the clients in a table.
 */
import { useEffect, useState, type ReactNode } from "react";
import type { ClientView, MonthView, MoveView } from "@/lib/moneyTypes";
import { BUTTON, CLIENT, monthlyPay } from "@/lib/moneyWords";
import { signsOf, usd } from "./chart";
import { Cut, Sky, Total } from "./Months";
import { useMo } from "./nav";
import { B, Back, Card, Lab, Logo, LogoGo } from "./parts";

/** The colors on this chart, in words: only the ones it shows. One that waits for a signature is named: "If Larkfield signs". */
export function useLegend(months: MonthView[]) {
  const { page } = useMo();
  const deals = page.rows.filter((r) => r.cells.some((_, i) => signsOf(r, i)));
  const has = (k: "committed" | "renewals" | "pipeline") => months.some((m) => m[k] > 0);
  return [
    ...(has("committed") ? [{ tone: "c" as const, t: "Committed" }] : []),
    ...(has("renewals") ? [{ tone: "r" as const, t: "If clients renew" }] : []),
    ...(has("pipeline") ? [{ tone: "p" as const, t: deals.length === 1 ? `If ${deals[0].face.short} signs` : "If proposals sign" }] : []),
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
  const { go, openDeal } = useMo();
  const see = m.client ? () => go({ k: "client", id: m.client! }) : m.deal ? () => openDeal(m.deal!) : null;
  return (
    <section className="mo-card mo-move" data-move={m.kind}>
      <div className="mo-row">
        {m.face && (see ? <LogoGo f={m.face} go={see} label={`Open ${m.face.name}`} /> : <Logo f={m.face} />)}
        {!m.face && m.clients && (
          <span className="mo-faces" aria-hidden="true">
            {m.clients.slice(0, 3).map((c) => (
              <LogoGo key={c.id} f={c.face} label={`Open ${c.face.name}`} go={() => go({ k: "client", id: c.id })} />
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
              <button type="button" onClick={() => openDeal(d.id)}>
                <Logo f={d.face} s={26} />
                <b>
                  <Cut t={d.face.name} />
                </b>
                <span>{d.amount}</span>
              </button>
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
  return (
    <section className={`mo-card mo-move${wide ? " mo-found" : ""}`} data-found>
      <div>
        <Lab hot>From your SOWs</Lab>
        <h2 className="mo-h2">{page.draftsWords}</h2>
      </div>
      <div className="mo-acts">
        <B go onClick={() => go({ k: "sow" })}>
          {check}
        </B>
      </div>
    </section>
  );
}
/**
 * Right under the headline, whose numbers miss them: "2 clients need pay.", the ones Merlin only knows of too. One alone who is in
 * sight on the list (`listed` rows of it) has "Add pay" there.
 */
function NeedPay({ listed }: { listed: number }) {
  const { page, go } = useMo();
  if (!page.needPayWords || !page.clients.length) return null;
  const carded = new Set([...page.moves, ...(page.more?.moves ?? [])].filter((m) => m.kind === "won").map((m) => m.deal));
  const need = page.needPay.filter((x) => !carded.has(x.id));
  if (need.length === 1 && cutTo(page.clients, listed).some((x) => x.id === need[0].id)) return null;
  return (
    <Quiet act={BUTTON.addPay} onClick={() => go({ k: "add" })}>
      {page.needPayWords}.
    </Quiet>
  );
}
/** "Add a price to 1 proposal". */
function Blank() {
  const { page, openDeal } = useMo();
  if (!page.uncounted) return null;
  return (
    <div className="mo-quiet">
      <button type="button" className="mo-link" onClick={() => openDeal(page.uncounted!.deals[0].id)}>
        {page.uncounted.words}
      </button>
    </div>
  );
}

/** This many clients stand on Money before "Show all": on a phone, and in the computer's table. */
const SHOWN = 8;
const ROWS = 10;
/** One more is a row, never a button that says "Show 1 more". */
const cutTo = <T,>(list: readonly T[], n: number): readonly T[] => (list.length > n + 1 ? list.slice(0, n) : list);
export function useAll<T>(list: readonly T[], n = SHOWN) {
  const [all, setAll] = useState(false);
  const shown = all ? list : cutTo(list, n);
  return { shown, left: shown.length < list.length ? list.length : 0, more: () => setAll(true) };
}
/** While Money asks whether they still work together, that client is not past yet, and nothing else on the page asks for one. */
function useAsked() {
  const { page } = useMo();
  const ids = new Set([...page.moves, ...(page.more?.moves ?? [])].filter((m) => m.kind === "still").map((m) => m.client));
  return { asked: ids.size > 0, past: page.past.filter((x) => !ids.has(x.id)) };
}

function ClientRow({ x, line, hot }: { x: ClientView; /** Under the name, in a list about something else. */ line?: string; /** It is today. */ hot?: boolean }) {
  const { go } = useMo();
  return (
    <li>
      <button type="button" className={`mo-cl${x.over ? " over" : ""}`} data-client={x.id} onClick={() => go(x.pay ? { k: "client", id: x.id } : { k: "pay", ids: [x.id], n: 0 })}>
        <Logo f={x.face} />
        <span className="n">
          <b>
            <Cut t={x.face.name} />
          </b>
          <small className={hot ? "hot" : undefined}>{(line ?? x.line).replace(/ (\d{1,2})$/, "\u00a0$1")}</small>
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
  const { page, adds, go } = useMo();
  const { shown, left, more } = useAll(page.clients);
  const title = <h2 className="mo-h2">Your clients</h2>;
  return (
    <Card>
      {/* "+ Add" stands beside the tabs. A narrow window on a computer has no tabs. */}
      {adds ? (
        title
      ) : (
        <div className="mo-headrow">
          {title}
          <button type="button" className="mo-link" onClick={() => go({ k: "start" })}>
            + Add a client
          </button>
        </div>
      )}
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
  const { past } = useAsked();
  const { shown, left, more } = useAll(past, 3);
  if (!past.length) return null;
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
      <h2 className="mo-h2">Add your active clients.</h2>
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
        <Total cents={page.sum.committed} all={[page.sum.committed, page.sum.best]} />
      </div>
      <div>
        <small>Best case</small>
        <Total cents={page.sum.best} all={[page.sum.committed, page.sum.best]} />
        {page.sum.pipeline > 0 && <small>{usd(page.sum.pipeline)} from proposals</small>}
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
    return names.length === 1 ? names[0] : undefined;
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
  const { page, wide, go } = useMo();
  const once = useOnce();
  // Only proposals so far: there is no client to see them by.
  const by = page.clients.length ? "client" : "month";
  const words = by === "client" ? "See by client" : "See 12 months";
  const open = () => go({ k: "year", by });
  return (
    <Card className="chart">
      <div className="mo-headrow">
        <h2 className="mo-h3">Next 12 months</h2>
        {wide && (
          <button type="button" className="mo-link" onClick={open}>
            {words} <span aria-hidden="true">›</span>
          </button>
        )}
        <SetGoal />
      </div>
      <Totals />
      <Sky months={page.months} rows={page.rows} today={page.today} h={h} onceWords={once} />
      {!wide && (
        <B full onClick={open}>
          {words}
        </B>
      )}
    </Card>
  );
}

/** Some month pays: an empty chart says nothing. */
const useLive = () => useMo().page.months.some((m) => m.best > 0);

function Phone() {
  const { page, tabs, go } = useMo();
  const live = useLive();
  const none = !page.clients.length;
  const { asked } = useAsked();
  return (
    <>
      {tabs}
      <Head />
      <Found />
      <NeedPay listed={SHOWN} />
      {live && <SkyCard h={160} />}
      {page.moves.map((m) => (
        <MoveCard key={m.id} m={m} />
      ))}
      {page.more && (
        <Quiet act="See them" onClick={() => go({ k: "moves" })}>
          {page.more.words}
        </Quiet>
      )}
      {none && !asked && <FirstClient />}
      <Blank />
      {!none && <Clients />}
      <Past />
    </>
  );
}
/** One line each: everyone on the list, the ones a card is about (`only`), or the ones who left (`past`). */
function Table({ only, past }: { only?: ClientView[]; past?: boolean }) {
  const { page, go, press } = useMo();
  const gone = useAsked().past;
  const { shown, left, more } = useAll(only ?? (past ? gone : page.clients), past ? 5 : only ? 30 : ROWS);
  const open = (x: ClientView) => go(x.pay ? { k: "client", id: x.id } : { k: "pay", ids: [x.id], n: 0 });
  return (
    <table className="mo-table" data-past={past || undefined}>
      <colgroup>
        {(past ? [26, 12, 20, 24, 18] : [23, 11, 17, 17, 14, 18]).map((w, i) => (
          <col key={i} style={{ width: `${w}%` }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {["Client", "Type", ...(past ? ["Earned monthly", "Last day", ""] : ["Earned monthly", "Committed to", "Opt-out date", "Next move"])].map((t, i) => (
            <th key={i} scope="col">
              {t}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {shown.map((x) => (
          <tr
            key={x.id}
            data-client={x.id}
            onClick={(e) => {
              // The whole row opens the client, as it lights up; its own buttons do what they say.
              if (!(e.target as Element).closest("button")) open(x);
            }}
          >
            <th scope="row">
              <button type="button" className="who" onClick={() => open(x)}>
                <Logo f={x.face} s={26} />
                <Cut t={x.face.name} />
              </button>
            </th>
            <td>{x.pay ? x.type : ""}</td>
            <td>{monthlyPay(x.pays)}</td>
            {/* A project is in neither total: its last day is an end, and nothing is committed up to it. */}
            <td>{past ? x.lastDays[0]?.words : !x.pay ? "" : !x.committedTo ? "None" : x.type === CLIENT.type.project ? `${CLIENT.facts.ends} ${x.committedTo.words}` : x.committedTo.words}</td>
            {!past && <td className={x.optOut?.day === page.today ? "hot" : undefined}>{x.pay ? (x.optOut?.words ?? "None") : ""}</td>}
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
            <td colSpan={past ? 5 : 6}>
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
  const { asked, past } = useAsked();
  // Two cards stand beside the chart: the moves, or what is still missing. One alone is a row over it.
  const cards = [...page.moves.slice(0, 2).map((m) => <MoveCard key={m.id} m={m} />), ...(none && !asked ? [<FirstClient key="first" />] : [])].slice(0, live ? 2 : 3);
  const row = cards.length > 0 && (!live || cards.length === 1);
  // The table says each client's own next move, so only what isn't in it is said again.
  const rest = page.moves.slice(2).filter((m) => !m.client || !cutTo(page.clients, ROWS).some((x) => x.id === m.client && x.next));
  return (
    <>
      <div className="mo-top">
        <div>
          <Head />
        </div>
        <B onClick={toBoard}>Board</B>
        {(!none || asked) && (
          <B go={!asked} onClick={() => go({ k: "start" })}>
            + Add a client
          </B>
        )}
      </div>
      <Found />
      <NeedPay listed={ROWS} />
      {live && (
        <div className="mo-tiles">
          {page.tiles.map((t) => (
            <Card key={t.id}>
              <small>{t.label}</small>
              <b className="mo-n big">
                {t.value} {t.line && <small>{t.line}</small>}
              </b>
            </Card>
          ))}
        </div>
      )}
      {row && <div className={`mo-many${cards.length === 1 ? " one" : ""}`}>{cards}</div>}
      {live && (
        <div className={`mo-two${row || !cards.length ? " one" : ""}`}>
          <SkyCard h={150} />
          {!row && cards.length > 0 && <div className="mo-stk">{cards}</div>}
        </div>
      )}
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
      <Blank />
      {!none && (
        <Card className="table">
          {past.length > 0 && <h2 className="mo-h2">Your clients</h2>}
          <Table />
        </Card>
      )}
      {past.length > 0 && (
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
    return x ? [{ x, until: c.until, hot: c.day === page.today && m!.kind === "opt-outs" }] : [];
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
              <ClientRow key={c.x.id} x={c.x} line={c.until} hot={c.hot} />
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
