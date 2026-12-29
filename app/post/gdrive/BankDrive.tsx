"use client";

/**
 * Evidence Bank from the member's agreements (RN_GDRIVE): the first way in on its start screen, then a case study started for each
 * client found, with their name, the member's role and the dates filled in. The member answers what is left.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DRIVE_UI, OFFER } from "@/lib/gdrive/words";
import { CoTile } from "../ui3/work/CoTile";
import { monthWords } from "../ui3/work/money/parts";
import * as api from "../ui3/work/evidence/cases/api";
import { AskCard, DriveButton, FileRow, offerSays, UploadButton } from "./parts";
import { clearItems, seenWord, useDrive, type FoundClient } from "./store";

/** The questions of a case study, and where the first one still open is: who and when are known, or only who. */
const ALL = 6;
const nextQ = (f: FoundClient) => (f.role && f.start && f.fn ? 3 : 2);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function useBankDrive(on: boolean, v: api.CasesView | null, put: (r: api.CaseRow) => void, say: (t: string, bad?: boolean) => void) {
  const s = useDrive(on, on);
  const [made, setMade] = useState<string[] | null>(null);
  const { items, ask, view } = s;
  const going = !!ask || items.some((x) => x.state === "wait" || x.state === "reading");
  const got = items.flatMap((x) => (x.state === "found" ? (view?.found.find((f) => f.id === x.draft && f.name) ?? []) : []));
  const busy = useRef(false);
  const ready = on && !!v && items.length > 0 && !going && got.length > 0;
  const start = async () => {
    if (busy.current || !v) return;
    busy.current = true;
    const ids: string[] = [];
    // Free holds one.
    let room = v.can === "one" ? 1 - v.cases.length : v.limit - v.cases.length;
    for (const f of got) {
      const had = v.cases.find((c) => same(c.c.clientName ?? "", f.name!));
      if (had) {
        if (!had.locked && !ids.includes(had.id)) ids.push(had.id);
        continue;
      }
      if (room <= 0) continue;
      const r = await api.save({ client: { name: f.name, ...(f.site ? { site: f.site } : {}) }, ...(f.role ? { role: f.role } : {}), ...(f.fn ? { fn: f.fn } : {}), ...(f.start ? { start: f.start } : {}), ...(f.end ? { end: f.end } : {}), at: nextQ(f), draft: f.id });
      if (api.failed(r)) {
        say(r.error, true);
        break;
      }
      room--;
      put(r);
      ids.push(r.id);
    }
    busy.current = false;
    if (ids.length) setMade(ids);
  };
  return { ...s, on, going, got, ready, start, made, done: () => (clearItems(), setMade(null)) };
}
type D = ReturnType<typeof useBankDrive>;

/** The first card on the start screen, or what is happening to the files. */
export function BankWay({ d }: { d: D }) {
  const says = offerSays(d.view, d.word);
  return (
    <section className="cst-card" data-way="files">
      <span className="cst-tab green">From your files</span>
      <div>
        <h2 className="cst-big">{says.title}</h2>
        {says.line ? <p>{OFFER.line}</p> : null}
        <DriveButton view={d.view} from="evidence" back="/?p=evidence" go={seenWord} />
        <UploadButton />
      </div>
    </section>
  );
}
/** The files on their way, or the ones that can't be used. Nothing picked: the start screen itself. */
export function BankFiles({ d, side, onQuestions }: { d: D; side: ReactNode; onQuestions: () => void }) {
  const auto = d.ready && !d.items.some((x) => x.state === "no") && !d.made;
  const run = useRef(d.start);
  run.current = d.start;
  useEffect(() => {
    if (auto) void run.current();
  }, [auto]);
  const n = d.items.length;
  return (
    <div data-bank-files={d.ask ? "ask" : d.going ? "reading" : "read"}>
      <h1>{d.ask ? DRIVE_UI.picked(n) : d.going ? DRIVE_UI.reading(n) : d.got.length ? DRIVE_UI.foundIn(d.got.length, n) : DRIVE_UI.noneIn(n)}</h1>
      <div className="cst-st">
        <div className="gd-cs">
          {d.ask ? <AskCard more={d.ask.more} /> : null}
          <ul className="gd-c list" aria-live="polite">
            {d.items.map((x) => (
              <FileRow key={x.id} x={x} found={d.view?.found.find((f) => f.id === x.draft)} still={!!d.ask} onType={onQuestions} />
            ))}
          </ul>
          {d.going || d.ask ? null : (
            <div>
              {d.got.length && !auto ? (
                <button type="button" className="gd-b lime" onClick={() => void d.start()}>
                  {DRIVE_UI.start(d.got.length)}
                </button>
              ) : null}
              <button type="button" className="gd-b" onClick={d.done}>
                Back
              </button>
            </div>
          )}
        </div>
        {side}
      </div>
    </div>
  );
}

const years = (r: api.CaseRow) => [r.c.role, r.c.start ? `${r.c.end ? "" : "since "}${monthWords(r.c.start.slice(0, 7))}${r.c.end ? ` to ${monthWords(r.c.end.slice(0, 7))}` : ""}` : null].filter(Boolean).join(r.c.end ? " · " : " ");
export function BankMade({ rows, side, onOpen, onBack }: { rows: api.CaseRow[]; side: ReactNode; onOpen: (r: api.CaseRow) => void; onBack: () => void }) {
  return (
    <div data-made-files>
      <button type="button" className="gd-lk" onClick={onBack}>
        Evidence Bank
      </button>
      <h1>{DRIVE_UI.studies(rows.length)}</h1>
      <div className="cst-st">
        <div className="gd-cs">
          {rows.map((r, i) => {
            const at = Math.min(ALL, Math.max(1, r.c.page?.at ?? 1));
            const left = ALL - at + 1;
            const name = r.c.clientName ?? "Your client";
            return (
              <section key={r.id} className="gd-c" data-started={name}>
                <div className="gd-top">
                  <CoTile name={name} site={r.c.clientSite} s={44} />
                  <div>
                    <h2 className="gd-h">{name}</h2>
                    {years(r) ? <p className="gd-l">{years(r)}</p> : null}
                  </div>
                </div>
                <div className="gd-seg" aria-hidden="true">
                  {Array.from({ length: ALL }, (_, k) => (
                    <i key={k} className={k < at - 1 ? "on" : undefined} />
                  ))}
                </div>
                <button type="button" className={`gd-b${i ? "" : " lime"}`} aria-label={`${DRIVE_UI.answer(left)} for ${name}`} onClick={() => onOpen(r)}>
                  {r.at === "going" ? DRIVE_UI.answer(left) : "Open it"}
                </button>
              </section>
            );
          })}
        </div>
        {side}
      </div>
    </div>
  );
}
