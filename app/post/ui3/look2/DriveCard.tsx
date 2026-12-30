"use client";

/** Analyze Google Drive on Home (RN_LOOK_HOME with RN_GDRIVE): the income a member sees once their agreements are in, with made-up clients. */
import { OFFER } from "@/lib/gdrive/words";
import type { Offer } from "@/lib/visitors/asks";
import { DriveButton } from "../../gdrive/parts";
import { useDrive } from "../../gdrive/store";
import { Mark, type MadeUp } from "./stepPics";
import "./homeCard.css";
import "./stepCard.css";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** What each pays a month and for how many months, against a goal of $20,000 a month. */
const PAYS: [MadeUp, number, number][] = [["Coppervale Health", 8000, 12], ["Norwood Dental", 5000, 8], ["Kestrel Bio", 4000, 5]];
const GOAL = 20_000;
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const monthly = MONTHS.map((_, k) => PAYS.reduce((n, [, pay, to]) => n + (k < to ? pay : 0), 0));
const committed = monthly.reduce((a, b) => a + b, 0);
/** Months in a row with the same gap: one bar each. */
const gaps = monthly.reduce<{ gap: number; n: number }[]>((out, m) => {
  const last = out.at(-1);
  return last?.gap === GOAL - m ? [...out.slice(0, -1), { gap: last.gap, n: last.n + 1 }] : [...out, { gap: GOAL - m, n: 1 }];
}, []);

function Income() {
  return (
    <div className="stp-card stp-inc">
      <b>Your next 12 months</b>
      <div className="stp-sums">
        {([["Committed", committed, "in"], ["Gap to goal", GOAL * 12 - committed, "gap"], ["Your goal", GOAL * 12, ""]] as const).map(([t, n, k]) => (
          <span key={t} className={k}>
            <small>{t}</small>
            <b>{usd(n)}</b>
          </span>
        ))}
      </div>
      <div className="stp-grid">
        {PAYS.map(([n, pay, to], k) => (
          <div key={n}>
            <span>
              <Mark n={n} s={24} />
              {n.split(" ")[0]}
            </span>
            <i style={{ gridColumn: `2 / span ${to}` }}>
              {usd(pay)}
              {k ? null : " a month"}
            </i>
          </div>
        ))}
        <div className="gap">
          <span>Gap a month</span>
          {gaps.map((g) => (
            <i key={g.gap} style={{ gridColumn: `span ${g.n}` }}>
              <u>{usd(g.gap)}</u>
            </i>
          ))}
        </div>
        <div className="mo">
          <span />
          {MONTHS.map((m) => (
            <small key={m}>{m}</small>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DriveCard({ notNow, quiet = false }: { notNow: (id: Offer) => void; /** The page's lime button is another (the new Home). */ quiet?: boolean }) {
  const { view } = useDrive(true);
  return (
    <section className="hc sc" aria-labelledby="hc-h" data-home-card="drive">
      <div className="hc-l">
        <span className="hc-tab">Money</span>
        <h2 id="hc-h">{OFFER.title}</h2>
        <p>See your income for the next 12 months.</p>
        <div className="hc-go">
          <DriveButton view={view} from="home" back="/?p=pipeline" cls={`m-btn ${quiet ? "m-btn-secondary" : "m-btn-primary"} sc-drive`} />
          <button type="button" className="m-btn m-btn-secondary" onClick={() => notNow("drive")} data-home-notnow>
            Not now
          </button>
        </div>
      </div>
      <div className="hc-p" aria-hidden>
        <Income />
      </div>
    </section>
  );
}
