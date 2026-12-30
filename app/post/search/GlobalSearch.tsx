"use client";

/**
 * The top bar's search box ("Search companies, seats and people"), in both looks. Typing never
 * moves the page: a list of matches opens under the box after a short pause (Companies, People
 * and Seats, a few of each), read from everything the member can see (searchModel.ts searchAll,
 * no ideal client, no saved view, no filter). Up and Down move through it, Enter opens the
 * highlighted match, or with none highlighted opens every match (the results page), and Escape
 * closes the list (a second Escape clears the box). A company's exact name or website that the
 * table doesn't name is looked up as Add does (app/ui/find.ts, the parent's lookup) and shown
 * on top. Lookups are limited, so typing a word never sends one: the parent asks on Enter or after a
 * longer pause on a whole name or a website. Pages and actions ("settings", "invite") list above
 * companies. Whenever no company the member can see has exactly the name or website typed, "Add it
 * to Merlin" is offered once the look-up by exact name has answered (owner, Dec 12 and 22, 2026): first and big when nothing matches, after the
 * matches when some do. A refused lookup says why. When the companies to search failed to load (`down`), the list says
 * "Search didn't load." with Try again and never offers Add, so an error never reads as "not on Merlin" (audit b4).
 */
import { step } from "../recorder";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Me } from "@/lib/tableTypes";
import { FIND_HINT } from "@/lib/tableFields";
import { CompanyLogo, IconPlus, IconSearch, IconX } from "../../ui/shared";
import { matchTier, type CoInfo, type Row } from "../model";
import { ownMatches, ownSub, type OwnName } from "./own";
import { addTarget, companyLabel, companySub, exactCompany, exactOwn, nameMatches, personLine, searchAll, seatLine } from "./searchModel";
import { notACompany, pageMatches, type PageLink } from "./pages";
import "./search.css";

/** The pause after the last letter before the list updates. */
export const SEARCH_DEBOUNCE_MS = 160;
/** Letters before the list opens. */
const MIN_CHARS = 2;
/** The longest text the box takes. */
export const SEARCH_MAX = 200;
const PER_GROUP = { companies: 5, people: 4, seats: 4 } as const;
const NO_OWN: OwnName[] = [];
const PLACEHOLDER = "Search companies, seats and people";

/** The companies to search failed to load (audit b4): said instead of "not found", with Try again. */
export const SEARCH_DOWN = "Search didn't load.";
/** The companies to search are still on their way: no "Add" until they land. */
export const SEARCH_WAITS = "Search is still loading.";

/** What the parent's exact lookup came to for this text (app/ui/find.ts Found). */
export type Lookup = { none?: boolean; error?: string; retry?: boolean };

type Item =
  | { kind: "page"; p: PageLink }
  | { kind: "company"; i: CoInfo; found?: boolean }
  | { kind: "own"; o: OwnName }
  | { kind: "person"; r: Row }
  | { kind: "seat"; r: Row }
  | { kind: "all" }
  | { kind: "add" }
  | { kind: "retry" }
  | { kind: "reload" };

export function GlobalSearch({
  value,
  onChange,
  infos,
  me,
  found,
  finding,
  holdAdd = false,
  lookup,
  onLookup,
  own = NO_OWN,
  onOwn,
  pages = [],
  onPage,
  onNeedFind,
  onOpen,
  onEnter,
  onClear,
  onAdd,
  inputRef,
  placeholder = PLACEHOLDER,
  className = "tp-search",
  autoFocus,
  after,
  onEscapeEmpty,
  down = null,
  waiting = false,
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
  /** That look-up may still find the company: no Add yet (app/ui/find.ts useAddHold). */
  holdAdd?: boolean;
  /** What the exact lookup for this text came to: a miss, or a refusal in the server's words. Nothing until one was asked. */
  lookup?: Lookup | null;
  /** Look the text up now (Look up, or Try again after a failure). */
  onLookup?: () => void;
  /** The companies the member typed themselves, in Money or on a case study (own.ts). */
  own?: readonly OwnName[];
  /** Open one that has no page on Merlin: where it was typed. */
  onOwn?: (o: OwnName) => void;
  /** The pages and actions this member has, for "settings", "invite" and the like. */
  pages?: PageLink[];
  /** Open a page or run an action (PageLink.key). */
  onPage?: (key: string) => void;
  /** Whether the parent should look the text up as an exact name (no company name on file matches it). */
  onNeedFind?: (need: boolean) => void;
  /** Open a company's record, at a seat or person when `key` names one. */
  onOpen: (companyId: string, key?: string) => void;
  /** Enter with nothing highlighted: every match, on the results page. */
  onEnter: (text: string) => void;
  /** The X, when it does more than empty the box. */
  onClear?: () => void;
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
  /** The companies to search failed to load: Try again loads them again. No Add while it is set. */
  down?: (() => void) | null;
  /** The companies to search are still loading: no Add yet. */
  waiting?: boolean;
}) {
  const ownRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? ownRef;
  const listId = useId();
  const [focused, setFocused] = useState(false);
  // Drawn again on another page with its words still in it (Enter opens the results): the list stays shut until they type.
  const [closed, setClosed] = useState(() => !!value.trim());
  const [active, setActive] = useState(-1);
  const [dq, setDq] = useState(value);
  useEffect(() => {
    const h = setTimeout(() => setDq(value), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(h);
  }, [value]);
  // Only typing opens the list (onChange). Enter pressed before the words settled must not have it open again over the results.
  useEffect(() => setActive(-1), [dq]);
  const text = dq.trim();
  const ready = text.length >= MIN_CHARS;
  const groups = useMemo(() => (ready ? searchAll(infos, text, me) : null), [ready, infos, text, me]);
  const pageHits = useMemo(() => (ready ? pageMatches(text, pages) : []), [ready, text, pages]);
  // A company's name (or a near miss of it) matches: nothing to look up. Matching only its industry or a title still looks up.
  const nameHit = !!groups && groups.companies.some((r) => nameMatches(r.i, text) || ![3, 5].includes(matchTier(r, text)));
  // A page or action word, a state or a number is never looked up as a company by itself.
  const noCompany = notACompany(text);
  // Before the paint, so the list never shows Add for a moment before the look-up is known to be needed.
  useLayoutEffect(() => onNeedFind?.(ready && !nameHit && !noCompany), [ready, nameHit, noCompany, onNeedFind]);
  const mine = useMemo(() => (ready ? ownMatches(own, text) : NO_OWN), [ready, own, text]);
  const seen = new Set(groups?.companies.map((r) => r.i.c.id));
  /** Theirs with a page: the page, under the name Merlin has. Theirs without one: where they typed it. */
  const mineOn = mine.flatMap((o) => infos.filter((i) => i.c.id === o.company && !i.c.hidden && !seen.has(i.c.id)));
  const mineOff = useMemo(() => mine.filter((o) => !infos.some((i) => i.c.id === o.company && !i.c.hidden)), [mine, infos]);
  const extra = [...found, ...mineOn.filter((i) => !found.some((f) => f.c.id === i.c.id))].filter((i) => !seen.has(i.c.id));
  // No company the member can see has exactly this name or website: "Add it to Merlin" is offered (owner,
  // Dec 12, 2026), first when nothing else matches. Merlin is made by its members, so a company new here is one tap.
  // It waits for the look-up by exact name (owner, Dec 22, 2026): a company already on Merlin is never offered as new.
  const exact = useMemo(() => (ready ? !!exactCompany([...found, ...infos], text) || exactOwn(own, text) : false), [ready, found, infos, own, text]);
  // Never "Add" while the companies to search failed to load or are still loading: an error is not "not on Merlin" (audit b4).
  const target = ready && !noCompany && !exact && !down && !waiting && !holdAdd ? addTarget(text) : null;
  /** The groups in the order of their best match (matchTier): a person's full name lists the person first. Ties keep Companies, People, Seats. */
  const order = useMemo(() => {
    if (!groups) return ["companies", "people", "seats"] as const;
    const best = (rows: Row[], extraFirst = false) => (extraFirst ? 0 : rows.length ? matchTier(rows[0], text) : 9);
    const g = [
      { k: "companies" as const, t: best(groups.companies, extra.length + mineOff.length > 0), n: 0 },
      { k: "people" as const, t: best(groups.people), n: 1 },
      { k: "seats" as const, t: best(groups.seats), n: 2 },
    ];
    return g.sort((a, b) => a.t - b.t || a.n - b.n).map((x) => x.k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, text, extra.length, mineOff.length]);
  const items: Item[] = useMemo(() => {
    if (!groups) return [];
    const by = {
      companies: [
        ...extra.map((i) => ({ kind: "company" as const, i, found: found.includes(i) })),
        ...mineOff.slice(0, PER_GROUP.companies).map((o) => ({ kind: "own" as const, o })),
        ...groups.companies.slice(0, Math.max(0, PER_GROUP.companies - extra.length - mineOff.length)).map((r) => ({ kind: "company" as const, i: r.i })),
      ],
      people: groups.people.slice(0, PER_GROUP.people).map((r) => ({ kind: "person" as const, r })),
      seats: groups.seats.slice(0, PER_GROUP.seats).map((r) => ({ kind: "seat" as const, r })),
    };
    const records: Item[] = order.flatMap((k) => by[k] as Item[]);
    // Nothing matches: Add comes first and big. Matches but none exact: they stay first, Add after them.
    const out: Item[] = [...(target && !records.length ? [{ kind: "add" as const }] : []), ...pageHits.map((p) => ({ kind: "page" as const, p })), ...records];
    if (target && records.length) out.push({ kind: "add" });
    if (!records.length && !finding && lookup?.retry && !down) out.push({ kind: "retry" });
    if (records.length) out.push({ kind: "all" });
    if (down) out.push({ kind: "reload" });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, order, pageHits, target?.company, finding, lookup?.retry, !!down, extra.map((i) => i.c.id).join(","), mineOff]);
  const total = groups ? groups.companies.length + extra.length + mineOff.length + groups.people.length + groups.seats.length : 0;
  const typed = value.trim().length;
  // How many a settled search found, as a band, never its words (app/post/recorder.ts).
  const band = total === 0 ? "none" : total < 10 ? "1to9" : "10plus";
  useEffect(() => {
    if (!ready || waiting) return;
    const h = setTimeout(() => step("search", { found: band }), 2_000);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, ready, !!waiting]);
  const open = focused && !closed && typed >= 1;
  /** One letter: the list asks for another instead of matching. */
  const tooShort = typed < MIN_CHARS || !ready;
  useEffect(() => {
    if (!open) setActive(-1);
  }, [open]);
  /** What the polite live region says once the list settles. */
  const spoken = !open
    ? ""
    : tooShort
      ? "Type 2 or more letters."
      : finding
        ? `Looking for a company named ${text}.`
        : down
          ? `${SEARCH_DOWN} Try again.`
        : total || pageHits.length
          ? `${total} ${total === 1 ? "match" : "matches"}${pageHits.length ? `, and ${pageHits.length} ${pageHits.length === 1 ? "page" : "pages"}` : ""}.`
          : lookup?.error
            ? lookup.error
            : target
              ? `No match. Add ${target.company} to Merlin.`
              : FIND_HINT;

  const pick = (it: Item) => {
    if (it.kind === "retry") {
      onLookup?.();
      return;
    }
    if (it.kind === "reload") {
      down?.();
      return;
    }
    setClosed(true);
    if (it.kind === "page") onPage?.(it.p.key);
    else if (it.kind === "company") onOpen(it.i.c.id);
    else if (it.kind === "own") onOwn?.(it.o);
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
      if (!value.trim() || value.trim().length < MIN_CHARS) return;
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
        data-stay={it.kind === "retry" || it.kind === "reload" ? "" : undefined}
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
            it.kind === "page"
              ? option(
                  it,
                  <span className="gs-t">
                    <span className="gs-n">{it.p.label}</span>
                    <span className="gs-s">{it.p.sub ?? "Page"}</span>
                  </span>,
                )
              : it.kind === "company"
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
              : it.kind === "own"
              ? option(
                  it,
                  <>
                    <CompanyLogo name={it.o.name} domain={it.o.site ?? null} seed={it.o.company} bySite />
                    <span className="gs-t">
                      <span className="gs-n">{it.o.name}</span>
                      <span className="gs-s">{ownSub(it.o)}</span>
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
  const listOf = { companies: items.filter((i) => i.kind === "company" || i.kind === "own"), people: items.filter((i) => i.kind === "person"), seats: items.filter((i) => i.kind === "seat") };
  const titleOf = { companies: "Companies", people: "People", seats: "Seats" } as const;
  const pgs = items.filter((i) => i.kind === "page");
  const lead = items[0]?.kind === "add" ? items[0] : null;
  const foot = items.filter((i) => i !== lead && (i.kind === "all" || i.kind === "add" || i.kind === "retry" || i.kind === "reload"));
  const short = (t: string) => (t.length > 40 ? `${t.slice(0, 40)}…` : t);
  const records = listOf.companies.length + listOf.people.length + listOf.seats.length;
  /** The line when no company, person or seat matches: nothing more than Add says, unless the text is no company at all. */
  const noneLine = (): ReactNode => {
    if (down) return null;
    if (finding) return <p>Looking for a company named &ldquo;{short(text)}&rdquo;&hellip;</p>;
    if (lookup?.error) return <p role="alert">{lookup.error}</p>;
    if (target) return null;
    if (waiting) return <p>{SEARCH_WAITS}</p>;
    return <p>{FIND_HINT}</p>;
  };
  /** "Add Workforce Software to Merlin": big, with a plus, and the website when the text gave one. */
  const addBody = (big: boolean) =>
    target ? (
      <span className={`gs-add${big ? " gs-add-big" : ""}`}>
        <span className="gs-add-plus" aria-hidden>
          <IconPlus size={big ? 20 : 16} />
        </span>
        <span className="gs-t">
          <span className="gs-n">Add {short(target.company)} to Merlin</span>
          {target.website ? <span className="gs-s">{target.website}</span> : null}
        </span>
      </span>
    ) : null;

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
          aria-label={placeholder}
          maxLength={SEARCH_MAX}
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
          <button type="button" className="tp-search-x" aria-label="Clear search" onMouseDown={(e) => e.preventDefault()} onClick={() => (onClear ? onClear() : onChange(""), ref.current?.focus())}>
            <IconX size={14} />
          </button>
        ) : (
          after
        )}
      </label>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {spoken}
      </div>
      {open && (
        <div className="gs-panel">
          <ul id={listId} role="listbox" aria-label="Search results" className="gs-list">
            {tooShort ? (
              <li role="presentation" className="gs-none">
                <p>Type 2 or more letters.</p>
              </li>
            ) : (
              <>
                {down && (
                  <li role="presentation" className="gs-none" data-search-down>
                    <p role="alert">{SEARCH_DOWN}</p>
                  </li>
                )}
                {lead && option(lead, addBody(true), "gs-lead")}
                {group("Pages", pgs)}
                {order.map((k) => group(titleOf[k], listOf[k]))}
                {!records && !(pgs.length && noCompany) && noneLine() && (
                  <li role="presentation" className="gs-none">
                    {noneLine()}
                  </li>
                )}
                {foot.map((it) =>
                  option(
                    it,
                    it.kind === "add" ? (
                      addBody(false)
                    ) : it.kind === "retry" || it.kind === "reload" ? (
                      <span className="gs-act">Try again</span>
                    ) : (
                      <span className="gs-act">
                        See all {total} {total === 1 ? "result" : "results"} for &ldquo;{short(text)}&rdquo; <kbd>Enter</kbd>
                      </span>
                    ),
                    "gs-foot",
                  ),
                )}
              </>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
