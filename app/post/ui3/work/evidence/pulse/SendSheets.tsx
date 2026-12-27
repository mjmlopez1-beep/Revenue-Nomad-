"use client";

/**
 * The client's email before it goes (lib/pulse/mail.ts sends the same words), then who gets it and how. The one place a week
 * leaves Merlin, and only by the member's tap: "Send to Renee". "Don't send it" keeps the wins and sends nothing.
 */
import { useState, type FormEvent } from "react";
import { useApp } from "../../../../shell/pages";
import { PULSE_KEEP, and, type PulseClientView, type SendHow, type WeekMail } from "@/lib/pulse/types";
import { Av, Sheet } from "../../parts";
import type { Do } from "./PulseArea";

const firstOf = (n: string) => n.trim().split(/\s+/)[0] ?? "";
const MARK = { done: ["\u2713", "Done", ""], going: ["\u2192", "Under way", "p"], not: ["\u00B7", "Not started", "n"], else: ["+", "Also done", "w"], team: ["\u2605", "Your team", ""] } as const;

export function SendSheets({ c, mail, waiting, act, busy, onClose, auto }: { c: PulseClientView; mail: WeekMail; waiting: number; act: Do; busy: string | null; onClose: () => void; auto: boolean }) {
  const [step, setStep] = useState<"mail" | "who">("mail");
  return step === "mail" ? <MailSheet c={c} mail={mail} waiting={waiting} act={act} busy={!!busy} onClose={onClose} onNext={() => setStep("who")} /> : <WhoSheet c={c} act={act} busy={busy} onClose={onClose} auto={auto} />;
}

function MailSheet({ c, mail, waiting, act, busy, onClose, onNext }: { c: PulseClientView; mail: WeekMail; waiting: number; act: Do; busy: boolean; onClose: () => void; onNext: () => void }) {
  const app = useApp();
  const [goal, setGoal] = useState<string | null>(null);
  const them = firstOf(c.people.find((p) => !p.stopped)?.name ?? c.seen[0]?.name ?? "");
  const me = firstOf(app.me.name);
  return (
    <Sheet title={them ? `What ${them} gets` : "What your client gets"} onClose={onClose}>
      {waiting ? (
        <p className="m-small" data-waiting>
          {waiting === 1 ? "1 line waits for your answer and isn't in it" : `${waiting} lines wait for your answers and aren't in it`}
        </p>
      ) : null}
      {goal === null ? (
        <button type="button" className="w-link pu-more" onClick={() => setGoal(c.goal)}>
          {c.goal ? "Change the goal" : "Add the goal"}
        </button>
      ) : (
        <form
          className="pu-inline"
          onSubmit={(e) => {
            e.preventDefault();
            void act({ op: "goal", id: c.id, goal: goal.trim() }).then((r) => r && setGoal(null));
          }}
        >
          <input className="w-in" autoFocus aria-label="What you are working toward" placeholder="50 meetings a month" value={goal} maxLength={PULSE_KEEP.goal} onChange={(e) => setGoal(e.target.value)} />
          <button type="submit" className="m-btn m-btn-secondary" disabled={busy}>
            Save
          </button>
        </form>
      )}
      <article className="pu-mail" data-pulse-mail>
        <div className="pu-from">
          <Av name={app.me.name} id={app.me.id} s={42} />
          <span>
            <b>{app.me.name}</b>
            <small>To {them || "your client"}</small>
          </span>
        </div>
        <div className="pu-mbody">
          <h3>{mail.title}</h3>
          {mail.goal ? (
            <div className="pu-goal">
              <small>The goal</small>
              <b>{mail.goal}</b>
            </div>
          ) : null}
          <ul>
            {mail.rows.map((r, i) => (
              <li key={i}>
                <span className={`pu-m ${MARK[r.mark][2]}`} role="img" aria-label={MARK[r.mark][1]}>
                  {MARK[r.mark][0]}
                </span>
                <span>
                  <b>{r.what}</b>
                  {r.detail ? <small>{r.detail}</small> : null}
                </span>
              </li>
            ))}
          </ul>
          {mail.next.length ? (
            <>
              <h4>Next</h4>
              <ul>
                {mail.next.map((n, i) => (
                  <li key={i}>
                    <span className="pu-m p" aria-hidden="true">
                      {"\u2192"}
                    </span>
                    <span>
                      <b>{n.what}</b>
                      {n.due ? <small>{n.due}</small> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <p className="pu-foot">Reply and it goes to {me} · Stop these emails</p>
          <p className="pu-foot">Sent by Merlin for {me}</p>
        </div>
      </article>
      <button type="button" className="m-btn m-btn-primary by-wide pu-next" disabled={!mail.rows.length} onClick={onNext}>
        {mail.rows.length ? "Choose who gets it" : "Nothing to send yet"}
      </button>
    </Sheet>
  );
}

function WhoSheet({ c, act, busy, onClose, auto }: { c: PulseClientView; act: Do; busy: string | null; onClose: () => void; auto: boolean }) {
  const can = c.people.filter((p) => !p.stopped);
  const [on, setOn] = useState<ReadonlySet<string>>(() => new Set(c.send === "auto" && c.autoTo.length ? c.autoTo : can.map((p) => p.id)));
  const [form, setForm] = useState<{ name: string; email: string } | null>(can.length || c.seen.length ? null : { name: "", email: "" });
  const [how, setHow] = useState<SendHow>(c.send);
  const [err, setErr] = useState<string | null>(null);
  const to = can.filter((p) => on.has(p.id));
  const add = async (name: string, email: string) => {
    const r = await act({ op: "person", id: c.id, name, email });
    if (r?.personId) {
      setOn((s) => new Set([...s, r.personId!]));
      setForm(null);
      setErr(null);
    }
  };
  const flip = (id: string) =>
    setOn((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  // "Send it by itself" is not kept by the choice alone: the button says who gets it, and that tap turns it on.
  const choose = (k: SendHow) => (setHow(k), k !== c.send && k !== "auto" ? void act({ op: "how", id: c.id, how: k }) : undefined);
  const turnOn = how === "auto" && !(c.send === "auto" && to.length === c.autoTo.length && to.every((p) => c.autoTo.includes(p.id)));
  const go = async () => {
    const week = c.week!.id;
    if (how === "none") return void ((await act({ op: "keep", id: c.id, week }, (a) => (a.kept ? `${a.kept} ${a.kept === 1 ? "win is" : "wins are"} in your record` : "The week is kept"))) && onClose());
    if (!to.length) return setErr("Pick who gets it.");
    if (turnOn) return void ((await act({ op: "how", id: c.id, how: "auto", to: to.map((p) => p.id) }, `${and(to.map((p) => firstOf(p.name)))} ${to.length > 1 ? "get" : "gets"} your week on Fridays`)) && onClose());
    if (await act({ op: "send", id: c.id, week, to: to.map((p) => p.id) }, (a) => `${and((a.sentNow ?? []).map(firstOf))} got your week`)) onClose();
  };
  const opts: [SendHow, string, string][] = [["check", "I check it first", "Ready to review on Friday at 3"], ...(auto ? ([["auto", "Send it by itself", "Merlin tells you an hour before and waits when unsure"]] as [SendHow, string, string][]) : []), ["none", "Don't send it", "Merlin still keeps every win"]];
  return (
    <Sheet title="Who gets it, and when?" onClose={onClose}>
      <div className="w-field" data-pulse-who>
        <span id="pu-to">Send to</span>
        <div className="wn-picks" role="group" aria-labelledby="pu-to">
          {can.map((p) => (
            <button key={p.id} type="button" className="m-fchip" aria-pressed={on.has(p.id)} title={p.email} onClick={() => (flip(p.id), setErr(null))}>
              {p.name}
            </button>
          ))}
          {c.seen
            .filter((x) => !c.people.some((p) => p.email === x.email))
            .slice(0, 4)
            .map((x) => (
              <button key={x.email} type="button" className="m-fchip" title={x.email} disabled={!!busy} onClick={() => void add(x.name, x.email)}>
                + {x.name}
              </button>
            ))}
          <button type="button" className="m-fchip" aria-pressed={!!form} onClick={() => setForm(form ? null : { name: "", email: "" })}>
            Add someone
          </button>
        </div>
        {c.people.filter((p) => p.stopped).length ? <p className="m-small">{and(c.people.filter((p) => p.stopped).map((p) => p.name))} stopped these emails</p> : null}
      </div>
      {form ? (
        <form
          className="wn-form pu-person"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void add(form.name.trim(), form.email.trim());
          }}
        >
          <label className="w-field">
            <span>Their name</span>
            <input className="w-in" value={form.name} maxLength={PULSE_KEEP.name} placeholder="Renee Oduya" onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="w-field">
            <span>Their work email</span>
            <input className="w-in" type="email" inputMode="email" autoComplete="off" value={form.email} placeholder="renee@theircompany.com" onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          <button type="submit" className="m-btn m-btn-secondary by-wide" disabled={!!busy || !form.name.trim() || !form.email.trim()}>
            Add them
          </button>
        </form>
      ) : null}
      <div className="w-field">
        <span id="pu-how">How</span>
        <div className="pu-opts" role="radiogroup" aria-labelledby="pu-how">
          {opts.map(([k, t, d]) => (
            <button key={k} type="button" role="radio" aria-checked={how === k} data-how={k} onClick={() => choose(k)}>
              <i aria-hidden="true" />
              <span>
                <b>{t}</b>
                <small>{d}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
      {err ? (
        <p className="jri-err" role="alert">
          {err}
        </p>
      ) : null}
      <button type="button" className="m-btn m-btn-primary by-wide" data-send disabled={!!busy || (how !== "none" && !to.length)} onClick={() => void go()}>
        {how === "none" ? "Keep the wins" : turnOn && to.length ? "Turn it on" : to.length ? (busy === "send" ? "Sending" : to.length > 2 ? `Send to ${to.length} people` : `Send to ${and(to.map((p) => firstOf(p.name)))}`) : "Pick who gets it"}
      </button>
    </Sheet>
  );
}
