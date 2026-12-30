"use client";

/** The conversations in the new Messages (RN_MSG2): pods, then people, then the ones that are over. And finding one. */
import { memo, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { ConversationRec, FoundMessage } from "@/lib/tableTypes";
import { FIND_FROM } from "@/lib/talk2";
import { WorkflowDrafts } from "../../alerts/Workflows";
import { Outbox } from "../../send/Send";
import { openPod, useApp } from "../../shell/pages";
import { menuKeys, useLayer } from "../../ui";
import { Ic } from "../../ui3/icons";
import { findSaid, type Spot } from "../data";
import { shortWhen } from "../lines";
import { useModKey, type Person } from "../List";
import { FILTERS, filterCounts, hasLeft, isClosed, kindsShown, matchCountLine, matches, noneHead, type FilterKey, type ThreadCtx } from "../model";
import type { Note } from "../outbox";
import { ConvPic, CoLogo, Face, factWords, lastSaid } from "./parts2";
import { asShared, findNamed } from "./Share";

/** Messages shown at first in Find. */
const SAID_FIRST = 5;
const isPast = (c: ConversationRec) => !c.pod && (isClosed(c) || hasLeft(c));

export function List2({
  all, shown, on, filter, setFilter, tctx, drafts, notes, phone, onOpen, onHover, onFind, onNew, showAll,
}: {
  all: ConversationRec[];
  shown: ConversationRec[];
  on: string | null;
  filter: FilterKey;
  setFilter: (f: FilterKey) => void;
  tctx: ThreadCtx;
  drafts: Record<string, { text: string }>;
  notes: Note[];
  phone: boolean;
  onOpen: (id: string) => void;
  onHover?: (id: string) => void;
  onFind: () => void;
  onNew: () => void;
  showAll: () => void;
}) {
  const app = useApp();
  const mod = useModKey();
  const label = FILTERS.find((f) => f.key === filter)?.label ?? "All";
  const lastNote = useMemo(() => new Map(notes.map((n) => [n.conv, n])), [notes]);
  const pods = shown.filter((c) => c.pod);
  const people = shown.filter((c) => !c.pod && !isPast(c));
  const past = shown.filter(isPast);
  // Open while the one on the screen is in it, or while a filter is what left them here.
  const [pastOpen, setPastOpen] = useState(false);
  const openPast = pastOpen || filter !== "all" || past.some((c) => c.id === on);
  const row = (c: ConversationRec) => <Row key={c.id} c={c} on={c.id === on} phone={phone} draft={c.id === on ? undefined : drafts[c.id]?.text} note={lastNote.get(c.id)} onOpen={onOpen} onHover={onHover} />;
  return (
    <section className="m2-list" aria-label="Conversations">
      <header className="m2-list-h">
        <h1 tabIndex={-1}>Messages</h1>
        <button type="button" className="m2-btn" data-new-message onClick={onNew}>
          New message
        </button>
      </header>
      <div className="m2-find">
        <button type="button" onClick={onFind}>
          <Ic n="search" size={17} />
          <span>Find</span>
          {!phone && <kbd>{mod === "⌘" ? "⌘K" : `${mod} K`}</kbd>}
        </button>
        <Filter filter={filter} set={setFilter} all={all} tctx={tctx} />
      </div>
      <div className="m2-rows">
        {/* Approve and send (lib/send, RN_SEND) and notes a workflow drafted (lib/workflows): nothing while they are off. */}
        <Outbox />
        <WorkflowDrafts openCompany={(id) => app.openCompany(id)} />
        {(pods.length > 0 || filter === "all") && (
          <>
            <div className="m2-secn">
              <h2>Pods</h2>
              <button type="button" aria-label="Start a pod" title="Start a pod" onClick={() => openPod(app.openPage, "", "start")}>
                <Ic n="plus" size={16} />
              </button>
            </div>
            <ul>{pods.map(row)}</ul>
          </>
        )}
        {people.length > 0 && (
          <>
            <div className="m2-secn">
              <h2>People</h2>
            </div>
            <ul>{people.map(row)}</ul>
          </>
        )}
        {past.length > 0 && (
          <>
            <button type="button" className="m2-secn past" aria-expanded={openPast} onClick={() => setPastOpen(!openPast)}>
              <span>
                Past conversations <Ic n="right" size={14} />
              </span>
              <span className="num">{past.length}</span>
            </button>
            {openPast && <ul>{past.map(row)}</ul>}
          </>
        )}
        {!shown.length && filter !== "all" && (
          <div className="ms2-none" data-empty="filtered">
            <strong>{noneHead(label, filter, "")}</strong>
            <button type="button" className="m2-btn soft" onClick={showAll}>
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

const Row = memo(function Row({ c, on, draft, note, phone, onOpen, onHover }: { c: ConversationRec; on: boolean; draft?: string; note?: Note; phone: boolean; onOpen: (id: string) => void; onHover?: (id: string) => void }) {
  const failed = note?.state === "failed";
  const last = note ? (note.share ? `You shared ${note.share.name}.` : `You: ${note.text}`) : draft?.trim() ? `Draft: ${draft.trim()}` : lastSaid(c);
  const badge = failed ? <span className="m2-bad">Not sent</span> : c.unread > 0 && !on ? <span className="m2-n num" aria-label={`${c.unread} new`}>{c.unread > 99 ? "99+" : c.unread}</span> : null;
  const quiet = c.pod && !c.messages.length && !note;
  return (
    <li>
      <button type="button" className={`m2-row${c.unread && !on ? " un" : ""}`} data-conv={c.id} aria-current={on ? "true" : undefined} onClick={() => onOpen(c.id)} onPointerEnter={onHover && (() => onHover(c.id))} onFocus={onHover && (() => onHover(c.id))}>
        <ConvPic c={c} s={phone ? 44 : 36} />
        <b>{c.with.name}</b>
        {quiet ? <span /> : <time dateTime={c.updatedAt}>{shortWhen(note?.at ?? c.updatedAt)}</time>}
        <p className={badge ? "" : "wide"}>{last}</p>
        {badge}
      </button>
    </li>
  );
});

/** All, Unread and every kind the member has, behind one button. */
function Filter({ filter, set, all, tctx }: { filter: FilterKey; set: (f: FilterKey) => void; all: ConversationRec[]; tctx: ThreadCtx }) {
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
  const now = FILTERS.find((f) => f.key === filter)!;
  return (
    <span className="m2-filter">
      <button ref={btn} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={filter === "all" ? "Filter" : `Filter: ${now.label}`} title={filter === "all" ? "Filter" : now.label} data-on={filter === "all" ? undefined : ""} onClick={() => setOpen((x) => !x)}>
        <Ic n="filter" size={18} />
      </button>
      {open && counts && (
        <div ref={box} className="m2-menu" role="menu" aria-label="Show" onKeyDown={menuKeys}>
          {[...FILTERS.slice(0, 2), ...kindsShown(counts, filter)].map((f) => (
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

/** The part of a name that was typed. */
function Mark({ t, q }: { t: string; q: string }) {
  const at = q ? t.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (at < 0) return <>{t}</>;
  return (
    <>
      {t.slice(0, at)}
      <mark>{t.slice(at, at + q.length)}</mark>
      {t.slice(at + q.length)}
    </>
  );
}

/** Find (Cmd or Ctrl and K): conversations, people on Merlin and companies by name. `write`: who to write to, so no companies. */
export function Find2({ all, tctx, people, write, onOpen, onPerson, onClose }: { all: ConversationRec[]; tctx: ThreadCtx; people: Person[] | null; write: boolean; onOpen: (id: string, at?: Spot) => void; onPerson: (id: string) => void; onClose: () => void }) {
  const app = useApp();
  const { phone } = app;
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  useLayer(box, { onEscape: onClose, tab: "trap" });
  const t = q.trim();
  // What was said with these words in it: asked for once the member stops typing.
  const [said, setSaid] = useState<{ q: string; rows: FoundMessage[] }>({ q: "", rows: [] });
  const [more, setMore] = useState("");
  const ask = !write && [...t].length >= FIND_FROM;
  useEffect(() => {
    if (!ask) return;
    let live = true;
    const go = setTimeout(() => void findSaid(t).then((rows) => live && setSaid({ q: t, rows: rows ?? [] })), 250);
    return () => {
      live = false;
      clearTimeout(go);
    };
  }, [t, ask]);
  const sets = useMemo(() => {
    const low = t.toLowerCase();
    const cs = all.filter((c) => matches(t, c, tctx.leads.get(c.id))).slice(0, 5);
    const had = new Set(all.map((c) => c.with.id).filter(Boolean));
    const hit = (p: Person) => low.split(/\s+/).every((w) => ` ${p.name} ${p.title}`.toLowerCase().includes(` ${w}`));
    const ps = (people ?? []).filter((p) => !had.has(p.id) && (!t || hit(p))).slice(0, t ? 6 : write ? 5 : 0);
    const cos = write ? [] : findNamed(app.infos, t, 4);
    type R = { key: string; pic: ReactNode; name: string; sub: string; tag?: string; mark?: true; /** Find stays open. */ stay?: true; go: () => void };
    const conv = cs.map((c): R => ({ key: c.id, pic: <ConvPic c={c} s={36} />, name: c.with.name, sub: c.pod ? `${c.pod.people?.length ?? c.pod.members.length + 1} ${(c.pod.people?.length ?? 2) === 1 ? "person" : "people"}` : c.with.title || (people ?? []).find((p) => p.id === c.with.id)?.title || "", go: () => onOpen(c.id) }));
    const ppl = ps.map((p): R => ({ key: p.id, pic: <Face p={p} s={36} />, name: p.name, sub: p.title, tag: "New message", go: () => onPerson(p.id) }));
    const co = cos.map((i): R => ({ key: i.c.id, pic: <CoLogo id={i.c.id} name={i.c.name} s={36} />, name: i.c.name, sub: factWords(asShared(i)), go: () => app.openCompany(i.c.id) }));
    const me = { id: app.me.id, name: app.me.name, pic: app.me.picture };
    // Those of the words typed so far stay while the next ones are looked for.
    const msgs = (ask ? said.rows : []).filter((m) => m.text.toLowerCase().includes(t.replace(/\s+/g, " ").toLowerCase())).map((m): R => {
      const c = all.find((x) => x.id === m.conv);
      return { key: `${m.conv}:${m.id}`, pic: <Face p={m.mate ? { id: m.mate, name: m.who, pic: m.pic } : me} s={36} />, name: m.pod ? `${m.who} in ${m.pod}` : m.mate ? m.who : `You to ${c?.with.name ?? "them"}`, sub: m.text, tag: shortWhen(m.at), mark: true, go: () => onOpen(m.conv, { id: m.id, ...(m.re ? { re: m.re } : {}) }) };
    });
    return [
      { name: "Conversations", rows: conv },
      // A few of them, so what else was found is in sight; the rest on a tap.
      { name: "Messages", rows: more === t || msgs.length <= SAID_FIRST + 1 ? msgs : [...msgs.slice(0, SAID_FIRST), { key: "said-all", pic: <span className="m2-pic m2-qs-all"><Ic n="search" size={18} /></span>, name: `See all ${msgs.length}`, sub: "", mark: true, stay: true, go: () => setMore(t) } satisfies R as R] },
      { name: "People", rows: ppl },
      { name: "Companies", rows: co },
    ].filter((s) => s.rows.length);
  }, [t, all, people, tctx, write, app, onOpen, onPerson, ask, said, more]);
  const rows = sets.flatMap((s) => s.rows);
  const cur = Math.min(at, Math.max(0, rows.length - 1));
  const pick = (r?: (typeof rows)[number]) => {
    if (!r) return;
    if (!r.stay) onClose();
    r.go();
  };
  // In braces: a newer browser answers scrollIntoView with a promise, and an effect may not return one.
  useEffect(() => {
    box.current?.querySelector("[aria-selected='true']")?.scrollIntoView({ block: "nearest" });
  }, [cur]);
  let n = -1;
  return (
    <div className="ms2-scrim m2-scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="m2-qs" role="dialog" aria-modal="true" aria-label={write ? "New message" : "Find"}>
        <label className="m2-qs-i">
          <Ic n="search" size={21} />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-l`}
            aria-activedescendant={rows.length ? `${id}-${cur}` : undefined}
            aria-label={write ? "Who do you want to write to?" : "A person, a message or a company"}
            placeholder={write ? "Who do you want to write to?" : "A person, a message or a company"}
            value={q}
            onChange={(e) => (setQ(e.target.value), setAt(0))}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                return onClose();
              }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (rows.length) setAt((cur + (e.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length);
              } else if (e.key === "Enter") {
                e.preventDefault();
                pick(rows[cur]);
              }
            }}
          />
          <button type="button" aria-label="Close" onClick={onClose}>
            {phone ? <Ic n="x" size={18} /> : "Esc"}
          </button>
        </label>
        <div role="listbox" id={`${id}-l`} aria-label="Results" className="m2-qs-l">
          {sets.map((s) => (
            <div key={s.name} role="group" aria-label={s.name}>
              <h2 aria-hidden>{s.name}</h2>
              {s.rows.map((r) => {
                const k = ++n;
                return (
                  <div key={r.key} role="option" id={`${id}-${k}`} aria-selected={k === cur} onPointerMove={() => k !== cur && setAt(k)} onClick={() => pick(r)}>
                    {r.pic}
                    <span>
                      <b>
                        {r.mark ? r.name : <Mark t={r.name} q={t} />}
                      </b>
                      {r.sub && <small>{r.mark ? <Mark t={r.sub} q={t.replace(/\s+/g, " ")} /> : r.sub}</small>}
                    </span>
                    {r.tag && <em>{r.tag}</em>}
                  </div>
                );
              })}
            </div>
          ))}
          {!rows.length && t && (write || (people && (!ask || said.q === t))) && <p>{write ? "Nobody on Merlin" : "Nothing"} matches {t}.</p>}
        </div>
      </div>
    </div>
  );
}
