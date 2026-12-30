"use client";

/**
 * Behind "Earned YTD" (RN_BI): one year as a sheet, a row for each client and a column for each month (owner, Dec 29, 2026). Every
 * month that has begun holds what the agreement says and is typed over in place: what was typed wins, and changes no agreement.
 * Tab, Enter and the arrows move, a row copied from a sheet is pasted across. On a phone a client opens its months.
 */
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import type { EarnedRow, HeardCell, MoneyOp } from "@/lib/moneyTypes";
import { BUILD } from "@/lib/moneyWords";
import { usd } from "../chart";
import { useMo } from "../nav";
import { Back, ClientField, Logo } from "../parts";
import { NAMES, logoOf } from "./Build";
import { Btn } from "./Home";
import { Pick } from "./Setup";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const EMPTY = MONTHS.map(() => null);
/** An amount in a cell: "6,000", "187.50". The totals have the sign. */
const plain = (cents: number | null): string => (cents === null ? "" : (cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }));
type Cells = Extract<MoneyOp, { op: "setEarned" }>["cells"];
type At = { row: string; m: number };

export function Earned() {
  const { page, back, backTo, act, go, wide } = useMo();
  const { years } = page.earned;
  const [year, setYear] = useState((years.find((y) => y.heard) ?? years[0]).year);
  const [adding, setAdding] = useState(false);
  /** Clients of theirs with nothing earned this year, asked for by name: their row is empty until something is typed. */
  const [asked, setAsked] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [on, setOn] = useState<At | null>(null);
  /** The amount from Claude or ChatGPT whose card shows, and where its cell stands. */
  const [tip, setTip] = useState<{ row: string; m: number; x: number; y: number; under: boolean } | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  const table = useRef<HTMLTableElement>(null);
  const e = years.find((y) => y.year === year) ?? years[0];
  const more = asked.flatMap((id): EarnedRow[] => {
    const c = e.rows.some((r) => r.id === id) ? undefined : page.source.clients.find((x) => x.id === id);
    return c ? [{ id, face: { name: c.name, short: c.name, company: c.company ?? null, site: c.site ?? null }, said: EMPTY, typed: EMPTY, cents: 0 }] : [];
  });
  const rows = [...e.rows.slice(0, -1), ...more, e.rows[e.rows.length - 1]];
  const nameOf = (r: EarnedRow) => r.face?.name ?? "Other income";
  const key = (m: number) => `${e.year}-${String(m + 1).padStart(2, "0")}`;
  const of = (r: EarnedRow, m: number) => r.typed[m] ?? r.said[m];
  const month = (m: number) => rows.reduce((n, r) => n + (of(r, m) ?? 0), 0);
  const heardAt = (r: EarnedRow, m: number) => r.heard?.[m] ?? null;
  /** In the cell itself: a suggestion, until the member has typed that month. */
  const shows = (r: EarnedRow, m: number) => (r.typed[m] === null ? heardAt(r, m)?.cents : undefined) ?? of(r, m);
  const over = (el: Element, r: EarnedRow, m: number) => {
    if (!heardAt(r, m)) return out();
    clearTimeout(later.current);
    const b = el.closest("td")!.getBoundingClientRect();
    setTip({ row: r.id, m, x: Math.min(Math.max(b.left + b.width / 2, 116), window.innerWidth - 116), y: b.top < 220 ? b.bottom - 1 : b.top + 1, under: b.top < 220 });
  };
  const out = () => {
    clearTimeout(later.current);
    later.current = setTimeout(() => setTip(null), 250);
  };
  useEffect(() => {
    const off = () => setTip(null);
    window.addEventListener("scroll", off, true);
    return () => (window.removeEventListener("scroll", off, true), clearTimeout(later.current));
  }, []);
  const tipRow = tip && rows.find((r) => r.id === tip.row);
  const told: HeardCell | null = tipRow ? heardAt(tipRow, tip.m) : null;
  const stranger = rows.find((r) => r.unknown && r.id === who);
  const idsOf = (r: EarnedRow) => (r.heard ?? []).flatMap((x) => x?.ids ?? []);
  const drop = (ids: string[]) => (setTip(null), void act({ op: "dropHeard", ids }));
  const save = (cells: Cells) => act({ op: "setEarned", cells });
  const move = (row: number, m: number): boolean => {
    const to = table.current?.querySelector<HTMLInputElement>(`input[data-at="${row}-${m}"]`);
    to?.focus();
    return !!to;
  };
  const paste = (row: number, m: number, t: string) => {
    const cells = t.replace(/\r/g, "").replace(/\n+$/, "").split("\n").flatMap((line, y) => line.split("\t").flatMap((v, x) => (rows[row + y] && m + x < e.upTo && v.trim() ? [{ row: rows[row + y].id, month: key(m + x), amount: v.trim() }] : [])));
    if (cells.length) void save(cells);
  };
  const picked = on && rows.find((r) => r.id === on.row);
  const said = picked && picked.typed[on.m] !== null ? picked.said[on.m] : null;
  const typed = rows.some((r) => r.typed.some((v) => v !== null));
  return (
    <div className="bi-page bi-earned">
      <Back to={backTo} onClick={back} />
      <header className="bi-hd">
        <div>
          <h1 tabIndex={-1}>Earned in {e.year}</h1>
          <b>{usd(e.cents)}</b>
        </div>
        {page.source.build && (
          <div className="bi-act bi-fill">
            {(["claude", "chatgpt"] as const).map((k) => (
              <Btn key={k} onClick={() => go({ k: "fill", app: k, year: e.year })}>
                <img src={`/brands/${k}.png`} alt="" />
                {BUILD.fill(NAMES[k])}
              </Btn>
            ))}
          </div>
        )}
        {years.length > 1 && (
          <div className="bi-years" role="group" aria-label="Year">
            {years.map((y) => (
              <button key={y.year} type="button" aria-pressed={y === e} onClick={() => setYear(y.year)}>
                {y.year}
              </button>
            ))}
          </div>
        )}
      </header>
      {e.heard && (
        <section className="bi-ask told" data-heard={e.heard.all.length}>
          {logoOf(e.heard.app) && <img src={logoOf(e.heard.app)!} alt="" />}
          <h2>{e.heard.words}</h2>
          <button type="button" className="bi-lk" onClick={() => drop(e.heard!.all)}>
            {BUILD.removeAll}
          </button>
          {e.heard.use.length > 0 && (
            <Btn lime onClick={() => void act({ op: "useHeard", ids: e.heard!.use })}>
              {BUILD.use}
            </Btn>
          )}
        </section>
      )}
      {stranger && (
        <section className="bi-ask told" data-who>
          <h2>{BUILD.who(nameOf(stranger))}</h2>
          <Pick label={`${nameOf(stranger)} is`} value={undefined} empty="Match to a client" items={rows.filter((r) => !r.unknown).map((r) => ({ k: r.id, t: nameOf(r) }))} set={(row) => (setWho(null), void act({ op: "matchHeard", ids: idsOf(stranger), row }))} />
          <Btn onClick={() => (setWho(null), void act({ op: "addPayer", name: nameOf(stranger), ...(stranger.face!.site ? { site: stranger.face!.site } : {}) }))}>Add as new</Btn>
        </section>
      )}
      <section className="bi-card bi-sheet">
        <div className="bi-roll">
          <table ref={table} aria-label={`Earned in ${e.year}`}>
            <thead>
              <tr>
                <th scope="col">Client</th>
                {MONTHS.map((m) => (
                  <th key={m} scope="col" className="m">
                    <abbr title={m}>{m.slice(0, 3)}</abbr>
                  </th>
                ))}
                <th scope="col" className="t">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, y) => (
                <tr key={r.id} data-row={r.id} className={open === r.id ? "open" : undefined}>
                  <th scope="row">
                    <button type="button" className="bi-who" aria-expanded={wide ? undefined : open === r.id} disabled={wide && (!r.face || r.payer || r.unknown)} onClick={() => (wide ? go({ k: "client", id: r.id }) : setOpen(open === r.id ? null : r.id))}>
                      {r.face && <Logo f={r.face} s={28} />}
                      <span>{nameOf(r)}</span>
                    </button>
                    {r.unknown && (
                      <button type="button" className="bi-lk" onClick={() => setWho(r.id)}>
                        {BUILD.match}
                      </button>
                    )}
                    {!wide && !r.unknown && r.heard && <small className="bi-told">{r.heard.filter(Boolean).length} suggested</small>}
                    {r.open && (
                      <button type="button" className="bi-lk" onClick={() => go({ k: "client", id: r.id })}>
                        Add start date
                      </button>
                    )}
                    {r.payer && (
                      <button type="button" className="bi-x" aria-label={`Remove ${nameOf(r)}`} title="Remove" onClick={() => void act({ op: "removePayer", id: r.id })}>
                        ×
                      </button>
                    )}
                  </th>
                  {MONTHS.map((name, m) => (
                    <td key={m} className={`m${m >= e.upTo ? " off" : ""}${r.typed[m] !== null ? " typed" : ""}${heardAt(r, m) ? " told" : ""}`} data-l={name.slice(0, 3)} onMouseEnter={(x) => over(x.currentTarget, r, m)} onMouseLeave={out}>
                      {r.unknown && heardAt(r, m) ? (
                        <button type="button" className="bi-cell" data-at={`${y}-${m}`} aria-label={`${nameOf(r)}, ${name}, ${BUILD.suggested}`} onFocus={(x) => over(x.currentTarget, r, m)} onClick={(x) => over(x.currentTarget, r, m)} onBlur={out}>
                          {plain(heardAt(r, m)!.cents)}
                        </button>
                      ) : r.unknown ? null : m < e.upTo && (
                        <Cell
                          key={`${e.year}`}
                          at={`${y}-${m}`}
                          label={`${nameOf(r)}, ${name}`}
                          value={plain(shows(r, m))}
                          title={r.typed[m] !== null && r.said[m] !== null ? `Contract ${usd(r.said[m]!)}` : undefined}
                          save={(t) => save([{ row: r.id, month: key(m), amount: t || null }]).then((a) => a.ok)}
                          go={(dy, dx) => move(y + dy, m + dx)}
                          paste={(t) => paste(y, m, t)}
                          focus={(yes, el) => (setOn(yes ? { row: r.id, m } : null), yes ? over(el, r, m) : out())}
                        />
                      )}
                    </td>
                  ))}
                  <td className="t">{r.cents || r.typed.some((v) => v !== null) ? usd(r.cents) : ""}</td>
                </tr>
              ))}
              {e.other > 0 && (
                <tr className="bi-flat">
                  <th scope="row" colSpan={13}>
                    <span>Income with no month</span>
                    <button type="button" className="bi-x" aria-label="Remove income with no month" title="Remove" onClick={() => void act({ op: "setBefore", amount: null, year: e.year })}>
                      ×
                    </button>
                  </th>
                  <td className="t">{usd(e.other)}</td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                {MONTHS.map((m, i) => (
                  <td key={m} className="m">
                    {i < e.upTo && month(i) > 0 ? plain(month(i)) : ""}
                  </td>
                ))}
                <td className="t">{usd(e.cents)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <footer>
          {adding ? (
            <ClientField
              value={null}
              label="Add client"
              placeholder="Client name or website"
              autoFocus
              onChange={(v) => {
                if (!v) return;
                setAdding(false);
                void act({ op: "addPayer", name: v.name, ...(v.website ? { site: v.website } : {}), ...(v.id ? { company: v.id } : {}) }, { quiet: true }).then((a) => a.ok && a.id && (setAsked((x) => [...x, a.id!]), setOpen(a.id)));
              }}
            />
          ) : (
            <button type="button" className="bi-lk" onClick={() => setAdding(true)}>
              + Add client
            </button>
          )}
          {on && said !== null && said !== undefined ? (
            // Pressed while the cell keeps its place, so the cell is not left and saved first.
            <button type="button" className="bi-lk" data-putback onPointerDown={(x) => x.preventDefault()} onMouseDown={(x) => x.preventDefault()} onClick={() => void save([{ row: on.row, month: key(on.m), amount: null }])}>
              Use {usd(said)} from the contract
            </button>
          ) : (
            typed && <span className="bi-key">Added by you</span>
          )}
          {e.heard && <span className="bi-key told">{BUILD.suggested}</span>}
        </footer>
      </section>
      {tip && tipRow && told && (
        <div className={`bi-from${tip.under ? " under" : ""}`} data-tip style={{ left: tip.x, top: tip.y }} onMouseEnter={() => clearTimeout(later.current)} onMouseLeave={out} onPointerDown={(x) => x.preventDefault()} onMouseDown={(x) => x.preventDefault()}>
          <b>{usd(told.cents)}</b>
          <span>{told.source}</span>
          {told.app && <span>From {told.app}</span>}
          {told.sum !== undefined && (
            <button type="button" className="bi-lk" onClick={() => (setTip(null), void save([{ row: tipRow.id, month: key(tip.m), amount: told.sum! / 100 }]))}>
              {BUILD.sum(usd(told.sum))}
            </button>
          )}
          {(tipRow.typed[tip.m] !== null || told.sum !== undefined) && (
            <button type="button" className="bi-lk" onClick={() => (setTip(null), void act({ op: "useHeard", ids: told.ids, over: true }))}>
              {BUILD.useOne(usd(told.cents))}
            </button>
          )}
          <button type="button" className="bi-lk bad" onClick={() => drop(told.ids)}>
            {BUILD.remove}
          </button>
          {idsOf(tipRow).length > told.ids.length && (
            <button type="button" className="bi-lk bad" onClick={() => drop(idsOf(tipRow))}>
              Remove row
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** One month of one row. Leaving it saves what was typed; Escape puts back what was there. */
function Cell({ at, label, value, title, save, go, paste, focus }: { at: string; label: string; value: string; title?: string; save: (t: string) => Promise<boolean>; go: (dy: number, dx: number) => boolean; paste: (t: string) => void; focus: (yes: boolean, el: Element) => void }) {
  const [t, setT] = useState(value);
  const now = useRef(value);
  useEffect(() => {
    now.current = value;
    setT(value);
  }, [value]);
  const done = (el: Element) => {
    focus(false, el);
    const n = t.trim();
    if (n === now.current) return setT(now.current);
    void save(n).then((ok) => !ok && setT(now.current));
  };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    const box = e.currentTarget;
    const [a, b, end] = [box.selectionStart, box.selectionEnd, box.value.length];
    const all = a === 0 && b === end;
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: all || b === 0 ? [0, -1] : null, ArrowRight: all || a === end ? [0, 1] : null, Enter: [e.shiftKey ? -1 : 1, 0] }[e.key as "Enter"];
    if (step) {
      e.preventDefault();
      if (!go(step[0], step[1]) && e.key === "Enter") box.blur();
    } else if (e.key === "Escape") {
      setT(now.current);
      requestAnimationFrame(() => box.select());
    }
  };
  const pasted = (e: ClipboardEvent<HTMLInputElement>) => {
    const x = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(x.replace(/\s+$/, ""))) return;
    e.preventDefault();
    paste(x.replace(/[\r\n]+$/, ""));
  };
  return <input data-at={at} aria-label={label} title={title} inputMode="decimal" autoComplete="off" value={t} onChange={(e) => setT(e.target.value)} onFocus={(e) => (e.target.select(), focus(true, e.target))} onBlur={(e) => done(e.target)} onKeyDown={keys} onPaste={pasted} />;
}
