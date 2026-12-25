"use client";

/**
 * One question to a page: why a deal ended, when to check back, when to be reminded, how a call went, when the next one is, who
 * is on a deal, which targets to start with, and the member's intros. Big answers, one box at most, one button that says what
 * it does. What is missing is said above that button; the button itself never goes quiet.
 */
import { useState } from "react";
import { START_WITH, backDays, boardLine, callDays, facesOf, remindDays, toStart, type DayChoice } from "@/lib/pipeToday";
import { callOf, dayNear, daysFrom, factsOf, onDay, stepCard } from "@/lib/dealNext";
import { plusDays, sameDay } from "@/lib/money";
import { CALL_HOW, CALL_WORDS, LOST_WHY, LOST_WORDS, MAIN_PERSON, isOpen, shortDay, type CallHow, type IntroRec, type LostWhy, type PipelineRec } from "@/lib/pipeline";
import { openConversation } from "../../../../Messages";
import { CoMark } from "../../parts";
import { Big, CardBox, Choices, Page, Say, TickRow, useMore } from "./kit";
import { Mark, firstOf, nameOf, titleOf, useHost, type P2Act } from "./host";

export interface Ask {
  back: string | null;
  onBack: () => void;
}
/**
 * Running a page's own action, and the one line above its button. What is missing (`needs`, in its own words) is said by the
 * first tap on Save and goes the moment it is answered. What the server said about the `answers` goes when one of them changes.
 */
export function useForm(answers: readonly unknown[] = [], needs: readonly (string | false)[] = []) {
  const h = useHost();
  const now = JSON.stringify(answers);
  const [said, setSaid] = useState<{ t: string; at?: string } | null>(null);
  const run = async (a: P2Act): Promise<boolean> => {
    setSaid(null);
    const r = await h.act(a, { key: "page", quiet: true });
    if (!r.ok) setSaid({ t: r.message, at: now });
    return r.ok;
  };
  /** Something is still missing: true, and the line says what. */
  const lacks = (): boolean => {
    const t = needs.find((n): n is string => !!n);
    if (t) setSaid({ t });
    return !!t;
  };
  const err = said && (said.at === undefined ? needs.includes(said.t) : said.at === now) ? said.t : null;
  return { h, err, busy: h.busy("page"), run, lacks };
}

/** How far ahead a day can be picked: the server's own limit (lib/pipeline.ts cleanAhead). */
const YEARS_AHEAD = 3;
/** A few days as big buttons, and "Pick a day" with the phone's own calendar. */
export function Days({ choices, on, set, day, setDay, from, today, label, cols }: { choices: readonly DayChoice[]; on: string | null; set: (k: string) => void; day: string; setDay: (d: string) => void; /** The first day that can be picked. */ from: string; today: string; label: string; cols?: 2 | 3 | 4 }) {
  return (
    <>
      <Choices label={label} cols={cols} items={[...choices.map((c) => ({ k: c.k, t: c.t })), { k: "pick", t: "Pick a day" }]} on={on} set={set} />
      {on === "pick" && <input className="pn-in" type="date" aria-label="Pick a day" value={day} min={from} max={sameDay(today, YEARS_AHEAD * 12)} onChange={(e) => setDay(e.target.value)} />}
    </>
  );
}
/** Which button a day already saved stands on. */
const kOf = (choices: readonly DayChoice[], day: string | null | undefined) => (day ? (choices.find((c) => c.day === day)?.k ?? "pick") : null);
export const dayOn = (choices: readonly DayChoice[], on: string | null, day: string) => (on === "pick" ? day || null : (choices.find((c) => c.k === on)?.day ?? null));

const LOST = LOST_WHY.map((k) => ({ k, t: LOST_WORDS[k] }));
export function LosePage({ r, why: why0, back, onBack }: Ask & { r: PipelineRec; why?: LostWhy }) {
  const { today } = useHost().x;
  /** Closed already: this changes what was said, and nothing else. */
  const shut = r.stage === "lost" || r.stage === "notnow";
  const days = backDays(today);
  const own = shut && r.backOn && r.backOn > today && !days.some((d) => d.day === r.backOn) ? [{ k: "own", t: shortDay(r.backOn), day: r.backOn }] : [];
  const [why, setWhy] = useState<LostWhy | null>(why0 ?? (r.lostWhy && r.lostWhy !== "cleared" ? r.lostWhy : null));
  const [when, setWhen] = useState<string>(shut && r.never ? "never" : own.length ? "own" : (shut && days.find((d) => d.day === r.backOn)?.k) || days[days.length - 1].k);
  const all = [...own, ...days];
  const { h, err, busy, run } = useForm([why, when]);
  const save = async () => {
    const never = when === "never";
    const ok = await run({ type: "pipeline.lose", id: r.id, ...(r.stage === "lost" ? {} : { stage: "lost" }), why, ...(never ? { never: true } : { backOn: all.find((d) => d.k === when)!.day }) });
    if (ok) shut ? h.step() : h.shut();
  };
  return (
    <Page back={back} onBack={onBack} title={`Why did ${nameOf(r)} end?`}>
      <Choices label="Why it ended" items={LOST} on={why} set={(k) => setWhy(why === k ? null : (k as LostWhy))} />
      <CardBox title={`Check back with ${nameOf(r)}?`} cls="pn-askcard">
        <Choices label="When to check back" cols={all.length > 2 ? 4 : 3} items={[...all, { k: "never", t: "Never" }]} on={when} set={setWhen} />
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
  const [on, setOn] = useState<string | null>(kOf(days, had) ?? (live ? days[1].k : null));
  const [day, setDay] = useState(had ?? "");
  const at = dayOn(days, on, day);
  const { h, err, busy, run, lacks } = useForm([at], [!at && "Pick the day first."]);
  const save = async () => {
    if (lacks() || !at) return;
    if (await run({ type: "pipeline.lose", id: r.id, ...(live ? { stage: "notnow" } : {}), backOn: at })) live ? h.shut() : h.step();
  };
  return (
    <Page back={back} onBack={onBack} title={`When do you check back with ${nameOf(r)}?`}>
      <Days label="When to check back" choices={days} on={on} set={setOn} day={day} setDay={setDay} from={plusDays(today, 1)} today={today} />
      <Say>{err}</Say>
      <Big busy={busy} onClick={() => void save()}>
        {live ? "Put on hold" : at ? `Check back ${onDay(at, today)}` : "Save the day"}
      </Big>
    </Page>
  );
}

export function RemindPage({ r, back, onBack }: Ask & { r: PipelineRec }) {
  const { today } = useHost().x;
  const days = remindDays(today);
  const had = r.remind && r.remind.day >= today ? r.remind : null;
  const [on, setOn] = useState<string | null>(kOf(days, had?.day) ?? days[0].k);
  const [day, setDay] = useState(had?.day ?? "");
  const [text, setText] = useState(r.remind?.text ?? "");
  const at = dayOn(days, on, day);
  const who = firstOf(r);
  const { h, err, busy, run, lacks } = useForm([at, text], [!at && "Pick the day first."]);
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
        <Days label="When to be reminded" choices={days} on={on} set={setOn} day={day} setDay={setDay} from={today} today={today} />
        <input className="pn-in" aria-label="What to do that day" value={text} maxLength={200} placeholder={`What to do, like call ${who ?? nameOf(r)}`} onChange={(e) => setText(e.target.value)} />
        <Say>{err}</Say>
        <Big type="submit" busy={busy}>
          {at ? `Remind me ${daysFrom(today, at) < 7 ? dayNear(at, today) : onDay(at, today)}` : "Remind me"}
        </Big>
      </form>
      {r.remind && (
        <Big soft busy={busy} onClick={() => void run({ type: "pipeline.remind", id: r.id, day: null }).then((ok) => ok && h.step())}>
          Take off the reminder
        </Big>
      )}
    </Page>
  );
}

const CALLS = CALL_HOW.map((k) => ({ k, t: CALL_WORDS[k] }));
export function CallPage({ r, back, onBack }: Ask & { r: PipelineRec }) {
  const [how, setHow] = useState<CallHow | null>(null);
  const [text, setText] = useState("");
  const { h, err, busy, run, lacks } = useForm([how, text], [!how && "Pick how the call went."]);
  const who = firstOf(r) ?? r.name;
  const save = async () => {
    if (lacks() || !how) return;
    const won = r.stage === "won";
    if (!(await run({ type: "pipeline.call", id: r.id, how, ...(text.trim() ? { text: text.trim() } : {}) }))) return;
    // The one thing each answer leads to: a win or its price, the next call, why it ended.
    if (won || how === "proposal" || how === "time") h.step();
    else if (how === "yes") h.step(), h.sheet({ k: "yes", id: r.id });
    else if (how === "nofit") h.swap({ k: "lose", id: r.id, why: "fit" });
    else h.swap({ k: "meet", id: r.id, next: true });
  };
  return (
    <Page back={back} onBack={onBack} title={who ? `How did the call with ${who} go?` : "How did your call go?"}>
      <Choices label="How the call went" items={CALLS} on={how} set={(k) => setHow(k as CallHow)} />
      <textarea className="pn-in" aria-label="What they said" value={text} maxLength={1000} placeholder="What did they say? Only you see it." onChange={(e) => setText(e.target.value)} />
      <Say>{err}</Say>
      <Big busy={busy} onClick={() => void save()}>
        Save call
      </Big>
    </Page>
  );
}

export function MeetPage({ r, next, back, onBack }: Ask & { r: PipelineRec; next?: boolean }) {
  const { today } = useHost().x;
  const days = callDays(today);
  const call = callOf(r, today);
  const had = !next && call && !call.past ? call : null;
  const [on, setOn] = useState<string | null>(kOf(days, had?.day));
  const [day, setDay] = useState(had?.day ?? "");
  const [time, setTime] = useState(had?.time ?? "");
  const at = dayOn(days, on, day);
  const who = firstOf(r) ?? r.name;
  const { h, err, busy, run, lacks } = useForm([at, time], [!at && "Pick the day of the call."]);
  const save = async () => {
    if (lacks() || !at) return;
    if (await run({ type: "pipeline.meet", id: r.id, day: at, time: time || null })) h.step();
  };
  return (
    <Page back={back} onBack={onBack} title={next ? "When is the next call?" : who ? `When is the call with ${who}?` : "When is the call?"}>
      <Days label="The day of the call" choices={days} on={on} set={setOn} day={day} setDay={setDay} from={today} today={today} />
      <label className="pn-lb">
        <span>What time? You can leave this empty.</span>
        <input className="pn-in" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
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
            Take off the call
          </Big>
        )
      )}
    </Page>
  );
}

export function PersonPage({ r, who, back, onBack }: Ask & { r: PipelineRec; who?: string }) {
  const faces = facesOf(r);
  const p = who ? faces.find((f) => f.id === who) : undefined;
  const [name, setName] = useState(p?.name ?? "");
  const [role, setRole] = useState(p?.role ?? "");
  const [decides, setDecides] = useState(!!p?.decides);
  const first = name.trim().split(/\s+/)[0];
  const { h, err, busy, run, lacks } = useForm([name, role, decides], [!name.trim() && "Type their name."]);
  const save = async () => {
    if (lacks()) return;
    if (await run({ type: "pipeline.person", id: r.id, ...(p ? { person: p.id } : {}), name: name.trim(), role: role.trim() || null, decides })) h.step();
  };
  return (
    <Page back={back} onBack={onBack} title={p ? `Change ${p.name ?? p.role}.` : faces.length ? `Who else is at ${nameOf(r)}?` : `Who decides at ${nameOf(r)}?`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="pn-lb">
          <span>Their name</span>
          <input className="pn-in" autoComplete="off" value={name} maxLength={80} placeholder="Marcus Bell" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="pn-lb">
          <span>Their job title</span>
          <input className="pn-in" autoComplete="off" value={role} maxLength={80} placeholder="COO" onChange={(e) => setRole(e.target.value)} />
        </label>
        <ul className="pn-ticks">
          <TickRow name={`${first || "This person"} decides`} line="They say yes or no to you." on={decides} onTap={() => setDecides(!decides)} />
        </ul>
        <Say>{err}</Say>
        <Big type="submit" busy={busy}>
          {p ? "Save" : first ? `Add ${first}` : "Add them"}
        </Big>
        {p && p.id !== MAIN_PERSON && p.name && (
          <Big soft busy={busy} onClick={() => void run({ type: "pipeline.person", id: r.id, person: p.id, main: true }).then((ok) => ok && h.step())}>
            Make {p.name.split(/\s+/)[0]} the main person
          </Big>
        )}
        {p && (
          <Big danger busy={busy} onClick={() => void run({ type: "pipeline.person", id: r.id, person: p.id, remove: true }).then((ok) => ok && h.step())}>
            Take off this deal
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
  const list = toStart(h.deals, h.x);
  const n = Math.min(START_WITH, list.length);
  const [on, setOn] = useState<string[]>(() => list.slice(0, START_WITH).map((r) => r.id));
  const [err, setErr] = useState<string | null>(null);
  const { shown, left, more } = useMore(list, PICK_SHOWS);
  if (ids) return <WriteRows ids={ids} back={back} onBack={onBack} />;
  const picked = on.filter((id) => list.some((r) => r.id === id));
  const tap = (id: string) => {
    const has = picked.includes(id);
    if (!has && picked.length >= START_WITH) return setErr(`Pick up to ${START_WITH}. Tap one off first.`);
    setErr(null);
    setOn(has ? picked.filter((x) => x !== id) : [...picked, id]);
  };
  return (
    <Page back={back} onBack={onBack} title={n > 1 ? `Which ${n} do you write to first?` : "Which one do you write to first?"}>
      <ul className="pn-ticks">
        {shown.map((r) => (
          <TickRow key={r.id} mark={<Mark r={r} s={36} />} name={titleOf(r)} line={h.head(r.company) ?? boardLine(r, h.x).text} on={picked.includes(r.id)} onTap={() => tap(r.id)} />
        ))}
      </ul>
      {left > 0 && (
        <button type="button" className="pn-link pn-seemore" onClick={more}>
          See {left} more
        </button>
      )}
      <Say>{err}</Say>
      <Big onClick={() => (picked.length ? h.swap({ k: "pick", ids: picked }) : setErr("Tick the ones to start with."))}>{picked.length > 1 ? `Start with these ${picked.length}` : "Start with this one"}</Big>
    </Page>
  );
}
function WriteRows({ ids, back, onBack }: Ask & { ids: string[] }) {
  const h = useHost();
  const rows = ids.map((id) => h.deal(id)).filter((r): r is PipelineRec => !!r);
  const out = (r: PipelineRec) => r.stage !== "reach" || (!!r.intro && r.intro.status !== "declined");
  const left = rows.filter((r) => !out(r)).length;
  return (
    <Page back={back} onBack={onBack} title={!left ? "Your first notes are out." : left === 1 ? "Write your first note." : `Write these ${left} first notes.`}>
      <section className="pn-card">
        <ul className="pn-rows is-stack">
          {rows.map((r) => {
            const say = stepCard(factsOf(r, { today: h.x.today, way: h.x.way?.(r.company) ?? null }), r.name);
            return (
              <li key={r.id}>
                <div className="pn-row">
                  <Mark r={r} />
                  <span className="pn-row-t">
                    <b>{titleOf(r)}</b>
                    {out(r) && <small>{r.stage === "reach" ? "Your ask is out" : "Your note is out"}</small>}
                  </span>
                  {!out(r) && (
                    <button type="button" className="m-btn m-btn-secondary" aria-label={`${say.button}: ${titleOf(r)}`} onClick={() => h.tap(r.name === null ? "open" : "first", r)}>
                      {say.button}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      <Big soft={left > 0} onClick={h.shut}>
        {left ? "Do the rest later" : "Back to Pipeline"}
      </Big>
    </Page>
  );
}

/** Intros the member asked for, and ones asked of them. */
export function IntrosPage({ back, onBack }: Ask) {
  const h = useHost();
  const { shown, left, more } = useMore(h.view.intros, 10);
  return (
    <Page back={back} onBack={onBack} title={h.view.intros.length === 1 ? "You have 1 intro." : `You have ${h.view.intros.length} intros.`}>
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
  const where = x.company ? (x.name ?? "a locked company") : "companies they know";
  const day = (iso: string) => shortDay(h.x.day(iso));
  const mark = (status: "made" | "declined") => void h.act({ type: "pipeline.introMark", id: x.id, status }, { key: x.id });
  const line = x.status === "made" ? `Made ${day(x.madeAt ?? x.askedAt)}${x.won ? ", and you won" : ""}` : x.status === "declined" ? "They said no" : x.repliedAt ? `Wrote back ${day(x.repliedAt)}` : `Asked ${day(x.askedAt)}`;
  const read = mine && x.repliedAt && x.conversation ? [{ t: "Read the answer", go: () => openConversation(h.c.openPage, x.conversation!) }] : [];
  const open = x.company ? () => h.c.openCompany(x.company!) : undefined;
  return (
    <CardBox
      id={`intro:${x.id}`}
      lab={mine ? "You asked" : "Asked of you"}
      tone={x.status === "made" ? "due" : x.status === "declined" ? "quiet" : read.length || !mine ? "hot" : "due"}
      mark={
        x.company ? (
          <button type="button" className="pn-mark" aria-label={x.name ? `Open ${x.name}` : "Open this company"} onClick={open}>
            <CoMark i={h.c.byId.get(x.company) ?? null} name={x.name ?? "Locked company"} s={42} />
          </button>
        ) : undefined
      }
      title={mine ? `You asked ${x.who} for an intro at ${where}.` : `${x.who} asked you for an intro at ${where}.`}
      line={line}
      busy={h.busy(x.id)}
      taps={x.status !== "asked" ? undefined : [...read, { t: mine ? "They made it" : "I made it", go: () => mark("made") }, { t: mine ? "They said no" : "I can't help", go: () => mark("declined") }]}
    />
  );
}
