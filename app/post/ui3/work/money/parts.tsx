"use client";

/**
 * What every Money screen is made of: a client's logo, the color tab, a card, the two-tap answers, a box for dollars, a day
 * and a month, the back link, and the sheet from the bottom. Styles are money.css, all under .mo.
 *
 * A day is picked with the device's own calendar: the box shows "March 31, 2027" and the real date field lies over it, so a
 * phone opens its wheel, a computer its calendar, and a keyboard types it.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import { centsOf, forMonths } from "@/lib/moneyTyped";
import type { Face } from "@/lib/moneyTypes";
import { BUTTON } from "@/lib/moneyWords";
import { typedCaret, typedDollars } from "@/lib/pipeToday";
import { CompanyField, type CompanyValue } from "../../../../ui/CompanyField";
import { useAppMaybe } from "../../../shell/pages";
import { CoTile } from "../CoTile";
import { useDialog } from "../parts";
import { SiteAsk } from "../../../../ui/SiteAsk";
import { left, useMo } from "./nav";
import { MONTHS } from "./Months";

/** A client's own logo (the company on Merlin, or its website), else one white letter on the client's own color. */
export function Logo({ f, s = 42 }: { f: Face; s?: number }) {
  const app = useAppMaybe();
  const i = f.company ? app?.byId.get(f.company) : null;
  return <CoTile i={i && !i.c.hidden ? i : null} id={f.company} name={f.name} site={f.site} s={s} bySite={!f.company} />;
}

/** The way to a company's own page, for its name and its logo. Null where there is none to open: the name is plain text then. */
export function useCo(): (f: Face) => (() => void) | null {
  const app = useAppMaybe();
  return (f) => (app && f.company && app.byId.has(f.company) ? () => ((left.at = placeNow()), app.openCompany(f.company!)) : null);
}
/** A client's logo and name in a list. A tap goes to the company's page. */
export function CoName({ f, s = 28, cls = "bi-who", children }: { f: Face; s?: number; cls?: string; children?: ReactNode }) {
  const go = useCo()(f);
  const body = (
    <>
      <Logo f={f} s={s} />
      <span>
        {f.name}
        {children}
      </span>
    </>
  );
  return go ? (
    <button type="button" className={cls} data-co={f.company} title={`Open ${f.name}`} onClick={go}>
      {body}
    </button>
  ) : (
    <span className={cls}>{body}</span>
  );
}
/** Named here just now with no website, and not skipped: their website is asked for, once. */
export const fresh = new Set<string>();
/** "Their website", for a client just added by name. It can be left empty. */
export function FreshSite({ f, client }: { f: Face; client: string | undefined }) {
  const { act } = useMo();
  const [, again] = useState(0);
  const name = f.name.toLowerCase();
  if (f.site || !client || !fresh.has(name)) return null;
  const seen = () => (fresh.delete(name), again((n) => n + 1));
  return <SiteAsk name={f.name} onSkip={seen} onSave={(site) => act({ op: "rename", client, site }).then((a) => (a.ok ? seen() : undefined))} />;
}

/** A logo that opens what it stands for. `label`: said, where no name beside it opens the same. */
export const LogoGo = ({ f, s, go, label }: { f: Face; s?: number; go: () => void; label?: string }) => (
  <button type="button" className="mo-logo" aria-label={label ?? `Open ${f.name}`} {...(label ? {} : { tabIndex: -1, "aria-hidden": true })} onClick={go}>
    <Logo f={f} s={s} />
  </button>
);

/**
 * One client: a name or a website, in any form, with suggestions as it is typed. What was typed is settled a moment after the
 * box is left (which company it is may still be on its way), and a tap on the lime button is sooner than that: the tap waits
 * for the name, and then goes on by itself. So a name on the screen is never said to be missing, and never left behind.
 */
export function ClientField({ value, onChange, label, placeholder = "Client's name or website", autoFocus }: { value: CompanyValue | null; onChange: (v: CompanyValue | null) => void; label: string; placeholder?: string; autoFocus?: boolean }) {
  const app = useAppMaybe();
  const known = (app?.infos ?? []).filter((i) => !i.c.hidden && i.c.name).map((i) => ({ name: i.c.name, domain: i.domain }));
  const typed = useRef("");
  const tapped = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const hold = (e: MouseEvent) => {
      const b = (e.target as Element | null)?.closest?.<HTMLElement>(".mo .mo-b.go");
      // One letter is no name yet: the button says what it needs.
      if (!b || typed.current.trim().length < 2) return;
      e.preventDefault();
      e.stopPropagation();
      tapped.current = b;
    };
    document.addEventListener("click", hold, true);
    return () => document.removeEventListener("click", hold, true);
  }, []);
  return (
    <div className="mo-find">
      <CompanyField
        value={value}
        known={known}
        label={label}
        placeholder={placeholder}
        autoFocus={autoFocus}
        // Typed on after the tap: it is taken back. (The field runs this as an effect, so it answers nothing.)
        onDraft={(t) => {
          typed.current = t;
          if (t) tapped.current = null;
        }}
        onChange={(v) => {
          const b = tapped.current;
          tapped.current = null;
          if (v) typed.current = "";
          onChange(v);
          if (v && b) setTimeout(() => b.isConnected && b.click(), 30);
        }}
      />
    </div>
  );
}

/** The color tab. `hot`: brown, for something due soon. `quiet`: gray. */
export const Lab = ({ hot, quiet, children }: { hot?: boolean; quiet?: boolean; children: ReactNode }) => <span className={`mo-lab${hot ? " hot" : quiet ? " quiet" : ""}`}>{children}</span>;

/** A button in one of the page's two looks: lime for the main one, soft for the rest. `full`: across the page, a little taller. */
export function B({ go, full, className, type = "button", ...a }: { go?: boolean; full?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={`mo-b${go ? " go" : ""}${full ? " full" : ""}${className ? ` ${className}` : ""}`} {...a} />;
}

export const Back = ({ to, onClick }: { to: string; onClick: () => void }) => (
  <button type="button" className="mo-back" onClick={onClick}>
    <span aria-hidden="true">‹</span> {to}
  </button>
);

export const Card = ({ children, className, label, style }: { children: ReactNode; className?: string; label?: string; style?: CSSProperties }) => (
  <section className={`mo-card${className ? ` ${className}` : ""}`} aria-label={label} style={style}>
    {children}
  </section>
);

/** One fact on a card: its name, its value, and a page number or a button at the right. `words`: the line of the file it was read from. */
export function Fact({ label, value, end, words }: { label: string; value: ReactNode; end?: ReactNode; words?: string }) {
  return (
    <div className="mo-fact">
      <small>{label}</small>
      <b>{value}</b>
      {end}
      {words && <q>{words}</q>}
    </div>
  );
}
/** "Last day to opt out" at the left, "March 1" at the right. */
export const Pair = ({ label, value, good, tone }: { label: ReactNode; value: ReactNode; good?: boolean; tone?: "c" | "r" | "p" }) => (
  <div className="mo-pair">
    <span>
      {tone && <i className={`mo-dot ${tone}`} aria-hidden="true" />}
      {label}
    </span>
    <b className={good ? "good" : undefined}>{value}</b>
  </div>
);

export interface Choice<K> {
  k: K;
  label: ReactNode;
}
/** One question and its answers, as big buttons. Nothing is on until it is tapped, unless `on` says so. */
export function Choices<K extends string | number | null>({ q, label, items, on, set, cols, small }: { q?: string; /** What is asked, when the headline right above says it. */ label?: string; items: Choice<K>[]; on: K | undefined; set: (k: K) => void; /** "long": side by side only where the words fit on one line. */ cols?: 1 | 2 | 3 | 4 | 5 | "long"; small?: boolean }) {
  const id = useId();
  return (
    <div className="mo-ask" role="group" aria-labelledby={q ? id : undefined} aria-label={q ? undefined : label}>
      {q && (
        <p className={`mo-q${small ? " sm" : ""}`} id={id}>
          {q}
        </p>
      )}
      <div className={`mo-ch mo-c${cols ?? (items.length === 2 ? 2 : 3)}`}>
        {items.map((x) => (
          <button key={String(x.k)} type="button" data-k={String(x.k)} aria-pressed={on === x.k} onClick={() => set(x.k)}>
            {x.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "Replaces $4,000 a month": what a new agreement does to all a client on the list pays by the month now. Null: there is none it could take the place of. */
export const replacesOf = (x: { replaces?: { words: string } | null } | null | undefined): string | null => x?.replaces?.words ?? null;
/** A new agreement with a client on the list takes the place of what they pay now, from its first month on. Or it is work on top of it. */
export const Instead = ({ words, extra, set }: { words: string; extra: boolean; set: (extra: boolean) => void }) => (
  <Choices
    label="Replace or add"
    cols="long"
    items={[
      { k: "no", label: words },
      { k: "yes", label: BUTTON.extra },
    ]}
    on={extra ? "yes" : "no"}
    set={(k) => set(k === "yes")}
  />
);

/** What was typed, as dollars, read by the code that keeps it: "8.5k" is 8500, and "$120,000 a year" is 10000 a month (`months`: how many the box asks for). Null when it can't be read. */
export function dollars(t: string, months = 1): number | null {
  const r = centsOf(t);
  const cents = typeof r === "string" ? null : r.per ? forMonths(r, months) : r.cents;
  return cents === null ? null : cents / 100;
}
/** Only a number, with its sign, commas and k or m: nothing was said about it that would be lost. */
const BARE = /^[\s$]*[\d.,]+\s*(?:k|mm?)?\s*$/i;
export const asDollars = (n: number | null | undefined): string => (n == null ? "" : `$${n.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })}`);

/** Dollars, with their sign and commas as they are typed ("8500" reads "$8,500") and the caret where it was. Leaving the box writes "9.5k" out: "$9,500". Words stay as typed: "$120,000 a year". */
export function Dollars({ q, value, onChange, placeholder = "$8,500", big, autoFocus, error, label }: { q?: string; value: string; onChange: (t: string) => void; placeholder?: string; big?: boolean; autoFocus?: boolean; error?: string | null; label?: string }) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const place = () => {
    const at = caret.current;
    caret.current = null;
    if (at !== null && document.activeElement === ref.current) ref.current?.setSelectionRange(at, at);
  };
  useLayoutEffect(place);
  return (
    <div className="mo-ask">
      {q && (
        <label className="mo-q" htmlFor={id}>
          {q}
        </label>
      )}
      <input
        ref={ref}
        id={id}
        className={`mo-in${big ? " big" : ""}`}
        aria-label={q ? undefined : label}
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        // eslint-disable-next-line jsx-a11y/no-autofocus -- the one box on the screen
        autoFocus={autoFocus}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? `${id}-e` : undefined}
        maxLength={40}
        onChange={(e) => {
          const raw = e.target.value;
          // What it said before goes with it: its own commas move with the digits, so one more 0 after "$9,000" is "$90,000".
          const typed = typedDollars(raw, value.replace(/^\$/, ""));
          const next = typed ? `$${typed}` : "";
          caret.current = typedCaret(next, raw, e.target.selectionStart ?? raw.length);
          // Only a comma or the sign was typed or taken: nothing is drawn again, and the caret still has its place.
          if (next === value) queueMicrotask(place);
          onChange(next);
        }}
        onBlur={() => {
          const n = BARE.test(value) ? dollars(value) : null;
          if (n !== null) onChange(asDollars(n));
        }}
      />
      {error && (
        <p className="mo-err" id={`${id}-e`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** A plain number (hours, days). Words can follow it, and are read with it: "2 weeks", "10 hours a week". */
export function Num({ q, value, onChange, placeholder, after, words, max, label, autoFocus, error }: { q?: string; value: string; onChange: (t: string) => void; placeholder?: string; after?: string; /** Words, not a number: "10% of revenue". */ words?: boolean; max?: number; label?: string; autoFocus?: boolean; error?: string | null }) {
  const id = useId();
  return (
    <div className="mo-ask">
      {q && (
        <label className="mo-q" htmlFor={id}>
          {q}
        </label>
      )}
      <div className="mo-in-w">
        <input
          id={id}
          className="mo-in"
          aria-label={q ? undefined : label}
          inputMode={words ? "text" : "numeric"}
          maxLength={max}
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          // eslint-disable-next-line jsx-a11y/no-autofocus -- asked for by the tap that opened it
          autoFocus={autoFocus}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? `${id}-e` : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
        {after && /^[\s\d.,]+$/.test(value) && <span aria-hidden="true">{after}</span>}
      </div>
      {error && (
        <p className="mo-err" id={`${id}-e`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/* ---------- days and months ---------- */

export const isDay = (v: string | null | undefined): v is string => /^\d{4}-\d{2}-\d{2}$/.test(v ?? "");
/** "March 31, 2027", or "March 31" in the same year as `near`. */
export const dayWords = (day: string, near?: string): string => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}${near && near.slice(0, 4) === day.slice(0, 4) ? "" : `, ${day.slice(0, 4)}`}`;
/** "Mar 31". */
export const dayShort = (day: string): string => `${MONTHS[Number(day.slice(5, 7)) - 1].slice(0, 3)} ${Number(day.slice(8, 10))}`;
export const monthWords = (month: string, near?: string): string => `${MONTHS[Number(month.slice(5, 7)) - 1]}${near && near.slice(0, 4) === month.slice(0, 4) ? "" : ` ${month.slice(0, 4)}`}`;
export const nextMonths = (from: string, n: number): string[] => Array.from({ length: n }, (_, i) => new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1 + i, 1)).toISOString().slice(0, 7));

/** The device's own date field, laid over whatever shows the day. */
function RealDate({ value, onChange, label, min, max }: { value: string | null; onChange: (day: string) => void; label: string; min?: string; max?: string }) {
  return (
    <input
      type="date"
      className="mo-date"
      aria-label={label}
      value={value ?? ""}
      min={min}
      max={max}
      onChange={(e) => isDay(e.target.value) && onChange(e.target.value)}
      onClick={(e) => {
        // A computer opens its calendar only from the small icon: open it from anywhere on the box.
        try {
          (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
        } catch {}
      }}
    />
  );
}
/** A box with the day written out. `bare`: in a row with others, its question only read out. */
export function DayBox({ q, value, onChange, empty = "Pick a date", near, min, max, error, small, bare }: { bare?: boolean; q: string; value: string | null; onChange: (day: string) => void; empty?: string; near?: string; min?: string; max?: string; error?: string | null; small?: boolean }) {
  return (
    <div className={bare ? undefined : "mo-ask"}>
      {!bare && <p className={`mo-q${small ? " sm" : ""}`}>{q}</p>}
      <div className={`mo-in day${value ? "" : " none"}`}>
        <span aria-hidden="true">{value ? dayWords(value, near) : empty}</span>
        <RealDate value={value} onChange={onChange} label={q} min={min} max={max} />
      </div>
      {error && (
        <p className="mo-err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
/** One button that is a day: tap it and the day picker opens. It stands among the other answers. */
export const DayCell = ({ day, on, onDay, label, near, empty = "Pick a day", min }: { day: string | null; on: boolean; onDay: (day: string) => void; label: string; near?: string; empty?: string; min?: string }) => (
  <span className={`mo-ch-day${on ? " on" : ""}`}>
    <span aria-hidden="true">{day ? dayWords(day, near) : empty}</span>
    <RealDate value={day} onChange={onDay} label={label} min={min} />
  </span>
);
/** A day as one more row under others that are ready to tap: "Pick a day", then the day it is. */
export const DayRow = ({ day, on, onDay, label, near, empty = "Pick a day" }: { day: string | null; on: boolean; onDay: (day: string) => void; label: string; near?: string; empty?: string }) => (
  <span className={`mo-opt pick${on ? " on" : ""}`}>
    <span aria-hidden="true">{day ? dayWords(day, near) : empty}</span>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.500 10h17M8 3v4M16 3v4" />
    </svg>
    <RealDate value={day} onChange={onDay} label={label} />
  </span>
);
/** One of the answers is a day: it reads "Pick a date" until there is one. `alone`: the day by itself, under other answers. */
export function DayChoice({ q, label, day, on, onDay, other, onOther, near, empty = "Pick a date", min, alone }: { q?: string; label?: string; day: string | null; on: "day" | "other" | null; onDay: (day: string) => void; other?: ReactNode; onOther?: () => void; near?: string; empty?: string; min?: string; alone?: boolean }) {
  const id = useId();
  const one = <DayCell key="day" day={day} on={on === "day"} onDay={onDay} label={q ?? label ?? "The day"} near={near} empty={empty} min={min} />;
  const two = (
    <button key="other" type="button" data-k="other" aria-pressed={on === "other"} onClick={onOther}>
      {other}
    </button>
  );
  return (
    <div className="mo-ask" role="group" aria-labelledby={q ? id : undefined} aria-label={q ? undefined : label}>
      {q && (
        <p className="mo-q" id={id}>
          {q}
        </p>
      )}
      <div className={`mo-ch mo-c${alone ? 1 : 2}`}>{alone ? one : [one, two]}</div>
    </div>
  );
}
/** The device's own list of months, laid over whatever shows the month. */
function MonthList({ id, label, value, onChange, from, n = 24 }: { id?: string; label?: string; value: string | null; onChange: (month: string) => void; from: string; n?: number }) {
  const list = nextMonths(from, n);
  if (value && !list.includes(value)) list.unshift(value);
  return (
    <select id={id} className="mo-date" aria-label={label} value={value ?? ""} onChange={(e) => e.target.value && onChange(e.target.value)}>
      {!value && <option value="">Pick a month</option>}
      {list.map((m) => (
        <option key={m} value={m}>
          {monthWords(m)}
        </option>
      ))}
    </select>
  );
}
/** One of the answers is a month: it reads "Pick a month" until there is one. */
export const MonthCell = ({ label, value, onChange, from, n, near }: { label: string; value: string | null; onChange: (month: string) => void; from: string; n?: number; near?: string }) => (
  <div className="mo-ch mo-c1">
    <span className={`mo-ch-day${value ? " on" : ""}`}>
      <span aria-hidden="true">{value ? monthWords(value, near) : "Pick a month"}</span>
      <MonthList label={label} value={value} onChange={onChange} from={from} n={n} />
    </span>
  </div>
);
/** A month, from a list: "March 2027". */
export function MonthBox({ q, value, onChange, from, n = 24, near, label, bare }: { q?: string; value: string | null; onChange: (month: string) => void; from: string; n?: number; near?: string; label?: string; bare?: boolean }) {
  const id = useId();
  return (
    <div className={bare ? undefined : "mo-ask"}>
      {q && (
        <label className="mo-q" htmlFor={id}>
          {q}
        </label>
      )}
      <div className={`mo-in day${value ? "" : " none"}`}>
        <span aria-hidden="true">{value ? monthWords(value, near) : "Pick a month"}</span>
        <MonthList id={id} label={q ? undefined : label} value={value} onChange={onChange} from={from} n={n} />
      </div>
    </div>
  );
}

/** Answers in one box with a list: where there is no room for a button each. */
export function ListBox({ q, items, on, set }: { q: string; items: { k: string; label: string }[]; on: string; set: (k: string) => void }) {
  const id = useId();
  return (
    <div className="mo-ask">
      <label className="mo-q" htmlFor={id}>
        {q}
      </label>
      <div className="mo-in day">
        <span aria-hidden="true">{items.find((x) => x.k === on)?.label}</span>
        <select id={id} className="mo-date" value={on} onChange={(e) => set(e.target.value)}>
          {items.map((x) => (
            <option key={x.k} value={x.k}>
              {x.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

/* ---------- the sheet from the bottom ---------- */

/** A question over the page: from the bottom on a phone, in the middle on a computer. Escape, Back and a tap outside close it. */
export function Low({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useDialog(onClose);
  return (
    <div className="m-scrim mo-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet mo-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <span className="mo-grab" aria-hidden="true" />
        <button type="button" className="mo-x" aria-label="Close" onClick={onClose}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <h2 className="mo-h1">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** Where the page stands: on a computer its main column scrolls, on a phone the window does. */
export type Place = readonly [column: number, window: number];
const column = () => document.querySelector(".mo")?.closest("main") ?? null;
export const placeNow = (): Place => [column()?.scrollTop ?? 0, window.scrollY];
export function placeAt([y, win]: Place = [0, 0]) {
  const main = column();
  if (main) {
    main.scrollTop = y;
    // The page can be a few pixels shorter until its chart knows its width: once more then, unless the member has scrolled.
    const got = main.scrollTop;
    if (got < y - 1) requestAnimationFrame(() => void (main.isConnected && main.scrollTop === got && (main.scrollTop = y)));
  }
  window.scrollTo({ top: win });
}

/** Focus goes to a screen's headline when it opens, so a keyboard and a screen reader start at its top. The page starts at the top too. */
export function useTop(key: string) {
  const ref = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    placeAt();
    ref.current?.focus({ preventScroll: true });
  }, [key]);
  return ref;
}

/** How long a page waits for something Merlin may only just have been told: a deal marked as won a moment ago. */
export const NEWS_MS = 5000;
/**
 * The page of one client or deal that isn't there: it leaves by itself. One that went while the page was open (answered, taken
 * back by Undo, taken off in another window) leaves at once. One that was never there may still be on its way.
 */
export function useThere(there: boolean, leave: () => void) {
  const seen = useRef(there);
  const go = useRef(leave);
  go.current = leave;
  useEffect(() => {
    if (there) return void (seen.current = true);
    const t = setTimeout(() => go.current(), seen.current ? 0 : NEWS_MS);
    return () => clearTimeout(t);
  }, [there]);
}

/** Is the box at least this wide? (The schedule needs room for twelve amounts side by side.) Measured before the first paint, so nothing jumps. */
export function useWide(ref: React.RefObject<HTMLElement | null>, min: number): boolean | null {
  const [wide, setWide] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWide(el.clientWidth >= min);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref, min]);
  return wide;
}
