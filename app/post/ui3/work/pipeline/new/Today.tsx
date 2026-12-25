"use client";

/**
 * Today: everything that is due, most pressing first, as one short list (lib/pipeToday.ts todayCards). Three at a time, with
 * how many there are, then what the money can't count yet. The same cards stand over the board on a computer.
 */
import { TODAY_SHOWS, dollars, nextUp, uncountedOf, type TodayCard } from "@/lib/pipeToday";
import { useDay } from "../../../homeDayStore";
import { icpEmpty } from "../../../../model";
import { CardBox, Taps, focusNew } from "./kit";
import { Mark, nameOf, useHost, useTitle, whole } from "./host";

/** `grid`: one of three side by side, too narrow for "Already did it" beside its label, so there it stands under the buttons. */
export function TaskCard({ card, grid, of }: { card: TodayCard; grid?: boolean; /** "1 of 4": deals that moved together, one at a time. */ of?: string | null }) {
  const h = useHost();
  const title = useTitle();
  const { rec: r, did } = card;
  const open = r ? () => h.go({ k: "deal", id: r.id }) : undefined;
  const o = { recs: card.recs, key: card.key };
  const done = did && (
    <button type="button" className="pn-did" aria-label={`${did.t}: ${card.title}`} disabled={h.busy(card.key)} onClick={() => h.did(did.go, r, o)}>
      {did.t}
    </button>
  );
  return (
    <CardBox
      id={card.key}
      lab={card.label}
      tone={card.tone}
      title={whole(card.title, r)}
      line={card.line}
      onOpen={open}
      busy={h.busy(card.key)}
      mark={
        r && (
          <button type="button" className="pn-mark" aria-label={`Open the deal with ${nameOf(r)}`} onClick={open}>
            <Mark r={r} />
          </button>
        )
      }
      side={of ? <span className="pn-of">{of}</span> : !grid && done}
      end={grid && done}
      taps={card.taps.map((t) => ({ t: t.t, go: () => h.tap(t.go, r, o) }))}
    >
      {card.recs && (
        <ul className="pn-rows pn-group">
          {card.recs.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => h.go({ k: "deal", id: d.id })}>
                <Mark r={d} s={26} />
                <span>{title(d)}</span>
                <span>{d.once ? dollars(d.once) : d.value ? dollars(d.value) : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </CardBox>
  );
}

/** The cards, three at first. `grid`: side by side over the board. `of`: the place in line of the one deal that stands for several (its key, "1 of 4"). */
export function TaskList({ cards, all, onAll, of, grid }: { cards: readonly TodayCard[]; all: boolean; onAll: (all: boolean) => void; of?: { key: string; t: string } | null; grid?: boolean }) {
  const h = useHost();
  const shown = all ? cards : cards.slice(0, TODAY_SHOWS);
  const next = cards.length ? null : nextUp(h.deals, h.x);
  const un = uncountedOf(h.deals, h.x.today, h.money);
  /** The shared card is as tall as its deals: it stands beside the next two, one over the other. */
  const wide = grid && shown[0]?.recs ? shown.slice(0, 3) : null;
  const put = (k: TodayCard) => <TaskCard key={k.key} card={k} grid={grid} of={of?.key === k.key ? of.t : null} />;
  return (
    <>
      {next && <p className="pn-line pn-none">{next}</p>}
      {!cards.length && <NotesReady />}
      {wide && wide.length > 1 && (
        <div className="pn-todo is-wide">
          {put(wide[0])}
          <div>{wide.slice(1).map(put)}</div>
        </div>
      )}
      {(!wide || wide.length < 2 || shown.length > 3) && (
        <div className={grid ? "pn-todo" : undefined} data-n={shown.length}>
          {(wide && wide.length > 1 ? shown.slice(3) : shown).map(put)}
        </div>
      )}
      {cards.length > TODAY_SHOWS && (
        <div className="pn-after">
          <span>
            {shown.length} of {cards.length}
          </span>
          <button type="button" className="pn-link" onClick={(e) => (all || focusNew(e.currentTarget), onAll(!all))}>
            {all ? "Show fewer" : "See all"}
          </button>
        </div>
      )}
      {un && (
        <div className="pn-after">
          <span>{un.text}</span>
          <button type="button" className="pn-link" onClick={() => (un.recs.length === 1 ? h.sheet({ k: "terms", id: un.recs[0].id }) : h.sheet({ k: "uncounted" }))}>
            {un.button}
          </button>
        </div>
      )}
    </>
  );
}

/** Nothing due on a deal while "Your first reply" on Home has notes to send (RN_FIRST_REPLY): the way there, so Today is no dead end. */
function NotesReady() {
  const { c } = useHost();
  const n = useNotesReady(true);
  if (!n) return null;
  return (
    <div style={{ maxWidth: 420 }}>
      <Taps items={[{ t: n === 1 ? "See the note" : "See the notes", go: () => c.openPage("today") }]} />
    </div>
  );
}
/** `on`: only a page with nothing due reads Home's day for it. */
export const useNotesReady = (on: boolean): number => useDay(on).day?.reply?.picks.length ?? 0;
/** The page's headline while nothing is due on a deal and first notes wait. */
export const notesHead = (n: number) => (n === 1 ? "One note is ready to send." : `${n} notes are ready to send.`);

/** What the second way to a first deal is called, here and on the panel it opens. */
export const listWords = (h: Pick<ReturnType<typeof useHost>, "c">): string => (icpEmpty(h.c.me.icp) ? "Pick from a list" : "See companies that fit");
/** No deals yet: the first one, two ways to add it. */
export function FirstDeal() {
  const h = useHost();
  return (
    <section className="pn-card pn-firstcard">
      <h2>Which company do you want to win?</h2>
      <Taps
        items={[
          { t: "Add a deal", go: h.add },
          { t: listWords(h), go: h.list },
        ]}
      />
    </section>
  );
}
