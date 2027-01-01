"use client";

/**
 * Enrich with Clay on the page (find-design/v5/clay.html): one Clay button ("Enrich with Clay", ClayFill
 * and ClayButton) right beside every empty work email slot on a person (email only: Clay is never asked
 * for a phone, so a phone slot carries no Clay button), on every page that shows
 * one, the line under the slot while Clay looks and after, a value found with the member's Clay
 * ("Found with your Clay · Private to you until you add it"), and the Clay card on Integrations. Nothing renders with
 * RN_CLAY off (status.on false).
 *
 * The button: connected, one tap looks the person up with the member's own Clay. Not connected, it
 * says "Connect Clay" and remembers the tap: back from connecting, that same slot runs once by itself. Nothing found, out of Clay credits, never sent
 * (California, outside the US, opted out), Clay's error: each in plain words under the value. No
 * Share button: what Clay finds stays the member's own.
 */
import { CONTACT_EARN_SAY } from "@/lib/priceWords";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Cell } from "@/lib/tableTypes";
import type { ClayField, ClayKind } from "@/lib/clay/types";
import { CLAY_WORDS as W } from "@/lib/clay/types";
import { useToast } from "../../ui/shared";
import { copyText } from "../hooks";
import { CLAY_NOTICE_WORDS, CLAY_SETTINGS, clayFinding, clayValueOf, disconnectClay, findWithClay, loadClay, rememberTap, startClay, takeClayNotice, takeWaitingTap, useClay } from "../clayClient";
import { Plus, Sheet, useUi } from "../ui";
import { CLAY_NEVER_WORDS, creditsWord, earnAmt, earnMark, earnOf, type ClayNever } from "../ui3/personModel";
import "./clay.css";

/** Clay's own mark (its colours, never changed), as the brand files give it. */
export function ClayIcon({ size = 20 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="cy-icon" src={`/integrations/clay/clay-icon-${size > 32 ? 128 : 64}.png`} width={size} height={size} alt="" draggable={false} />;
}
/** Clay's wordmark, black on light and white on dark. */
export function ClayWord({ height = 22 }: { height?: number }) {
  const w = Math.round((209 / 66) * height);
  return (
    <span className="cy-word" role="img" aria-label="Clay">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="cy-lt" src="/integrations/clay/clay-logo-black.svg" width={w} height={height} alt="" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="cy-dk" src="/integrations/clay/clay-logo-white.svg" width={w} height={height} alt="" />
    </span>
  );
}

const LockGlyph = () => (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden focusable="false">
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);
const LinkGlyph = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden focusable="false">
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </svg>
);
const CopyGlyph = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden focusable="false">
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 0 1 2-2h9" />
  </svg>
);

/** "Found with your Clay · Private to you until you add it". */
export function ClaySource() {
  return (
    <span className="cy-src">
      {/* The dot between the two is drawn before each part and clipped at the start of a line: one line reads
          "Found with your Clay · Private to you until you add it", two lines read without a dot left on its own. */}
      <span className="cy-src-in">
        <span className="cy-nw cy-src-i">
          <ClayIcon size={14} /> {W.found}
        </span>
        <span className="cy-nw cy-src-i">
          <LockGlyph /> {W.private}
        </span>
      </span>
    </span>
  );
}

type Line = { kind: "finding" | "still" | "connect" | "reconnect" | "msg" | "credits" | "never"; text: string } | null;

export interface ClayFind {
  /** Clay is on for Merlin (RN_CLAY). Off: render nothing of Clay. */
  on: boolean;
  /** The member's own value from their Clay, when it found one. */
  value: string | null;
  /** The line under the value (finding, connect first, nothing found...), or null. */
  line: ReactNode;
  finding: boolean;
  /** Why the last tap was refused before anything went to Clay ("no_site"...), else null. */
  code: string | null;
  /** Tap "Enrich with Clay": look the person up with the member's own Clay. */
  run: () => void;
}

/**
 * One slot's Clay state. `who`: the person's first name, for the toast after an automatic run
 * ("Clay connected. Finding Owen's email.").
 */
export function useClayFind(kind: ClayKind, id: string, field: ClayField, who?: string): ClayFind {
  const snapNow = useClay();
  const { status, mine } = snapNow;
  const toast = useToast();
  const [line, setLine] = useState<Line>(null);
  const [code, setCode] = useState<string | null>(null);
  const [findingHere, setFinding] = useState(false);
  // A lookup started from another view of this person (the card closed and opened again) still shows as finding here.
  const finding = findingHere || clayFinding(snapNow, kind, id, field);
  const on = !!status?.on && field === "email";
  const value = on ? clayValueOf(mine, kind, id, field) : null;
  const what = field === "email" ? "email" : "phone number";
  const run = async (auto = false) => {
    if (!status?.connected) {
      rememberTap(kind, id, field);
      return setLine({ kind: "connect", text: W.connect });
    }
    if (status.broken) return setLine({ kind: "reconnect", text: W.reconnect });
    if (finding) return;
    setCode(null);
    setFinding(true);
    setLine({ kind: "finding", text: W.finding });
    if (auto) toast(`Clay connected. Finding ${who ? `${who}'s` : "their"} ${what}.`);
    const a = await findWithClay(kind, id, field);
    setFinding(false);
    if (a.state === "found") {
      setLine(null);
      toast(`Found ${who ? `${who}'s` : "their"} ${what} with your Clay. Only you see it until you add it.`);
    } else if (a.state === "finding") {
      setLine({ kind: "still", text: a.message });
    } else if (a.state === "not_connected") {
      rememberTap(kind, id, field);
      setLine({ kind: "connect", text: W.connect });
    } else {
      setCode(a.code ?? (a.state === "never" ? "never" : null));
      setLine({ kind: a.state === "reconnect" ? "reconnect" : a.state === "no_credits" ? "credits" : a.state === "never" ? "never" : "msg", text: a.message });
    }
  };
  // Back from connecting Clay: the slot that was tapped runs once, by itself.
  const auto = useRef(false);
  useEffect(() => {
    if (auto.current || !status?.connected || value) return;
    if (takeWaitingTap(kind, id, field)) {
      auto.current = true;
      takeClayNotice();
      void run(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status?.connected]);
  const tap = () => void run();
  // A phone keeps a value Clay found before (it is the member's), and is never looked up again.
  if (!on) return { on: false, value: status?.on && field === "phone" ? clayValueOf(mine, kind, id, field) : null, line: null, finding: false, code: null, run: tap };
  // A value Clay found later (a background answer) replaces "still finding"; a lookup running from another view shows as finding.
  const shown: Line = line ?? (finding ? { kind: "finding", text: W.finding } : null);
  const lineNode = shown && !(value && (shown.kind === "still" || shown.kind === "finding")) ? <ClayLine line={shown} /> : null;
  return { on, value, line: lineNode, finding, code, run: tap };
}

/**
 * The one find-email button, the same on every page and always there beside a missing work email (owner beta, Dec 2026:
 * "the button was simply missing" while Clay wasn't connected). Connected, "Enrich with Clay" looks the person up with
 * the member's own Clay. Not connected (or Clay off for Merlin, or Clay stopped answering), "Find email with Clay" opens
 * a short sheet: what it does in one line and Connect Clay, to Connections (the tap is remembered and runs once on the
 * way back). `never`: a person Merlin never sends to Clay (California, outside the US, no HQ on file, opted out): the
 * button shows switched off, with the reason beside it. Nothing is sent to Clay until the member taps it.
 */
export function ClayButton({ f, kind, id, field, who, never, label }: { f: ClayFind; kind: ClayKind; id: string; field: ClayField; who?: string | null; never?: ClayNever | null; /** Connected, the words with Clay's mark after them ("Enrich email", ENRICH_EMAIL): the mark says it is Clay. */ label?: string }) {
  const { status } = useClay();
  const [asking, setAsking] = useState(false);
  // Email only: never a Clay button beside a phone.
  if (field !== "email") return null;
  const what = field === "email" ? "email" : "phone number";
  const whose = who ? `${who}'s` : "their";
  // One label in every state (button audit #16): "Find Dana's email", with Clay's mark. Connected, it looks them up; not
  // connected, the same words open the connect sheet; never sent, the same words switched off with why.
  const say = findEmailSay(who);
  if (never)
    return (
      <span className="cy-never" data-clay-never={never}>
        <button type="button" className="cy-btn off" disabled aria-disabled="true" data-clay={field} aria-label={`${say} with Clay: off for ${who ?? "them"}. ${CLAY_NEVER_WORDS[never]}`}>
          <ClayIcon size={14} />
          <span>{say}</span>
        </button>
        <span className="cy-line cy-never-why">{CLAY_NEVER_WORDS[never]}</span>
      </span>
    );
  const connected = !!status?.on && !!status.connected && !status.broken;
  if (connected)
    return (
      label ? (
        <button type="button" className="cy-btn cy-btn-l" disabled={f.finding} aria-busy={f.finding} aria-label={f.finding ? W.finding : `${say}: find ${whose} work ${what} with your Clay`} title={W.tipLong} onClick={f.run} data-clay={field} data-clay-label={say}>
          {f.finding && <span className="cy-spin" aria-hidden />}
          <span>{f.finding ? "Finding" : say}</span>
          {!f.finding && <ClayIcon size={14} />}
        </button>
      ) : (
        <button type="button" className="cy-btn" disabled={f.finding} aria-busy={f.finding} aria-label={f.finding ? W.finding : `${say}: find ${whose} work ${what} with your Clay`} title={W.tipLong} onClick={f.run} data-clay={field}>
          {f.finding ? <span className="cy-spin" aria-hidden /> : <ClayIcon size={14} />}
          <span>{f.finding ? "Finding" : say}</span>
        </button>
      )
    );
  // Not connected, Clay off for Merlin, or Clay stopped answering: the button still shows, and says what connecting does.
  return (
    <>
      <button type="button" className="cy-btn off" aria-haspopup="dialog" aria-label={`${say} with Clay`} data-clay={field} data-clay-connect onClick={() => setAsking(true)}>
        <ClayIcon size={14} />
        <span>{say}</span>
      </button>
      {asking && <ClayConnectSheet kind={kind} id={id} field={field} who={who ?? null} onClose={() => setAsking(false)} />}
    </>
  );
}

/**
 * "Find email with Clay" while Clay isn't connected: what it does in one line, and Connect Clay (to Connections, where
 * the member connects their own Clay). The tap is remembered: back from connecting, this person's lookup runs once.
 */
export function ClayConnectSheet({ kind, id, field, who, onClose }: { kind: ClayKind; id: string; field: ClayField; who: string | null; onClose: () => void }) {
  const { status } = useClay();
  const broken = !!status?.broken;
  return (
    // A sheet over the page: taps inside it stay inside it (the row or card under it never sees them).
    <span onClick={(e) => e.stopPropagation()} style={{ display: "contents" }}>
      <Sheet title={broken ? "Reconnect Clay" : `Find ${who ? `${who}'s` : "their"} work email`} onClose={onClose} dialog className="cy-sheet">
        <ClayConnectBody kind={kind} id={id} field={field} broken={broken} off={!!status && !status.on} onClose={onClose} />
      </Sheet>
    </span>
  );
}
/** The connect sheet's body: the one line, and Connect Clay (to Connections) or Not now. */
export function ClayConnectBody({ kind, id, field, broken, off, onClose }: { kind: ClayKind; id: string; field: ClayField; broken: boolean; off: boolean; onClose: () => void }) {
  return (
    <div className="cy-sheet-b" data-clay-sheet>
      <p className="cy-sheet-l">
        <ClayIcon size={20} />
        <span>{broken ? W.reconnect : CLAY_CONNECT_LINE}</span>
      </p>
      {off && <p className="cy-sheet-n">{W.off}</p>}
      <div className="cy-sheet-a">
        <a className="btn btn-pine cy-sheet-go" href={CLAY_SETTINGS} data-clay-go onClick={() => rememberTap(kind, id, field)}>
          {broken ? "Reconnect Clay" : "Connect Clay"}
        </a>
        <button type="button" className="btn" onClick={onClose}>
          Not now
        </button>
      </div>
    </div>
  );
}
/** The one find-email label, on every page (button audit #16): "Find Dana's email", or "Find their email" with no name. */
export const findEmailSay = (who?: string | null) => `Find ${who?.trim() ? `${who.trim()}'s` : "their"} email`;
/** A person's email on the company page's people (PersonCard ContactBlock): the find-email button keeps its wide look. */
export const ENRICH_EMAIL = "Find their email";

/** What connecting Clay does, in one line. */
export const CLAY_CONNECT_LINE = "Connect your own Clay and Merlin finds a person's work email with it, on your Clay credits. Only you see it until you add it.";

function ClayLine({ line }: { line: NonNullable<Line> }) {
  if (line.kind === "finding")
    return (
      <span className="cy-line cy-finding" role="status">
        <span className="cy-spin" aria-hidden /> <b>{W.finding}</b> <span className="cy-muted">{W.findingSub}</span>
      </span>
    );
  if (line.kind === "connect" || line.kind === "reconnect")
    return (
      <span className="cy-line" role="status">
        <LinkGlyph /> {line.text}{" "}
        <a className="cy-link" href={CLAY_SETTINGS}>
          {W.goIntegrations} →
        </a>
      </span>
    );
  return (
    <span className={`cy-line${line.kind === "credits" ? " cy-credits" : ""}`} role="status">
      {line.text}
    </span>
  );
}

/** A value the member's Clay found: the value, Copy, and where it came from. */
export function ClayValue({ value, label, add }: { value: string; label: string; /** Add it to Merlin (ClayAdd), where the record's slot is empty. */ add?: ReactNode }) {
  const toast = useToast();
  return (
    <span className="cy-valwrap">
      <span className="cy-valrow">
        <span className="cy-value" title={value}>
          {value}
        </span>
        <button type="button" className="cy-copy" aria-label={`Copy ${label.toLowerCase()}`} title="Copy" onClick={() => void copyText(value).then((ok) => toast(ok ? "Copied." : "That didn't copy. Select it and copy it yourself.", !ok))}>
          <CopyGlyph />
        </button>
      </span>
      <ClaySource />
      {add}
    </span>
  );
}

/**
 * "Add to Merlin" with its coin (CONTACT_EARN), right in the box that shows what the member's own Clay found (owner decision
 * 2026-12-05): one tap puts it in the record's empty slot as if they typed it (perform "fill": the day's cap and every
 * rule a typed fact has). Private to them until that tap; nothing is added without it. `at`: the company, for what it earns.
 */
export function ClayAdd({ fact, value, at, who }: { fact: { entity: "contact"; id: string; field: ClayField }; value: string; at: { companyId: string; own?: boolean }; who?: string | null }) {
  const ui = useUi();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const earn = earnOf(ui.me, { entity: "contact", field: fact.field, companyId: at.companyId, own: at.own });
  const amt = earnAmt(earn, fact.field, ui.me);
  return (
    <button
      type="button"
      className="add cy-add"
      data-clay-add={fact.field}
      {...earnMark(amt, `Add ${who ? `${who}'s` : "their"} ${fact.field} to Merlin`)}
      disabled={busy}
      aria-busy={busy}
      title="Shares it on Merlin, for other members to open."
      onClick={async () => {
        setBusy(true);
        const r = await ui.act({ type: "fill", ...fact, value }, { quiet: true });
        setBusy(false);
        if (r.ok) toast(!amt ? "Added to Merlin." : amt.later ? `You earn ${creditsWord(amt.credits)} once someone checks it.` : `Added. +${creditsWord(amt.credits)}`);
      }}
    >
      {busy ? "Adding" : "+ Add to Merlin"}
      {!busy && <Plus n={amt?.credits} />}
    </button>
  );
}

/** Clay fills only a missing work email: never one on file (shown, or opened for a credit). */
export const clayFills = (cell: Cell | undefined): boolean => !cell || cell.s === "empty";

/**
 * A person's email or phone slot with Clay, on every page that shows one (the full record's table and
 * its "Each person" card, the person card and drawer, the company's Intelligence view, the old look's
 * person bubble, Fractionals): the member's Clay value when their Clay found one; else the slot as it
 * is (Not on file, Add it) with the one Clay button right beside it, and Clay's line under both.
 * `cell`: the slot's cell, when Merlin holds a record; Clay shows only while it is empty. `note`: say
 * once what Clay uses and who sees it.
 */
export function ClayFill({ kind, id, field, label, who, cell, note = false, never, at, children }: { kind: ClayKind; id: string; field: ClayField; label: string; who?: string | null; cell?: Cell; note?: boolean; never?: ClayNever | null; /** The record's company: its Clay find can be added to Merlin in one tap. */ at?: { companyId: string; own?: boolean } | null; children: ReactNode }) {
  const { status } = useClay();
  const f = useClayFind(kind, id, field, who ?? undefined);
  const add = f.value && kind === "p" && at && cell?.s === "empty" ? <ClayAdd fact={{ entity: "contact", id, field }} value={f.value} at={at} who={who} /> : null;
  // A phone: a value the member's Clay found before still shows; otherwise the slot as it is, with no Clay button.
  if (!f.on && f.value)
    return (
      <span className="cy-fill">
        <ClayValue value={f.value} label={label} add={add} />
      </span>
    );
  // Clay off for Merlin (or still loading): a missing work email still carries the button, which says how to connect Clay.
  if (!f.on)
    return field === "email" && clayFills(cell) ? (
      <span className="cy-fill">
        <span className="cy-fill-a">
          {children}
          <ClayButton f={f} kind={kind} id={id} field={field} who={who} never={never} />
        </span>
      </span>
    ) : (
      <>{children}</>
    );
  if (f.value)
    return (
      <span className="cy-fill">
        <ClayValue value={f.value} label={label} add={add} />
        {f.line}
      </span>
    );
  if (!clayFills(cell)) return <>{children}</>;
  return (
    <span className="cy-fill">
      <span className="cy-fill-a">
        {children}
        <ClayButton f={f} kind={kind} id={id} field={field} who={who} never={never} />
      </span>
      {f.line}
      {note && !f.line && status?.connected && !status.broken && <small className="cy-fill-note">{W.uses}. Only you see it until you add it.</small>}
    </span>
  );
}

/* ---------- Integrations: the Clay card ---------- */

const Bullet = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
    <path d={d} />
  </svg>
);

/** The Clay card, at the top of Integrations: Connect, Connecting, Connected (masked account, Disconnect, "Uses your Clay credits"). */
export function ClayCard() {
  const { status } = useClay();
  const toast = useToast();
  const [going, setGoing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const n = takeClayNotice();
    if (n) {
      toast(CLAY_NOTICE_WORDS[n], n !== "connected");
      void loadClay(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!status?.on) return null;
  const connected = status.connected;
  const disconnect = async () => {
    setBusy(true);
    const r = await disconnectClay();
    setBusy(false);
    setAsking(false);
    toast("error" in r ? r.error : r.message, "error" in r);
  };
  return (
    <section className="cy-section" id="clay" aria-labelledby="cy-card-h">
      <p className="cy-kicker">Find contact details</p>
      <div className={`cy-card${connected && !status.broken ? " on" : ""}`}>
        <div className="cy-card-h">
          <span className="cy-pair" aria-hidden>
            <span className="cy-tile cy-tile-m">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/merlin-icon-120.png" width={30} height={30} alt="" />
            </span>
            <span className="cy-join" />
            <span className="cy-tile">
              <ClayIcon size={34} />
            </span>
          </span>
          <div className="cy-card-t">
            <h2 className="cy-card-name" id="cy-card-h">
              <ClayWord height={24} />
              <span className={`cy-pill${connected && !status.broken ? " on" : status.broken ? " warn" : ""}`}>{going ? "Connecting" : connected ? (status.broken ? "Reconnect" : "Connected") : "Not connected"}</span>
            </h2>
            <p>Find a missing work email for one person with your own Clay account, without leaving Merlin.</p>
          </div>
          <div className="cy-card-a">
            {connected ? (
              status.broken ? (
                <button type="button" className="btn btn-pine" aria-busy={going} disabled={going} onClick={() => (setGoing(true), startClay())}>
                  {going ? "Opening Clay" : "Reconnect Clay"}
                </button>
              ) : (
                <button type="button" className="btn btn-ghost" onClick={() => setAsking(true)}>
                  Disconnect
                </button>
              )
            ) : (
              <button type="button" className="btn btn-pine" aria-busy={going} disabled={going || status.ready === false} onClick={() => (setGoing(true), startClay())}>
                {going ? "Opening Clay" : "Connect Clay"}
              </button>
            )}
          </div>
        </div>
        {going && !connected && (
          <p className="cy-wait" role="status">
            <span className="cy-spin" aria-hidden /> <span>Opening Clay to sign in. Say yes there and you come straight back here.</span>
          </p>
        )}
        {!connected && status.ready === false && <p className="cy-problem">{W.unavailable}</p>}
        {status.broken && <p className="cy-problem">{W.reconnect}</p>}
        {asking && (
          <div className="cy-ask" role="group" aria-label="Disconnect Clay">
            <span>Disconnect Clay? Merlin ends its access at Clay and deletes it here. What your Clay found stays private to you until you add it.</span>
            <button type="button" className="btn btn-sm st-btn-red" aria-busy={busy} disabled={busy} onClick={() => void disconnect()}>
              {busy ? "Disconnecting" : "Disconnect"}
            </button>
            <button type="button" className="btn btn-sm btn-pine" autoFocus onClick={() => setAsking(false)} disabled={busy}>
              Keep it
            </button>
          </div>
        )}
        {connected && (
          <dl className="cy-acct">
            <div>
              <dt>Account</dt>
              <dd>{status.account ?? "Your Clay workspace"}</dd>
            </div>
            <div>
              <dt>Credits</dt>
              <dd>
                <span className="cy-uses">
                  <ClayIcon size={14} /> {W.uses}
                </span>
              </dd>
            </div>
            <div>
              <dt>Merlin credits</dt>
              <dd>Never spent by a Clay search</dd>
            </div>
          </dl>
        )}
        <ul className="cy-facts">
          <li>
            <Bullet d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-1.5a1.5 1.5 0 0 1 3 0V12m0-.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-.5a6 6 0 0 1-5.2-3L4 14.5a1.5 1.5 0 0 1 2.6-1.5L8 15" />
            <span>{W.tapOnly}</span>
          </li>
          <li>
            <Bullet d="M22 2 11 13M22 2l-7 20-4-9-9-4z" />
            <span>{W.sends}</span>
          </li>
          <li>
            <Bullet d="M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5z" />
            <span>{W.keeps}</span>
          </li>
        </ul>
      </div>
    </section>
  );
}
