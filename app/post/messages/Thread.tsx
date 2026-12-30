"use client";

/**
 * One conversation: who it is with, what was said under its day, and the typing box. The reader's place is theirs: a new
 * message moves the page only when they are already at the end; anywhere else a button says how many came. The New line
 * stays where the unread ones started until the member answers or leaves.
 */
import { formerLine } from "@/lib/formerName";
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ConversationRec, FractionalRec, MessageRec } from "@/lib/tableTypes";
import type { LeadRec } from "@/lib/peersCore";
import { Avatar } from "../../ui/Avatar";
import { useToast } from "../../ui/shared";
import { openPod, useApp } from "../shell/pages";
import { openWay } from "../network/useWays";
import { useIntro } from "../IntroLine";
import type { CoInfo } from "../model";
import { Ic } from "../ui3/icons";
import { CoMark } from "../ui3/work/parts";
import { RowMenu, type MenuItem } from "../ui3/parts";
import { react, send, tellUnread, type Act, type ActAnswer } from "./data";
import { linesOf, timeOf } from "./lines";
import { oneOf } from "./store";
import { closedNote, companyWords, contextLine, KEEPS_LINE, type Kind, hasLeft, LEFT_LINE } from "./model";
import { dropNote, retryNote, type Note } from "./outbox";
import { LeadCard, PodAskCard } from "./cards";
import { Head2, Lines2, Notes2 } from "./m2/Thread2";
import { SoloPod } from "./m2/Panels";
import type { SayActs } from "./m2/Say";

/** This close to the end counts as at the end. */
const NEAR = 48;
const HOLD_MS = 420;
const NONE: ReadonlyMap<string, number> = new Map();
/** Other people's replies among these, by the message they answer, but for the one whose replies are open. */
const countRe = (l: readonly MessageRec[], open: string | null): ReadonlyMap<string, number> => {
  const n = new Map<string, number>();
  for (const m of l) if (m.re && !m.mine && m.re !== open) n.set(m.re, (n.get(m.re) ?? 0) + 1);
  return n.size ? n : NONE;
};

export function Thread({
  c, notes, member, role, bothCo, kind, lead, both, details, seeCard, onDetails, onBack, onRead, onOlder, put, composer, m2,
}: {
  c: ConversationRec;
  notes: Note[];
  member: string;
  /** The company both know, for its logo. */
  bothCo: CoInfo | null;
  /** What they do, and where when they are there now and the member can see the company. */
  role: string;
  kind: Kind;
  lead: LeadRec | null;
  /** A company both know, by name. */
  both: string | null;
  details: boolean;
  /** The button that opens the panel about them says See card. */
  seeCard?: boolean;
  onDetails: () => void;
  onBack?: () => void;
  /** Read the messages before the first one here. */
  onOlder: (id: string, n?: number) => void | Promise<void>;
  onRead: (c: ConversationRec) => void;
  put: (c: ConversationRec) => void;
  composer: ReactNode;
  /** The new Messages (RN_MSG2): its panel at the right, what it stands on, and the directory for a pod of one. */
  m2?: {
    side: boolean;
    onSide: () => void;
    dir: readonly FractionalRec[] | null;
    over: ReactNode;
    title: string;
    /** The message whose replies are open, and how to open them. */
    openRe: string | null;
    onReply: (m: MessageRec) => void;
    /** The message to show, found in Find or named in the bell. */
    spot: string | null;
    onSpot: () => void;
    /** The replies, beside it or over it. */
    replies: (acts: SayActs, onReport?: (m: MessageRec) => void) => ReactNode;
  };
}) {
  const app = useApp();
  const toast = useToast();
  const id = useId();
  const first = c.pod ? "your pod" : c.with.first;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const run = useCallback(
    async (action: Act, done?: (r: ActAnswer) => void) => {
      setBusy(true);
      setErr(null);
      const r = await send(action);
      setBusy(false);
      if (r.error) return setErr(r.error);
      if (r.conversation) put(r.conversation);
      if (typeof r.unread === "number") tellUnread(r.unread);
      done?.(r);
    },
    [put],
  );
  const say = (r: ActAnswer) => r.message && toast(r.message);

  /* ----- the reader's place ----- */
  // The new Messages: an answer to a message stands under it (m2/Replies.tsx), not among the others.
  const main = useMemo(() => (m2 && c.messages.some((m) => m.re) ? c.messages.filter((m) => !m.re) : c.messages), [!m2, c.messages]); // eslint-disable-line react-hooks/exhaustive-deps
  const openRe = m2?.openRe ?? null;
  /** Replies the member has not seen: how many, by the message they answer. */
  const [unseen, setUnseen] = useState<ReadonlyMap<string, number>>(() => countRe(m2 && c.unread ? c.messages.slice(-c.unread) : [], openRe));
  useEffect(() => {
    if (openRe) setUnseen((u) => (u.has(openRe) ? new Map([...u].filter(([k]) => k !== openRe)) : u));
  }, [openRe]);
  const known = useRef(c.messages.at(-1)?.id);
  useEffect(() => {
    const from = c.messages.findIndex((m) => m.id === known.current);
    known.current = c.messages.at(-1)?.id;
    const came = from < 0 ? NONE : countRe(c.messages.slice(from + 1), openRe);
    if (came.size) setUnseen((u) => new Map([...u, ...[...came].map(([k, n]) => [k, n + (u.get(k) ?? 0)] as const)]));
  }, [c.messages]); // eslint-disable-line react-hooks/exhaustive-deps
  const sc = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const [newAt, setNewAt] = useState<string | null>(() => (c.unread > 0 ? (c.messages.slice(Math.max(0, c.messages.length - c.unread)).find((m) => !m2 || !m.re))?.id ?? null : null));
  const [fresh, setFresh] = useState(0);
  const [far, setFar] = useState(false);
  const was = useRef<{ head?: string; tail?: string; note?: string; h: number } | null>(null);
  const toEnd = useCallback((smooth = false) => {
    const el = sc.current;
    if (!el) return;
    atEnd.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
    setFresh(0);
  }, []);
  const read = useRef(() => {});
  read.current = () => {
    if (c.unread > 0 && atEnd.current && document.visibilityState === "visible") onRead(c);
  };
  useLayoutEffect(() => {
    const el = sc.current;
    if (!el) return;
    const p = was.current;
    const now = { head: main[0]?.id, tail: main.at(-1)?.id, note: notes.at(-1)?.cid, h: el.scrollHeight };
    was.current = now;
    if (!p) {
      const line = el.querySelector<HTMLElement>(".ms2-newline");
      if (line) el.scrollTop = line.offsetTop - 72;
      else el.scrollTop = el.scrollHeight;
      return;
    }
    // Older ones came in above: what is on the screen stays where it is.
    if (p.head !== now.head && p.tail === now.tail) {
      el.scrollTop += now.h - p.h;
      return;
    }
    if (now.note && now.note !== p.note) {
      setNewAt(null);
      return toEnd();
    }
    if (p.tail !== now.tail) {
      const from = main.findIndex((m) => m.id === p.tail);
      const came = main.slice(from + 1).filter((m) => !m.mine);
      if (came.length && (!atEnd.current || document.visibilityState !== "visible")) setNewAt((n) => n ?? came[0]!.id);
      if (atEnd.current) return toEnd();
      if (came.length) setFresh((n) => n + came.length);
    } else if (atEnd.current) toEnd();
  }, [main, notes, toEnd]);
  // The message that was looked for: older ones are read until it is here.
  const spot = m2?.spot ?? null;
  const [looked, setLooked] = useState(0);
  const lookedFrom = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!spot) return;
    const el = sc.current?.querySelector<HTMLElement>(`[data-mid="${CSS.escape(spot)}"]`);
    // One page at a time, once the one before has landed. A read that brought nothing ends the search.
    if (!el && c.earlier && lookedFrom.current !== c.messages[0]?.id) {
      const from = c.messages[0]?.id;
      let live = true;
      void Promise.resolve(onOlder(c.id, 200)).then(() => {
        if (!live) return;
        lookedFrom.current = from;
        setLooked((n) => n + 1);
      });
      return () => {
        live = false;
      };
    }
    lookedFrom.current = undefined;
    if (el) {
      atEnd.current = false;
      el.scrollIntoView({ block: "center" });
      el.classList.add("found");
      setTimeout(() => el.classList.remove("found"), 2_400);
      setFar(true);
    }
    m2!.onSpot();
  }, [spot, looked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => read.current(), [c.unread, c.messages]);
  // Opening a conversation reads it, wherever its New line put the page.
  useEffect(() => {
    if (c.unread > 0 && document.visibilityState === "visible") onRead(c);
    const see = () => read.current();
    document.addEventListener("visibilitychange", see);
    return () => document.removeEventListener("visibilitychange", see);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The box grew or the keyboard opened: a reader at the end stays at the end.
  useEffect(() => {
    const el = sc.current;
    if (!el) return;
    const ro = new ResizeObserver(() => atEnd.current && (el.scrollTop = el.scrollHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const onScroll = () => {
    const el = sc.current!;
    const left = el.scrollHeight - el.scrollTop - el.clientHeight;
    atEnd.current = left <= NEAR;
    setFar(left > el.clientHeight);
    if (atEnd.current) {
      setFresh(0);
      read.current();
    }
    if (c.earlier && el.scrollTop < 900) onOlder(c.id);
  };
  // Too few messages to fill the screen: the ones before them come at once.
  useEffect(() => {
    const el = sc.current;
    if (el && c.earlier && c.messages.length >= 20 && el.scrollHeight < el.clientHeight + 900) onOlder(c.id);
  }, [c.id, c.earlier, c.messages.length, onOlder]);

  const report = useCallback((m: MessageRec) => void run({ type: "message.report", conversationId: c.id, messageId: m.id }, (r) => {
    // One further up is not in the answer: it is marked here.
    const now = r.error ? undefined : oneOf(c.id);
    if (now) put({ ...now, messages: now.messages.map((x) => (x.id === m.id ? { ...x, reported: true } : x)) });
    if (r.message) toast(r.message);
  }), [run, c.id, put, toast]);
  const copy = useCallback(
    (m: MessageRec) =>
      void navigator.clipboard?.writeText(m.text).then(
        () => toast("Copied."),
        () => toast("Your browser didn't let Merlin copy.", true),
      ),
    [toast],
  );
  const card = useMemo(() => (lead ? <LeadCard l={lead} first={c.with.first} /> : null), [lead, c.with.first]);

  const left = hasLeft(c);
  const co = lead ? lead.company : c.about.companyId;
  const intro = useIntro(c);
  const onReact = useCallback((m: MessageRec, e: string, on: boolean) => void react(c.id, m, e, on).then((why) => why && toast(why, true)), [c.id, toast]);
  const menu: MenuItem[] = [...intro];
  if (co) menu.push({ icon: "building", label: "Open the company", onClick: () => app.openCompany(co) });
  if (!left && !c.pod && !c.podAsk && c.status === "open" && !c.blocked && !c.started) menu.push({ icon: "door", label: "Not now", sub: `${c.with.first} sees you are not taking intros.`, onClick: () => void run({ type: "message.close", conversationId: c.id }, say) });
  if (!left && !c.pod) menu.push(c.blocked ? { icon: "check", label: `Unblock ${c.with.first}`, onClick: () => void run({ type: "message.block", conversationId: c.id, on: false }, say) } : { icon: "hide", label: `Block ${c.with.first}`, onClick: () => setAsking(true) });
  const note = closedNote(c);
  const last = c.messages.at(-1);
  const status = notes.some((n) => n.state === "sending") ? "Sending" : !notes.length && last?.mine ? "Sent" : "";
  const askBlock = asking && !c.blocked && (
    <div className="ms2-ask" role="group" aria-label={`Block ${c.with.first}?`}>
      <span>Block {c.with.first}? They can&apos;t write to you, and this conversation closes.</span>
      <button type="button" className="m-btn m-btn-sm m-btn-primary" autoFocus disabled={busy} onClick={() => void run({ type: "message.block", conversationId: c.id }, (r) => (setAsking(false), say(r)))}>
        Block {c.with.first}
      </button>
      <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </div>
  );
  const noteAt = note && (
    <div className="ms2-note">
      <span>{note.text}</span>
      {note.alt && (
        <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => openWay(co!)}>
          See who else you know {companyWords(c) === "A locked company" ? "there" : `at ${companyWords(c)}`}
        </button>
      )}
    </div>
  );
  const failedSay = err && (
    <p className="ms2-err" role="alert">
      {err}
    </p>
  );
  const jump = (fresh > 0 || far) && (
    <button type="button" className="ms2-jump" onClick={() => toEnd(true)}>
      <Ic n="down" />
      {fresh > 0 ? `${fresh} new ${fresh === 1 ? "message" : "messages"}` : "Newest messages"}
    </button>
  );
  // Replies further up than the screen shows: the newest of them, one tap away.
  const [below, setBelow] = useState<string | null>(null);
  useEffect(() => {
    const el = sc.current;
    const last = [...unseen.keys()].at(-1);
    if (!el || !last) return setBelow(null);
    const look = () => {
      const chip = el.querySelector(`[data-th="${CSS.escape(last)}"]`)?.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      setBelow(chip && chip.bottom > box.top && chip.top < box.bottom ? null : last);
    };
    look();
    el.addEventListener("scroll", look, { passive: true });
    return () => el.removeEventListener("scroll", look);
  }, [unseen, main]);
  const newReplies = [...unseen.values()].reduce((a, b) => a + b, 0);
  const foot = left ? <p className="ms2-left">{LEFT_LINE}</p> : c.canSend && composer;
  if (m2) {
    const live = c.canSend && c.status === "open" && !left;
    const acts: SayActs = { onCopy: copy, ...(live ? { onReact } : {}) };
    const own = { id: app.me.id, name: app.me.name, pic: app.me.picture };
    const solo = !!c.pod && (c.pod.people?.length ?? 1) < 2 && !c.messages.length && !notes.length;
    return (
      <>
      <section className="m2-th" aria-labelledby={`${id}-h`}>
        <Head2 c={c} id={id} title={m2.title} menu={menu} replies={!!openRe && !onBack} side={m2.side} onSide={m2.onSide} card={details} onCard={onDetails} onBack={onBack} left={left} />
        {askBlock}
        {solo ? (
          <SoloPod c={c} dir={m2.dir} />
        ) : (
          <>
            <div ref={sc} className="ms2-sc m2-sc" tabIndex={0} role="log" aria-label={formerLine(`Messages with ${c.pod ? c.with.name : c.with.first}`)} onScroll={onScroll}>
              <div className="ms2-sc-in">
                {!!c.earlier && (
                  <p className="m2-older" role="status">
                    Loading earlier messages
                  </p>
                )}
                {c.podAsk && (
                  <div className="m2-inset">
                    <PodAskCard c={c} put={put} />
                  </div>
                )}
                <Lines2 c={c} list={main} newAt={newAt} card={card} cardAt={lead?.at ?? null} me={own} fresh={unseen} openRe={openRe} {...acts} onReply={live ? m2.onReply : undefined} onOpen={m2.onReply} onReport={c.pod ? undefined : report} />
                <Notes2 notes={notes} c={c} list={main} member={member} me={own} title={app.me.title} />
                <p className="sr-only" role="status">
                  {status}
                </p>
                {c.pod?.keeps && <p className="m2-keeps">{KEEPS_LINE}</p>}
                {noteAt}
                {failedSay}
              </div>
            </div>
            <div className="m2-cp">
              {jump ||
                (below && (
                  <button type="button" className="ms2-jump" onClick={() => m2.onReply({ id: below } as MessageRec)}>
                    <Ic n="reply" />
                    {newReplies} new {newReplies === 1 ? "reply" : "replies"}
                  </button>
                ))}
              {m2.over}
              {foot}
            </div>
          </>
        )}
      </section>
      {openRe && m2.replies(acts, c.pod ? undefined : report)}
      </>
    );
  }
  return (
    <section className="ms2-th" aria-labelledby={`${id}-h`}>
      <header className="ms2-th-h">
        {onBack && (
          <button type="button" className="ms2-ib ms2-back" aria-label="Back to your messages" onClick={onBack}>
            <Ic n="back" />
          </button>
        )}
        <Avatar className="ms2-av" name={c.with.name} id={c.with.id} pic={c.with.pic} px={44} label="" />
        <div className="ms2-who">
          <h2 id={`${id}-h`}>{c.with.name}</h2>
          <span>{c.pod ? (c.pod.members.length ? `You, ${c.pod.members.join(", ")}` : "Just you so far") : role || c.with.title}</span>
        </div>
        {both && !details && (
          <button type="button" className="ms2-both" onClick={onDetails}>
            <CoMark i={bothCo} name={both} s={28} />
            <span>You both know {both}</span>
          </button>
        )}
        {c.pod ? (
          <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => openPod(app.openPage, c.pod!.id)}>
            Open the pod
          </button>
        ) : left ? null : seeCard ? (
          <button type="button" className="m-btn m-btn-sm m-btn-secondary" aria-pressed={details} onClick={onDetails}>
            See card<span className="sr-only"> of {c.with.first}</span>
          </button>
        ) : (
          <button type="button" className="ms2-ib" aria-pressed={details} aria-label={`About ${c.with.first}`} title={`About ${c.with.first}`} onClick={onDetails}>
            <Ic n="panel" />
          </button>
        )}
        {menu.length > 0 && <RowMenu label="More" items={menu} className="ms2-ib" />}
      </header>
      {both && (
        <button type="button" className="ms2-strip" onClick={onDetails}>
          <CoMark i={bothCo} name={both} s={28} />
          <span>You both know {both}</span>
          <Ic n="right" />
        </button>
      )}
      {askBlock}
      <div ref={sc} className="ms2-sc" tabIndex={0} role="log" aria-label={formerLine(`Messages with ${first}`)} onScroll={onScroll}>
        <div className="ms2-sc-in">
          {c.earlier ? (
            <p className="ms2-older" role="status">
              Loading earlier messages
            </p>
          ) : (
            <p className="ms2-context">{contextLine(c, kind, lead)}</p>
          )}
          {c.podAsk && <PodAskCard c={c} put={put} />}
          <Lines messages={c.messages} newAt={newAt} card={card} cardAt={lead?.at ?? null} them={c.with} onCopy={copy} onReport={c.pod ? undefined : report} />
          <Notes notes={notes} member={member} />
          <div className="ms2-st" role="status">
            {status === "Sent" && <Ic n="check" />}
            {status}
          </div>
          {c.pod?.keeps && <p className="ms2-older">{KEEPS_LINE}</p>}
          {noteAt}
          {failedSay}
        </div>
      </div>
      <div className="ms2-cp">
        {jump}
        {foot}
      </div>
    </section>
  );
}

/** Everything said so far. Drawn again only when something was said, never for a key press in the box. */
const Lines = memo(function Lines({
  messages, newAt, card, cardAt, them, onCopy, onReport,
}: {
  messages: MessageRec[];
  newAt: string | null;
  card: ReactNode;
  cardAt: string | null;
  them: ConversationRec["with"];
  onCopy: (m: MessageRec) => void;
  onReport?: (m: MessageRec) => void;
}) {
  // A long press on a phone shows a message's time, Copy and Report under it.
  const [held, setHeld] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  const lines = useMemo(() => linesOf(messages, { newAt, cardAt }), [messages, newAt, cardAt]);
  return (
    <>
      {lines.map((l) => {
        if (l.is === "day")
          return (
            <h3 key={l.key} className="ms2-day">
              {l.text}
            </h3>
          );
        if (l.is === "new")
          return (
            <div key={l.key} className="ms2-newline">
              New
            </div>
          );
        if (l.is === "card") return <div key={l.key}>{card}</div>;
        const by = l.first.who;
        const name = by || them.first;
        return (
          <div key={l.key} className={`ms2-grp${l.mine ? " me" : ""}`}>
            {!l.mine && <Avatar className="ms2-av" name={by || them.name} id={by ? null : them.id} pic={l.first.pic ?? (by ? undefined : them.pic)} px={36} label="" />}
            <div className="ms2-grp-in">
              <p className="ms2-gh">
                {l.mine ? <span className="sr-only">You</span> : <b>{name}</b>} <time dateTime={l.at}>{timeOf(l.at)}</time>
              </p>
              {l.list.map((m) => (
                <div
                  key={m.cid ?? m.id}
                  className={`ms2-m${held === m.id ? " on" : ""}`}
                  onTouchStart={() => {
                    stop();
                    timer.current = setTimeout(() => setHeld((h) => (h === m.id ? null : m.id)), HOLD_MS);
                  }}
                  onTouchMove={stop}
                  onTouchEnd={stop}
                  onTouchCancel={stop}
                >
                  <div className={`ms2-b${m.removed ? " removed" : ""}`} title={timeOf(m.at)}>
                    {m.removed ? "An admin removed this message." : m.text}
                  </div>
                  {!m.removed && (
                    <div className="ms2-ha">
                      <span className="ms2-ha-t">{timeOf(m.at)}</span>
                      <button type="button" aria-label="Copy" title="Copy" onClick={() => (onCopy(m), setHeld(null))}>
                        <Ic n="copy" />
                        <span>Copy</span>
                      </button>
                      {!m.mine && onReport && !m.reported && (
                        <button type="button" aria-label="Report this message" title="Report" onClick={() => (onReport(m), setHeld(null))}>
                          <Ic n="flag" />
                          <span>Report</span>
                        </button>
                      )}
                    </div>
                  )}
                  {m.reported && <p className="ms2-rep">An admin will read this message and nothing else in the conversation.</p>}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
});

/** Notes on their way (outbox.ts), and the ones that did not go. */
function Notes({ notes, member }: { notes: Note[]; member: string }) {
  if (!notes.length) return null;
  return (
    <div className="ms2-grp me">
      <div className="ms2-grp-in">
        {notes.map((n) => (
          <div key={n.cid}>
            <div className={`ms2-m${n.state === "failed" ? " failed" : " pop"}`} data-pending={n.state === "sending" ? "" : undefined}>
              <div className="ms2-b">{n.text}</div>
            </div>
            {n.state === "failed" && (
              <div className="ms2-notsent" role="alert">
                <span>Not sent. {n.why}</span>
                <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => retryNote(member, n.cid)}>
                  Try again
                </button>
                <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={() => dropNote(member, n.cid)}>
                  Delete
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
