"use client";
/**
 * Home's first picks (owner, Dec 21, 2026, mockup D2, value first): Merlin's first three companies for the member, in the
 * order lib/firstThree.ts ranked them for Today's moves (Free: its one), each with its reason and a one-tap Save or Follow.
 * Never padded: fewer that pass means fewer cards. The network ask shows once, on the first saved pick (else the first),
 * while Connect your network is the path's next step (homePlan.ts), its button the page's one lime.
 */
import type { CoInfo } from "../model";
import { useApp } from "../shell/pages";
import { useCoActs } from "./data";
import { CoLogo } from "./parts";
import { Ic } from "./icons";
import "./market.css";

export interface HomePick {
  id: string;
  i: CoInfo;
  /** The tab: the kind of signal (crystalModel.ts kindLabel). */
  tab: string;
  /** "Northwind Labs", or the locked company's description. */
  name: string;
  /** Free facts: "SaaS · 140 people". */
  meta: string;
  /** The headline that states the fact, naming the company. */
  head: string;
  /** Why it fits, one line. */
  line: string;
  /** The company's name where the member may see it, else null (the network ask then says "this company"). */
  shown: string | null;
}

export function Picks({ picks, saved, netAsk, free }: { picks: HomePick[]; saved: ReadonlySet<string>; netAsk: boolean; free?: boolean }) {
  const c = useApp();
  const acts = useCoActs();
  if (!picks.length) return null;
  const askAt = netAsk ? (picks.find((p) => saved.has(p.id)) ?? picks[0]).id : null;
  return (
    <div className="pk-list" data-picks={picks.length}>
      <p className="pk-kick">{free ? "Your top pick today, from your set-up" : "Picked from your answers in set-up"}</p>
      {picks.map((p) => {
        const on = saved.has(p.id);
        const following = !!p.i.c.following;
        const busy = acts.busy === p.id;
        return (
          <section key={p.id} className="m-panel m-tabbed pk" data-pick={p.id} aria-label={p.head}>
            <p className="m-eyebrow tab gold">{p.tab}</p>
            <button type="button" className="pk-top mkt-co" onClick={() => c.openCompany(p.id)}>
              <CoLogo i={p.i} s={36} />
              <span>
                <b>{p.name}</b>
                <small>{p.meta}</small>
              </span>
            </button>
            <h2 className="pk-h">{p.head}</h2>
            {p.line ? <p className="pk-ln">{p.line}</p> : null}
            <div className="pk-acts">
              {on ? (
                <span className="mkt-saved" data-pick-saved>
                  <Ic n="check" /> Saved to Targets
                </span>
              ) : (
                <button type="button" className="m-btn m-btn-secondary" disabled={busy} onClick={() => void acts.addPipe(p.id)} data-pick-save>
                  Save
                </button>
              )}
              <button type="button" className="m-btn m-btn-secondary" disabled={busy} aria-pressed={following} onClick={() => void acts.follow(p.id, !following)}>
                {following ? "Following" : "Follow"}
              </button>
            </div>
            {askAt === p.id ? (
              <div className="pk-ask" data-net-ask>
                <span className="pk-ask-k">
                  <Ic n="route" /> Your way in
                </span>
                <h3>{p.shown ? `See who you know at ${p.shown}` : "See who you know at this company"}</h3>
                <button type="button" className="m-btn m-btn-primary" onClick={() => c.start.runJourney("network")}>
                  Connect your network
                </button>
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
