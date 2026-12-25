"use client";

/**
 * The short questions over a page, one sheet at a time: what was proposed, when work starts, whether they signed, a price, a
 * seat, a note, another stage, the old targets to clear, the ones already written to, and the rest of what can be done on a
 * deal. One sheet stays up while its question changes, so closing one never closes the next.
 */
import { useState, type ReactNode } from "react";
import { addsToBest, boardLine, dollars, oldTargets, proposalTotal, startMonths, toStart, uncountedOf, dealCard } from "@/lib/pipeToday";
import { monthLong } from "@/lib/dealNext";
import { OPEN_STAGES, PIPELINE_LIMITS, STAGE_WORDS, cleanValue, isOpen, noteKey, pitchesFor, startNow, typedPrice, type PipelineRec, type Stage } from "@/lib/pipeline";
import { useToast } from "../../../../../ui/shared";
import { benchHint } from "../../../../pipeline/AddDeal";
import { paperSoon, proposalsSoon } from "../../../../pipeline/model";
import { openWay } from "../../../../network/useWays";
import { openContract } from "../../../../contracts/open";
import { SharePodButton } from "../../../../pods/SharePod";
import { proposalFor } from "../../../../WriteProposal";
import { openDealPaper } from "../../../dealPaper";
import { Big, Bottom, Choices, DollarsIn, Say, Seg, TickRow, useMore } from "./kit";
import { Mark, nameOf, titleOf, useHost, type Host, type Sh } from "./host";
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
  if (!v) return null;
  return (
    <Bottom lab={v.lab} title={v.title} back={false} onClose={() => h.sheet(null)}>
      <div key={`${s.k}:${"id" in s ? s.id : ""}`}>{v.body}</div>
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
      return { title: `What did you propose to ${at}?`, body: <Terms r={r} move={!!s.move} list={!!s.list} /> };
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
      if (s.note !== null && !n) return null;
      return { lab: n ? dayLong(h.x.day(n.at)) : at === "this company" ? "Locked company" : at, title: n ? "Change your note." : "Add a note.", body: <Note r={r} note={s.note} text={n?.text ?? ""} /> };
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
function Terms({ r, move, list }: { r: PipelineRec; move: boolean; list: boolean }) {
  const { today } = useHost().x;
  /** Nothing is missing yet: this changes what was saved, and there is nothing to skip. */
  const full = !move && !!(r.once ?? r.value) && !!r.start;
  const [amount, setAmount] = useState(typed(r.once ?? r.value));
  const [once, setOnce] = useState(!!r.once);
  const [start, setStart] = useState<string | null>(startNow(r, today)?.start ?? null);
  // A deal with a start month and no length runs on; one with neither has not been asked.
  const [months, setMonths] = useState<number | null>(r.months ?? (r.start && !r.once ? 0 : null));
  const has = !!amount.trim();
  const now = [amount, once, start, months];
  const [was] = useState(JSON.stringify(now));
  const { h, err, busy, run, lacks } = useForm(now, [!has && "Type the price first.", !start && "Pick the month work starts.", !once && months === null && "Pick how long it runs."]);
  const price = amountIn(amount, once);
  // A price paid once adds up to itself, and is not in Best case: nothing to say.
  const total = once ? null : h.money && months !== null ? addsToBest(price, months, start, today) : proposalTotal(price, months);
  const own = months && !LENGTHS.some((l) => l.k === months) ? [{ k: months, t: `${months} months` }] : [];
  /** The next one to finish: by itself when it is the last, else the list again. */
  const next = (): Sh | null => {
    const rest = (list && uncountedOf(h.deals.filter((d) => d.id !== r.id), today)?.recs) || [];
    return rest.length > 1 ? { k: "uncounted" } : rest.length ? { k: "terms", id: rest[0].id, list: true } : null;
  };
  const save = async (skip: boolean) => {
    if (!skip && lacks()) return;
    if (skip && !move && JSON.stringify(now) === was) return h.sheet(null);
    // "Skip for now" still keeps what was typed, and a price nobody can read never stands in its way.
    const said = { ...(skip ? price !== null && { amount, per: once ? "once" : "month" } : { amount, per: once ? "once" : "month" }), ...(start ? { start } : {}), ...(!once && months !== null ? { months: months || null } : {}) } as { amount?: string; per?: "once" | "month"; start?: string; months?: number | null };
    if (await run({ type: "pipeline.terms", id: r.id, ...said, ...(move ? { stage: "proposal" as const } : {}) })) h.sheet(skip ? null : next());
  };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save(false);
      }}
    >
      <Money label={`What you ask ${nameOf(r)} for`} amount={amount} set={setAmount} once={once} setOnce={setOnce} />
      <h2 className="pn-q">When does work start?</h2>
      <Months on={start} set={setStart} today={today} />
      {!once && (
        <>
          <h2 className="pn-q">For how long?</h2>
          <Choices label="How long it runs" cols={4} items={[...LENGTHS.slice(0, 3), ...own, LENGTHS[3]]} on={months} set={setMonths} />
        </>
      )}
      {total !== null && (
        <p className="pn-sum">
          <span>{h.money ? "Adds to Best case" : "Adds up to"}</span>
          <span>{dollars(total)}</span>
        </p>
      )}
      <Say>{err}</Say>
      <Big type="submit" busy={busy}>
        Save proposal
      </Big>
      {!full && (
        <Big soft busy={busy} onClick={() => void save(true)}>
          Skip for now
        </Big>
      )}
    </form>
  );
}

function Signed({ r }: { r: PipelineRec }) {
  const { today } = useHost().x;
  const [start, setStart] = useState<string | null>(startNow(r, today)?.start ?? today.slice(0, 7));
  const { h, err, busy, run, lacks } = useForm([start], [!start && "Pick the month work starts."]);
  const save = async () => {
    if (lacks() || !start) return;
    if (!(await run({ type: "pipeline.signed", id: r.id, start }))) return;
    h.sheet(null);
    h.won(r.id);
  };
  return (
    <>
      <Months signed on={start} set={setStart} today={today} />
      <Say>{err}</Say>
      <Big busy={busy} onClick={() => void save()}>
        Mark as won
      </Big>
    </>
  );
}

function Month({ r }: { r: PipelineRec }) {
  const { today } = useHost().x;
  const [start, setStart] = useState<string | null>(startNow(r, today)?.start ?? null);
  const { h, err, busy, run, lacks } = useForm([start], [!start && "Pick the month work starts."]);
  const save = async () => {
    if (lacks() || !start) return;
    if (await run({ type: "pipeline.terms", id: r.id, start })) h.sheet(null);
  };
  return (
    <>
      <Months on={start} set={setStart} today={today} />
      <Say>{err}</Say>
      <Big busy={busy} onClick={() => void save()}>
        Save month
      </Big>
    </>
  );
}

function Price({ r }: { r: PipelineRec }) {
  const [amount, setAmount] = useState(typed(r.once ?? r.value));
  const [once, setOnce] = useState(!!r.once);
  const { h, err, busy, run, lacks } = useForm([amount, once], [!amount.trim() && "Type the price first."]);
  const hint = benchHint(h.c.view.benchmarks, h.c.me.function ?? null, h.c.byId.get(r.company));
  const save = async (off = false) => {
    if (!off && lacks()) return;
    if (await run({ type: "pipeline.terms", id: r.id, amount: off ? null : amount, per: once ? "once" : "month" })) h.sheet(null);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Money label={`What you ask ${nameOf(r)} for`} amount={amount} set={setAmount} once={once} setOnce={setOnce} />
      {hint && <p className="pn-hint">{hint}</p>}
      <button type="button" className="pn-link" onClick={() => h.c.openPage("rates")}>
        See what to charge
      </button>
      <Say>{err}</Say>
      <Big type="submit" busy={busy}>
        Save price
      </Big>
      {(r.value || r.once) && (
        <Big soft busy={busy} onClick={() => void save(true)}>
          Take off the price
        </Big>
      )}
    </form>
  );
}

function Seat({ r }: { r: PipelineRec }) {
  const list = pitchesFor(useHost().c.me.function);
  const [own, setOwn] = useState(r.pitch && !list.includes(r.pitch) ? r.pitch : "");
  const [on, setOn] = useState<string | null>(r.pitch && list.includes(r.pitch) ? r.pitch : null);
  const pitch = on ?? own.trim();
  const { h, err, busy, run, lacks } = useForm([pitch], [!pitch && "Pick a seat, or type yours."]);
  const save = async () => {
    if (lacks()) return;
    if (await run({ type: "pipeline.value", id: r.id, pitch } as never)) h.sheet(null);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Choices label="The seat you pitch" items={list.map((k) => ({ k, t: k }))} on={on} set={(k) => (setOn(k), setOwn(""))} />
      <input className="pn-in" aria-label="Another seat" value={own} maxLength={60} placeholder="Or type your seat" onChange={(e) => (setOwn(e.target.value), setOn(null))} />
      <Say>{err}</Say>
      <Big type="submit" busy={busy}>
        Save seat
      </Big>
    </form>
  );
}

function Note({ r, note, text: had }: { r: PipelineRec; note: string | null; text: string }) {
  const [text, setText] = useState(had);
  const { h, err, busy, run, lacks } = useForm([text], [!text.trim() && "Write a note first."]);
  const save = async () => {
    if (lacks()) return;
    if (note !== null && text.trim() === had.trim()) return h.sheet(null);
    if (await run(note === null ? { type: "pipeline.note", id: r.id, text } : { type: "pipeline.noteSet", id: r.id, note, text })) h.sheet(null);
  };
  return (
    <>
      <textarea className="pn-in" data-autofocus aria-label="Your note" placeholder="What to remember. Only you see it." value={text} maxLength={PIPELINE_LIMITS.noteChars} onChange={(e) => setText(e.target.value)} />
      <Say>{err}</Say>
      <div className="pn-pair">
        <Big busy={busy} onClick={() => void save()}>
          Save note
        </Big>
        {note !== null && (
          <Big soft busy={busy} onClick={() => void run({ type: "pipeline.noteSet", id: r.id, note, text: null }).then((ok) => ok && h.sheet(null))}>
            Delete note
          </Big>
        )}
      </div>
    </>
  );
}

/* ---------- where it stands ---------- */

function StageBody({ r }: { r: PipelineRec }) {
  const { h, err, run } = useForm();
  const move = async (k: Stage) => {
    if (k === r.stage) return h.sheet(null);
    // Each of these asks its own short question.
    if (k === "proposal") return h.sheet({ k: "terms", id: r.id, move: true });
    if (k === "won") return h.sheet({ k: "signed", id: r.id });
    if (await run({ type: "pipeline.move", id: r.id, stage: k as "sent" })) h.sheet(null);
  };
  return (
    <>
      <Choices label="The deal's stage" items={[...OPEN_STAGES, "won" as Stage].map((k) => ({ k, t: k === "won" ? "They signed" : STAGE_WORDS[k] }))} on={r.stage} set={(k) => void move(k)} />
      <Say>{err}</Say>
      {/* A won deal is a client: it ends with its work, never as a lost deal. */}
      {r.stage !== "won" && (
        <div className="pn-pair">
          <Big soft onClick={() => (h.sheet(null), h.go({ k: "hold", id: r.id }))}>
            Put on hold
          </Big>
          <Big soft onClick={() => (h.sheet(null), h.go({ k: "lose", id: r.id }))}>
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
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const { h, err, busy, run } = useForm([[...off]]);
  // The list as it was when the sheet opened: a refresh never ticks another one.
  const [list] = useState(() => oldTargets(h.deals, h.x));
  const { shown, left, more } = useMore(list, 8);
  const on = list.filter((r) => !off.has(r.id));
  const tap = (id: string) => setOff((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  return (
    <>
      <ul className="pn-ticks">
        {shown.map((r) => (
          <TickRow key={r.id} mark={<Mark r={r} />} name={titleOf(r)} line={boardLine(r, h.x).text} on={!off.has(r.id)} onTap={() => tap(r.id)} />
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
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const { h, err, busy, run } = useForm([[...on]]);
  const [list] = useState(() => toStart(h.deals, h.x));
  const { shown, left, more } = useMore(list, 8);
  const tap = (id: string) => setOn((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  return (
    <>
      <ul className="pn-ticks">
        {shown.map((r) => (
          <TickRow key={r.id} mark={<Mark r={r} />} name={titleOf(r)} line={boardLine(r, h.x).text} on={on.has(r.id)} onTap={() => tap(r.id)} />
        ))}
      </ul>
      {left > 0 && (
        <button type="button" className="pn-link pn-seemore" onClick={more}>
          See {left} more
        </button>
      )}
      <Say>{err}</Say>
      <Big busy={busy} soft={!on.size} onClick={() => (on.size ? void run({ type: "pipeline.wrote", ids: [...on] }).then((ok) => ok && h.sheet(null)) : h.sheet(null))}>
        {on.size ? `Move ${on.size} to Sent` : "None of them"}
      </Big>
    </>
  );
}

function Uncounted() {
  const h = useHost();
  const un = uncountedOf(h.deals, h.x.today);
  if (!un) return <Big onClick={() => h.sheet(null)}>Done</Big>;
  return (
    <ul className="pn-ticks">
      {un.recs.map((r) => (
        <li key={r.id}>
          <button type="button" className="pn-tick" onClick={() => h.sheet({ k: "terms", id: r.id, list: true })}>
            <Mark r={r} />
            <span className="pn-row-t">
              <b>{titleOf(r)}</b>
            </span>
            <span className="pn-link">{r.value || r.once ? "Add a month" : "Add a price"}</span>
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
  const did = dealCard(r, h.x).did;
  const go = (f: () => void) => () => (h.sheet(null), f());
  // A tap that opens a sheet of another page waits for this one to be gone (Pipe2 `later`).
  const rows: ([string, () => void] | null)[] = [
    r.stage === "sent" ? ["They replied", go(() => h.tap("replied", r))] : null,
    did ? [did.t, go(() => h.did(did.go, r))] : null,
    live ? ["They signed", () => h.sheet({ k: "signed", id: r.id })] : null,
    live ? [r.meet ? "Change the call" : "Set a call", go(() => h.go({ k: "meet", id: r.id }))] : null,
    ["Move the deal", () => h.sheet({ k: "stage", id: r.id })],
    live ? ["Put on hold", go(() => h.go({ k: "hold", id: r.id }))] : null,
    r.stage !== "won" && r.stage !== "lost" ? ["Deal is lost", go(() => h.go({ k: "lose", id: r.id }))] : null,
    !open && r.stage !== "won" ? ["Reopen the deal", go(() => h.tap("reopen", r))] : null,
    r.name ? ["See who can introduce you", go(() => openWay(r.company))] : null,
    r.paper ? [r.paper.kind === "contract" ? "Open the contract" : "Open the proposal", go(() => openDealPaper(c, r.paper!))] : live && !proposalsSoon() ? ["Write a proposal", go(() => proposalFor(c, r.company))] : live && !paperSoon() ? ["Send your contract", go(() => openContract(c))] : null,
    r.name && r.stage !== "won" ? ["Refer to a fractional", go(() => h.pass(r.company))] : null,
    ...r.fix.filter((f): f is keyof typeof FIXES => f in FIXES).map((f): [string, () => void] => [FIXES[f], go(() => void h.act({ type: "pipeline.correct", id: r.id }))]),
    [r.name ? `Open ${r.name}` : "Open the company", go(() => h.tap("open", r))],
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
  const { h, err, busy, run } = useForm();
  return (
    <>
      <p className="pn-line">Its notes, people and history go too.</p>
      <Say>{err}</Say>
      <Big danger busy={busy} onClick={() => void run({ type: "pipeline.remove", id: r.id }).then((ok) => ok && h.shut())}>
        Remove the deal
      </Big>
      <Big soft busy={busy} onClick={() => h.sheet(null)}>
        Keep the deal
      </Big>
    </>
  );
}
