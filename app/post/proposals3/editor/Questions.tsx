"use client";

/**
 * The questions a page from a template still has (RN_P3_TEMPLATES, lib/proposals/p3/blanks.ts): one at a time, and one answer fills every
 * place it stands. "Take these out" shows each line it changes before it does. Every answer can be changed later, here or on the page.
 */
import { useEffect, useRef, useState } from "react";
import type { View3 } from "@/lib/proposals/p3/server";
import type { PageBlank } from "@/lib/proposals/p3/blanks";
import { ANSWER_LONG } from "@/lib/proposals/p3/types";
import { useLayer } from "../../../ui/layer";
import { Ic } from "../icons";
import { Say, spoken } from "../template/blank";
import "../template/templates.css";
import "./questions.css";

/** What an answer looks like, in the empty field. */
const LIKE: Record<string, string> = { "[client]": "Company name", "[client contact]": "First and last name", "[contact]": "First and last name", "[date]": "March 15", "[amount]": "$500,000", "[number]": "12", "[your tool]": "HubSpot", "[place]": "Austin" };
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
type Answer = { group: number; say: string } | { group: number; out: true } | { back: true };

const Bits = ({ l }: { l: PageBlank["lines"][number] }) => <>{l.bits.map((b, i) => (b.on ? <mark key={i}>{spoken(b.t)}</mark> : <Say key={i} t={b.t} />))}</>;
const Where = ({ l, show }: { l: PageBlank["lines"][number]; show: boolean }) => (show ? <small><Say t={l.where} /></small> : null);

export function Questions({ v, first, send, onClose }: { v: View3; first: number | null; send: (a: Answer) => Promise<string | null>; onClose: () => void }) {
  const all = v.blanks ?? [];
  const open = all.filter((q) => q.say === undefined);
  const [at, setAt] = useState<number | null>(first);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [out, setOut] = useState(false);
  const [say, setSay] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const q = all.find((x) => x.group === at) ?? open.find((x) => !skipped.includes(x.group)) ?? null;
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useLayer(ref, { back: false, onEscape: onClose, tab: "trap", first: (root) => root.querySelector<HTMLElement>("input") });
  const key = q ? `${q.group}${out}` : "list";
  useEffect(() => {
    setSay(q?.say ?? "");
    setErr(null);
    if (q && !out) input.current?.focus({ preventScroll: true });
    else ref.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    ref.current?.scrollTo(0, 0);
    // A new question, or the lines of this one: never on a letter typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const go = async (a: Answer) => {
    if (busy) return;
    setBusy(true);
    const no = await send(a);
    setBusy(false);
    setErr(no);
    if (!no) setAt(null), setOut(false);
  };
  const changing = q?.say !== undefined;
  /** Until something else on the page changes. */
  const undo = v.p3.tpl?.last ? <button type="button" className="tpl-link" disabled={busy} data-bq-back onClick={() => void go({ back: true })}>Put the lines back</button> : null;
  const lines = q?.lines.filter((l) => l.bits.some((b) => b.on)) ?? [];
  const list = (xs: PageBlank["lines"], left: boolean) => (
    <ul className="bq-lines">
      {xs.map((l, i) => (
        <li key={i}>
          <Where l={l} show={!i || xs[i - 1].where !== l.where} />
          {left ? <s><Bits l={l} /></s> : <span><Bits l={l} /></span>}
          {left && l.left ? <span className="left"><b>Stays:</b> <Say t={l.left} /></span> : null}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="ps-modal bq-scrim">
      <div className="tpl bq" role="dialog" aria-modal="true" aria-labelledby="bq-h" ref={ref} data-questions>
        <div className="bq-top">
          <span className="bq-tab">{!q ? "Your answers" : changing ? "Change an answer" : `${count(open.length, "question")} left`}</span>
          <button type="button" className="tpl-x" aria-label="Close the questions" onClick={onClose}><Ic n="x" s={18} /></button>
        </div>
        {!q ? (
          <>
            <h2 id="bq-h" tabIndex={-1}>{open.length ? `${count(open.length, "question")} still open` : "Every blank is filled in"}</h2>
            <ul className="bq-list">
              {[...open, ...all.filter((x) => x.say !== undefined)].map((x) => (
                <li key={x.group}>
                  <span><small>{x.say === undefined ? count(x.places, "place") : `${x.name}, ${count(x.places, "place")}`}</small><b>{x.say ?? x.ask}</b></span>
                  <button type="button" className="tpl-soft sm" aria-label={x.say === undefined ? `Answer: ${x.ask}` : `Change ${x.say}`} onClick={() => setAt(x.group)}>{x.say === undefined ? "Answer" : "Change"}</button>
                </li>
              ))}
            </ul>
            {undo}
            {err ? <p className="tpl-err" role="alert">{err}</p> : null}
            <button type="button" className="tpl-go wide" data-bq-page onClick={onClose}>See the page</button>
          </>
        ) : out ? (
          <>
            <h2 id="bq-h" tabIndex={-1}>{q.lines.length === 1 ? "1 line would change" : `${q.lines.length} lines would change`}</h2>
            {list(q.lines, true)}
            {err ? <p className="tpl-err" role="alert">{err}</p> : null}
            <div className="tpl-stack">
              <button type="button" className="tpl-go wide" disabled={busy} data-bq-out onClick={() => void go({ group: q.group, out: true })}>{q.places === 1 ? "Take it out" : "Take these out"}</button>
              <button type="button" className="tpl-soft wide" onClick={() => setOut(false)}>Keep {q.places === 1 ? "it" : "them"}</button>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => (e.preventDefault(), void go({ group: q.group, say }))}>
            <h2 id="bq-h" tabIndex={-1}>{changing ? `Change ${q.say}` : q.ask}</h2>
            {list(lines.slice(0, 1), false)}
            {lines.length > 1 ? <details className="bq-more" key={q.group}><summary>See {count(lines.length - 1, "more line")}</summary>{list(lines.slice(1), false)}</details> : null}
            <input ref={input} className="bq-input" value={say} maxLength={ANSWER_LONG} placeholder={LIKE[q.blank] ?? "Type it here"} aria-labelledby="bq-h" autoComplete="off" onChange={(e) => setSay(e.target.value)} />
            {err ? <p className="tpl-err" role="alert">{err}</p> : null}
            <button type="submit" className="tpl-go wide" disabled={busy || !say.trim() || say === q.say} data-bq-fill>{q.places === 1 ? "Fill it in" : `Fill in ${q.places} places`}</button>
            <div className="tpl-two">
              {changing ? <button type="button" className="tpl-soft" onClick={() => setAt(null)}>Back</button> : (
                <>
                  <button type="button" className="tpl-soft" data-bq-skip onClick={() => (setSkipped([...skipped, q.group]), setAt(null))}>Skip for now</button>
                  <button type="button" className="tpl-soft" data-bq-show onClick={() => setOut(true)}>{q.places === 1 ? "Take it out" : "Take these out"}</button>
                </>
              )}
            </div>
            {changing ? null : undo}
          </form>
        )}
      </div>
    </div>
  );
}
