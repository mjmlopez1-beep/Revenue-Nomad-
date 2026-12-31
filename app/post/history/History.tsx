"use client";

/**
 * Warm paths from your history (owner approved the mockups, Dec 19, 2026; lib/history/view.ts, GET /api/history):
 *
 *   HistoryCards     Crystal Ball's "From your history": beside the daily signals, never counted in them (owner call 1).
 *                    A history firm's new company, a company that shares a backer with a seat, someone the member worked
 *                    with joining a company. Tagged "Outside your ideal client" when it is.
 *   HistoryWayRows   the company page's Ways in rows "From your history".
 *   HistoryBackers   the company page's Backers: every backer, the member's history firms first and highlighted.
 *   HistoryMap       Your map's "From your history" chip and its rows.
 *   Congratulate     the drafted note, sent only when the member taps Send (owner call 2): Approve and send where Gmail
 *                    sending is on, else Open in Gmail or Copy. Nothing goes out on its own.
 *
 * Each draws nothing while both switches (RN_INVESTOR_HISTORY, RN_PEOPLE_MOVES) are off: the read answers `on` false.
 * Minimal words: a tab, one headline, at most one short line, buttons of 2 to 4 words. No source or privacy boxes.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import type { CompanyBackers, HistoryCard, HistoryCo, HistoryView, HistoryWay } from "@/lib/history/view";
import { CompanyLogo, coTint, companyInitials, useToast } from "../../ui/shared";
import { useApp } from "../shell/pages";
import { addWords } from "../ui3/coActs";
import { pipeAddedToast, useCoActs } from "../ui3/data";
import { Sheet } from "../ui3/work/parts";
import { SendSheet, draftKey } from "../send/Send";
import { useSend } from "../send/sendStore";
import { gmailLink } from "@/lib/moveNote";
import "./history.css";

/* ---------- the read ---------- */

type Snap = { v: HistoryView | null; at: number };
let snap: Snap = { v: null, at: 0 };
let inflight: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
function loadHistory(force = false) {
  if (inflight || (!force && snap.at && Date.now() - snap.at < 60_000)) return;
  inflight = fetch("/api/history", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: HistoryView | null) => void ((snap = { v: j && j.on ? { on: j.on, cards: j.cards ?? [], ways: j.ways ?? [] } : null, at: Date.now() }), emit()))
    .catch(() => void ((snap = { ...snap, at: Date.now() }), emit()))
    .finally(() => void (inflight = null));
}
/** The member's history view, read once a minute at most. Null until read, or when both switches are off. */
export function useHistory(): HistoryView | null {
  const s = useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => snap,
    () => snap,
  );
  useEffect(() => loadHistory(), []);
  const v = s.v;
  return v && (v.on.investors || v.on.moves) ? v : null;
}

/** One company's part (the company page). */
function useCompanyHistory(coId: string | null): { way: HistoryWay | null; backers: CompanyBackers | null } | null {
  const [v, setV] = useState<{ id: string; way: HistoryWay | null; backers: CompanyBackers | null } | null>(null);
  useEffect(() => {
    if (!coId) return;
    let live = true;
    fetch(`/api/history?co=${encodeURIComponent(coId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { on?: { investors: boolean; moves: boolean }; way?: HistoryWay | null; backers?: CompanyBackers | null } | null) => {
        if (live && j?.on && (j.on.investors || j.on.moves)) setV({ id: coId, way: j.way ?? null, backers: j.backers ?? null });
      })
      .catch(() => {});
    return () => void (live = false);
  }, [coId]);
  return v && v.id === coId ? v : null;
}

/* ---------- small parts ---------- */

export const HISTORY_TAB = { investor: "Your investor", backer: "Your investor", "people-move": "Someone you worked with" } as const;
const OUTSIDE = "Outside your ideal client";
const SECTION = "From your history";
const coName = (c: HistoryCo) => c.name ?? "This company";
const shortCo = (name: string) => {
  const w = name.trim().split(/\s+/);
  return w.length > 1 && w[0].length >= 3 ? w[0] : name.trim();
};
const openWords = (c: HistoryCo) => (c.name ? `Open ${shortCo(c.name)}` : "Open company");

function Logo({ co, s = 44 }: { co: HistoryCo; s?: number }) {
  const shown = co.name;
  return (
    <span className={`m-logo hs-logo${shown ? "" : " locked"}`} data-initials={shown ? companyInitials(shown).slice(0, 2) : undefined} style={{ "--s": `${s}px`, ...(shown ? { "--mt-bg": coTint(shown).background, "--mt-fg": coTint(shown).color } : {}) } as CSSProperties} aria-hidden="true">
      <CompanyLogo name={shown ?? "Locked company"} domain={co.domain} hidden={!shown} seed={co.id} />
    </span>
  );
}
/** A firm or a person as initials: never a picture taken from anywhere but their own site. */
function Initials({ name, tone = "firm" }: { name: string; tone?: "firm" | "person" }) {
  return (
    <span className={`hs-ini hs-ini-${tone}`} style={{ "--mt-bg": coTint(name).background, "--mt-fg": coTint(name).color } as CSSProperties} aria-hidden="true">
      {companyInitials(name).slice(0, 2)}
    </span>
  );
}
function Tags({ kind, outside, ways }: { kind?: HistoryCard["kind"] | "worked-with" | "investor"; outside?: boolean; ways?: number }) {
  const label = kind === "people-move" || kind === "worked-with" ? HISTORY_TAB["people-move"] : kind ? HISTORY_TAB.investor : null;
  return (
    <div className="hs-tags">
      {ways && ways > 1 ? <span className="hs-tag hs-tag-ways">{ways} ways in</span> : null}
      {label && <span className={`hs-tag ${label === HISTORY_TAB.investor ? "hs-tag-inv" : "hs-tag-person"}`}>{label}</span>}
      {outside && <span className="hs-tag hs-tag-out">{OUTSIDE}</span>}
    </div>
  );
}

/* ---------- Congratulate: sent only on the member's tap ---------- */

export function Congratulate({ note, coId, onClose }: { note: NonNullable<HistoryCard["note"]>; coId: string; onClose: () => void }) {
  const send = useSend();
  if (send.on) return <SendSheet d={{ key: draftKey(`congrats:${coId}`, note.toName), kind: "network", toName: note.toName, subject: note.subject, body: note.body, company: coId }} title={`A note to ${note.toName.split(/\s+/)[0]}`} onClose={onClose} />;
  return <CongratsPlain note={note} onClose={onClose} />;
}
function CongratsPlain({ note, onClose }: { note: NonNullable<HistoryCard["note"]>; onClose: () => void }) {
  const toast = useToast();
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState(note.subject);
  const [body, setBody] = useState(note.body);
  const gmail = gmailLink(to.trim(), subject, body);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${body}`);
      toast("Copied.");
    } catch {
      toast("Select the note and copy it.", true);
    }
  };
  return (
    <div className="w3">
      <Sheet
        title={`A note to ${note.toName.split(/\s+/)[0]}`}
        onClose={onClose}
        foot={
          <>
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => void copy()}>
              Copy note
            </button>
            {gmail && (
              <a className="m-btn m-btn-primary m-btn-sm" href={gmail} target="_blank" rel="noopener noreferrer" onClick={onClose}>
                Send
              </a>
            )}
          </>
        }
      >
        <label className="an-f">
          <span>To</span>
          <input type="email" inputMode="email" autoComplete="off" spellCheck={false} placeholder={`${note.toName.split(/\s+/)[0]}'s email`} value={to} onChange={(e) => setTo(e.target.value)} maxLength={254} />
        </label>
        <label className="an-f">
          <span>Subject</span>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
        </label>
        <label className="an-f">
          <span>Note</span>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={8} />
        </label>
      </Sheet>
    </div>
  );
}

/* ---------- backers focus (See backers) ---------- */

let backersFocus: string | null = null;

/* ---------- Crystal Ball ---------- */

function useActs() {
  const c = useApp();
  const acts = useCoActs();
  const toast = useToast();
  const save = useCallback(async (id: string) => pipeAddedToast(toast, await acts.addPipe(id), { id, openCompany: c.openCompany }), [acts, c.openCompany, toast]);
  return { open: c.openCompany, save };
}

export function HistoryCard({ x }: { x: HistoryCard }) {
  const a = useActs();
  const [note, setNote] = useState(false);
  const person = x.kind === "people-move" ? x.person : null;
  return (
    <article className="hs-card" data-kind={x.kind} data-outside={x.outside || undefined}>
      <Tags kind={x.kind} outside={x.outside} />
      <h3 className="hs-head">{x.head}</h3>
      {x.line && (
        <p className="hs-line">
          {person && <Initials name={person.name} tone="person" />}
          {x.line}
        </p>
      )}
      <div className="hs-acts">
        {person && x.note ? (
          <>
            <button type="button" className="m-btn m-btn-primary" onClick={() => setNote(true)}>
              Congratulate {person.first}
            </button>
            <button type="button" className="m-btn m-btn-secondary" onClick={() => a.open(x.co.id)}>
              {openWords(x.co)}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="m-btn m-btn-primary" onClick={() => a.open(x.co.id)}>
              {openWords(x.co)}
            </button>
            {x.kind === "backer" ? (
              <button type="button" className="m-btn m-btn-secondary" disabled={!x.co.name} onClick={() => ((backersFocus = x.co.id), a.open(x.co.id))}>
                See backers
              </button>
            ) : (
              <button type="button" className="m-btn m-btn-secondary" onClick={() => void a.save(x.co.id)}>
                <SaveWord />
              </button>
            )}
          </>
        )}
      </div>
      {note && x.note && <Congratulate note={x.note} coId={x.co.id} onClose={() => setNote(false)} />}
    </article>
  );
}

/** Crystal Ball's section: beside the daily signals, never in their count. Nothing at all when there is nothing. */
export function HistoryCards() {
  const v = useHistory();
  if (!v?.cards.length) return null;
  return (
    <section className="hs-sec" aria-label={SECTION} data-history-cards>
      <h2 className="m-h3 hs-sec-h">{SECTION}</h2>
      <div className="hs-cards">
        {v.cards.map((x) => (
          <HistoryCard key={x.key} x={x} />
        ))}
      </div>
    </section>
  );
}

/* ---------- the company page ---------- */

/** The company page's Ways in rows "From your history". */
export function HistoryWayRows({ coId }: { coId: string | null }) {
  const v = useCompanyHistory(coId);
  const [note, setNote] = useState<HistoryCard["note"]>(null);
  if (!v?.way?.rows.length) return null;
  return (
    <section className="hs-card hs-ways" aria-label={SECTION} data-history-ways>
      {v.way.outside && <Tags outside />}
      {v.way.rows.map((r, k) => (
        <div key={k} className="hs-way">
          <div className="hs-way-pic">{r.kind === "backer" ? (r.firms ?? []).slice(0, 2).map((f) => <Initials key={f} name={f} />) : <Initials name={r.person?.name ?? "Someone"} tone="person" />}</div>
          <div className="hs-way-txt">
            <span className="hs-way-from">{SECTION}</span>
            <b className="hs-way-h">{r.head}</b>
            <span className="hs-way-l">{r.line}</span>
            {r.kind === "backer" && !!r.firms?.length && (
              <span className="hs-firms">
                {r.firms.map((f) => (
                  <span key={f} className="hs-firm">
                    <Initials name={f} />
                    {f}
                  </span>
                ))}
              </span>
            )}
            {r.kind === "worked-with" && r.note && (
              <button type="button" className="m-btn m-btn-secondary m-btn-sm hs-way-go" onClick={() => setNote(r.note!)}>
                Congratulate {r.person?.first ?? "them"}
              </button>
            )}
          </div>
        </div>
      ))}
      {note && coId && <Congratulate note={note} coId={coId} onClose={() => setNote(null)} />}
    </section>
  );
}

/** The company page's Backers: every backer, with a year when the firm's page gives one; the member's history firms first. */
/** The same button as everywhere once it names the pipeline (RN_PIPE_START). */
function SaveWord() {
  return <>{useApp().me.pipeStart ? addWords(true).add : "Save to targets"}</>;
}
export function HistoryBackers({ coId, name }: { coId: string | null; name: string | null }) {
  const v = useCompanyHistory(coId);
  const a = useActs();
  const ref = useRef<HTMLElement | null>(null);
  const b = v?.backers ?? null;
  useEffect(() => {
    if (b && coId && backersFocus === coId) {
      backersFocus = null;
      ref.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }, [b, coId]);
  if (!b || !coId || !name) return null;
  const seat = b.seat?.name ?? null;
  return (
    <section ref={ref} className="hs-card hs-backers" id="backers" aria-label="Backers" data-history-backers>
      <div className="hs-tags">
        <span className="hs-tag hs-tag-plain">Backers</span>
      </div>
      <h3 className="hs-head">
        {name} has {b.total} {b.total === 1 ? "backer" : "backers"}.
      </h3>
      {seat && b.fromHistory > 0 && <p className="hs-line">{b.fromHistory === b.total && b.total === 1 ? `That firm backed ${shortCo(seat)}, where you held a seat.` : `${b.fromHistory} of them backed ${shortCo(seat)}, where you held a seat.`}</p>}
      <ul className="hs-blist">
        {b.rows.map((r) => (
          <li key={r.name} className={`hs-b${r.seat ? " hs-b-hist" : ""}`}>
            <Initials name={r.name} />
            <span className="hs-b-txt">
              <b>{r.name}</b>
              {r.since && <span className="hs-b-since">Since {r.since}</span>}
              {r.seat && <span className="hs-tag hs-tag-hist">Backed {shortCo(r.seat)}</span>}
            </span>
          </li>
        ))}
      </ul>
      <div className="hs-acts">
        <button type="button" className="m-btn m-btn-primary" onClick={() => void a.save(coId)}>
          <SaveWord />
        </button>
        {b.seat?.name && (
          <button type="button" className="m-btn m-btn-secondary" onClick={() => a.open(b.seat!.id)}>
            Open {shortCo(b.seat.name)}
          </button>
        )}
      </div>
    </section>
  );
}

/* ---------- Your map ---------- */

/** Your map's "From your history" chip: its count, and whether it is on. Nothing while there is nothing. */
export function HistoryChip({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const v = useHistory();
  const n = v?.ways.length ?? 0;
  if (!n) return null;
  return (
    <button type="button" className="m-fchip hs-chip" aria-pressed={on} onClick={onToggle} data-history-chip>
      {SECTION} {n}
    </button>
  );
}

/** Your map with the "From your history" chip beside All: the map as it is, or the history rows. Nothing new while there is none. */
export function HistoryFilter({ children }: { children: ReactNode }) {
  const v = useHistory();
  const [on, setOn] = useState(false);
  if (!v?.ways.length) return <>{children}</>;
  return (
    <>
      <div className="m-fchips hs-chips" role="group" aria-label="Warm paths">
        <button type="button" className="m-fchip hs-chip" aria-pressed={!on} onClick={() => setOn(false)}>
          All
        </button>
        <HistoryChip on={on} onToggle={() => setOn(!on)} />
      </div>
      {on ? <HistoryMap /> : children}
    </>
  );
}

const SHOW = 5;
/** Your map's rows from the member's history: each company once, its ways, tagged when outside the ideal client. */
export function HistoryMap() {
  const v = useHistory();
  const a = useActs();
  const [all, setAll] = useState(false);
  if (!v?.ways.length) return null;
  const rows = all ? v.ways : v.ways.slice(0, SHOW);
  return (
    <section className="hs-map" aria-label={SECTION} data-history-map>
      <ul className="hs-rows">
        {rows.map((w) => (
          <li key={w.co.id}>
            <button type="button" className="hs-row" onClick={() => a.open(w.co.id)}>
              <Logo co={w.co} />
              <span className="hs-row-txt">
                <b>{coName(w.co)}</b>
                <span className="hs-row-l">{w.line}</span>
                <Tags kind={w.kinds.length === 1 ? (w.kinds[0] === "worked-with" ? "worked-with" : "investor") : undefined} outside={w.outside} ways={w.kinds.length} />
              </span>
              <span className="hs-row-go" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
      {v.ways.length > SHOW && !all && (
        <button type="button" className="hs-more" onClick={() => setAll(true)}>
          See all {v.ways.length}
        </button>
      )}
    </section>
  );
}
