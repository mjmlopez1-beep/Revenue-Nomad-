"use client";

/** One conversation in the new Messages (RN_MSG2): its head, and everything said, with everyone on the left under their name. */
import { memo, useMemo, useRef, useState, type ReactNode } from "react";
import type { ConversationRec, MessageRec } from "@/lib/tableTypes";
import type { Pic } from "@/lib/avatar";
import { act as podAct } from "../../pods/api";
import { openPod, useApp } from "../../shell/pages";
import { Ic } from "../../ui3/icons";
import { RowMenu, type MenuItem } from "../../ui3/parts";
import { useToast } from "../../../ui/shared";
import { linesOf, timeOf } from "../lines";
import { dropNote, retryNote, type Note } from "../outbox";
import { bitsOf } from "./words";
import { CompanyCard, ConvPic, Face } from "./parts2";
import { loadThread } from "../data";

const HOLD_MS = 420;

/** What somebody wrote, with its web addresses to open (words.ts): in a new tab, and that site is not told where from. */
function Words({ t }: { t: string }) {
  return (
    <>
      {bitsOf(t).map((b, i) =>
        b.href ? (
          <a key={i} className="m2-url" href={b.href} title={b.href} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer">
            {b.text}
          </a>
        ) : (
          b.text
        ),
      )}
    </>
  );
}

export function Head2({ c, id, title, menu, side, onSide, card, onCard, onBack, left }: {
  c: ConversationRec;
  id: string;
  title: string;
  menu: MenuItem[];
  /** The panel at the right is open. */
  side: boolean;
  onSide: () => void;
  /** Their card is open there instead. */
  card: boolean;
  onCard: () => void;
  onBack?: () => void;
  left: boolean;
}) {
  const app = useApp();
  const people = c.pod?.people ?? [];
  const solo = !!c.pod && people.length < 2;
  const phone = !!onBack;
  // A long name needs the room: the button is then the first line of the menu.
  const long = c.with.name.length > 20;
  const items: MenuItem[] = c.pod
    ? [
        ...(long && !phone ? [{ icon: "pipe" as const, label: "Open the board", onClick: () => openPod(app.openPage, c.pod!.id, "board") }] : []),
        { icon: "team", label: "Open the pod", onClick: () => openPod(app.openPage, c.pod!.id) },
        { icon: "gear", label: "Pod settings", onClick: () => openPod(app.openPage, c.pod!.id, "settings") },
      ]
    : [...(phone && !left ? [{ icon: "person" as const, label: "See card", onClick: onCard }] : []), ...menu];
  return (
    <header className="m2-head">
      {onBack && (
        <button type="button" className="m2-ib" aria-label="Back to your messages" onClick={onBack}>
          <Ic n="back" size={21} />
        </button>
      )}
      <ConvPic c={c} s={phone ? 36 : 40} />
      <div className="m2-who">
        <h2 id={`${id}-h`} title={c.with.name.length > 20 ? c.with.name : undefined}>{c.with.name}</h2>
        {!c.pod && title && <small>{title}</small>}
      </div>
      <div className="m2-head-e">
        {c.pod && !solo && (
          <button type="button" className="m2-stk" aria-pressed={side} aria-label={`${people.length} people`} title="Board and people" onClick={onSide}>
            <span aria-hidden>
              {people.slice(0, phone ? 2 : 3).map((p) => (
                <Face key={p.id} p={p} s={26} />
              ))}
            </span>
            {people.length}
          </button>
        )}
        {c.pod && !solo && !phone && !long && (
          <button type="button" className="m2-btn soft" onClick={() => openPod(app.openPage, c.pod!.id, "board")}>
            Open the board
          </button>
        )}
        {!c.pod && !left && !phone && (
          <button type="button" className="m2-btn soft" aria-pressed={card} onClick={onCard}>
            See card<span className="sr-only"> of {c.with.first}</span>
          </button>
        )}
        {items.length > 0 && !(phone && c.pod && !solo) && <RowMenu label="More" items={items} className="m2-ib" />}
      </div>
    </header>
  );
}

/** Everything said so far. Drawn again only when something was said, never for a key press in the box. */
export const Lines2 = memo(function Lines2({ c, newAt, card, cardAt, me, onCopy, onReport }: {
  c: ConversationRec;
  newAt: string | null;
  card: ReactNode;
  cardAt: string | null;
  me: { id: string; name: string; pic?: Pic };
  onCopy: (m: MessageRec) => void;
  onReport?: (m: MessageRec) => void;
}) {
  const toast = useToast();
  const [held, setHeld] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  const pod = c.pod;
  const people = useMemo(() => new Map((pod?.people ?? []).map((p) => [p.id, p])), [pod?.people]);
  const lines = useMemo(() => linesOf(c.messages, { newAt, cardAt, long: true }), [c.messages, newAt, cardAt]);
  // A message of the member's own in a pod can be taken back, as in the pod's Talk.
  const unsend = async (m: MessageRec) => {
    try {
      await podAct({ op: "unsend", pod: pod!.id, id: m.id });
      await loadThread(c.id, 40, true);
      toast("Message deleted.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "That didn't go through. Try again.", true);
    }
  };
  return (
    <>
      {lines.map((l) => {
        if (l.is === "day")
          return (
            <h3 key={l.key} className="m2-day">
              {l.text}
            </h3>
          );
        if (l.is === "new")
          return (
            <div key={l.key} className="m2-day new ms2-newline">
              New
            </div>
          );
        if (l.is === "card")
          return (
            <div key={l.key} className="m2-inset">
              {card}
            </div>
          );
        const p = l.mine ? pod?.people?.find((x) => x.me) : l.first.mate ? people.get(l.first.mate) : undefined;
        const who = l.mine ? { name: me.name, id: me.id, pic: l.first.pic ?? me.pic } : pod ? { name: p?.name ?? l.first.who ?? "", id: l.first.mate, pic: l.first.pic ?? p?.pic } : { name: c.with.name, id: c.with.id, pic: c.with.pic };
        return (
          <div key={l.key} className="m2-g" data-by={l.mine ? "me" : l.first.mate ?? "them"}>
            <Face p={who} s={40} />
            <div>
              <p className="m2-nm">
                <b>{who.name}</b>
                {p?.title && <span>{p.title}</span>}
                <time dateTime={l.at}>{timeOf(l.at)}</time>
              </p>
              {l.list.map((m) => {
                const items: MenuItem[] = [];
                if (!m.mine && onReport && !m.reported) items.push({ icon: "flag", label: "Report message", onClick: () => onReport(m) });
                if (m.mine && pod && !m.sys) items.push({ icon: "x", label: "Delete message", onClick: () => void unsend(m) });
                return (
                  <div
                    key={m.cid ?? m.id}
                    className={`m2-m${held === m.id ? " on" : ""}`}
                    onTouchStart={() => {
                      stop();
                      timer.current = setTimeout(() => setHeld((h) => (h === m.id ? null : m.id)), HOLD_MS);
                    }}
                    onTouchMove={stop}
                    onTouchEnd={stop}
                    onTouchCancel={stop}
                  >
                    {m.co ? (
                      <CompanyCard co={m.co} conv={c.id} pod={pod?.id} />
                    ) : (
                      <div className={`m2-tx${m.removed ? " removed" : ""}`} title={timeOf(m.at)}>
                        {m.removed ? "An admin removed this message." : <Words t={m.text} />}
                      </div>
                    )}
                    {!m.removed && (!m.co || items.length > 0) && (
                      <div className="m2-hv">
                        {!m.co && (
                          <button type="button" aria-label="Copy" title="Copy" onClick={() => (onCopy(m), setHeld(null))}>
                            <Ic n="copy" size={17} />
                          </button>
                        )}
                        {items.length > 0 && <RowMenu label="More" items={items} />}
                      </div>
                    )}
                    {m.reported && <p className="m2-rep">An admin will read this message and nothing else in the conversation.</p>}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
});

/** Notes on their way (outbox.ts), and the ones that did not go. */
export function Notes2({ notes, c, member, me, title }: { notes: Note[]; c: ConversationRec; member: string; me: { id: string; name: string; pic?: Pic }; title: string }) {
  if (!notes.length) return null;
  // Right after the member's own last message, they are part of it.
  const last = c.messages.at(-1);
  const joins = !!last?.mine && Date.parse(notes[0]!.at) - Date.parse(last.at) < 5 * 60_000;
  return (
    <div className={`m2-g${joins ? " join" : ""}`} data-by="me">
      {joins ? <span /> : <Face p={me} s={40} />}
      <div>
        {!joins && (
          <p className="m2-nm">
            <b>{me.name}</b>
            {c.pod && title && <span>{title}</span>}
            <time dateTime={notes[0]!.at}>{timeOf(notes[0]!.at)}</time>
          </p>
        )}
        {notes.map((n) => (
          <div key={n.cid} className={`m2-m${n.state === "failed" ? " failed" : ""}`} data-pending={n.state === "sending" ? "" : undefined}>
            {n.share ? <CompanyCard co={n.share} conv={c.id} pod={c.pod?.id} wait /> : <div className="m2-tx"><Words t={n.text} /></div>}
            {n.state === "failed" && (
              <div className="m2-notsent" role="alert">
                <span>Not sent. {n.why}</span>
                <button type="button" className="m2-btn soft sm" onClick={() => retryNote(member, n.cid)}>
                  Try again
                </button>
                <button type="button" className="m2-lk" onClick={() => dropNote(member, n.cid)}>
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
