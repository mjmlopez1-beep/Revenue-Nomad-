"use client";

/**
 * One client, on the list or gone: their year, the days that matter, the next thing to do, and "Something changed", which asks
 * one question and keeps it with one save: they are leaving, they renewed, there is a new price, or the work is on pause. What
 * was said can be changed again the same way, on any day. A detail typed wrong is fixed in the same sheet, and that is also
 * where a client comes off the list.
 */
import { useEffect, useState, type ReactNode } from "react";
import { plusDays, plusMonths, sameDay } from "@/lib/money";
import { monthsIn } from "@/lib/moneyTyped";
import { paysThen, renewalOf } from "@/lib/moneyLook";
import type { ClientView, Face, MoneyOp, MoneyPage } from "@/lib/moneyTypes";
import { ASK, BUTTON, CLIENT, PICK, dayLong, own as whose, said } from "@/lib/moneyWords";
import { CHANGE_COMPANY, ChangeCompany, type NewCompany } from "../../../../ui/ChangeCompany";
import { useAppMaybe } from "../../../shell/pages";
import { usd } from "./chart";
import { ONCE, Strip, beside } from "./Months";
import { useMo } from "./nav";
import { B, Back, Card, Choices, DayRow, DayChoice, Dollars, Instead, Lab, Logo, Low, MonthBox, MonthCell, Num, Pair, dayShort, dollars, monthWords, nextMonths, useThere } from "./parts";
import { refusal, saying, whatIf } from "./store";

/** "Change company": the client goes to the right one, with their pay, dates and history. */
export function ChangeSheet({ x, onClose }: { x: Pick<ClientView, "id" | "face">; onClose: () => void }) {
  const { page, act, go } = useMo();
  const app = useAppMaybe();
  const same = (f: Face, to: NewCompany) => (!!to.company && f.company === to.company) || f.name.toLowerCase() === to.name.toLowerCase();
  return (
    <Low title={CHANGE_COMPANY} onClose={onClose}>
      <ChangeCompany
        was={x.face.name}
        known={app?.infos.filter((i) => !i.c.hidden && i.c.name).map((i) => ({ name: i.c.name, domain: i.domain }))}
        save={async (to) => {
          const a = await act({ op: "rename", client: x.id, ...to }, { own: true });
          if (!a.ok) return a.say;
          onClose();
          return null;
        }}
        twin={(to) => {
          const c = [...page.clients, ...page.past].find((v) => v.id !== x.id && same(v.face, to));
          return c ? () => (onClose(), go({ k: "client", id: c.id })) : null;
        }}
      />
    </Low>
  );
}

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
  staying: "M4 12.500l5 5L20 6.500",
  renewed: "M20 11a8 8 0 0 0-14.5-4L3 9.5M4 13a8 8 0 0 0 14.5 4L21 14.500M3 4.500v5h5M21 19.500v-5h-5",
  price: "M12 3v18M16.500 7.500C16 6 14.300 5 12 5 9.500 5 7.500 6.200 7.500 8.300c0 4.700 9.300 2.300 9.300 7.200 0 2.200-2.100 3.500-4.800 3.500-2.600 0-4.400-1.100-4.900-2.900",
  pause: "M9 5v14M15 5v14",
  on: "M8 5.500v13l10.500-6.500z",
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
/** What an answer does to the year, side by side: "Now" and after. Committed has a row only when it changes. */
function NowThen({ then, label, line }: { then: MoneyPage; label: string; line?: string }) {
  const { page } = useMo();
  return (
    <Card className="tight">
      <table className="mo-ba">
        <thead>
          <tr>
            <td />
            <th scope="col">Now</th>
            <th scope="col">{label}</th>
          </tr>
        </thead>
        <tbody>
          {(["committed", "best"] as const)
            .filter((k) => k === "best" || then.sum[k] !== page.sum[k])
            .map((k) => (
              <tr key={k}>
                <th scope="row">{k === "best" ? "Best case" : "Committed"}</th>
                <td>{usd(page.sum[k])}</td>
                <td>{usd(then.sum[k])}</td>
              </tr>
            ))}
        </tbody>
      </table>
      {line && <small className="mo-under">{line}</small>}
    </Card>
  );
}
/** The end of every question here: one save. Refused by the rules, it says why and stays open. */
function Save({ op, same, children, onDone }: { op: MoneyOp | null; /** It is on file like this already: closed, and nothing is sent. */ same?: boolean; children: ReactNode; onDone: () => void }) {
  const { act } = useMo();
  const [say, setSay] = useState<string | null>(null);
  // Answered differently: what was wrong with the last answer goes.
  useEffect(() => setSay(null), [JSON.stringify(op)]); // eslint-disable-line react-hooks/exhaustive-deps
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
          if (same) return onDone();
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

/**
 * "When is Norwood Dental's last day?" The days that are ready to tap, then any day at all, one long past too. Under them, what
 * that day does to the year: Best case, and Committed beside it when one of the days changes that as well. The one that is on
 * when it opens is the day on file, else the day it is if they tell the member today (the last of `lastDays`).
 */
function LeavingSheet({ x, onClose }: { x: ClientView; onClose: () => void }) {
  const { page } = useMo();
  const had = x.leaving?.day ?? null;
  const [day, setDay] = useState<string>(had ?? x.lastDays[x.lastDays.length - 1]?.day ?? page.today);
  const own = !x.lastDays.some((d) => d.day === day);
  const opOf = (d: string): MoneyOp => ({ op: "leaving", client: x.id, day: d });
  const year = whatIf(opOf(day));
  const then = year && (year.sum.best !== page.sum.best || year.sum.committed !== page.sum.committed) ? year : null;
  const sure = !!then && then.sum.committed !== page.sum.committed;
  return (
    <Low title={ASK.lastDay(x.face.name)} onClose={onClose}>
      <div className="mo-opts" role="group" aria-label={`${whose(x.face.name)} last day`}>
        {x.lastDays.map((d) => (
          <button key={d.day} type="button" className="mo-opt" data-last={d.day} aria-pressed={d.day === day} onClick={() => setDay(d.day)}>
            <span>
              {d.words}
              <small>{d.why}</small>
            </span>
          </button>
        ))}
        <DayRow label="Another last day" day={own ? day : null} on={own} onDay={setDay} near={page.today} />
      </div>
      {then && !sure && (
        <Card className="tight">
          <Pair label={ASK.bestNow} value={usd(page.sum.best)} />
          <Pair label={ASK.bestAfter} value={usd(then.sum.best)} />
        </Card>
      )}
      {then && sure && <NowThen then={then} label={ASK.bestAfter} />}
      <Save op={opOf(day)} same={day === had} onDone={onClose}>
        {ASK.saveLastDay}
      </Save>
    </Low>
  );
}

/** How often a price is paid, for the box it is typed in. */
const each = (every: number | null | undefined): string => (({ 3: "each quarter", 6: "every 6 months", 12: "each year" }) as Record<number, string>)[every ?? 1] ?? "each month";

/** "They renewed": for how long, and at what price. Both start as they are now. */
function RenewedSheet({ x, onClose }: { x: ClientView; onClose: () => void }) {
  const { page } = useMo();
  const [months, setMonths] = useState<number | null>(6);
  const [other, setOther] = useState("");
  const [on, setOn] = useState<string>("6");
  const c = page.source.clients.find((k) => k.id === x.id);
  // Of several agreements the one the server renews: its price is in the box.
  const live = x.terms.find((t) => t.id === x.renewsTerm) ?? x.terms.find((t) => !t.past) ?? x.terms[0];
  const was = Number(live?.value.amount ?? 0);
  const [amount, setAmount] = useState(was ? usd(was * 100) : "");
  // What is typed goes as it is: "1 year" is read by the code that keeps it, which also says when it can't be.
  const op: MoneyOp = { op: "renewed", client: x.id, months: on === "other" ? other : on === "none" ? null : months, ...(dollars(amount, live?.value.every ?? 1) !== was ? { amount } : {}) };
  // The first day goes with the length: a short term that would be over by now starts with their next month.
  const n = on === "other" ? monthsIn(other) : on === "none" ? null : months;
  const from = c ? renewalOf(c, page.today, n).from : x.renewsFrom.day;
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
      <Dollars q={live?.value.kind === "hourly" ? "An hour now costs" : `They pay ${each(live?.value.every)}`} value={amount} onChange={setAmount} />
      <After op={op} of="committed" label="With the renewal" before={<Pair label={ASK.nextTerm} value={n ? `${dayShort(from)} to ${dayShort(plusDays(sameDay(from, n), -1))}` : `${dayShort(from)} on`} />} />
      {x.renewsBeside && <p className="mo-line">{x.renewsBeside}</p>}
      <Save op={op} onDone={onClose}>
        Save renewal
      </Save>
    </Low>
  );
}

function PriceSheet({ x, onClose }: { x: ClientView; onClose: () => void }) {
  const { page } = useMo();
  const live = x.terms.find((t) => t.id === x.renewsTerm && !t.past) ?? x.terms.find((t) => !t.past) ?? x.terms[0];
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState(x.renewsFrom.day.slice(0, 7) > page.today.slice(0, 7) ? x.renewsFrom.day.slice(0, 7) : nextMonths(page.today, 2)[1]);
  const op: MoneyOp = { op: "newPrice", client: x.id, amount, from, ...(live ? { term: live.id } : {}) };
  return (
    <Low title={ASK.newPrice(x.face.name)} onClose={onClose}>
      <Dollars q={live?.value.kind === "hourly" ? "An hour" : each(live?.value.every).replace("e", "E")} value={amount} onChange={setAmount} placeholder={live?.value.amount ? usd(live.value.amount * 100) : "$8,500"} autoFocus />
      <MonthBox q={ASK.newPriceFrom} from={page.today.slice(0, 7)} near={page.today} value={from} onChange={setFrom} />
      <After op={op} label="At the new price" />
      <Save op={op} onDone={onClose}>
        Save new price
      </Save>
    </Low>
  );
}

/** Months off, from one month to another or to a day nobody knows yet. `was`: the pause on file, changed. */
function PauseSheet({ x, was, onClose }: { x: ClientView; was?: ClientView["paused"]; onClose: () => void }) {
  const { page } = useMo();
  const now = page.today.slice(0, 7);
  const [from, setFrom] = useState(was?.from ?? nextMonths(now, 2)[1]);
  /** The first month work is back on, once it is known. */
  const [back, setBack] = useState<string | null>(was?.to ? plusMonths(was.to, 1) : null);
  const [known, setKnown] = useState<"yes" | "no">(was?.to ? "yes" : "no");
  const on = back && back > from ? back : plusMonths(from, 1);
  const last = known === "yes" ? plusMonths(on, -1) : null;
  const op: MoneyOp = { op: "pause", client: x.id, from, to: last, ...(was ? { was: was.from } : {}) };
  const same = !!was && from === was.from && last === was.to;
  const then = same ? null : whatIf(op);
  return (
    <Low title={ASK.pause(x.face.name)} onClose={onClose}>
      <MonthBox q="First month off" from={was && was.from < now ? was.from : now} near={page.today} value={from} onChange={setFrom} />
      <Choices
        q={ASK.back}
        items={[
          { k: "yes" as const, label: "Pick a month" },
          { k: "no" as const, label: PICK.notKnown },
        ]}
        on={known}
        set={setKnown}
      />
      {known === "yes" && <MonthBox q="First month back" from={plusMonths(from, 1)} near={page.today} value={on} onChange={setBack} />}
      {then && <NowThen then={then} label="With the pause" line={last ? undefined : "Counts $0 until work is back on."} />}
      <Save op={op} same={same} onDone={onClose}>
        Save pause
      </Save>
    </Low>
  );
}

type Part = "ask" | "more" | "leaving" | "renewed" | "price" | "pause" | "paused" | "remove";
/** "What changed with Norwood Dental?" */
export function Changed({ x, at = "ask", onClose }: { x: ClientView; at?: Part; onClose: () => void }) {
  const { page, go, act, back } = useMo();
  const [part, setPart] = useState<Part>(at);
  const live = x.terms.filter((t) => !t.past);
  if (part === "leaving") return <LeavingSheet x={x} onClose={onClose} />;
  if (part === "renewed") return <RenewedSheet x={x} onClose={onClose} />;
  if (part === "price") return <PriceSheet x={x} onClose={onClose} />;
  if (part === "pause") return <PauseSheet x={x} onClose={onClose} />;
  if (part === "paused") return <PauseSheet x={x} was={x.paused} onClose={onClose} />;
  const without = part === "remove" ? whatIf({ op: "removeClient", client: x.id }) : null;
  const lost = without ? page.sum.best - without.sum.best : 0;
  if (part === "remove")
    return (
      <Low title={`Take ${said(x.face.name)} off your list?`} onClose={onClose}>
        {lost > 0 && <p className="mo-line">{usd(lost)} leaves Best case.</p>}
        <p className="mo-line">Their earned months go too.</p>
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
  type Tile = { k: Part; n: keyof typeof ICONS; t: string; go?: () => void };
  const say = (op: MoneyOp) => () => (onClose(), void act(op));
  const leave: Tile = { k: "leaving", n: "leaving", t: x.leaving || x.over ? "Change the last day" : "They are leaving" };
  const stay: Tile = { k: "ask", n: "staying", t: "They are staying", go: say({ op: "leaving", client: x.id, day: null }) };
  // Only projects so far: there is no pay to renew, so it is a new agreement.
  const once = x.terms.length > 0 && x.terms.every((t) => t.value.kind === "project");
  const renewed: Tile = { k: "renewed", n: "renewed", t: "They renewed", ...(once ? { go: () => (onClose(), go({ k: "terms", id: x.id, term: null })) } : {}) };
  // A pause can be changed like a last day, while it runs and after it ended. One that ended leaves room for another.
  const off = !!x.paused && !(x.paused.to && x.paused.to < page.today.slice(0, 7));
  const known = !off && page.source.clients.find((c) => c.id === x.id)?.pauses?.some((p) => p.back && p.from === x.paused?.from);
  const again: Tile[] = x.paused
    ? [
        { k: "paused", n: "pause", t: "Change the pause" },
        // Said already, there is nothing left to say.
        ...(known ? [] : [{ k: "ask" as const, n: "on" as const, t: "Work is back on", go: say({ op: "pause", client: x.id, from: null }) }]),
      ]
    : [];
  const price: Tile = { k: "price", n: "price", t: "New price" };
  const pause: Tile[] = off ? [] : [{ k: "pause", n: "pause", t: "On pause" }];
  // What was said last comes first, so it can be changed again. Someone who is gone has no price to change and no pause.
  const tiles: Tile[] = x.leaving
    ? [leave, stay, renewed, ...(x.over ? [] : [price, ...pause, ...again])]
    : x.over
      ? [renewed, leave]
      : off
        ? [...again, leave, renewed, price]
        : [leave, renewed, price, ...pause, ...again];
  // A finished agreement has details to fix too, also one that ran out beside smaller work that goes on.
  const ran = x.terms.filter((t) => t.past && t.id === x.renewsTerm);
  const fix = live.length || ran.length ? [...live, ...ran] : x.terms.slice(-1);
  const more: { t: string; go: () => void; off?: true }[] = [
    ...fix.map((t, i) => ({ t: fix.length > 1 ? `Fix agreement ${i + 1}` : "Fix a detail", go: () => (onClose(), go({ k: "terms", id: x.id, term: t.id })) })),
    { t: "Add another agreement", go: () => (onClose(), go({ k: "terms", id: x.id, term: null })) },
    { t: `Remove ${said(x.face.name)}`, go: () => setPart("remove"), off: true },
  ];
  if (part === "more")
    return (
      <Low key="more" title={ASK.changed(x.face.name)} onClose={onClose}>
        <ul className="mo-else">
          {more.map((m) => (
            <li key={m.t}>
              <button type="button" className={`mo-link${m.off ? " off" : ""}`} onClick={m.go}>
                {m.t}
              </button>
            </li>
          ))}
        </ul>
      </Low>
    );
  return (
    <Low title={ASK.changed(x.face.name)} onClose={onClose}>
      <div className="mo-tiles4">
        {tiles.map((t) => (
          <button key={t.t} type="button" data-changed={t.t} onClick={t.go ?? (() => setPart(t.k))}>
            <Ic n={t.n} />
            {t.t}
          </button>
        ))}
      </div>
      <button type="button" className="mo-link mo-more" onClick={() => setPart("more")}>
        Something else
      </button>
    </Low>
  );
}

/** New monthly terms that are out to them: in place of what they pay by then, or on top of it. Tapped the other way, it is taken back. */
function useOffers(id: string): ReactNode[] {
  const { page, act } = useMo();
  const c = page.source.clients.find((x) => x.id === id);
  if (!c) return [];
  return page.source.deals.flatMap((d) => {
    const pays = d.client === id && !d.once && !d.won && d.cents > 0 ? paysThen(c, { id: d.id, kind: "retainer", start: `${d.start}-01` }, page.today) : null;
    if (!pays) return [];
    return [
      <Card key={d.id}>
        <div data-offer={d.id}>
          <Lab quiet>{d.saidYes ? CLIENT.unsigned : "Proposal out"}</Lab>
          <h2 className="mo-h2" style={{ margin: "8px 0 12px" }}>
            {usd(d.cents)} a month
          </h2>
          <Instead words={CLIENT.replaces(pays)} extra={!!d.extra} set={(extra) => extra !== !!d.extra && act({ op: "dealExtra", deal: d.id, extra })} />
        </div>
      </Card>,
    ];
  });
}

/** An amount and its word never part at the end of a line: "$48,000 best case". */
const whole = (title: string) => title.replace(/(\$[\d,.]+) (best case|committed|once)/g, (_, n: string, word: string) => `${n}\u00a0${word.replace(" ", "\u00a0")}`);

export function ClientPage({ id, changed: open }: { id: string; changed?: boolean }) {
  const { page, wide, back, backTo, press, go } = useMo();
  const [changed, setChanged] = useState(!!open);
  const [changing, setChanging] = useState(false);
  const x = [...page.clients, ...page.past].find((c) => c.id === id);
  const row = page.rows.find((r) => r.id === id);
  useThere(!!x, back);
  const offers = useOffers(id);
  if (!x) return <Back to={backTo} onClick={back} />;
  const year = row ? (
    <Card className="chart">
      <Strip row={row} months={page.months} marks={row.marks} h={46} line={row.words} axis legend={beside(row) ? [ONCE] : []} />
    </Card>
  ) : null;
  // Their project is over and Money offers a retainer: so does their own page.
  const offer = !x.next && x.over && x.terms.length > 0 && x.terms[x.terms.length - 1].value.kind === "project";
  const facts = (
    <>
      {x.facts.length > 0 && (
        <Card>
          {x.facts.map((f) => (
            <Pair key={f.label} label={f.label} value={f.value} />
          ))}
        </Card>
      )}
      {/* On a computer they stand under the year. */}
      {!(wide && year) && offers}
      {x.next && (
        <B go full onClick={() => press({ id: "", client: x.id, deal: x.deal, face: x.face }, x.next!)}>
          {x.next.label}
        </B>
      )}
      {offer && (
        <B go full onClick={() => go({ k: "renewal", id: x.id, retainer: true })}>
          {BUTTON.retainer}
        </B>
      )}
      <B full onClick={() => setChanged(true)}>
        Something changed
      </B>
      <button type="button" className="mo-link" aria-label={`Change company, ${x.face.name}`} onClick={() => setChanging(true)}>
        {CHANGE_COMPANY}
      </button>
    </>
  );
  return (
    <div>
      <Back to={backTo} onClick={back} />
      <Who x={x} />
      <h1 className="mo-h1" tabIndex={-1}>
        {whole(x.title)}
      </h1>
      {wide && year ? (
        <div className="mo-two page">
          {offers.length > 0 ? (
            <div>
              {year}
              {offers}
            </div>
          ) : (
            year
          )}
          <div>{facts}</div>
        </div>
      ) : (
        <div className="mo-narrow">
          {year}
          {facts}
        </div>
      )}
      {changing && <ChangeSheet x={x} onClose={() => setChanging(false)} />}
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
  // A card about a day comes back the day before it at the latest: no choice is later than that, and that day is one of them.
  const card = [...page.moves, ...(page.more?.moves ?? [])].find((m) => m.id === move);
  const until = card?.until ?? null;
  const most = until && (plus(1) < until ? plusDays(until, -1) : until);
  const items = [
    { k: plus(1), label: "Tomorrow" },
    { k: monday, label: "Monday" },
    { k: plus(14), label: "In 2 weeks" },
    ...(most && most < plus(14) ? [{ k: most, label: dayLong(most, page.today) }] : []),
  ].filter((x, i, a) => (!most || x.k <= most) && a.findIndex((y) => y.k === x.k) === i);
  const [day, setDay] = useState<string | null>(items.some((x) => x.k === monday) ? monday : items[items.length - 1].k);
  const own = !!day && !items.some((x) => x.k === day);
  const op: MoneyOp | null = day ? { op: "later", move, day } : null;
  return (
    <Low title={`When should Merlin show ${card?.face ? said(card.face.name) : "these clients"} again?`} onClose={onClose}>
      <Choices label="When" items={items} on={day ?? undefined} set={setDay} cols={Math.min(items.length, 3) as 1 | 2 | 3} />
      <DayChoice label="Another day" alone day={own ? day : null} on={own ? "day" : null} onDay={setDay} near={page.today} empty="Pick a day" min={plus(1)} />
      {/* The day the card really comes back: never after the last day it is any use. */}
      {op && <p className="mo-line strong">{saying(op)}</p>}
      <Save op={op} onDone={onClose}>
        Save this day
      </Save>
    </Low>
  );
}

/** "When does work with Larkfield Energy start?" The month is the deal's own, so Pipeline keeps it. */
export function MonthSheet({ name, start, onClose, save }: { name: string; start: string; onClose: () => void; save: (month: string) => void }) {
  const { page } = useMo();
  const now = page.today.slice(0, 7);
  const near = nextMonths(start > now ? start : now, 4).filter((m) => m !== start).slice(0, 3);
  const [month, setMonth] = useState(near[0]);
  const own = !near.includes(month);
  return (
    <Low title={`When does ${said(name)} start?`} onClose={onClose}>
      <Choices label="Start month" items={near.map((m) => ({ k: m, label: monthWords(m, page.today) }))} on={month} set={setMonth} cols={3} />
      <MonthCell label="Another month" from={now} near={page.today} value={own ? month : null} onChange={setMonth} />
      <B go full onClick={() => (onClose(), save(month))}>
        Move to {monthWords(month, page.today)}
      </B>
    </Low>
  );
}
