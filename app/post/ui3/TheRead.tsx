"use client";
/**
 * The read (lib/read/theRead.ts): one short card at the top of a company page. A color tab, the headline that states
 * the fact, then four labeled lines (Situation, Likely need, Who to approach, Your angle), each with where it came from
 * and how sure Merlin is. Buttons: Draft the note (to the person the read names) and, when nobody has checked who
 * leads the function yet, the one-tap ask that earns a credit. Everything else sits behind How this works.
 *
 * NeedTip: the Need cell's one line of facts ("Posted Enterprise Account Executive, Dec 15. Also hiring ..."), on hover
 * on a desktop and on a tap on a phone.
 */
import { useId, useState, type ReactNode } from "react";
import type { Read } from "@/lib/read/theRead";
import { dayWords, whoLeadsAsk } from "@/lib/read/leaderStatus";
import { HowThis } from "../HowThis";
import { Ic } from "./icons";
import "./theRead.css";

const CONF_CLS: Record<string, string> = { Confirmed: "ok", Likely: "maybe", "One read": "none", "Not known": "none" };

export function TheRead({ read, onDraft, onWhoLeads, draftTo }: { read: Read; onDraft: (() => void) | null; onWhoLeads: (() => void) | null; /** The first name the note goes to, for the button. */ draftTo: string | null }) {
  const ask = read.leader.state === "unchecked" && onWhoLeads;
  const checks = read.leader.checks.filter((k) => k.ran);
  return (
    <section className="m-panel m-tabbed rd" aria-labelledby="rd-h" data-the-read={read.strategy.key} data-leader-state={read.leader.state}>
      <p className="m-eyebrow tab cobalt">The read</p>
      <h2 className="m-h3" id="rd-h">
        {read.head}
      </h2>
      <ul className="rd-rows">
        {read.lines.map((l) => (
          <li key={l.label} data-rd-line={l.label}>
            <b>{l.label}</b>
            <span>{l.text}</span>
            <small>
              <i className={`rd-conf ${CONF_CLS[l.confidence] ?? "none"}`}>{l.confidence}</i>
              {l.source ? ` · ${l.source}` : ""}
            </small>
          </li>
        ))}
      </ul>
      {onDraft || ask ? (
        <div className="nm-acts rd-acts">
          {onDraft ? (
            <button type="button" className="m-btn m-btn-primary" data-rd-draft onClick={onDraft}>
              <Ic n="mail" />
              {draftTo ? `Write to ${draftTo}` : "Draft the note"}
            </button>
          ) : null}
          {ask ? (
            <button type="button" className="m-btn m-btn-secondary" data-rd-who-leads onClick={onWhoLeads}>
              {whoLeadsAsk(read.fn)}
              <span className="rd-earn">+1</span>
            </button>
          ) : null}
        </div>
      ) : null}
      <HowThis>
        <p>
          Merlin reads who leads {read.leader.fn === read.fn ? "your function" : read.leader.fn} here from people on file, their team page, members&apos; reports and their own job postings.
          {checks.length ? ` Checked: ${checks.map((k) => `${k.label}${k.at ? `, ${dayWords(k.at, Date.now())}` : ""}`).join("; ")}.` : " Nothing has been checked yet."}
        </p>
        <p>The likely need comes from who leads, what they are hiring and the team&apos;s size. Your angle is your closest seat or result to that need.</p>
        {read.leader.state === "unchecked" ? <p>Tell Merlin who leads it and earn 1 credit.</p> : null}
      </HowThis>
    </section>
  );
}

/** The Need cell's facts: a hover on a desktop, a tap on a phone. The words are always there for a screen reader. */
export function NeedTip({ tip, children }: { tip: string | null; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!tip) return <>{children}</>;
  return (
    <span className={`rd-tip${open ? " open" : ""}`} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} data-need-tip>
      <button type="button" className="rd-tip-btn" aria-describedby={id} aria-expanded={open} onClick={() => setOpen((v) => !v)} onBlur={() => setOpen(false)}>
        {children}
      </button>
      <span role="tooltip" id={id} className="rd-tip-box">
        {tip}
      </span>
    </span>
  );
}

/** Behind Home's recommendation: the same four lines as the company page's read, closed until the member opens them. */
export function ReadPeek({ read }: { read: Read }) {
  return (
    <div data-read-peek={read.strategy.key}>
      <HowThis label="See the read">
        <ul className="rd-rows rd-peek">
          {read.lines.map((l) => (
            <li key={l.label}>
              <b>{l.label}</b>
              <span>{l.text}</span>
              <small>
                <i className={`rd-conf ${CONF_CLS[l.confidence] ?? "none"}`}>{l.confidence}</i>
                {l.source ? ` · ${l.source}` : ""}
              </small>
            </li>
          ))}
        </ul>
      </HowThis>
    </div>
  );
}
