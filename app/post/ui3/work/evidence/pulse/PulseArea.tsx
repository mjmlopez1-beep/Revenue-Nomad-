"use client";

/**
 * The weekly pulse in the member's Evidence Bank (RN_PULSE, lib/pulse): one client's week, from the calls with them.
 *
 *   StartCard    "Read my Larkfield Energy calls every week?", the clear yes, a client at a time
 *   WeekCard     the week in three groups; what the client sees is a tap on each line; a line opens to change it
 *   AskCard      "Was this Larkfield Energy?" for a call Merlin isn't sure of
 *   PraiseCard   the words, and who said them
 *   LeftCard     what Merlin left out, for the member alone
 *   SendSheets   the email as the client gets it, then who gets it and how
 *
 * Nothing goes to a client but by the member's tap on "Send to".
 */
import { useMemo, useState, type FormEvent } from "react";
import { Lane, NOT_SAVED, useOver } from "../../../../../ui/instant";
import { useToast } from "../../../../../ui/shared";
import { CompanyField, type CompanyValue } from "../../../../../ui/CompanyField";
import { useApp } from "../../../../shell/pages";
import { tapVia } from "../../../../instantStores";
import { HowThis } from "../../../../HowThis";
import type { SeatLite } from "../../../../evidence/evidenceModel";
import { possessive } from "@/lib/caseShare/types";
import { clientFor, dayWords } from "@/lib/wins/types";
import { LEFT_WORDS, PULSE_KEEP, and, mailOf, type PulseClientView, type PulseView, type WeekLine, type WeekView } from "@/lib/pulse/types";
import { Chips, Sheet, Switch } from "../../parts";
import { failed, pulse, type Answer, type LineFields } from "./api";
import { SendSheets } from "./SendSheets";
import "../share/buyer.css";
import "../wins/wins.css";
import "./pulse.css";

const firstOf = (n: string) => n.trim().split(/\s+/)[0] ?? "";
const timeOf = (at: string) => new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
/** Who the week is for, by first name; null while nobody at the client is known. */
export const contactOf = (c: PulseClientView): string | null => firstOf(c.people.find((p) => !p.stopped)?.name ?? c.seen[0]?.name ?? "") || null;
export type Do = (body: Record<string, unknown>, said?: string | ((a: Answer) => string)) => Promise<Answer | null>;

const pulseLane = new Lane<PulseView>("pulse", "A Pulse choice");
/** What a tap on a switch or a choice looks like at once. Null: it waits for the server (it reads calls, sends, or changes words). */
function pulseShown(b: Record<string, unknown>): { key: string; show: (v: PulseView) => PulseView } | null {
  const week = (f: (w: WeekView) => WeekView) => (v: PulseView): PulseView => ({ ...v, clients: v.clients.map((c) => (c.id === b.id && c.week?.id === b.week ? { ...c, week: f(c.week!) } : c)) });
  if (b.op === "line" && typeof b.see === "boolean" && b.what === undefined) return { key: `line:${b.line}:see`, show: week((w) => ({ ...w, lines: w.lines.map((l) => (l.id === b.line ? { ...l, see: b.see as boolean } : l)) })) };
  if (b.op === "praise" && typeof b.by === "string") return { key: `praise:${b.praise}`, show: week((w) => ({ ...w, praise: w.praise.map((p) => (p.id === b.praise ? { ...p, by: b.by as string } : p)) })) };
  if (b.op === "off") return { key: `on:${b.id}`, show: (v) => ({ ...v, clients: v.clients.map((c) => (c.id === b.id ? { ...c, on: false } : c)) }) };
  if (b.op === "yes") return { key: `on:${b.company ?? b.client}`, show: (v) => ({ ...v, clients: v.clients.map((c) => ((b.company ? c.companyId === b.company : c.name === b.client) ? { ...c, on: true } : c)) }) };
  return null;
}

export function PulseArea({ view: held, seats, onView, onWins }: { view: PulseView; seats: SeatLite[]; onView: (v: PulseView) => void; onWins: () => void }) {
  const toast = useToast();
  const view = useOver(pulseLane, held);
  const waits = (c: PulseClientView) => (c.week?.state === "ready" ? 0 : c.on ? 1 : 2);
  const order = useMemo(() => [...view.clients].sort((a, b) => waits(a) - waits(b)), [view.clients]);
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const at = order.find((c) => c.id === pick) ?? order[0];

  const act: Do = async (body, said) => {
    const land = (r: Answer) => onView({ reads: r.reads, granola: r.granola, auto: r.auto, clients: r.clients });
    const now = pulseShown(body);
    let r: Answer;
    if (now) {
      let got: Answer | null = null;
      const t = await tapVia<PulseView, Answer>(pulseLane, now.key, now.show, () => pulse(body), (a) => land((got = a)));
      if (!t.ok && !t.overtaken) toast(t.message, true);
      if (!got || t.overtaken) return null;
      r = got;
    } else {
      if (busy) return null;
      setBusy(String(body.op));
      // What was tapped is saved first: a line just hidden is never in the email that goes.
      const kept = await pulseLane.settled();
      const a = kept ? await pulse(body) : { error: NOT_SAVED };
      setBusy(null);
      if (failed(a)) return toast(a.error, true), null;
      land((r = a));
    }
    if (r.clientId) setPick(r.clientId);
    const line = typeof said === "string" ? said : said?.(r);
    if (line) toast(line, false, { only: true });
    if (body.op === "send" || body.op === "keep") onWins();
    return r;
  };
  const start = (bare?: boolean) => <StartCard view={view} seats={seats} act={act} busy={busy === "yes"} bare={bare} onDone={() => setAdding(false)} />;

  if (!at) return start();
  const w = at.week;
  return (
    <div className="pu-area" data-pulse={at.id}>
      {order.length > 1 ? <Chips items={order.map((c) => ({ k: c.id, label: c.name }))} on={at.id} set={setPick} label="Client" /> : null}
      <WeekCard key={at.id} c={at} view={view} act={act} busy={busy} onAdd={() => setAdding(true)} />
      {w && w.state !== "sent" && w.state !== "kept" ? (
        <>
          {w.ask.map((x) => (
            <section key={x.id} className="m-panel m-tabbed by-card" data-pulse-ask={x.id}>
              <p className="m-eyebrow tab gold">Check this</p>
              <h3 className="m-h3">
                Was “{x.title}” with {at.name}?
              </h3>
              <p className="m-small by-sub">{x.heard ? `${dayWords(x.day)}, and it says “${x.heard}”` : dayWords(x.day)}</p>
              <div className="by-acts">
                <button type="button" className="m-btn m-btn-primary" disabled={!!busy} onClick={() => void act({ op: "call", id: at.id, week: w.id, call: x.id, yes: true }, "That call is in your week")}>
                  {busy === "call" ? "Reading it" : "Yes, it was"}
                </button>
                <button type="button" className="m-btn m-btn-secondary" disabled={!!busy} onClick={() => void act({ op: "call", id: at.id, week: w.id, call: x.id, yes: false })}>
                  No
                </button>
              </div>
            </section>
          ))}
          {w.praise.map((p) => (
            <PraiseCard key={p.id} c={at} w={w} p={p} act={act} busy={!!busy} />
          ))}
          <LeftCard c={at} w={w} act={act} busy={!!busy} />
        </>
      ) : null}
      {adding ? (
        <Sheet title="Add a client" onClose={() => setAdding(false)}>
          {start(true)}
        </Sheet>
      ) : null}
    </div>
  );
}

/* ---------- the yes ---------- */

function StartCard({ view, seats, act, busy, bare, onDone }: { view: PulseView; seats: SeatLite[]; act: Do; busy: boolean; bare?: boolean; onDone: () => void }) {
  const c = useApp();
  const known = useMemo(() => {
    const out: { company?: string; name: string }[] = [];
    const live = seats.filter((s) => !s.hidden && s.company && !view.clients.some((x) => x.on && x.companyId === s.companyId));
    // The clients they are with now first: the ones they would read every week.
    const now = (x: SeatLite) => /^Since\b/.test(x.dates);
    for (const s of [...live.filter(now), ...live.filter((x) => !now(x))]) if (!clientFor(out.map((y) => ({ companyId: y.company, name: y.name })), { companyId: s.companyId, name: s.company })) out.push({ company: s.companyId, name: s.company });
    return out.slice(0, 6);
  }, [seats, view.clients]);
  const [name, setName] = useState<string | null>(known[0]?.name ?? null);
  const [typing, setTyping] = useState(!known.length);
  const [co, setCo] = useState<CompanyValue | null>(null);
  const seen = useMemo(() => c.infos.map((i) => ({ name: i.c.name, domain: i.domain ?? null, hidden: i.c.hidden })), [c.infos]);
  const to = typing ? (co ? { ...(co.id ? { company: co.id } : {}), name: co.name } : null) : (known.find((k) => k.name === name) ?? null);

  const own = (
    <p>
      Claude or ChatGPT can write it for you too, from the calls it can reach. Tell it “Write my week with {to?.name ?? "my client"} in Merlin”.
    </p>
  );
  if (!view.granola || !view.reads) {
    const can = view.reads && !view.granola;
    const body = (
      <>
        <h2 className="m-h3">Send your client their week every Friday</h2>
        {can ? (
          <a className="m-btn m-btn-primary by-wide" href="/?p=settings&sec=conn&open=granola">
            Connect Granola
          </a>
        ) : (
          <button type="button" className="m-btn m-btn-primary by-wide" onClick={() => c.openPage("agent")}>
            Connect Claude or ChatGPT
          </button>
        )}
        <HowThis>
          <p>Merlin writes the week from your calls with that client. You check every line, and it goes only when you tap send{view.auto ? " or turn on “Send it by itself”" : ""}.</p>
          {own}
        </HowThis>
      </>
    );
    return bare ? <div className="pu-yes">{body}</div> : <Card tab="Weekly email" mark="connect">{body}</Card>;
  }
  const body = (
    <>
      <h2 className="m-h3">{to ? `Read my ${to.name} calls every week?` : "Whose calls should Merlin read every week?"}</h2>
      <p className="m-small by-sub">Merlin sends the words of those calls to Anthropic to be read.</p>
      {known.length ? (
        <div className="wn-picks" role="group" aria-label="Which client?">
          {known.map((k) => (
            <button key={k.name} type="button" className="m-fchip" aria-pressed={!typing && name === k.name} onClick={() => (setName(k.name), setTyping(false))}>
              {k.name}
            </button>
          ))}
          <button type="button" className="m-fchip" aria-pressed={typing} onClick={() => setTyping(true)}>
            Another client
          </button>
        </div>
      ) : null}
      {typing ? <CompanyField value={co} onChange={setCo} known={seen} label="The client's name or website" autoFocus={!!known.length} /> : null}
      <button
        type="button"
        className="m-btn m-btn-primary by-wide"
        disabled={!to || busy}
        onClick={async () => {
          if (to && (await act({ op: "yes", ...(to.company ? { company: to.company } : {}), client: to.name }, `Merlin reads your ${to.name} calls from now on`))) onDone();
        }}
      >
        Yes, read them
      </button>
      <HowThis>
        <ul>
          <li>Merlin looks at the titles and notes of your Granola calls to find the ones with this client, and reads only those.</li>
          <li>One-to-ones are never read.</li>
          <li>Emails, phone numbers and links are taken out before the words go to Anthropic.</li>
          <li>Merlin keeps the facts, with the title and day of each call, and never the call itself.</li>
          <li>Turn a client off and the reading stops at once.</li>
        </ul>
        {own}
      </HowThis>
    </>
  );
  return bare ? <div className="pu-yes">{body}</div> : <Card tab="Weekly email" mark="yes">{body}</Card>;
}
function Card({ tab, mark, children }: { tab: string; mark: string; children: React.ReactNode }) {
  return (
    <section className="m-panel m-tabbed by-card pu-card" data-pulse-card={mark}>
      <p className="m-eyebrow tab forest">{tab}</p>
      {children}
    </section>
  );
}

/* ---------- the week ---------- */

const MARKS = { done: ["\u2713", "Done", ""], going: ["\u2192", "Under way", "p"], not: ["\u00B7", "Not started", "n"], else: ["+", "Also done", "w"], team: ["\u2605", "The team", ""], next: ["\u2192", "Next", "p"] } as const;
const markOf = (l: WeekLine): keyof typeof MARKS => (l.kind === "goal" ? l.state : l.kind === "next" ? "next" : l.who === "team" ? "team" : "else");

function WeekCard({ c, view, act, busy, onAdd }: { c: PulseClientView; view: PulseView; act: Do; busy: string | null; onAdd: () => void }) {
  const [line, setLine] = useState<{ l?: WeekLine } | null>(null);
  const [send, setSend] = useState(false);
  const w = c.week;
  const them = contactOf(c);
  const live = !!w && (w.state === "ready" || w.state === "quiet");
  const groups: [string, WeekLine[]][] = w
    ? [
        ["What you set out to do", w.lines.filter((l) => l.kind === "goal")],
        ["What else you did", w.lines.filter((l) => l.kind === "else" && l.who !== "team")],
        ["What the team won", w.lines.filter((l) => l.kind === "else" && l.who === "team")],
        ["What comes next", w.lines.filter((l) => l.kind === "next")],
      ]
    : [];
  const head = !w
    ? c.on
      ? `Your week at ${c.name} is ready on Friday at 3`
      : `Merlin isn't reading your ${c.name} calls`
    : w.state === "sent"
      ? `${w.sentTo.map(firstOf).join(" and ")} ${w.sentTo.length > 1 ? "have" : "has"} your week`
      : w.state === "kept"
        ? `Your week at ${c.name} is in your wins`
        : w.goesAt
          ? `${and(c.people.filter((p) => c.autoTo.includes(p.id)).map((p) => firstOf(p.name)))} ${c.autoTo.length > 1 ? "get" : "gets"} your week at ${timeOf(w.goesAt)}`
        : w.lines.length
          ? them
            ? `Your week is ready for ${them}`
            : `Your week at ${c.name} is ready`
          : `A quiet week at ${c.name}`;
  const from = w ? (w.calls.length ? `From ${count(w.calls.length, "call")} this week` : w.lines.length ? null : `No calls with them so far`) : null;
  const readable = c.on && view.granola && view.reads;
  const toggle = (l: WeekLine) => (
    <button type="button" className="pu-eye" aria-pressed={l.see} aria-label={`${them ?? "Your client"} sees “${l.what}”`} onClick={() => void act({ op: "line", id: c.id, week: w!.id, line: l.id, see: !l.see })}>
      {l.see ? `${them ?? "Client"} sees` : "Only you"}
    </button>
  );
  return (
    <section className="m-panel m-tabbed by-card pu-card" data-pulse-week={w?.id ?? "none"} data-state={w?.state ?? (c.on ? "waiting" : "off")}>
      <p className="m-eyebrow tab forest">{w ? `${c.name} · ${w.range}` : c.name}</p>
      <h2 className="m-h3">{head}</h2>
      {from ? <p className="m-small by-sub">{from}</p> : null}
      {live
        ? groups.map(([title, list]) =>
            list.length ? (
              <div key={title} className="pu-group">
                <h3>{title}</h3>
                <ul>
                  {list.map((l) => {
                    const [m, words, tone] = MARKS[markOf(l)];
                    return (
                      <li key={l.id} className={l.see ? undefined : "off"} data-line={l.id}>
                        <div className="pu-row">
                          <span className={`pu-m ${tone}`} role="img" aria-label={words}>
                            {m}
                          </span>
                          <button type="button" className="pu-what" onClick={() => setLine({ l })}>
                            <b>{l.what}</b>
                            {l.detail || l.person || l.due ? <small>{[l.detail, l.person, l.due].filter(Boolean).join(" · ")}</small> : null}
                          </button>
                          {l.ask ? null : toggle(l)}
                        </div>
                        {l.ask ? (
                          <div className="pu-ask" data-asks={l.ask}>
                            <span>{l.ask === "who" ? "Who did it?" : "Is this right?"}</span>
                            {(l.ask === "who" ? ([["I did", { who: "you" }], ["The team", { who: "team" }]] as const) : ([["Yes", { right: true }], ["Leave it out", { right: false }]] as const)).map(([t, b]) => (
                              <button key={t} type="button" className="m-fchip" disabled={!!busy} onClick={() => void act({ op: "line", id: c.id, week: w!.id, line: l.id, ...b })}>
                                {t}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null,
          )
        : null}
      {live && w!.lines.length ? (
        <div className="wn-acts">
          <button type="button" className="m-btn m-btn-primary by-wide" onClick={() => setSend(true)}>
            {them ? `See ${possessive(them)} email` : "See the email"}
          </button>
          {w!.goesAt ? (
            <button type="button" className="m-btn m-btn-secondary by-wide" data-hold disabled={!!busy} onClick={() => void act({ op: "hold", id: c.id, week: w!.id }, "This week waits for you")}>
              Stop it
            </button>
          ) : (
            <button type="button" className="m-btn m-btn-secondary by-wide" onClick={() => setLine({})}>
              Add a line
            </button>
          )}
        </div>
      ) : null}
      {readable && (!w || w.state === "quiet") ? (
        <div className="wn-acts">
          <button type="button" className="m-btn m-btn-primary by-wide" disabled={!!busy} onClick={() => void act({ op: "read", id: c.id }, (a) => (a.clients.find((x) => x.id === c.id)?.week?.lines.length ? "" : "Nothing new came up on your calls"))}>
            {busy === "read" ? "Reading your calls" : w ? "Read again" : "Read this week now"}
          </button>
          {w ? (
            <button type="button" className="m-btn m-btn-secondary by-wide" onClick={() => setLine({})}>
              Add a line
            </button>
          ) : null}
        </div>
      ) : null}
      {view.granola && view.reads ? (
        <div className="by-named pu-on">
          <span>Read my {c.name} calls every week</span>
          <Switch
            on={c.on}
            label={`Read my ${c.name} calls every week`}
            set={(on) => void act(on ? { op: "yes", ...(c.companyId ? { company: c.companyId } : {}), client: c.name } : { op: "off", id: c.id }, on ? `Merlin reads your ${c.name} calls from now on` : `Merlin stopped reading your ${c.name} calls`)}
          />
        </div>
      ) : null}
      {w?.calls.length ? (
        <HowThis label={w.calls.length === 1 ? "The call" : `The ${w.calls.length} calls`}>
          <ul data-pulse-calls>
            {w.calls.map((x) => (
              <li key={x.id}>
                {dayWords(x.day)}: {x.title}
              </li>
            ))}
          </ul>
        </HowThis>
      ) : null}
      <button type="button" className="w-link pu-more" onClick={onAdd}>
        Add a client
      </button>
      {line ? <LineSheet l={line.l} them={them} calls={w?.calls ?? []} busy={!!busy} onClose={() => setLine(null)} save={async (f) => !!(await act({ op: line.l ? "line" : "add", id: c.id, week: w!.id, ...(line.l ? { line: line.l.id } : {}), ...f }))} remove={async () => !!(await act({ op: "line", id: c.id, week: w!.id, line: line.l!.id, remove: true }, "The line is removed"))} /> : null}
      {send && w ? <SendSheets c={c} mail={mailOf(c, { start: "", end: "", lines: w.lines }, w.range)} waiting={w.lines.filter((l) => l.see && l.ask).length} act={act} busy={busy} onClose={() => setSend(false)} auto={view.auto} /> : null}
    </section>
  );
}

function LineSheet({ l, them, calls, busy, save, remove, onClose }: { l?: WeekLine; them: string | null; calls: WeekView["calls"]; busy: boolean; save: (f: LineFields) => Promise<boolean>; remove: () => Promise<boolean>; onClose: () => void }) {
  const [what, setWhat] = useState(l?.what ?? "");
  const [detail, setDetail] = useState(l?.detail ?? "");
  const [see, setSee] = useState(l?.see ?? true);
  const [state, setState] = useState(l?.state ?? "done");
  const [err, setErr] = useState<string | null>(null);
  const call = calls.find((x) => x.id === l?.call);
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (!what.trim()) return setErr("Say what happened.");
    if (await save({ what: what.trim(), detail: detail.trim(), see, ...(l?.kind === "goal" ? { state } : {}) })) onClose();
  };
  return (
    <Sheet title={l ? "Change this line" : "Add a line"} onClose={onClose}>
      <form className="wn-form" onSubmit={(e) => void go(e)} data-line-form={l?.id ?? "new"}>
        {l ? <p className="m-small wn-src">{call ? `From your call ${call.title}, ${dayWords(call.day)}` : "You added it"}</p> : null}
        <label className="w-field">
          <span>What happened?</span>
          <input className="w-in" data-autofocus value={what} maxLength={PULSE_KEEP.what} placeholder="12 meetings booked" onChange={(e) => (setWhat(e.target.value), setErr(null))} />
        </label>
        <label className="w-field">
          <span>A short detail, if you want one</span>
          <input className="w-in" value={detail} maxLength={PULSE_KEEP.detail} placeholder="All from phone calls" onChange={(e) => setDetail(e.target.value)} />
        </label>
        {l?.kind === "goal" ? (
          <div className="w-field">
            <span id="pu-state">How far is it?</span>
            <div className="wn-picks" role="group" aria-labelledby="pu-state">
              {(["done", "going", "not"] as const).map((k) => (
                <button key={k} type="button" className="m-fchip" aria-pressed={state === k} onClick={() => setState(k)}>
                  {MARKS[k][1]}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="w-field">
          <span id="pu-see">Who may see it?</span>
          <div className="wn-picks" role="group" aria-labelledby="pu-see">
            <button type="button" className="m-fchip" aria-pressed={see} onClick={() => setSee(true)}>
              {them ? `${them} too` : "My client too"}
            </button>
            <button type="button" className="m-fchip" aria-pressed={!see} onClick={() => setSee(false)}>
              Only me
            </button>
          </div>
        </div>
        {err ? (
          <p className="jri-err" role="alert">
            {err}
          </p>
        ) : null}
        <div className="wn-acts">
          <button type="submit" className="m-btn m-btn-primary by-wide" disabled={busy}>
            Save the line
          </button>
          {l ? (
            <button type="button" className="m-btn m-btn-secondary by-wide" disabled={busy} onClick={async () => (await remove()) && onClose()}>
              Remove it
            </button>
          ) : null}
        </div>
      </form>
    </Sheet>
  );
}

/* ---------- praise, and what was left out ---------- */

function PraiseCard({ c, w, p, act, busy }: { c: PulseClientView; w: WeekView; p: WeekView["praise"][number]; act: Do; busy: boolean }) {
  const call = w.calls.find((x) => x.id === p.call);
  const [other, setOther] = useState(false);
  const [name, setName] = useState("");
  const names = [...new Set([...(call?.names ?? []), ...c.people.map((x) => x.name), ...c.seen.map((x) => x.name)])].slice(0, 5);
  const say = (by: string) => act({ op: "praise", id: c.id, week: w.id, praise: p.id, by }).then((r) => r && setOther(false));
  return (
    <section className="m-panel m-tabbed by-card" data-praise={p.id}>
      <p className="m-eyebrow tab gold">Praise</p>
      <h3 className="m-h3">“{p.quote}”</h3>
      {call ? (
        <p className="m-small by-sub">
          {dayWords(call.day)}, on {call.title}
        </p>
      ) : null}
      <div className="w-field">
        <span id={`pr-${p.id}`}>Who said it?</span>
        <div className="wn-picks" role="group" aria-labelledby={`pr-${p.id}`}>
          {names.map((n) => (
            <button key={n} type="button" className="m-fchip" aria-pressed={p.by === n} onClick={() => void say(n)}>
              {n}
            </button>
          ))}
          {p.by && !names.includes(p.by) ? (
            <button type="button" className="m-fchip" aria-pressed="true">
              {p.by}
            </button>
          ) : null}
          <button type="button" className="m-fchip" aria-pressed={other} onClick={() => setOther(!other)}>
            Someone else
          </button>
          <button type="button" className="m-fchip" aria-pressed={p.by === ""} onClick={() => void say("")}>
            Not sure
          </button>
        </div>
      </div>
      {other ? (
        <form
          className="pu-inline"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void say(name.trim());
          }}
        >
          <input className="w-in" aria-label="Their name" placeholder="Renee Oduya" value={name} maxLength={PULSE_KEEP.name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="m-btn m-btn-secondary" disabled={busy || !name.trim()}>
            Save
          </button>
        </form>
      ) : null}
      <button type="button" className="w-link pu-more" disabled={busy} onClick={() => void act({ op: "praise", id: c.id, week: w.id, praise: p.id, remove: true }, "The quote is removed")}>
        Remove it
      </button>
    </section>
  );
}

function LeftCard({ c, w, act, busy }: { c: PulseClientView; w: WeekView; act: Do; busy: boolean }) {
  if (!w.left.length) return null;
  return (
    <section className="m-panel m-tabbed by-card" data-pulse-left>
      <p className="m-eyebrow tab grey">Only you see these</p>
      <h3 className="m-h3">Merlin left {count(w.left.length, "thing")} out</h3>
      <ul className="pu-left">
        {w.left.map((x) => {
          const call = w.calls.find((y) => y.id === x.call);
          const can = !!x.what && x.kind !== "one";
          return (
            <li key={x.id}>
              <span>
                <b>{x.what || LEFT_WORDS[x.kind][0]}</b>
                <small>{x.kind === "one" ? "Your one-on-ones are never read" : x.what ? LEFT_WORDS[x.kind][0] : call ? `${dayWords(call.day)}, ${call.title}` : ""}</small>
              </span>
              {can ? (
                <button type="button" className="pu-eye" aria-pressed="false" disabled={busy} onClick={() => void act({ op: "in", id: c.id, week: w.id, left: x.id }, "The line is in your week")}>
                  Put it in
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
