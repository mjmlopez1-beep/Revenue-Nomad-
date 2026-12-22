"use client";
/**
 * Day 1 on screen (lib/day1.ts, owner 2026-12-19, approved from the Figma mockups). The path carries on across pages:
 *
 *   Day1Warm     Home, step 3: the warm ways into companies that fit, the first one opening for the member with the decision
 *                maker's email on file ("Email ready"). Explore opens its page.
 *   Day1Company  the company page, steps 4 to 7: the warm way in, who decides, and one dark card with the step's one button
 *                (Move to pipeline, Open email · 1 credit, Draft a note, Send the note).
 *   Day1Draft    the note: To, Subject, the body naming the real tie (owner call c), Send from Gmail, I sent it, Copy note.
 *   Day1Done     after the note goes: what changed on Day 1, from real counts, and what comes tomorrow (owner call b).
 *   PodCard      Day 3 on Home: the fractionals who joined from the member's invites, Build your pod or Not now.
 *
 * Short cards (CLAUDE.md): a tab, one headline, at most one short line, then buttons. Minimal text: nothing on how it works.
 */
import { useEffect, useMemo, useState, useRef } from "react";
import { day1Note, day1Order, day1Rows, day1WarmHead, emailOnFile, podHead, replyLine, tieLine, tieOf, type Tie } from "@/lib/day1";
import { stepOf, stepWords } from "../journey";
import type { WarmRow } from "@/lib/paths/types";
import { useApp } from "../shell/pages";
import { useToast } from "../../ui/shared";
import { useUi } from "../ui";
import { pipelineAct, usePipeline } from "../pipelineStore";
import { useApprove, useSendOn, draftKey } from "../send/Send";
import { BrandLogo } from "../../ui/BrandLogo";
import { NoEmail } from "../NoEmail";
import { coPeople, reportLine, type CoPerson } from "./coIntel";
import { useTargets, warmList, warmTotal, useWarmShared } from "./data";
import { Av, Chip } from "./parts";
import { Ic } from "./icons";
import { useDialog } from "./work/parts";
import { SentButtons, SentCard, sentHead, useSentAsk } from "../SentAsk";
import type { CoInfo } from "../model";
import "./day1.css";

/** "DAY 1 · STEP 3 OF 7" with its bar: the number and the count from the journey itself (journey.ts stepOf), never typed in. */
export function Day1Head({ n, of }: { n: number; of: number }) {
  return (
    <div className="d1-head" data-day1-step={n}>
      <span className="d1-head-t">
        Day 1 · Step {n} of {of}
      </span>
      <span className="d1-bar" role="progressbar" aria-valuemin={0} aria-valuemax={of} aria-valuenow={n} aria-label={`Step ${n} of ${of}`}>
        {Array.from({ length: of }, (_, k) => (
          <i key={k} className={k < n ? "on" : ""} />
        ))}
      </span>
    </div>
  );
}

/** Who decides at a company, from what is on file (coIntel.ts reportLine): the person the member's seat reports to, else the top. */
export function deciderOf(i: CoInfo, fn: string | null, title: string | null): CoPerson | null {
  const all = coPeople(i, undefined);
  const r = reportLine(all, fn, title, i.c.cells.employees?.s === "value" ? i.c.cells.employees.v : null);
  const p = r?.to ?? r?.top ?? null;
  return p && p.name ? p : null;
}
/** Their email cell, and whether it is open for the member now. */
function emailOf(p: CoPerson | null): { ready: boolean; open: string | null } {
  const cell = p?.p?.cells.email;
  return { ready: emailOnFile(cell), open: cell && cell.s === "value" && cell.from !== "pattern" ? cell.v : null };
}
const first = (n: string | null | undefined) => (n ?? "").trim().split(/\s+/)[0] || "";
/** "a fractional CMO" from an open role's title ("Fractional CMO"). */
const seatOf = (title: string | null | undefined) => (title ? title.replace(/^Fractional\b/i, "fractional").trim() : null);
const aOr = (w: string) => (/^[aeiou]/i.test(w) ? "an" : "a");

/* ---------- step 3, on Home ---------- */

/**
 * Home's lead while the next step is Explore: the warm ways into companies that fit, only ones that open for the member,
 * the first with the decision maker's email on file. Three show; "See N more" opens Warm Paths.
 */
export function Day1Warm() {
  const c = useApp();
  const warm = useWarmShared().data;
  const t = useTargets();
  const fn = c.me.function && c.me.function !== "Other" ? c.me.function : null;
  const rows = useMemo(() => {
    const roleOf = new Map(t.rows.map((r) => [r.i.c.id, r.role?.title ?? null]));
    const list = warmList(warm).flatMap((w) => {
      const i = c.byId.get(w.id);
      return i && !i.c.hidden && w.name ? [{ w, i, role: roleOf.get(w.id) ?? null, mail: emailOf(deciderOf(i, fn, c.me.title ?? null)).ready }] : [];
    });
    return day1Order(list, (x) => ({ opens: !x.i.c.hidden, emailReady: x.mail }));
  }, [warm, t.rows, c.byId, fn, c.me.title]);
  if (!warm) return null;
  const n = rows.length;
  const at = stepOf(c.start.journey, "explore");
  return (
    <section className="m-panel m-tabbed d1" aria-labelledby="d1-warm-h" data-day1="explore">
      {at && <Day1Head n={at.n} of={at.of} />}
      <h2 className="d1-h" id="d1-warm-h">
        {day1WarmHead(n, warmTotal(warm))}
      </h2>
      {n ? (
        <ul className="d1-cos">
          {rows.slice(0, 3).map((x, k) => (
            <WarmCo key={x.w.id} w={x.w} role={x.role} mail={x.mail} lead={k === 0} />
          ))}
        </ul>
      ) : (
        <button type="button" className="m-btn m-btn-secondary d1-wide" onClick={() => c.openPage("warm")}>
          See Warm Paths
        </button>
      )}
      {n > 3 && (
        <button type="button" className="m-btn m-btn-ghost d1-wide" onClick={() => c.openPage("warm")} data-day1-more>
          See {n - 3} more
        </button>
      )}
    </section>
  );
}

function WarmCo({ w, role, mail, lead }: { w: WarmRow; role: string | null; mail: boolean; lead: boolean }) {
  const c = useApp();
  const tie = tieOf(w);
  const seat = seatOf(role);
  const head = seat ? `${w.name} is hiring ${aOr(seat)} ${seat}` : w.hiringNow ? `${w.name} is hiring now` : `${w.name} fits your ideal client`;
  return (
    <li className={`d1-co${lead ? " lead" : ""}`} data-day1-co={w.id} data-email-ready={mail ? "1" : "0"}>
      <div className="d1-tags">
        {mail && (
          <Chip kind="forest" sm>
            Email ready
          </Chip>
        )}
        {(seat || w.hiringNow) && (
          <Chip kind="gold" sm>
            Hiring
          </Chip>
        )}
      </div>
      <h3 className="d1-co-h">{head}</h3>
      {tie && <p className="d1-line">{tieLine(tie)}</p>}
      <button type="button" className={`m-btn ${lead ? "m-btn-primary" : "m-btn-secondary"} d1-go`} onClick={() => c.openCompany(w.id)} data-day1-explore>
        Explore
        <Ic n="arrow" />
      </button>
    </li>
  );
}

/* ---------- steps 4 to 7, on the company page ---------- */

export type Day1Step = "pipeline" | "unlock" | "draft" | "sent";
export const isDay1Step = (k: string | null | undefined): k is Day1Step => k === "pipeline" || k === "unlock" || k === "draft" || k === "sent";

const DONE_SEEN = (id: string) => `tp_day1_done_${id}`;
function doneSeen(id: string): boolean {
  try {
    return localStorage.getItem(DONE_SEEN(id)) === "1";
  } catch {
    return false;
  }
}

/**
 * Day 1 on the company the member explored first: the warm way in, who decides, and the step's one dark card. `open` asks
 * for the note at once (the journey's Draft a note button on Home sent the member here).
 */
export function Day1Company({ i, warm, role, onPipe, open }: { i: CoInfo; warm: WarmRow | null; role: string | null; onPipe: () => Promise<void> | void; open?: boolean }) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const me = c.me;
  const id = i.c.id;
  const next = c.start.journey.next?.key ?? null;
  const fn = me.function && me.function !== "Other" ? me.function : null;
  const dm = useMemo(() => deciderOf(i, fn, me.title ?? null), [i, fn, me.title]);
  const mail = emailOf(dm);
  const tie = warm ? tieOf(warm) : null;
  const [busy, setBusy] = useState(false);
  const [spent, setSpent] = useState<{ from: number; to: number } | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [justSent, setJustSent] = useState(false);
  const [seen, setSeen] = useState(true);
  useEffect(() => setSeen(doneSeen(me.id)), [me.id]);
  // The email open already (unlocked before): the step is the note.
  const step: Day1Step | null = isDay1Step(next) ? (next === "unlock" && mail.open ? "draft" : next) : null;
  useEffect(() => {
    if (open && (step === "draft" || step === "sent") && dm) setNoteOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const allDone = !c.start.journey.next;
  if (allDone || justSent) return (justSent || !seen) && me.day1?.company === id ? <Day1Done to={dm?.name ?? null} company={i.c.name} onHome={() => markSeen(me.id, () => c.openPage("today"))} /> : null;
  if (!step) return null;

  const unlock = async () => {
    if (!dm?.p) return;
    setBusy(true);
    const from = me.credits;
    const ok = await ui.unlock({ entity: "contact", id: dm.p.id, field: "email" }, { asked: true, quiet: true });
    setBusy(false);
    if (ok) setSpent({ from, to: Math.max(0, from - 1) });
  };
  const pipe = async () => {
    setBusy(true);
    await onPipe();
    setBusy(false);
  };
  const draft = () => {
    setNoteOpen(true);
    void c.act({ type: "journeyMark", what: "draft" }, { quiet: true, silentError: true });
  };
  const dmName = dm?.name ?? null;
  // A copy the member tapped is confirmed (button audit #18): a short toast.
  const copyMail = async (v: string) => {
    try {
      await navigator.clipboard.writeText(v);
      toast("Email copied.");
    } catch {
      toast("Select the email and copy it.", true);
    }
  };
  let card: { h: string; line?: string | null; btn: string; go: () => void; off?: boolean } | null = null;
  if (step === "pipeline") card = { h: `Move ${i.c.name} to your target pipeline`, btn: "Move to pipeline", go: () => void pipe() };
  else if (step === "unlock")
    card = dm?.p && mail.ready
      ? { h: `Open ${dmName}'s email`, line: `You have ${me.credits} ${me.credits === 1 ? "credit" : "credits"}. This uses 1.`, btn: "Open email · 1 credit", go: () => void unlock(), off: me.credits < 1 }
      : { h: `Add who decides at ${i.c.name}`, line: "Their email opens for 1 credit.", btn: "Add who decides", go: () => ui.openAdd({ companyId: id, mode: "person" }) };
  else if (step === "draft") card = dmName ? { h: `Draft a note to ${dmName}`, line: tie ? `Merlin starts it with ${tie.name}, your warm way in.` : null, btn: "Draft a note", go: draft } : null;
  else card = dmName ? { h: `Send your note to ${dmName}`, btn: "Open your note", go: () => setNoteOpen(true) } : null;

  return (
    <section className="d1-co-wrap" aria-label="Day 1" data-day1={step}>
      {(step === "pipeline" || step === "unlock") && (tie || dm) ? (
        <div className="d1-facts">
          {tie && warm?.person ? (
            <div className="m-panel m-tabbed d1-fact" data-day1-tie>
              <p className="m-eyebrow tab forest">Warm way in</p>
              <div className="d1-who">
                <Av name={warm.person.name} s={40} />
                <span className="d1-who-t">
                  <b>{warm.person.name}</b>
                  {warm.person.sub && <small>{warm.person.sub}</small>}
                </span>
              </div>
            </div>
          ) : null}
          {dm ? (
            <div className="m-panel m-tabbed d1-fact" data-day1-dm>
              <p className="m-eyebrow tab">Decision maker</p>
              <div className="d1-who">
                <Av name={dm.name!} s={40} />
                <span className="d1-who-t">
                  <b>{dm.name}</b>
                  {dm.title && <small>{dm.title}</small>}
                </span>
                {mail.ready && (
                  <Chip kind="forest" sm>
                    Email ready
                  </Chip>
                )}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {step === "draft" && mail.open ? (
        <div className="m-panel m-tabbed d1-fact" data-day1-email>
          <p className="m-eyebrow tab forest">Email open</p>
          <h3 className="d1-co-h">{dmName}&apos;s email is open</h3>
          <div className="d1-mail">
            <span>{mail.open}</span>
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => void copyMail(mail.open!)}>
              Copy
            </button>
          </div>
          {spent && (
            <p className="d1-line" data-day1-spent>
              1 credit used · {spent.from} → {spent.to} credits
            </p>
          )}
        </div>
      ) : null}
      {card && (
        <div className="d1-step" data-day1-card={step}>
          {stepWords(c.start.journey, step) && <span className="d1-step-n">{stepWords(c.start.journey, step)}</span>}
          <h3 className="d1-step-h">{card.h}</h3>
          {card.line && <p className="d1-step-l">{card.line}</p>}
          <button type="button" className="m-btn m-btn-primary d1-wide" disabled={busy || card.off} onClick={card.go} data-day1-go={step}>
            {card.btn}
          </button>
          {/* Short of credits: the way to more, at the button (button audit #17). Never a dead button with no way on. */}
          {card.off && step === "unlock" && (
            <button type="button" className="m-btn m-btn-ghost d1-wide" onClick={() => c.openPage("credits")} data-day1-credits>
              Get credits
            </button>
          )}
        </div>
      )}
      {noteOpen && dmName && (
        <Day1Draft
          i={i}
          to={{ name: dmName, title: dm?.title ?? null, email: mail.open, personId: dm?.p?.id ?? null, locked: !!dm?.p && !mail.open && mail.ready }}
          tie={tie}
          hiring={seatOf(role)}
          onClose={() => setNoteOpen(false)}
          onSent={() => {
            setNoteOpen(false);
            setJustSent(true);
            setSeen(false);
            void c.refresh();
          }}
        />
      )}
    </section>
  );
}

function markSeen(memberId: string, then: () => void) {
  try {
    localStorage.setItem(DONE_SEEN(memberId), "1");
  } catch {}
  then();
}

/* ---------- step 6 and 7: the note ---------- */

/** The note as the member edited it, kept on this device until it is sent (button audit #7: closing lost the edits). */
const D1_DRAFT = (k: string) => `tp_d1_note_${k}`;
function readD1(k: string): { subject: string; body: string } | null {
  try {
    const v = JSON.parse(localStorage.getItem(D1_DRAFT(k)) || "null");
    return v && typeof v.subject === "string" && typeof v.body === "string" ? v : null;
  } catch {
    return null;
  }
}
function keepD1(k: string, v: { subject: string; body: string } | null) {
  try {
    if (v) localStorage.setItem(D1_DRAFT(k), JSON.stringify(v));
    else localStorage.removeItem(D1_DRAFT(k));
  } catch {}
}

export function Day1Draft({ i, to, tie, hiring, onClose, onSent }: { i: CoInfo; to: { name: string; title: string | null; email: string | null; personId?: string | null; locked?: boolean }; tie: Tie | null; hiring: string | null; onClose: () => void; onSent: () => void }) {
  const c = useApp();
  // Escape, Back and the space around it close the sheet; with the question open, the bar asks it instead (SentAsk.tsx).
  const askClose = useRef(onClose);
  const ref = useDialog(() => askClose.current());
  const sendOn = useSendOn();
  const approve = useApprove();
  const fn = c.me.function && c.me.function !== "Other" ? c.me.function : null;
  const note = useMemo(() => day1Note({ to: to.name, company: i.c.name, hiring, tie, me: c.me.name, fn }), [to.name, i.c.name, hiring, tie, c.me.name, fn]);
  const dk = draftKey("day1", i.c.id, to.name);
  const [kept] = useState(() => readD1(dk));
  const [subject, setSubject] = useState(kept?.subject ?? note.subject);
  const [body, setBody] = useState(kept?.body ?? note.body);
  useEffect(() => {
    // Only an edit is kept: the note as Merlin drafted it comes back on its own.
    keepD1(dk, subject === note.subject && body === note.body ? null : { subject, body });
  }, [dk, subject, body, note.subject, note.body]);
  const sentDone = () => {
    keepD1(dk, null);
    onSent();
  };
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toWho = { name: to.name, role: to.title };
  const gmail = () =>
    void approve.go(
      { key: draftKey("day1", i.c.id, to.name), to: to.email ?? "", toName: to.name, subject, body, kind: "record", company: i.c.id, effect: { type: "pipeline.sent", companyId: i.c.id, from: "record", channel: "email", to: toWho } },
      () => sentDone(),
    );
  const sentIt = async () => {
    setBusy(true);
    const r = await pipelineAct({ type: "pipeline.sent", companyId: i.c.id, from: "record", channel: "email", to: toWho, mark: true });
    setBusy(false);
    if (!r.ok) return setSaid(r.message);
    sentDone();
  };
  const sentAsk = useSentAsk(() => sentIt(), onClose);
  askClose.current = sentAsk.close;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${body}`);
      sentAsk.ask("Note copied");
    } catch {
      setSaid("Select the note and copy it.");
    }
  };
  // Send from Gmail needs Gmail connected and their address. Without both, Copy note is the way to send it (lime), and with no
  // address the email finder's ways show (NoEmail: find it, add it, their profile).
  const canSend = sendOn && !!to.email;
  return (
    <div className="m-scrim ui3 u3 d1-scrim" onMouseDown={(e) => e.target === e.currentTarget && askClose.current()}>
      <div ref={ref} className="m-sheet d1-sheet" role="dialog" aria-modal="true" aria-labelledby="d1-note-h" data-day1-note>
        {sentAsk.open ? (
          <div className="sa-m">
            <p className="m-small">{i.c.name}</p>
            <h2 className="m-h2" id="d1-note-h">
              {sentHead(first(to.name))}
            </h2>
            <SentCard name={to.name} sub={to.title} body={body} said={sentAsk.said} />
            {(said || approve.err) && <p className="d1-line" role="status">{approve.err ?? said}</p>}
            <SentButtons look="m" busy={busy} onYes={sentAsk.yes} onNotYet={sentAsk.notYet} />
          </div>
        ) : (
        <>
        <div className="d1-sheet-h">
          <h2 className="m-h3" id="d1-note-h">
            Your note to {to.name}
          </h2>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        <label className="d1-field">
          <span>To</span>
          <input type="email" value={to.email ?? ""} readOnly placeholder={`${first(to.name)}'s email`} />
        </label>
        <label className="d1-field">
          <span>Subject</span>
          <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </label>
        {note.tie && (
          <span className="d1-tags" data-day1-tie-tag>
            <Chip kind="forest" sm>
              Names your warm way in
            </Chip>
          </span>
        )}
        <label className="d1-field">
          <span className="m-sr">Your note</span>
          <textarea rows={9} value={body} onChange={(e) => setBody(e.target.value)} data-day1-body />
        </label>
        {(said || approve.err) && (
          <p className={approve.err ? "jri-err" : "d1-line"} role={approve.err ? "alert" : "status"}>
            {approve.err ?? said}
          </p>
        )}
        {!to.email ? (
          <NoEmail
            first={first(to.name)}
            look="ui3"
            personId={to.personId ?? null}
            locked={!!to.locked}
            clay={!!to.personId && !i.c.hidden}
            addAt={to.personId && !to.locked ? i.c.id : null}
            find={{ name: to.name, company: i.c.hidden ? null : i.c.name, note: `${subject}\n\n${body}` }}
          />
        ) : null}
        <div className="d1-acts">
          {canSend ? (
            <button type="button" className="m-btn m-btn-primary d1-wide" disabled={approve.busy || busy} onClick={gmail} data-day1-gmail>
              <BrandLogo brand="gmail" size={16} named />
              Send from Gmail
            </button>
          ) : null}
          {canSend ? null : (
            <button type="button" className="m-btn m-btn-primary d1-wide" onClick={() => void copy()} data-day1-copy>
              <Ic n="copy" />
              Copy note
            </button>
          )}
          <button type="button" className="m-btn m-btn-secondary d1-wide" disabled={busy} onClick={() => void sentIt()} data-day1-sent>
            I sent it
          </button>
          {canSend ? (
            <button type="button" className="m-btn m-btn-ghost d1-wide" onClick={() => void copy()} data-day1-copy>
              Copy note
            </button>
          ) : null}
        </div>
        </>
        )}
      </div>
    </div>
  );
}

/* ---------- Day 1 done ---------- */

export function Day1Done({ to, company, onHome }: { to: string | null; company: string; onHome: () => void }) {
  const c = useApp();
  const warm = useWarmShared().data;
  const pipe = usePipeline(false).view;
  const d = c.me.day1;
  const rows = day1Rows(d?.start, {
    warm: warm ? warmTotal(warm) : null,
    invited: d?.invites ?? 0,
    credits: c.me.credits,
    pipeline: pipe?.entries.length ?? 0,
    sent: pipe?.entries.filter((e) => !!e.dates.sent).length ?? 0,
  });
  return (
    <section className="d1-co-wrap" aria-label="Day 1 done" data-day1="done">
      <div className="m-panel d1-sent">
        <span className="d1-check" aria-hidden>
          <Ic n="check" />
        </span>
        <h2 className="d1-h">{to ? `Email sent to ${to}` : "Your note is out"}</h2>
        <p className="d1-line">{company} moved to Reached out.</p>
      </div>
      <div className="d1-step d1-done" data-day1-done>
        <span className="d1-step-n">Day 1 done</span>
        <h3 className="d1-step-h">You reached a decision maker on Day 1</h3>
        <ul className="d1-rows">
          {rows.map((r) => (
            <li key={r.label}>
              <span>{r.label}</span>
              <b>{r.from != null && r.from !== r.to ? `${r.from} → ${r.to}` : r.to}</b>
            </li>
          ))}
        </ul>
        <p className="d1-tomorrow" data-day1-tomorrow>
          <span>Tomorrow</span>
          {replyLine(!!d?.replyWatch, to)}
        </p>
        <button type="button" className="m-btn m-btn-primary d1-wide" onClick={onHome} data-day1-home>
          Go to Home
        </button>
      </div>
    </section>
  );
}

/* ---------- Day 3: your first pod ---------- */

export function PodCard({ unless = false }: { unless?: boolean } = {}) {
  const c = useApp();
  const pod = c.me.day1?.pod;
  const [gone, setGone] = useState(false);
  if (!pod || gone || unless) return null;
  const faces = pod.joined.length ? pod.joined : pod.shared;
  const no = () => {
    setGone(true);
    void c.act({ type: "journeyMark", what: "podNo" }, { quiet: true, silentError: true });
  };
  const sharedLine = pod.shared.length && pod.joined.length ? `${pod.shared.length} ${pod.shared.length === 1 ? "shares" : "share"} your targets.` : null;
  return (
    <section className="m-panel m-tabbed d1" aria-labelledby="d1-pod-h" data-day1="pod">
      <p className="m-eyebrow tab forest">Your first pod</p>
      <h2 className="d1-h" id="d1-pod-h">
        {podHead(pod)}
      </h2>
      <div className="d1-faces" aria-hidden>
        {faces.slice(0, 5).map((p) => (
          <Av key={p.name} name={p.name} s={36} />
        ))}
      </div>
      {sharedLine && <p className="d1-line">{sharedLine}</p>}
      <div className="d1-acts row">
        <button type="button" className="m-btn m-btn-primary" onClick={() => c.openPage("pods")} data-pod-build>
          Build your pod
        </button>
        <button type="button" className="m-btn m-btn-ghost" onClick={no} data-pod-no>
          Not now
        </button>
      </div>
    </section>
  );
}
