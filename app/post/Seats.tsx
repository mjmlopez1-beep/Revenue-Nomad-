"use client";

/**
 * "Your seats": the seats on file that are matched to the member (EngagementRec.yours), and
 * what is still missing on each. The main place members give.
 *
 * Each seat asks one question at a time. A pick list saves on one tap, a text or date answer
 * has one Save, and the next question takes its place. What is still to come sits under the
 * question as quiet chips, so nothing is hidden and any of them can be answered first. A rate
 * goes on the seat (members unlock it) or counts in the benchmarks only, where it is never
 * shown with the member's name or the seat.
 * Answered questions join the "on file" line of the card, so the page never jumps. Tapping an
 * answer the member gave asks its question again; tapping one somebody else gave offers to
 * report it (the seat holder's report hides it for everyone until an admin looks).
 * A seat the member named themselves on, which nobody has confirmed yet, waits in its own list.
 */
import { ServedWith } from "./seatsPage/ServedWith";
import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Cell, EngagementRec } from "@/lib/tableTypes";
import { cleanValue, fieldDef, type FieldDef } from "@/lib/tableFields";
import { benchRead } from "@/lib/rates";
import { CompanyLogo, IconCheck, LockedName, IconChevron, IconPencil, IconPlus, fmtValue } from "../ui/shared";
import { HELD_WORDS, PRIVATE_ASK, SEAT_ASK, SEAT_CO_ASK, cellKey, shown, type CoInfo, type FactRef, type SeatInfo } from "./model";
import { atTime, plural, store } from "./hooks";
import { earnRoom } from "./NextMove";
import { MonthYear } from "./MonthYear";
import { PickChips, RateWho, shortLabel, useUi, type RateChoice } from "./ui";
import { picksJoin, picksOf } from "@/lib/tableFields";
import { FindSeats, seatsFound } from "../onboard/FindSeats";
import { SEAT_YIELD } from "./earnBack";
import "./seats.css";
import { Prop, Spot } from "../ui/fractions/lazy";
import { PageHead } from "../ui/system";
import { HideNameSwitch } from "./PartnersSwitch";
import { CoLink } from "./CoLink";
import { SeatEditor } from "./seatsPage/SeatEditor";
import { takeSeatEdit } from "./seatsPage/seatEdit";
import { NAME_HIDDEN, seatNameWho } from "@/lib/tableFields";
import { SeatGuesses } from "./network/SeatGuesses"; // [google network]
import { FoundSeats } from "./FoundSeats";
import { ExportSeats } from "./network/ExportPanel";
import { SeatCaseLine, seatEvidenceOn, useSeatCases } from "./evidence/SeatEvidence";
import { withCommas } from "@/lib/withCommas";

/** What a save in this visit earned. `bench` is the rate as shared for the benchmarks only. */
export interface Saved {
  earned: boolean;
  bench?: string;
}
export type OnSaved = (t: FactRef, s: Saved) => void;

/** A seat you held is active or ended. Open and closed roles are postings, not seats. */
const OWN_STATUSES = ["Active", "Ended"];

/* ---------- shared with the Add form ---------- */

/** Who sees a rate the member charged. It lives in ui.tsx, so the table's and the record's rate editor ask the same question. */
export { RATE_WHO, RateWho, type RateChoice } from "./ui";

/** Reasons that only fit a sales seat go last on other seats, and the ones that fit any seat go first. */
const SALES_SIDE = ["Sales", "RevOps", "Executive", "AI GTM"];
const SALES_ONLY = ["Move off founder-led sales", "Build the first sales motion"];
const ANY_SEAT = ["Build the function from scratch", "Cover while hiring full-time"];
export function reasonsFor(fn: string | null | undefined, list: string[]): string[] {
  if (!fn || SALES_SIDE.includes(fn)) return list;
  return [...list.filter((r) => ANY_SEAT.includes(r)), ...list.filter((r) => !ANY_SEAT.includes(r) && !SALES_ONLY.includes(r)), ...list.filter((r) => SALES_ONLY.includes(r))];
}

const optionsFor = (t: FactRef, f: FieldDef, fn: string | null) =>
  t.entity === "engagement" && t.field === "status" ? OWN_STATUSES : t.entity === "engagement" && t.field === "reason" ? reasonsFor(fn, f.options ?? []) : f.options ?? [];

const money = (n: number) => `$${n.toLocaleString("en-US")}`;
export const benchText = (kind: "monthly" | "hourly", amount: number) => `${money(amount)} ${kind === "hourly" ? "an hour" : "a month"}`;

/** How each missing thing is asked, the way one fractional would ask another. */
const SEAT_Q: Record<string, { q: string; hint?: string }> = {
  function: { q: "Which function was the seat in?" },
  role: { q: "What was your title?" },
  type: { q: "What kind of seat was it?" },
  status: { q: "Is the seat active, or has it ended?" },
  start: { q: "When did you start?", hint: "The year is enough if you don't remember the month." },
  end: { q: "When did it end?", hint: "Pick Ongoing if you're still in the seat." },
  reason: { q: "Why did they bring in a fractional?" },
  sourced: { q: "How did they find you?" },
  pricing: { q: "How were you paid?" },
  rate: { q: "What did you charge?" },
  hours: { q: "About how many hours a week?" },
  revenue: { q: "What was their revenue when you started?" },
  employees: { q: "How many people worked there then?" },
  whyNow: { q: "What made them bring someone in when they did?", hint: "Pick all that fit." },
  endReason: { q: "Why did the seat end?" },
  introducedBy: { q: "Who introduced you to them?", hint: "Only you see this. Merlin only counts it, never shows it to anyone." },
};
const companyQ = (name: string): Record<string, { q: string; hint?: string }> => ({
  ownership: { q: `Who owns ${name}?` },
  sellsTo: { q: `Which industries are ${name}'s customers in?`, hint: "Pick up to 3. A software company that sells to hospitals sells to health care." },
  customerSize: { q: `How big are ${name}'s customers?` },
  businessModel: { q: `Does ${name} sell to businesses or to consumers?`, hint: "D2C is a brand selling its own product straight to consumers." },
  motion: { q: `How does ${name} sell?` },
  dealSize: { q: `How big is a typical deal at ${name}?` },
  salesCycle: { q: `How long does a deal take to close at ${name}?` },
});

/** An active seat has no end yet, so its End is not asked (or counted as missing). */
export const isActive = (e: EngagementRec) => shown(e.cells.status) === "Active";

/* ---------- one question ---------- */

/** Save one answer. `busy` is the value on its way. An answer to a question asked again is an edit (no credit). */
function useFill(t: FactRef, onSaved: OnSaved) {
  const ui = useUi();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const save = async (raw: string) => {
    const { value, error } = cleanValue(fieldDef(t.entity, t.field)!, raw);
    if (error) return setErr(error);
    setErr(null);
    setBusy(value!);
    const r = await ui.act({ type: "fill", entity: t.entity, id: t.id, field: t.field, value: value! }, { quiet: true });
    setBusy(null);
    if (r.ok) onSaved(t, { earned: !r.capped && !/^Updated/.test(r.message) && !PRIVATE_ASK.includes(t.field) });
    else setErr(r.message);
  };
  return { busy, err, setErr, save };
}

const Err = ({ text }: { text: string | null }) =>
  text ? (
    <p className="ys-err" role="alert">
      {text}
    </p>
  ) : null;

/** Several picks (Why now): chips that toggle, and Save. */
export function MultiAsk({ t, f, initial, onSaved }: { t: FactRef; f: FieldDef; initial?: string; onSaved: OnSaved }) {
  const { busy, err, save } = useFill(t, onSaved);
  const [picked, setPicked] = useState<string[]>(() => picksOf(f, initial));
  const value = picksJoin(f, picked);
  return (
    <>
      <PickChips f={f} picked={picked} onChange={setPicked} cls="chip tp-chipbtn ys-chip" wrap="ys-chips" disabled={!!busy} />
      <div className="ys-inputrow">
        <button type="button" className="btn btn-volt ys-save" disabled={!picked.length || !!busy || value === (initial ?? "")} onClick={() => save(value)}>
          {busy ? "Saving" : "Save"}
        </button>
      </div>
      <Err text={err} />
    </>
  );
}

/** A pick list: every option is a chip, and one tap saves. Asked again, the current answer is marked and tapping it keeps it. */
export function ChoiceAsk({ t, f, fn, initial, onSaved, onKeep }: { t: FactRef; f: FieldDef; fn: string | null; initial?: string; onSaved: OnSaved; onKeep?: () => void }) {
  const { busy, err, save } = useFill(t, onSaved);
  return (
    <>
      <div className="ys-chips" role="group" aria-label={f.label}>
        {optionsFor(t, f, fn).map((o) => {
          const on = busy === o || (!busy && initial === o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={initial !== undefined ? initial === o : undefined}
              className={`chip tp-chipbtn ys-chip${on ? " chip-on" : ""}`}
              disabled={!!busy}
              onClick={() => (initial === o && onKeep ? onKeep() : save(o))}
            >
              {o}
            </button>
          );
        })}
      </div>
      <Err text={err} />
    </>
  );
}

/** Title and hours: one input and Save. */
export function TextAsk({ t, f, initial, onSaved }: { t: FactRef; f: FieldDef; initial?: string; onSaved: OnSaved }) {
  const [v, setV] = useState(initial ?? "");
  const { busy, err, setErr, save } = useFill(t, onSaved);
  const hours = f.kind === "number";
  return (
    <>
      <form
        className={`ys-inputrow ys-kind-${f.kind}`}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (v.trim()) save(v);
        }}
      >
        <input
          className="input ys-input"
          type={hours ? "number" : "text"}
          inputMode={hours ? "numeric" : undefined}
          min={hours ? 1 : undefined}
          max={hours ? 80 : undefined}
          maxLength={hours ? undefined : 200}
          enterKeyHint="done"
          autoComplete="off"
          placeholder={f.placeholder ?? ""}
          aria-label={f.label}
          aria-invalid={err ? true : undefined}
          value={v}
          onChange={(e) => (setV(e.target.value), setErr(null))}
        />
        {hours && <span className="ys-unit">hours a week</span>}
        <button type="submit" className="btn btn-volt ys-save" disabled={!v.trim() || !!busy || (initial !== undefined && v.trim() === initial)}>
          {busy ? "Saving" : "Save"}
        </button>
      </form>
      <Err text={err} />
    </>
  );
}

/** Start and end: a month and a year, and Save. The end also takes Ongoing in one tap. */
export function MonthAsk({ t, f, initial, onSaved }: { t: FactRef; f: FieldDef; initial?: string; onSaved: OnSaved }) {
  const [v, setV] = useState(initial && initial !== "Ongoing" ? initial : "");
  const { busy, err, setErr, save } = useFill(t, onSaved);
  return (
    <>
      <form
        className="ys-inputrow ys-kind-month"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (v) save(v);
        }}
      >
        <MonthYear value={v} label={f.label} onChange={(x) => (setV(x), setErr(null))} disabled={!!busy} invalid={!!err} />
        <button type="submit" className="btn btn-volt ys-save" disabled={!v || !!busy || v === initial}>
          {busy && busy !== "Ongoing" ? "Saving" : "Save"}
        </button>
        {f.kind === "monthOrOngoing" && (
          <>
            <span className="ys-or">or</span>
            <button
              type="button"
              aria-pressed={initial !== undefined ? initial === "Ongoing" : undefined}
              className={`chip tp-chipbtn ys-chip${busy === "Ongoing" || (!busy && initial === "Ongoing") ? " chip-on" : ""}`}
              disabled={!!busy || initial === "Ongoing"}
              onClick={() => save("Ongoing")}
            >
              Ongoing
            </button>
          </>
        )}
      </form>
      <Err text={err} />
    </>
  );
}

/**
 * The rate, and who can see it: members who unlock it on the seat, or the benchmarks only.
 * `initial`: the member's rate on the seat, asked again to change it (it stays on the seat).
 */
export function RateAsk({ t, pricing, initial, onSaved }: { t: FactRef; pricing: string | null; initial?: string; onSaved: OnSaved }) {
  const ui = useUi();
  const [v, setV] = useState(initial ?? "");
  const [who, setWho] = useState<RateChoice | null>(initial !== undefined ? "record" : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const earns = earnRoom(ui.me) > 0 && initial === undefined;
  const text = v.trim();
  const save = async () => {
    if (!text || busy) return;
    if (!who) return setErr("Pick who can see your rate.");
    if (who === "record") {
      const { value, error } = cleanValue(fieldDef("engagement", "rate")!, text);
      if (error) return setErr(error);
      setErr(null);
      setBusy(true);
      const r = await ui.act({ type: "fill", entity: "engagement", id: t.id, field: "rate", value: value! }, { quiet: true });
      setBusy(false);
      if (r.ok) onSaved(t, { earned: !r.capped && initial === undefined });
      else setErr(r.message);
      return;
    }
    // The medians need a monthly or an hourly figure. With no unit typed, the seat's pricing model decides.
    const read = benchRead(text, pricing);
    if (!read.ok) return setErr(read.error);
    setErr(null);
    setBusy(true);
    // Not quiet: the answer says when the rate starts to count, and about an invite bonus.
    const r = await ui.act({ type: "benchRate", engagementId: t.id, pricing: read.kind === "hourly" ? "Hourly" : "Monthly retainer", rate: text });
    setBusy(false);
    if (r.ok) onSaved(t, { earned: !r.capped, bench: benchText(read.kind, read.amount) });
    else setErr(r.message);
  };
  return (
    <form
      className="ys-rate"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <input
        className="input ys-input ys-rate-input"
        placeholder="5000, $5k/mo or $150/hr"
        aria-label="Rate"
        autoComplete="off"
        maxLength={60}
        enterKeyHint="done"
        aria-invalid={err ? true : undefined}
        value={v}
        onChange={(e) => (setV(e.target.value), setErr(null))}
      />
      {initial === undefined && <RateWho value={who} onChange={(w) => (setWho(w), setErr(null))} disabled={busy} />}
      <Err text={err} />
      <button type="submit" className="btn btn-volt ys-save" disabled={!text || busy || text === initial}>
        {busy ? "Saving" : initial !== undefined ? "Save" : who === "bench" ? "Share for the benchmarks" : who === "record" ? "Add to the seat" : "Save rate"}
        {earns && !busy && <span className="ys-plus num">+1</span>}
      </button>
    </form>
  );
}

/* ---------- one seat ---------- */

/** A fact on file, as the card lists it. `s` is set when it was saved in this visit. */
interface Known {
  k: string;
  v: string;
  label: string;
  note: string | null;
  s?: Saved;
  /** Tapping it: ask the question again (the member's own answer), or report it (somebody else's). */
  act: "change" | "report" | null;
  t: FactRef;
  cell?: Cell;
}

interface Item {
  key: string;
  t: FactRef;
  f: FieldDef;
  cell: Cell;
  q: string;
  hint?: string;
}

/**
 * How a seat comes off the member's list, in the words for how it got there (notMine on the server does all of them):
 * a seat they added is removed, with what they added and the credits it earned; a seat they claimed, or that was matched
 * to them, takes their name off.
 */
export function giveUpOf(e: EngagementRec) {
  // A name from our own records: saying "this isn't me" takes it off the seat for everyone while we check.
  const fromRecords = e.cells.operator?.s === "value" && e.cells.operator.from === "records";
  // Their own name, which they put there: a seat we found that they claimed (or an open role they took),
  // or a seat they added. Giving it up takes back everything they added to it (notMine on the server).
  const op = e.cells.operator;
  const ownName = op?.s === "value" && !!op.mine;
  const addedIt = ownName && e.source === "Member added" && !e.opened;
  const claimedIt = ownName && !addedIt;
  const giveUp = addedIt
    ? { link: "Remove this seat", q: "Remove this seat? Everything you added to it comes off, with the credits it earned.", go: "Remove it" }
    : claimedIt
      ? { link: "Not my seat", q: "Not your seat? Merlin takes your name off it, with everything you added to it and the credits it earned.", go: "Take my name off" }
      : fromRecords
        ? { link: "This isn't me", q: "Take your name off this seat? Merlin matched it by name, so it may be someone else's. Nobody will see your name on it.", go: "Take my name off" }
        : { link: "This isn't me", q: "Take your name off this seat? Another member put it there, so it may be someone else's. Merlin hides it while it checks.", go: "Take my name off" };
  return { fromRecords, addedIt, giveUp };
}

export function SeatCard({
  s,
  total,
  left,
  asks,
  coAsks,
  saved,
  bench,
  onSaved,
  open,
  onToggle,
  focus,
  onGone,
  variant = "card",
  startAt = null,
  onEdit,
  editFirst = false,
}: {
  s: SeatInfo;
  /** Everything this seat can hold, and how much of it is still empty. */
  total: number;
  left: number;
  /** What was missing when the page opened. */
  asks: string[];
  coAsks: string[];
  saved: Record<string, Saved>;
  /** The member's benchmark-only rate for this seat, when they shared one. */
  bench?: string;
  onSaved: OnSaved;
  open: boolean;
  /** Set when the list is long enough that cards fold. */
  onToggle?: () => void;
  focus: boolean;
  onGone: (id: string, message: string) => void;
  /**
   * "card": today's card (header, then what is on file, the question, the foot). "row": the new
   * Seats page's open row (Seats.dc.html): the question on the left, what is on file on the right.
   */
  variant?: "card" | "row";
  /** The question to ask first ("e.rate" from the row's "Add · +1"). */
  startAt?: string | null;
  /** The row's Edit seat: Your seats opens the seat's editor in its place. */
  onEdit?: () => void;
  /** The card opens on its editor (the seat view, seatsPage/seatEdit.ts). */
  editFirst?: boolean;
}) {
  const ui = useUi();
  const { i, e } = s;
  const [confirm, setConfirm] = useState(false);
  const [giveMenu, setGiveMenu] = useState(false);
  // The card's own editor (phones): every fact of the seat, each with one button, and Remove.
  const [editMode, setEditMode] = useState(editFirst);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(startAt);
  const [skipped, setSkipped] = useState<string[]>([]);
  /** An answer the member gave, asked again. */
  const [reask, setReask] = useState<string | null>(null);
  /** A fact somebody else gave, with the report question open under the list. */
  const [reporting, setReporting] = useState<string | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  // Phones keep the list of other questions folded until asked for: it is six rows of chips there.
  const [listed, setListed] = useState(false);
  const showList = listed || ui.layout !== "phone";
  const qRef = useRef<HTMLDivElement>(null);
  const fn = shown(e.cells.function);
  const role = shown(e.cells.role);
  const name = i.c.hidden ? "this company" : i.c.name;
  // A function from our records may be wrong (it decides which benchmarks the seat counts in), so it is asked about once.
  const fnFromRecords = e.cells.function?.s === "value" && e.cells.function.from === "records";
  const fnKey = `tp_fn_ok_${e.id}`;
  const [fnOk, setFnOk] = useState(() => store.get(fnKey) === "1");
  const fnAsked = () => {
    store.set(fnKey, "1");
    setFnOk(true);
  };
  const benchOf = (f: string) => (f === "rate" ? saved[cellKey(e.id, f)]?.bench ?? bench : undefined);
  const active_ = isActive(e);

  // The questions for this seat, in order: the seat first, then how the company sells.
  const coQ = companyQ(name);
  const ask = (entity: "engagement" | "company", id: string, field: string, cell: Cell | undefined, qs: Record<string, { q: string; hint?: string }>): Item[] => {
    const f = fieldDef(entity, field);
    return f && cell ? [{ key: `${entity[0]}.${field}`, t: { entity, id, field }, f, cell, q: qs[field]?.q ?? f.label, hint: qs[field]?.hint }] : [];
  };
  const items = [...asks.flatMap((f) => ask("engagement", e.id, f, e.cells[f], SEAT_Q)), ...coAsks.flatMap((f) => ask("company", i.c.id, f, i.c.cells[f], coQ))];
  const todo = items.filter((x) => x.cell.s === "empty" && !(x.t.entity === "engagement" && benchOf(x.t.field)) && !(active_ && x.key === "e.end"));
  const queue = [...todo.filter((x) => !skipped.includes(x.key)), ...todo.filter((x) => skipped.includes(x.key))];
  const again = reask
    ? reask.startsWith("e.")
      ? ask("engagement", e.id, reask.slice(2), e.cells[reask.slice(2)], SEAT_Q)[0]
      : ask("company", i.c.id, reask.slice(2), i.c.cells[reask.slice(2)], coQ)[0]
    : undefined;
  const againValue = again && again.cell.s === "value" ? again.cell.v : undefined;
  const active = (again && againValue !== undefined ? again : null) ?? queue.find((x) => x.key === picked) ?? queue[0] ?? null;
  const editing = !!active && active === again;
  const later = editing ? [] : queue.filter((x) => x !== active);

  // After an answer, a keyboard lands on the next question (the control it used is gone). Touch screens stay put, so no keyboard pops up.
  const activeKey = active ? `${editing ? "again:" : ""}${active.key}` : null;
  const lastKey = useRef(activeKey);
  useEffect(() => {
    if (lastKey.current === activeKey) return;
    const had = lastKey.current;
    lastKey.current = activeKey;
    if (!qRef.current || (!had && !activeKey?.startsWith("again:"))) return;
    if (activeKey?.startsWith("again:")) qRef.current.scrollIntoView({ block: "nearest" });
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (document.activeElement && document.activeElement !== document.body && !qRef.current.closest(".ys-seat")?.contains(document.activeElement)) return;
    qRef.current.querySelector<HTMLElement>("input:not([type=radio]), select, button.ys-chip")?.focus({ preventScroll: true });
  }, [activeKey]);

  const onAnswered: OnSaved = (t, sv) => {
    onSaved(t, sv);
    setReask(null);
  };

  // What is on file, as compact values. Function and title are in the header unless they were just added.
  const just = (id: string, f: string): Saved | undefined => saved[cellKey(id, f)];
  const known: Known[] = [
    ...SEAT_ASK.filter((f) => (f !== "function" && f !== "role") || just(e.id, f)).flatMap((f): Known[] => {
      const c = e.cells[f];
      const def = fieldDef("engagement", f)!;
      const b = c?.s === "empty" ? benchOf(f) : undefined;
      // Hours read as a bare number here: the label already says per week.
      const v = c?.s === "value" ? (f === "hours" ? c.v : fmtValue("engagement", f, c.v)) : b ?? null;
      if (!v) return [];
      const act = c?.s === "value" ? (c.mine || just(e.id, f) ? "change" : c.system ? null : "report") : null;
      return [{ k: `e.${f}`, v, label: shortLabel(def), note: b ? "Shared for benchmarks only" : PRIVATE_ASK.includes(f) ? "Only you see this" : null, s: just(e.id, f), act, t: { entity: "engagement", id: e.id, field: f }, cell: c }];
    }),
    ...coAsks.flatMap((f): Known[] => {
      const c = i.c.cells[f];
      const def = fieldDef("company", f)!;
      const v = c?.s === "value" ? fmtValue("company", f, c.v) : null;
      if (!v) return [];
      const act = c?.s === "value" && (c.mine || just(i.c.id, f)) ? "change" : null;
      return [{ k: `c.${f}`, v, label: shortLabel(def), note: null, s: just(i.c.id, f), act, t: { entity: "company", id: i.c.id, field: f }, cell: c }];
    }),
  ];
  const tappable = known.some((x) => x.act);
  const rep = reporting ? known.find((x) => x.k === reporting) : undefined;
  // A fact the job posting gave on a role that is still listed stays up for others while it is listed.
  const listedPosting = rep?.cell?.s === "value" && rep.cell.from === "posting" && !!e.opened && !e.closed;

  const { fromRecords, giveUp } = giveUpOf(e);
  const remove = async () => {
    setBusy(true);
    const r = await ui.act({ type: "notMine", engagementId: e.id }, { quiet: !fromRecords });
    setBusy(false);
    if (r.ok) onGone(e.id, r.message);
  };
  const report = async () => {
    if (!rep) return;
    setReportBusy(true);
    // Not quiet: the answer says who it is hidden for.
    const r = await ui.act({ type: "report", entity: rep.t.entity, id: rep.t.id, field: rep.t.field });
    setReportBusy(false);
    if (r.ok) setReporting(null);
  };
  const skip = () => {
    if (!active) return;
    setSkipped((x) => [...x.filter((k) => k !== active.key), active.key]);
    setPicked(null);
  };
  // A seat at a company the member added, not confirmed yet: answers save, and their credits arrive once a member confirms it.
  const held = !!e.pending;
  const earns = earnRoom(ui.me) > 0 && !held;
  const filled = total - left;
  const knownEl = (
    <>
          {known.length > 0 && (
            <div className="ys-known-box">
              <dl className="ys-known">
                {known.map(({ k, v, label, note, s: sv, act }) => {
                  const inner = (
                    <>
                      <span className="num">{v}</span>
                      {note && <span className="ys-kv-note"> {note}</span>}
                      {sv && (
                        <span className="ys-kv-new">
                          <span className="ys-check" role="img" aria-label="Saved">
                            <IconCheck size={10} />
                          </span>
                          {sv.earned && !held && <span className="ys-plus num">+1</span>}
                        </span>
                      )}
                    </>
                  );
                  const on = (act === "change" && reask === k) || (act === "report" && reporting === k);
                  return (
                    <div key={k} className={`ys-kv${sv ? " new" : ""}${act ? " can-act" : ""}${on ? " on" : ""}`}>
                      <dt>{label}</dt>
                      <dd>
                        {act ? (
                          <button
                            type="button"
                            className="ys-kv-b"
                            aria-pressed={on}
                            aria-label={act === "change" ? `${label}, ${v}. Change your answer` : `${label}, ${v}. Report it as wrong`}
                            title={act === "change" ? "Change your answer" : "Report this as wrong"}
                            onClick={() => {
                              if (act === "change") {
                                setReporting(null);
                                setReask(reask === k ? null : k);
                              } else {
                                setReask(null);
                                setReporting(reporting === k ? null : k);
                              }
                            }}
                          >
                            {inner}
                          </button>
                        ) : (
                          inner
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
              {rep ? (
                <div className="ys-report" role="group" aria-label={`Report ${rep.label}`}>
                  <p>
                    {listedPosting
                      ? `Report "${rep.v}" as wrong? An admin will review it. Others still see it while the posting is listed.`
                      : `Report "${rep.v}" as wrong? It hides for everyone until Merlin reviews it.`}
                  </p>
                  <div className="ys-report-acts">
                    <button type="button" className="btn btn-sm" disabled={reportBusy} onClick={report}>
                      {reportBusy ? "Reporting" : "Report it"}
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" disabled={reportBusy} onClick={() => setReporting(null)}>
                      Keep it
                    </button>
                  </div>
                </div>
              ) : (
                tappable && (
                  <p className="ys-known-hint">
                    {known.some((x) => x.act === "change") && known.some((x) => x.act === "report")
                      ? "Select an answer to change it, or one somebody else gave to report it."
                      : known.some((x) => x.act === "change")
                        ? "Select an answer to change it."
                        : "Tap anything here that's wrong to report it."}
                  </p>
                )
              )}
            </div>
          )}
    </>
  );
  const fnCheckEl = (
    <>
          {fn && fnFromRecords && !fnOk && reask !== "e.function" && (
            <div className="ys-fncheck" role="group" aria-label="Check the function">
              <p>Is {fn} right for this seat?</p>
              <div className="ys-fncheck-acts">
                <button type="button" className="chip tp-chipbtn ys-chip" onClick={fnAsked}>
                  Yes
                </button>
                <button
                  type="button"
                  className="chip tp-chipbtn ys-chip"
                  onClick={() => {
                    setReporting(null);
                    setReask("e.function");
                    fnAsked();
                  }}
                >
                  Change it
                </button>
              </div>
            </div>
          )}
    </>
  );
  const questionEl = (
    <>
          {active ? (
            <div className={`ys-q${editing ? " again" : ""}`} key={`${editing ? "again:" : ""}${active.key}`} ref={qRef} data-ask={cellKey(active.t.id, active.t.field)}>
              <div className="ys-q-top">
                <h2 className="ys-q-h">{active.q}</h2>
                {PRIVATE_ASK.includes(active.t.field) ? (
                  <span className="ys-q-earn num none">Only you see this</span>
                ) : (
                  <span className={`ys-q-earn num${earns && !editing ? "" : " none"}`}>{editing ? "Changes earn no credit" : earns ? "Earns 1 credit" : held ? "Credit held" : "No credit today"}</span>
                )}
              </div>
              {held && !editing && !PRIVATE_ASK.includes(active.t.field) && (
                <p className="ys-q-hint" data-held>
                  {HELD_WORDS}
                </p>
              )}
              {active.hint && !editing && <p className="ys-q-hint">{active.hint}</p>}
              <div className="ys-q-c">
                {active.t.field === "rate" && active.t.entity === "engagement" ? (
                  <RateAsk t={active.t} pricing={shown(e.cells.pricing)} initial={editing ? againValue : undefined} onSaved={onAnswered} />
                ) : active.f.kind === "choice" && active.f.multi ? (
                  <MultiAsk t={active.t} f={active.f} initial={editing ? againValue : undefined} onSaved={onAnswered} />
                ) : active.f.kind === "choice" ? (
                  <ChoiceAsk t={active.t} f={active.f} fn={fn} initial={editing ? againValue : undefined} onSaved={onAnswered} onKeep={() => setReask(null)} />
                ) : active.f.kind === "month" || active.f.kind === "monthOrOngoing" ? (
                  <MonthAsk t={active.t} f={active.f} initial={editing ? againValue : undefined} onSaved={onAnswered} />
                ) : (
                  <TextAsk t={active.t} f={active.f} initial={editing ? againValue : undefined} onSaved={onAnswered} />
                )}
              </div>
              {editing ? (
                <div className="ys-later">
                  <button type="button" className="ys-skip" onClick={() => setReask(null)}>
                    Keep it as it is
                  </button>
                </div>
              ) : (
                later.length > 0 && (
                  <div className="ys-later">
                    <button type="button" className="ys-skip" onClick={skip}>
                      Skip
                    </button>
                    {showList ? (
                      <>
                        <span className="ys-later-l">or answer another first</span>
                        <div className="ys-later-list">
                          {later.map((x) => (
                            <button key={x.key} type="button" className="add ys-later-b" onClick={() => setPicked(x.key)}>
                              {shortLabel(x.f)}
                            </button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <button type="button" className="ys-more" aria-expanded={false} onClick={() => setListed(true)}>
                        or pick from {later.length} more <IconChevron size={12} />
                      </button>
                    )}
                  </div>
                )
              )}
            </div>
          ) : (
            <p className="ys-allin">That is everything for this seat. Thank you.</p>
          )}
    </>
  );
  const footEl = (
          <footer className="ys-seat-foot">
            {confirm ? (
              <>
                <span>{giveUp.q}</span>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={remove}>
                  {busy ? "Removing" : giveUp.go}
                </button>
                <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setConfirm(false)}>
                  Keep it
                </button>
              </>
            ) : (
              // Guarded: in the seat's three-dot menu, and a confirm step after it. Never a plain link.
              <span className="ys-foot-more">
                <button type="button" className="ys-more" aria-haspopup="menu" aria-expanded={giveMenu} aria-label={`More for this seat`} onClick={() => setGiveMenu((x) => !x)} data-seat-more>
                  <span aria-hidden>⋯</span>
                </button>
                {giveMenu && (
                  <span className="ys-menu" role="menu">
                    <button type="button" role="menuitem" className="ys-notme" data-guarded onClick={() => (setGiveMenu(false), setConfirm(true))}>
                      {giveUp.link}
                    </button>
                  </span>
                )}
              </span>
            )}
          </footer>
  );
  if (variant === "row")
    return (
      <div className={`ys2-detail${focus ? " focus" : ""}`} id={`ys-${e.id}`} aria-label={`Your seat at ${name}`} role="group">
        <div className="ys2-ask">
          <div className="ys2-prog" role="status">
            <span>
              <strong className="num">
                {filled} of {total}
              </strong>{" "}
              filled in
            </span>
            <span className="ys-bar" aria-hidden>
              <span style={{ width: `${total ? Math.round((filled / total) * 100) : 100}%` }} />
            </span>
            <span className="ys2-prog-r">{left > 0 ? `${plural(left, "answer")} left${earns ? ` · up to ${plural(Math.min(earnRoom(ui.me), left), "credit")} today` : ""}` : "Complete"}</span>
          </div>
          {fnCheckEl}
          {questionEl}
        </div>
        <div className="ys2-known">
          <strong className="ys2-known-h">On file for this seat</strong>
          {known.length ? knownEl : <p className="ys-known-hint">Nothing on file yet. Each answer you give shows here.</p>}
          <p className="ys2-known-fine">Change an answer you gave at any time. A change earns no credit. Report one somebody else gave and it hides until an admin looks.</p>
          <div className="ys2-known-foot">
            {onEdit && (
              <button type="button" className="btn btn-sm btn-pine" data-edit-seat={e.id} onClick={onEdit}>
                Edit seat
              </button>
            )}
            <button type="button" className="tp-flink" onClick={() => ui.openCompany(i.c.id, e.id)}>
              Open the company
            </button>
            {footEl}
          </div>
        </div>
      </div>
    );
  return (
    <section className={`ys-seat${focus ? " focus" : ""}${open ? "" : " folded"}`} id={`ys-${e.id}`} aria-label={`Your seat at ${name}`}>
      <header
        className={`ys-seat-head${onToggle ? " can-fold" : ""}`}
        onClick={(ev) => {
          // The whole header folds the card. The chevron does the same for a keyboard.
          if (onToggle && !(ev.target as HTMLElement).closest("button")) onToggle();
        }}
      >
        {/* The role leads, as on every seat card: the seat's title, then the company under it, small. */}
        <span className={`ys-seat-id${role ? " has-role" : ""}`}>
          {role && (
            <span className="ys-role-lead" title={role}>
              {role}
            </span>
          )}
          <CoLink id={i.c.id} className="ys-co" label={i.c.hidden ? "Open this company" : `Open ${i.c.name}`}>
            <CompanyLogo name={i.c.name} domain={i.c.iconDomain ?? i.domain} hidden={i.c.hidden} seed={i.c.id} />
            <span className="ys-co-name">{i.c.hidden ? <LockedName seed={i.c.id} /> : name}</span>
          </CoLink>
        </span>
        <span className="ys-seat-what">
          {fn && (
            <button
              type="button"
              className={`chip tp-fn ys-fn-b${reask === "e.function" ? " chip-on" : ""}`}
              aria-pressed={reask === "e.function"}
              aria-label={`Function, ${fn}. Change it`}
              title="Change the function"
              onClick={() => {
                setReporting(null);
                setReask(reask === "e.function" ? null : "e.function");
                fnAsked();
              }}
            >
              {fn}
              <IconPencil size={11} />
            </button>
          )}
        </span>
        {left > 0 ? (
          <span className="ys-count num">
            <b>{filled}</b> of {total}
            <span className="sr-only"> filled in</span>
          </span>
        ) : (
          <span className="ys-complete">
            <span className="ys-check" aria-hidden>
              <IconCheck size={11} />
            </span>
            Complete
          </span>
        )}
        <button type="button" className="btn btn-sm ys-edit" data-edit-seat={e.id} aria-expanded={editMode && open} aria-label={`Edit your seat at ${name}`} onClick={() => (setEditMode((x) => !(x && open)), !open && onToggle?.())}>
          {editMode && open ? "Done editing" : "Edit seat"}
        </button>
        {onToggle && (
          <button type="button" className="tp-iconbtn tp-iconbtn-dark tp-iconbtn-sm" aria-expanded={open} aria-label={open ? `Fold the seat at ${name}` : `Show the seat at ${name}`} onClick={onToggle}>
            <IconChevron dir={open ? "up" : "down"} />
          </button>
        )}
      </header>
      {open &&
        (editMode ? (
          <SeatEditor s={s} onSaved={onSaved} onGone={onGone} onClose={() => setEditMode(false)} />
        ) : (
          <>
            {knownEl}
            {fnCheckEl}
            {questionEl}
            {footEl}
          </>
        ))}
    </section>
  );
}

/** Seats the member named themselves on that nobody has confirmed yet: their name is on it, but it is not theirs to fill in. */
export function waitingSeats(infos: CoInfo[]): { i: CoInfo; e: EngagementRec }[] {
  const out: { i: CoInfo; e: EngagementRec }[] = [];
  for (const i of infos)
    for (const e of i.engs) {
      const op = e.cells.operator;
      if (!e.yours && op?.s === "value" && op.member?.you) out.push({ i, e });
    }
  return out;
}

/**
 * Find your seats on Your seats: the onboarding search (a client they worked with, the seats we
 * found there, claim one or add the one they held). At the top of the page, and the whole of it
 * while nothing is under their name yet. `autoFocus`: they came here to search (Get started step
 * 2, the zero-credits wall).
 */
export function FindSeatsHere({ infos, autoFocus, empty }: { infos: CoInfo[]; autoFocus: boolean; empty: boolean }) {
  const ui = useUi();
  const me = ui.me;
  const [clients, setClients] = useState<string[]>([]);
  const [added, setAdded] = useState<Record<string, number>>({});
  const companies = useMemo(() => infos.map((i) => i.c), [infos]);
  const found = seatsFound(companies, clients, added);
  return (
    <section className={`ys-find${empty ? " ys-find-empty" : ""}`} aria-label="Find a seat you held">
      {/* The empty card says it already: its heading and line lead into the search. */}
      {!empty && (
        <>
          <h2 className="ys-find-h">Find another seat you held</h2>
          <p className="ys-find-p">
            Type a client you worked with. Merlin lists the seats it found there. Claim yours and you see everything on it free, and each answer you add earns a credit, {SEAT_YIELD}.
          </p>
        </>
      )}
      <FindSeats
        companies={companies}
        fn={me.function}
        title={me.title === "Member" ? "" : me.title}
        name={me.name}
        credits={me.credits}
        clients={clients}
        setClients={setClients}
        act={ui.act}
        autoFocus={autoFocus}
        where="seats"
        added={added}
        setAdded={setAdded}
      />
      {found > 0 && (
        <p className="ys-find-n num" role="status">
          {found === 1 ? "1 seat is yours now. Fill it in below." : `${withCommas(found)} seats are yours now. Fill them in below.`}
        </p>
      )}
    </section>
  );
}

/**
 * The member's seats as Your seats keeps them for a visit: the order they first showed in and what
 * was missing on each then (both stay put, so nothing reorders under the member), the answers saved
 * in this visit, the seats taken off ("This isn't me", with what the server said), and how much of
 * each is filled in. Today's page (Seats) and the new Seats page's Your seats tab share it.
 */
export function useSeatList(seats: SeatInfo[]) {
  const ui = useUi();
  const me = ui.me;
  const [gone, setGone] = useState<Map<string, string>>(() => new Map());
  const [saved, setSaved] = useState<Record<string, Saved>>({});
  const frozen = useRef(new Map<string, { asks: string[]; co: string[] }>());
  const order = useRef<string[]>([]);
  for (const s of seats) {
    if (frozen.current.has(s.e.id)) continue;
    frozen.current.set(s.e.id, { asks: s.missing, co: s.coMissing });
    order.current.push(s.e.id);
  }
  const byId = useMemo(() => new Map(seats.map((s) => [s.e.id, s])), [seats]);
  const list = order.current.map((id) => byId.get(id)).filter((s): s is SeatInfo => !!s && !gone.has(s.e.id));
  const benchBySeat = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of me.benchRates) if (b.engagementId) m.set(b.engagementId, benchText(b.kind, b.amount));
    return m;
  }, [me.benchRates]);
  const onSaved: OnSaved = (t, s) => setSaved((o) => ({ ...o, [cellKey(t.id, t.field)]: s }));
  // A rate shared for the benchmarks only is done as soon as it saves (the member's list of them arrives with the next sync).
  // An active seat has no end month to ask for.
  const leftOf = (s: SeatInfo) => s.missing.filter((f) => !saved[cellKey(s.e.id, f)]?.bench && !(f === "end" && isActive(s.e))).length + s.coMissing.length;
  // Everything a seat can hold: its own facts, and how the company sells (asked once per company, on the first seat there).
  const totalOf = (s: SeatInfo) => {
    const firstThere = seats.find((x) => x.i.c.id === s.i.c.id) === s;
    const co = firstThere && !s.i.c.hidden ? SEAT_CO_ASK.filter((f) => s.i.c.cells[f]).length : 0;
    return SEAT_ASK.filter((f) => s.e.cells[f] && !(f === "end" && isActive(s.e) && s.e.cells.end.s === "empty")).length + co;
  };
  const left = list.reduce((n, s) => n + leftOf(s), 0);
  const total = list.reduce((n, s) => n + totalOf(s), 0);
  const filled = Math.max(0, total - left);
  return { gone, setGone, saved, frozen, order, byId, list, benchBySeat, onSaved, leftOf, totalOf, left, total, filled };
}
export type SeatList = ReturnType<typeof useSeatList>;

/** One seat open as a row of the new Seats page (SeatCard's "row" variant), with this visit's answers. */
export function SeatRowDetail({ sl, s, startAt, onGone, onEdit }: { sl: SeatList; s: SeatInfo; startAt?: string | null; onGone: (id: string, message: string) => void; onEdit?: () => void }) {
  const fz = sl.frozen.current.get(s.e.id) ?? { asks: s.missing, co: s.coMissing };
  return (
    <SeatCard
      key={`${s.e.id}:${startAt ?? ""}`}
      variant="row"
      s={s}
      total={sl.totalOf(s)}
      left={sl.leftOf(s)}
      asks={fz.asks}
      coAsks={fz.co}
      saved={sl.saved}
      bench={sl.benchBySeat.get(s.e.id)}
      onSaved={sl.onSaved}
      open
      focus={false}
      startAt={startAt ?? null}
      onEdit={onEdit}
      onGone={(id, m) => (sl.setGone((g) => new Map(g).set(id, m)), onGone(id, m))}
    />
  );
}

export function Seats({
  seats,
  focus,
  infos,
  search = false,
  back = null,
}: {
  seats: SeatInfo[];
  focus: string | null;
  infos?: CoInfo[];
  /** Open on the search for seats the member held. */
  search?: boolean;
  /** From the zero-credits wall: the record the member was unlocking, and the way back to it. */
  back?: { name: string; go: () => void } | null;
}) {
  const ui = useUi();
  const me = ui.me;
  const sl = useSeatList(seats);
  const { gone, setGone, saved, frozen, order, byId, list, benchBySeat, onSaved, leftOf, totalOf, left, total, filled } = sl;
  // The seat view (seatsPage/seatEdit.ts): the seat opened from elsewhere arrives on its editor.
  const [editFirst] = useState(() => (focus && takeSeatEdit(focus) ? focus : null));
  // [google network] "We think you held these seats" is on the page: its card carries the page's one picture.
  const [guessing, setGuessing] = useState(false);
  // Where seats under their name came from (FIRST-1): ours were matched by name to work they published with us.
  const matched = list.filter((s) => s.e.source === "Published engagement" || s.e.source === "Member success story").length;
  const matchedLine = matched
    ? ` Merlin matched ${matched === list.length ? (matched === 1 ? "it" : "them") : `${matched} of them`} by name to the fractional work you published in the fractional directory.`
    : "";
  const waiting = useMemo(() => (infos ? waitingSeats(infos) : []), [infos]);
  // Evidence Bank (Close, the new look only): each seat's case, and a seat added during the visit starts its draft.
  const evOn = seatEvidenceOn(!!me.ui2, me.plan, me.soon);
  const seatIds = useMemo(() => list.map((s) => s.e.id), [list]);
  const cases = useSeatCases(seatIds, evOn);
  // One seat is open to start, so one question is on screen: the seat the member came for, else the first with something missing.
  const [open, setOpen] = useState<Set<string>>(() => {
    const first = seats.find((s) => s.missing.length + s.coMissing.length > 0) ?? seats[0];
    return new Set(focus ? [focus] : first ? [first.e.id] : []);
  });
  const folding = list.length > 1;

  useEffect(() => {
    if (!focus) return;
    setOpen((o) => (o.has(focus) ? o : new Set(o).add(focus)));
    const t = setTimeout(() => document.getElementById(`ys-${focus}`)?.scrollIntoView({ block: "start" }), 30);
    return () => clearTimeout(t);
  }, [focus]);
  // A seat added during the visit ("Add a seat you held") arrives open.
  const seen = useRef(new Set(seats.map((s) => s.e.id)));
  useEffect(() => {
    const fresh = seats.filter((s) => !seen.current.has(s.e.id)).map((s) => s.e.id);
    if (!fresh.length) return;
    for (const id of fresh) seen.current.add(id);
    setOpen((o) => new Set([...o, ...fresh]));
  }, [seats]);

  const room = earnRoom(me);
  const addSeat = () => ui.openAdd({ mine: true });

  // When an answer finishes the seat being worked on, the next seat with something missing opens.
  const openTodo = list.some((s) => (!folding || open.has(s.e.id)) && leftOf(s) > 0);
  const nextTodo = list.find((s) => leftOf(s) > 0)?.e.id ?? null;
  const lastLeft = useRef(left);
  useEffect(() => {
    const answered = left < lastLeft.current;
    lastLeft.current = left;
    if (answered && !openTodo && nextTodo) setOpen((o) => new Set(o).add(nextTodo));
  }, [left, openTodo, nextTodo]);

  const waitingList = waiting.length > 0 && (
    <section className="ys-wait" aria-labelledby="ys-wait-h">
      <h2 className="ys-wait-h" id="ys-wait-h">
        Waiting for another member to confirm
      </h2>
      <p className="ys-wait-p">
        You named yourself as the seat holder {waiting.length === 1 ? "on this seat" : "on these seats"}. Once another member confirms it, the seat moves up here and its locked facts open for you.
      </p>
      <ul className="ys-wait-list">
        {waiting.map(({ i, e }) => {
          const wfn = shown(e.cells.function);
          const wrole = shown(e.cells.role);
          return (
            <li key={e.id} className="ys-wait-row">
              <CoLink id={i.c.id} focus={e.id} className="ys-co" label={i.c.hidden ? "Open this company" : `Open ${i.c.name}`}>
                <CompanyLogo name={i.c.name} domain={i.c.iconDomain ?? i.domain} hidden={i.c.hidden} seed={i.c.id} />
                <span className="ys-co-name">{i.c.hidden ? <LockedName seed={i.c.id} /> : i.c.name}</span>
              </CoLink>
              <span className="ys-seat-what">
                {wfn && <span className="chip tp-fn">{wfn}</span>}
                {wrole && (
                  <span className="ys-role" title={wrole}>
                    {wrole}
                  </span>
                )}
              </span>
              <span className="ys-wait-tag">Waiting</span>
            </li>
          );
        })}
      </ul>
    </section>
  );

  const empty = list.length === 0 && gone.size === 0;
  // Seats on file under their name are being asked about above: the page never says there are none.
  const blank = empty && !me.foundSeats?.length && !me.seatAsk;
  // The search, at the top of the page (the whole page while nothing is under their name yet).
  const find = infos && <FindSeatsHere infos={infos} autoFocus={search} empty={blank} />;
  return (
    <div className="page-narrow ys-page">
      {/* With seats: the Nomad on its seat. With none, the empty state's own picture is the page's one. From the zero-credits wall, the way out leads back to the record they were unlocking. */}
      <PageHead title="Your seats" back={back ? { label: `Back to ${back.name}`, onClick: back.go } : undefined} art={!empty && !guessing ? <Prop name="seatYours" height={72} on="bg" ember /> : undefined} />
      {back && me.credits > 0 && (
        <div className="ys-backup" role="status">
          <span>
            You have <b className="num">{plural(me.credits, "credit")}</b> now.
          </span>
          <button type="button" className="btn btn-pine btn-sm" onClick={back.go}>
            Back to {back.name}
          </button>
        </div>
      )}
      {/* "Are these yours?": seats on file under their own name, theirs only once they claim them (lib/table.ts foundSeatsOf). */}
      <FoundSeats me={me} act={ui.act} onAdd={addSeat} />
      {/* [google network] Seats the member's calendar suggests they held: Confirm or Not a seat (nothing with RN_GOOGLE off, or before they connect). */}
      <SeatGuesses infos={infos ?? []} seats={seats} onShown={setGuessing} />
      {/* The roles in the member's own LinkedIn export (lib/linkedin): Confirm is the existing Add, Not a seat sets one aside. */}
      <ExportSeats act={ui.act} holder={me.name} />
      {/*
        One place in the page for the search, empty or not, so a seat claimed from an empty page keeps
        its client card (the page fills in under it instead of starting the search over).
      */}
      <div className={blank ? "empty-state card ys-empty" : "ys-find-top"}>
        {blank && (
          <>
            {!guessing && <Spot name="noSeats" size={128} ember />}
            <h2 className="t-section">{waiting.length ? "No seat is confirmed as yours yet" : "Merlin doesn't have a seat under your name yet"}</h2>
            <p>
              Type a client you worked with and Merlin lists the seats it found there. Claim yours, or add the one you held, and each answer you add earns a credit, {SEAT_YIELD}.
            </p>
          </>
        )}
        {find}
        <ServedWith />
        {blank && (
          <button type="button" className="tp-flink ys-empty-add" onClick={addSeat}>
            <IconPlus size={13} /> Add a seat with all its details
          </button>
        )}
      </div>
      {empty ? (
        waitingList
      ) : (
        <>
          <p className="ys-lead">
            Merlin has {plural(list.length, "seat")} under your name.{matchedLine} Each answer earns 1 credit and goes on the seat for other members. Your rate is the one thing you can
            keep private.{list.some((x) => x.e.pending) ? ` ${HELD_WORDS}` : ""}
          </p>
          <p className="ys-lead-sub">
            {me.nameHidden ? `Your name is hidden: other members see "${NAME_HIDDEN}" on your seats.` : seatNameWho(me.fractionals ?? null)} How you were found and the month a past seat ended open with the company. Your rate shows to members on Pro.
          </p>
          <HideNameSwitch className="ys-hidename" />
          <div className="ys-progress">
            <div className="ys-progress-box" role="status">
              <span className="ys-progress-n">
                {left > 0 ? (
                  <>
                    <strong className="num">
                      {filled} of {total}
                    </strong>{" "}
                    filled in
                  </>
                ) : (
                  <>
                    <span className="ys-check" aria-hidden>
                      <IconCheck size={11} />
                    </span>{" "}
                    All {total} filled in. Thank you.
                  </>
                )}
              </span>
              <span className="ys-progress-r">
                {left === 0
                  ? ""
                  : room
                    ? `${plural(left, "answer")} left · up to ${plural(Math.min(room, left), "credit")} today`
                    : `You've earned today's ${me.earnCap} credits. Answers still save, and you can earn again ${atTime(me.earnResetsAt)}.`}
              </span>
              <span className="ys-bar" aria-hidden>
                <span style={{ width: `${total ? Math.round((filled / total) * 100) : 100}%` }} />
              </span>
            </div>
          </div>
          {order.current.map((id) => {
            const note = gone.get(id);
            if (note !== undefined)
              return (
                <p key={id} className="ys-gone" role="status">
                  <span className="ys-check" aria-hidden>
                    <IconCheck size={11} />
                  </span>
                  <span>{note || "Got it. That seat is no longer linked to you."}</span>
                </p>
              );
            const s = byId.get(id);
            if (!s) return null;
            const fz = frozen.current.get(s.e.id) ?? { asks: s.missing, co: s.coMissing };
            return (
              <Fragment key={s.e.id}>
              <SeatCard
                s={s}
                total={totalOf(s)}
                left={leftOf(s)}
                asks={fz.asks}
                coAsks={fz.co}
                saved={saved}
                bench={benchBySeat.get(s.e.id)}
                onSaved={onSaved}
                open={!folding || open.has(s.e.id)}
                onToggle={
                  folding
                    ? () =>
                        setOpen((o) => {
                          const n = new Set(o);
                          if (!n.delete(s.e.id)) n.add(s.e.id);
                          return n;
                        })
                    : undefined
                }
                focus={focus === s.e.id}
                editFirst={editFirst === s.e.id}
                onGone={(gid, message) => setGone((g) => new Map(g).set(gid, message))}
              />
              {evOn && <SeatCaseLine seatId={s.e.id} status={cases?.get(s.e.id)} openPage={(p) => ui.openPage(p as never)} name={s.i.c.hidden ? "this company" : s.i.c.name} />}
              </Fragment>
            );
          })}
          {waitingList}
          <button type="button" className="btn ys-addseat" onClick={addSeat}>
            <IconPlus size={14} /> Add a seat that isn&apos;t here
          </button>
        </>
      )}
    </div>
  );
}
