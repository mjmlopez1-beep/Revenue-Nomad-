"use client";

/** The conversations: who wrote, newest first, with a search that finds people and three ways to narrow the list. */
import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ConversationRec } from "@/lib/tableTypes";
import { Avatar } from "../../ui/Avatar";
import { WorkflowDrafts } from "../alerts/Workflows";
import { Outbox } from "../send/Send";
import { useApp } from "../shell/pages";
import { menuKeys, useLayer } from "../ui";
import { Ic } from "../ui3/icons";
import { shortWhen, wroteLine } from "./lines";
import { FILTERS, filterCounts, isClosed, kindsShown, lastLine, matchCountLine, matches, noneHead, scopeWords, type FilterKey, type ThreadCtx } from "./model";
import type { Note } from "./outbox";

const KIND_FILTERS = FILTERS.filter((f) => f.key !== "all" && f.key !== "unread");
/** Cmd on a Mac, Ctrl elsewhere. */
export const useModKey = () => {
  const [k, set] = useState("Ctrl");
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) set("⌘");
  }, []);
  return k;
};

export function List({
  all, shown, on, filter, setFilter, tctx, drafts, notes, onOpen, onHover, onFind, showAll, bare,
}: {
  /** The page has its own head over the card, which says who wrote and starts a message. */
  bare?: boolean;
  all: ConversationRec[];
  shown: ConversationRec[];
  /** The conversation open beside the list. */
  on: string | null;
  filter: FilterKey;
  setFilter: (f: FilterKey) => void;
  tctx: ThreadCtx;
  drafts: Record<string, { text: string }>;
  notes: Note[];
  onOpen: (id: string) => void;
  onHover?: (id: string) => void;
  onFind: () => void;
  showAll: () => void;
}) {
  const app = useApp();
  const mod = useModKey();
  const label = FILTERS.find((f) => f.key === filter)?.label ?? "All";
  const waiting = all.filter((c) => c.unread > 0).length;
  const lastNote = useMemo(() => new Map(notes.map((n) => [n.conv, n])), [notes]);
  return (
    <section className="ms2-list" aria-label="Conversations">
      <div className="ms2-list-h">
        {bare ? null : <div className="ms2-list-t">
          <h1>{wroteLine(waiting)}</h1>
          <button type="button" className="ms2-ib ms2-new" aria-label="New message" title="New message" onClick={onFind}>
            <Ic n="pencil" />
          </button>
        </div>}
        <button type="button" className="ms2-find" onClick={onFind}>
          <Ic n="search" />
          <span>{bare ? "Find a person or message" : "Find a person or conversation"}</span>
          <kbd>{mod} K</kbd>
        </button>
        <div className="ms2-filters" role="group" aria-label="Show">
          {FILTERS.slice(0, 2).map((f) => (
            <button key={f.key} type="button" className="ms2-filter" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label}
              {bare && f.key === "unread" && waiting > 0 && <u>{waiting}</u>}
            </button>
          ))}
          <KindMenu filter={filter} set={setFilter} all={all} tctx={tctx} />
        </div>
      </div>
      <div className="ms2-rows">
        {/* Approve and send (lib/send, RN_SEND): notes waiting for the member's approval. Nothing while sending is off. */}
        <Outbox />
        {/* Notes a workflow drafted (lib/workflows, Beta). Nothing shows while workflows are off. */}
        <WorkflowDrafts openCompany={(id) => app.openCompany(id)} />
        <ul>
          {shown.map((c) => (
            <Row key={c.id} c={c} on={c.id === on} draft={c.id === on ? undefined : drafts[c.id]?.text} note={lastNote.get(c.id)} onOpen={onOpen} onHover={onHover} />
          ))}
        </ul>
        {!shown.length && (
          <div className="ms2-none" data-empty="filtered">
            <strong>{noneHead(label, filter, "")}</strong>
            <span>
              Nothing in {scopeWords(label, filter, "")} right now. {all.length === 1 ? "Your conversation is" : `Your ${all.length} conversations are`} still here.
            </span>
            <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={showAll}>
              Show all
            </button>
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {matchCountLine(shown.length, all.length, label, filter, "")}
      </p>
    </section>
  );
}

const Row = memo(function Row({ c, on, draft, note, onOpen, onHover }: { c: ConversationRec; on: boolean; draft?: string; note?: Note; onOpen: (id: string) => void; onHover?: (id: string) => void }) {
  const failed = note?.state === "failed";
  return (
    <li>
      <button type="button" className={`ms2-row${c.unread ? " unread" : ""}`} aria-current={on ? "true" : undefined} onClick={() => onOpen(c.id)} onPointerEnter={onHover && (() => onHover(c.id))} onFocus={onHover && (() => onHover(c.id))}>
        <Avatar className="ms2-av" name={c.with.name} id={c.with.id} pic={c.with.pic} px={44} label="" />
        <b>{c.with.name}</b>
        <time dateTime={c.updatedAt}>{shortWhen(note?.at ?? c.updatedAt)}</time>
        <span className="ms2-row-last">{note ? `You: ${note.text}` : lastLine(c, draft)}</span>
        {failed ? (
          <span className="ms2-bad">Not sent</span>
        ) : c.unread > 0 ? (
          <span className="ms2-dot num" aria-label={`${c.unread} new`}>
            {c.unread > 99 ? "99+" : c.unread}
          </span>
        ) : isClosed(c) ? (
          <span className="ms2-tag">{c.blocked ? "Blocked" : "Closed"}</span>
        ) : (
          <span />
        )}
      </button>
    </li>
  );
});

/** "By kind": every kind the member has a conversation of, with how many. */
function KindMenu({ filter, set, all, tctx }: { filter: FilterKey; set: (f: FilterKey) => void; all: ConversationRec[]; tctx: ThreadCtx }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const counts = useMemo(() => (open ? filterCounts(all, tctx) : null), [open, all, tctx]);
  useLayer(box, { on: open, onEscape: () => setOpen(false), tab: "close", restore: () => btn.current });
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [open]);
  const cur = KIND_FILTERS.find((f) => f.key === filter);
  return (
    <span className="ms2-kindm">
      <button ref={btn} type="button" className="ms2-filter" aria-haspopup="menu" aria-expanded={open} data-on={cur ? "" : undefined} onClick={() => setOpen((x) => !x)}>
        {cur?.label ?? "By kind"} <Ic n="down" />
      </button>
      {open && counts && (
        <div ref={box} className="ms2-menu" role="menu" aria-label="By kind" onKeyDown={menuKeys}>
          {kindsShown(counts, filter).map((f) => (
            <button key={f.key} type="button" role="menuitemradio" aria-checked={filter === f.key} onClick={() => (set(f.key), setOpen(false))}>
              {f.label}
              <span className="num">{counts[f.key]}</span>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

/** Someone to write to. */
export interface Person {
  id: string;
  name: string;
  title: string;
  pic?: import("@/lib/avatar").Pic;
}

/** Cmd or Ctrl and K in Messages: people first, then everything else in Merlin. */
export function Switcher({ all, tctx, people, onOpen, onPerson, onAll, onClose }: { all: ConversationRec[]; tctx: ThreadCtx; people: Person[] | null; onOpen: (id: string) => void; onPerson: (id: string) => void; onAll: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  useLayer(box, { onEscape: onClose, tab: "trap" });
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const cs = all.filter((c) => matches(q, c, tctx.leads.get(c.id))).slice(0, t ? 6 : 5);
    const had = new Set(all.map((c) => c.with.id).filter(Boolean));
    // Every word typed starts a word of their name or title.
    const hit = (p: Person) => t.split(/\s+/).every((w) => ` ${p.name} ${p.title}`.toLowerCase().includes(` ${w}`));
    const ps = (people ?? []).filter((p) => !had.has(p.id) && (!t || hit(p))).slice(0, t ? 8 : 3);
    return [
      ...cs.map((c) => ({ key: c.id, name: c.with.name, sub: c.with.title, av: { id: c.with.id, pic: c.with.pic }, tag: "", go: () => onOpen(c.id) })),
      ...ps.map((p) => ({ key: p.id, name: p.name, sub: p.title, av: { id: p.id as string | undefined, pic: p.pic }, tag: "New message", go: () => onPerson(p.id) })),
      { key: "all", name: "Search all of Merlin", sub: "Companies, seats and people", av: null, tag: "", go: onAll },
    ];
  }, [q, all, people, tctx, onOpen, onPerson, onAll]);
  const cur = Math.min(at, rows.length - 1);
  const pick = (r: (typeof rows)[number]) => {
    onClose();
    r.go();
  };
  return (
    <div className="ms2-scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="ms2-qs" role="dialog" aria-modal="true" aria-label="Find a person or conversation">
        <label className="ms2-qs-i">
          <Ic n="search" />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-l`}
            aria-activedescendant={`${id}-${cur}`}
            aria-label="Name"
            placeholder="Who do you want to write to?"
            value={q}
            onChange={(e) => (setQ(e.target.value), setAt(0))}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              // The list under the box is always open, so the layer leaves Escape to it.
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                return onClose();
              }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setAt((cur + (e.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length);
              } else if (e.key === "Enter") {
                e.preventDefault();
                pick(rows[cur]!);
              }
            }}
          />
          <button type="button" className="ms2-ib" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </label>
        <ul role="listbox" id={`${id}-l`} aria-label="People and conversations">
          {rows.map((r, i) => (
            <li key={r.key} role="option" id={`${id}-${i}`} aria-selected={i === cur} onPointerMove={() => i !== cur && setAt(i)} onClick={() => pick(r)}>
              {r.av ? <Avatar className="ms2-av" name={r.name} id={r.av.id} pic={r.av.pic} px={36} label="" /> : <Ic n="search" />}
              <span>
                <b>{r.name}</b>
                <small>{r.sub}</small>
              </span>
              {r.tag && <small>{r.tag}</small>}
            </li>
          ))}
          {rows.length === 1 && people !== null && (
            <li className="ms2-qs-none" role="presentation">
              Nobody on Merlin matches {q.trim()}.
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
