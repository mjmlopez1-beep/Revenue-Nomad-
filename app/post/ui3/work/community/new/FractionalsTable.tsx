"use client";

/**
 * Community, Fractionals in the look of Dec 28, 2026 (RN_COMM3): one table. First the people at companies the member wants
 * (doors.ts), then everyone else, best fit first. The list, the search and the choices are FractionalsView.tsx's own.
 *
 * A tick is on everyone who isn't on Merlin and can be invited. "Invite 2 people" shows who it goes to and what they get;
 * each send is the one-person invite as it was (InviteSheet.tsx, lib/grow.ts grow.invite), with its limits and opt-outs.
 */
import { useLayoutEffect, useMemo, useState, type MouseEvent } from "react";
import type { FractionalRec } from "@/lib/tableTypes";
import { connectStage } from "@/lib/connectCore";
import { useApp } from "../../../../shell/pages";
import { keyOf, leadTitle } from "../../../../fractionalsModel";
import { WIc } from "../../icons";
import { Failed, Sheet } from "../../parts";
import { usePlace } from "../../../../../ui/place";
import { FIRST_ROWS, type FxLook } from "../FractionalsView";
import { eachOnce, type Door } from "../doors";
import { useStill } from "../../../still";
import { INVITE_LIST_MAX, InviteSheetBody } from "../InviteSheet";
import { HowCredits } from "../pieces";
import { Ground, Company, Head, Person, PersonAct, RowsWait, num, seatTime } from "./pieces3";

/** Someone a tick can be on: not on Merlin, named, never invited, and Merlin can take an invite for them. */
const canTick = (r: FractionalRec) => !r.memberId && !r.onMerlin && !r.you && !!r.name && !!r.invite && r.invite.reach !== "copy" && connectStage(r.invite, Date.now()) === "new";

/**
 * Each person once. When the first group comes after the list, some of its people may already have a row on screen. That row turns
 * into the next person's, in the same place, only while nobody can be about to tap it: at once when the group is in view and a mouse
 * is elsewhere, else as the page scrolls or the mouse leaves. Taps rest for half a second as it turns; a key press goes through (no detail), as
 * the focus never leaves its own row.
 */
function useOnce(x: FxLook, seen: number, late: boolean): [FractionalRec[], (e: MouseEvent<HTMLElement>) => void] {
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const onCard = useMemo(() => new Set(x.doors.map((d) => d.r.id)), [x.doors]);
  const twice = x.rows.slice(0, seen).filter((r) => onCard.has(r.id) && !gone.has(r.id)).map((r) => r.id).join(" ");
  const keys = useMemo(() => (twice ? twice.split(" ") : []), [twice]);
  const still = useStill(keys);
  const list = x.list;
  useLayoutEffect(() => {
    if (!keys.length) return;
    const go = (scrolls: boolean) => {
      const free = keys.filter((id) => {
        const el = list.current?.querySelector(`[data-fx-card="${CSS.escape(id)}"]`);
        return !el || !(el.contains(document.activeElement) || (!scrolls && el.matches(":hover")));
      });
      if (free.length) setGone((g) => new Set([...g, ...free]));
    };
    const onScroll = () => go(true);
    const onMove = () => go(false);
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    const group = document.querySelector("[data-doors]");
    const mouse = window.matchMedia("(hover: hover)").matches && !!group && group.getBoundingClientRect().top < window.innerHeight;
    if (mouse) {
      go(false);
      document.addEventListener("mousemove", onMove, { passive: true });
    }
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("mousemove", onMove);
    };
  }, [keys, list, late]);
  return [useMemo(() => eachOnce(x.rows, seen, onCard, gone), [x.rows, seen, onCard, gone]), still];
}

export function FractionalsTable({ x }: { x: FxLook }) {
  const [picks, setPicks] = useState<Map<string, FractionalRec>>(new Map());
  const [asking, setAsking] = useState(false);
  const [more, setMore] = usePlace<boolean>("fr.all", false);
  const full = picks.size >= INVITE_LIST_MAX;
  const flip = (r: FractionalRec) =>
    setPicks((m) => {
      const n = new Map(m);
      if (!n.delete(r.id) && n.size < INVITE_LIST_MAX) n.set(r.id, r);
      return n;
    });
  const close = () => {
    setAsking(false);
    setPicks(new Map());
    void x.reload();
  };
  const n = picks.size;
  const all = x.doors.length + x.rows.length;
  // Late, the first group stands under the people already on screen: none of them moves.
  const late = x.doors.length > 0 && x.after !== 0;
  const seen = Math.max(0, FIRST_ROWS - (late ? 0 : x.held || x.doors.length));
  const [once, still] = useOnce(x, seen, late);
  const rest = once.slice(0, more ? x.shown.length : seen);
  const left = once.length - rest.length;
  const row = (r: FractionalRec, d?: Door) => <Row key={r.id} r={r} d={d} x={x} on={picks.has(r.id)} full={full} flip={() => flip(r)} />;
  const doors = x.doors.length > 0 && (
    <tbody className="hi" data-doors data-n={x.doors.length}>
      <Group words="At companies you want" />
      {x.doors.map((d) => row(d.r, d))}
    </tbody>
  );
  return (
    <>
      <Ground>
        <Head title="Fractionals" line={x.line}>
          <button type="button" className="bi-btn" onClick={x.openYou} data-your-card>
            Your card
          </button>
          {n ? (
            <>
              <button type="button" className="bi-btn" onClick={() => setPicks(new Map())} data-clear-picks>
                Clear picks
              </button>
              <button type="button" className="bi-btn lime" onClick={() => setAsking(true)} data-invite-picks>
                Invite {n} {n === 1 ? "person" : "people"}
              </button>
            </>
          ) : (
            <button type="button" className="bi-btn lime" onClick={x.openInvite} data-invite-one>
              <WIc n="plus" /> Invite a fractional
            </button>
          )}
        </Head>
        <div className="cx3-chips" role="group" aria-label="Show">
          {x.views.map((v) => (
            <button key={v.k} type="button" className="cx3-ch" data-fx-view={v.k} aria-pressed={x.viewOn === v.k} onClick={() => x.onView(v.k)}>
              {v.label}
              {v.n != null && <u>{num(v.n)}</u>}
            </button>
          ))}
          <button type="button" className="cx3-ch end" aria-haspopup="dialog" data-fx-filters onClick={x.openFilters}>
            <WIc n="tidy" /> All filters
            {x.filtersOn > 0 && <u>{x.filtersOn} on</u>}
          </button>
        </div>
        {full && (
          <p className="cx3-say" role="status" data-picks-full>
            Up to {INVITE_LIST_MAX} people at a time. Send these first.
          </p>
        )}
        {x.state && <div className="cmx cx3-state">{x.state}</div>}
        <div className="bi-card cx3-tab">
          <form
            className="cx3-find"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              x.keep();
            }}
          >
            <WIc n="search" />
            <input
              ref={x.box}
              data-fx-search
              type="search"
              enterKeyHint="search"
              value={x.text}
              maxLength={160}
              aria-label="Search fractionals by name, function, industry or client"
              placeholder={x.inConnected ? "Name or function" : "Name, function, industry or client"}
              autoComplete="off"
              onChange={(e) => x.setText(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && x.text && (e.stopPropagation(), x.clearSearch())}
            />
            {x.text && (
              <button type="button" className="bi-x" aria-label="Clear search" onClick={x.clearSearch}>
                <WIc n="x" />
              </button>
            )}
          </form>
          {x.onNow && <div className="cmx cx3-on">{x.onNow}</div>}
          {x.inConnected ? (
            <div className="cx3-conn cmx">{x.connected}</div>
          ) : x.failed ? (
            <Failed what="Fellow fractionals" retry={x.retry} />
          ) : !x.ready ? (
            <RowsWait line="Loading fellow fractionals" />
          ) : !all ? (
            x.settled ? <div className="cx3-none cmx">{x.noOne}</div> : <RowsWait line="Loading fellow fractionals" />
          ) : (
            <>
              <table className="cx3-t cx3-fx" data-fx-list onClickCapture={(e) => void (e.detail && (x.still(e), still(e)))}>
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="sr-only">Pick</span>
                    </th>
                    <th scope="col">Fractional</th>
                    <th scope="col">Function</th>
                    <th scope="col">Company</th>
                    <th scope="col">Why them</th>
                    <th scope="col">
                      <span className="sr-only">Message or invite</span>
                    </th>
                  </tr>
                </thead>
                {x.held > 0 && (
                  <tbody className="hi" aria-hidden data-doors-wait>
                    <Group words="At companies you want" />
                    {Array.from({ length: x.held }, (_, k) => (
                      <tr key={k} className="cx3-held">
                        <td colSpan={6}>
                          <span className="cx3-bone" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                )}
                {!late && doors}
                {rest.length > 0 && (
                  <tbody ref={(el) => void (x.list.current = el)}>
                    {!x.scoped && <Group words={(x.doors.length && !late) || x.held ? "Everyone else, best fit first" : "Everyone, best fit first"} />}
                    {(late && x.after ? rest.slice(0, x.after) : rest).map((r) => row(r))}
                  </tbody>
                )}
                {late && x.after !== null && (
                  <>
                    {doors}
                    {rest.length > x.after && (
                      <tbody>
                        <Group words="Everyone else, best fit first" />
                        {rest.slice(x.after).map((r) => row(r))}
                      </tbody>
                    )}
                  </>
                )}
              </table>
              {more && <div ref={x.end} aria-hidden />}
              {left > 0 && (
                <button type="button" className="bi-more" onClick={() => (setMore(true), x.more())} data-fx-more>
                  {x.scoped ? `See ${num(left)} more` : "See more"}
                </button>
              )}
            </>
          )}
        </div>
        {x.mutedList && <div className="cmx">{x.mutedList}</div>}
        {!x.inConnected && (
          <div className="cx3-foot cmx">
            <HowCredits />
          </div>
        )}
      </Ground>
      {asking && (
        <Sheet title={`Invite ${n} ${n === 1 ? "person" : "people"}`} onClose={close} lg>
          <div className="cx3-send">
            <InviteSheetBody picks={[...picks.values()].map((r) => ({ who: `r:${r.id}`, name: r.name!, title: leadTitle(r) }))} onDone={close} />
          </div>
        </Sheet>
      )}
    </>
  );
}

const Group = ({ words }: { words: string }) => (
  <tr className="gr">
    <th colSpan={6} scope="colgroup">
      {words}
    </th>
  </tr>
);

function Row({ r, d, x, on, full, flip }: { r: FractionalRec; d?: Door; x: FxLook; on: boolean; full: boolean; flip: () => void }) {
  const { byId } = useApp();
  // The seat the row names: the company the member wants, else one there now, at a company they can see.
  const at = useMemo(() => {
    const seen = (s: FractionalRec["seats"][number]) => !!s.co && !!byId.get(s.co) && !byId.get(s.co)!.c.hidden;
    const mine = d ? r.seats.filter((s) => s.co === d.co) : r.seats.filter(seen);
    const s = mine.find((s) => s.now) ?? mine[0];
    return s ? { i: byId.get(s.co!) ?? null, now: s.now, id: s.id } : null;
  }, [r, d, byId]);
  const open = () => x.open(r.id);
  const why = d
    ? d.kind === "target"
      ? { t: "Your target", c: "g" }
      : { t: "Hiring now", c: "b" }
    : x.muted(r)
      ? { t: "Muted", c: "" }
      : r.connected
        ? { t: "Connected", c: "" }
        : x.known(r) && (r.fits || !x.asDrawn(r))
          ? { t: "In your contacts", c: "" }
          : r.fits
            ? { t: "Your kind of client", c: "" }
            : null;
  const name = r.name ?? "A fractional";
  return (
    <tr data-fx-card={r.id} data-key={keyOf(r)} {...(d ? { "data-door": d.kind, "data-door-who": r.id, "data-door-co": d.co, "data-door-now": d.now ? "1" : "0" } : {})}>
      <td className="cx3-tick">
        {canTick(r) && (
          <label>
            <input type="checkbox" checked={on} disabled={full && !on} title={full && !on ? `Up to ${INVITE_LIST_MAX} people at a time.` : undefined} onChange={flip} aria-label={`Pick ${name}`} data-pick={r.id} />
          </label>
        )}
      </td>
      <td className="cx3-who">
        <Person name={name} title={leadTitle(r)} id={r.memberId ?? r.id} pic={r.pic} hid={r.locked} onOpen={open} />
      </td>
      <td className="cx3-fn">{r.fn}</td>
      <td className="cx3-co">{at ? <Company i={at.i} line={seatTime(at.now, at.i, at.id)} focus={at.id} /> : r.seats.length ? <span className="cx3-lock">Locked company</span> : null}</td>
      <td className="cx3-why">{why && <span className={`cx3-tag ${why.c}`}>{why.t}</span>}</td>
      <td className="cx3-act">
        <PersonAct r={r} reload={x.reload} onOpen={open} />
      </td>
    </tr>
  );
}
