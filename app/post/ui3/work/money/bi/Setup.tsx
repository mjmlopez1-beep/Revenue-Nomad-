"use client";

/**
 * The first visit to Pipeline with Money on (RN_BI): an example year, who pays the member now, which deals could start paying,
 * and what they need a month. Everything is typed straight in the table and kept as each box is left, so the chart over it
 * fills in at once and "Skip" loses nothing. How far they got is kept too (lib/moneyAim.ts Aim.setup).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { aimHead, examplePage, startBy, type SetupStep } from "@/lib/moneyAim";
import { plusDays, plusMonths } from "@/lib/money";
import { START } from "@/lib/moneyWords";
import type { ClientView, Face, MoneyOp, MoneyPage, Suggestion, TermInput } from "@/lib/moneyTypes";
import { dollars as whole, priceOf } from "@/lib/pipeToday";
import { OPEN_STAGES, STAGE_WORDS, type PipelineRec } from "@/lib/pipeline";
import { useToast } from "../../../../../ui/shared";
import { tapDeal, usePipeline } from "../../../../pipelineStore";
import { useAppMaybe } from "../../../../shell/pages";
import { CoTile } from "../../CoTile";
import { useMo } from "../nav";
import { ClientField, Dollars, Logo, asDollars, dayShort, dollars, monthWords, nextMonths } from "../parts";
import { SOW_FILES, addFiles } from "../sowStore";
import { onList } from "../store";
import { BiChart, Legend } from "./Chart";
import { AimAsk, Btn, goalWrong, useStart } from "./Home";
import { saveAim, useAim } from "./aimStore";

/** What was typed for a client who has no pay yet: it is saved with their pay, and is still here after a look elsewhere. */
type Typed = { amount?: string; until?: string; notice?: string };
const typed = new Map<string, Typed>();
/** The rows keep the order they were first seen in, whatever is saved meanwhile. */
let order: string[] = [];
const keyOf = (f: Face) => f.company ?? f.name.toLowerCase();
const DEALS_SHOW = 8;

export function Setup() {
  const { page, home, toDeals } = useMo();
  const { aim } = useAim();
  const [step, setStep] = useState<SetupStep>(() => (aim?.setup && !aim.setup.done ? aim.setup.step : 0));
  const top = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const to = (n: SetupStep, done = false) => void saveAim({ setup: { step: n, ...(done ? { done: true as const } : {}) } }).then((no) => no && toast(no, true));
  // Seen: it does not open by itself again. Said once a visit: when that fails, the next visit says it.
  const seen = useRef(false);
  useEffect(() => {
    if (!aim || aim.setup || seen.current) return;
    seen.current = true;
    void saveAim({ setup: { step: 0 } });
  }, [aim]);
  const was = useRef(step);
  useEffect(() => {
    if (was.current === step) return;
    was.current = step;
    document.getElementById("tp-page")?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    top.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [step]);
  const go = (n: SetupStep) => (setStep(n), to(n));
  // Back where they were: the deals, or Money when it has something to show.
  const leave = () => (page.empty ? toDeals() : home());
  if (step === 0) return <div ref={top} className="bi-page bi-setup"><Example next={() => go(1)} leave={leave} /></div>; // prettier-ignore
  return (
    <div ref={top} className="bi-page bi-setup">
      <div className="bi-steps">
        <span aria-hidden="true">
          {[1, 2, 3].map((i) => (
            <i key={i} className={i <= step ? "on" : undefined} />
          ))}
        </span>
        <small>Step {step} of 3</small>
        <button type="button" className="bi-lk" onClick={leave}>
          Skip
        </button>
      </div>
      {step === 1 && <ClientsStep />}
      {step === 2 && <DealsStep />}
      {step === 3 && <GoalStep />}
      <div className="bi-end">
        {step > 1 && <Btn onClick={() => go((step - 1) as SetupStep)}>Back</Btn>}
        {step < 3 ? (
          <Btn lime onClick={() => go((step + 1) as SetupStep)}>
            Next
          </Btn>
        ) : (
          <Btn lime onClick={() => !goalWrong() && (to(3, true), home())}>
            See my plan
          </Btn>
        )}
      </div>
    </div>
  );
}

function Example({ next, leave }: { next: () => void; leave: () => void }) {
  const { page, wide } = useMo();
  const x = useMemo(() => examplePage(page.today), [page.today]);
  return (
    <>
      <span className="bi-tag calm">Example</span>
      <header className="bi-hd">
        <div>
          <h1 tabIndex={-1}>Know months ahead when your income will drop.</h1>
          <p>Merlin tells you the day to start looking for your next client.</p>
        </div>
        <div className="bi-act">
          <Btn onClick={leave}>Not now</Btn>
          <Btn lime onClick={next}>
            Set up mine
          </Btn>
        </div>
      </header>
      <section className="bi-card bi-pd" aria-label="An example of the next 12 months">
        <Legend page={x} />
        <BiChart page={x} h={wide ? 480 : 300} start={startBy(x, 3)} />
      </section>
    </>
  );
}

const Year = ({ page, h, goal = false, start }: { page: MoneyPage; h: number; goal?: boolean; start?: ReturnType<typeof startBy> }) => (
  <section className="bi-card bi-pd" aria-label="Your next 12 months">
    {page.sum.best + page.sum.once + page.sum.onceMaybe > 0 ? <Legend page={page} goal={goal} /> : <p className="bi-leg"><b>What you type shows here.</b></p>}
    <BiChart page={page} h={h} goal={goal} start={start} />
  </section>
);

/* ---------- a box in a table ---------- */

/** One of a few answers, in a box that looks like the others. Empty: what it asks for, on a dashed line. */
function Pick({ label, value, empty, items, set }: { label: string; value: string | undefined; empty: string; items: { k: string; t: string }[]; set: (k: string) => void }) {
  const on = items.find((x) => x.k === value);
  return (
    <span className={`bi-in${on ? "" : " no"}`}>
      <span aria-hidden="true">{on?.t ?? empty}</span>
      <select aria-label={label} value={value ?? ""} onChange={(e) => e.target.value && set(e.target.value)}>
        {!on && <option value="">{empty}</option>}
        {items.map((x) => (
          <option key={x.k} value={x.k}>
            {x.t}
          </option>
        ))}
      </select>
    </span>
  );
}
/** A price, saved when the box is left. Refused: the sentence shows under it, and what was typed stays. */
function Price({ label, value, save, empty }: { label: string; value: string; save: (t: string) => Promise<string | null> | void; empty: string }) {
  const [t, setT] = useState(value);
  const [say, setSay] = useState<string | null>(null);
  const saved = useRef(value);
  useEffect(() => {
    if (saved.current !== value) (saved.current = value), setT(value);
  }, [value]);
  const done = async () => {
    if (t === saved.current || !t.trim()) return;
    const had = saved.current;
    const n = dollars(t);
    saved.current = n === null ? t : asDollars(n);
    const no = await save(t);
    if (no) (saved.current = had), setSay(no);
  };
  return (
    <span className={`bi-price${t ? "" : " no"}`} onBlur={() => void done()} onKeyDown={(e) => e.key === "Enter" && void done()}>
      <Dollars label={label} value={t} onChange={(v) => (setT(v), setSay(null))} placeholder={empty} error={say} />
    </span>
  );
}

/* ---------- 1: who pays you now ---------- */

const MONTHLY = "monthly";
const NOTICE = [
  { k: "0", t: "None" },
  { k: "15", t: "15 days" },
  { k: "30", t: "30 days" },
  { k: "60", t: "60 days" },
  { k: "90", t: "90 days" },
  { k: "unsure", t: "Not sure" },
];
/** Month to month, or the end of any of the next 24 months. */
function untils(today: string, own?: string): { k: string; t: string }[] {
  const ends = nextMonths(today.slice(0, 7), 24).map((m) => plusDays(`${plusMonths(m, 1)}-01`, -1));
  const all = own && !ends.includes(own) ? [own, ...ends].sort() : ends;
  return [{ k: MONTHLY, t: "Month to month" }, ...all.map((d) => ({ k: d, t: `${dayShort(d)}, ${d.slice(0, 4)}` }))];
}

type Row = { key: string; face: Face; client?: ClientView; need?: Suggestion };
function ClientsStep() {
  const { page, wide, act, go } = useMo();
  const ways = page.start.ways;
  const rows: Row[] = [...page.clients.filter((c) => c.pay).map((c) => ({ key: keyOf(c.face), face: c.face, client: c })), ...page.needPay.map((s) => ({ key: keyOf(s.face), face: s.face, need: s }))];
  for (const r of rows) if (!order.includes(r.key)) order = [...order, r.key];
  rows.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return (
    <>
      <header className="bi-hd">
        <h1 tabIndex={-1}>Who pays you now?</h1>
      </header>
      <Year page={page} h={wide ? 216 : 200} />
      <section className="bi-card bi-tab bi-form" aria-label="Your clients">
        <table>
          <thead>
            <tr>
              <th scope="col">Client</th>
              <th scope="col">Pays you a month</th>
              <th scope="col">Signed until</th>
              <th scope="col">Notice to opt out</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <ClientRow key={r.key} r={r} />
            ))}
            <tr className="bi-addrow">
              <td colSpan={5}>
                <ClientField
                  value={null}
                  label="Add a client"
                  placeholder="Client name or website"
                  onChange={(v) => {
                    if (!v) return;
                    const op: MoneyOp = { op: "addClients", clients: [{ name: v.name, ...(v.website ? { site: v.website } : {}), ...(v.id ? { company: v.id } : {}) }] };
                    // Named already: its row is there, and nothing is added twice.
                    void act(op, { quiet: !onList(op) });
                  }}
                />
              </td>
            </tr>
          </tbody>
        </table>
      </section>
      {(ways.sow || ways.app) && (
        <div className="bi-act left">
          {ways.sow && (
            <label className="bi-btn">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
              </svg>
              Upload SOWs
              <input type="file" className="mo-file" aria-label="Upload SOWs" accept={SOW_FILES} multiple onChange={(e) => (addFiles([...(e.target.files ?? [])]), (e.target.value = ""), go({ k: "sow" }))} />
            </label>
          )}
          {ways.app && (
            <Btn onClick={() => go({ k: "ask" })}>
              <img src="/brands/claude.png" alt="" />
              <img src="/brands/chatgpt.png" alt="" />
              {START.app.title}
            </Btn>
          )}
        </div>
      )}
    </>
  );
}
function ClientRow({ r }: { r: Row }) {
  const { page, act, go } = useMo();
  const [, again] = useState(0);
  const { client: c, need: s, face } = r;
  const live = c?.terms.filter((t) => !t.past) ?? [];
  const t = live[0];
  // One agreement by the month is typed right here. Anything else (by the hour, a project, two at once, a price that changes) has its own page.
  const plain = !c || (live.length === 1 && t.value.kind === "retainer" && (t.value.every ?? 1) === 1 && !t.value.steps?.length);
  const mine = typed.get(r.key) ?? {};
  const has = c && plain ? { amount: asDollars(Number(t.value.amount)), until: t.value.until ? String(t.value.until) : MONTHLY, notice: t.value.notice === undefined || t.value.notice === null ? undefined : String(t.value.notice) } : null;
  const now: Typed = has ?? { amount: mine.amount ?? (s?.term?.amount !== undefined ? asDollars(dollars(String(s.term.amount))) : undefined), until: mine.until ?? (s?.term?.until ? String(s.term.until) : undefined), notice: mine.notice };
  const termOf = (x: Typed): TermInput => ({ ...(x.until ? { until: x.until === MONTHLY ? null : x.until } : {}), ...(x.notice !== undefined ? { notice: x.notice === "unsure" ? "unsure" : Number(x.notice) } : {}) });
  const save = async (x: Typed): Promise<string | null> => {
    if (c) {
      const a = await act({ op: "setTerm", client: c.id, term: t.id, set: { ...termOf(x), ...(x.amount ? { amount: x.amount } : {}) } }, { quiet: true });
      return a.ok ? null : a.say;
    }
    const next = { ...now, ...x };
    typed.set(r.key, next);
    again((n) => n + 1);
    // Without a price there is nothing to count yet: the rest waits here for it.
    if (!next.amount || !s) return null;
    const term: TermInput = { ...(s.term ?? {}), kind: "retainer", ...termOf(next), amount: next.amount };
    const a = await act(s.client ? { op: "setTerm", client: s.id, set: term } : { op: "addClient", suggestion: s.id, term }, { quiet: true });
    if (a.ok) typed.delete(r.key);
    return a.ok ? null : a.say;
  };
  const name = face.name;
  return (
    <tr>
      <td>
        <span className="bi-who">
          <Logo f={face} s={28} />
          <span>{name}</span>
        </span>
      </td>
      {plain ? (
        <>
          <td data-l="Pays you a month">
            <Price label={`What ${name} pays you a month`} value={now.amount ?? ""} empty="Add pay" save={(v) => save({ amount: v })} />
          </td>
          <td data-l="Signed until">
            <Pick label={`${name} is signed until`} value={now.until} empty="Pick a day" items={untils(page.today, now.until === MONTHLY ? undefined : now.until)} set={(k) => void save({ until: k })} />
          </td>
          <td data-l="Notice to opt out">
            <Pick label={`Notice ${name} gives to opt out`} value={now.notice} empty="Pick notice" items={now.notice && !NOTICE.some((n) => n.k === now.notice) ? [{ k: now.notice, t: `${now.notice} days` }, ...NOTICE] : NOTICE} set={(k) => void save({ notice: k })} />
          </td>
        </>
      ) : (
        <td colSpan={3}>
          {c.pays}{" "}
          <button type="button" className="bi-lk" aria-label={`Change ${name}`} onClick={() => go(live.length === 1 ? { k: "terms", id: c.id, term: t.id } : { k: "client", id: c.id })}>
            Change
          </button>
        </td>
      )}
      <td className="r">
        {s ? (
          <button type="button" className="bi-lk" aria-label={`Take ${name} off the list`} onClick={() => void act(s.client ? { op: "removeClient", client: s.id } : { op: "notClient", suggestion: s.id })}>
            Not a client
          </button>
        ) : (
          c &&
          plain && (
            <button type="button" className="bi-lk" aria-label={`More terms for ${name}`} onClick={() => go({ k: "terms", id: c.id, term: t.id })}>
              More terms
            </button>
          )
        )}
      </td>
    </tr>
  );
}

/* ---------- 2: which deals could start paying soon ---------- */

const LONG = [
  { k: "on", t: "Ongoing" },
  ...[1, 2, 3, 4, 6, 9, 12, 18, 24].map((n) => ({ k: String(n), t: n === 1 ? "1 month" : `${n} months` })),
];
function DealsStep() {
  const { page, wide, addDeal } = useMo();
  const { view } = usePipeline();
  const [all, setAll] = useState(false);
  const deals = [...(view?.entries ?? [])]
    .filter((r) => OPEN_STAGES.includes(r.stage) && r.stage !== "reach")
    .sort((a, b) => OPEN_STAGES.indexOf(b.stage) - OPEN_STAGES.indexOf(a.stage) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const shown = all || deals.length <= DEALS_SHOW + 1 ? deals : deals.slice(0, DEALS_SHOW);
  return (
    <>
      <header className="bi-hd">
        <h1 tabIndex={-1}>Which deals could start paying soon?</h1>
      </header>
      <Year page={page} h={wide ? 300 : 220} />
      {deals.length > 0 && (
        <section className="bi-card bi-tab bi-form" aria-label="Your deals">
          <table>
            <thead>
              <tr>
                <th scope="col">Deal</th>
                <th scope="col">Stage</th>
                <th scope="col">Pays you a month</th>
                <th scope="col">Starts</th>
                <th scope="col">For</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <DealRow key={r.id} r={r} today={page.today} />
              ))}
            </tbody>
          </table>
          {shown.length < deals.length && (
            <button type="button" className="bi-more" onClick={() => setAll(true)}>
              See {deals.length - shown.length} more
            </button>
          )}
        </section>
      )}
      <div className="bi-act left">
        <Btn onClick={addDeal}>+ Add a deal</Btn>
        <small>A deal counts once you send a proposal.</small>
      </div>
    </>
  );
}
export const Steps = ({ n }: { n: number }) => (
  <span className="bi-seg" aria-hidden="true">
    {OPEN_STAGES.map((k, i) => (
      <i key={k} className={i < n ? "on" : undefined} />
    ))}
  </span>
);
/** Deals the member said are ongoing: a deal keeps no length then, the same as one nobody was asked about. */
const ongoing = new Set<string>();
function DealRow({ r, today }: { r: PipelineRec; today: string }) {
  const toast = useToast();
  const app = useAppMaybe();
  const name = r.name ?? "A locked company";
  const set = async (x: { amount?: string; start?: string; months?: number | null }): Promise<string | null> => {
    const n = x.amount === undefined ? undefined : dollars(x.amount);
    if (n === null) return "Type a price, like $8,500.";
    const a = await tapDeal(toast, { type: "pipeline.terms", id: r.id, ...(n !== undefined ? { amount: n, per: "month" as const } : {}), ...(x.start ? { start: x.start } : {}), ...(x.months !== undefined ? { months: x.months } : {}) }, true);
    return a.ok ? null : a.message;
  };
  const say = (p: Promise<string | null>) => void p.then((no) => no && toast(no, true));
  const [, again] = useState(0);
  const long = async (k: string) => {
    const had = ongoing.has(r.id);
    if (k === "on") ongoing.add(r.id);
    else ongoing.delete(r.id);
    again((n) => n + 1);
    const no = await set({ months: k === "on" ? null : Number(k) });
    if (no) {
      if (had) ongoing.add(r.id);
      else ongoing.delete(r.id);
      again((n) => n + 1);
    }
    return no;
  };
  const months = nextMonths(today.slice(0, 7), 13);
  const starts = (r.start && !months.includes(r.start) ? [r.start, ...months] : months).map((m) => ({ k: m, t: monthWords(m, today) }));
  return (
    <tr>
      <td>
        <span className="bi-who">
          <CoTile i={app?.byId.get(r.company) ?? null} name={name} s={28} />
          <span>{name}</span>
        </span>
      </td>
      <td data-l="Stage">
        <Steps n={OPEN_STAGES.indexOf(r.stage) + 1} />
        {STAGE_WORDS[r.stage]}
      </td>
      {r.once ? (
        <td data-l="Pays you">{priceOf(r)}</td>
      ) : (
        <td data-l="Pays you a month">
          <Price label={`What ${name} would pay you a month`} value={r.value ? whole(r.value) : ""} empty="Add price" save={(v) => set({ amount: v })} />
        </td>
      )}
      <td data-l="Starts">
        <Pick label={`Work with ${name} starts`} value={r.start ?? undefined} empty="Pick a month" items={starts} set={(k) => say(set({ start: k }))} />
      </td>
      <td data-l="For">{!r.once && <Pick label={`How long ${name} would pay you`} value={r.months ? String(r.months) : ongoing.has(r.id) || (r.start && r.value) ? "on" : undefined} empty="How long" items={r.months && !LONG.some((l) => l.k === String(r.months)) ? [{ k: String(r.months), t: `${r.months} months` }, ...LONG] : LONG} set={(k) => say(long(k))} />}</td>
    </tr>
  );
}

/* ---------- 3: the goal ---------- */

function GoalStep(): ReactNode {
  const { page, wide } = useMo();
  const { start } = useStart();
  return (
    <>
      <header className="bi-hd">
        <h1 tabIndex={-1}>Set your goal.</h1>
        {(start.k === "by" || start.k === "now" || start.k === "ahead") && <span className="w-sr" role="status">{aimHead(start, page.today)}</span>}
      </header>
      <AimAsk />
      <Year page={page} h={wide ? 360 : 260} goal start={start} />
    </>
  );
}
