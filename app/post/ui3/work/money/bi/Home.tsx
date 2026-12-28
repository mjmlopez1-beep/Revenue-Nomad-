"use client";

/**
 * Money in the look of Dec 28, 2026 (RN_BI): the day to start looking, four numbers, the next twelve months as a chart, the
 * clients as a table, and beside them what could change the plan, one client, or one month. The numbers are lib/moneyPage.ts's
 * and lib/moneyAim.ts's. On a narrow page a client and a month are a page of
 * their own, with the same words and buttons.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { WIN_CHOICES, aimHead, aimNumbers, changesOf, changesTitle, clientHead, dayFull, examplePage, sharesOf, shortOf, sinceOf, standOf, startBy, winTime, type Aim, type StartBy, type WinMonths } from "@/lib/moneyAim";
import type { ClientView, DealView, Face, MoneyPage } from "@/lib/moneyTypes";
import { useToast } from "../../../../../ui/shared";
import { usePipeline } from "../../../../pipelineStore";
import { Changed } from "../Client";
import { usd } from "../chart";
import { useMo } from "../nav";
import { Back, Dollars, Logo, asDollars } from "../parts";
import { BiChart, Legend } from "./Chart";
import { saveAim, useAim } from "./aimStore";

/** Names in the table before "See 28 more". */
const SHOWS = 10;
const SHARES = 4;
export type Side = { k: "client"; id: string } | { k: "month"; month: string } | null;

/** What was open beside the chart, for the way back from the terms. Coming to the tab anew starts without it (MoneyTab). */
let kept: Side = null;
export const keepSide = (s: Side) => void (kept = s);

/** The day to start looking, by what they said or by their own won deals. */
export function useStart(): { aim: Aim | null; start: StartBy } {
  const { page } = useMo();
  const { aim } = useAim();
  const deals = usePipeline().view?.entries ?? [];
  return { aim, start: startBy(page, winTime(aim, deals).months) };
}

/** One client or one month, asked for by name: beside the chart, or a page of its own on a narrow one. */
export function BiOne({ side }: { side: NonNullable<Side> }) {
  const { page, wide, back, backTo, go, openDeal } = useMo();
  if (wide) return <BiHome at={side} />;
  const x = side.k === "client" ? [...page.clients, ...page.past].find((c) => c.id === side.id) : undefined;
  if (side.k === "client" && !x) return <BiHome />;
  return (
    <div className="bi-page">
      <Back to={backTo} onClick={back} />
      <section className="bi-card bi-pd bi-side" aria-label={x ? x.face.name : "One month"}>
        {x ? <ClientSide x={x} /> : side.k === "month" && <MonthSide month={side.month} client={(id) => go({ k: "client", id })} deal={openDeal} />}
      </section>
    </div>
  );
}

export function BiHome({ at }: { at?: Side }) {
  const { page, wide, tabs, go, home, findClient, openDeal } = useMo();
  const { aim, start } = useStart();
  const [side, setSide] = useState<Side>(at ?? (wide ? kept : null));
  const panel = useRef<HTMLElement>(null);
  const from = useRef<HTMLElement | null>(null);
  const open = (s: Side) => {
    if (s && !wide) return s.k === "client" ? go({ k: "client", id: s.id }) : go({ k: "year", by: "month", month: s.month });
    if (s) from.current = document.activeElement as HTMLElement | null;
    else setTimeout(() => from.current?.isConnected && from.current.focus({ preventScroll: true }), 0);
    kept = s;
    if (!s && at) return home();
    setSide(s);
  };
  // What the panel shows is said again by its headline when it changes.
  const key = side ? (side.k === "client" ? side.id : side.month) : "";
  useEffect(() => {
    if (key) panel.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [key]);
  const client = side?.k === "client" ? [...page.clients, ...page.past].find((c) => c.id === side.id) : undefined;
  const money = page.sum.best > 0 || page.sum.once + page.sum.onceMaybe > 0;
  const setup = aim && !aim.setup?.done && (aim.setup || page.empty);
  const none = page.empty && !page.needPay.length && !page.drafts.length && !page.past.length;
  return (
    <div className="bi-page">
      {tabs}
      <header className="bi-hd">
        <div>
          <h1 tabIndex={-1}>{aimHead(start, page.today)}</h1>
          <Remind start={start} aim={aim} />
        </div>
        <div className="bi-act">
          {setup && <Btn onClick={() => go({ k: "setup" })}>Set up</Btn>}
          {!none && <Btn onClick={() => go({ k: "aim" })}>{page.goal.cents === null ? "Set your goal" : "Change goal"}</Btn>}
          <Btn lime={none} onClick={() => go({ k: "start" })}>
            + Add a client
          </Btn>
          {!none && (
            <Btn lime onClick={findClient}>
              Find a client
            </Btn>
          )}
        </div>
      </header>
      {page.draftsWords && (
        <button type="button" className="bi-news" onClick={() => go({ k: "sow", id: page.drafts[0]?.id })}>
          {page.draftsWords} <b>Check them</b>
        </button>
      )}
      {money && <Numbers page={page} />}
      <div className={`bi-g${none ? " alone" : ""}`}>
        <div>
          {money && (
            <section className="bi-card bi-pd" aria-label="The next 12 months">
              <Legend page={page} />
              <BiChart page={page} h={wide ? 304 : 260} start={start} sel={side?.k === "month" ? side.month : null} onMonth={(month) => open(side?.k === "month" && side.month === month ? null : { k: "month", month })} />
            </section>
          )}
          {none ? <Nobody /> : <Clients sel={client?.id} open={(id) => open({ k: "client", id })} />}
        </div>
        {!none && (
          <aside ref={panel} className="bi-card bi-pd bi-side" aria-label={client ? client.face.name : side?.k === "month" ? "One month" : "Your plan"}>
            {client ? <ClientSide key={client.id} x={client} close={() => open(null)} /> : side?.k === "month" ? <MonthSide month={side.month} close={() => open(null)} client={(id) => open({ k: "client", id })} deal={openDeal} /> : <PlanSide client={(id) => open({ k: "client", id })} />}
          </aside>
        )}
      </div>
      {page.uncounted && (
        <p className="bi-foot">
          {page.uncounted.words}{" "}
          <button type="button" className="bi-lk" onClick={() => openDeal(page.uncounted!.deals[0].id)}>
            Open the deal
          </button>
        </p>
      )}
      {page.leftOut && (
        <p className="bi-foot">
          {page.leftOut.words}.{" "}
          <button type="button" className="bi-lk" onClick={() => (page.leftOut!.deals.length > 1 ? go({ k: "each", ids: page.leftOut!.deals.map((d) => d.id) }) : openDeal(page.leftOut!.deals[0].id))}>
            See {page.leftOut.deals.length > 1 ? "them" : "the deal"}
          </button>
        </p>
      )}
    </div>
  );
}

export function Btn({ lime, tint, className, ...a }: { lime?: boolean; tint?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`bi-btn${lime ? " lime" : ""}${tint ? " tint" : ""}${className ? ` ${className}` : ""}`} {...a} />;
}

/** "Remind me on May 1", then the day it is set for. On that day the line comes to their bell. */
function Remind({ start, aim }: { start: StartBy; aim: Aim | null }) {
  const { page } = useMo();
  const toast = useToast();
  // One that has not rung yet is shown whatever the headline says by now: it still rings.
  const waits = aim?.remind && !aim.rang ? aim.remind : null;
  if (!aim || (!waits && start.k !== "by")) return null;
  const set = async (day: string | null) => {
    const no = await saveAim({ remind: day });
    if (no) toast(no, true);
    else if (day) toast(`Your bell rings on ${dayFull(day, page.today)}.`);
  };
  return waits ? (
    <p className="bi-remind">
      Reminder set for {dayFull(waits, page.today)}.{" "}
      <button type="button" className="bi-lk" onClick={() => void set(null)}>
        Turn off
      </button>
    </p>
  ) : (
    start.k === "by" && (
      <p className="bi-remind">
        <button type="button" className="bi-lk" onClick={() => void set(start.day)}>
          Remind me on {dayFull(start.day, page.today)}
        </button>
      </p>
    )
  );
}

const Bar = ({ n, of, c, over, overC }: { n: number; of: number; c: string; over?: number; overC?: string }) => (
  <div className="bi-bar" aria-hidden="true">
    <i style={{ width: `${of > 0 ? Math.min(100, (n / of) * 100) : 0}%`, background: c }} />
    {over ? <i className="over" style={{ width: `${Math.min(100, (over / of) * 100)}%`, background: overC }} /> : null}
  </div>
);
function Numbers({ page }: { page: MoneyPage }) {
  const { go } = useMo();
  const n = aimNumbers(page);
  const cell = (label: string, value: ReactNode, note: ReactNode, bar: ReactNode, bad = false) => (
    <div className={bad ? "bad" : undefined}>
      <small>{label}</small>
      <b>
        {value}
        {note && <i>{note}</i>}
      </b>
      {bar}
    </div>
  );
  return (
    <section className="bi-card bi-k" aria-label="Your numbers">
      {n.need === null ? (
        cell(
          "You need",
          <button type="button" className="bi-lk" onClick={() => go({ k: "aim" })}>
            Set your goal
          </button>,
          null,
          <Bar n={0} of={1} c="#a9b7b1" />,
        )
      ) : (
        cell("You need", usd(n.need), "a month", <Bar n={1} of={1} c="#a9b7b1" />)
      )}
      {n.need === null ? cell("Best case, next 12 months", usd(page.sum.best), null, <Bar n={1} of={1} c="#4fa583" />) : cell("Months covered", `${n.best} of ${n.of}`, `best case, ${n.signedOnly} signed`, <Bar n={n.best} of={n.of} c="#4fa583" over={n.signedOnly} overC="#0e6b4f" />)}
      {cell("Signed, next 12 months", usd(n.signed), null, <Bar n={n.signed} of={page.sum.best} c="#0e6b4f" />)}
      {n.need === null
        ? cell("One-time projects", usd(page.sum.once), page.sum.onceMaybe ? `${usd(page.sum.onceMaybe)} proposed` : "signed", <Bar n={page.sum.once} of={page.sum.once + page.sum.onceMaybe} c="#a9b7b1" />)
        : n.short
          ? cell(`Short ${n.short.when}`, `${n.short.upTo ? "Up to " : ""}${usd(n.short.by)}`, "a month", <Bar n={n.short.by} of={n.need} c="#b8432f" />, true)
          : cell("Short", "$0", "a month", <Bar n={0} of={1} c="#b8432f" />)}
    </section>
  );
}

/* ---------- the table ---------- */

/** Before the first client: what the page will show, on made-up clients. */
function Nobody() {
  const { page, wide } = useMo();
  const x = useMemo(() => examplePage(page.today), [page.today]);
  return (
    <section className="bi-card bi-pd" aria-label="An example of the next 12 months">
      <span className="bi-tag calm">Example</span>
      <Legend page={x} />
      <BiChart page={x} h={wide ? 400 : 280} start={startBy(x, 3)} />
    </section>
  );
}

interface Line {
  id: string;
  face: Face;
  pays: ReactNode;
  stand: string;
  hot: boolean;
  next: { label: string; go: () => void } | null;
  open: () => void;
  client?: string;
}
function Clients({ sel, open }: { sel?: string; open: (id: string) => void }) {
  const { page, go, press, openDeal } = useMo();
  const [all, setAll] = useState(false);
  const [past, setPast] = useState(false);
  const { today } = page;
  const ofClient = (c: ClientView): Line => ({
    id: c.id,
    client: c.id,
    face: c.face,
    pays: c.pays || null,
    stand: standOf(c, today).text,
    hot: standOf(c, today).hot,
    next: c.next && !c.over ? { label: c.next.label, go: () => press({ id: c.id, client: c.id, deal: c.deal }, c.next!) } : null,
    open: () => open(c.id),
  });
  const paying = page.clients.filter((c) => c.pay);
  // Who can opt out soon first, by the day; then who pays by the month; projects after the proposals.
  const hot = paying.filter((c) => standOf(c, today).hot).sort((a, b) => a.optOut!.day.localeCompare(b.optOut!.day));
  const rest = paying.filter((c) => !hot.includes(c));
  const deals = page.proposals.deals.map(
    (d: DealView): Line => ({
      id: d.id,
      face: d.face,
      pays: d.cents ? `${d.amount}${d.once ? " once" : " a month"}` : null,
      stand: d.saidYes ? "Said yes, not signed" : `Proposal${/, (.+)$/.exec(d.words)?.[1] ? `, ${/, ([^,]+)$/.exec(d.words)![1]}` : ""}`,
      hot: false,
      next: d.cents ? { label: "Draft check-in", go: () => openDeal(d.id, "followUp") } : { label: "Add a price", go: () => openDeal(d.id) },
      open: () => openDeal(d.id),
    }),
  );
  const need = page.needPay.map((s, i): Line => ({ id: `need:${s.id}`, face: s.face, pays: null, stand: s.line ?? "No pay on file yet", hot: false, next: { label: "Add pay", go: () => go({ k: "pay", ids: [...page.needPay.slice(i), ...page.needPay.slice(0, i)].map((x) => x.id), n: 0 }) }, open: () => go({ k: "pay", ids: [s.id], n: 0 }) }));
  const rows = [...hot.map(ofClient), ...rest.filter((c) => c.type !== "Project").map(ofClient), ...deals, ...rest.filter((c) => c.type === "Project").map(ofClient), ...need];
  const shown = all || rows.length <= SHOWS + 1 ? rows : rows.slice(0, SHOWS);
  const line = (r: Line) => (
    <tr key={r.id} className={sel && sel === r.client ? "on" : undefined} onClick={(e) => !(e.target as Element).closest("button") && r.open()}>
      <td>
        <button type="button" className="bi-who" data-client={r.client} data-deal={r.client ? undefined : r.id} onClick={r.open}>
          <Logo f={r.face} s={28} />
          <span>{r.face.name}</span>
        </button>
      </td>
      <td className="r">{r.pays ?? <span className="bi-mute">No price yet</span>}</td>
      <td className={r.hot ? "w" : undefined}>{r.stand}</td>
      <td>
        {r.next && (
          <button type="button" className="bi-lk" aria-label={`${r.next.label}, ${r.face.name}`} onClick={r.next.go}>
            {r.next.label}
          </button>
        )}
      </td>
    </tr>
  );
  if (!rows.length && !page.past.length) return null;
  return (
    <section className="bi-card bi-tab" aria-label="Your clients">
      <table>
        <thead>
          <tr>
            <th scope="col">Client</th>
            <th scope="col" className="r">
              Pays you
            </th>
            <th scope="col">Where it stands</th>
            <th scope="col">Next move</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(line)}
          {past && page.past.map((c) => line({ ...ofClient(c), next: null }))}
        </tbody>
      </table>
      {shown.length < rows.length && (
        <button type="button" className="bi-more" onClick={() => setAll(true)}>
          See {rows.length - shown.length} more
        </button>
      )}
      {page.past.length > 0 && !past && (
        <button type="button" className="bi-more" onClick={() => setPast(true)}>
          See {page.past.length === 1 ? "1 past client" : `${page.past.length} past clients`}
        </button>
      )}
    </section>
  );
}

/* ---------- beside it ---------- */

function PlanSide({ client }: { client: (id: string) => void }) {
  const { page, press, openDeal, go } = useMo();
  const list = changesOf(page);
  const shares = sharesOf(page);
  const own = shares.length > SHARES + 1 ? shares.slice(0, SHARES) : shares;
  const rest = shares.slice(own.length).reduce((n, s) => n + s.pct, 0);
  const parts = [...own.map((s) => ({ id: s.id, t: s.face.short, pct: s.pct })), ...(rest ? [{ id: "", t: `${shares.length - own.length} more`, pct: rest }] : [])];
  const TONE = ["#0e6b4f", "#4fa583", "#8fc9b1", "#bfe0d1", "#d9e2de"];
  const waiting = page.moves.length + (page.more?.count ?? 0);
  return (
    <>
      <h2 tabIndex={-1}>{changesTitle(list.length)}</h2>
      <ul className="bi-risks">
        {list.map((c) => (
          <li key={c.key}>
            <Logo f={c.face} s={30} />
            <div>
              <button type="button" className="n" onClick={() => (c.client ? client(c.client) : c.deal && openDeal(c.deal))}>
                {c.face.name}
              </button>
              <small>{c.line}</small>
              {c.button && (
                <button type="button" className="bi-lk" aria-label={`${c.button.label}, ${c.face.name}`} onClick={() => press({ id: c.move?.id ?? c.key, client: c.client, deal: c.deal, ...(c.move?.deals ? { deals: c.move.deals } : {}) }, c.button!)}>
                  {c.button.label}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {waiting > list.length && (
        <button type="button" className="bi-lk" onClick={() => go({ k: "moves" })}>
          See all {waiting} moves
        </button>
      )}
      {parts.length > 1 && (
        <div className="bi-split">
          <b>Who pays you each month</b>
          <div aria-hidden="true">
            {parts.map((s, i) => (
              <i key={s.id} style={{ flexGrow: s.pct, background: TONE[i] }} />
            ))}
          </div>
          <ul>
            {parts.map((s, i) => (
              <li key={s.id}>
                <i aria-hidden="true" style={{ background: TONE[i] }} />
                {s.t} {s.pct}%
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

const Close = ({ close }: { close: () => void }) => (
  <button type="button" className="bi-x" aria-label="Close" onClick={close}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  </button>
);

type At = "price" | "renewed" | "pause" | "leaving" | "ask" | "more";
/** One client: what could happen next, every term with Change, and what changed. */
function ClientSide({ x, close }: { x: ClientView; /** None where it is the page itself. */ close?: () => void }) {
  const { page, go, press } = useMo();
  const [at, setAt] = useState<At | null>(null);
  const head = clientHead(x, page.today);
  const since = sinceOf(page.source.clients.find((c) => c.id === x.id));
  const live = x.terms.filter((t) => !t.past);
  const terms = live.length ? live : x.terms.slice(-1);
  const odd = x.over || x.leaving || x.paused || x.type === "Project";
  return (
    <>
      <div className="bi-id">
        <Logo f={x.face} s={38} />
        <div>
          <b>{x.face.name}</b>
          <small>{since ? `Client since ${since}` : x.type}</small>
        </div>
        {close && <Close close={close} />}
      </div>
      {head.tag && <span className="bi-tag">{head.tag}</span>}
      <h2 tabIndex={-1}>{head.title}</h2>
      {terms.map((t, i) => (
        <dl key={t.id} className="bi-kv">
          {terms.length > 1 && <p>Agreement {i + 1}</p>}
          {t.rows.map((r) => (
            <div key={r.field}>
              <dt>{r.label}</dt>
              <dd>
                <b>{r.value}</b>
                <button type="button" className="bi-lk" aria-label={`Change ${r.label.toLowerCase()}, ${x.face.name}`} onClick={() => go({ k: "terms", id: x.id, term: t.id })}>
                  Change
                </button>
              </dd>
            </div>
          ))}
        </dl>
      ))}
      {x.next && !x.over && (
        <Btn lime className="full" onClick={() => press({ id: x.id, client: x.id, deal: x.deal }, x.next!)}>
          {x.next.label}
        </Btn>
      )}
      <b className="bi-q">What changed?</b>
      <div className="bi-two">
        {odd ? (
          <Btn onClick={() => setAt("ask")}>See the choices</Btn>
        ) : (
          (
            [
              ["price", "New price"],
              ["renewed", "They renewed"],
              ["pause", "On pause"],
              ["leaving", "They are leaving"],
            ] as const
          ).map(([k, t]) => (
            <Btn key={k} onClick={() => setAt(k)}>
              {t}
            </Btn>
          ))
        )}
      </div>
      <button type="button" className="bi-lk bi-else" onClick={() => setAt("more")}>
        Add or remove an agreement
      </button>
      {at && <Changed x={x} at={at} onClose={() => setAt(null)} />}
    </>
  );
}

/** One month: who pays it and how sure that is, what it comes to, the goal, and what is short. */
function MonthSide({ month, close, client, deal }: { month: string; close?: () => void; client: (id: string) => void; deal: (id: string) => void }) {
  const { page } = useMo();
  const i = page.months.findIndex((m) => m.month === month);
  const m = page.months[i];
  if (!m) return null;
  const by = shortOf(m);
  const rows = page.rows.flatMap((r) => {
    const c = r.cells[i];
    const signs = r.kind === "deal" ? c.forecast : (c.signs ?? 0);
    return (
      [
        [c.committed, "signed", "Signed"],
        [c.forecast - signs, "stay", "If they stay"],
        [signs, "sign", "If they sign"],
        [c.once, "once", "Once, not in the total"],
      ] as const
    )
      .filter(([v]) => v > 0)
      .map(([v, k, t]) => ({ id: `${r.id}${k}`, r, v, k, t }));
  });
  return (
    <>
      <div className="bi-id">
        <h2 tabIndex={-1}>
          {m.name} {m.year}
        </h2>
        {close && <Close close={close} />}
      </div>
      <ul className="bi-parts">
        {rows.map(({ id, r, v, k, t }) => (
          <li key={id}>
            <button type="button" onClick={() => (r.kind === "client" ? client(r.id) : deal(r.id))}>
              <i className={k} aria-hidden="true" />
              <span>
                <b>{r.face.name}</b>
                <small>{r.cells[i].optOut && k === "stay" ? r.cells[i].optOut : t}</small>
              </span>
              <em>{usd(v)}</em>
            </button>
          </li>
        ))}
        {!rows.length && <li className="bi-mute">Nobody pays you in {m.name} yet.</li>}
      </ul>
      <dl className="bi-kv">
        <div>
          <dt>Best case</dt>
          <dd>
            <b>{usd(m.best)}</b>
          </dd>
        </div>
        {m.goal !== null && (
          <div>
            <dt>You need</dt>
            <dd>
              <b>{usd(m.goal)}</b>
            </dd>
          </div>
        )}
        {m.goal !== null && (
          <div className={by ? "bad" : undefined}>
            <dt>{by ? "Short" : "Over your goal by"}</dt>
            <dd>
              <b>{usd(by || m.best - m.goal)}</b>
            </dd>
          </div>
        )}
      </dl>
    </>
  );
}

/* ---------- the goal, and how long winning takes ---------- */

/** What was typed for the goal was refused, and its sentence shows: "Done" and "See my plan" stay on it. */
let wrong = false;
export const goalWrong = (): boolean => wrong;
const ROUND = [1_500_000, 2_000_000, 2_500_000];
/** "What do you need to make a month?" and "How long does it take you to win a client?": saved as they are tapped. */
export function AimAsk() {
  const { page, act, go } = useMo();
  const { aim } = useAim();
  const toast = useToast();
  const cents = page.goal.cents;
  // Round amounts over what is signed now; the drawing's own three before anyone pays.
  const ideas = page.goal.ideas.length && page.goal.committed ? page.goal.ideas.map((x) => x.cents) : ROUND;
  const [other, setOther] = useState(cents !== null && !ideas.includes(cents));
  const [typed, setTyped] = useState(cents !== null ? asDollars(cents / 100) : "");
  const [say, setSay] = useState<string | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => ((here.current = false), (wrong = false), undefined);
  }, []);
  // The step that runs this month, or the first one to come. Those after it stay; those behind it are over.
  const month = page.today.slice(0, 7);
  const runs = Math.max(0, page.goal.steps.filter((s) => s.from <= month).length - 1);
  const later = page.goal.steps.slice(runs + 1);
  const save = async (amount: string) => {
    const a = await act({ op: "setGoal", amount, from: page.goal.steps[runs]?.from ?? month, steps: later.map((s) => ({ from: s.from, amount: asDollars(s.cents / 100) })) }, { quiet: true });
    if (!here.current) return a.ok ? undefined : toast(a.say, true);
    wrong = !a.ok;
    setSay(a.ok ? null : a.say);
  };
  const win = async (k: WinMonths) => {
    const no = await saveAim({ win: k });
    if (no) toast(no, true);
  };
  return (
    <div className="bi-asks">
      <section className="bi-card bi-pd" role="group" aria-label="What do you need to make a month?">
        <h2>What do you need to make a month?</h2>
        <div className="bi-opt">
          {ideas.map((c) => (
            <button key={c} type="button" aria-pressed={!other && cents === c} onClick={() => (setOther(false), setTyped(usd(c)), void save(usd(c)))}>
              {usd(c)}
            </button>
          ))}
          <button type="button" aria-pressed={other} onClick={() => setOther(true)}>
            Other
          </button>
        </div>
        {other && (
          <div className="bi-own" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && !!typed.trim() && void save(typed)} onKeyDown={(e) => e.key === "Enter" && void save(typed)}>
            <Dollars label="What you need a month" value={typed} onChange={(t) => ((wrong = false), setTyped(t), setSay(null))} placeholder="$20,000" error={say} />
          </div>
        )}
        {later.length > 0 && (
          <button type="button" className="bi-lk" onClick={() => go({ k: "goal" })}>
            Change the later steps
          </button>
        )}
      </section>
      <section className="bi-card bi-pd" role="group" aria-label="How long does it take you to win a client?">
        <h2>How long does it take you to win a client?</h2>
        <div className="bi-opt">
          {WIN_CHOICES.map((w) => (
            <button key={w.k} type="button" aria-pressed={aim?.win === w.k} onClick={() => void win(w.k)}>
              {w.t}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
/** "Change goal": the two questions over the chart they move. */
export function AimPage() {
  const { page, back, backTo, go, home, act } = useMo();
  const { start } = useStart();
  return (
    <div className="bi-page">
      <Back to={backTo} onClick={back} />
      <header className="bi-hd">
        <h1 tabIndex={-1}>Set what you need a month.</h1>
      </header>
      <AimAsk />
      <section className="bi-card bi-pd" aria-label="The next 12 months">
        <Legend page={page} />
        <BiChart page={page} h={360} start={start} />
      </section>
      <div className="bi-end">
        <button type="button" className="bi-lk" onClick={() => go({ k: "goal" })}>
          Raise it later
        </button>
        {page.goal.cents !== null && (
          <button type="button" className="bi-lk" onClick={() => (home(), void act({ op: "clearGoal" }))}>
            Remove my goal
          </button>
        )}
        <Btn lime onClick={() => !goalWrong() && back()}>
          Done
        </Btn>
      </div>
    </div>
  );
}
