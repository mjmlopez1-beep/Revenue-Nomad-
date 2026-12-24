"use client";

/**
 * Today: everything that is due, most pressing first, as one short list (lib/pipeToday.ts todayCards). Three at a time, with
 * how many there are, then what the money can't count yet. The same cards stand over the board on a computer.
 */
import { TODAY_SHOWS, dollars, nextUp, uncountedOf, type TodayCard } from "@/lib/pipeToday";
import { CardBox, Taps, focusNew } from "./kit";
import { Mark, nameOf, titleOf, useHost } from "./host";

export function TaskCard({ card }: { card: TodayCard }) {
  const h = useHost();
  const { rec: r, did } = card;
  const open = r ? () => h.go({ k: "deal", id: r.id }) : undefined;
  const o = { recs: card.recs, key: card.key };
  return (
    <CardBox
      id={card.key}
      lab={card.label}
      tone={card.tone}
      title={card.title}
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
      side={
        did && (
          <button type="button" className="pn-did" aria-label={`${did.t}: ${card.title}`} disabled={h.busy(card.key)} onClick={() => h.did(did.go, r, o)}>
            {did.t}
          </button>
        )
      }
      taps={card.taps.map((t) => ({ t: t.t, go: () => h.tap(t.go, r, o) }))}
    >
      {card.recs && (
        <ul className="pn-rows pn-group">
          {card.recs.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => h.go({ k: "deal", id: d.id })}>
                <Mark r={d} s={26} />
                <span>{titleOf(d)}</span>
                <span>{d.once ? dollars(d.once) : d.value ? dollars(d.value) : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </CardBox>
  );
}

/** The cards, three at first. `grid`: side by side over the board. */
export function TaskList({ cards, all, onAll, grid }: { cards: readonly TodayCard[]; all: boolean; onAll: () => void; grid?: boolean }) {
  const h = useHost();
  const shown = all ? cards : cards.slice(0, TODAY_SHOWS);
  const next = cards.length ? null : nextUp(h.deals, h.x);
  const un = uncountedOf(h.deals, h.x.today);
  const what = un?.button === "Add a price" ? "price" : "start month";
  return (
    <>
      {next && <p className="pn-line pn-none">{next}</p>}
      <div className={grid ? "pn-todo" : undefined} data-n={shown.length}>
        {shown.map((k) => (
          <TaskCard key={k.key} card={k} />
        ))}
      </div>
      {shown.length < cards.length && (
        <div className="pn-after">
          <span>
            {shown.length} of {cards.length}
          </span>
          <button type="button" className="pn-link" onClick={(e) => (focusNew(e.currentTarget), onAll())}>
            See all
          </button>
        </div>
      )}
      {un && (
        <div className="pn-after">
          <span>{h.money ? un.text : un.recs.length === 1 ? `1 proposal has no ${what} yet.` : `${un.recs.length} proposals have no ${what} yet.`}</span>
          <button type="button" className="pn-link" onClick={() => (un.recs.length === 1 ? h.sheet({ k: "terms", id: un.recs[0].id }) : h.sheet({ k: "uncounted" }))}>
            {un.button}
          </button>
        </div>
      )}
    </>
  );
}

/** No deals yet: the first one, two ways to add it. */
export function FirstDeal() {
  const h = useHost();
  return (
    <section className="pn-card pn-firstcard">
      <h2>Which company do you want to win?</h2>
      <Taps
        items={[
          { t: "Add a deal", go: h.add },
          { t: "Pick from a list", go: h.list },
        ]}
      />
    </section>
  );
}
