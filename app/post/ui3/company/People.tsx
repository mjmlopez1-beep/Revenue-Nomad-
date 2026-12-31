"use client";

/**
 * People (approved mockup, Dec 22, 2026): ONE list of everyone at the company, once each: who decides, who the member knows
 * or who can introduce them, the fractionals there now and before. Each row is a name, one line on why they matter and one
 * quiet button. The name opens their card (email, phone, LinkedIn, the note), at the same prices and consent rules as ever;
 * a fractional's line opens their seat in full (claim it, confirm it, add who held it).
 */
import { peerAct } from "@/lib/paths/ties";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PipelineRec } from "@/lib/pipeline";
import type { CompanyRecord } from "@/lib/company/record";
import type { RouteView } from "@/lib/paths/types";
import type { CoInfo } from "../../model";
import { shown } from "../../model";
import { PeopleSection, RecordEnvProvider, SeatsSection, recordEnv } from "../../company/sections/Record";
import { openSeatView } from "../../seatsPage/seatEdit";
import { useMedia } from "../../hooks";
import { useApp } from "../../shell/pages";
import { ContactUnlock, Plus, Sheet, useUi } from "../../ui";
import { ENRICH_EMAIL } from "../../clay/Clay";
import { useAddThem } from "../AddConfirm";
import { ConnectContacts, HolderAct, HolderBtn, SeatAsk, refOf } from "../CompanyPeople";
import { hiringManager, picOf, hireFnOf, linkedInPeople, openRolesOf, seatWays, webLink, type CoPerson, type SeatLine, type SeatWay, peerLine } from "../coIntel";
import { Ic } from "../icons";
import { Av } from "../parts";
import { DraftBtn, PersonBtn, addInOf, cardCo, useEmailState, type PersonRef } from "../PersonCard";
import { creditsWord, earnAmt, earnMark, earnOf } from "../personModel";
import { HistoryWayRows } from "../../history/History";
import { PEOPLE_SHOWN, firstOf, peopleHead, peopleRows, sectionId, type PageRow } from "./pageModel";

const first = (n: string) => n.trim().split(/\s+/)[0] || n;

/** Everyone at the company in the page's order, who decides, and where to look when nobody does. */
export function peopleOf({ i, all, seats, routes, record, deal, fn }: { i: CoInfo; all: CoPerson[]; seats: SeatLine[]; routes: readonly RouteView[]; record: CompanyRecord | null; deal: PipelineRec | null; fn: string | null }) {
  const hidden = !!i.c.hidden;
  const hireFn = hireFnOf(i, fn);
  const hm = hiringManager(all, hireFn, shown(i.c.cells.employees), !!hireFn && openRolesOf(i).some((r) => r.own && r.fn === hireFn));
  const rows = peopleRows({ all, decides: hm.person, seats, routes, way: record?.wayIn ?? { nodes: [], route: null }, with: deal && deal.stage !== "reach" ? deal.to : null, hidden });
  const find = !hm.person && !hidden ? linkedInPeople(shown(i.c.cells.linkedin), hireFn && hireFn !== "Executive" ? hireFn : null) : null;
  return { hireFn, hm, rows, find };
}

export function PeopleCard({ i, name, record, routes, all, seats, fn, focus, deal, onAsk, onLocked, whole }: {
  i: CoInfo;
  name: string | null;
  record: CompanyRecord | null;
  routes: readonly RouteView[];
  /** Everyone there, leaders first. */
  all: CoPerson[];
  seats: SeatLine[];
  fn: string | null;
  /** A seat or a person the page was opened at: their row shows whatever its place. */
  focus: string | null;
  /** The member's deal there: whoever it is with is on the list too. */
  deal: PipelineRec | null;
  onAsk: (route: string) => void;
  onLocked: () => void;
  /** Opened in full from the card that sums it up (RN_LOOK5, look5/Company5.tsx): everyone at once, and its own way to close. */
  whole?: { onClose: () => void };
}) {
  const c = useApp();
  const ui = useUi();
  const [open, setOpen] = useState(!!whole);
  const [sheet, setSheet] = useState<{ k: "seats" | "people"; at: string | null } | null>(() => (focus && seats.some((s) => s.id === focus) ? { k: "seats", at: focus } : null));
  const hidden = !!i.c.hidden;
  const { hm, rows, find } = useMemo(() => peopleOf({ i, all, seats, routes, record, deal, fn }), [i, all, seats, routes, record, deal, fn]);
  const ways = useMemo(() => new Map(seatWays(seats, true).map((w) => [w.s.id, w])), [seats]);
  const atFocus = focus ? rows.findIndex((r) => r.x?.p?.id === focus || r.seat?.id === focus) : -1;
  const list = open ? rows : firstOf(rows, PEOPLE_SHOWN, atFocus);
  const mine = seats.filter((s) => s.you);
  const empty = seats.filter((s) => !s.you && s.holder === "nobody");
  const own = cardCo(i).own;
  const plus = hidden ? null : earnAmt(earnOf(c.me, { entity: "contact", field: "name", companyId: i.c.id, own }));
  // With no LinkedIn page on file, their website's front page (never a deep page that may have moved).
  const site = !hm.person && !hidden && !find ? webLink(shown(i.c.cells.website)) : null;
  if (hidden && !rows.length) return null;
  const knowsNobody = !hidden && !rows.some((r) => r.kind === "via" || r.route || r.x?.k);
  return (
    <section className="m-panel cop-card" id={sectionId("people")} aria-labelledby="co-people-h" data-co-people={rows.length}>
      <p className="m-eyebrow cop-label">People</p>
      <h2 className="cop-h2" id="co-people-h">
        {peopleHead(rows.length, name)}
      </h2>
      <SeatAsk i={i} seats={seats} />
      <ul className="cop-people">
        {list.map((r) => (
          <Row key={r.key} i={i} r={r} way={r.seat ? ways.get(r.seat.id) ?? null : null} onAsk={onAsk} onLocked={onLocked} onSeat={(id) => setSheet({ k: "seats", at: id })} onDetails={(id) => setSheet({ k: "people", at: id })} />
        ))}
      </ul>
      {whole ? (
        <button type="button" className="cop-all" aria-expanded onClick={whole.onClose} data-co-people-close>
          Show fewer
          <Ic n="down" />
        </button>
      ) : rows.length > PEOPLE_SHOWN + 1 ? (
        <button type="button" className="cop-all" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-co-all="people">
          {open ? "Show fewer" : `See all ${rows.length}`}
          <Ic n="down" />
        </button>
      ) : null}
      {/* Warm paths from the member's own history (app/post/history). Nothing with its switches off. */}
      {!hidden && !whole && <HistoryWayRows coId={i.c.id} />}
      {mine.length ? (
        <p className="cop-foot-l" data-co-mine>
          <span>
            Your seat: <b>{mine[0].what}</b>
          </span>
          <button type="button" className="cop-link" data-edit-seat={mine[0].id} onClick={() => openSeatView(ui.openSeats, mine[0].id)}>
            Edit your seat
          </button>
        </p>
      ) : null}
      {!hidden && (
        <div className="cop-foot">
          <button type="button" className="add" {...earnMark(plus, "Add a person")} onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })} data-co-add="person">
            + Add a person
            <Plus n={plus?.credits} />
          </button>
          <button type="button" className="add" {...earnMark(plus, "Add a seat")} onClick={() => ui.openAdd({ companyId: i.c.id, mode: "engagement" })} data-co-add="seat">
            + Add a seat
            <Plus n={plus?.credits} />
          </button>
          {find ? (
            <a className="cop-link" href={find} target="_blank" rel="noopener noreferrer" data-co-find>
              Find who decides on LinkedIn
            </a>
          ) : null}
          {site ? (
            <a className="cop-link" href={site} target="_blank" rel="noopener noreferrer">
              Look on their website
            </a>
          ) : null}
          {knowsNobody ? <ConnectContacts className="cop-link" /> : null}
          {seats.length ? (
            <button type="button" className="cop-link" onClick={() => setSheet({ k: "seats", at: null })} data-co-seats>
              {empty.length ? `${empty.length === 1 ? "1 seat has" : `${empty.length} seats have`} nobody named` : seats.length === 1 ? "See the seat in full" : `See ${seats.length === 2 ? "both" : `all ${seats.length}`} seats in full`}
            </button>
          ) : null}
        </div>
      )}
      {sheet && <RecordSheet i={i} at={sheet} onClose={() => setSheet(null)} />}
    </section>
  );
}

/** Every seat on file, in full. */
export const SeatsSheet = ({ i, at, onClose }: { i: CoInfo; at: string | null; onClose: () => void }) => <RecordSheet i={i} at={{ k: "seats", at }} onClose={onClose} />;

/** Every seat, or every person, in full: claim it, confirm it, fix it, report it, add who held it. The record's own parts. */
function RecordSheet({ i, at, onClose }: { i: CoInfo; at: { k: "seats" | "people"; at: string | null }; onClose: () => void }) {
  const c = useApp();
  const touch = useMedia("(hover: none) and (pointer: coarse)");
  const phone = useMedia("(max-width: 719px)");
  const env = recordEnv(i, { touch, phone, contact: c.view.contact ?? null });
  const box = useRef<HTMLDivElement>(null);
  // Opened at one seat or one person: theirs is what shows.
  useEffect(() => {
    if (at.at) requestAnimationFrame(() => box.current?.querySelector(`[id="tp-d-${CSS.escape(at.at!)}"]`)?.scrollIntoView({ block: "start" }));
  }, [at]);
  return (
    <Sheet title={at.k === "seats" ? "Fractional seats" : "Each person"} onClose={onClose} dialog className="cop-sheet">
      <RecordEnvProvider env={env}>
        <div ref={box} data-co-sheet={at.k}>
          {at.k === "seats" ? <SeatsSection i={i} focus={at.at} title="Seats on file" /> : <PeopleSection i={i} title="People on file" />}
        </div>
      </RecordEnvProvider>
    </Sheet>
  );
}

export function Row({ i, r, way, onAsk, onLocked, onSeat, onDetails }: { i: CoInfo; r: PageRow; way: SeatWay | null; onAsk: (route: string) => void; onLocked: () => void; onSeat: (id: string) => void; onDetails: (id: string) => void }) {
  const s = r.seat;
  const ref: PersonRef | null = r.x ? { ...refOf(i, r.x), ...(r.x.p ? { onDetails: () => onDetails(r.x!.p!.id) } : {}) } : r.kind === "via" ? { companyId: null, label: r.label, named: true, sub: r.why } : null;
  // One person, one picture: the same as in the way in above and on their card (coIntel.ts picOf).
  const face = <Av name={r.name ?? ""} s={40} hid={!r.name} pic={s && r.name ? s.e.holderPic : picOf(i, r.name)} />;
  const who = ref ? (
    <PersonBtn r={ref} className="cop-who">
      {face}
      <b>{r.label}</b>
    </PersonBtn>
  ) : way ? (
    <HolderBtn i={i} w={way} onRecord={onLocked} className="cop-who">
      {face}
      <b>{r.label}</b>
    </HolderBtn>
  ) : (
    <span className="cop-who">
      {face}
      <b>{r.label}</b>
    </span>
  );
  return (
    <li className="cop-row" data-co-person={r.key} data-co-kind={r.kind} data-catch={(!i.c.hidden && r.catchUp) || undefined} data-row={r.x?.p?.id ?? s?.id}>
      {who}
      {s && !i.c.hidden ? (
        <button type="button" className="cop-why cop-why-b" onClick={() => onSeat(s.id)} title="The seat in full" data-co-seat={s.id}>
          {r.why}
        </button>
      ) : (
        <span className="cop-why">{r.why}</span>
      )}
      <span className="cop-act">
        <RowAct i={i} r={r} pref={ref} way={way} onAsk={onAsk} onLocked={onLocked} />
      </span>
    </li>
  );
}

/** The row's one quiet button: ask them, see their email at its price, write to them, or message a fellow fractional. */
function RowAct({ i, r, pref, way, onAsk, onLocked }: { i: CoInfo; r: PageRow; pref: PersonRef | null; way: SeatWay | null; onAsk: (route: string) => void; onLocked: () => void }) {
  // A locked company's people open with it, by the page's one Unlock button.
  if (i.c.hidden) return null;
  if (r.route && r.name)
    return (
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => onAsk(r.route!)} data-co-ask>
        {r.catchUp ? peerAct(first(r.name), r.met) : `Ask ${first(r.name)}`}
      </button>
    );
  if (r.x && pref) return <PersonAct i={i} r={r} pref={pref} />;
  if (!way) return null;
  // Not on Merlin and no claim link: their card has the ways to reach them.
  if (way.act === "profile" && r.name && !peerLine(way.s))
    return (
      <HolderBtn i={i} w={way} onRecord={onLocked} className="m-btn m-btn-secondary m-btn-sm">
        Reach {first(r.name)}
      </HolderBtn>
    );
  return <HolderAct i={i} w={way} onRecord={onLocked} quiet />;
}

function PersonAct({ i, r, pref }: { i: CoInfo; r: PageRow; pref: PersonRef }) {
  const ui = useUi();
  const addThem = useAddThem();
  const { s, card, p, openName } = useEmailState(pref);
  const f = r.name ? first(r.name) : null;
  if (s.k === "unlock" && s.via === "self" && p)
    return (
      <span data-co-email="unlock">
        <ContactUnlock id={p.id} field="email" who={f} named />
      </span>
    );
  if (s.k === "unlock" && s.via === "name")
    return (
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={openName} title="Merlin asks before it spends, and you can undo it.">
        See name, {creditsWord(s.price ?? 1)}
      </button>
    );
  if (s.k === "missing" && f && r.x?.leader)
    return (
      <PersonBtn r={pref} className="m-btn m-btn-secondary m-btn-sm">
        {s.clay === "off" || s.clay === "never" ? `Reach ${f}` : ENRICH_EMAIL}
      </PersonBtn>
    );
  if (f)
    return (
      <DraftBtn r={pref} className="m-btn m-btn-secondary m-btn-sm">
        Write to {f}
      </DraftBtn>
    );
  const add = !p && card.addThem !== false ? addInOf(card, pref, r.x?.k ?? null) : null;
  return add && !addThem.junk(add) ? (
    <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => addThem.open(add)}>
      Add them
    </button>
  ) : null;
}
