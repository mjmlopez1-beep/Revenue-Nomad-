"use client";

/** What answers one message (RN_MSG2, step 2): at the right of the conversation on a computer, the whole screen on a phone. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ConversationRec, MessageRec } from "@/lib/tableTypes";
import type { Pic } from "@/lib/avatar";
import { useLayer } from "../../ui";
import { Ic } from "../../ui3/icons";
import { loadReplies, type Spot } from "../data";
import type { Note } from "../outbox";
import { getKept, onKept } from "../store";
import { repliesSay, type SayActs } from "./Say";
import { Lines2, Notes2 } from "./Thread2";

const NONE: MessageRec[] = [];
/** The message and its replies: what was read when they were opened, and what came in the conversation since. */
function useReplies(c: ConversationRec, root: string) {
  const got = useSyncExternalStore(onKept, () => getKept().replies?.[`${c.id}|${root}`] ?? NONE, () => NONE);
  const [state, setState] = useState<"ok" | "gone" | "failed" | null>(null);
  const all = useMemo(() => {
    const by = new Map(got.map((m) => [m.id, m]));
    for (const m of c.messages) if (m.id === root || m.re === root) by.set(m.id, m);
    return [...by.values()].sort((a, b) => (a.id === root ? -1 : b.id === root ? 1 : a.at.localeCompare(b.at)));
  }, [got, c.messages, root]);
  const first = all[0]?.id === root ? all[0] : null;
  const list = useMemo(() => (first ? all.slice(1) : NONE), [all, first]);
  // Read once when it opens, and again only when the count says that something is missing or was taken back.
  const said = c.messages.find((m) => m.id === root)?.th;
  const whole = said ? said.n === list.length : !!first && c.messages.includes(first) && !list.length;
  const [tries, again] = useState(0);
  useEffect(() => {
    if (whole) return setState("ok");
    let live = true;
    void loadReplies(c.id, root).then((r) => live && setState(r));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.id, root, said?.n, said?.at, tries]);
  return { first, list, state, retry: () => (setState(null), again((n) => n + 1)) };
}

export function Replies({ c, at, notes, member, me, phone, can, onClose, acts, onReport, box }: {
  c: ConversationRec;
  at: Spot;
  notes: Note[];
  member: string;
  me: { id: string; name: string; pic?: Pic };
  phone: boolean;
  /** An answer can be written. */
  can: boolean;
  onClose: () => void;
  acts: SayActs;
  onReport?: (m: MessageRec) => void;
  box: (first: MessageRec) => ReactNode;
}) {
  const root = at.re ?? at.id;
  const { first, list, state, retry } = useReplies(c, root);
  const layer = useRef<HTMLElement>(null);
  const sc = useRef<HTMLDivElement>(null);
  const end = useRef(true);
  useLayer(layer, { on: phone, onEscape: onClose, tab: "trap", first: (r) => r.querySelector("header button") });
  // The newest in view, or the one that was looked for.
  const shown = useRef(false);
  const target = at.re ? at.id : null;
  useLayoutEffect(() => {
    const el = sc.current;
    if (!el || !first) return;
    const hit = target && !shown.current ? el.querySelector(`[data-mid="${CSS.escape(target)}"]`) : null;
    if (hit) {
      hit.scrollIntoView({ block: "center" });
      hit.classList.add("found");
      shown.current = true;
      end.current = false;
    } else if (end.current) el.scrollTop = el.scrollHeight;
  }, [first, list, notes, target]);
  // Taken back while its replies were open.
  const gone = state === "gone" && !first;
  return (
    <aside ref={layer} className={`m2-re${phone ? " full" : ""}`} aria-label="Replies" {...(phone ? { role: "dialog", "aria-modal": true } : {})}>
      <header className="m2-head">
        {phone && (
          <button type="button" className="m2-ib" aria-label={`Back to ${c.with.name}`} onClick={onClose}>
            <Ic n="back" size={21} />
          </button>
        )}
        <div className="m2-who">
          <h2>Replies</h2>
          {phone && <small>{c.with.name}</small>}
        </div>
        {!phone && (
          <button type="button" className="m2-ib" aria-label="Close replies" onClick={onClose}>
            <Ic n="x" />
          </button>
        )}
      </header>
      <div ref={sc} className="ms2-sc m2-sc" tabIndex={0} role="log" aria-label="Replies" onScroll={(e) => (end.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 48)}>
        {gone && <p className="m2-older">This message was deleted.</p>}
        {state === "failed" && (
          <p className="m2-older" role="alert">
            Replies didn&apos;t load.{" "}
            <button type="button" className="m2-lk" onClick={retry}>
              Try again
            </button>
          </p>
        )}
        {first && (
          <>
            <Lines2 c={c} list={[first]} among me={me} {...acts} onReply={undefined} onReport={onReport} />
            {(list.length > 0 || notes.length > 0) && <h3 className="m2-day">{repliesSay(Math.max(first.th?.n ?? 0, list.length) + notes.length)}</h3>}
            <Lines2 c={c} list={list} among me={me} {...acts} onReply={undefined} onReport={onReport} />
            <Notes2 notes={notes} c={c} list={list} member={member} me={me} title="" />
          </>
        )}
      </div>
      {first && can && <div className="m2-cp">{box(first)}</div>}
    </aside>
  );
}
