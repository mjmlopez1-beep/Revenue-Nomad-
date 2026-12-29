"use client";

/**
 * The short questions over a page, one sheet at a time: what was proposed, when work starts, whether they signed, a price, a
 * seat, a note, another stage, the old targets to clear, the ones already written to, and the rest of what can be done on a
 * deal. One sheet stays up while its question changes, so closing one never closes the next.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SMALL_MONTH, addsToBest, boardLine, dealCard, didWords, dollars, oldTargets, proposalTotal, signedWords, startMonths, toStart, uncountedOf } from "@/lib/pipeToday";
import { monthLong } from "@/lib/dealNext";
import { OPEN_STAGES, PIPELINE_LIMITS, STAGE_WORDS, cleanValue, isOpen, noteKey, pitchesFor, startNow, typedPrice, type PipelineRec, type Stage } from "@/lib/pipeline";
import { useToast } from "../../../../../ui/shared";
import { benchHint } from "../../../../pipeline/AddDeal";
import { paperSoon, proposalsSoon } from "../../../../pipeline/model";
import { openWay } from "../../../../network/useWays";
import { openContract } from "../../../../contracts/open";
import { SharePodButton } from "../../../../pods/SharePod";
import { proposalFor } from "../../../../WriteProposal";
import { dropDrafts } from "./drafts";
import { Dock } from "./keyboard";
import { Big, Bottom, Choices, DollarsIn, Say, Seg, TickRow, WordsIn, useMore } from "./kit";
import { Mark, mySeat, nameOf, titleIn, useHost, useTitle, type Host, type Sh } from "./host";
import { useForm } from "./Ask";

interface Shown {
  lab?: ReactNode;
  title: string;
  body: ReactNode;
}

/** The sheet that is up. `Bottom` stays mounted while the question in it changes. */
export function SheetHost({ s }: { s: Sh }) {
  const h = useHost();
  const v = sheetOf(s, h);
  // What it was about is gone (a note deleted here or on another device): closed for good, so an Undo never opens it again.
  const nothing = !v;
  useEffect(() => {
    if (nothing) h.sheet(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nothing]);
  if (!v) return null;
  return (
    <Bottom lab={v.lab} title={v.title} back={false} onClose={() => h.sheet(null)}>
      <div key={`${s.k}:${"id" in s ? s.id : ""}:${s.k === "note" ? (s.call ?? s.note) : ""}`}>{v.body}</div>
    </Bottom>
  );
}

function sheetOf(s: Sh, h: Host): Shown | null {
  if (s.k === "clear") return { title: "Clear these old targets?", body: <Clear /> };
  if (s.k === "wrote") return { title: "Which ones did you write to?", body: <Wrote /> };
  if (s.k === "uncounted") return { title: uncountedOf(h.deals, h.x.today)?.recs.length ? "Which proposal do you want to finish?" : "Every proposal has a price.", body: <Uncounted /> };
  const r = h.deal(s.id);
  if (!r) return null;
  const at = nameOf(r);
  switch (s.k) {
    case "terms":
      return { title: `What did you propose to ${at}?`, body: <Terms r={r} list={!!s.list} /> };
    case "signed":
      return { lab: "They signed", title: `When does work start at ${at}?`, body: <Signed r={r} /> };
    case "month":
      return { title: `When does work start at ${at} now?`, body: <Month r={r} /> };
    case "value":
      return { title: `What do you ask ${at} for?`, body: <Price r={r} /> };
    case "seat":
      return { title: "Which seat are you pitching?", body: <Seat r={r} /> };
    case "note": {
      const n = s.note === null ? null : r.notes.find((x) => noteKey(x) === s.note);
      const call = s.call ? r.calls?.find((v) => v.id === s.call) : undefined;
      // Gone meanwhile, on another device.
      if ((s.note !== null && !n) || (s.call && !call)) return null;
      return { lab: call ? `Call, ${dayLong(call.day ?? h.x.day(call.at))}` : n ? dayLong(h.x.day(n.at)) : titleIn(h.x, r), title: n || call ? "Change your note." : "Add a note.", body: <Note r={r} note={s.note} call={s.call} text={(call ? call.text : n?.text) ?? ""} /> };
    }
    case "stage":
      return { title: `Where does ${at} stand?`, body: <StageBody r={r} /> };
    case "yes":
      return { lab: "They said yes", title: `Did ${at} sign?`, body: <Yes r={r} /> };
    case "more":
      return { title: `What do you want to do with ${at}?`, body: <MoreBody r={r} /> };
    case "remove":
      return { title: `Remove the deal with ${at}?`, body: <Remove r={r} /> };
  }
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayLong = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;

/* ---------- what was proposed ---------- */

/** The price ("9000", "$9,000", "9k") and whether it is paid each month or once. */
function Money({ amount, set, once, setOnce, label }: { amount: string; set: (v: string) => void; once: boolean; setOnce: (v: boolean) => void; label: string }) {
  return (
    <div className="pn-two">
      <DollarsIn label={label} value={amount} set={set} />
      <Seg
        label="Paid each month, or once"
        items={[
          { k: "month", t: "A month" },
          { k: "once", t: "Once" },
        ]}
        on={once ? "once" : "month"}
        set={(k) => setOnce(k === "once")}
      />
    </div>
  );
}
const typed = (n: number | null | undefined) => (n ? Math.round(n).toLocaleString("en-US") : "");
/** The dollars in what was typed, for the total. "Per month" and "once" are the buttons' to say. */
const amountIn = (v: string, once: boolean): number | null => {
  const c = cleanValue(typedPrice(v, once));
  return "value" in c ? (c.value?.amount ?? null) : null;
};

/** The month work starts: three as buttons, the rest behind "Other". */
function Months({ on, set, signed, today }: { on: string | null; set: (m: string) => void; signed?: boolean; today: string }) {
  const { near, other } = startMonths(today, signed);
  const far = !!on && !near.some((m) => m.k === on);
  const [open, setOpen] = useState(far);
  return (
    <>
      <Choices label="The month work starts" cols={4} items={[...near, { k: "other", t: "Other" }]} on={open ? "other" : on} set={(k) => (k === "other" ? setOpen(true) : (setOpen(false), set(k)))} />
      {open && (
        <select className="pn-in" aria-label="Another month" value={far ? on! : ""} onChange={(e) => e.target.value && set(e.target.value)}>
          <option value="">Pick a month</option>
          {/* A month of its own that is past the list (a start typed long ago) stays pickable. */}
          {far && !other.some((m) => m.k === on) && <option value={on!}>{monthLong(on!)}</option>}
          {other.map((m) => (
            <option key={m.k} value={m.k}>
              {m.t}
            </option>
          ))}
        </select>
      )}
    </>
  );
}

const LENGTHS = [
  { k: 3, t: "3 months" },
  { k: 6, t: "6 months" },
  { k: 12, t: "12 months" },
  { k: 0, t: "Ongoing" },
];
/** The price a deal has, as the server compares it with what a form showed. */
const priceKept = (r: PipelineRec): [number | null, number | null] => [r.value ?? null, r.once ?? null];
/**
 * A price under $100 a month is nearly always thousands typed short ("9" for 9,000): asked once, right where the button was.
 * `pass(price)`: true when it may be saved. Else the question is up, and `ask` is what stands in the button's place.
 */
function useSmall(go: () => void) {
  const [asked, setAsked] = useState<number | null>(null);
  const [fine, setFine] = useState<number | null>(null);
  return {
    pass: (price: number | null, once: boolean) => {
      if (once || price === null || price >= SMALL_MONTH || price === fine) return true;
      setAsked(price);
      return false;
    },
    /** Null while nothing is asked, or the price was changed since. */
    ask: (price: number | null, once: boolean) =>
      asked === null || once || price !== asked || fine === asked ? null : (
        <div className="pn-smallask" role="group" aria-label={`Is that ${dollars(asked)} a month?`}>
          <Say>Is that {dollars(asked)} a month?</Say>
          <div className="pn-pair">
            <Big onClick={() => (setFine(asked), go())}>Yes, {dollars(asked)}</Big>
            <Big soft onClick={(e) => (setAsked(null), e.currentTarget.closest(".pn-bottom")?.querySelector<HTMLInputElement>(".pn-money input")?.focus())}>
              No, change it
            </Big>
          </div>
        </div>
      ),
  };
}
function Terms({ r, list }: { r: PipelineRec; list: boolean }) {
  const { today } = useHost().x;
  /** Nothing is missing yet: this changes what was saved, and there is nothing to skip. */
  const full = !!(r.once ?? r.value) && !!r.start;
  const price0 = priceKept(r);
  const { h, v, put, was, err, busy, run, lacks } = useForm<{ amount: string; once: boolean; start: string | null; months: number | null }>(
    `${r.id}:terms`,
    // A deal with a start month and no length runs on; one with neither has not been asked.
    { amount: typed(r.once ?? r.value), once: !!r.once, start: startNow(r, today)?.start ?? null, months: r.months ?? (r.start && !r.once ? 0 : null) },
    { base: { amount: price0, once: price0, start: r.start ?? null, months: r.months ?? null }, needs: (d) => [!d.amount.trim() && "Type the price first.", !d.start && "Pick the month work starts.", !d.once && d.months === null && "Pick how long it runs."] },
  );
  const { amount, once, start, months } = v;
  const price = amountIn(amount, once);
  // A price paid once adds up to itself, and is not in the twelve months: nothing to say.
  const total = once ? null : h.money && months !== null ? addsToBest(price, months, start, today) : proposalTotal(price, months);
  const own = months && !LENGTHS.some((l) => l.k === months) ? [{ k: months, t: `${months} months` }] : [];
  /** The next one to finish: by itself when it is the last, else the list again. */
  const next = (): Sh | null => {
    const rest = (list && uncountedOf(h.deals.filter((d) => d.id !== r.id), today)?.recs) || [];
    return rest.length > 1 ? { k: "uncounted" } : rest.length ? { k: "terms", id: rest[0].id, list: true } : null;
  };
  const priced = "amount" in was || "once" in was;
  const save = async () => {
    if (lacks() || (priced && !small.pass(price, once))) return;
    // Only what is new goes, with what this form showed for it. A month that passed is new too: it shows as this one.
    const runs = "months" in was;
    const begins = "start" in was || start !== (r.start ?? null);
    if (!priced && !runs && !begins) return h.sheet(next());
    const a = {
      ...(priced ? { amount, per: once ? ("once" as const) : ("month" as const) } : {}),
      ...(begins ? { start: start! } : {}),
      ...(runs && !once ? { months: months || null } : {}),
      was: { ...(priced ? { price: (was.amount ?? was.once) as [number | null, number | null] } : {}), ...(begins ? { start: "start" in was ? (was.start as string | null) : (r.start ?? null) } : {}), ...(runs && !once ? { months: was.months as number | null } : {}) },
    };
    if (await run({ type: "pipeline.terms", id: r.id, ...a })) h.sheet(next());
  };
  const small = useSmall(() => void go.current());
  const go = useRef(save);
  go.current = save;
  const ask = small.ask(price, once);
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Money label={`What you ask ${nameOf(r)} for`} amount={amount} set={(x) => put({ amount: x })} once={once} setOnce={(x) => put({ once: x })} />
      <h2 className="pn-q">When does work start?</h2>
      <Months on={start} set={(m) => put({ start: m })} today={today} />
      {!once && (
        <>
          <h2 className="pn-q">For how long?</h2>
          <Choices label="How long it runs" cols={4} items={[...LENGTHS.slice(0, 3), ...own, LENGTHS[3]]} on={months} set={(k) => put({ months: k })} />
        </>
      )}
      {total !== null && (
        <p className="pn-sum">
          <span>{h.money ? "If they sign, next 12 months" : "Adds up to"}</span>
          <span>{dollars(total)}</span>
        </p>
      )}
      <Dock>
        {ask ?? (
          <>
            <Say>{err}</Say>
            <Big type="submit" busy={busy}>
              Save proposal
            </Big>
          </>
        )}
      </Dock>
      {!full && !ask && (
        <Big soft busy={busy} onClick={() => h.sheet(null)}>
          Skip for now
        </Big>
      )}
    </form>
  );
}

function Signed({ r }: { r: PipelineRec }) {
  const { today } = useHost().x;
  // Only a month the member chose, or kept, is there to start from: one that passed by itself is asked for.
  const now = startNow(r, today);
  const { h, v, put, err, busy, run, lacks } = useForm<{ start: string | null }>(`${r.id}:signed`, { start: now && !now.passed ? now.start : null }, { needs: (d) => [!d.start && "Pick the month work starts."] });
  const { start } = v;
  const line = signedWords(r, start, today);
  const save = async () => {
    if (lacks() || !start) return;
    if (!(await run({ type: "pipeline.signed", id: r.id, start }))) return;
    h.sheet(null);
    h.won(r.id);
  };
  return (
    <>
      <Months signed on={start} set={(m) => put({ start: m })} today={today} />
      {line && <p className="pn-line pn-signedline">{line}</p>}
      <Say>{err}</Say>
      <Big busy={busy} onClick={() => void save()}>
        Mark as won
      </Big>
    </>
  );
}

function Month({ r }: { r: PipelineRec }) {
  const { today } = useHost().x;
  const { h, v, put, was, err, busy, run, lacks } = useForm<{ start: string | null }>(`${r.id}:month`, { start: startNow(r, today)?.start ?? null }, { base: { start: r.start ?? null }, needs: (d) => [!d.start && "Pick the month work starts."] });
  const { start } = v;
  const save = async () => {
    if (lacks() || !start) return;
    if (start === r.start) return h.sheet(null);
    if (await run({ type: "pipeline.terms", id: r.id, start, was: { start: "start" in was ? (was.start as string | null) : (r.start ?? null) } })) h.sheet(null);
  };
  return (
    <>
      <Months on={start} set={(m) => put({ start: m })} today={today} />
      <Say>{err}</Say>
      <Big busy={busy} onClick={() => void save()}>
        Save month
      </Big>
    </>
  );
}

function Price({ r }: { r: PipelineRec }) {
  const price0 = priceKept(r);
  const { h, v, put, was, err, busy, run, lacks } = useForm(`${r.id}:price`, { amount: typed(r.once ?? r.value), once: !!r.once }, { base: { amount: price0, once: price0 }, needs: (d) => [!d.amount.trim() && "Type the price first."] });
  const { amount, once } = v;
  const price = amountIn(amount, once);
  const hint = benchHint(h.c.view.benchmarks, h.c.me.function ?? null, h.c.byId.get(r.company));
  const changed = "amount" in was || "once" in was;
  const save = async () => {
    if (lacks()) return;
    if (!changed) return h.sheet(null);
    if (!small.pass(price, once)) return;
    if (await run({ type: "pipeline.terms", id: r.id, amount, per: once ? "once" : "month", was: { price: (was.amount ?? was.once) as [number | null, number | null] } })) h.sheet(null);
  };
  const small = useSmall(() => void go.current());
  const go = useRef(save);
  go.current = save;
  const ask = small.ask(price, once);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Money label={`What you ask ${nameOf(r)} for`} amount={amount} set={(x) => put({ amount: x })} once={once} setOnce={(x) => put({ once: x })} />
      {hint && <p className="pn-hint">{hint}</p>}
      <button type="button" className="pn-link" onClick={() => h.c.openPage("rates")}>
        See what to charge
      </button>
      <Dock>
        {ask ?? (
          <>
            <Say>{err}</Say>
            <Big type="submit" busy={busy}>
              Save price
            </Big>
          </>
        )}
      </Dock>
      {(r.value || r.once) && !ask && (
        <Big soft busy={busy} onClick={() => void run({ type: "pipeline.terms", id: r.id, amount: null, was: { price: price0 } }).then((ok) => ok && h.sheet(null))}>
          Take off the price
        </Big>
      )}
    </form>
  );
}

function Seat({ r }: { r: PipelineRec }) {
  const host = useHost();
  const list = pitchesFor(host.c.me.function);
  const had = r.pitch ?? mySeat(host) ?? "";
  const { h, v, put, err, busy, run, lacks } = useForm<{ on: string | null; own: string }>(`${r.id}:seat`, list.includes(had) ? { on: had, own: "" } : { on: null, own: had }, { needs: (d) => [!(d.on ?? d.own.trim()) && "Pick a seat, or type yours."] });
  const [was] = useState(r.pitch ?? null);
  const pitch = v.on ?? v.own.trim();
  const save = async () => {
    if (lacks()) return;
    if (pitch === r.pitch) return h.sheet(null);
    if (await run({ type: "pipeline.value", id: r.id, pitch, was: { pitch: was } } as never)) h.sheet(null);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Choices label="The seat you pitch" items={list.map((k) => ({ k, t: k }))} on={v.on} set={(k) => put({ on: k, own: "" })} />
      <input className="pn-in" aria-label="Another seat" value={v.own} maxLength={60} placeholder="Or type your seat" onChange={(e) => put({ own: e.target.value, on: null })} />
      <Dock>
        <Say>{err}</Say>
        <Big type="submit" busy={busy}>
          Save seat
        </Big>
      </Dock>
    </form>
  );
}

/** A note of the member's own, or the words kept with a call: those can be cleared, and the call stays. */
function Note({ r, note, call, text: had }: { r: PipelineRec; note: string | null; call?: string; text: string }) {
  const { h, v, put, was, tap, err, busy, run, lacks } = useForm(`${r.id}:note:${call ?? note ?? "new"}`, { text: had }, { needs: (d) => [!d.text.trim() && "Write a note first."] });
  const { text } = v;
  const kept = !!call || note !== null;
  const set = (words: string | null) => {
    const seen = { text: words, was: "text" in was ? (was.text as string) : had };
    return run(call ? { type: "pipeline.callSet", id: r.id, call, ...seen } : { type: "pipeline.noteSet", id: r.id, note: note!, ...seen });
  };
  const save = async () => {
    if (lacks()) return;
    if (kept && text.trim() === had.trim()) return h.sheet(null);
    if (await (kept ? set(text) : run({ type: "pipeline.note", id: r.id, text, tap }))) h.sheet(null);
  };
  return (
    <>
      <WordsIn focus label="Your note" placeholder="What to remember, seen only by you" value={text} max={PIPELINE_LIMITS.noteChars} set={(t) => put({ text: t })} />
      <Dock>
        <Say>{err}</Say>
        <div className="pn-pair">
          <Big busy={busy} onClick={() => void save()}>
            Save note
          </Big>
          {kept && (
            <Big soft busy={busy} onClick={() => void set(null).then((ok) => ok && h.sheet(null))}>
              Delete note
            </Big>
          )}
        </div>
      </Dock>
    </>
  );
}

/* ---------- where it stands ---------- */

function StageBody({ r }: { r: PipelineRec }) {
  const h = useHost();
  /** The stage just tapped, while it is being saved: it is the one that is on, and the others wait. */
  const [to, setTo] = useState<Stage | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [from] = useState(r.stage);
  const move = async (k: Stage) => {
    if (to) return;
    if (k === r.stage) return h.sheet(null);
    if (k === "won") return h.sheet({ k: "signed", id: r.id });
    setTo(k);
    setErr(null);
    const done = k === "proposal" ? await h.propose(r, true) : await h.act({ type: "pipeline.move", id: r.id, stage: k as "sent", from }, { key: r.id, quiet: true });
    setTo(null);
    if (!done.ok) setErr(done.message);
    else if (k !== "proposal") h.sheet(null);
  };
  return (
    <>
      <Choices label="The deal's stage" items={[...OPEN_STAGES, "won" as Stage].map((k) => ({ k, t: k === "won" ? "They signed" : STAGE_WORDS[k] }))} on={to ?? r.stage} busy={!!to} set={(k) => void move(k)} />
      <Say>{err}</Say>
      {/* A won deal is a client: it ends with its work, never as a lost deal. */}
      {r.stage !== "won" && (
        <div className="pn-pair">
          <Big soft busy={!!to} onClick={() => (h.sheet(null), h.go({ k: "hold", id: r.id }))}>
            Put on hold
          </Big>
          <Big soft busy={!!to} onClick={() => (h.sheet(null), h.go({ k: "lose", id: r.id }))}>
            Deal is lost
          </Big>
        </div>
      )}
    </>
  );
}

function Yes({ r }: { r: PipelineRec }) {
  const h = useHost();
  const missing = !(r.value || r.once) || !r.start;
  return (
    <>
      <Big onClick={() => h.sheet({ k: "signed", id: r.id })}>They signed</Big>
      <Big soft onClick={() => h.sheet(missing ? { k: "terms", id: r.id } : null)}>
        Not yet
      </Big>
    </>
  );
}

/* ---------- lists to tick ---------- */

function Clear() {
  const { h, v, put, err, busy, run } = useForm<{ off: string[] }>("list:clear", { off: [] });
  const title = useTitle();
  // The list as it was when the sheet opened: a refresh never ticks another one.
  const [list] = useState(() => oldTargets(h.deals, h.x));
  const { shown, left, more } = useMore(list, 8);
  const on = list.filter((r) => !v.off.includes(r.id));
  const tap = (id: string) => put({ off: v.off.includes(id) ? v.off.filter((x) => x !== id) : [...v.off, id] });
  return (
    <>
      <ul className="pn-ticks">
        {shown.map((r) => (
          <TickRow key={r.id} mark={<Mark r={r} />} name={title(r)} line={boardLine(r, h.x).text} on={!v.off.includes(r.id)} onTap={() => tap(r.id)} />
        ))}
      </ul>
      {left > 0 && (
        <button type="button" className="pn-link pn-seemore" onClick={more}>
          See {left} more
        </button>
      )}
      <Say>{err}</Say>
      <Big busy={busy} onClick={() => (on.length ? void run({ type: "pipeline.clear", ids: on.map((r) => r.id) }).then((ok) => ok && h.sheet(null)) : h.sheet(null))}>
        {on.length ? `Clear ${on.length === 1 ? "1 target" : `${on.length.toLocaleString("en-US")} targets`}` : "Keep them all"}
      </Big>
      <p className="pn-foot">Cleared targets wait in Closed.</p>
    </>
  );
}

function Wrote() {
  const { h, v, put, err, busy, run } = useForm<{ on: string[] }>("list:wrote", { on: [] });
  const title = useTitle();
  const [list] = useState(() => toStart(h.deals, h.x));
  const { shown, left, more } = useMore(list, 8);
  const on = v.on.filter((id) => list.some((r) => r.id === id));
  const tap = (id: string) => put({ on: on.includes(id) ? on.filter((x) => x !== id) : [...on, id] });
  return (
    <>
      <ul className="pn-ticks">
        {shown.map((r) => (
          <TickRow key={r.id} mark={<Mark r={r} />} name={title(r)} line={boardLine(r, h.x).text} on={on.includes(r.id)} onTap={() => tap(r.id)} />
        ))}
      </ul>
      {left > 0 && (
        <button type="button" className="pn-link pn-seemore" onClick={more}>
          See {left} more
        </button>
      )}
      <Say>{err}</Say>
      <Big busy={busy} soft={!on.length} onClick={() => (on.length ? void run({ type: "pipeline.wrote", ids: on }).then((ok) => ok && h.sheet(null)) : h.sheet(null))}>
        {on.length ? `Move ${on.length} to Sent` : "None of them"}
      </Big>
    </>
  );
}

function Uncounted() {
  const h = useHost();
  const title = useTitle();
  const un = uncountedOf(h.deals, h.x.today);
  if (!un) return <Big onClick={() => h.sheet(null)}>Done</Big>;
  return (
    <ul className="pn-ticks">
      {un.recs.map((r) => (
        <li key={r.id}>
          <button type="button" className="pn-tick" onClick={() => h.sheet({ k: "terms", id: r.id, list: true })}>
            <Mark r={r} />
            <span className="pn-row-t">
              <b>{title(r)}</b>
            </span>
            <span className="pn-link">{r.value || r.once ? "Add start month" : "Add a price"}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ---------- the rest of what can be done ---------- */

function MoreBody({ r }: { r: PipelineRec }) {
  const h = useHost();
  const toast = useToast();
  const { c } = h;
  const open = isOpen(r.stage);
  const live = open || r.stage === "quiet";
  // What the page itself has a button for is not said again here.
  const there = new Set(dealCard(r, h.x).taps.map((t) => t.go));
  const did = didWords(r, h.x);
  // A tap that opens a sheet of another page waits for this one to be gone (Pipe2 `later`).
  const go = (f: () => void) => () => (h.sheet(null), f());
  const rows: ([string, () => void] | null | false)[] = [
    r.stage === "sent" && !there.has("replied") && ["They replied", go(() => h.tap("replied", r))],
    did && [did.t, go(() => h.did(did.go, r))],
    live && !there.has("signed") && ["They signed", () => h.sheet({ k: "signed", id: r.id })],
    r.stage !== "won" && r.stage !== "lost" && !there.has("lose") && ["Deal is lost", go(() => h.go({ k: "lose", id: r.id }))],
    live && ["Put on hold", go(() => h.go({ k: "hold", id: r.id }))],
    live && !there.has("meet") && [r.meet ? "Change the call" : "Set a call", go(() => h.go({ k: "meet", id: r.id }))],
    ["Move the deal", () => h.sheet({ k: "stage", id: r.id })],
    !!r.name && ["See who can introduce you", go(() => openWay(r.company))],
    !r.paper && live && (!proposalsSoon() ? ["Write a proposal", go(() => proposalFor(c, r.company))] : !paperSoon() && ["Send your contract", go(() => openContract(c))]),
    !!r.name && r.stage !== "won" && ["Refer the deal", go(() => h.pass(r.company))],
    ...r.fix.filter((f): f is keyof typeof FIXES => f in FIXES).map((f): [string, () => void] => [FIXES[f], go(() => void h.act({ type: "pipeline.correct", id: r.id }))]),
  ];
  return (
    <div className="pn-acts">
      {rows
        .filter((v): v is [string, () => void] => !!v)
        .map(([t, f]) => (
          <button key={t} type="button" onClick={f}>
            {t}
          </button>
        ))}
      {c.me.pods && open && <SharePodButton company={r.company} say={(t, bad) => toast(t, !!bad)} />}
      {r.stage !== "won" && (
        <button type="button" className="is-danger" onClick={() => h.sheet({ k: "remove", id: r.id })}>
          Remove the deal
        </button>
      )}
    </div>
  );
}
/** What Merlin saw and got wrong, taken back in one tap. */
const FIXES = { notReply: "They didn't reply", notMeeting: "That meeting isn't theirs", notWon: "Not won yet" } as const;

function Remove({ r }: { r: PipelineRec }) {
  const { h, err, busy, run } = useForm(`${r.id}:remove`, {});
  return (
    <>
      <p className="pn-line">Its notes, people and history go too.</p>
      <Say>{err}</Say>
      <Big danger busy={busy} onClick={() => void run({ type: "pipeline.remove", id: r.id }).then((ok) => ok && (dropDrafts(r.id), h.shut()))}>
        Remove the deal
      </Big>
      <Big soft busy={busy} onClick={() => h.sheet(null)}>
        Keep the deal
      </Big>
    </>
  );
}
