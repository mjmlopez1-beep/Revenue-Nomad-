"use client";

/** What can be done with a message in the new Messages (RN_MSG2, step 2): the bar over it on a computer, the sheet a held finger opens on a phone, its reactions and its replies. */
import { useEffect, useRef, useState } from "react";
import type { MessageRec } from "@/lib/tableTypes";
import type { Pic } from "@/lib/avatar";
import { REACTIONS, REACTION_NAME, type Reaction } from "@/lib/talk2";
import { menuKeys, useLayer } from "../../ui";
import { Ic } from "../../ui3/icons";
import { RowMenu, type MenuItem } from "../../ui3/parts";
import { shortWhen, timeOf } from "../lines";
import { Face } from "./parts2";

export interface SayActs {
  onCopy: (m: MessageRec) => void;
  /** Left out where nobody can react or answer: a conversation that is over. */
  onReact?: (m: MessageRec, e: string, on: boolean) => void;
  /** Open what answers it. Left out among the replies themselves. */
  onReply?: (m: MessageRec) => void;
}
const has = (m: MessageRec, e: string) => !!m.rx?.find((r) => r.e === e)?.mine;
const canCopy = (m: MessageRec) => !m.co && !m.removed;

/** The six reactions. */
function Six({ m, onReact, done }: { m: MessageRec; onReact: NonNullable<SayActs["onReact"]>; done: () => void }) {
  return (
    <>
      {REACTIONS.map((e: Reaction) => (
        <button key={e} type="button" role="menuitemcheckbox" aria-checked={has(m, e)} aria-label={REACTION_NAME[e]} title={REACTION_NAME[e]} onClick={() => (onReact(m, e, !has(m, e)), done())}>
          <span aria-hidden>{e}</span>
        </button>
      ))}
    </>
  );
}

/** The bar over a message. */
export function Bar({ m, items, onCopy, onReact, onReply, done }: SayActs & { m: MessageRec; items: MenuItem[]; done: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useLayer(box, { on: open, onEscape: () => setOpen(false), tab: "close", restore: () => btn.current });
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [open]);
  if (!canCopy(m) && !items.length && !onReact && !onReply) return null;
  return (
    <div className="m2-hv">
      {onReact && (
        <>
          <button type="button" aria-label={REACTION_NAME["👍"]} title={REACTION_NAME["👍"]} aria-pressed={has(m, "👍")} onClick={() => (onReact(m, "👍", !has(m, "👍")), done())}>
            <span aria-hidden>👍</span>
          </button>
          <button ref={btn} type="button" aria-label="React" title="React" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Ic n="smile" size={18} />
          </button>
        </>
      )}
      {onReply && (
        <button type="button" aria-label="Reply" title="Reply" onClick={() => (onReply(m), done())}>
          <Ic n="reply" size={18} />
        </button>
      )}
      {canCopy(m) && (
        <button type="button" aria-label="Copy" title="Copy" onClick={() => (onCopy(m), done())}>
          <Ic n="copy" size={17} />
        </button>
      )}
      {items.length > 0 && <RowMenu label="More" items={items} />}
      {open && onReact && (
        <div ref={box} className="m2-emo" role="menu" aria-label="Reactions" onKeyDown={menuKeys}>
          <Six m={m} onReact={onReact} done={() => (setOpen(false), done())} />
        </div>
      )}
    </div>
  );
}

/** A phone: a finger held on a message opens this from the foot of the screen. */
export function Hold({ m, items, onCopy, onReact, onReply, onClose }: SayActs & { m: MessageRec; items: MenuItem[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useLayer(box, { onEscape: onClose, tab: "trap" });
  const act = (f: () => void) => () => (onClose(), f());
  return (
    <div className="m2-hold" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label="This message">
        {onReact && (
          <div className="m2-hold-e" role="menu" aria-label="Reactions" onKeyDown={menuKeys}>
            <Six m={m} onReact={onReact} done={onClose} />
          </div>
        )}
        {onReply && (
          <button type="button" className="m2-hold-b" onClick={act(() => onReply(m))}>
            <Ic n="reply" size={22} />
            Reply
          </button>
        )}
        {canCopy(m) && (
          <button type="button" className="m2-hold-b" onClick={act(() => onCopy(m))}>
            <Ic n="copy" size={22} />
            Copy
          </button>
        )}
        {items.map((i) => (
          <button key={i.label} type="button" className="m2-hold-b" onClick={act(i.onClick)}>
            <Ic n={i.icon} size={22} />
            {i.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const andWords = (w: string[]) => (w.length < 2 ? w.join("") : `${w.slice(0, -1).join(", ")} and ${w.at(-1)}`);
/** Under a message: who reacted, one pill a reaction. */
export function Pills({ m, onReact }: { m: MessageRec; onReact?: SayActs["onReact"] }) {
  if (!m.rx?.length) return null;
  return (
    <div className="m2-rx">
      {m.rx.map((r) => (
        <button key={r.e} type="button" aria-pressed={!!r.mine} disabled={!onReact} title={andWords(r.who)} aria-label={`${REACTION_NAME[r.e as Reaction]}, ${andWords(r.who)}`} onClick={() => onReact?.(m, r.e, !r.mine)}>
          <span aria-hidden>{r.e}</span>
          {r.n}
        </button>
      ))}
    </div>
  );
}

export const repliesSay = (n: number) => (n === 1 ? "1 reply" : `${n} replies`);
/** Under a message: how many answers it has, from whom, and when the last came. `fresh`: some of them are new to the member. */
export function Chip({ m, faces, fresh, on, onOpen }: { m: MessageRec; faces: { id: string; name: string; pic?: Pic | null }[]; fresh: boolean; on: boolean; onOpen: (m: MessageRec) => void }) {
  const t = m.th!;
  const today = new Date(t.at).toDateString() === new Date().toDateString();
  return (
    <button type="button" className="m2-rp" data-th={m.id} aria-pressed={on} onClick={() => onOpen(m)}>
      {faces.length > 0 && (
        <span aria-hidden>
          {faces.map((f) => (
            <Face key={f.id} p={f} s={24} />
          ))}
        </span>
      )}
      {repliesSay(t.n)}
      {fresh && (
        <i>
          <span className="sr-only">New</span>
        </i>
      )}
      <small>{today ? timeOf(t.at) : shortWhen(t.at)}</small>
    </button>
  );
}
