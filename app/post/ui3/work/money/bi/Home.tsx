"use client";

/**
 * Money in the look of Dec 28, 2026 (RN_BI): what the member needs, four numbers, the next twelve months as a chart, the
 * clients as a table, and beside them what could change the plan, one client, or one month. The numbers are lib/moneyPage.ts's
 * and lib/moneyAim.ts's. On a narrow page a client and a month are a page of
 * their own, with the same words and buttons.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { WIN_CHOICES, aimHead, aimNumbers, changesOf, changesTitle, clientHead, dayFull, examplePage, onlySigned, sharesOf, shortOf, sinceOf, standOf, startBy, toAdd, winTime, type Aim, type StartBy, type WinMonths } from "@/lib/moneyAim";
import type { ClientView, DealView, Face, MoneyPage, RowView } from "@/lib/moneyTypes";
import { SiteAsk } from "../../../../../ui/SiteAsk";
import { useUi } from "../../../../ui";
import { useToast } from "../../../../../ui/shared";
import { usePipeline } from "../../../../pipelineStore";
import { PayCell } from "../../pipeline/bi/PayCell";
import { CHANGE_COMPANY } from "../../../../../ui/ChangeCompany";
import { ChangeSheet, Changed } from "../Client";
import { usd } from "../chart";
import { useMo } from "../nav";
import { ADD_PRICE, ADD_START, LOCKED, ROW, opens } from "@/lib/moneyWords";
import { loadMoney } from "../store";
import type { MoneyAct } from "@/lib/pipeStart";
import { useAppMaybe } from "../../../../shell/pages";
import { Back, CoName, Dollars, Logo, LogoGo, asDollars, useCo } from "../parts";
import { BiChart, Legend } from "./Chart";
import { Lane, useOver } from "../../../../../ui/instant";
import { saveAim, useAim } from "./aimStore";
import { MoneyStart } from "./slot";

/** Names in the table before "See 28 more". */
const SHOWS = 10;
const SHARES = 4;
export type Side = { k: "client"; id: string } | { k: "month"; month: string } | null;

/** What was open beside the chart, for the way back from the terms. Coming to the tab anew starts without it (MoneyTab). */
let kept: Side = null;
export const keepSide = (s: Side) => void (kept = s);

/** Where the goal stands, and what to add to the proposals and by when, by the time they said or their own won deals take. */
export function useStart(): { aim: Aim | null; start: StartBy; add: ReturnType<typeof toAdd> } {
  const { page } = useMo();
  const { aim } = useAim();
  const deals = usePipeline().view?.entries ?? [];
  const { months } = winTime(aim, deals);
  return { aim, start: startBy(page, months), add: toAdd(page, months) };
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

/** Nothing of theirs is in Money, and nothing waits for them there. */
export const nobodyYet = (page: MoneyPage): boolean => page.empty && !page.earned.years.some((y) => y.heard) && !page.uncounted && !page.needPay.length && !page.drafts.length && !page.told && !page.past.length;
/** RN_PIPE_START: the next thing in Money they have not done, if it can be done today. */
function useAhead(): MoneyAct | undefined {
  const { page } = useMo();
  const start = usePipeline().view?.start;
  const { sow, build } = page.start.ways;
  const can: Record<MoneyAct, boolean> = { client: nobodyYet(page), goal: page.goal.cents === null, upload: sow, build: !!build };
  return start?.ahead.find((k) => can[k]);
}

export function BiHome({ at }: { at?: Side }) {
  const { page, wide, tabs, go, home, findClient, openDeal, addDeal } = useMo();
  const co = useCo();
  const { aim, start, add } = useStart();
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
  const numbers = money || page.earned.cents > 0;
  const setup = aim && !aim.setup?.done && (aim.setup || page.empty);
  const heard = page.earned.years.find((y) => y.heard);
  const none = nobodyYet(page);
  const ahead = useAhead();
  const begun = !!usePipeline().view?.start;
  return (
    <div className="bi-page">
      {tabs}
      <header className="bi-hd">
        <div>
          <h1 tabIndex={-1}>{ahead === "client" || ahead === "goal" ? "Your money" : aimHead(start, page.today)}</h1>
          <Remind day={add?.day ?? null} aim={aim} />
        </div>
        <div className="bi-act">
          {setup && !ahead && <Btn onClick={() => go({ k: "setup" })}>Set up</Btn>}
          {/* With numbers on the page the goal is in its own card there. The designed action under it asks for the same. */}
          {!none && !numbers && ahead !== "goal" && <Btn onClick={() => go({ k: "aim" })}>{page.goal.cents === null ? "Set your goal" : "Change goal"}</Btn>}
          {/* The designed action under it asks for the same. */}
          {ahead !== "client" && (
            <Btn lime={none} onClick={() => go({ k: "start" })}>
              + Add a client
            </Btn>
          )}
          <Btn onClick={addDeal}>+ Add a deal</Btn>
          {!none && (
            <Btn lime onClick={findClient}>
              Find a client
            </Btn>
          )}
        </div>
      </header>
      {ahead && <MoneyStart k={ahead} />}
      {page.draftsWords && (
        <button type="button" className="bi-news" onClick={() => go({ k: "sow", id: page.drafts[0]?.id })}>
          {page.draftsWords} <b>Check them</b>
        </button>
      )}
      {heard && (
        <button type="button" className="bi-news" data-heard onClick={() => go({ k: "earned" })}>
          {heard.heard!.words} <b>Check them</b>
        </button>
      )}
      {page.told && (
        <button type="button" className="bi-news" data-told onClick={() => go({ k: "drafts" })}>
          {page.told.words} <b>Check them</b>
        </button>
      )}
      {page.uncounted && (
        <button type="button" className="bi-news" data-uncounted onClick={() => missing(page, page.uncounted!.deals[0].id, openDeal)}>
          {page.uncounted.words}
        </button>
      )}
      {numbers && <Numbers page={page} />}
      <div className={`bi-g${none ? " alone" : ""}`}>
        <div>
          {money && (
            <section className="bi-card bi-pd" aria-label="The next 12 months">
              <Legend page={page} />
              <BiChart page={page} add={add} onAdd={addDeal} onGoal={() => go({ k: "aim" })} nameGo={(r) => co(r.face)} sel={side?.k === "month" ? side.month : null} onMonth={(month) => open(side?.k === "month" && side.month === month ? null : { k: "month", month })} />
            </section>
          )}
          {none ? !numbers && <Nobody told={begun} /> : <Clients sel={client?.id} open={(id) => open({ k: "client", id })} />}
        </div>
        {!none && (
          <aside ref={panel} className="bi-card bi-pd bi-side" aria-label={client ? client.face.name : side?.k === "month" ? "One month" : "Your plan"}>
            {client ? <ClientSide key={client.id} x={client} close={() => open(null)} /> : side?.k === "month" ? <MonthSide month={side.month} close={() => open(null)} client={(id) => open({ k: "client", id })} deal={openDeal} /> : <PlanSide client={(id) => open({ k: "client", id })} />}
          </aside>
        )}
      </div>
      <HiddenLine />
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

/** A proposal that counts nowhere yet: the box for what it misses, its price or the month work starts. */
const missing = (page: MoneyPage, id: string, openDeal: (id: string, at?: "price" | "month") => void) => openDeal(id, page.source.deals.find((d) => d.id === id)?.cents ? "month" : "price");

/** "1 deal hidden", and the way back in, one at a time. */
export function HiddenLine() {
  const { page, act } = useMo();
  const [open, setOpen] = useState(false);
  const list = page.hidden;
  if (!list.length) return null;
  return (
    <p className="bi-foot">
      {list.length === 1 ? "1 deal hidden" : `${list.length} deals hidden`}.{" "}
      {list.length === 1 || !open ? (
        <button type="button" className="bi-lk" onClick={() => (list.length === 1 ? void act({ op: "hideDeal", deal: list[0].id, off: true }) : setOpen(true))}>
          Show
        </button>
      ) : (
        list.map((d) => (
          <button key={d.id} type="button" className="bi-lk bi-each" onClick={() => void act({ op: "hideDeal", deal: d.id, off: true })}>
            Show {d.face.short}
          </button>
        ))
      )}
    </p>
  );
}

export function Btn({ lime, tint, className, ...a }: { lime?: boolean; tint?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`bi-btn${lime ? " lime" : ""}${tint ? " tint" : ""}${className ? ` ${className}` : ""}`} {...a} />;
}

/** "Remind me on May 1", then the day it is set for. On that day the line comes to their bell. */
function Remind({ day: by, aim }: { /** The day the marker says. */ day: string | null; aim: Aim | null }) {
  const { page } = useMo();
  const toast = useToast();
  // One that has not rung yet is shown whatever the headline says by now: it still rings.
  const waits = aim?.remind && !aim.rang ? aim.remind : null;
  if (!aim || (!waits && !by)) return null;
  const set = async (day: string | null) => {
    const no = await saveAim({ remind: day });
    if (no) toast(no, true);
    else if (day) toast(`Merlin reminds you on ${dayFull(day, page.today)}.`);
  };
  return waits ? (
    <p className="bi-remind">
      Reminder set for {dayFull(waits, page.today)}.{" "}
      <button type="button" className="bi-lk" onClick={() => void set(null)}>
        Turn off
      </button>
    </p>
  ) : (
    by && (
      <p className="bi-remind">
        <button type="button" className="bi-lk" onClick={() => void set(by)}>
          Remind me on {dayFull(by, page.today)}
        </button>
      </p>
    )
  );
}

/** `n` of a full bar, and what `plus` would add to it. All four stand on one scale, so they can be told against each other. */
const Bar = ({ n, of, c, plus = 0 }: { n: number; of: number; c: string; plus?: number }) => {
  const part = (v: number) => `${of > 0 ? Math.min(100, (v / of) * 100) : 0}%`;
  return (
    <div className="bi-bar" aria-hidden="true">
      <i style={{ width: part(n), background: c }} />
      {plus > 0 && <i style={{ width: part(plus), background: "#8fa9e6" }} />}
    </div>
  );
};
/** A number of the twelve months the chart shows, this one first (owner, Dec 31, 2026): Earned YTD says its time by itself. */
export const Ahead = ({ t }: { t: string }) => (
  <>
    {t} <i>next 12 months</i>
  </>
);
/** Committed, Best case, Gap to goal and Earned YTD (owner, Dec 29, 2026). */
function Numbers({ page }: { page: MoneyPage }) {
  const { go } = useMo();
  const n = aimNumbers(page);
  const { earned: e, gap } = n;
  const cell = (label: ReactNode, value: ReactNode, bar: ReactNode, notes: ReactNode, bad = false) => (
    <div className={bad ? "bad" : undefined}>
      <small>{label}</small>
      <b>{value}</b>
      {bar}
      <p>{notes}</p>
    </div>
  );
  const link = (t: string, on: () => void) => (
    <button type="button" className="bi-lk" onClick={on}>
      {t}
    </button>
  );
  const toEarned = () => go({ k: "earned" });
  // A new year starts at nothing: what the last one came to is beside it until spring.
  const last = e.last.cents > 0 && page.today.slice(5, 7) <= "03" ? `${usd(e.last.cents)}${e.last.least ? " or more" : ""} in ${e.year - 1}` : null;
  const need = e.need.length;
  return (
    <section className="bi-card bi-k four" aria-label="Your numbers">
      {cell(<Ahead t="Committed" />, usd(n.committed), <Bar n={n.committed} of={n.most} c="#0e6b4f" />, "Signed")}
      {cell(<Ahead t="Best case" />, usd(n.best), <Bar n={n.best - n.sign} of={n.most} c="#4fa583" plus={n.sign} />, n.sign ? <span className="sign">{usd(n.sign)} from proposals</span> : n.best ? "If everyone renews" : "No price yet")}
      {gap
        ? cell(
            <Ahead t="Gap to goal" />,
            usd(gap.cents),
            <Bar n={gap.cents} of={n.most} c="#b8432f" />,
            <>
              {gap.months === 0 ? (page.months.some(onlySigned) ? "No gap if they sign" : "You hit your goal every month") : gap.months === 1 ? "1 month short" : `${gap.months} months short`}
              <span>{link("Change goal", () => go({ k: "aim" }))}</span>
            </>,
            gap.cents > 0,
          )
        : cell(<Ahead t="Gap to goal" />, link("Set your goal", () => go({ k: "aim" })), <Bar n={0} of={1} c="#b8432f" />, null)}
      {cell(
        "Earned YTD",
        need && !e.cents ? link("Add start dates", toEarned) : `${usd(e.cents)}${need ? " or more" : ""}`,
        <Bar n={e.cents} of={n.most} c="#7f938b" />,
        need ? (
          <>
            {e.cents > 0 ? link(need === 1 ? "Add 1 start date" : `Add ${need} start dates`, toEarned) : need === 1 ? "For 1 client" : `For ${need} clients`}
            {last && <span>{last}</span>}
          </>
        ) : (
          <>
            {link("See by month", toEarned)}
            {last && <span>{last}</span>}
          </>
        ),
      )}
    </section>
  );
}

/* ---------- the table ---------- */

/** Before the first client: what the page will show, on made-up clients. Never beside a number of their own. */
function Nobody({ told }: { /** Say above it that it is an example. */ told: boolean }) {
  const { page } = useMo();
  const x = useMemo(() => examplePage(page.today), [page.today]);
  return (
    <section className="bi-card bi-pd" aria-label="An example of the next 12 months">
      <Legend page={x} title={told ? "An example of your next 12 months" : undefined} />
      <BiChart page={x} add={toAdd(x, 3)} />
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
  deal?: true;
  /** The client its website is saved on: one on the list, with pay or not yet. */
  named?: string;
}
/** "Add website", for a client or a deal with none: one tap, with the companies it may be. */
function RowSite({ f, client }: { f: Face; client?: string }) {
  const { act } = useMo();
  const app = useAppMaybe();
  const ui = useUi();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const i = f.company ? app?.byId.get(f.company) : undefined;
  if (f.site || f.name === LOCKED || i?.c.hidden || (!client && (!i || i.domain || i.c.cells.website?.s !== "empty"))) return null;
  if (!open)
    return (
      <button type="button" className="bi-lk bi-addsite" aria-label={`Add website, ${f.name}`} onClick={() => setOpen(true)}>
        Add website
      </button>
    );
  const save = async (site: string) => {
    if (client) return (await act({ op: "rename", client, site }, { quiet: true })).ok ? setOpen(false) : undefined;
    const a = await ui.act({ type: "fill", entity: "company", id: f.company!, field: "website", value: site }, { quiet: true, silentError: true });
    if (!a.ok) return a.message;
    toast("Website saved.");
    setOpen(false);
    void loadMoney(true);
  };
  return <SiteAsk name={f.name} autoFocus onSkip={() => setOpen(false)} onSave={save} />;
}
function Clients({ sel, open }: { sel?: string; open: (id: string) => void }) {
  const { page, go, press, openDeal } = useMo();
  const [all, setAll] = useState(false);
  const [past, setPast] = useState(false);
  const { today } = page;
  const ofClient = (c: ClientView): Line => ({
    id: c.id,
    client: c.id,
    named: c.id,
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
      deal: true,
      face: d.face,
      pays: d.cents ? `${d.amount}${d.once ? " once" : " a month"}` : null,
      stand: d.saidYes ? "Said yes" : "Proposal",
      hot: false,
      next: d.cents ? { label: "Write a check-in", go: () => openDeal(d.id, "followUp") } : { label: "Add a price", go: () => openDeal(d.id) },
      open: () => openDeal(d.id),
    }),
  );
  // A proposal that counts nowhere yet says what it needs.
  const blank = (page.uncounted?.deals ?? []).map((d): Line => {
    const x = page.source.deals.find((y) => y.id === d.id);
    const go = () => missing(page, d.id, openDeal);
    return { id: d.id, deal: true, face: d.face, pays: x?.cents ? `${usd(x.cents)}${x.once ? " once" : " a month"}` : null, stand: "Proposal", hot: true, next: { label: x?.cents ? ADD_START : ADD_PRICE, go }, open: () => openDeal(d.id) };
  });
  const need = page.needPay.map((s, i): Line => ({ id: `need:${s.id}`, ...(s.client ? { named: s.id } : {}), face: s.face, pays: null, stand: s.line ?? "No price yet", hot: false, next: { label: "Add price", go: () => go({ k: "pay", ids: [...page.needPay.slice(i), ...page.needPay.slice(0, i)].map((x) => x.id), n: 0 }) }, open: () => go({ k: "pay", ids: [s.id], n: 0 }) }));
  const rows = [...hot.map(ofClient), ...rest.filter((c) => c.type !== "Project").map(ofClient), ...deals, ...blank, ...rest.filter((c) => c.type === "Project").map(ofClient), ...need];
  const shown = all || rows.length <= SHOWS + 1 ? rows : rows.slice(0, SHOWS);
  const line = (r: Line) => (
    <tr key={r.id} className={sel && sel === r.client ? "on" : undefined} onClick={(e) => !(e.target as Element).closest("button, .site-ask") && r.open()}>
      <td>
        <CoName f={r.face} />
        <RowSite f={r.face} client={r.named} />
      </td>
      <td className="r">{typeof r.pays === "string" ? <PayCell pays={r.pays} /> : <span className="bi-mute">No price yet</span>}</td>
      <td>
        <button type="button" className={`bi-open${r.hot ? " w" : ""}`} data-client={r.client} data-deal={r.client || !r.deal ? undefined : r.id} aria-label={`${r.stand}. Open ${r.deal ? "the deal with " : ""}${r.face.name}`} onClick={r.open}>
          {r.stand}
        </button>
      </td>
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
              Earned monthly
            </th>
            <th scope="col">Status</th>
            <th scope="col">Next step</th>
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
  const co = useCo();
  const list = changesOf(page);
  const shares = sharesOf(page);
  const own = shares.length > SHARES + 1 ? shares.slice(0, SHARES) : shares;
  const rest = shares.slice(own.length).reduce((n, s) => n + s.pct, 0);
  const parts = [...own.map((s) => ({ id: s.id, t: opens(s.face.short), pct: s.pct, face: s.face as Face | null })), ...(rest ? [{ id: "", t: `${shares.length - own.length} more`, pct: rest, face: null }] : [])];
  const TONE = ["#0e6b4f", "#4fa583", "#8fc9b1", "#bfe0d1", "#d9e2de"];
  const waiting = page.moves.length + (page.more?.count ?? 0);
  return (
    <>
      <h2 tabIndex={-1}>{changesTitle(list.length)}</h2>
      <ul className="bi-risks">
        {list.map((c) => (
          <li key={c.key}>
            {co(c.face) ? <LogoGo f={c.face} s={30} go={co(c.face)!} /> : <Logo f={c.face} s={30} />}
            <div>
              {co(c.face) ? (
                <button type="button" className="n" data-co={c.face.company} onClick={co(c.face)!}>
                  {c.face.name}
                </button>
              ) : (
                <b className="n">{c.face.name}</b>
              )}
              <button type="button" className="bi-open" data-client={c.client} data-deal={c.client ? undefined : c.deal} aria-label={`${c.line}. Open ${c.client ? "" : "the deal with "}${c.face.name}`} onClick={() => (c.client ? client(c.client) : c.deal && openDeal(c.deal))}>
                <small>{c.line}</small>
              </button>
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
          See all {waiting} next steps
        </button>
      )}
      {parts.length > 1 && (
        <div className="bi-split">
          <b>Active clients</b>
          <div aria-hidden="true">
            {parts.map((s, i) => (
              <i key={s.id} style={{ flexGrow: s.pct, background: TONE[i] }} />
            ))}
          </div>
          <ul>
            {parts.map((s, i) => (
              <li key={s.id}>
                <i aria-hidden="true" style={{ background: TONE[i] }} />
                {s.id ? (
                  <button type="button" data-co={s.face && co(s.face) ? s.face.company : undefined} onClick={(s.face && co(s.face)) || (() => client(s.id))}>
                    {s.t} {s.pct}%
                  </button>
                ) : (
                  `${s.t} ${s.pct}%`
                )}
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
  const { page, go, press, act } = useMo();
  const [at, setAt] = useState<At | null>(null);
  const [site, setSite] = useState(false);
  const [changing, setChanging] = useState(false);
  const head = clientHead(x, page.today);
  const since = sinceOf(page.source.clients.find((c) => c.id === x.id));
  const live = x.terms.filter((t) => !t.past);
  const terms = live.length ? live : x.terms.slice(-1);
  const odd = x.over || x.leaving || x.paused || x.type === "Project";
  const co = useCo()(x.face);
  return (
    <>
      <div className="bi-id">
        {/* The client is open here already: its logo and name go on to its company's page. */}
        {co ? <LogoGo f={x.face} s={38} go={co} /> : <Logo f={x.face} s={38} />}
        <div>
          {co ? (
            <button type="button" className="bi-name" onClick={co}>
              {x.face.name}
            </button>
          ) : (
            <b>{x.face.name}</b>
          )}
          <small>{since ? `Client since ${since}` : x.type}</small>
        </div>
        {close && <Close close={close} />}
      </div>
      {!x.face.site &&
        (site ? (
          <div className="bi-site">
            <SiteAsk name={x.face.name} autoFocus onSkip={() => setSite(false)} onSave={(w) => act({ op: "rename", client: x.id, site: w }).then((a) => (a.ok ? setSite(false) : undefined))} />
          </div>
        ) : (
          <button type="button" className="bi-lk bi-site" onClick={() => setSite(true)}>
            Add website
          </button>
        ))}
      {head.tag && <span className="bi-tag">{head.tag}</span>}
      <h2 tabIndex={-1}>{head.title}</h2>
      {terms.map((t, i) => (
        <dl key={t.id} className="bi-kv">
          {terms.length > 1 && <p>Contract {i + 1}</p>}
          {t.rows.map((r) => (
            <div key={r.field}>
              <dt>{r.label}</dt>
              <dd>
                <b>{r.value}</b>
                <button type="button" className="bi-lk" aria-label={`Change ${r.label.toLowerCase()}, ${x.face.name}`} onClick={() => go({ k: "terms", id: x.id, term: t.id, at: r.field })}>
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
          <Btn onClick={() => setAt("ask")}>See your options</Btn>
        ) : (
          (
            [
              ["price", "New price"],
              ["renewed", "They renewed"],
              ["pause", "Paused"],
              ["leaving", "They're leaving"],
            ] as const
          ).map(([k, t]) => (
            <Btn key={k} onClick={() => setAt(k)}>
              {t}
            </Btn>
          ))
        )}
      </div>
      <button type="button" className="bi-lk bi-else" onClick={() => setAt("more")}>
        Add or remove a contract
      </button>
      <button type="button" className="bi-lk bi-else" aria-label={`Change company, ${x.face.name}`} onClick={() => setChanging(true)}>
        {CHANGE_COMPANY}
      </button>
      {changing && <ChangeSheet x={x} onClose={() => setChanging(false)} />}
      {at && <Changed x={x} at={at} onClose={() => setAt(null)} />}
    </>
  );
}

/** One month: who pays it and how sure that is, what it comes to, the goal, and what is short. */
function MonthSide({ month, close, client, deal }: { month: string; close?: () => void; client: (id: string) => void; deal: (id: string) => void }) {
  const { page } = useMo();
  const co = useCo();
  const see = (r: RowView) => (r.kind === "client" ? client(r.id) : deal(r.id));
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
        [c.forecast - signs, "stay", r.rolling ? ROW.rolling : ROW.ifRenews],
        [signs - (c.after ?? 0), "sign", "If they sign"],
        [c.after ?? 0, "after", "After the contract ends"],
        [c.once, "once", "One time"],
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
          <li key={id} onClick={(e) => !(e.target as Element).closest("button") && see(r)}>
            <i className={k} aria-hidden="true" />
            <span>
              {co(r.face) ? (
                <button type="button" className="n" data-co={r.face.company} onClick={co(r.face)!}>
                  {r.face.name}
                </button>
              ) : (
                <b>{r.face.name}</b>
              )}
              <small>{r.cells[i].optOut && k === "stay" ? r.cells[i].optOut : t}</small>
            </span>
            <button type="button" className="bi-open" data-client={r.kind === "client" ? r.id : undefined} data-deal={r.kind === "client" ? undefined : r.id} aria-label={`${usd(v)}. Open ${r.kind === "client" ? "" : "the deal with "}${r.face.name}`} onClick={() => see(r)}>
              {usd(v)}
            </button>
          </li>
        ))}
        {!rows.length && <li className="bi-mute">No active clients in {m.name} yet.</li>}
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
            <dt>Your goal</dt>
            <dd>
              <b>{usd(m.goal)}</b>
            </dd>
          </div>
        )}
        {m.goal !== null && (
          <div className={by ? "bad" : undefined}>
            <dt>{by ? "Gap to goal" : "Over your goal by"}</dt>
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
const goalLane = new Lane<{ cents: number | null }>("goal", "Your goal");
/** "What do you need to make a month?" and "How long does it take you to win a client?": saved as they are tapped. */
export function AimAsk() {
  const { page, act, go } = useMo();
  const { aim } = useAim();
  const toast = useToast();
  const { cents } = useOver(goalLane, page.goal as { cents: number | null });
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
  const save = async (amount: string, c?: number) => {
    const send = () => act({ op: "setGoal", amount, from: page.goal.steps[runs]?.from ?? month, steps: later.map((s) => ({ from: s.from, amount: asDollars(s.cents / 100) })) }, { quiet: true });
    // A round amount shows as picked at once (app/ui/instant.ts).
    const t = await goalLane.tap({ key: "goal", show: (x) => (c === undefined ? x : { ...x, cents: c }), save: () => send().then((r) => ({ ok: r.ok, message: r.say })) });
    if (t.overtaken) return;
    const a = { ok: t.ok, say: t.message };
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
      <section className="bi-card bi-pd" role="group" aria-label="How much do you want to make a month?">
        <h2>How much do you want to make a month?</h2>
        <div className="bi-opt">
          {ideas.map((c) => (
            <button key={c} type="button" aria-pressed={!other && cents === c} onClick={() => (setOther(false), setTyped(usd(c)), void save(usd(c), c))}>
              {usd(c)}
            </button>
          ))}
          <button type="button" aria-pressed={other} onClick={() => setOther(true)}>
            Other
          </button>
        </div>
        {other && (
          <div className="bi-own" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && !!typed.trim() && void save(typed)} onKeyDown={(e) => e.key === "Enter" && void save(typed)}>
            <Dollars label="Monthly goal" value={typed} onChange={(t) => ((wrong = false), setTyped(t), setSay(null))} placeholder="$20,000" error={say} />
          </div>
        )}
        {later.length > 0 && (
          <button type="button" className="bi-lk" onClick={() => go({ k: "goal" })}>
            Change later goals
          </button>
        )}
      </section>
      <section className="bi-card bi-pd" role="group" aria-label="How long does it take to win a client?">
        <h2>How long does it take to win a client?</h2>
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
  const { page, back, backTo, go, home, act, addDeal } = useMo();
  const { add } = useStart();
  return (
    <div className="bi-page">
      <Back to={backTo} onClick={back} />
      <header className="bi-hd">
        <h1 tabIndex={-1}>Set your monthly goal.</h1>
      </header>
      <AimAsk />
      <section className="bi-card bi-pd" aria-label="The next 12 months">
        <Legend page={page} />
        <BiChart page={page} add={add} onAdd={addDeal} />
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
