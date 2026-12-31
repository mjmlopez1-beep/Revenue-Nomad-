"use client";

/**
 * Hiring now: every open fractional role on Merlin, 50 at a time from the server (lib/hiringNow.ts GET /api/hiring),
 * in place of the table while it lists open roles (shell/slots.ts hiring2), so every old Hiring now address lands here.
 *
 *   Phone     the count, the search, Function (a sheet with a button for every function, several at once, each with its
 *             exact number) and Sort, then the quick filters and Save as alert, then a card per role.
 *   Desktop   the count and the search on one line, every function as a button with its number, Sort with the quick
 *             filters and Save as alert, then a table: role, company and posted day; function; hours; rate; way in.
 *   Free      company names, logos, titles and rates are on Pro: a locked company is described ("A fintech company"),
 *             its role named by its function, its rate "Rates are on Pro", and the card's warm path count stays.
 *   Drawer    a row opens its company at once from the row; the ways in, hiring history and who decides follow from
 *             GET /api/hiring?company=. Draft outreach (NoteSheet with Merlin's open-role move), Open company, Refer a peer.
 *   Waiting   placeholder rows. A read that failed is a short card with Try again.
 *   Back      the page comes back as it was (rows, ask, scroll) from what this tab kept (hireClient.ts), then refreshes.
 */
import { AddWord } from "../ui3/AddWord";
import { addWords } from "../ui3/coActs";
import { isOpen } from "@/lib/pipeline";
import { YOUR_CLIENT, askedOf, clientOf, dealWord, pastTarget, stepWords, useDeal } from "../ui3/dealState";
import { NextStepSheet } from "../ui3/NextStep";
import { useRecord } from "../ui3/recordStore";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePlace } from "../../ui/place";
import { RATES_PRO } from "@/lib/tableFields";
import { cappedCount } from "@/lib/priceWords";
import { proOpensUsed } from "../display";
import { buildMove, moveSent, roleMoveFor, roleWay } from "@/lib/moves";
import { unpackCompany } from "@/lib/viewWire";
import type { CompanyRec, SavedViewRec } from "@/lib/tableTypes";
import { CompanyLogo, useToast } from "../../ui/shared";
import { NoteSheet } from "../MoveNote";
import { PassSheet } from "../PeerSheets";
import { openPlans } from "../Billing";
import { useMedia } from "../hooks";
import { isOpenRole, namedFn } from "../model";
import { asAsk, markAsSent, pipelineAct, useTargetIds } from "../pipelineStore";
import { useCoActs } from "../ui3/data";
import { useUi } from "../ui";
import { useApp } from "../shell/pages";
import { PageShell } from "../ui3/frames";
import { Ic } from "../ui3/icons";
import { useDialog } from "../ui3/work/parts";
import { AlertPanel } from "./AlertPanel";
import { HireBones } from "./HireBones";
import {
  HIRE_CHIPS, HIRE_FUNCTIONS, HIRE_PAGE, HIRE_SORTS, NO_ASK, alertKeeps, alertName, alertSaveBody, alertTitle, askKey, cleanAsk, emptyWords, fnPickWords, hirePlace, roleLists,
  rolesWords, showingWords, warmWords, type HireAnswer, type HireAsk, type HireChip, type HireRow, type HireSort,
} from "./hireList";
import { fetchCompany, fetchHiring, keep, keepCompany, keptCompany, keptFor, lastAskOf, setLastAsk, type HireCompany } from "./hireClient";
import "./hiring.css";

const TYPE_WAIT_MS = 250;
/** The moves a note is drafted for (lib/moveNote.ts noteFacts). */
const NOTE_DOS = new Set(["message", "intro", "holderMessage", "holderInvite", "buyer", "reply"]);
/** The most rows one read asks for when the page draws its list again (lib/hiringNow.ts HIRE_ROWS_MAX). */
const AGAIN_MAX = 400;

type Load = { k: "wait" } | { k: "ok"; ans: HireAnswer; rows: HireRow[] } | { k: "fail" };

/** The page's scroller: the shell's main column when it scrolls, else the window. */
const scroller = (): { get: () => number; set: (y: number) => void } => {
  const main = typeof document !== "undefined" ? document.getElementById("tp-page") : null;
  const scrolls = !!main && main.scrollHeight > main.clientHeight + 4 && getComputedStyle(main).overflowY !== "visible";
  return scrolls ? { get: () => main!.scrollTop, set: (y) => void (main!.scrollTop = y) } : { get: () => window.scrollY, set: (y) => window.scrollTo(0, y) };
};

/* ---------- the row's parts ---------- */

function Logo({ r, s = 40 }: { r: Pick<HireRow, "co">; s?: number }) {
  if (r.co.locked)
    return (
      <span className="hn2-logo hn2-lock" style={{ "--s": `${s}px` } as CSSProperties} aria-hidden="true">
        <Ic n="lock" />
      </span>
    );
  return (
    <span className="hn2-logo" style={{ "--s": `${s}px` } as CSSProperties} aria-hidden="true">
      <CompanyLogo name={r.co.name ?? r.co.said} domain={r.co.domain} seed={r.co.id} />
    </span>
  );
}
function RateText({ r, free }: { r: HireRow; free: boolean }) {
  if (r.rate.k === "value") return <span className="hn2-rate">{r.rate.text}</span>;
  if (r.rate.k === "pro" || (free && r.rate.k === "with"))
    return (
      <span className="hn2-pro">
        <Ic n="lock" /> {RATES_PRO}
      </span>
    );
  if (r.rate.k === "with") return <span className="hn2-quiet">Rate on file</span>;
  return <span className="hn2-quiet">No rate posted</span>;
}
function Warm({ n }: { n: number }) {
  return (
    <span className={`hn2-warm${n ? "" : " none"}`} data-warm={n}>
      <Ic n="route" /> {warmWords(n)}
    </span>
  );
}
function Fresh({ on }: { on: boolean }) {
  return on ? <span className="hn2-new" role="img" aria-label="New this week" /> : null;
}

/** Add to targets on a role's row, or that its company is one already. A locked company opens first: its drawer says how. */
function TargetBtn({ r }: { r: HireRow }) {
  const { me } = useApp();
  const inPipe = useTargetIds().has(r.co.id);
  const deal = useDeal(r.co.id);
  const acts = useCoActs();
  const toast = useToast();
  if (r.co.locked) return null;
  const client = !!clientOf(me, r.co.id) && !isOpen(deal?.stage ?? "won");
  if (inPipe || client)
    return (
      <span className="m-btn m-btn-done m-btn-sm" data-in-pipe data-co-act="pipeline">
        <Ic n="check" />
        {client ? YOUR_CLIENT : dealWord(deal)}
      </span>
    );
  return (
    <button
      type="button"
      className="m-btn m-btn-secondary m-btn-sm"
      data-co-act="pipeline"
      disabled={acts.busy === r.co.id}
      onClick={(e) => (e.stopPropagation(), void acts.addPipe(r.co.id).then((a) => toast(a.message || addWords(me.pipeStart).added, !a.ok)))}
    >
      <Ic n="plus" />
      <AddWord />
    </button>
  );
}
/** The company's other open roles, each its own way into the same drawer. */
function MoreRoles({ xs, onOpen }: { xs: HireRow[]; onOpen: (r: HireRow) => void }) {
  return xs.length ? (
    <span className="hn2-more-r">
      {xs.map((x) => (
        <button key={x.key} type="button" data-hire-also={x.key} onClick={(e) => (e.stopPropagation(), onOpen(x))}>
          Also {x.title}
        </button>
      ))}
    </span>
  ) : null;
}

type RowProps = { r: HireRow; more: HireRow[]; free: boolean; /** Add to targets on the row. */ target: boolean; onOpen: (r?: HireRow) => void };
function Card({ r, more, free, target, onOpen }: RowProps) {
  return (
    <li className="hn2-card" data-hire-row={r.key} data-locked={r.co.locked || undefined}>
      <button type="button" className="hn2-card-b" onClick={() => onOpen()} aria-label={`${r.title}, ${r.co.said}. Open details`}>
        <span className="hn2-card-top">
          <Logo r={r} />
          <span className="hn2-card-t">
            <span className="hn2-co-line">
              <span className="hn2-co">{r.co.said}</span>
              {r.posted && <span className="hn2-when">{r.posted}</span>}
            </span>
            <span className="hn2-title">
              <Fresh on={r.fresh} />
              {r.title}
            </span>
          </span>
        </span>
        <span className="hn2-facts">
          {r.fn && <span className="hn2-fn">{r.fn}</span>}
          {r.work && <span data-hire-work>{r.work}</span>}
          <span>{r.hours ?? "Hours not listed"}</span>
          <RateText r={r} free={free} />
        </span>
        <span className="hn2-card-foot">
          <Warm n={r.warm} />
        </span>
      </button>
      {target && (
        <span className="hn2-card-t2">
          <MoreRoles xs={more} onOpen={onOpen} />
          <TargetBtn r={r} />
        </span>
      )}
    </li>
  );
}

function TableRow({ r, more, free, target, onOpen }: RowProps) {
  return (
    <tr className="hn2-tr" data-hire-row={r.key} data-locked={r.co.locked || undefined} onClick={() => onOpen()}>
      <td>
        <span className="hn2-cell-role">
          <Logo r={r} />
          <span className="hn2-card-t">
            <button type="button" className="hn2-title hn2-linkish" onClick={(e) => (e.stopPropagation(), onOpen())}>
              <Fresh on={r.fresh} />
              <span className="hn2-ell">{r.title}</span>
            </button>
            <span className="hn2-co">
              {r.co.said}
              {r.work ? <span data-hire-work>{` \u00b7 ${r.work}`}</span> : null}
              {r.posted ? <> {"\u00b7 "}<span className="hn2-day">{r.posted}</span></> : null}
            </span>
            {target && <MoreRoles xs={more} onOpen={onOpen} />}
          </span>
        </span>
      </td>
      <td>{r.fn && <span className="hn2-fn">{r.fn}</span>}</td>
      <td>{r.hours ?? "Not listed"}</td>
      <td>
        <RateText r={r} free={free} />
      </td>
      <td>
        <Warm n={r.warm} />
      </td>
      {target && (
        <td className="hn2-t-act">
          <TargetBtn r={r} />
        </td>
      )}
    </tr>
  );
}

/* ---------- the function sheet (phone) ---------- */

/** Save as alert's panel over the page: Escape and a tap outside close it, focus stays in it and goes back to the button. */
function AlertScrim({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useDialog(onClose);
  return (
    <div className="m-scrim ui3 u3 hn2-scrim hn2-ascrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="hn2-abox" role="dialog" aria-modal="true" aria-label="Save as alert">
        {children}
      </div>
    </div>
  );
}

function FnSheet({ picked, counts, all, onDone, onClose }: { picked: string[]; counts: Record<string, number>; all: number; onDone: (fns: string[]) => void; onClose: () => void }) {
  const ref = useDialog(onClose);
  const [on, setOn] = useState<string[]>(picked);
  // The functions are apart (a role has one), so the roles picked are the sum of their numbers.
  const n = on.length ? on.reduce((a, f) => a + (counts[f] ?? 0), 0) : all;
  const flip = (f: string) => setOn((xs) => (xs.includes(f) ? xs.filter((x) => x !== f) : HIRE_FUNCTIONS.filter((x) => x === f || xs.includes(x))));
  return (
    <div className="m-scrim ui3 u3 hn2-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet hn2-sheet" role="dialog" aria-modal="true" aria-labelledby="hn2-fn-h" data-fn-sheet>
        <div className="hn2-sheet-h">
          <h2 className="m-h3" id="hn2-fn-h">
            Function
          </h2>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        <div className="hn2-pills" role="group" aria-label="Functions">
          <button type="button" className="hn2-pill" aria-pressed={!on.length} onClick={() => setOn([])}>
            All <span className="hn2-n">{all.toLocaleString("en-US")}</span>
          </button>
          {HIRE_FUNCTIONS.map((f) => (
            <button key={f} type="button" className="hn2-pill" aria-pressed={on.includes(f)} onClick={() => flip(f)} data-fn={f}>
              {f} <span className="hn2-n">{(counts[f] ?? 0).toLocaleString("en-US")}</span>
            </button>
          ))}
        </div>
        <div className="hn2-sheet-acts">
          <button type="button" className="m-btn m-btn-secondary" onClick={() => setOn([])}>
            Clear
          </button>
          <button type="button" className="m-btn m-btn-primary" onClick={() => onDone(on)} data-autofocus data-fn-show>
            Show {n.toLocaleString("en-US")} {n === 1 ? "role" : "roles"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- the company drawer ---------- */

function Section({ tab, head, children, id }: { tab: string; head?: ReactNode; children: ReactNode; id: string }) {
  return (
    <section className="m-panel m-tabbed hn2-sec" aria-labelledby={`${id}-h`}>
      <p className="m-eyebrow tab">{tab}</p>
      {head ? (
        <h3 className="m-h3" id={`${id}-h`}>
          {head}
        </h3>
      ) : (
        <h3 className="sr-only" id={`${id}-h`}>
          {tab}
        </h3>
      )}
      {children}
    </section>
  );
}
function BoneRows({ n = 2 }: { n?: number }) {
  return (
    <div className="hn2-bonerows" aria-hidden="true">
      <span className="hn2-bone lg" style={{ width: "62%" }} />
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="hn2-bonerow">
          <span className="hn2-bone round" />
          <span className="hn2-card-t">
            <span className="hn2-bone" style={{ width: "50%" }} />
            <span className="hn2-bone" style={{ width: "32%" }} />
          </span>
        </span>
      ))}
    </div>
  );
}
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

function Drawer({
  row,
  member,
  free,
  capped,
  draftWords,
  onClose,
  onDraft,
  onRefer,
  onOpenCompany,
}: {
  row: HireRow;
  member: string;
  free: boolean;
  /** The trial's daily opens are used: a locked company says so where its Open button is. */
  capped: boolean;
  /** The one next step's own words ("Ask Priya", "Write to Ivo", "Follow up"). */
  draftWords: string;
  onClose: () => void;
  onDraft: (rec: CompanyRec, roleKey: string) => void;
  onRefer: (pub: string, roleKey: string) => void;
  onOpenCompany: (pub: string, roleKey: string) => void;
}) {
  const ref = useDialog(onClose);
  const [d, setD] = useState<HireCompany | null>(() => keptCompany(member, row.co.id));
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    void fetchCompany(row.co.id, () => live).then((got) => {
      if (!live) return;
      if (got) {
        keepCompany(member, got);
        setD(got);
      } else if (!keptCompany(member, row.co.id)) setFailed(true);
    });
    return () => void (live = false);
  }, [row.co.id, member, tries]);
  const role = d?.roles.find((x) => x.key === row.key) ?? row;
  const name = row.co.name ?? row.co.said;
  const into = row.co.locked ? "this company" : name;
  const facts = (d?.facts ?? row.co.facts).join(" \u00b7 ");
  const rec = useMemo(() => (d?.rec ? unpackCompany(d.rec) : null), [d]);
  const posted = role.dated;
  return (
    <div className="m-scrim ui3 u3 hn2-scrim hn2-dscrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet hn2-drawer" role="dialog" aria-modal="true" aria-labelledby="hn2-d-h" data-hire-drawer={row.co.id} data-ready={d ? "1" : undefined}>
        <div className="hn2-d-head">
          <Logo r={row} s={48} />
          <div className="hn2-card-t">
            <h2 className="hn2-d-name" id="hn2-d-h">
              {name}
            </h2>
            {facts && <p className="hn2-d-facts">{facts}</p>}
          </div>
          <button type="button" className="m-iconbtn plain hn2-d-x" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        <div className="hn2-d-body">
          <Section tab="Open role" head={role.title} id="hn2-role">
            <div className="hn2-d-chips">
              {role.fn && <span className="hn2-fn">{role.fn}</span>}
              {role.work && <span className="hn2-chip" data-hire-work>{role.work}</span>}
              <span className="hn2-chip">{role.hours ?? "Hours not listed"}</span>
              <span className="hn2-chip line">
                <RateText r={role} free={free} />
              </span>
              {posted && <span className="hn2-chip">{posted}</span>}
            </div>
            {role.posting && (
              <a className="hn2-d-link" href={role.posting} target="_blank" rel="noopener noreferrer">
                Read the job posting
              </a>
            )}
            {role.ask && (
              <p className="hn2-d-facts" data-ask-company>
                {role.ask}
              </p>
            )}
          </Section>

          {failed && !d ? (
            <section className="m-panel m-tabbed hn2-sec" aria-labelledby="hn2-d-err-h" data-hire-error>
              <p className="m-eyebrow tab">Details</p>
              <h3 className="m-h3" id="hn2-d-err-h">
                {row.co.locked ? "This company's details did not load" : `${name}'s details did not load`}
              </h3>
              <button type="button" className="m-btn m-btn-secondary" onClick={() => setTries((x) => x + 1)}>
                Try again
              </button>
            </section>
          ) : (
            <>
              <Section tab="Your ways in" head={d ? (d.ways.n ? `${d.ways.n.toLocaleString("en-US")} ${d.ways.n === 1 ? "way" : "ways"} into ${into}` : `No way into ${into} yet`) : undefined} id="hn2-ways">
                {!d ? (
                  <BoneRows />
                ) : d.ways.rows.length ? (
                  <ul className="hn2-people">
                    {d.ways.rows.map((w) => (
                      <li key={w.key}>
                        <span className="hn2-av" aria-hidden="true">
                          {initials(w.name)}
                        </span>
                        <span className="hn2-card-t">
                          <span className="hn2-p-name">{w.name}</span>
                          <span className="hn2-p-sub">
                            {w.google && <span className="hn2-g" role="img" aria-label="Google" />}
                            {w.sub}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : d.ways.n && row.co.locked ? (
                  <p className="m-sub">Their names open with the company on Pro.</p>
                ) : null}
              </Section>
              <Section
                tab="Hiring history"
                head={d ? (d.history.n ? `${d.history.n.toLocaleString("en-US")} fractional ${d.history.n === 1 ? "hire" : "hires"}${d.history.since ? ` since ${d.history.since}` : ""}` : "No past fractional hires on file") : undefined}
                id="hn2-hist"
              >
                {!d ? (
                  <BoneRows />
                ) : d.history.rows.length ? (
                  <ul className="hn2-people">
                    {d.history.rows.map((h) => (
                      <li key={h.key}>
                        <span className="hn2-av sq" aria-hidden="true">
                          {initials(h.title)}
                        </span>
                        <span className="hn2-card-t">
                          <span className="hn2-p-name">{h.title}</span>
                          {h.sub && <span className="hn2-p-sub">{h.sub}</span>}
                        </span>
                        {h.when && <span className="hn2-p-when">{h.when}</span>}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Section>
              <Section tab="Who decides" head={d ? (d.decides.n ? `${d.decides.n.toLocaleString("en-US")} ${d.decides.n === 1 ? "person" : "people"} at ${into} on file` : `Nobody at ${into} on file yet`) : undefined} id="hn2-who">
                {!d ? (
                  <BoneRows />
                ) : d.decides.rows.length ? (
                  <ul className="hn2-people">
                    {d.decides.rows.map((p) => (
                      <li key={p.key}>
                        <span className="hn2-av" aria-hidden="true">
                          {p.name ? initials(p.name) : "?"}
                        </span>
                        <span className="hn2-card-t">
                          <span className="hn2-p-name">{p.name ?? "Name on file"}</span>
                          {p.title && <span className="hn2-p-sub">{p.title}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : d.decides.n && row.co.locked ? (
                  <p className="m-sub">Names open with the company.</p>
                ) : null}
              </Section>
            </>
          )}
        </div>
        <div className="hn2-d-acts">
          {row.co.locked && capped && <p className="hn2-d-cap">{cappedCount()}</p>}
          {!row.co.locked && (
            <button type="button" className="m-btn m-btn-primary hn2-wide" disabled={!rec} onClick={() => rec && onDraft(rec, row.key)} data-hire-draft>
              {draftWords}
            </button>
          )}
          <button type="button" className={`m-btn ${row.co.locked ? "m-btn-primary hn2-wide" : "m-btn-secondary"}`} onClick={() => onOpenCompany(row.co.id, row.key)} data-hire-open>
            Open company
          </button>
          <button type="button" className="m-btn m-btn-secondary" onClick={() => onRefer(row.co.id, row.key)} data-hire-refer>
            Refer a peer
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- the page ---------- */

/** What the list opens on: the member's last ask here, the address's functions, else their own function. */
function openingAsk(c: ReturnType<typeof useApp>): { ask: HireAsk; byDefault: boolean } {
  const last = lastAskOf(c.me.id);
  if (last) return { ask: last, byDefault: false };
  const fromTable = (c.table?.filters?.fn ?? []).filter((f) => HIRE_FUNCTIONS.includes(f));
  if (fromTable.length) return { ask: { ...NO_ASK, fns: fromTable }, byDefault: false };
  // The first visit opens on the member's own function (as Hiring now always has), unless the address asks for every
  // function (af=1, a saved list of every function).
  const mine = namedFn(c.me.function);
  if (!mine || !HIRE_FUNCTIONS.includes(mine) || c.table?.allFns) return { ask: NO_ASK, byDefault: false };
  return { ask: { ...NO_ASK, fns: [mine] }, byDefault: true };
}
/** The list asked for, as the short choices Back and a reload keep (app/ui/place.ts). */
const askOut = (a: HireAsk): string[] => [`q:${a.q}`, `s:${a.sort}`, ...a.fns.map((f) => `f:${f}`), ...a.chips.map((x) => `c:${x}`)];
const askIn = (l: string[]): HireAsk => {
  const of = (k: string) => l.filter((x) => x.startsWith(k)).map((x) => x.slice(2));
  return cleanAsk({ q: of("q:")[0] ?? "", sort: of("s:")[0], fns: of("f:"), chips: of("c:") });
};
/** How many roles the list opens on, before it is open: the tab's number is the list's own. Null while it is not known. */
export function useRoleCount(): number | null {
  const c = useApp();
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    let still = true;
    const { ask, byDefault } = openingAsk(c);
    void (async () => {
      let a = await fetchHiring(ask, 0, 1, () => still);
      if (a && byDefault && a.total === 0) a = await fetchHiring(NO_ASK, 0, 1, () => still);
      if (still && a) setN(a.total);
    })();
    return () => void (still = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.me.function]);
  return n;
}

/**
 * `embedded`: Crystal Ball's Role posted (owner, Dec 22, 2026): the same list, search, functions, alerts and drawer inside
 * that page, each company once with its other roles under it, and Add to targets on each. `onAnswer`: the list as the
 * server gave it, so the tab's count is the list's own.
 */
export function HiringNow({ embedded = false, onAnswer }: { embedded?: boolean; onAnswer?: (a: HireAnswer) => void } = {}) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const me = c.me;
  const live = ui.me;
  const member = me.id;
  const wide = useMedia("(min-width: 900px)");

  /** The page opened on the member's own function by itself (not by their pick): an empty one gives way to every function. */
  const byDefault = useRef(false);
  const [askWords, setAskWords] = usePlace<string[]>("roles.ask", () => {
    const a = openingAsk(c);
    byDefault.current = a.byDefault;
    return askOut(a.ask);
  });
  const ask = useMemo(() => askIn(askWords), [askWords]);
  const askNow = useRef(ask);
  askNow.current = ask;
  const setAskRaw = useCallback((x: HireAsk | ((was: HireAsk) => HireAsk)) => setAskWords(askOut((askNow.current = typeof x === "function" ? x(askNow.current) : x))), [setAskWords]);
  const [typed, setTyped] = usePlace<string>("roles.q", ask.q);
  const [load, setLoad] = useState<Load>(() => {
    const k = keptFor(member, ask);
    return k ? { k: "ok", ans: k.ans, rows: k.rows } : { k: "wait" };
  });
  const [more, setMore] = useState(false);
  const [tries, setTries] = useState(0);
  const [sheet, setSheet] = useState<"fn" | "alert" | null>(null);
  // The role whose drawer is open. Back from its company's page opens the same drawer again.
  const [openKey, setOpenKey] = usePlace<string | null>("roles.open", null, { sheet: true });
  const openRow = useRef<HireRow | null>(null);
  const setOpen = (r: HireRow | null) => ((openRow.current = r), setOpenKey(r?.key ?? null));
  const open = openKey ? (openRow.current?.key === openKey ? openRow.current : load.k === "ok" ? load.rows.find((r) => r.key === openKey) ?? null : null) : null;
  const [note, setNote] = useState<{ rec: CompanyRec; roleKey: string } | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const openRec = useRecord(open && !open.co.locked ? open.co.id : null);
  const openDeal = useDeal(open?.co.id);
  const [pass, setPass] = useState<{ pub: string; roleKey: string } | null>(null);
  const [alertDone, setAlertDone] = useState(false);
  const restored = useRef<number | null>(keptFor(member, ask)?.scroll ?? null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const setAsk = useCallback(
    (next: Partial<HireAsk>) =>
      setAskRaw((a) => {
        byDefault.current = false;
        const n = cleanAsk({ ...a, ...next });
        setLastAsk(member, n);
        return askKey(n) === askKey(a) ? a : n;
      }),
    [member],
  );

  // The search asks a moment after the last key.
  useEffect(() => {
    if (typed.replace(/\s+/g, " ").trim() === ask.q) return;
    const t = setTimeout(() => setAsk({ q: typed }), TYPE_WAIT_MS);
    return () => clearTimeout(t);
  }, [typed, ask.q, setAsk]);

  // Read the list for this ask: what this tab kept draws at once, the server's answer follows.
  useEffect(() => {
    let still = true;
    const k = keptFor(member, ask);
    if (k) setLoad({ k: "ok", ans: k.ans, rows: k.rows });
    else setLoad((l) => (l.k === "ok" ? l : { k: "wait" }));
    const n = k ? Math.min(Math.max(k.rows.length, HIRE_PAGE), AGAIN_MAX) : HIRE_PAGE;
    void fetchHiring(ask, 0, n, () => still).then((ans) => {
      if (!still) return;
      if (ans && byDefault.current && ans.total === 0 && !ask.q && !ask.chips.length) {
        byDefault.current = false;
        return setAskRaw(NO_ASK);
      }
      if (ans) setLoad({ k: "ok", ans, rows: ans.rows });
      else if (!k) setLoad({ k: "fail" });
    });
    return () => void (still = false);
  }, [ask, member, tries]);

  // Keep the page for Back: its rows, its ask and where it was scrolled.
  useEffect(() => {
    if (load.k !== "ok") return;
    keep(member, { ask, ans: load.ans, rows: load.rows, scroll: restored.current ?? scroller().get() });
    if (restored.current !== null) {
      const y = restored.current;
      restored.current = null;
      requestAnimationFrame(() => scroller().set(y));
    }
  }, [load, ask, member]);
  useEffect(() => {
    const onScroll = () => {
      const l = loadRef.current;
      if (l.k === "ok") keep(member, { ask, ans: l.ans, rows: l.rows, scroll: scroller().get() });
    };
    const main = document.getElementById("tp-page");
    window.addEventListener("scroll", onScroll, { passive: true });
    main?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      main?.removeEventListener("scroll", onScroll);
    };
  }, [ask, member]);

  const showMore = async () => {
    if (load.k !== "ok" || load.ans.next === null || more) return;
    setMore(true);
    const got = await fetchHiring(ask, load.ans.next, HIRE_PAGE);
    setMore(false);
    if (!got) return toast("More roles did not load. Try again.", true);
    setLoad((l) => (l.k === "ok" && askKey(ask) === got.key ? { k: "ok", ans: got, rows: [...l.rows, ...got.rows] } : l));
  };

  /* ----- Save as alert (today's "role posted" list alert) ----- */
  const here = hirePlace(ask);
  const saved: SavedViewRec | null = (me.savedViews ?? []).find((v) => v.place === here) ?? null;
  const alertOn = alertDone || (!!saved && (saved.alert ? saved.alert.on : saved.email));
  useEffect(() => setAlertDone(false), [here]);
  const saveAlert = async (name: string, slack: boolean) => {
    if (saved) {
      const r = await ui.act({ type: "savedView", op: "alert", id: saved.id, list: { alert: { on: true, email: true, slack } } }, { quiet: true });
      if (!r.ok) return false;
      if (name !== saved.name) await ui.act({ type: "savedView", op: "rename", id: saved.id, name }, { quiet: true });
      toast(r.message || "Saved.");
    } else {
      const r = await ui.act(alertSaveBody({ ask, icp: me.icp, name, slack }), { quiet: true });
      if (!r.ok) return false;
      toast(r.message || "Merlin tells you when a role like these is posted.");
    }
    setAlertDone(true);
    void c.refresh();
    return true;
  };
  const alertOff = async () => {
    if (!saved) return true;
    const r = await ui.act({ type: "savedView", op: "alert", id: saved.id, list: { alert: { on: false } } }, { quiet: true });
    if (!r.ok) return false;
    toast(r.message || "Alert off.");
    setAlertDone(false);
    void c.refresh();
    return true;
  };
  const otherAlert = async (v: SavedViewRec, on: boolean) => {
    const r = await ui.act({ type: "savedView", op: "alert", id: v.id, list: { alert: { on } } }, { quiet: true, silentError: true });
    if (!r.overtaken) toast(r.message || (on ? "Alert on." : "Alert off."), !r.ok);
    if (r.ok) void c.refresh();
  };

  /* ----- Draft outreach: Merlin's open-role move, about this role alone ----- */
  const noteMove = useMemo(() => {
    if (!note) return null;
    const co = { ...note.rec, engagements: note.rec.engagements.filter((x) => !isOpenRole(x) || x.id === note.roleKey) };
    const row = { id: note.rec.id, kinds: ["role" as const], lines: [] };
    const built = buildMove(co, row, undefined, live);
    // The member picked this role: Merlin's best-move rule (a leader's opening in their own function, lib/roleLevel.ts) can
    // pass it over, but Draft outreach still drafts to it, so the button never does nothing.
    const role = co.engagements.find((x) => x.id === note.roleKey);
    // With nobody on file there (often a role outside the member's function), the role itself is the way in: its note is
    // the reply to the posting, never an empty sheet.
    const mv = !built.open && role && !co.hidden ? { ...built, open: roleWay(role, co), hiring: true, ...(built.way.kind === "none" ? { way: roleWay(role, co) } : {}) } : built;
    // The way in can be one with no note of its own (a seat holder not on Merlin): the role itself still has one.
    const out = NOTE_DOS.has(mv.do) || !mv.open ? mv : { ...mv, do: "reply" as const, title: role?.noLink ? "Ask about the open role" : "Reply to the open role" };
    // A role in another function: the note is written for the role's function, the member's own proof kept (lib/moves.ts).
    return role ? roleMoveFor(out, co, role, live, row) : out;
  }, [note, live]);

  const ans = load.k === "ok" ? load.ans : null;
  const rows = load.k === "ok" ? load.rows : [];
  const free = !!ans?.free;
  useEffect(() => {
    if (ans) onAnswer?.(ans);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ans]);
  // Each company once: its first role leads, its others are under it.
  const cos = useMemo(() => {
    const by = new Map<string, HireRow[]>();
    for (const r of rows) by.set(r.co.id, [...(by.get(r.co.id) ?? []), r]);
    return embedded ? [...by.values()] : rows.map((r) => [r]);
  }, [rows, embedded]);
  const every = ans?.every ?? null;
  const byFn = ans?.byFn ?? {};
  const pickFn = (f: string | null) => setAsk({ fns: f === null ? [] : ask.fns.includes(f) ? ask.fns.filter((x) => x !== f) : [...ask.fns, f] });
  const flipChip = (k: HireChip) => setAsk({ chips: ask.chips.includes(k) ? ask.chips.filter((x) => x !== k) : [...ask.chips, k] });
  const clearAll = () => (setTyped(""), setAsk({ q: "", fns: [], chips: [] }));

  const sortBox = (
    <label className="hn2-select">
      <span className="hn2-select-k">Sort:</span>
      <select value={ask.sort} onChange={(e) => setAsk({ sort: e.target.value as HireSort })} data-hire-sort>
        {HIRE_SORTS.map((s) => (
          <option key={s.key} value={s.key}>
            {s.label}
          </option>
        ))}
      </select>
      <Ic n="down" />
    </label>
  );
  const quick = (
    <div className="hn2-quick" role="group" aria-label="Quick filters">
      {HIRE_CHIPS.filter((x) => x.key !== "warm" || ans?.paths !== false).map((x) => (
        <button key={x.key} type="button" className="hn2-qbtn" aria-pressed={ask.chips.includes(x.key)} onClick={() => flipChip(x.key)} data-quick={x.key}>
          {x.label}
        </button>
      ))}
      <button type="button" className="hn2-qbtn hn2-alert-b" aria-pressed={alertOn} onClick={() => setSheet("alert")} data-hire-alert>
        <Ic n="bell" /> {alertOn ? "Alert on" : "Save as alert"}
      </button>
    </div>
  );

  const body = (
    <>
      <div className={`hn2-wrap${embedded ? " hn2-in" : ""}`}>
        <header className="hn2-head">
          <div>
            {embedded ? (
              <h2 className="hn2-h1" data-hire-count={every ?? undefined}>
                {every === null ? <span className="hn2-bone xl" aria-label="Open roles" /> : rolesWords(every)}
              </h2>
            ) : (
              <>
                <p className="hn2-eyebrow">Hiring now</p>
                <h1 className="hn2-h1" tabIndex={-1} data-hire-count={every ?? undefined}>
                  {every === null ? <span className="hn2-bone xl" aria-label="Open roles" /> : rolesWords(every)}
                </h1>
              </>
            )}
          </div>
          <label className="hn2-search">
            <Ic n="search" />
            <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search roles or companies" aria-label="Search roles or companies" data-hire-search />
            {typed && (
              <button type="button" className="hn2-search-x" aria-label="Clear search" onClick={() => (setTyped(""), setAsk({ q: "" }))}>
                <Ic n="x" />
              </button>
            )}
          </label>
        </header>

        {free && (
          <section className="m-panel m-tabbed hn2-free am" aria-labelledby="hn2-free-h" data-hire-free>
            <p className="m-eyebrow tab gold">Free plan</p>
            <h2 className="m-h3" id="hn2-free-h">
              Company names and rates are on Pro
            </h2>
            <button type="button" className="m-btn m-btn-primary hn2-wide" onClick={() => openPlans("locked")}>
              Upgrade to Pro
            </button>
          </section>
        )}

        {wide ? (
          <div className="hn2-controls wide">
            <p className="hn2-label" id="hn2-fn-l">
              Function
            </p>
            <div className="hn2-pills" role="group" aria-labelledby="hn2-fn-l">
              <button type="button" className="hn2-pill" aria-pressed={!ask.fns.length} onClick={() => pickFn(null)}>
                All {ans && <span className="hn2-n">{ans.all.toLocaleString("en-US")}</span>}
              </button>
              {HIRE_FUNCTIONS.map((f) => (
                <button key={f} type="button" className="hn2-pill" aria-pressed={ask.fns.includes(f)} onClick={() => pickFn(f)} data-fn={f}>
                  {f} {ans && <span className="hn2-n">{(byFn[f] ?? 0).toLocaleString("en-US")}</span>}
                </button>
              ))}
            </div>
            <div className="hn2-row">
              {sortBox}
              {quick}
            </div>
          </div>
        ) : (
          <div className="hn2-controls">
            <div className="hn2-row two">
              <button type="button" className="hn2-select" onClick={() => ans && setSheet("fn")} aria-haspopup="dialog" data-hire-fn>
                <span className="hn2-select-k">Function:</span>
                <span className="hn2-select-v">{fnPickWords(ask.fns)}</span>
                <Ic n="down" />
              </button>
              {sortBox}
            </div>
            {quick}
          </div>
        )}

        {load.k === "wait" ? (
          <HireBones />
        ) : load.k === "fail" ? (
          <section className="m-panel m-tabbed hn2-msg" aria-labelledby="hn2-err-h" data-hire-error>
            <p className="m-eyebrow tab">Role posted</p>
            <h2 className="m-h3" id="hn2-err-h">
              Open roles did not load
            </h2>
            <button type="button" className="m-btn m-btn-primary hn2-wide" onClick={() => (setLoad({ k: "wait" }), setTries((x) => x + 1))}>
              Try again
            </button>
          </section>
        ) : !rows.length ? (
          <section className="m-panel m-tabbed hn2-msg" aria-labelledby="hn2-none-h" data-hire-empty>
            <p className="m-eyebrow tab">No matches</p>
            <h2 className="m-h3" id="hn2-none-h">
              {emptyWords(ask)}
            </h2>
            {(ask.q || ask.fns.length > 0 || ask.chips.length > 0) && (
              <button type="button" className="m-btn m-btn-primary hn2-wide" onClick={clearAll}>
                Clear filters
              </button>
            )}
          </section>
        ) : wide ? (
          <div className="hn2-table-box">
            <table className="hn2-table" aria-label="Open roles">
              <thead>
                <tr>
                  <th scope="col">Role, company and posted day</th>
                  <th scope="col">Function</th>
                  <th scope="col">Hours</th>
                  <th scope="col">Posted rate</th>
                  <th scope="col">Your best way in</th>
                  {embedded && (
                    <th scope="col">
                      <span className="sr-only"><AddWord /></span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {cos.map(([r, ...more]) => (
                  <TableRow key={r.key} r={r} more={more} free={free} target={embedded} onOpen={(x) => setOpen(x ?? r)} />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="hn2-list" aria-label="Open roles">
            {cos.map(([r, ...more]) => (
              <Card key={r.key} r={r} more={more} free={free} target={embedded} onOpen={(x) => setOpen(x ?? r)} />
            ))}
          </ul>
        )}

        {ans && rows.length > 0 && (
          <div className={`hn2-foot${wide ? " wide" : ""}`}>
            <p className="hn2-showing" data-hire-showing>
              {showingWords(rows.length, ans.total)}
            </p>
            {ans.next !== null && (
              <button type="button" className="m-btn m-btn-secondary hn2-more" onClick={() => void showMore()} aria-busy={more || undefined} disabled={more} data-hire-more>
                Show more roles
              </button>
            )}
          </div>
        )}
      </div>

      {sheet === "fn" && ans && <FnSheet picked={ask.fns} counts={byFn} all={ans.all} onClose={() => setSheet(null)} onDone={(fns) => (setSheet(null), setAsk({ fns }))} />}
      {sheet === "alert" && (
        <AlertScrim onClose={() => setSheet(null)}>
          <AlertPanel
            key={here}
            title={alertTitle(ask.fns)}
            defaultName={alertName(ask.fns)}
            keeps={alertKeeps(ask.fns)}
            existing={saved}
            others={roleLists(me.savedViews ?? [], here)}
            first={false}
            free={free}
            onSave={saveAlert}
            onOff={alertOff}
            onOther={(v, on) => void otherAlert(v, on)}
            onClose={() => setSheet(null)}
            onSlack={() => c.openPage("integrations")}
            onAlerts={() => c.openPage("alerts")}
          />
        </AlertScrim>
      )}
      {open && (
        <Drawer
          key={`drawer:${open.key}`}
          row={open}
          member={member}
          free={free}
          capped={proOpensUsed(me)}
          // Named on the trial but not opened yet: the note about this role, never a second "Open the company".
          draftWords={(openRec?.wayIn.kind === "locked" ? null : stepWords(openRec, openDeal)) ?? "Write a note"}
          onClose={() => (note || step || pass ? undefined : setOpen(null))}
          // Someone the member knows, an introducer, or a deal under way: the same step every page opens. Else the note about this role.
          onDraft={(rec, roleKey) => (openRec && (pastTarget(openDeal) || askedOf(openDeal) || ["know", "intro"].includes(openRec.wayIn.kind)) ? setStep(rec.id) : setNote({ rec, roleKey }))}
          onRefer={(pub, roleKey) => setPass({ pub, roleKey })}
          onOpenCompany={(pub, roleKey) => c.openCompany(pub, roleKey)}
        />
      )}
      {step && <NextStepSheet key={`step:${step}`} id={step} rec={openRec} onClose={() => setStep(null)} />}
      {note && noteMove && (
        <NoteSheet
          key={`note:${note.roleKey}`}
          m={noteMove}
          row={{ id: note.rec.id, kinds: ["role"], lines: [] }}
          me={live}
          onClose={() => setNote(null)}
          onSent={(ch, help) => {
            if (ch !== "merlin") void markAsSent(toast, { type: "pipeline.sent", companyId: note.rec.id, from: "record", ...moveSent(noteMove), ...asAsk(help) });
            setNote(null);
            setOpen(null);
          }}
          onClaude={() => setNote(null)}
          sentLabel="Mark as sent"
        />
      )}
      {pass && <PassSheet key={`pass:${pass.roleKey}`} company={pass.pub} role={pass.roleKey} from="role" infos={c.infos} onClose={() => setPass(null)} />}
    </>
  );
  return embedded ? (
    <div className="hn2" data-role-posted>
      {body}
    </div>
  ) : (
    <PageShell template="list" className="hn2">
      {body}
    </PageShell>
  );
}
