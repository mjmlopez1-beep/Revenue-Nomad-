"use client";

/**
 * Set-up's three questions on the first day (RN_FIRSTDAY; owner, Dec 31, 2026, the approved drawing): one question on the screen at a
 * time, in the look of "Unlock company". Their clients first, then what they do, then where the clients are. A tap on a block or a card
 * answers it and moves on. AutoSetup.tsx keeps every answer, so Back, a reload and Not now all find them.
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { FUNCTIONS } from "@/lib/tableFields";
import { CompanyField, type CompanyValue, type KnownCompany } from "../ui/CompanyField";
import { typedCompany } from "../ui/companyMatch";
import { CompanyLogo } from "../ui/shared";
import { Arrow, Scene, Tick, type Place } from "../post/ui3/firstday/art";
import { tileColor } from "../post/ui3/work/tileColor";
import { SetupBar } from "../post/ui3/PathBar";
import { QUICK_CLIENTS } from "./audit";
import "./questions.css";

const NTH = ["first", "second", "third"];
const AT: Place[] = ["dawn", "lake", "night"];
const Back = ({ go, busy }: { go: () => void; busy: boolean }) => (
  <button type="button" className="qs-back" onClick={go} disabled={busy}>
    Back
  </button>
);

export interface QuestionsProps {
  /** 0 their clients, 1 what they do, 2 where the clients are. */
  q: number;
  onQ: (q: number) => void;
  onBack: () => void;
  headRef: RefObject<HTMLHeadingElement | null>;
  quick: (CompanyValue | null)[];
  onQuick: (k: number, v: CompanyValue | null) => void;
  text: string[];
  onText: (k: number, t: string) => void;
  known: KnownCompany[];
  /** They claimed a seat on the way in: a client is in already. */
  claimed: boolean;
  /** What a pasted link said, and the seats on file under their name. */
  above?: ReactNode;
  fn: string | null;
  onFn: (f: string) => void;
  here: string | null;
  country: string | null;
  onCountry: (c: string) => void;
  ready: boolean;
  busy: string | null;
  err: string | null;
}

export function Questions(p: QuestionsProps) {
  const { q, headRef } = p;
  // The question is read out as it opens. The first one starts in its field, where there is a keyboard for it.
  useEffect(() => {
    const field = q === 0 && window.innerWidth > 700 ? document.querySelector<HTMLInputElement>(".qs .cf-input") : null;
    (field ?? headRef.current)?.focus({ preventScroll: true });
  }, [q, headRef]);
  return (
    <main className="as-step qs" data-question={p.q + 1}>
      <SetupBar step={2} own />
      <h1 className="m-display as-h1 sm" tabIndex={-1} ref={p.headRef} id="qs-h">
        {p.q === 0 ? (p.claimed ? "Who else have you worked with?" : "Who have you worked with?") : p.q === 1 ? "What do you do as a fractional?" : "Where are your clients?"}
      </h1>
      {p.q === 0 ? <Clients {...p} /> : p.q === 1 ? <Work {...p} /> : <Where {...p} />}
      {p.err ? (
        <p className="as-warn" role="alert">
          {p.err}
        </p>
      ) : null}
      <Back go={p.onBack} busy={!!p.busy} />
    </main>
  );
}

function Clients({ quick, onQuick, text, onText, known, claimed, above, onQ }: QuestionsProps) {
  const slots = quick.slice(0, QUICK_CLIENTS);
  const open = slots.findIndex((v) => !v);
  const n = slots.filter(Boolean).length;
  const box = useRef<HTMLDivElement>(null);
  const [none, setNone] = useState(false);
  const words = open < 0 ? "" : (text[open] ?? "");
  useEffect(() => {
    if (words || n) setNone(false);
  }, [words, n]);
  const next = () => {
    // Words still in the box are a client too, taken as typed, and shown as one if they come back.
    const left = open < 0 ? null : typedCompany(words);
    if (left) {
      onQuick(open, left);
      onText(open, "");
    } else if (!n && !claimed) {
      setNone(true);
      return box.current?.querySelector("input")?.focus();
    }
    onQ(1);
  };
  // Two places as the page opens, and the third once two are in.
  const places = Math.min(QUICK_CLIENTS, Math.max(2, n + 1, slots.reduce((a, v, k) => (v ? k + 1 : a), 0)));
  return (
    <>
      {above}
      <div className="qs-two">
        <section className={`qs-card night${open < 0 ? " full" : ""}`} ref={box} aria-label="Add a client">
          <div className="qs-sc">
            <Scene at="night" />
          </div>
          <div className="qs-in">
            {open < 0 ? (
              <p className="qs-all" role="status" data-question-full>
                That&apos;s all 3.
              </p>
            ) : (
              <CompanyField
                key={open}
                wall
                value={null}
                known={known}
                label={`Your ${NTH[open]} client`}
                placeholder="A name or a website"
                autoFocus={n > 0}
                draft={words}
                onDraft={(t) => onText(open, t)}
                onChange={(v) => {
                  onQuick(open, v);
                  onText(open, "");
                }}
              />
            )}
            {none ? (
              <p className="qs-need" role="alert">
                Add one client first.
              </p>
            ) : null}
          </div>
        </section>
        <div className="qs-col">
          <ul className={`qs-cos n${places}`} aria-label="Your clients">
            {slots.slice(0, places).map((v, k) => (
              <li key={k} className={`qs-co ${AT[k]}${v ? " in" : ""}`} data-question-client={v ? v.name : ""}>
                <div className="qs-sc">
                  <Scene at={AT[k]} />
                </div>
                <div className="qs-r">
                  {v ? <CompanyLogo name={v.name} domain={v.website} seed={v.id} bySite letters={1} tint={{ background: tileColor(v.name, 60), color: "#fff" }} /> : <span className="qs-empty" aria-hidden="true" />}
                  <span>
                    <b>{v ? v.name : `Your ${NTH[k]} client`}</b>
                    <small>{v ? `Your ${NTH[k]} client` : k ? "Add another for better matches." : "Start with a recent one."}</small>
                  </span>
                  {v ? (
                    <button type="button" className="qs-change" aria-label={`Change ${v.name}`} onClick={() => onQuick(k, null)}>
                      Change
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          <button type="button" className="m-btn m-btn-primary qs-next" onClick={next} data-question-next>
            Next
            <Arrow />
          </button>
        </div>
      </div>
    </>
  );
}

function Work({ fn, onFn, onQ, busy }: QuestionsProps) {
  return (
    <div className="qs-fns" role="group" aria-labelledby="qs-h">
      {FUNCTIONS.map((f) => (
        <button key={f} type="button" className={`qs-fn${fn === f ? " on" : ""}`} aria-pressed={fn === f} disabled={!!busy} onClick={() => (onFn(f), onQ(2))} data-question-fn={f}>
          <b>{f}</b>
          {fn === f ? <Tick /> : null}
        </button>
      ))}
    </div>
  );
}

function Where({ here, country, onCountry, ready, busy }: QuestionsProps) {
  const all = [...(here && here !== "United States" ? [here] : []), "United States", ""];
  const at: Place[] = all.length > 2 ? ["lake", "night", "dawn"] : ["night", "dawn"];
  const [tapped, setTapped] = useState<string | null>(null);
  return (
    <div className={`qs-where n${all.length}`} role="group" aria-labelledby="qs-h">
      {all.map((c, k) => (
        <button key={c || "any"} type="button" className={`qs-card ${at[k]}${country === c ? " on" : ""}`} aria-pressed={country === c} disabled={!!busy || !ready} aria-busy={(!!busy && tapped === c) || undefined} onClick={() => (setTapped(c), onCountry(c))} data-question-where={c || "any"}>
          <span className="qs-sc">
            <Scene at={at[k]} />
          </span>
          <span className="qs-in">
            <b>{c || "Anywhere"}</b>
            <span className="qs-show">
              {!ready ? "Loading Merlin's companies" : busy && tapped === c ? busy : "Show my matches"}
              {ready && !busy ? <Arrow /> : null}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
