"use client";

/**
 * Crystal Ball as a table (RN_LOOK5), in the look of the Companies table the owner approved: the same bar, a button at the end of
 * each row with its next step, and no panel over it. A row's reason opens "Why it is here" in the middle of the screen.
 * Every sort, the days, where the member knows someone, ticking rows, added columns and the companies that are out live here.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { post, useToast } from "../../../ui/shared";
import { SortHeader } from "../../../ui/sortable";
import { usePlace } from "../../../ui/place";
import { CONTACT_PRICE } from "@/lib/priceWords";
import { latestAt, newSince, sinceWords, whenWords, dateWords } from "../../crystal/crystalModel";
import { rangeLabel, type RadarRange } from "@/lib/radar/types";
import { shortHead } from "@/lib/look5/why";
import { OUT_WORDS, type OutReason, type RadarOutRow } from "@/lib/radar/out";
import type { UnlockQuote } from "@/lib/tableTypes";
import { dayAt } from "@/lib/localDay";
import { bestBuyer } from "@/lib/moves";
import { firstOf } from "@/lib/partners";
import { Anchored, useUi } from "../../ui";
import type { Row } from "../../model";
import { addTargets } from "../../pipelineStore";
import { useNetwork } from "../../network/useNetwork";
import { usePaths } from "../../network/usePaths";
import { companyCell } from "../../workbench/cells";
import { COMPANY_COLUMNS } from "../../workbench/columns";
import { creditWords, quoteWords } from "../../workbench/quote";
import { useWorkbenchSort, type ExtraSorts } from "../../workbench/useWorkbenchSort";
import { CO_ACT_WORDS } from "../coActs";
import type { CRow } from "../Crystal";
import { NextStepSheet } from "../NextStep";
import { coTitle, plural } from "../model";
import { Av, CoLogo } from "../parts";
import { useRecord } from "../recordStore";
import { SourceLogo } from "../SourceLogo";
import { useCard, type Pass } from "./Crystal5";
import { useOut } from "./Out5";
import { L5_TONE, Strip } from "./parts";
import "../companies/companies.css";

type TRow = Row & { x: CRow };
const PAGE = 50;
const BANDS = ["High", "Medium", "Low"] as const;
const BAND_AT: Record<string, number> = { High: 3, Medium: 2, Low: 1 };
const HEADS = [
  { id: "company", label: "Company", tip: "Its name" },
  { id: "cb-why", label: "Why now", tip: "What happened there" },
  { id: "cb-when", label: "Date", tip: "The day of the newest signal" },
  { id: "cb-band", label: "Likely", tip: "How likely they hire a fractional like you next" },
  { id: "cb-know", label: "You know", tip: "Who can get you in" },
] as const;
const EXTRA = COMPANY_COLUMNS.filter((x) => x.id !== "company");

function Pop({ label, on, end, children }: { label: string; on?: boolean; end?: boolean; children: (close: () => void) => ReactNode }) {
  const [at, setAt] = useState<HTMLElement | null>(null);
  return (
    <>
      <button type="button" className={`cg3-f${on ? " on" : ""}`} aria-haspopup="dialog" aria-expanded={!!at} onClick={(e) => setAt(at ? null : e.currentTarget)}>
        {label}
        <svg viewBox="0 0 10 8" width="10" height="8" aria-hidden="true">
          <path d="M0 0h10L5 8z" fill="currentColor" />
        </svg>
      </button>
      {at && (
        <Anchored anchor={at} width={280} align={end ? "end" : "start"} onClose={() => setAt(null)} role="dialog" label={label} className="cg3-pop">
          <div className="cg3-opts">{children(() => setAt(null))}</div>
        </Anchored>
      )}
    </>
  );
}
function Opt({ l, on, many, go }: { l: string; on: boolean; many?: boolean; go: () => void }) {
  return (
    <button type="button" role={many ? "checkbox" : "radio"} aria-checked={on} className="cg3-opt" onClick={go}>
      <span aria-hidden="true">{on ? "\u2713" : ""}</span>
      {l}
    </button>
  );
}
function Tick({ on, set, label }: { on: boolean; set: (x: boolean) => void; label: string }) {
  return (
    <label className="l5-tick">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} aria-label={label} />
      <span aria-hidden="true">{"\u2713"}</span>
    </label>
  );
}

/** One company: what it says and does is its card's own (Crystal5.tsx useCard), so the two never differ. */
function Line({ r, p, cols, mine, picked, pick }: { r: TRow; p: Pass; cols: readonly string[]; mine: string | null; picked: boolean; pick: (on: boolean) => void }) {
  const x = useCard(r.x, p);
  const { row, i, group } = r.x;
  const news = group === "grow" && row.kinds[0] === "news";
  const know = x.who && !/ decides$/.test(x.who.say) ? x.who : null;
  const when = whenWords(row.h, row.sigs ?? [], p.today)?.replace(/^Signal /, "");
  return (
    <tr data-row={row.id} data-locked={x.locked ? "" : undefined} className={picked ? "sel" : undefined}>
      <td>
        <Tick on={picked} set={pick} label={`Pick ${x.title}`} />
      </td>
      <td>
        <button type="button" className="cg3-co" onClick={x.explore} title={x.title} data-card-open>
          <CoLogo i={i} s={32} name={row.name} />
          <b>{x.title}</b>
        </button>
      </td>
      <td>
        <button type="button" className="l5-rs" onClick={() => p.onWhy(row.id)} aria-haspopup="dialog" title={x.why?.head} data-reason>
          <span className={news ? "lilac" : L5_TONE[group]}>{x.why ? shortHead(x.why.head) : "Fits your ideal client"}</span>
        </button>
      </td>
      <td>{when ? when.charAt(0).toUpperCase() + when.slice(1) : null}</td>
      <td>{row.band ? <span className={`l5-band ${row.band.toLowerCase()}`}>{row.band}</span> : null}</td>
      <td>
        {know ? (
          <span className="l5-kn" title={know.name}>
            <Av name={know.name} s={28} />
            <span>{firstOf(know.name)}</span>
            {know.marks?.length ? <SourceLogo marks={know.marks} /> : null}
          </span>
        ) : null}
      </td>
      {cols.map((id) => (
        <td key={id}>{companyCell(id, r, mine)}</td>
      ))}
      <td>
        <span className="l5-next-c">
          {x.button("cg3-btn")}
          {x.menu}
        </span>
        {x.rest}
      </td>
    </tr>
  );
}

const WHY_OUT: Record<string, { why: string; act: "anyway" | "icp" | null }> = {
  limit: { why: "Kept off your email that morning", act: "anyway" },
  held: { why: "Kept off your email that morning", act: "anyway" },
  quiet: { why: "Nothing new there in 30 days", act: "anyway" },
  icp: { why: "Outside your ideal client", act: "icp" },
  anyway: { why: "You asked to see it", act: null },
};
/** Hidden: the companies the member took out and the ones Merlin held back, each with why and the way back. */
function OutTable({ rows, p }: { rows: readonly RadarOutRow[]; p: Pass }) {
  const { c, today } = p;
  const act = useOut();
  if (!rows.length) return <Strip k="out">No company is hidden.</Strip>;
  return (
    <div className="cg3-tw">
      <div className="cg3-scroll" tabIndex={0} role="region" aria-label="Hidden companies">
        <table className="l5-tb out">
          <thead>
            <tr>
              {["Company", "Hidden by", "Why", "Date"].map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
              <th scope="col">Next step</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => {
              const i = c.byId.get(o.id);
              const name = i && !i.c.hidden ? i.c.name : o.name ?? (i ? coTitle(i) : "Locked company");
              const w = o.by === "you" ? { why: OUT_WORDS[o.r as OutReason]?.t ?? "Not now", act: "back" as const } : WHY_OUT[o.r] ?? WHY_OUT.limit;
              return (
                <tr key={`${o.by}-${o.id}`} data-out-row={o.id}>
                  <td>
                    {i && !i.c.hidden ? (
                      <button type="button" className="cg3-co" onClick={() => c.openCompany(o.id)}>
                        <CoLogo i={i} s={32} />
                        <b>{name}</b>
                      </button>
                    ) : (
                      <b>{name}</b>
                    )}
                  </td>
                  <td>{o.by === "you" ? "You" : "Merlin"}</td>
                  <td>{o.r === "icp" && o.line ? o.line : w.why}</td>
                  <td>{dateWords(dayAt(o.at), today)}</td>
                  <td>
                    {w.act ? (
                      <button type="button" className="cg3-btn" onClick={() => (w.act === "icp" ? c.openProfile() : void act(o.id, w.act as "back" | "anyway"))}>
                        {w.act === "back" ? "Bring it back" : w.act === "anyway" ? "Show it anyway" : "Edit ideal client"}
                      </button>
                    ) : (
                      "Back tomorrow"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Table5({ rows, all, p, ranges, range, out, onRemoved }: {
  /** The list under the chip that is on, in its own order, and how many there are with none on. */
  rows: readonly CRow[];
  all: number;
  p: Pass;
  ranges: readonly { range: RadarRange; companies: number }[];
  range: RadarRange | null;
  out: readonly RadarOutRow[];
  onRemoved: (ids: string[]) => Promise<void>;
}) {
  const { c, fn, today } = p;
  const s = c.shell;
  const ui = useUi();
  const toast = useToast();
  const net = useNetwork().view;
  const paths = usePaths().view;
  const known = useMemo(() => new Set([...(net?.companies ?? []).filter((x) => !x.set).map((x) => x.id), ...Object.keys(paths?.counts ?? {})]), [net, paths]);
  const [mode, setMode] = usePlace<"in" | "out">("cb.t.mode", "in");
  const [band, setBand] = usePlace<string>("cb.t.band", "");
  const [knowFirst, setKnowFirst] = usePlace<boolean>("cb.t.first", false);
  const [since, setSince] = usePlace<boolean>("cb.t.since", false);
  const [cols, setCols] = usePlace<string[]>("cb.t.cols", []);
  const [n, setN] = usePlace<number>("cb.t.n", PAGE);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const know = s.radarKnow;
  const seen = c.table.since;
  const newN = useMemo(() => newSince(rows.map((r) => r.row), seen), [rows, seen]);

  const list = useMemo<TRow[]>(() => {
    const at = seen?.slice(0, 10) ?? "";
    const xs = rows.filter((r) => (!know || known.has(r.row.id)) && (!band || r.row.band === band) && (!since || !at || (r.row.day ?? "") > at));
    const ys = knowFirst ? [...xs.filter((r) => known.has(r.row.id)), ...xs.filter((r) => !known.has(r.row.id))] : xs;
    return ys.map((x) => ({ key: x.row.id, i: x.i, x }));
  }, [rows, know, known, band, since, seen, knowFirst]);
  const heads = useMemo(() => [...HEADS, ...cols.map((id) => EXTRA.find((x) => x.id === id)).filter((x): x is (typeof EXTRA)[number] => !!x)], [cols]);
  const sorts = useMemo<ExtraSorts>(() => {
    const of = (r: Row) => (r as TRow).x;
    return {
      "cb-band": { kind: "number", get: (r) => BAND_AT[of(r).row.band ?? ""] ?? null },
      "cb-why": { kind: "text", get: (r) => of(r).row.lines[0] ?? null },
      // Newest first: an open role, then the newest signal's day.
      "cb-when": { kind: "number", get: (r) => ((x) => (x.h && x.h[1] <= 1 ? Number.MAX_SAFE_INTEGER : ((d) => (d ? Date.parse(`${d}T12:00:00Z`) : null))(latestAt(x.sigs ?? []))))(of(r).row) },
      "cb-know": { kind: "number", get: (r) => (known.has(r.i.c.id) ? 1 : 0) },
    };
  }, [known]);
  const sort = useWorkbenchSort(list, heads, "crystal", sorts);
  const extra = heads.slice(HEADS.length);
  const chosen = list.filter((r) => picked.has(r.key));
  const pick = (id: string, on: boolean) => setPicked((o) => ((y) => (on ? y.add(id) : y.delete(id), y))(new Set(o)));

  /* ----- the rows picked ----- */
  const locked = chosen.filter((r) => r.i.c.hidden);
  const [quote, setQuote] = useState<UnlockQuote | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setQuote(null), [picked]);
  const items = () => locked.map((r) => ({ entity: "company" as const, id: r.i.c.id, field: "identity" }));
  const askOpen = async () => {
    setBusy(true);
    const q = await post<{ quote?: UnlockQuote }>({ action: { type: "unlockMany", items: items(), from: "crystal", quote: true } });
    setBusy(false);
    if (q.error || !q.quote) return toast(q.error || "That didn't go through. Try again.", true);
    setQuote(q.quote);
  };
  const runOpen = async () => {
    setBusy(true);
    const r = await ui.act({ type: "unlockMany", contactPrice: CONTACT_PRICE, items: items(), from: "crystal" });
    setBusy(false);
    setQuote(null);
    if (r.ok) await c.refresh();
  };
  const [notes, setNotes] = useState<string[]>([]);
  const rec = useRecord(notes[0]);
  const draft = () => {
    const open = chosen.filter((r) => !r.i.c.hidden);
    const at = open.filter((r) => bestBuyer(r.i.c, c.me.function));
    if (!at.length) return toast(open.length ? "No decision maker is on file at these companies." : "Unlock a company first.", true);
    if (at.length < open.length) toast(`${plural(open.length - at.length, "company has", "companies have")} no decision maker on file.`);
    setNotes(at.map((r) => r.key));
  };
  const follow = async () => {
    const ids = chosen.filter((r) => !r.i.c.hidden).map((r) => r.key);
    for (const id of ids) await ui.act({ type: "follow", companyId: id, on: true }, { quiet: ids.length > 1 });
    if (ids.length > 1) toast(`You watch ${plural(ids.length, "company", "companies")} now.`);
  };
  const toPipeline = async () => {
    const r = await addTargets(chosen.map((x) => x.key));
    toast(r.ok ? r.message || "Added to your pipeline." : r.message || "That didn't save. Try again.", !r.ok);
  };
  const w = quote ? quoteWords(quote, ["company", "companies"], null) : null;
  const day = !range && c.shell.radar.data?.day ? c.shell.radar.data.day : null;

  return (
    <>
      <div className="cg3-filters" role="toolbar" aria-label="Table">
        <Pop label={sort.words ? `Sort: ${sort.words}` : knowFirst ? "Sort: People you know first" : "Sort: Most likely first"}>
          {(close) => {
            const go = (f: () => void) => () => (f(), close());
            return (
              <>
                <Opt l="Most likely first" on={!sort.key && !knowFirst} go={go(() => (sort.clear(), setKnowFirst(false)))} />
                <Opt l="People you know first" on={!sort.key && knowFirst} go={go(() => (sort.clear(), setKnowFirst(true)))} />
                <Opt l="Newest first" on={sort.key === "cb-when" && sort.dir === "desc"} go={go(() => sort.set({ key: "cb-when", dir: "desc" }))} />
              </>
            );
          }}
        </Pop>
        {day && (
          <button type="button" className="cg3-f on" onClick={c.toBase} aria-label={`Only ${dateWords(day, today)}. Show every day`} data-day-off>
            {dateWords(day, today)} {"\u00d7"}
          </button>
        )}
        {ranges.length > 1 &&
          ranges.map((r) => (
            <button key={r.range} type="button" className={`cg3-f${range === r.range ? " on" : ""}`} aria-pressed={range === r.range} onClick={() => s.setRadarRange(r.range)} data-t-range={r.range}>
              {rangeLabel(r.range)} <b>{r.companies}</b>
            </button>
          ))}
        <Pop label={band ? `Likely: ${band}` : "Likely"} on={!!band}>
          {(close) => (
            <>
              <Opt l="All" on={!band} go={() => (setBand(""), close())} />
              {BANDS.map((b) => (
                <Opt key={b} l={`${b} (${rows.filter((r) => r.row.band === b).length})`} on={band === b} go={() => (setBand(b), close())} />
              ))}
            </>
          )}
        </Pop>
        {(net || paths) && (known.size > 0 || know) && (
          <button type="button" className={`cg3-f${know ? " on" : ""}`} aria-pressed={know} onClick={() => s.setRadarKnow(!know)} data-t-know>
            People you know <b>{rows.filter((r) => known.has(r.row.id)).length}</b>
          </button>
        )}
        {seen && (newN > 0 || since) && (
          <button type="button" className={`cg3-f${since ? " on" : ""}`} aria-pressed={since} onClick={() => setSince(!since)}>
            New since {sinceWords(seen, today)} <b>{newN}</b>
          </button>
        )}
        <div className="cg3-rt">
          <button type="button" className={`cg3-f${mode === "out" ? " on" : ""}`} aria-pressed={mode === "out"} onClick={() => setMode(mode === "out" ? "in" : "out")} data-t-out>
            Hidden <b>{out.length}</b>
          </button>
          <Pop label="Columns" on={cols.length > 0} end>
            {() => (
              <>
                {EXTRA.map((x) => (
                  <Opt key={x.id} many l={x.label} on={cols.includes(x.id)} go={() => setCols(cols.includes(x.id) ? cols.filter((y) => y !== x.id) : [...cols, x.id])} />
                ))}
              </>
            )}
          </Pop>
        </div>
      </div>
      {mode === "out" ? (
        <OutTable rows={out} p={p} />
      ) : !list.length ? (
        <Strip k="t-none" button={rows.length ? "Show all" : range && range !== "30d" ? "Show 30 days" : undefined} onClick={() => (rows.length ? (setBand(""), setSince(false), s.setRadarKnow(false)) : s.setRadarRange("30d"))}>
          {know ? "You know no one at these companies yet." : "No company matches."}
        </Strip>
      ) : (
        <>
          <div className="cg3-tw">
            <div className="cg3-scroll" tabIndex={0} role="region" aria-label="Crystal Ball">
              <table className={`l5-tb${extra.length ? " more" : ""}`}>
                <thead>
                  <tr>
                    <th scope="col">
                      <Tick on={chosen.length === list.length} set={(on) => setPicked(on ? new Set(list.map((r) => r.key)) : new Set())} label="Pick every company" />
                    </th>
                    {heads.map((h) => (
                      <SortHeader key={h.id} s={sort} k={h.id} title={h.tip}>
                        {h.label}
                      </SortHeader>
                    ))}
                    <th scope="col">Next step</th>
                  </tr>
                </thead>
                <tbody>
                  {sort.rows.slice(0, n).map((r) => (
                    <Line key={r.key} r={r} p={p} cols={extra.map((x) => x.id)} mine={fn} picked={picked.has(r.key)} pick={(on) => pick(r.key, on)} />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="cg3-foot">
            <span>{list.length === all ? plural(all, "company", "companies") : `${list.length} of ${plural(all, "company", "companies")}`}</span>
            {list.length > n && (
              <button type="button" className="cg3-f" onClick={() => setN(n + PAGE)}>
                Show {Math.min(PAGE, list.length - n)} more
              </button>
            )}
          </div>
        </>
      )}
      {chosen.length > 0 && mode === "in" && (
        <div className="l5-pk" role="toolbar" aria-label="The companies you picked">
          <b>{w ? w.total : `${chosen.length} picked`}</b>
          {quote && w ? (
            <>
              <span role="status">{w.stop ?? w.after}</span>
              {quote.fits > 0 && (
                <button type="button" className="w" onClick={() => void runOpen()} disabled={busy} aria-busy={busy}>
                  Unlock {quote.fits} for {creditWords(quote.cost)}
                </button>
              )}
              <button type="button" className="clr" onClick={() => setQuote(null)} disabled={busy}>
                Cancel
              </button>
            </>
          ) : (
            <>
              {locked.length > 0 && (
                <button type="button" className="w" onClick={() => void askOpen()} disabled={busy} aria-busy={busy}>
                  Unlock {locked.length}
                </button>
              )}
              <button type="button" className={locked.length ? undefined : "w"} onClick={() => void toPipeline()}>
                {CO_ACT_WORDS.pipeline}
              </button>
              {locked.length < chosen.length && (
                <>
                  <button type="button" onClick={() => void follow()}>
                    Watch
                  </button>
                  <button type="button" onClick={draft}>
                    Write notes
                  </button>
                </>
              )}
              <button type="button" onClick={() => void onRemoved(chosen.map((r) => r.key)).then(() => setPicked(new Set()))}>
                Not now
              </button>
              <button type="button" className="clr" onClick={() => setPicked(new Set())}>
                Clear
              </button>
            </>
          )}
        </div>
      )}
      {notes[0] && <NextStepSheet key={notes[0]} id={notes[0]} rec={rec} onClose={() => setNotes((x) => x.slice(1))} />}
    </>
  );
}
