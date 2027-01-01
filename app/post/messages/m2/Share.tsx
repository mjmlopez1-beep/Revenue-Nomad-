"use client";

/** Share a company: over the typing box, the companies the member can name. One tap on Share sends its card, and what is in the box stays. */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { SharedCo } from "@/lib/tableTypes";
import { val } from "../../../ui/shared";
import type { CoInfo } from "../../model";
import { usePipeline } from "../../pipelineStore";
import { useApp } from "../../shell/pages";
import { useLayer } from "../../ui";
import { Ic } from "../../ui3/icons";
import { useRecords } from "../../ui3/recordStore";
import { CoLogo, factWords, whyWords } from "./parts2";

export const asShared = (i: CoInfo): SharedCo => ({ id: i.c.id, name: i.c.name, industry: val(i.c.cells.industry) ?? null, size: val(i.c.cells.employees) ?? null });
/** Companies the member can name whose name or website has these words, names that start with them first. */
export function findNamed(infos: readonly CoInfo[], q: string, max: number): CoInfo[] {
  const t = q.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
  if (!t) return [];
  const rank = (i: CoInfo) => {
    const n = i.c.name.toLowerCase();
    return n.startsWith(t) ? 0 : ` ${n}`.includes(` ${t}`) ? 1 : (i.domain ?? "").toLowerCase().startsWith(t) ? 2 : -1;
  };
  return infos
    .filter((i) => !i.c.hidden)
    .map((i) => [rank(i), i] as const)
    .filter(([r]) => r >= 0)
    .sort((a, b) => a[0] - b[0] || a[1].c.name.localeCompare(b[1].c.name))
    .slice(0, max)
    .map(([, i]) => i);
}

const MOST = 5;
export function Share({ onShare, onClose }: { onShare: (co: SharedCo) => void; onClose: () => void }) {
  const app = useApp();
  const { view: pipe } = usePipeline();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  useLayer(box, { onEscape: onClose, tab: "close" });
  useEffect(() => {
    const out = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !(e.target as Element).closest?.("[data-share-co]") && onClose();
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [onClose]);
  const rows = useMemo(() => {
    if (q.trim()) return findNamed(app.infos, q, MOST);
    // Before a word is typed: the companies in the member's pipeline.
    const ids = (pipe?.entries ?? []).filter((e) => e.stage !== "lost").map((e) => e.company);
    return [...new Set(ids)]
      .map((x) => app.byId.get(x))
      .filter((i): i is CoInfo => !!i && !i.c.hidden)
      .slice(0, MOST);
  }, [q, app.infos, app.byId, pipe?.entries]);
  const recs = useRecords(useMemo(() => rows.map((i) => i.c.id), [rows]));
  const cur = Math.min(at, Math.max(0, rows.length - 1));
  const pick = (i: CoInfo) => (onShare(asShared(i)), onClose());
  const line = (i: CoInfo) => {
    const r = recs.get(i.c.id)?.reason;
    return r ? whyWords(r.line, i.c.name) : factWords(asShared(i));
  };
  return (
    <div ref={box} className="m2-pop" role="dialog" aria-label="Share a company">
      <label className="m2-pop-f">
        <Ic n="search" size={18} />
        <input
          autoFocus
          role="combobox"
          aria-expanded={rows.length > 0}
          aria-controls={`${id}-l`}
          aria-activedescendant={rows.length ? `${id}-${cur}` : undefined}
          aria-label="Company name or website"
          placeholder="Company name or website"
          value={q}
          onChange={(e) => (setQ(e.target.value), setAt(0))}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (rows.length) setAt((cur + (e.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (rows[cur]) pick(rows[cur]!);
            }
          }}
        />
      </label>
      <ul role="listbox" id={`${id}-l`} aria-label="Companies">
        {rows.map((i, k) => (
          <li key={i.c.id} role="option" id={`${id}-${k}`} aria-selected={k === cur} onPointerMove={() => k !== cur && setAt(k)} onClick={() => pick(i)}>
            <CoLogo id={i.c.id} name={i.c.name} s={36} />
            <span>
              <b>{i.c.name}</b>
              {line(i) && <small>{line(i)}</small>}
            </span>
            <span className="m2-btn sm" aria-hidden>
              Share
            </span>
          </li>
        ))}
      </ul>
      {!rows.length && q.trim() && <p className="m2-pop-n">No open company matches {q.trim()}.</p>}
    </div>
  );
}
