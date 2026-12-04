"use client";

/**
 * The top bar's search box ("Search companies, seats and people"), in both looks. Typing never
 * moves the page: a list of matches opens under the box after a short pause (Companies, People
 * and Seats, a few of each), read from everything the member can see (searchModel.ts searchAll,
 * no ideal client, no saved view, no filter). Up and Down move through it, Enter opens the
 * highlighted match, or with none highlighted opens every match (the results page), and Escape
 * closes the list (a second Escape clears the box). A company's exact name or website that the
 * table doesn't name is looked up as Add does (app/ui/find.ts, the parent's lookup) and shown
 * on top. With nothing found, it says so and offers to add the company.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Me } from "@/lib/tableTypes";
import { CompanyLogo, IconSearch, IconX } from "../../ui/shared";
import type { CoInfo, Row } from "../model";
import { companyLabel, companySub, nameMatches, personLine, searchAll, seatLine } from "./searchModel";
import "./search.css";

/** The pause after the last letter before the list updates. */
export const SEARCH_DEBOUNCE_MS = 160;
/** Letters before the list opens. */
const MIN_CHARS = 2;
const PER_GROUP = { companies: 5, people: 4, seats: 4 } as const;

type Item =
  | { kind: "company"; i: CoInfo; found?: boolean }
  | { kind: "person"; r: Row }
  | { kind: "seat"; r: Row }
  | { kind: "all" }
  | { kind: "add" };

export function GlobalSearch({
  value,
  onChange,
  infos,
  me,
  found,
  finding,
  onNeedFind,
  onOpen,
  onEnter,
  onAdd,
  inputRef,
  placeholder = "Search companies and people",
  className = "tp-search",
  autoFocus,
  after,
  onEscapeEmpty,
}: {
  value: string;
  onChange: (v: string) => void;
  /** Every company the member's table holds. */
  infos: CoInfo[];
  me: Me;
  /** Companies found by their exact name or website for this text (the parent's lookup). */
  found: CoInfo[];
  /** The exact-name lookup is under way for this text. */
  finding?: boolean;
  /** Whether the parent should look the text up as an exact name (no company name on file matches it). */
  onNeedFind?: (need: boolean) => void;
  /** Open a company's record, at a seat or person when `key` names one. */
  onOpen: (companyId: string, key?: string) => void;
  /** Enter with nothing highlighted: every match, on the results page. */
  onEnter: (text: string) => void;
  /** "Add this company" with nothing found. */
  onAdd: (text: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  /** Drawn at the end of the box when it is empty (the "/" hint). */
  after?: ReactNode;
  /** Escape in an empty box with the list closed (a phone closes its search). */
  onEscapeEmpty?: () => void;
}) {
  const ownRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? ownRef;
  const listId = useId();
  const [focused, setFocused] = useState(false);
  const [closed, setClosed] = useState(false);
  const [active, setActive] = useState(-1);
  const [dq, setDq] = useState(value);
  useEffect(() => {
    const h = setTimeout(() => setDq(value), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(h);
  }, [value]);
  useEffect(() => {
    setActive(-1);
    setClosed(false);
  }, [dq]);
  const text = dq.trim();
  const ready = text.length >= MIN_CHARS;
  const groups = useMemo(() => (ready ? searchAll(infos, text, me) : null), [ready, infos, text, me]);
  const nameHit = !!groups && groups.companies.some((r) => nameMatches(r.i, text));
  useEffect(() => onNeedFind?.(ready && !nameHit), [ready, nameHit, onNeedFind]);
  const extra = found.filter((i) => !groups?.companies.some((r) => r.i.c.id === i.c.id));
  const items: Item[] = useMemo(() => {
    if (!groups) return [];
    const out: Item[] = [
      ...extra.map((i) => ({ kind: "company" as const, i, found: true })),
      ...groups.companies.slice(0, Math.max(0, PER_GROUP.companies - extra.length)).map((r) => ({ kind: "company" as const, i: r.i })),
      ...groups.people.slice(0, PER_GROUP.people).map((r) => ({ kind: "person" as const, r })),
      ...groups.seats.slice(0, PER_GROUP.seats).map((r) => ({ kind: "seat" as const, r })),
    ];
    out.push(out.length ? { kind: "all" } : { kind: "add" });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, extra.map((i) => i.c.id).join(",")]);
  const total = groups ? groups.companies.length + extra.length + groups.people.length + groups.seats.length : 0;
  const open = focused && !closed && ready && value.trim().length >= MIN_CHARS;

  const pick = (it: Item) => {
    setClosed(true);
    if (it.kind === "company") onOpen(it.i.c.id);
    else if (it.kind === "person" || it.kind === "seat") onOpen(it.r.i.c.id, it.r.key);
    else if (it.kind === "add") onAdd(value.trim());
    else onEnter(value.trim());
    if (it.kind !== "all") ref.current?.blur();
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // The page's own shortcuts never see a key typed here (TradingPost's keyboard handler skips fields too).
    e.stopPropagation();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!items.length) return;
      e.preventDefault();
      setClosed(false);
      const d = e.key === "ArrowDown" ? 1 : -1;
      // -1 is the box itself: Down from the last match, or Up from the first, comes back to it.
      setActive((a) => {
        const next = a + d;
        return next >= items.length ? -1 : next < -1 ? items.length - 1 : next;
      });
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (open && active >= 0 && items[active]) return pick(items[active]);
      if (!value.trim()) return;
      setClosed(true);
      onEnter(value.trim());
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      if (open) return setClosed(true);
      if (value) return onChange("");
      ref.current?.blur();
      onEscapeEmpty?.();
    }
  };
  const optId = (n: number) => `${listId}-o${n}`;
  let n = -1;
  const option = (it: Item, body: ReactNode, cls = "") => {
    n++;
    const k = n;
    return (
      <li
        key={k}
        id={optId(k)}
        role="option"
        aria-selected={active === k}
        className={`gs-opt${active === k ? " on" : ""}${cls ? ` ${cls}` : ""}`}
        onMouseDown={(e) => e.preventDefault()}
        onMouseEnter={() => setActive(k)}
        onClick={() => pick(it)}
      >
        {body}
      </li>
    );
  };
  const group = (title: string, list: Item[]) =>
    list.length ? (
      <li role="presentation" className="gs-group" key={title}>
        <div className="gs-gh" aria-hidden="true">
          {title}
        </div>
        <ul role="group" aria-label={title}>
          {list.map((it) =>
            it.kind === "company"
              ? option(
                  it,
                  <>
                    <CompanyLogo name={it.i.c.hidden ? "" : it.i.c.name} domain={it.i.c.hidden ? null : (it.i.c.iconDomain ?? it.i.domain)} hidden={!!it.i.c.hidden} seed={it.i.c.id} />
                    <span className="gs-t">
                      <span className="gs-n">{companyLabel(it.i)}</span>
                      <span className="gs-s">{it.found ? "Found by its exact name" : companySub(it.i)}</span>
                    </span>
                  </>,
                )
              : it.kind === "person" || it.kind === "seat"
                ? (() => {
                    const l = it.kind === "person" ? personLine(it.r) : seatLine(it.r);
                    return option(
                      it,
                      <span className="gs-t">
                        <span className="gs-n">{l.title}</span>
                        {l.sub && <span className="gs-s">{l.sub}</span>}
                      </span>,
                    );
                  })()
                : null,
          )}
        </ul>
      </li>
    ) : null;
  const cos = items.filter((i) => i.kind === "company");
  const ppl = items.filter((i) => i.kind === "person");
  const sts = items.filter((i) => i.kind === "seat");
  const tail = items[items.length - 1];

  return (
    <div className={`gs${open ? " gs-open" : ""}`}>
      <label className={className}>
        <IconSearch size={16} />
        <input
          ref={ref}
          className="tp-bare"
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? optId(active) : undefined}
          placeholder={placeholder}
          aria-label="Search companies, seats and people"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => {
            setClosed(false);
            onChange(e.target.value);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={onKey}
        />
        {value ? (
          <button type="button" className="tp-search-x" aria-label="Clear search" onMouseDown={(e) => e.preventDefault()} onClick={() => (onChange(""), ref.current?.focus())}>
            <IconX size={14} />
          </button>
        ) : (
          after
        )}
      </label>
      {open && (
        <div className="gs-panel">
          <ul id={listId} role="listbox" aria-label="Search results" className="gs-list">
            {group("Companies", cos)}
            {group("People", ppl)}
            {group("Seats", sts)}
            {tail?.kind === "add" && (
              <li role="presentation" className="gs-none">
                {finding ? (
                  <p>Looking for a company named &ldquo;{text}&rdquo;&hellip;</p>
                ) : (
                  <p>
                    <strong>&ldquo;{text}&rdquo; isn&rsquo;t on Merlin yet.</strong> Add it and earn credits for what you know.
                  </p>
                )}
              </li>
            )}
            {tail &&
              option(
                tail,
                tail.kind === "add" ? (
                  <span className="gs-act">Add {text.trim().length > 40 ? `${text.trim().slice(0, 40)}…` : text.trim()}</span>
                ) : (
                  <span className="gs-act">
                    See all {total} {total === 1 ? "result" : "results"} for &ldquo;{text}&rdquo; <kbd>Enter</kbd>
                  </span>
                ),
                "gs-foot",
              )}
          </ul>
        </div>
      )}
    </div>
  );
}
