"use client";

/**
 * The board: the member's open deals by stage, late first. A phone shows one stage at a time under five pills that fit; a
 * computer shows the five columns, and a card dragged to a column moves its deal there. "Find a deal" looks in every stage.
 * Closed holds the won, the lost, the ones on hold and the ones that went quiet, each with Reopen.
 */
import { useState, type DragEvent, type ReactNode } from "react";
import { BOARD_SHOWS, boardOf, closedOf, findDeals, priceOf, type BoardRow, type ClosedRow } from "@/lib/pipeToday";
import { GMAIL_PRO_LINE, OPEN_STAGES, STAGE_WORDS, type MoveStage, type Stage } from "@/lib/pipeline";
import { SendRetry } from "../../../../send/SendRetry";
import { WIc } from "../../icons";
import { CardBox, focusNew, useMore } from "./kit";
import { Mark, nameOf, titleOf, useHost } from "./host";

/** What an empty stage is for, in a few words. */
const NONE: Partial<Record<Stage, string>> = {
  reach: "Companies you want to win wait here.",
  sent: "Deals land here when your note goes out.",
  replied: "Deals land here when they write back.",
  meeting: "Deals land here when a call is booked.",
  proposal: "Deals land here when you send a price.",
};
/** Enough of a long list of closed deals to see what is there. */
const CLOSED_SHOWS = 10;
/** A few quiet deals are shown as they are, more behind one button. */
const QUIET_SHOWS = 3;

export function DealTile({ row, drag }: { row: BoardRow; drag?: boolean }) {
  const h = useHost();
  const { rec: r, text, hot } = row;
  const price = priceOf(r);
  return (
    <button
      type="button"
      className={`pn-deal${hot ? " is-hot" : ""}`}
      data-deal={r.id}
      draggable={drag || undefined}
      onDragStart={drag ? (e) => (e.dataTransfer.setData("text/x-rn-deal", r.id), (e.dataTransfer.effectAllowed = "move")) : undefined}
      onClick={() => h.go({ k: "deal", id: r.id })}
    >
      <span className="pn-deal-n">
        <Mark r={r} s={26} />
        <b>{titleOf(r)}</b>
      </span>
      <span className="pn-deal-f">
        <span>{text}</span>
        {price && <span>{price}</span>}
      </span>
      <SendRetry company={r.company} className="pn-deal-s" />
    </button>
  );
}

export function FindBox({ q, set }: { q: string; set: (q: string) => void }) {
  return (
    <label className="pn-find">
      <input type="search" value={q} placeholder="Find a deal" aria-label="Find a deal" onChange={(e) => set(e.target.value)} onKeyDown={(e) => e.key === "Escape" && q && (e.stopPropagation(), set(""))} />
      {q && (
        <button type="button" className="pn-clear" aria-label="Clear the search" onClick={() => set("")}>
          <WIc n="x" />
        </button>
      )}
    </label>
  );
}

/** What "Find a deal" found, in every stage. */
export function Found({ q }: { q: string }) {
  const h = useHost();
  const rows = findDeals(h.deals, q, h.x);
  const { shown, left, more } = useMore(rows, 30, q);
  return (
    <div aria-live="polite">
      {rows.length ? (
        <div className="pn-found">
          {shown.map((v) => (
            <DealTile key={v.rec.id} row={v} />
          ))}
        </div>
      ) : (
        <div className="pn-empty">
          <p>No deal matches &ldquo;{q.trim()}&rdquo;.</p>
          <button type="button" className="pn-link" onClick={h.add}>
            + Add a deal
          </button>
        </div>
      )}
      {left > 0 && <SeeMore n={left} go={more} />}
    </div>
  );
}

const SeeMore = ({ n, go }: { n: number; go: (e: { currentTarget: Element }) => void }) => (
  <button type="button" className="m-btn m-btn-secondary pn-big pn-see" onClick={go}>
    See {n} more
  </button>
);

/** One stage's deals on a phone. */
function StageList({ stage }: { stage: Stage }) {
  const h = useHost();
  const rows = boardOf(h.deals, stage, h.x);
  const { shown, left, more } = useMore(rows, BOARD_SHOWS, stage);
  return (
    <div data-stage={stage}>
      {shown.map((v) => (
        <DealTile key={v.rec.id} row={v} />
      ))}
      {!rows.length && <p className="pn-empty">{NONE[stage]}</p>}
      {left > 0 && <SeeMore n={left} go={more} />}
      {stage === "reach" && (
        <button type="button" className="pn-link pn-fromlist" onClick={h.list}>
          + Add from a list
        </button>
      )}
    </div>
  );
}

export type BoardTab = Stage | "closed";
export function PhoneBoard({ on, set, q, setQ, intros }: { on: BoardTab; set: (k: BoardTab) => void; q: string; setQ: (q: string) => void; intros: ReactNode }) {
  const h = useHost();
  const n = closedOf(h.deals, h.x).n;
  return (
    <>
      <div className="pn-findrow">
        <FindBox q={q} set={setQ} />
        <button type="button" className="m-btn m-btn-secondary pn-shut" aria-pressed={on === "closed" && !q.trim()} onClick={() => (setQ(""), set("closed"))}>
          Closed {n}
        </button>
      </div>
      {q.trim() ? (
        <Found q={q} />
      ) : (
        <>
          <div className="pn-pills" role="group" aria-label="Stage">
            {OPEN_STAGES.map((k) => (
              <button key={k} type="button" data-pill={k} aria-pressed={on === k} onClick={() => set(k)}>
                <b>{h.deals.filter((r) => r.stage === k).length}</b>
                {STAGE_WORDS[k]}
              </button>
            ))}
          </div>
          {on === "closed" ? <Closed /> : <StageList stage={on} />}
        </>
      )}
      <Sees intros={intros} />
    </>
  );
}

function Column({ stage, onDrop }: { stage: Stage; onDrop: (id: string, stage: MoveStage) => void }) {
  const h = useHost();
  const rows = boardOf(h.deals, stage, h.x);
  const { shown, left, more } = useMore(rows, BOARD_SHOWS);
  const [over, setOver] = useState(false);
  return (
    <section
      className={`pn-col${over ? " is-over" : ""}`}
      data-col={stage}
      aria-label={STAGE_WORDS[stage]}
      onDragOver={(e: DragEvent) => (e.preventDefault(), over || setOver(true))}
      onDragLeave={(e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e: DragEvent) => (e.preventDefault(), setOver(false), onDrop(e.dataTransfer.getData("text/x-rn-deal"), stage as MoveStage))}
    >
      <header>
        <h2>{STAGE_WORDS[stage]}</h2>
        <span>{rows.length}</span>
      </header>
      {shown.map((v) => (
        <DealTile key={v.rec.id} row={v} drag />
      ))}
      {!rows.length && <p className="pn-empty">{NONE[stage]}</p>}
      {left > 0 && (
        <button type="button" className="pn-more" onClick={more}>
          See {left} more
        </button>
      )}
      {stage === "reach" && (
        <button type="button" className="pn-more" onClick={h.list}>
          + Add from a list
        </button>
      )}
    </section>
  );
}

export function WideBoard({ intros }: { intros: ReactNode }) {
  const h = useHost();
  const drop = (id: string, stage: MoveStage) => {
    const r = h.deal(id);
    if (!r || r.stage === stage) return;
    // A price, a start month and how long: asked as the deal reaches Proposal, on every way there.
    if (stage === "proposal") h.sheet({ k: "terms", id, move: true });
    else void h.act({ type: "pipeline.move", id, stage });
  };
  return (
    <>
      <div className="pn-boardwrap">
        <div className="pn-board">
          {OPEN_STAGES.map((k) => (
            <Column key={k} stage={k} onDrop={drop} />
          ))}
        </div>
      </div>
      <Sees intros={intros} />
    </>
  );
}

function ClosedLine({ row, reopen }: { row: ClosedRow; reopen?: boolean }) {
  const h = useHost();
  const { rec: r, text } = row;
  return (
    <li>
      <div className="pn-row">
        <button type="button" className="pn-row-open" data-deal={r.id} aria-label={`${titleOf(r)}. ${text}. Open the deal`} onClick={() => h.go({ k: "deal", id: r.id })}>
          <Mark r={r} />
          <span className="pn-row-t">
            <b>{titleOf(r)}</b>
            <small>{text}</small>
          </span>
        </button>
        {reopen && (
          <button type="button" className="m-btn m-btn-secondary" aria-label={`Reopen the deal with ${nameOf(r)}`} disabled={h.busy(r.id)} onClick={() => void h.act({ type: "pipeline.reopen", id: r.id }, { key: r.id })}>
            Reopen
          </button>
        )}
      </div>
    </li>
  );
}
function ClosedList({ rows, reopen, n }: { rows: ClosedRow[]; reopen?: boolean; n: number }) {
  const { shown, left, more } = useMore(rows, n);
  return (
    <>
      <ul className="pn-rows">
        {shown.map((v) => (
          <ClosedLine key={v.rec.id} row={v} reopen={reopen} />
        ))}
      </ul>
      {left > 0 && <SeeMore n={left} go={more} />}
    </>
  );
}

/** Everything that is off the board: won, ended or on hold, and the ones that went quiet. */
export function Closed() {
  const h = useHost();
  const { n, won, ended, quiet } = closedOf(h.deals, h.x);
  const [all, setAll] = useState(false);
  if (!n) return <p className="pn-empty">Nothing is closed yet. Won and lost deals wait here.</p>;
  const few = quiet.length <= QUIET_SHOWS || all;
  return (
    <div className="pn-shutgrid" data-closed>
      {won.length > 0 && (
        <CardBox lab="Won" tone="due" cls="is-list">
          <ClosedList rows={won} n={CLOSED_SHOWS} />
        </CardBox>
      )}
      {ended.length > 0 && (
        <CardBox lab={won.length ? "Ended or on hold" : undefined} tone="quiet" cls="is-list">
          <ClosedList rows={ended} n={CLOSED_SHOWS} reopen />
        </CardBox>
      )}
      {quiet.length > 0 && (
        <CardBox lab="Quiet" tone="quiet" title={quiet.length === 1 ? "1 deal went quiet." : `${quiet.length.toLocaleString("en-US")} deals went quiet.`}>
          {few ? (
            <div className="pn-under">
              <ClosedList rows={quiet} n={all ? quiet.length : CLOSED_SHOWS} reopen />
            </div>
          ) : (
            <button type="button" className="m-btn m-btn-secondary pn-big" onClick={(e) => (focusNew(e.currentTarget), setAll(true))}>
              See all {quiet.length.toLocaleString("en-US")}
            </button>
          )}
        </CardBox>
      )}
    </div>
  );
}

/** The member's intros, then how a card moves by itself and where to change that. */
function Sees({ intros }: { intros: ReactNode }) {
  const { view, c } = useHost();
  const s = view.sees;
  const reads = [s.gmail && "who wrote back in Gmail", s.calendar && "meetings on your calendar"].filter(Boolean).join(" and ");
  return (
    <>
      {intros && <div className="pn-introlink">{intros}</div>}
      <p className="pn-sees">
        {reads ? `Merlin reads ${reads} (never the words) to move your cards.` : "Connect Google and Merlin moves your cards when someone writes back or a meeting is booked."}
        {s.gmailPro ? <span data-gmail-pro> {GMAIL_PRO_LINE}</span> : null}
      </p>
      <button type="button" className="pn-link" onClick={() => c.openPage("settings")}>
        {reads ? "Change this in Settings" : "Connect Google"}
      </button>
    </>
  );
}
