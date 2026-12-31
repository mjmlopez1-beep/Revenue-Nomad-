"use client";

/** What each stop asks for, beside what it gets them. The session's own screens and Home's next card are the same ones (Session.tsx, SessionHome.tsx). */
import { useRef, useState } from "react";
import { BrandLogo } from "@/app/ui/BrandLogo";
import { LINKEDIN } from "@/lib/externalSteps";
import type { Me } from "@/lib/tableTypes";
import type { SessionView } from "@/lib/sessionTypes";
import type { Stop } from "@/lib/session";
import type { Act } from "../../ui/shared";
import type { GrowNote } from "@/lib/grow";
import { copyText } from "../hooks";
import { loadGrowNote, sendInvite } from "../growStore";
import { startGoogle } from "../network/googleStart";
import { Arrow, Coin, CoMap, Face, MyFace, SlackPost, Spin, Split, coWords, underName } from "./art";
import { openSession, sendConnections } from "./store";

export interface AskProps {
  me: Me;
  v: SessionView;
  act: Act;
  /** On Home: one size down, and "Next, " before the ask. */
  home?: boolean;
  /** On Home again, a day after "Later": no "Next, ", and "Not now" in its place. */
  again?: boolean;
  /** On Home: opens a company in the app. */
  onCo?: (id: string) => void;
  /** Quiet way past this stop. */
  later: () => void;
  /** The stop is done: its result. */
  won: () => Promise<void> | void;
  /** What Google or Slack answered. */
  said?: string | null;
}
const H = ({ children, home }: { children: string; home?: boolean }) => (home ? <h2 className="gsn-h">{children}</h2> : <h1 className="gsn-h" tabIndex={-1}>{children}</h1>);
export const Oops = ({ t }: { t: string | null }) => (t ? <p className="gsn-oops" role="alert">{t}</p> : null);
const Quiet = ({ t, go, off }: { t: string; go: () => void; off?: boolean }) => (
  <button type="button" className="gsn-link" onClick={go} disabled={off}>
    {t}
  </button>
);
export const Later = ({ go, again }: { go: () => void; again?: boolean }) => <Quiet t={again ? "Not now" : "Later"} go={go} />;

/** One tap to the file: the picker opens at once, and the file is read here. */
export function FileButton({ won, label = "I have the file", main = false, onErr }: { won: () => Promise<void> | void; label?: string; main?: boolean; onErr: (t: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    onErr(null);
    setBusy(true);
    const why = await sendConnections(f);
    if (!why) await won();
    setBusy(false);
    if (ref.current) ref.current.value = "";
    if (why) onErr(why);
  };
  return (
    <>
      <input ref={ref} type="file" hidden accept=".zip,.csv,application/zip,text/csv" aria-label="Your LinkedIn connections file" onChange={(e) => void pick(e.target.files?.[0])} data-session-file />
      <button type="button" className={main ? "m-btn m-btn-primary gsn-b" : "gsn-link"} onClick={() => ref.current?.click()} disabled={busy} aria-busy={busy}>
        {busy ? (
          <>
            <Spin />
            Finding people you know
          </>
        ) : (
          label
        )}
      </button>
    </>
  );
}

const GOOGLE_SAID: Record<string, string> = {
  denied: "Google isn't connected yet.",
  blocked: "Google didn't let Merlin connect. Try LinkedIn instead.",
  scopes: "Check both boxes on Google's screen, then try again.",
  failed: "Google didn't connect. Try again.",
};
export function PeopleAsk({ me, v, home, again, onCo, later, won, said }: AskProps) {
  const [err, setErr] = useState<string | null>(said && said !== "connected" ? GOOGLE_SAID[said] ?? GOOGLE_SAID.failed : v.people.google === "again" ? "Google got disconnected. Connect it again." : null);
  const p = v.people;
  const google = p.google === "ask" || p.google === "again";
  // Google first once it has checked Merlin's app, and never straight after it turned them away.
  const lead = google && (p.googleFirst || !p.files) && said !== "blocked";
  const n = v.five.length;
  const five = n === 1 ? "this company" : `these ${n} companies`;
  const head = p.asked === "due" ? "Your LinkedIn file should be ready." : home && !again ? `Next, see who you know at ${five}.` : `See who you know at ${five}.`;
  return (
    <Split
      c="teal"
      l={
        <>
          <H home={home}>{head}</H>
          <Oops t={err} />
          {p.asked === "due" ? (
            <FileButton main label="Upload the file" won={won} onErr={setErr} />
          ) : lead ? (
            <button type="button" className="m-btn m-btn-primary gsn-b" onClick={() => startGoogle({ from: "session" })} data-session-google>
              <BrandLogo brand="google" size={26} named />
              Connect Google
            </button>
          ) : p.files ? (
            <button type="button" className="m-btn m-btn-primary gsn-b" onClick={() => openSession("linkedin")}>
              <BrandLogo brand="linkedin" size={26} named />
              Use LinkedIn
            </button>
          ) : null}
          <div className="gsn-q">
            {lead && p.files && p.asked !== "due" ? <Quiet t="Use LinkedIn instead" go={() => openSession("linkedin")} /> : null}
            {p.files && !lead && p.asked === "wait" ? <FileButton won={won} onErr={setErr} /> : null}
            {google && !lead && said !== "blocked" ? <Quiet t="Use Google instead" go={() => startGoogle({ from: "session" })} /> : null}
            <Later go={later} again={again} />
          </div>
        </>
      }
      r={<CoMap me={me} nodes={v.five.map((co) => ({ co }))} how="ask" onCo={onCo} />}
    />
  );
}

export function LinkedInAsk({ me, v, act, won, onAsked, later }: { later: () => void; me: Me; v: SessionView; act: Act; won: () => Promise<void> | void; onAsked: () => Promise<void> | void }) {
  const [open, setOpen] = useState(v.people.asked === "wait");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const google = v.people.google === "ask" || v.people.google === "again";
  const asked = async () => {
    setBusy(true);
    setErr(null);
    const r = await act({ type: "linkedinRequested" }, { quiet: true, silentError: true });
    if (r.ok) await onAsked();
    else setErr(r.message || "That didn't save. Try again.");
    setBusy(false);
  };
  return (
    <Split
      c="teal"
      l={
        <>
          <H>Get your connections from LinkedIn.</H>
          <ol className="gsn-steps">
            {LINKEDIN.pressSteps.map((t, i) => (
              <li key={t}>
                <i aria-hidden="true">{i + 1}</i>
                {t}
              </li>
            ))}
          </ol>
          <Oops t={err} />
          {/* The lime is the next press: LinkedIn, then the word that it is done. */}
          {open ? (
            <button type="button" className="m-btn m-btn-primary gsn-b" onClick={() => void asked()} disabled={busy} aria-busy={busy} data-session-asked>
              {busy ? <Spin /> : null}I requested it
            </button>
          ) : (
            <a className="m-btn m-btn-primary gsn-b" href={LINKEDIN.page} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(true)} data-session-linkedin>
              <BrandLogo brand="linkedin" size={26} named />
              Open LinkedIn
            </a>
          )}
          <div className="gsn-q">
            {open ? (
              <a className="gsn-link" href={LINKEDIN.page} target="_blank" rel="noopener noreferrer">
                Open LinkedIn
              </a>
            ) : null}
            {/* A file is spoken of once they asked LinkedIn for it. */}
            {v.people.asked ? <FileButton won={won} onErr={setErr} /> : null}
            {google ? <Quiet t="Use Google instead" go={() => startGoogle({ from: "session" })} /> : null}
            <Later go={later} />
          </div>
        </>
      }
      r={
        <>
          <div className="gsn-mail">
            <small>In about a day</small>
            <b>LinkedIn emails you a file</b>
            <p>Upload it here when you get it.</p>
          </div>
          <CoMap me={me} nodes={v.five.map((co) => ({ co }))} how="ask" />
        </>
      }
    />
  );
}

const SLACK_SAID: Record<string, string> = { denied: "Slack isn't connected yet.", failed: "Slack didn't connect. Try again, or use email." };
/** The first company's line, without its name in front. */
export const leadLine = (v: SessionView): string => (v.lead ? underName(v.lead) : "");
export function AlertsAsk({ v, act, home, again, later, won, said }: AskProps) {
  const [err, setErr] = useState<string | null>((said && SLACK_SAID[said]) || null);
  const [busy, setBusy] = useState<"slack" | "email" | null>(null);
  const confirm = v.slack.state === "confirm";
  const email = async () => {
    setBusy("email");
    setErr(null);
    const r = await act({ type: "journeyMark", what: "slackEmail" }, { quiet: true, silentError: true });
    if (r.ok) await won();
    else setErr(r.message || "That didn't save. Try again.");
    setBusy(null);
  };
  const yes = async () => {
    setBusy("slack");
    setErr(null);
    const ok = await fetch("/api/integrations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "confirmSlack" }) }).then((r) => r.ok, () => false);
    if (ok) await won();
    else setErr(SLACK_SAID.failed);
    setBusy(null);
  };
  const start = "/api/integrations/slack/start?from=session";
  return (
    <Split
      c="plum"
      l={
        <>
          <H home={home}>{confirm ? `Post your alerts in ${v.slack.channel ?? "that channel"}?` : home && !again ? "Next, get your first company alert." : "Get your first company alert."}</H>
          <p className="gsn-p">{confirm ? "Everyone in that channel will see them." : "Merlin will let you know when a company might need you."}</p>
          <Oops t={err} />
          {confirm ? (
            <button type="button" className="m-btn m-btn-primary gsn-b" onClick={() => void yes()} disabled={!!busy} aria-busy={busy === "slack"}>
              {busy === "slack" ? <Spin /> : null}Post there
            </button>
          ) : v.slack.can ? (
            <a className="m-btn m-btn-primary gsn-b" href={start} data-session-slack>
              <BrandLogo brand="slack" size={26} />
              Connect Slack
            </a>
          ) : (
            <button type="button" className="m-btn m-btn-primary gsn-b" onClick={() => void email()} disabled={!!busy} aria-busy={!!busy}>
              {busy ? <Spin /> : null}Get alerts by email
            </button>
          )}
          <div className="gsn-q">
            {confirm && v.slack.can ? (
              <a className="gsn-link" href={start}>
                Pick another channel
              </a>
            ) : null}
            {confirm || v.slack.can ? <Quiet t="Use email instead" go={() => void email()} off={!!busy} /> : null}
            <Later go={later} again={again} />
          </div>
        </>
      }
      r={<SlackPost co={v.lead} line={leadLine(v)} when={null} />}
    />
  );
}

const firstOf = (n: string) => n.trim().split(/\s+/)[0];
export function InviteAsk({ me, v, home, again, later, won }: AskProps) {
  const [mail, setMail] = useState<string | null>(v.invite ? null : "");
  const [note, setNote] = useState<GrowNote | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const typed = mail !== null;
  const ok = !!mail && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(mail.trim());
  const who = typed ? { email: mail.trim() } : { cand: v.invite!.id };
  const name = note?.name ?? (typed ? null : v.invite!.name);
  const first = name ? firstOf(name) : null;
  const read = async () => {
    // The button works on every tap: what is wrong is said at the field.
    if (typed && !ok) {
      setErr(mail.trim() ? "Check that email. It should look like name@company.com." : "Type their email first.");
      return field.current?.focus();
    }
    setBusy(true);
    setErr(null);
    const r = await loadGrowNote(who);
    setBusy(false);
    if ("error" in r) return setErr(r.error);
    if (r.member) return setErr(`${firstOf(r.member.name)} is already on Merlin. Invite someone else.`);
    setNote(r);
  };
  const send = async (how: "send" | "copy") => {
    setBusy(true);
    setErr(null);
    if (how === "copy" && !(await copyText(`${note!.note}\n\n${note!.link}`))) return setBusy(false), setErr("That didn't copy. Try again.");
    const r = await sendInvite({ ...who, how });
    if (r.error || r.member) setErr(r.error ?? "They're already on Merlin. Invite someone else.");
    else await won();
    setBusy(false);
  };
  const other = () => (setNote(null), setErr(null), setMail(""));
  return (
    <Split
      c="sun"
      l={
        <>
          <H home={home}>{note ? (first ? `Send ${first} this invite?` : "Send this invite?") : typed ? "Invite a fractional you know." : `Invite ${v.invite!.name}.`}</H>
          {note ? null : typed ? (
            <input ref={field} className="gsn-in" type="email" aria-invalid={!!err} inputMode="email" autoComplete="off" aria-label="Their work email" placeholder="Their work email" value={mail} onChange={(e) => (setMail(e.target.value), setErr(null))} onKeyDown={(e) => e.key === "Enter" && !busy && void read()} />
          ) : (
            <p className="gsn-p">{v.invite!.line}.</p>
          )}
          <Oops t={err} />
          {note ? (
            <button type="button" className="m-btn m-btn-primary gsn-b" onClick={() => void send(note.canSend ? "send" : "copy")} disabled={busy} aria-busy={busy} data-session-send>
              {busy ? <Spin /> : null}
              {note.canSend ? "Send the invite" : "Copy the invite"}
            </button>
          ) : (
            <button type="button" className="m-btn m-btn-primary gsn-b" onClick={() => void read()} disabled={busy} aria-busy={busy}>
              See the invite
              {busy ? <Spin /> : <Arrow />}
            </button>
          )}
          <div className="gsn-q">
            {note?.canSend ? <Quiet t="Copy it instead" go={() => void send("copy")} off={busy} /> : null}
            {note || !typed ? <Quiet t="Pick someone else" go={other} off={busy} /> : null}
            <Later go={later} again={again} />
          </div>
        </>
      }
      r={
        note ? (
          <article className="gsn-letter">
            <small>
              To {typed ? mail.trim() : v.invite!.name}
              <br />
              From {me.name}
            </small>
            <b>{note.mail.subject}</b>
            {note.mail.line ? <p>{note.mail.line}</p> : null}
            <span>{note.mail.cta}</span>
          </article>
        ) : (
          <Both me={me} name={typed ? null : v.invite!.name} bonus={v.bonus} />
        )
      }
    />
  );
}
export function Both({ me, name, bonus }: { me: Me; name: string | null; bonus: number }) {
  return (
    <>
      <div className="gsn-both">
        <div>
          <MyFace me={me} s={72} />
          <b>You</b>
          <span>
            <Coin />
            {bonus}
          </span>
        </div>
        <div>
          {name ? <Face name={name} s={72} /> : <i className="gsn-who">?</i>}
          <b>{name ? firstOf(name) : "Them"}</b>
          <span>
            <Coin />
            {bonus}
          </span>
        </div>
      </div>
      <p className="gsn-cond">You each get {bonus} credits when {name ? firstOf(name) : "they"} {name ? "finishes" : "finish"} setup.</p>
    </>
  );
}

export const askOf: Partial<Record<Stop, (p: AskProps) => React.JSX.Element>> = { people: PeopleAsk, alerts: AlertsAsk, invite: InviteAsk };
export { coWords };
