"use client";

/**
 * Deals before the member's first deal (RN_PIPE_START, the page the owner approved on Dec 31, 2026): today's best company, large, over
 * the way from Target up to Won with what Merlin does at each stage. It is there on every visit until something on it is tapped
 * (begin.ts). The companies are Home's own for the day, in Home's order: Free's one free unlock is the same company here.
 */
import { useEffect } from "react";
import type { DayPick } from "@/lib/dayTypes";
import { proposalsSoonNow } from "@/lib/soon";
import { useToast } from "../../../../../ui/shared";
import { CoLink } from "../../../../CoLink";
import { openPlans } from "../../../../Billing";
import { Shut } from "../../../CoCards";
import { DayLogo, usePick } from "../../../HomeLoop";
import { useDay } from "../../../homeDayStore";
import { Poster } from "../../../home4/art";
import { bestOf, kindOf, reasonOf } from "../../../home4/plan";
import { UnlockCoButton } from "../../../UnlockCoButton";
import { useHost } from "../new/host";
import { OWN_ENOUGH } from "./slot";
import { Land, LandTall, Pic, STAGES, Teal } from "./art";
import { pass, passOpening } from "./begin";
import "../../../coCards.css";
import "../../../home4/home4.css";
import "./start.css";

/** Under the first one. */
const MORE = 4;

/** The button of a company Home picked: into the pipeline, or open first. */
export function PickButton({ p, cls, white }: { p: DayPick; cls: string; /** The look of the unlock, where it is not the page's main button. */ white: string }) {
  const { name, busy, add, openFree } = usePick(p, true);
  if (p.can === "add" || p.can === "open-add")
    return (
      // Saving the deal is what ends the page: refused, nothing changed.
      <button type="button" className={cls} disabled={busy} onClick={() => void add()} aria-label={`Add ${name} to pipeline`} data-pick-add data-saves>
        Add to pipeline
      </button>
    );
  if (p.can === "open-free")
    return (
      <button type="button" className={white} disabled={busy} onClick={() => void openFree()} data-pick-open>
        Unlock free
      </button>
    );
  return <UnlockCoButton i={{ c: { id: p.co.id, empty: p.empty } }} className={white} coin />;
}

/** How new the news is, from the day's own words (lib/company/record.ts signalWords). */
const ageOf = (signal: string): string | null => (signal === "Signal this week" ? "New this week" : /^Signal \d+ days ago$/.test(signal) ? signal.replace("Signal", "News from") : null);
const linesOf = (p: DayPick): string[] => [...(ageOf(p.signal) ? [ageOf(p.signal)!] : []), ...(p.fits ? ["Fits your ideal client"] : []), ...(p.warm ? ["You have a warm path there"] : p.conn ? ["You have a connection there"] : [])].slice(0, 3);

export function Hill() {
  // What stands on the page after this one, on its way already.
  useEffect(() => void import("./Act"), []);
  const h = useHost();
  const toast = useToast();
  const { day, failed } = useDay(true);
  const open = (day?.picks ?? []).filter((p) => p.state === "open" && p.can !== "capped");
  const best = bestOf(open);
  const rest = open.filter((p) => p !== best).slice(0, MORE);
  const wait = !day && !failed;
  const notNow = async () => {
    const r = await pass("deals");
    if (!r.ok) toast(r.message || "That didn't save. Try again.", true);
  };
  // Every button and link on the page ends it, an empty spot or a picture never. The two that save something do it themselves.
  const tapped = (e: React.MouseEvent) => {
    const b = (e.target as Element).closest("a, button");
    if (b && !b.closest("[data-saves]")) passOpening("deals");
  };
  const later = (
    <button type="button" className="h4-link" onClick={() => void notNow()} data-saves data-start-not>
      Not now
    </button>
  );
  return (
    <div className="ps h4" data-start="deals" onClickCapture={tapped}>
      <section className="h4-hero ps-hero" aria-labelledby="ps-h" aria-busy={wait || undefined}>
        <div className="h4-say">
          {best?.co.name ? (
            <CoLink id={best.co.id} className="h4-co" label={`Open ${best.co.name}`}>
              <DayLogo co={best.co} s={44} />
              <b>{best.co.name}</b>
            </CoLink>
          ) : null}
          <h1 id="ps-h" data-tab-h tabIndex={-1}>
            {wait ? <span className="w-sr">Finding companies that fit you</span> : best ? best.head : "Which company do you want to work with?"}
          </h1>
          {wait ? (
            <span className="ps-bones" aria-hidden="true">
              <i className="h4-bn a" />
              <i className="h4-bn b" />
              <i className="h4-bn c" />
            </span>
          ) : (
            <div className="h4-acts">
              {best ? (
                <PickButton p={best} cls="m-btn m-btn-primary h4-go" white="m-btn m-btn-primary h4-go" />
              ) : (
                <button type="button" className="m-btn m-btn-primary h4-go" onClick={h.add} data-start-add>
                  Add a deal
                </button>
              )}
              {later}
            </div>
          )}
        </div>
        <div className="h4-art">
          <Teal />
          {best ? <Poster co={best.co} facts={best.co.name ? null : best.facts} lines={linesOf(best)} /> : wait ? null : <Pic k="company" s={170} />}
        </div>
      </section>
      <Scene phone={h.phone} rest={rest} wait={wait} first={!!best} />
    </div>
  );
}

function Scene({ phone, rest, wait, first }: { phone: boolean; rest: DayPick[]; wait: boolean; first: boolean }) {
  const h = useHost();
  const shut = rest.some((p) => !p.co.name && (p.can === "open-page" || p.can === "pro"));
  const n = rest.length;
  const fit = rest.every((p) => p.fits);
  const list = (
    <div className="ps-tg" data-n={wait ? MORE : n}>
      <div className="ps-tg-h">
        <h2>Target</h2>
        {shut ? (
          <button type="button" className="ps-pro" onClick={() => openPlans("locked")} data-start-pro>
            See names with Pro
          </button>
        ) : null}
      </div>
      {n ? <p>{`${n} more ${fit ? (n === 1 ? "that fits you" : "that fit you") : "to go after"}`}</p> : wait ? null : <p>Your companies start here.</p>}
      {wait || n ? (
        <ul>
          {wait ? Array.from({ length: MORE }, (_, k) => <li key={k} className="ps-co" aria-hidden="true" />) : rest.map((p) => <Row key={p.co.id} p={p} />)}
        </ul>
      ) : (
        <span className="ps-none" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
      {first || wait ? (
        <p className="ps-own">
          Already talking to a company?{" "}
          <button type="button" onClick={h.add} data-start-add>
            Add a deal
          </button>
        </p>
      ) : null}
    </div>
  );
  return (
    <section className={`ps-scene${phone ? " tall" : ""}`} aria-label="Your pipeline">
      {phone ? null : <Land />}
      {list}
      <ol className="ps-stages">
        {phone ? <LandTall /> : null}
        {STAGES.map((s) => (
          <li key={s.name} style={{ "--at": `${s.at}%` } as React.CSSProperties}>
            <span className="ps-say">
              <h3>{s.name}</h3>
              <p>{(!proposalsSoonNow() && s.open) || s.says}</p>
            </span>
            <Pic k={s.pic} s={118} />
            <i aria-hidden="true" />
          </li>
        ))}
      </ol>
    </section>
  );
}
function Row({ p }: { p: DayPick }) {
  const why = reasonOf(p);
  return (
    <li className="ps-co" data-pick={p.co.id}>
      <CoLink id={p.co.id} className="ps-co-t" label={p.co.name ? `Open ${p.co.name}` : "See this company"}>
        {p.co.name ? <DayLogo co={p.co} s={44} /> : <Shut />}
        <span>
          <b>{p.co.name ?? kindOf(p)}</b>
          {why ? <small>{why}</small> : null}
        </span>
      </CoLink>
      <PickButton p={p} cls="h4-b" white="h4-b w" />
    </li>
  );
}

/** Companies that fit, in Target while the member has fewer than three of their own: the board's plain cards. */
export function Suggested({ own }: { own: number }) {
  const { day } = useDay(true);
  const h = useHost();
  const there = new Set(h.deals.map((d) => d.company));
  const list = (day?.picks ?? []).filter((p) => p.state === "open" && p.can !== "capped" && !there.has(p.co.id));
  const best = bestOf(list);
  const shown = (best ? [best, ...list.filter((p) => p !== best)] : list).slice(0, OWN_ENOUGH);
  if (own >= OWN_ENOUGH || !shown.length) return null;
  return (
    <div className="ps-more" data-suggested={shown.length}>
      <h3>{shown.every((p) => p.fits) ? (own ? "More that fit you" : "Companies that fit you") : "Companies to go after"}</h3>
      <ul>
        {shown.map((p) => (
          <li key={p.co.id} data-pick={p.co.id}>
            <CoLink id={p.co.id} className="ps-more-t" label={p.co.name ? `Open ${p.co.name}` : "See this company"}>
              {p.co.name ? <DayLogo co={p.co} s={32} /> : <Shut />}
              <span>
                <b>{p.co.name ?? kindOf(p)}</b>
                <small>{reasonOf(p)}</small>
              </span>
            </CoLink>
            <PickButton p={p} cls="ps-more-b" white="ps-more-b" />
          </li>
        ))}
      </ul>
    </div>
  );
}
