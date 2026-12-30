"use client";

/**
 * The short questions over a page, one sheet at a time: what was proposed, when work starts, whether they signed, a price, a
 * seat, a note, another stage, the old targets to clear, the ones already written to, and the rest of what can be done on a
 * deal. One sheet stays up while its question changes, so closing one never closes the next.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { boardLine, dealCard, didWords, dollars, oldTargets, signedWords, toStart, uncountedOf } from "@/lib/pipeToday";
import { monthLong } from "@/lib/dealNext";
import { OPEN_STAGES, PIPELINE_LIMITS, STAGE_WORDS, cleanValue, isOpen, noteKey, pitchesFor, startNow, typedPrice, type PipelineRec, type Stage } from "@/lib/pipeline";
import { useToast } from "../../../../../ui/shared";
import { CHANGE_COMPANY, ChangeCompany, changeTitle } from "../../../../../ui/ChangeCompany";
import { tapDeal } from "../../../../pipelineStore";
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
import { Money, Months, Terms, amountIn, priceKept, typed, useSmall } from "./Terms";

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
  if (s.k === "wrote") return { title: "Who did you write to?", body: <Wrote /> };
  if (s.k === "uncounted") return { title: uncountedOf(h.deals, h.x.today)?.recs.length ? "Which proposal do you want to finish?" : "Every proposal has a price.", body: <Uncounted /> };
  const r = h.deal(s.id);
  if (!r) return null;
  const at = nameOf(r);
  switch (s.k) {
    case "terms":
      return { title: `What did you quote ${at}?`, body: <Terms r={r} list={!!s.list} /> };
    case "signed":
      return { lab: "They signed", title: `When does work start at ${at}?`, body: <Signed r={r} /> };
    case "month":
      return { title: `What's the new start date for ${at}?`, body: <Month r={r} /> };
    case "value":
      // Paid by the quarter, the hour or the day: its price is on the whole sheet.
      if (r.more?.by) return { title: `What will you charge ${at}?`, body: <Terms r={r} list={false} /> };
      return { title: `What will you charge ${at}?`, body: <Price r={r} /> };
    case "seat":
      return { title: "What role are you pitching?", body: <Seat r={r} /> };
    case "note": {
      const n = s.note === null ? null : r.notes.find((x) => noteKey(x) === s.note);
      const call = s.call ? r.calls?.find((v) => v.id === s.call) : undefined;
      // Gone meanwhile, on another device.
      if ((s.note !== null && !n) || (s.call && !call)) return null;
      return { lab: call ? `Call, ${dayLong(call.day ?? h.x.day(call.at))}` : n ? dayLong(h.x.day(n.at)) : titleIn(h.x, r), title: n || call ? "Change your note." : "Add a note.", body: <Note r={r} note={s.note} call={s.call} text={(call ? call.text : n?.text) ?? ""} /> };
    }
    case "stage":
      return { title: `What stage is ${at} in?`, body: <StageBody r={r} /> };
    case "yes":
      return { lab: "They said yes", title: `Did ${at} sign?`, body: <Yes r={r} /> };
    case "more":
      return { title: `What do you want to do with ${at}?`, body: <MoreBody r={r} /> };
    case "company":
      return { title: changeTitle(nameOf(r)), body: <Company r={r} /> };
    case "remove":
      return { title: `Remove the deal with ${at}?`, body: <Remove r={r} /> };
  }
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayLong = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;

/* ---------- when it starts, and its price ---------- */

function Signed({ r }: { r: PipelineRec }) {
  const { today } = useHost().x;
  // Only a month the member chose, or kept, is there to start from: one that passed by itself is asked for.
  const now = startNow(r, today);
  const { h, v, put, err, busy, run, lacks } = useForm<{ start: string | null }>(`${r.id}:signed`, { start: now && !now.passed ? now.start : null }, { needs: (d) => [!d.start && "Pick a start date."] });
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
  const { h, v, put, was, err, busy, run, lacks } = useForm<{ start: string | null }>(`${r.id}:month`, { start: startNow(r, today)?.start ?? null }, { base: { start: r.start ?? null }, needs: (d) => [!d.start && "Pick a start date."] });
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
        Save start date
      </Big>
    </>
  );
}

function Price({ r }: { r: PipelineRec }) {
  const price0 = priceKept(r);
  const { h, v, put, was, err, busy, run, lacks } = useForm(`${r.id}:price`, { amount: typed(r.once ?? r.value), once: !!r.once }, { base: { amount: price0, once: price0 }, needs: (d) => [!d.amount.trim() && "Add a price first."] });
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
      <Money label={`What will you charge ${nameOf(r)}?`} amount={amount} set={(x) => put({ amount: x })} once={once} setOnce={(x) => put({ once: x })} />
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
          Remove the price
        </Big>
      )}
    </form>
  );
}

function Seat({ r }: { r: PipelineRec }) {
  const host = useHost();
  const list = pitchesFor(host.c.me.function);
  const had = r.pitch ?? mySeat(host) ?? "";
  const { h, v, put, err, busy, run, lacks } = useForm<{ on: string | null; own: string }>(`${r.id}:seat`, list.includes(had) ? { on: had, own: "" } : { on: null, own: had }, { needs: (d) => [!(d.on ?? d.own.trim()) && "Pick a role."] });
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
      <Choices label="Role" items={list.map((k) => ({ k, t: k }))} on={v.on} set={(k) => put({ on: k, own: "" })} />
      <input className="pn-in" aria-label="Another role" value={v.own} maxLength={60} placeholder="Or add your own" onChange={(e) => put({ own: e.target.value, on: null })} />
      <Dock>
        <Say>{err}</Say>
        <Big type="submit" busy={busy}>
          Save role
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
      <WordsIn focus label="Your note" placeholder="Note" value={text} max={PIPELINE_LIMITS.noteChars} set={(t) => put({ text: t })} />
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
            <span className="pn-link">{r.value || r.once ? "Add start date" : "Add a price"}</span>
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
    !!r.name && [CHANGE_COMPANY, () => h.sheet({ k: "company", id: r.id })],
    r.stage !== "won" && r.stage !== "lost" && !there.has("lose") && ["Deal is lost", go(() => h.go({ k: "lose", id: r.id }))],
    live && ["Put on hold", go(() => h.go({ k: "hold", id: r.id }))],
    (open || r.stage === "won") && !there.has("day") && [r.remind ? "Change the reminder" : "Set a reminder", go(() => h.go({ k: "remind", id: r.id }))],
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
const FIXES = { notReply: "They didn't reply", notMeeting: "That's a different meeting", notWon: "Not won yet" } as const;

/** "Change company": the deal goes to the right one, with its price, dates, notes and people. */
function Company({ r }: { r: PipelineRec }) {
  const h = useHost();
  const toast = useToast();
  return (
    <ChangeCompany
      known={h.c.infos.filter((i) => !i.c.hidden && i.c.name).map((i) => ({ name: i.c.name, domain: i.domain }))}
      save={async ({ name, site, company }) => {
        const a = await tapDeal(toast, { type: "pipeline.company", id: r.id, name, ...(site ? { site } : {}), ...(company ? { company } : {}) }, true, () => void h.c.refresh());
        if (!a.ok) return a.message;
        h.sheet(null);
        // A company named a moment ago is in the member's list from now on.
        void h.c.refresh();
        return null;
      }}
      twin={(to) => {
        const d = h.deals.find((x) => x.id !== r.id && ((!!to.company && x.company === to.company) || x.name?.toLowerCase() === to.name.toLowerCase()));
        return d ? () => (h.sheet(null), h.go({ k: "deal", id: d.id })) : null;
      }}
    />
  );
}

function Remove({ r }: { r: PipelineRec }) {
  const { h, err, busy, run } = useForm(`${r.id}:remove`, {});
  return (
    <>
      <p className="pn-line">The notes and history are deleted too.</p>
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
