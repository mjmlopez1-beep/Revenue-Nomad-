"use client";

/**
 * One question to a page: why a deal ended, when to check back, when to be reminded, how a call went, when the next one is, who
 * is on a deal, which targets to start with, and the member's intros. Big answers, one box at most, one button that says what
 * it does. What is missing is said above that button; the button itself never goes quiet.
 */
import { useEffect, useRef, useState } from "react";
import { START_WITH, backDays, boardLine, callDays, facesOf, remindDays, toStart, type DayChoice } from "@/lib/pipeToday";
import { callOf, dayNear, daysFrom, factsOf, onDay, stepCard } from "@/lib/dealNext";
import { plusDays, sameDay } from "@/lib/money";
import { CALL_HOW, CALL_WORDS, CHANGED, LOST_WHY, LOST_WORDS, MAIN_PERSON, isOpen, shortDay, type CallHow, type IntroRec, type LostWhy, type PipelineRec } from "@/lib/pipeline";
import { useToast } from "../../../../../ui/shared";
import { openConversation } from "../../../../Messages";
import { loadPipeline } from "../../../../pipelineStore";
import { CoTile } from "../../CoTile";
import { Av } from "../../parts";
import { useDraft } from "./drafts";
import { AtMost, Big, CardBox, Choices, Page, Say, TickRow, WordsIn, useMore, type TapItem } from "./kit";
import { Dock } from "./keyboard";
import { Mark, firstOf, nameOf, useHost, useTitle, type P2Act } from "./host";

export interface Ask {
  back: string | null;
  onBack: () => void;
}
/**
 * One question's form. What the member typed is kept until it is saved (drafts.ts), so a tap beside it loses nothing. `needs`:
 * what is missing, in its own words: said by the first tap on Save, gone the moment it is answered. What the server said goes
 * when an answer changes. `run` is true when it was saved and this form is still the one on the screen: only it closes itself.
 */
export function useForm<T extends object>(at: string, start: T, o: { base?: Record<string, unknown>; needs?: (v: T) => readonly (string | false)[] } = {}) {
  const h = useHost();
  const toast = useToast();
  const d = useDraft(at, start, o.base);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const needs = o.needs?.(d.v) ?? [];
  const now = JSON.stringify(d.v);
  const [said, setSaid] = useState<{ t: string; at?: string } | null>(null);
  const run = async (a: P2Act): Promise<boolean> => {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    setSaid(null);
    d.take();
    const r = await h.act(a, { key: `form:${at}:${d.tap}`, quiet: true });
    sending.current = false;
    if (r.ok) {
      d.done();
      setBusy(false);
      return here.current;
    }
    // Changed on another device: the page draws the deal as it is now, and what was typed is still there to save.
    const moved = r.message === CHANGED;
    if (moved) {
      await loadPipeline(true);
      await new Promise((go) => setTimeout(go, 0));
    }
    d.giveBack(moved);
    setBusy(false);
    if (here.current) setSaid({ t: r.message, at: now });
    else toast(r.message, true);
    return false;
  };
  /** Something is still missing: true, and the line says what. */
  const lacks = (): boolean => {
    const t = needs.find((n): n is string => !!n);
    if (t) setSaid({ t });
    return !!t;
  };
  const err = said && (said.at === undefined ? needs.includes(said.t) : said.at === now) ? said.t : null;
  return { h, v: d.v, put: d.put, was: d.was, tap: d.tap, err, busy, run, lacks };
}

/** How far ahead a day can be picked: the server's own limit (lib/pipeline.ts cleanAhead). */
const YEARS_AHEAD = 3;
/** The day picked: one of the buttons, or "pick" with its own day. */
interface OnDay {
  on: string | null;
  day: string;
}
/** A few days as big buttons, and "Pick a day" with the phone's own calendar. */
export function Days({ choices, on, day, put, from, today, label, cols }: OnDay & { choices: readonly DayChoice[]; put: (v: Partial<OnDay>) => void; /** The first day that can be picked. */ from: string; today: string; label: string; cols?: 2 | 3 | 4 }) {
  return (
    <>
      <Choices label={label} cols={cols} items={[...choices.map((c) => ({ k: c.k, t: c.t })), { k: "pick", t: "Pick a day" }]} on={on} set={(k) => put({ on: k })} />
      {on === "pick" && <input className="pn-in" type="date" aria-label="Pick a day" value={day} min={from} max={sameDay(today, YEARS_AHEAD * 12)} onChange={(e) => put({ day: e.target.value })} />}
    </>
  );
}
/** Which button a day already saved stands on. */
const kOf = (choices: readonly DayChoice[], day: string | null | undefined) => (day ? (choices.find((c) => c.day === day)?.k ?? "pick") : null);
const dayOn = (choices: readonly DayChoice[], on: string | null, day: string) => (on === "pick" ? day || null : (choices.find((c) => c.k === on)?.day ?? null));

const LOST = LOST_WHY.map((k) => ({ k, t: LOST_WORDS[k] }));
export function LosePage({ r, why: why0, back, onBack }: Ask & { r: PipelineRec; why?: LostWhy }) {
  const { today } = useHost().x;
  /** Closed already: this changes what was said, and nothing else. */
  const shut = r.stage === "lost" || r.stage === "notnow";
  const days = backDays(today);
  const own = shut && r.backOn && r.backOn > today && !days.some((d) => d.day === r.backOn) ? [{ k: "own", t: shortDay(r.backOn), day: r.backOn }] : [];
  const all = [...own, ...days];
  const { h, v, put, err, busy, run } = useForm<{ why: LostWhy | null; when: string }>(`${r.id}:lose`, {
    why: why0 ?? (r.lostWhy && r.lostWhy !== "cleared" ? r.lostWhy : null),
    when: shut && r.never ? "never" : own.length ? "own" : (shut && days.find((d) => d.day === r.backOn)?.k) || days[days.length - 1].k,
  });
  const { why, when } = v;
  const save = async () => {
    const ok = await run({ type: "pipeline.lose", id: r.id, from: r.stage, ...(r.stage === "lost" ? {} : { stage: "lost" }), why, ...(when === "never" ? { never: true } : { backOn: (all.find((d) => d.k === when) ?? days[days.length - 1]).day }) });
    if (ok) shut ? h.step() : h.shut();
  };
  return (
    <Page back={back} onBack={onBack} title={`Why did ${nameOf(r)} end?`}>
      <Choices label="Why it ended" items={LOST} on={why} set={(k) => put({ why: why === k ? null : (k as LostWhy) })} />
      <CardBox title={`Check back with ${nameOf(r)}?`} cls="pn-askcard">
        <Choices label="When to check back" cols={all.length > 2 ? 4 : 3} items={[...all, { k: "never", t: "Never" }]} on={when} set={(k) => put({ when: k })} />
        {when === "never" && <p className="pn-hint">Merlin won&apos;t suggest {nameOf(r)} again.</p>}
      </CardBox>
      <Say>{err}</Say>
      <Big busy={busy} onClick={() => void save()}>
        {shut ? "Save" : "Close deal"}
      </Big>
    </Page>
  );
}

/** Not now, with the day it comes back; or another day for one that is closed. */
export function HoldPage({ r, back, onBack }: Ask & { r: PipelineRec }) {
  const { today } = useHost().x;
  const live = isOpen(r.stage) || r.stage === "quiet";
  const days = backDays(today, [1, 3, 6]);
  const had = !live && r.backOn && r.backOn > today ? r.backOn : null;
  const { h, v, put, err, busy, run, lacks } = useForm<OnDay>(`${r.id}:hold`, { on: kOf(days, had) ?? (live ? days[1].k : null), day: had ?? "" }, { needs: (d) => [!dayOn(days, d.on, d.day) && "Pick the day first."] });
  const at = dayOn(days, v.on, v.day);
  const save = async () => {
    if (lacks() || !at) return;
    if (await run({ type: "pipeline.lose", id: r.id, from: r.stage, ...(live ? { stage: "notnow" } : {}), backOn: at })) live ? h.shut() : h.step();
  };
  return (
    <Page back={back} onBack={onBack} title={`When should you check back with ${nameOf(r)}?`}>
      <Days label="When to check back" choices={days} {...v} put={put} from={plusDays(today, 1)} today={today} />
      <Say>{err}</Say>
      <Big busy={busy} onClick={() => void save()}>
        {live ? "Put on hold" : at ? `Check back ${onDay(at, today)}` : "Save the day"}
      </Big>
    </Page>
  );
}

const REMIND_CHARS = 200;
const CALL_CHARS = 1000;
export function RemindPage({ r, back, onBack }: Ask & { r: PipelineRec }) {
  const { today } = useHost().x;
  const days = remindDays(today);
  const had = r.remind && r.remind.day >= today ? r.remind : null;
  const { h, v, put, err, busy, run, lacks } = useForm<OnDay & { text: string }>(`${r.id}:remind`, { on: kOf(days, had?.day) ?? days[0].k, day: had?.day ?? "", text: r.remind?.text ?? "" }, { needs: (d) => [!dayOn(days, d.on, d.day) && "Pick the day first."] });
  const { text } = v;
  const at = dayOn(days, v.on, v.day);
  const who = firstOf(r);
  const save = async () => {
    if (lacks() || !at) return;
    if (await run({ type: "pipeline.remind", id: r.id, day: at, text: text.trim() || null })) h.step();
  };
  return (
    <Page back={back} onBack={onBack} title="When should Merlin remind you?">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Days label="When to be reminded" choices={days} on={v.on} day={v.day} put={put} from={today} today={today} />
        <input className="pn-in" aria-label="What do you need to do?" value={text} maxLength={REMIND_CHARS} placeholder={`What to do, like call ${who ?? nameOf(r)}`} onChange={(e) => put({ text: e.target.value })} />
        <AtMost value={text} max={REMIND_CHARS} />
        <Dock>
          <Say>{err}</Say>
          <Big type="submit" busy={busy}>
            {at ? `Remind me ${daysFrom(today, at) < 7 ? dayNear(at, today) : onDay(at, today)}` : "Remind me"}
          </Big>
        </Dock>
      </form>
      {r.remind && (
        <Big soft busy={busy} onClick={() => void run({ type: "pipeline.remind", id: r.id, day: null }).then((ok) => ok && h.step())}>
          Remove the reminder
        </Big>
      )}
    </Page>
  );
}

const CALLS = CALL_HOW.map((k) => ({ k, t: CALL_WORDS[k] }));
export function CallPage({ r, back, onBack }: Ask & { r: PipelineRec }) {
  const { h, v, put, tap, err, busy, run, lacks } = useForm<{ how: CallHow | null; text: string }>(`${r.id}:call`, { how: null, text: "" }, { needs: (d) => [!d.how && "Pick how the call went."] });
  const { how, text } = v;
  const who = firstOf(r) ?? r.name;
  const save = async () => {
    if (lacks() || !how) return;
    const won = r.stage === "won";
    if (!(await run({ type: "pipeline.call", id: r.id, how, tap, ...(text.trim() ? { text: text.trim() } : {}) }))) return;
    // The one thing each answer leads to: a win or its price, the next call, why it ended.
    if (won || how === "proposal" || how === "time") h.step();
    else if (how === "yes") h.step(), h.sheet({ k: "yes", id: r.id });
    else if (how === "nofit") h.swap({ k: "lose", id: r.id, why: "fit" });
    else h.swap({ k: "meet", id: r.id, next: true });
  };
  return (
    <Page back={back} onBack={onBack} title={who ? `How did the call with ${who} go?` : "How did your call go?"}>
      <Choices label="How the call went" items={CALLS} on={how} set={(k) => put({ how: k as CallHow })} />
      <WordsIn label="What they said" value={text} max={CALL_CHARS} placeholder="What they said" set={(t) => put({ text: t })} />
      <Dock>
        <Say>{err}</Say>
        <Big busy={busy} onClick={() => void save()}>
          Save call
        </Big>
      </Dock>
    </Page>
  );
}

export function MeetPage({ r, next, back, onBack }: Ask & { r: PipelineRec; next?: boolean }) {
  const { today, min } = useHost().x;
  const days = callDays(today);
  const call = callOf(r, today, min);
  const had = !next && call && !call.past ? call : null;
  const { h, v, put, err, busy, run, lacks } = useForm<OnDay & { time: string }>(`${r.id}:meet`, { on: kOf(days, had?.day), day: had?.day ?? "", time: had?.time ?? "" }, { needs: (d) => [!dayOn(days, d.on, d.day) && "Pick the day of the call."] });
  const { time } = v;
  const at = dayOn(days, v.on, v.day);
  const who = firstOf(r) ?? r.name;
  const save = async () => {
    if (lacks() || !at) return;
    if (await run({ type: "pipeline.meet", id: r.id, day: at, time: time || null })) h.step();
  };
  return (
    <Page back={back} onBack={onBack} title={next ? "When is the next call?" : who ? `When is the call with ${who}?` : "When is the call?"}>
      <Days label="The day of the call" choices={days} on={v.on} day={v.day} put={put} from={today} today={today} />
      <label className="pn-lb">
        <span>Time</span>
        <input className="pn-in" type="time" value={time} onChange={(e) => put({ time: e.target.value })} />
      </label>
      <Say>{err}</Say>
      <Big busy={busy} onClick={() => void save()}>
        Set the call
      </Big>
      {next ? (
        <Big soft busy={busy} onClick={h.step}>
          Skip for now
        </Big>
      ) : (
        r.meet && (
          <Big soft busy={busy} onClick={() => void run({ type: "pipeline.meet", id: r.id, day: null }).then((ok) => ok && h.step())}>
            Remove the call
          </Big>
        )
      )}
    </Page>
  );
}

export function PersonPage({ r, who, back, onBack }: Ask & { r: PipelineRec; who?: string }) {
  const faces = facesOf(r);
  const p = who ? faces.find((f) => f.id === who) : undefined;
  const { h, v, put, tap, err, busy, run, lacks } = useForm(`${r.id}:person:${who ?? "new"}`, { name: p?.name ?? "", role: p?.role ?? "", decides: !!p?.decides }, { needs: (d) => [!d.name.trim() && "Type their name."] });
  const { name, role, decides } = v;
  const first = name.trim().split(/\s+/)[0];
  /** Who this page was opened for: the server changes no one else. */
  const [seen] = useState(p ? { person: p.id, was: p.name } : null);
  const save = async () => {
    if (lacks()) return;
    if (await run({ type: "pipeline.person", id: r.id, ...(seen ?? { tap }), name: name.trim(), role: role.trim() || null, decides })) h.step();
  };
  return (
    <Page back={back} onBack={onBack} title={p ? `Change ${p.name ?? p.role}.` : faces.length ? `Who else is at ${nameOf(r)}?` : `Who makes the call at ${nameOf(r)}?`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="pn-lb">
          <span>Their name</span>
          <input className="pn-in" autoComplete="off" value={name} maxLength={80} placeholder="Marcus Bell" onChange={(e) => put({ name: e.target.value })} />
        </label>
        <label className="pn-lb">
          <span>Their job title</span>
          <input className="pn-in" autoComplete="off" value={role} maxLength={80} placeholder="COO" onChange={(e) => put({ role: e.target.value })} />
        </label>
        <ul className="pn-ticks">
          <TickRow name={`${first || "This person"} decides`} line="They'll tell you yes or no." on={decides} onTap={() => put({ decides: !decides })} />
        </ul>
        <Dock>
          <Say>{err}</Say>
          <Big type="submit" busy={busy}>
            {p ? "Save" : first ? `Add ${first}` : "Add them"}
          </Big>
        </Dock>
        {p && p.id !== MAIN_PERSON && p.name && (
          <Big soft busy={busy} onClick={() => void run({ type: "pipeline.person", id: r.id, ...seen!, main: true }).then((ok) => ok && h.step())}>
            Make {p.name.split(/\s+/)[0]} the main person
          </Big>
        )}
        {p && (
          <Big danger busy={busy} onClick={() => void run({ type: "pipeline.person", id: r.id, ...seen!, remove: true }).then((ok) => ok && h.step())}>
            Remove from this deal
          </Big>
        )}
      </form>
    </Page>
  );
}

/** Rows of targets shown before "See 9 more". */
const PICK_SHOWS = 8;
/**
 * "Pick 3": three are ticked for the member (someone can open the door, a name to write to), and they can change them. Then each
 * one's first note, one after the other. `ids`: the three they started with.
 */
export function PickPage({ ids, back, onBack }: Ask & { ids?: string[] }) {
  const h = useHost();
  const title = useTitle();
  const list = toStart(h.deals, h.x);
  const n = Math.min(START_WITH, list.length);
  const [on, setOn] = useState<string[]>(() => list.slice(0, START_WITH).map((r) => r.id));
  const [err, setErr] = useState<string | null>(null);
  const { shown, left, more } = useMore(list, PICK_SHOWS);
  if (ids) return <WriteRows ids={ids} back={back} onBack={onBack} />;
  const picked = on.filter((id) => list.some((r) => r.id === id));
  const tap = (id: string) => {
    const has = picked.includes(id);
    if (!has && picked.length >= START_WITH) return setErr(`Pick up to ${START_WITH}. Unselect one first.`);
    setErr(null);
    setOn(has ? picked.filter((x) => x !== id) : [...picked, id]);
  };
  return (
    <Page back={back} onBack={onBack} title={n > 1 ? `Pick ${n} to write to first` : "Who do you want to write to first?"}>
      <ul className="pn-ticks">
        {shown.map((r) => {
          const [way, line] = [h.head(r.company), boardLine(r, h.x)];
          return <TickRow key={r.id} mark={<Mark r={r} s={36} />} name={title(r)} line={way ?? line.text} hot={!way && line.hot} on={picked.includes(r.id)} onTap={() => tap(r.id)} />;
        })}
      </ul>
      {left > 0 && (
        <button type="button" className="pn-link pn-seemore" onClick={more}>
          See {left} more
        </button>
      )}
      <Say>{err}</Say>
      <Big onClick={() => (picked.length ? h.swap({ k: "pick", ids: picked }) : setErr("Pick who to start with."))}>{picked.length > 1 ? `Start with these ${picked.length}` : "Start with this one"}</Big>
    </Page>
  );
}
function WriteRows({ ids, back, onBack }: Ask & { ids: string[] }) {
  const h = useHost();
  const title = useTitle();
  const rows = ids.map((id) => h.deal(id)).filter((r): r is PipelineRec => !!r);
  const out = (r: PipelineRec) => r.stage !== "reach" || (!!r.intro && r.intro.status !== "declined");
  const left = rows.filter((r) => !out(r)).length;
  const next = rows.find((r) => !out(r));
  return (
    <Page back={back} onBack={onBack} title={!left ? "Your first notes are sent." : left === 1 ? "Write your first note." : `Write ${left} first notes.`}>
      <section className="pn-card">
        <ul className="pn-rows is-stack">
          {rows.map((r) => {
            const say = stepCard(factsOf(r, { today: h.x.today, way: h.x.way?.(r.company) ?? null }), r.name);
            return (
              <li key={r.id}>
                <div className="pn-row">
                  <button type="button" className="pn-row-open" data-deal={r.id} onClick={() => h.go({ k: "deal", id: r.id })}>
                    <Mark r={r} />
                    <span className="pn-row-t">
                      <b>{title(r)}</b>
                      {out(r) && <small>{r.stage === "reach" ? "Request sent" : "Note sent"}</small>}
                    </span>
                  </button>
                  {!out(r) && (
                    <button type="button" className={`m-btn ${r === next ? "m-btn-primary" : "m-btn-secondary"}`} aria-label={`${say.button}: ${title(r)}`} onClick={() => h.tap(r.name === null ? "open" : "first", r)}>
                      {say.button}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {left ? (
        <button type="button" className="pn-link pn-later" onClick={h.shut}>
          {left < rows.length ? "Do the rest later" : "Do these later"}
        </button>
      ) : (
        <Big onClick={h.shut}>Back to Pipeline</Big>
      )}
    </Page>
  );
}

/** An ask of the member's own that nobody has answered. */
const unanswered = (x: IntroRec) => x.side === "asked" && x.status === "asked" && !x.repliedAt;
/** Intros the member asked for, and ones asked of them: what still waits first, the longest wait at the top. */
export function IntrosPage({ back, onBack }: Ask) {
  const h = useHost();
  const n = h.view.intros.filter(unanswered).length;
  const open = (x: IntroRec) => x.status === "asked";
  const rows = [...h.view.intros].sort((a, b) => Number(open(b)) - Number(open(a)) || (open(a) ? a.askedAt.localeCompare(b.askedAt) : b.askedAt.localeCompare(a.askedAt)));
  const { shown, left, more } = useMore(rows, 10);
  return (
    <Page back={back} onBack={onBack} title={n ? `${n.toLocaleString("en-US")} intro ${n === 1 ? "request has" : "requests have"} no answer yet.` : "Your intros."}>
      {shown.map((x) => (
        <IntroCard key={x.id} x={x} />
      ))}
      {left > 0 && (
        <Big soft onClick={more}>
          See {left} more
        </Big>
      )}
    </Page>
  );
}
function IntroCard({ x }: { x: IntroRec }) {
  const h = useHost();
  const mine = x.side === "asked";
  const first = x.who.split(/\s+/)[0];
  const to = x.company ? ` to ${x.name ?? "a company you haven't opened"}` : null;
  const ago = (iso: string) => ((n) => (n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`))(daysFrom(h.x.day(iso), h.x.today));
  const mark = (status: "made" | "declined") => void h.act({ type: "pipeline.introMark", id: x.id, status }, { key: x.id });
  const talk = x.conversation ? () => openConversation(h.c.openPage, x.conversation!) : null;
  const open = x.company ? () => h.c.openCompany(x.company!) : undefined;
  // The draft Today has for it, while its deal still waits on this ask; else the conversation it was asked in.
  const deal = x.entry ? h.deal(x.entry) : undefined;
  const nudge = deal?.intro?.id === x.id && deal.intro.status === "asked" && isOpen(deal.stage) ? () => h.write(deal) : talk;
  const waits = x.status === "asked";
  const back = waits && mine && !!x.repliedAt;
  const taps: TapItem[] = !waits
    ? []
    : mine
      ? [...(back && talk ? [{ t: "Read the answer", go: talk }] : nudge ? [{ t: `Nudge ${first}`, go: nudge }] : []), { t: `${first} did`, go: () => mark("made") }, { t: `${first} said no`, go: () => mark("declined") }]
      : [
          { t: "I made it", go: () => mark("made") },
          { t: "I can't help", go: () => mark("declined") },
        ];
  const title =
    waits && mine ? (to ? `Did ${x.who} introduce you to ${x.name ?? "a company you haven't opened"}?` : `Did ${x.who} introduce you to anyone?`)
    : waits ? `${x.who} asked you for an intro${to ?? ""}.`
    : x.status === "made" ? (mine ? `${x.who} introduced you${to ?? ""}.` : `You introduced ${x.who}${to ?? ""}.`)
    : mine ? `${x.who} said no to an intro${to ?? ""}.` : `You said no to an intro for ${x.who}.`;
  return (
    <CardBox
      id={`intro:${x.id}`}
      lab={back ? `Answered ${ago(x.repliedAt!)}` : waits ? `Asked ${ago(x.askedAt)}` : x.status === "made" ? `Made ${ago(x.madeAt ?? x.askedAt)}` : `Asked ${ago(x.askedAt)}`}
      tone={!waits ? "quiet" : back || !mine ? "hot" : "due"}
      mark={
        x.company ? (
          <button type="button" className="pn-mark" aria-label={x.name ? `Open ${x.name}` : "Open this company"} onClick={open}>
            <CoTile i={h.c.byId.get(x.company) ?? null} name={x.name ?? "Locked company"} s={42} />
          </button>
        ) : (
          <span className="pn-mark">
            <Av name={x.who} s={42} />
          </span>
        )
      }
      title={title}
      line={mine && x.status === "made" && x.won ? "You won the deal." : undefined}
      busy={h.busy(x.id)}
      taps={taps}
    />
  );
}
