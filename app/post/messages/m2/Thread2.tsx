"use client";

/** One conversation in the new Messages (RN_MSG2): its head, and everything said, with everyone on the left under their name. */
import { Fragment, memo, useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import type { ConversationRec, MessageRec } from "@/lib/tableTypes";
import type { Pic } from "@/lib/avatar";
import { act as podAct } from "../../pods/api";
import { openPod, useApp } from "../../shell/pages";
import { Ic } from "../../ui3/icons";
import { RowMenu, type MenuItem } from "../../ui3/parts";
import { useToast } from "../../../ui/shared";
import { linesOf, shortWhen, timeOf } from "../lines";
import { dropNote, retryNote, type Note } from "../outbox";
import { bitsOf, namesIn } from "./words";
import { CompanyCard, ConvPic, Face } from "./parts2";
import { loadThread } from "../data";
import { Bar, Chip, Hold, Pills, type SayActs } from "./Say";

const HOLD_MS = 420;

/** What somebody wrote, with its web addresses to open (words.ts): in a new tab, and that site is not told where from. And who it names. */
function Words({ t, men }: { t: string; men?: MessageRec["men"] }) {
  return (
    <>
      {bitsOf(t).map((b, i) =>
        b.href ? (
          <Fragment key={i}>
            <a className="m2-url" href={b.href} title={b.href} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer">
              {b.text}
            </a>
            {b.site && <span className="m2-site">{b.site}</span>}
          </Fragment>
        ) : men ? (
          namesIn(b.text, men.map((x) => x.w)).map((n, k) => (n.at ? <span key={`${i}.${k}`} className="m2-at">{n.text}</span> : n.text))
        ) : (
          b.text
        ),
      )}
    </>
  );
}

export function Head2({ c, id, title, menu, side, replies, onSide, card, onCard, onBack, left }: {
  c: ConversationRec;
  id: string;
  title: string;
  menu: MenuItem[];
  /** The panel at the right is open. */
  side: boolean;
  /** Replies are open beside it on a computer: that place is taken. */
  replies: boolean;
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
        {c.pod && !solo && !replies && (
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

/** Everything said so far, or (`among`) one message or its replies. Drawn again only when something was said, never for a key press in the box. */
export const Lines2 = memo(function Lines2({ c, list, among, newAt = null, card, cardAt = null, me, fresh, openRe, onCopy, onReact, onReply, onOpen, onReport }: SayActs & {
  /** Open the replies a message has. */
  onOpen?: (m: MessageRec) => void;
  c: ConversationRec;
  list: readonly MessageRec[];
  among?: boolean;
  newAt?: string | null;
  card?: ReactNode;
  cardAt?: string | null;
  me: { id: string; name: string; pic?: Pic };
  /** Messages with replies the member has not seen, and the one whose replies are open. */
  fresh?: ReadonlyMap<string, number>;
  openRe?: string | null;
  onReport?: (m: MessageRec) => void;
}) {
  const toast = useToast();
  const { phone } = useApp();
  const [held, setHeld] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  const letGo = useCallback(() => setHeld(null), []);
  const pod = c.pod;
  const people = useMemo(() => new Map((pod?.people ?? []).map((p) => [p.id, p])), [pod?.people]);
  const lines = useMemo(() => linesOf(list, { newAt, cardAt, long: true }).filter((l) => !among || l.is === "group"), [list, newAt, cardAt, among]);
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
  const itemsOf = (m: MessageRec): MenuItem[] => {
    const items: MenuItem[] = [];
    if (!m.mine && onReport && !m.reported && !m.removed) items.push({ icon: "flag", label: "Report message", onClick: () => onReport(m) });
    if (m.mine && pod && !m.sys) items.push({ icon: "x", label: "Delete message", onClick: () => void unsend(m) });
    return items;
  };
  /** What this one allows: a line Merlin wrote, or one an admin removed, takes no reaction and no answer. */
  const actsOf = (m: MessageRec): SayActs => ({ onCopy, ...(m.sys || m.removed ? {} : { onReact, onReply }) });
  // Who wrote a reply, for the faces beside the count. Someone who left the pod has none.
  const face = (id: string) => people.get(id) ?? (pod ? null : id === c.with.id ? { id, name: c.with.name, pic: c.with.pic } : { id, name: me.name, pic: me.pic });
  const now = held ? list.find((m) => m.id === held) : null;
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
        const day = among ? shortWhen(l.at) : "";
        return (
          <div key={l.key} className="m2-g" data-by={l.mine ? "me" : l.first.mate ?? "them"}>
            <Face p={who} s={40} />
            <div>
              <p className="m2-nm">
                <b>{who.name}</b>
                {p?.title && <span>{p.title}</span>}
                <time dateTime={l.at} title={day && day !== timeOf(l.at) ? `${day}, ${timeOf(l.at)}` : undefined}>{day || timeOf(l.at)}</time>
              </p>
              {l.list.map((m) => {
                const acts = actsOf(m);
                return (
                  <div
                    key={m.cid ?? m.id}
                    data-mid={m.id}
                    className={`m2-m${held === m.id ? " on" : ""}${openRe === m.id ? " open" : ""}`}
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
                        {m.removed ? "An admin removed this message." : <Words t={m.text} men={m.men} />}
                      </div>
                    )}
                    <Pills m={m} onReact={acts.onReact} />
                    {m.th && !among && onOpen && <Chip m={m} faces={m.th.by.flatMap((id) => face(id) ?? [])} fresh={!!fresh?.has(m.id)} on={openRe === m.id} onOpen={onOpen} />}
                    {!phone ? (
                      <Bar m={m} items={itemsOf(m)} {...acts} done={letGo} />
                    ) : (
                      !m.removed && (
                        <button type="button" className="sr-only" onClick={() => setHeld(m.id)}>
                          What you can do with this message
                        </button>
                      )
                    )}
                    {m.reported && <p className="m2-rep">An admin will read this message and nothing else in the conversation.</p>}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      {phone && now && !now.removed && <Hold m={now} items={itemsOf(now)} {...actsOf(now)} onClose={letGo} />}
    </>
  );
});

/** Notes on their way (outbox.ts), and the ones that did not go. */
export function Notes2({ notes, c, list, member, me, title }: { notes: Note[]; c: ConversationRec; /** What stands before them. */ list: readonly MessageRec[]; member: string; me: { id: string; name: string; pic?: Pic }; title: string }) {
  if (!notes.length) return null;
  // Right after the member's own last message, they are part of it.
  const last = list.at(-1);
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
