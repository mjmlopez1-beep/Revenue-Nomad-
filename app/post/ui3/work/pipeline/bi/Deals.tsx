"use client";

/**
 * Deals in the look of Dec 28, 2026 (RN_BI) on a computer: the five stages with what they come to, then Open, Won, Lost and
 * Quiet. Open is a table (or the board) with one deal beside it. What is due, every sentence and every tap are the new
 * Pipeline's own (lib/pipeToday.ts, ../new/host.tsx); without Money nothing here names a figure of it.
 */
import { useEffect, useState, type ReactNode } from "react";
import { agoWords, lostHead, lostRows, needHead, openRows, reached, stagesOf, wonOn, type DealRow } from "@/lib/pipeBi";
import { closedLine, closedOf, historyOf, priceOf, type Tap } from "@/lib/pipeToday";
import { OPEN_STAGES, STAGE_WORDS, isOpen, payWords, shortDay, type PipelineRec } from "@/lib/pipeline";
import { SendRetry } from "../../../../send/SendRetry";
import { FindBox, Found, WideBoard } from "../new/Board";
import { Mark, factsLine, mySeat, nameOf, titleIn, useHost, whole } from "../new/host";
import { DealSite } from "../new/DealSite";
import { LeadOn, useNewLead } from "../../evidence/proof/LeadOn";
import { FirstDeal } from "../new/Today";
import { StartWide } from "../start/slot";
import { PayCell } from "./PayCell";
import { ShortCell, WonStand } from "./moneyBits";

type Tab = "open" | "won" | "lost" | "quiet";
/** Targets that wait their turn: this many show before "See 4 more targets". */
const TARGETS_SHOW = 3;
const ROWS_SHOW = 20;
const HISTORY = 3;

const Btn = ({ lime, tint, className, ...a }: { lime?: boolean; tint?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" className={`bi-btn${lime ? " lime" : ""}${tint ? " tint" : ""}${className ? ` ${className}` : ""}`} {...a} />;
const Seg = ({ n }: { n: number }) => (
  <span className="bi-seg" aria-hidden="true">
    {[1, 2, 3, 4, 5].map((k) => (
      <i key={k} className={k <= n ? "on" : undefined} />
    ))}
  </span>
);

/** Where the member was, and the deal beside the table, for the way back from a deal's own page. */
let kept: { tab: Tab; board: boolean | null; on?: string } = { tab: "open", board: null };

export function Deals({ q, setQ, intros, extra, toMoney }: { q: string; setQ: (q: string) => void; intros: ReactNode; /** "Set up", while Money waits for it. */ extra?: ReactNode; toMoney: (client?: string) => void }) {
  const h = useHost();
  const { deals, x } = h;
  const [tab, setTab] = useState<Tab>(kept.tab);
  // A Pipeline that began on its start page opens on the board, where the stages it showed are.
  const [picked, setBoard] = useState(kept.board);
  const { start } = h.view;
  const board = picked ?? !!start?.fresh;
  useEffect(() => void (kept = { ...kept, tab, board: picked }), [tab, picked]);
  const { need, rows } = openRows(deals, x);
  const { won, quiet } = closedOf(deals, x);
  const lost = lostRows(deals, x);
  const n = { open: deals.filter((r) => isOpen(r.stage)).length, won: won.length, lost: lost.length, quiet: quiet.length };
  const none = deals.length === 0;
  const head = none
    ? start ? "Your deals" : "See your next step every day."
    : q.trim() || tab === "open"
      ? !need && start?.act && !q.trim() ? "Your deals" : needHead(need) // prettier-ignore
      : tab === "won"
        ? n.won === 0 ? "No deal is won yet." : n.won === 1 ? "You won 1 deal." : `You won ${n.won.toLocaleString("en-US")} deals.` // prettier-ignore
        : tab === "lost"
          ? lostHead(lost, x, (r) => titleIn(x, r))
          : n.quiet === 0 ? "No deal went quiet." : n.quiet === 1 ? "1 deal went quiet." : `${n.quiet.toLocaleString("en-US")} deals went quiet.`; // prettier-ignore
  const sums = stagesOf(deals);
  const most = Math.max(1, ...sums.map((s) => s.monthly));
  return (
    <div className="bi-page">
      <header className="bi-hd">
        <h1 data-tab-h tabIndex={-1}>
          {head}
        </h1>
        <div className="bi-act">
          {extra}
          {!none && <FindBox q={q} set={setQ} />}
          {(!none || (start && start.act?.key !== "first")) && (
            <Btn lime onClick={h.add}>
              + Add a deal
            </Btn>
          )}
        </div>
      </header>
      {none && start ? (
        <WideBoard intros={intros} />
      ) : none ? (
        <FirstDeal />
      ) : (
        <>
          <section className={`bi-card bi-k stages${h.money ? " six" : ""}`} aria-label="Your stages">
            {sums.map((s) => (
              <div key={s.stage}>
                <small>{s.name}</small>
                <b>
                  {s.n}
                  {s.words && <i>{s.words}</i>}
                </b>
                <div className="bi-bar" aria-hidden="true">
                  <i style={{ width: `${(s.monthly / most) * 100}%`, background: "#4b6fd0" }} />
                </div>
              </div>
            ))}
            {h.money && <ShortCell open={() => toMoney()} />}
          </section>
          {q.trim() ? (
            <Found q={q} />
          ) : (
            <>
              <div className="bi-tabs">
                <nav aria-label="Your deals">
                  {(["open", "won", "lost", "quiet"] as const).map((k) => (
                    <button key={k} type="button" data-half={k} aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)}>
                      {k.charAt(0).toUpperCase() + k.slice(1)} {n[k]}
                    </button>
                  ))}
                </nav>
                {tab === "open" && (
                  <div role="group" aria-label="Show as">
                    <button type="button" aria-pressed={!board} onClick={() => setBoard(false)}>
                      List
                    </button>
                    <button type="button" aria-pressed={board} onClick={() => setBoard(true)}>
                      Board
                    </button>
                  </div>
                )}
              </div>
              {tab === "open" && !board && <StartWide />}
              {tab === "open" && (board ? <WideBoard intros={intros} /> : <Open rows={rows} intros={intros} />)}
              {tab === "won" && <Won rows={won.map((v) => v.rec)} toMoney={toMoney} />}
              {tab === "lost" && <Lost rows={lost} />}
              {tab === "quiet" && <Quiet rows={quiet.map((v) => v.rec)} />}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** A company in a table: its logo and name, which open its own page. The rest of the row is its deal (Go). */
function Who({ r }: { r: PipelineRec }) {
  const h = useHost();
  const facts = factsLine(h, r);
  return (
    <button type="button" className="bi-who" data-co={r.company} title={r.name ? `Open ${r.name}` : undefined} onClick={() => h.tap("open", r)}>
      <Mark r={r} s={28} />
      <span>
        {titleIn(h.x, r)}
        {facts && <small>{facts}</small>}
      </span>
    </button>
  );
}
/** What a row says about its deal, which opens it: for the keyboard too. */
function Go({ r, says, children }: { r: PipelineRec; says: string; children: ReactNode }) {
  const h = useHost();
  return (
    <button type="button" className="bi-open" data-deal={r.id} aria-label={`${says}. Open the deal with ${nameOf(r)}`} onClick={() => h.go({ k: "deal", id: r.id })}>
      {children}
    </button>
  );
}
/** A tap anywhere else on the row opens its deal. */
const useRow = () => {
  const h = useHost();
  return (r: PipelineRec) => ({ className: "bi-go", onClick: (e: React.MouseEvent) => void (!(e.target as Element).closest("button") && h.go({ k: "deal", id: r.id })) });
};
const Table = ({ label, cols, children, foot }: { label: string; cols: ReactNode[]; children: ReactNode; foot?: ReactNode }) => (
  <section className="bi-card bi-tab" aria-label={label}>
    <table>
      <thead>
        <tr>
          {cols.map((c, i) => (
            <th key={i} scope="col" className={c === "A month" ? "r" : undefined}>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
    {foot}
  </section>
);
const None = ({ children }: { children: ReactNode }) => <section className="bi-card bi-none">{children}</section>;
/** A long list a page at a time. */
function useSome<T>(rows: readonly T[]): [T[], ReactNode] {
  const [n, setN] = useState(ROWS_SHOW);
  const left = rows.length - n;
  return [
    rows.slice(0, n),
    left > 0 ? (
      <button type="button" className="bi-more" onClick={() => setN(n + 50)}>
        See {Math.min(50, left)} more
      </button>
    ) : null,
  ];
}

/* ---------- open ---------- */

function Open({ rows, intros }: { rows: DealRow[]; intros: ReactNode }) {
  const h = useHost();
  const [on, pick] = useState<string | null>(kept.on ?? null);
  const setOn = (id: string) => ((kept.on = id), pick(id));
  const [all, setAll] = useState(false);
  const [n, setN] = useState(ROWS_SHOW);
  const calm = rows.filter((r) => r.rec.stage === "reach" && !r.hot);
  const later = all ? [] : calm.slice(Math.max(TARGETS_SHOW - rows.filter((r) => r.rec.stage === "reach" && r.hot).length, 1));
  const list = later.length > 1 ? rows.filter((r) => !later.includes(r)) : rows;
  const shown = list.slice(0, n);
  const sel = rows.find((r) => r.rec.id === on) ?? rows[0];
  if (!rows.length)
    return (
      <None>
        <h2>No deal is open.</h2>
        <Btn onClick={h.add}>+ Add a deal</Btn>
      </None>
    );
  const price = (r: PipelineRec) => h.sheet(r.stage === "proposal" ? { k: "terms", id: r.id } : { k: "value", id: r.id });
  return (
    <div className="bi-g">
      <div>
        <Table
          label="Open deals"
          cols={["Company", "Stage", "Next step", "A month"]}
          foot={
            shown.length < list.length ? (
              <button type="button" className="bi-more" onClick={() => setN(n + 50)}>
                See {Math.min(50, list.length - shown.length)} more
              </button>
            ) : (
              later.length > 1 && (
                <button type="button" className="bi-more" onClick={() => setAll(true)}>
                  See {later.length} more targets
                </button>
              )
            )
          }
        >
          {shown.map((v) => (
            <tr key={v.rec.id} className={v === sel ? "on" : undefined} onFocus={() => setOn(v.rec.id)} onClick={(e) => !(e.target as Element).closest("button") && setOn(v.rec.id)}>
              <td>
                <Who r={v.rec} />
              </td>
              <td>
                <Seg n={v.step} />
                {v.stage}
              </td>
              <td>
                <Go r={v.rec} says={v.act}>
                  <b>{v.act}</b>
                  <small className={v.hot ? "w" : undefined}>{v.line}</small>
                </Go>
              </td>
              <td className="r">
                {priceOf(v.rec) ??
                  (isOpen(v.rec.stage) && (
                    <button type="button" className="bi-lk" aria-label={`Add a price, ${titleIn(h.x, v.rec)}`} onClick={() => price(v.rec)}>
                      Add price
                    </button>
                  ))}
              </td>
            </tr>
          ))}
        </Table>
        {intros && <div className="bi-foot">{intros}</div>}
      </div>
      <DealSide key={sel.rec.id} v={sel} price={() => price(sel.rec)} />
    </div>
  );
}

/** One deal beside the table: what waits, the button for it, what happened, and how it ended. Everything else is on its page. */
function DealSide({ v, price }: { v: DealRow; price: () => void }) {
  const h = useHost();
  const { x } = h;
  const { rec: r, card } = v;
  const open = isOpen(r.stage);
  const [main, ...more] = card.taps;
  // A new lead's own card says they wait, and has the button that answers them.
  const lead = useNewLead(r.id) && r.stage === "replied" && main?.go === "write";
  const soft: Tap[] = [...more.filter((t) => t.go !== "signed" && t.go !== "lose" && t.go !== "day"), ...(open ? ([{ t: "Log call", go: "log" }, { t: "Pick a day", go: "day" }] as Tap[]) : [])].filter((t, i, a) => t.go !== main?.go && a.findIndex((s) => s.go === t.go || s.t === t.t) === i).slice(0, 4);
  const past = historyOf(r, x.day).slice(0, HISTORY);
  const seat = r.pitch ?? mySeat(h);
  const see = () => h.go({ k: "deal", id: r.id });
  const label = r.stage === "replied" && r.dates.replied && !r.remind ? `Replied ${agoWords(x.day(r.dates.replied), x.today).toLowerCase()}` : card.label;
  return (
    <aside className="bi-card bi-pd bi-side" aria-label={`Deal with ${nameOf(r)}`}>
      <div className="bi-id">
        <button type="button" className="bi-logo" tabIndex={-1} aria-hidden="true" aria-label={`Open ${nameOf(r)}`} onClick={() => h.tap("open", r)}>
          <Mark r={r} s={38} />
        </button>
        <div>
          <button type="button" className="bi-name" data-co={r.company} onClick={() => h.tap("open", r)}>
            {titleIn(x, r)}
          </button>
          {seat && <small>{seat}</small>}
        </div>
        {priceOf(r) ? (
          <button type="button" className="bi-worth" aria-label={`${priceOf(r)}. Change the price`} onClick={price}>
            {priceOf(r)}
          </button>
        ) : (
          open && (
            <button type="button" className="bi-lk" onClick={price}>
              Add price
            </button>
          )
        )}
      </div>
      <SendRetry company={r.company} className="pn-hint" />
      <DealSite r={r} className="bi-lk bi-site" />
      <LeadOn deal={r.id} />
      {!lead && (
        <>
          <span className={`bi-tag${card.tone === "hot" ? "" : " calm"}`}>{label}</span>
          <h2>{whole(card.title, r)}</h2>
          {card.line && <p className="bi-sub">{card.line}</p>}
        </>
      )}
      {main && !lead && (
        <Btn lime className="full" disabled={h.busy("next")} onClick={() => h.tap(main.go, r, { key: "next" })}>
          {r.stage === "replied" && main.go === "write" && v.act.startsWith("Write back to ") ? v.act.replace("Write back", "Reply") : main.t}
        </Btn>
      )}
      {soft.length > 0 && (
        <div className="bi-two">
          {soft.map((t) => (
            <Btn key={t.t} disabled={h.busy("next")} onClick={() => h.tap(t.go, r, { key: "next" })}>
              {t.t}
            </Btn>
          ))}
        </div>
      )}
      {card.did && (
        <button type="button" className="bi-lk bi-did" disabled={h.busy("next")} onClick={() => h.did(card.did!.go, r, { key: "next" })}>
          {card.did.t}
        </button>
      )}
      <dl className="bi-kv">
        {past.map((p) => (
          <div key={p.key}>
            <dt>{p.text}</dt>
            <dd>
              <b>{shortDay(p.day)}</b>
            </dd>
          </div>
        ))}
      </dl>
      <button type="button" className="bi-lk bi-else" onClick={see}>
        See the whole deal
      </button>
      {open && (
        <div className="bi-ended">
          <b className="bi-q">Did {r.name ? r.name.split(" ")[0] : "they"} decide?</b>
          <div className="bi-two">
            <Btn tint onClick={() => h.won(r.id)}>
              They signed
            </Btn>
            <Btn onClick={() => h.tap("lose", r)}>Lost it</Btn>
          </div>
        </div>
      )}
    </aside>
  );
}

/* ---------- won, lost and quiet ---------- */

function Won({ rows, toMoney }: { rows: PipelineRec[]; toMoney: (client: string) => void }) {
  const h = useHost();
  const row = useRow();
  const [shown, more] = useSome(rows);
  if (!rows.length) return <None><h2>A deal comes here when they sign.</h2></None>; // prettier-ignore
  return (
    <Table label="Won deals" cols={["Client", "Earned monthly", "Signed", ...(h.money ? ["Status"] : [])]} foot={more}>
      {shown.map((r) => (
        <tr key={r.id} {...row(r)}>
          <td>
            <Who r={r} />
          </td>
          <td>
            {r.won ? (
              <PayCell pays={payWords(r.won)} />
            ) : (
              <button type="button" className="bi-lk" aria-label={`Add the terms, ${titleIn(h.x, r)}`} onClick={() => h.won(r.id)}>
                Add the terms
              </button>
            )}
          </td>
          <td>
            <Go r={r} says={`Signed ${wonOn(r, h.x)}`}>
              {wonOn(r, h.x)}
            </Go>
          </td>
          {h.money && (
            <td>
              <span className="bi-stand">
                <WonStand deal={r.id} name={titleIn(h.x, r)} see={toMoney} />
              </span>
            </td>
          )}
        </tr>
      ))}
    </Table>
  );
}

const Reopen = ({ r }: { r: PipelineRec }) => {
  const h = useHost();
  return (
    <Btn className="low" aria-label={`Reopen the deal with ${nameOf(r)}`} disabled={h.busy(r.id)} onClick={() => void h.act({ type: "pipeline.reopen", id: r.id, from: r.stage }, { key: r.id })}>
      Reopen
    </Btn>
  );
};
function Lost({ rows }: { rows: ReturnType<typeof lostRows> }) {
  const h = useHost();
  const row = useRow();
  const [shown, more] = useSome(rows);
  if (!rows.length) return <None><h2>Lost deals come here.</h2></None>; // prettier-ignore
  return (
    <Table label="Lost deals" cols={["Company", "Why it ended", "Got to", "Try again", <span key="r" className="w-sr">Reopen</span>]} foot={more}>
      {shown.map((v) => (
        <tr key={v.rec.id} {...row(v.rec)}>
          <td>
            <Who r={v.rec} />
          </td>
          <td>
            <Go r={v.rec} says={v.why}>
              {v.why}
            </Go>
          </td>
          <td>
            <Seg n={v.step} />
            {v.got}
          </td>
          <td>
            {v.again === "Never" ? (
              "Never"
            ) : (
              <button type="button" className={v.again ? "bi-day" : "bi-lk"} aria-label={`${v.again ? `Try again ${v.again}. Change the day` : "Pick a day"}, ${titleIn(h.x, v.rec)}`} onClick={() => h.go({ k: "hold", id: v.rec.id })}>
                {v.again ?? "Pick a day"}
              </button>
            )}
          </td>
          <td className="r">
            <Reopen r={v.rec} />
          </td>
        </tr>
      ))}
    </Table>
  );
}
function Quiet({ rows }: { rows: PipelineRec[] }) {
  const h = useHost();
  const row = useRow();
  const [shown, more] = useSome(rows);
  if (!rows.length) return <None><h2>A deal comes here when nobody answers your follow-ups.</h2></None>; // prettier-ignore
  return (
    <Table label="Quiet deals" cols={["Company", "Went quiet", "Got to", <span key="r" className="w-sr">Reopen</span>]} foot={more}>
      {shown.map((r) => {
        const step = reached(r);
        return (
          <tr key={r.id} {...row(r)}>
            <td>
              <Who r={r} />
            </td>
            <td>
              <Go r={r} says={closedLine(r, h.x)}>
                {closedLine(r, h.x).replace(/^Quiet since /, "")}
              </Go>
            </td>
            <td>
              <Seg n={step} />
              {STAGE_WORDS[OPEN_STAGES[step - 1]]}
            </td>
            <td className="r">
              <Reopen r={r} />
            </td>
          </tr>
        );
      })}
    </Table>
  );
}
