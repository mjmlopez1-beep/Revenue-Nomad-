"use client";

/**
 * Set-up's step 2 with Google Drive (RN_GDRIVE): "Who are your clients?" The member picks their client agreements, uploads them, or
 * types the names. The files are read here, one line each, and what was found is checked on step 3 (AutoSetup's review).
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { DRIVE_UI, OFFER } from "@/lib/gdrive/words";
import { FUNCTIONS } from "@/lib/tableFields";
import { CompanyField, type CompanyValue, type KnownCompany } from "../ui/CompanyField";
import { AskCard, Drive, DriveButton, FileRow, offerSays, SignedBars, UploadButton } from "../post/gdrive/parts";
import { clearItems, seenWord, useDrive, type DriveView, type FoundClient } from "../post/gdrive/store";
import { radioKeys, radioTab } from "../post/radioGroup";
import { SetupBar } from "../post/ui3/PathBar";
import { CoTile } from "../post/ui3/work/CoTile";

/** Clients typed on this step at most: each is looked up by name. */
const TYPED = 8;

const Example = () => (
  <aside className="gd-exside" aria-hidden="true">
    <div className="gd-ex">
      <div className="gd-ex-p">
        <b>Services agreement</b>
        <i />
        <i style={{ width: "70%" }} />
        Client <mark>Coppervale Health</mark>
        <i />
        Role <mark>Fractional CRO</mark>
        <i style={{ width: "80%" }} />
        Fee <mark>$6,500 a month</mark>
        <i />
        Ends <mark>June 30, 2027</mark>
        <i />
      </div>
      <div className="gd-ex-x">
        <div>
          <small>Companies like it</small>
          <b>11 to look at</b>
        </div>
        <div>
          <small>Signed pay</small>
          <b>$45,500</b>
        </div>
        <div>
          <small>Case study</small>
          <b>Started</b>
        </div>
      </div>
    </div>
  </aside>
);

export function DriveClients({ headRef, bar, step, known, typed, text, onTyped, onText, fn, onFn, extra, has, busy, ready, err, onBack, onSkip, onNext }: {
  headRef: RefObject<HTMLHeadingElement | null>;
  step: number;
  known: KnownCompany[];
  typed: CompanyValue[];
  text: string;
  onTyped: (v: CompanyValue[]) => void;
  onText: (t: string) => void;
  fn: string | null;
  onFn: (f: string) => void;
  /** The shorter set-up's own three bars. */
  bar?: ReactNode;
  /** Seats on file under their name, and the ones they claimed. */
  extra?: ReactNode;
  /** A client is there already (a claimed seat). */
  has: boolean;
  busy: string | null;
  ready: boolean;
  err: string | null;
  onBack: () => void;
  onSkip: () => void;
  onNext: (found: FoundClient[]) => void;
}) {
  const { view, word, items, ask } = useDrive(true, true);
  const [more, setMore] = useState(false);
  const typeIn = () => setTimeout(() => document.querySelector<HTMLInputElement>(".gd-type input")?.focus(), 0);
  const going = items.some((x) => x.state === "wait" || x.state === "reading" || x.state === "ask");
  const bad = items.some((x) => x.state === "no");
  const of = (draft?: string) => view?.found.find((f) => f.id === draft);
  const got = items.flatMap((x) => (x.state === "found" ? (of(x.draft) ?? []) : []));
  const named = got.filter((f) => f.name);
  const next = () => (clearItems(), onNext(got));
  // Everything was read and nothing needs a word: on to the check by itself.
  const on = useRef(next);
  on.current = next;
  const through = items.length > 0 && !going && !bad && ready && !busy;
  useEffect(() => {
    if (!through) return;
    const t = setTimeout(() => on.current(), 900);
    return () => clearTimeout(t);
  }, [through]);

  const page = (h: string, body: ReactNode, foot: ReactNode) => (
    <main className="gd" data-drive-step={ask ? "ask" : items.length ? (going ? "reading" : "read") : typed.length ? "typed" : "offer"}>
      {bar ?? <SetupBar step={step} />}
      <h1 className="m-display as-h1" tabIndex={-1} ref={headRef}>
        {h}
      </h1>
      {body}
      {err ? (
        <p className="as-warn" role="alert">
          {err}
        </p>
      ) : null}
      {foot}
    </main>
  );
  const back = (go = onBack) => (
    <button type="button" className="gd-lk" onClick={go} disabled={!!busy}>
      Back
    </button>
  );
  const list = (still = false) => (
    <ul className="gd-c list" aria-live="polite">
      {items.map((x) => (
        <FileRow key={x.id} x={x} found={of(x.draft)} still={still} onType={typeIn} />
      ))}
    </ul>
  );

  if (ask) return page(DRIVE_UI.picked(items.filter((x) => x.state !== "no").length), <div className="gd-g">{<AskCard more={ask.more} />}{list(true)}</div>, <div className="gd-foot">{back(clearItems)}</div>);
  if (items.length) {
    const done = items.filter((x) => x.state === "found" || x.state === "no").length;
    const h = going ? DRIVE_UI.reading(items.length) : !bad ? DRIVE_UI.found(named.length) : named.length ? DRIVE_UI.foundIn(named.length, items.length) : DRIVE_UI.noneIn(items.length);
    return page(
      h,
      <>
        <div className="gd-g">
          {list()}
          {view?.signed && got.length ? (
            <section className="gd-c">
              <SignedBars s={view.signed} />
            </section>
          ) : (
            <Example />
          )}
        </div>
        {going ? (
          <div className="gd-bar" role="progressbar" aria-label="Reading your files" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={done}>
            <i style={{ width: `${Math.max(6, (done / items.length) * 100)}%` }} />
          </div>
        ) : null}
      </>,
      <div className="gd-foot">
        {back(clearItems)}
        {going ? null : (
          <span className="gd-a in">
            <DriveButton view={view} from="onboard" cls={named.length ? "gd-b" : "gd-b lime"} />
            {named.length ? (
              <button type="button" className="gd-b lime" onClick={next} disabled={!!busy || !ready} aria-busy={!!busy}>
                {busy ?? DRIVE_UI.see(named.length)}
              </button>
            ) : null}
          </span>
        )}
      </div>,
    );
  }

  const says = offerSays(view, word);
  const any = has || typed.length > 0 || text.trim().length > 1;
  const start = any && !has;
  const offer = (
    <section className={`gd-c main${view ? "" : " wait"}`} data-drive-offer role={word ? "status" : undefined}>
      <div className="gd-top">
        <span className="gd-t">
          <Drive />
        </span>
        <div>
          <h2 className="gd-h">{says.title}</h2>
          {says.line ? <p className="gd-l">{says.line}</p> : null}
        </div>
      </div>
      <div className="gd-a">
        <DriveButton view={view} from="onboard" cls={start ? "gd-b" : "gd-b lime"} go={seenWord} />
        <UploadButton />
      </div>
    </section>
  );
  const field = !typed.length || more || !!text;
  const type = (
    <section className="gd-c gd-type">
      <h2 className="gd-h">Add them yourself</h2>
      {typed.length ? (
        <ul>
          {typed.map((v, k) => (
            <li key={`${v.id ?? v.name}${k}`} className="gd-r">
              <CoTile id={v.id} name={v.name} site={v.website} s={40} />
              <div>
                <b>{v.name}</b>
              </div>
              <button type="button" className="gd-lk" aria-label={`Remove ${v.name}`} onClick={() => onTyped(typed.filter((_, j) => j !== k))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {field ? (
        <div className="gd-field">
          <CompanyField key={typed.length} value={null} known={known} label="Client name or website" placeholder="Client name or website" autoFocus={more} draft={text} onDraft={onText} onChange={(v) => v && (onTyped([...typed, v]), onText(""), setMore(false))} />
        </div>
      ) : null}
      {typed.length && !field && typed.length < TYPED ? (
        <button type="button" className="gd-lk" onClick={() => setMore(true)}>
          + Add another
        </button>
      ) : null}
    </section>
  );
  const work = (
    <section className="gd-c">
      <h2 className="gd-h" id="gd-fn">
        What do you do for them?
      </h2>
      <div className="gd-fns" role="radiogroup" aria-labelledby="gd-fn" onKeyDown={radioKeys}>
        {FUNCTIONS.map((f, i) => (
          <button key={f} type="button" role="radio" aria-checked={fn === f} tabIndex={radioTab(i, FUNCTIONS.indexOf(fn as (typeof FUNCTIONS)[number]))} className={fn === f ? "on" : undefined} onClick={() => onFn(f)}>
            {f}
          </button>
        ))}
      </div>
    </section>
  );
  return page(
    "Who are your clients?",
    <div className="gd-g">
      <div className="gd-col">
        {extra}
        {any ? null : offer}
        {type}
        {any ? work : null}
      </div>
      {any ? <div className="gd-col">{offer}</div> : <Example />}
    </div>,
    <>
      <div className="gd-foot">
        {back()}
        {any ? (
          <button type="button" className="gd-b lime" onClick={() => onNext([])} disabled={!fn || !!busy || !ready} aria-busy={!!busy} aria-describedby={!fn ? "gd-why" : undefined}>
            {busy ?? (ready ? "Next" : "Loading companies")}
          </button>
        ) : (
          <button type="button" className="gd-b" onClick={onSkip} disabled={!!busy || !ready}>
            Skip this step
          </button>
        )}
      </div>
      {any && !fn ? (
        <p className="gd-why" id="gd-why">
          Pick what you do to continue.
        </p>
      ) : null}
    </>,
  );
}
