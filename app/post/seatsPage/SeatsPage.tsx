"use client";

/**
 * Seats (Seats.dc.html, behind RN_UI2): a full-width workbench page with three tabs at its foot.
 *
 *   All seats                 every seat on file (the table listing seats: its filters, sort, address)
 *   Seats that ended lately   the same with "A seat ended in the last 90 days" on, newest end first
 *   Your seats                the member's own seats (the page "seats", so ?p=seats lands here)
 *
 * The page registry mounts it twice (shell/pages.tsx): in the table's place while the table lists
 * seats (`at="data"`), and as the page "seats" (`at="mine"`). Switching tabs moves the place, so the
 * address, the rail and the breadcrumb follow.
 *
 * First visit (no seat under the member's name yet): opening Seats lands on Your seats once a
 * visit, at Getting started's step 2, with Merlin's guesses to confirm in one tap.
 *
 * Phones keep today's pages: the card list for the data tabs, and today's Your seats (Seats.tsx),
 * under the same three tabs.
 */
import { Count, ListFailed, ListLoading } from "../loadState";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMore } from "../../ui/place";
import { IconPlus } from "../../ui/shared";
import { CardList } from "../Cards";
import { activeCount, endedTest, rowsFor } from "../model";
import { chipCount, seatsLine } from "@/lib/countRules";
import { Seats } from "../Seats";
import { PageStrip } from "../shell/PageStrip";
import { useApp } from "../shell/pages";
import { firstOf, ownOf } from "../firstVisit";
import { ENDED_MONTHS, endedFilters, sortEnded, tabOf, type SeatTab } from "./seatsModel";
import { SeatsData } from "./SeatsData";
import { YourSeats } from "./YourSeats";
import { openSeatView } from "./seatEdit";
import "../workbench/workbench.css";
import "./seatsPage.css";

const TITLE: Record<SeatTab, string> = { all: "All seats", ended: "Seats that ended lately", mine: "Your seats" };
/** A phone's tabs, short enough to sit side by side. */
const SHORT: Record<SeatTab, string> = { all: "All", ended: "Ended lately", mine: "Yours" };

/** The first visit lands on Your seats once per browser session (sessionStorage), never in a loop. */
const landedKey = (id: string) => `sp_landed_${id}`;
const landed = (id: string) => {
  try {
    return sessionStorage.getItem(landedKey(id)) === "1";
  } catch {
    return true;
  }
};
const markLanded = (id: string) => {
  try {
    sessionStorage.setItem(landedKey(id), "1");
  } catch {
    /* nothing to remember it in: no landing */
  }
};

export function SeatsPage({ at }: { at: "data" | "mine" }) {
  const c = useApp();
  const t = c.table;
  const tab = tabOf(at, t.filters);
  const seats = c.shell.seats;
  const [first] = useState(() => firstOf("seats", ownOf("seats", c.me, c.view, { seats: seats.length })).first);

  // First visit: the table's Seats lands on Your seats, once. Not in the new design, whose sidebar lists Your seats
  // on its own: there Seats always opens every seat (screen-by-screen audit, find: two items led to one page).
  useEffect(() => {
    if (at === "mine") return markLanded(c.me.id);
    if (!first || landed(c.me.id) || t.filters.endedWithin > 0 || c.me.ui3) return;
    markLanded(c.me.id);
    c.openSeats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counts = useMemo(() => {
    const all = rowsFor("engagements", c.infos);
    const ended = endedTest(ENDED_MONTHS, []);
    // No count of every seat (All shows none): only the scoped tabs are counted, and Ended lately only while it is under
    // half of every seat (lib/countRules.ts chipCount).
    return { all: null, ended: chipCount(all.filter(ended).length, all.length, false), mine: seats.length, total: all.length } as Record<SeatTab, number | null> & { total: number };
  }, [c.infos, seats.length]);

  // The list on screen for the open data tab, with the member's filters (the ideal client among them) applied.
  // All with nothing on says no number; with a filter, the ideal client or a search on it says the filtered list's own.
  const allScoped = activeCount(t.filters) + (t.filters.icp ? 1 : 0) > 0 || !!t.query?.trim();
  // Ended lately on its own (its filter the only one on) is a preset over every seat: narrow only (chipCount).
  const endedScoped = activeCount(t.filters) - 1 + (t.filters.icp ? 1 : 0) > 0 || !!t.query?.trim();
  const endedN = t.facets.ended?.[ENDED_MONTHS];
  const listN =
    at !== "data" || c.waiting || t.recordType !== "engagements"
      ? null
      : tab === "all"
        ? allScoped
          ? (t.facets.tabs?.[t.tab] ?? null)
          : null
        : tab === "ended"
          ? endedN === undefined
            ? null
            : chipCount(endedN, counts.total, endedScoped)
          : null;
  const go = (k: SeatTab) => {
    if (k === tab) return;
    if (k === "mine") return c.openSeats();
    const f = endedFilters(t.filters, k);
    if (at === "mine" || t.recordType !== "engagements" || t.tab === "hiring") {
      t.setRecordType("engagements");
      if (t.tab === "hiring") t.setTab("all");
      t.setFilters(f);
      return c.openPage("table");
    }
    t.setFilters(f);
  };
  const tabs = (
    <div role="tablist" aria-label="Seat tables" className="wb-bottom-tabs">
      {(["all", "ended", "mine"] as SeatTab[]).map((k) => (
        <button key={k} type="button" role="tab" aria-selected={k === tab} className={`wb-btab${k === tab ? " on" : ""}`} onClick={() => go(k)}>
          {c.phone ? <span aria-hidden>{SHORT[k]}</span> : TITLE[k]}
          {/* No count on All: a member never learns how many seats Merlin holds (owner decision 2026-12-13, lib/countRules.ts
              scopedCount). Ended lately and Yours are scoped sets: they say theirs, the filtered list's own number with
              filters on, never "18 of 166". */}
          {c.phone && <span className="sr-only">{TITLE[k]}</span>}
          {/* A wide Ended lately (over half of every seat, nothing else on) says no count either (chipCount). */}
          {(k === "mine" || (k === tab && listN != null) || (k === "ended" && (c.waiting || counts.ended != null))) && (
            <>
              {" · "}
              {k === tab && listN != null ? (
                <span className="num" data-seats-list={listN} title={seatsLine(listN)}>
                  {listN.toLocaleString("en-US")}
                </span>
              ) : (
                <Count n={c.waiting && k !== "mine" ? null : counts[k]} className="num" />
              )}
            </>
          )}
        </button>
      ))}
    </div>
  );
  const bottom = (status: ReactNode) => (
    <div className="wb-bottom">
      {tabs}
      {status}
    </div>
  );

  /* ----- phones: today's pages under the three tabs ----- */
  if (c.phone)
    return (
      <div className="sp-phone">
        {/* Your seats brings its own heading (Seats.tsx PageHead, with the way back): one heading, never two (audit 2026-12-09). */}
        {tab !== "mine" && <h1 className="lt-title lt-title-own">Seats<span className="sr-only">: {TITLE[tab]}</span></h1>}
        <div className="sp-phone-tabs">{tabs}</div>
        <PageStrip page="seats" own={seats.length} />
        {tab === "mine" ? (
          <Seats seats={seats} infos={c.infos} focus={c.shell.seatFocus} search={c.shell.seatSearch} back={c.shell.seatBack} />
        ) : (
          c.waiting ? <ListLoading line="Loading every seat" rows={3} shape="list" /> : <PhoneList ended={tab === "ended"} />
        )}
        {/* The main action in thumb reach, as on today's phone table. Not over Your seats' empty card, whose own field adds the first seat. */}
        {!(tab === "mine" && !seats.length) && (
          <button type="button" className="btn btn-volt tp-fab" onClick={() => c.openAdd(tab === "mine" ? { mine: true } : undefined)}>
            <IconPlus size={18} /> {tab === "mine" ? "Add a seat you held" : "Add what you know"}
          </button>
        )}
      </div>
    );

  return (
    <div className="wb sp">
      <h1 className="lt-title lt-title-own">{tab === "mine" ? "Your seats" : "Seats"}<span className="sr-only">: {TITLE[tab]}</span></h1>
      {tab === "mine" ? (
        <YourSeats bottom={bottom} />
      ) : c.waiting ? (
        <>
          {c.fullFailed ? <ListFailed what="Seats" retry={c.fullFailed} /> : <ListLoading line="Loading every seat" />}
          {bottom(null)}
        </>
      ) : (
        <SeatsData tab={tab} bottom={bottom} />
      )}
    </div>
  );
}

/** A phone's seats: the card list, as today, with Show more. */
function PhoneList({ ended }: { ended: boolean }) {
  const c = useApp();
  const t = c.table;
    const rows = useMemo(() => (ended && !t.sortPicked ? sortEnded(t.rows) : t.rows), [ended, t.sortPicked, t.rows]);
  const [limit, setLimit] = useMore("seats.rows", `${ended}|${t.tab}|${t.query ?? ""}|${JSON.stringify(t.filters)}`, 50);
  return (
    <div className="wb-phone">
      {ended && <p className="wb-icp-line">Seats that ended in the last 90 days. How long ago is free; the exact month opens with the company.</p>}
      <CardList type="engagements" rows={rows.slice(0, limit)} me={c.me} onOpen={(r) => (r.e?.yours ? openSeatView(c.openSeats, r.e.id) : c.openCompany(r.i.c.id, r.key))} tab={t.tab} />
      {rows.length > limit && (
        <button type="button" className="btn wb-more" onClick={() => setLimit((n) => n + 50)}>
          Show {Math.min(50, rows.length - limit)} more
        </button>
      )}
    </div>
  );
}
