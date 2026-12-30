"use client";

/**
 * The one thing the new Home asks for (RN_HOME3), each with its picture: CLAUDE.md's order (journey.ts JOURNEY_AFTER3), then Google
 * Drive, the Proof page and the website. One done inside Merlin stays until it is done (plan.ts staysOn). "Not now" takes any other off Home for
 * good, and the next comes the day after (look2/useSlot.ts).
 */
import type { ReactNode } from "react";
import type { Offer } from "@/lib/visitors/asks";
import { useDrive } from "../../gdrive/store";
import type { JourneyKey, JourneyStep } from "../../journey";
import { NameAsk } from "../../network/NameAsk";
import { useApp } from "../../shell/pages";
import { askOf, emailLine, nextAsk, STEP_ASK, type PathKey } from "../../stepAsks";
import { ServiceIcon } from "../../../ui/ServiceIcon";
import { DriveCard } from "../look2/DriveCard";
import { HomeCard } from "../look2/HomeCard";
import type { HomeNews } from "../look2/homeNew";
import { NetworkGo } from "../look2/StepCard";
import { Mark, STEP_PIC } from "../look2/stepPics";
import { useAsks, useNotNow } from "../look2/useSlot";
import { openMarket } from "../Market";
import { Ic } from "../icons";
import { Av } from "../parts";
import { Chain, Soft, YOU } from "./bits";
import { cantNow, staysOn } from "./plan";
import "../look2/homeCard.css";
import "../look2/stepCard.css";

const After = () => (
  <Soft title="With your network">
    <Chain dots={[YOU, { key: "k", pic: <Av name="Marcus Bell" s={56} />, name: "Marcus Bell", sub: "In your contacts" }, { key: "c", pic: <span className="h3-co"><Mark n="Kestrel Bio" s={56} /></span>, name: "Kestrel Bio" }]} />
  </Soft>
);
const Joins = () => (
  <Soft title="When Marcus joins">
    <Chain dots={[YOU, { key: "k", pic: <Av name="Marcus Bell" s={56} />, name: "Marcus Bell", sub: "Fractional CMO" }, { key: "c", pic: <span className="h3-co"><Mark n="Dunmere Freight" s={56} /></span>, name: "Dunmere Freight", sub: "Past client" }]} />
  </Soft>
);
const Fact = () => (
  <Soft title="What you earn">
    <div className="h3-fact">
      <p>
        <Mark n="Kestrel Bio" s={40} />
        <span>
          <b>Kestrel Bio</b>
          <small>Hired a fractional CFO</small>
        </span>
      </p>
      <p className="in">
        <Ic n="check" />
        <b>1 credit earned</b>
      </p>
    </div>
  </Soft>
);
/** The owner's words (Dec 30, 2026). The rest say what they said (stepAsks.ts). */
export const ASK3: Partial<Record<JourneyKey, { head: string; line: string; go: string; pic?: () => ReactNode }>> = {
  network: { head: "Connect your network.", line: "Merlin shows who you know at each company.", go: "Connect Google", pic: After },
  invite: { head: "Invite a fractional you trust.", line: "Their past clients become your ways in.", go: "Invite someone", pic: Joins },
  enrich: { head: "Share one fact.", line: "Each fact Merlin doesn't have earns you a credit.", go: "Add a fact", pic: Fact },
  unlock: { head: "Unlock the decision maker's email.", line: STEP_ASK.unlock.line, go: "Unlock email" },
  draft: { head: "Write your first note.", line: "Merlin drafts the note. You check it.", go: "Write the note" },
  sent: { head: "Send your first note.", line: "Merlin moves the company to Sent.", go: "Send the note" },
  slack: { head: "Get new companies in Slack.", line: "Merlin posts when a company may need you.", go: "Connect Slack" },
};

/** Pictures drawn before this Home, in the panel they were drawn for. */
export const OldPic = ({ k }: { k: PathKey }) => {
  const P = STEP_PIC[k];
  return (
    <div className="sc h3-pic" aria-hidden>
      <div className="hc-p">
        <P />
      </div>
    </div>
  );
};

export function StepAskCard({ step, lead = false }: { step: JourneyStep; /** It leads the page (set-up still open): its button is the lime one. */ lead?: boolean }) {
  const c = useApp();
  const notNow = useNotNow();
  const k = step.key;
  const old = STEP_ASK[k];
  const a = ASK3[k] ?? { head: `${old.head}.`, line: old.line, go: old.go };
  const Pic = a.pic;
  const H = lead ? "h1" : "h2";
  return (
    <section className={`h3-pn h3-g2${lead ? " h3-lead" : ""}`} aria-labelledby="h3-ask" data-h3-ask={k}>
      <div className="h3-l">
        {lead ? <span className="h3-tab">Start here</span> : null}
        <H id="h3-ask">{a.head}</H>
        <p>{k === "unlock" ? emailLine(c.me.plan?.freeEmails) : a.line}</p>
        <div className="h3-acts">
          {k === "network" ? (
            <NetworkGo due={step.wait === "due"} quiet={!lead} file="Upload LinkedIn contacts" />
          ) : (
            <button type="button" className={`m-btn ${lead ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => (k === "pipeline" ? openMarket(c, { at: "target", why: null }) : c.start.runJourney(k))} data-step-go>
              {k === "slack" ? <ServiceIcon service="slack" size={20} /> : null}
              {a.go}
            </button>
          )}
          {staysOn(k) ? null : (
            <button type="button" className="h3-q" onClick={() => notNow(askOf(k))} data-home-notnow>
              Not now
            </button>
          )}
        </div>
      </div>
      {Pic ? <Pic /> : <OldPic k={k as PathKey} />}
    </section>
  );
}

/** Which one it is. `skip`: what the lead's own button does already. Undefined news: still on its way, so nothing swaps as Home opens. */
export function TheAsk({ news, skip }: { news: HomeNews | null | undefined; skip: readonly Offer[] }) {
  const c = useApp();
  const asks = useAsks();
  const notNow = useNotNow();
  const { view } = useDrive(!!c.me.gdrive && !!asks);
  if (!asks || asks.quiet || news === undefined) return null;
  if (c.me.names?.ask) return <NameAsk at="home" c={c} />;
  const step = nextAsk(c.start.journey, { ...asks, off: [...asks.off, ...skip, ...cantNow(c.me)] }, true);
  if (step?.finding) return null;
  if (step) return <StepAskCard key={step.key} step={step} />;
  if (view?.ask && view.ready && !asks.off.includes("drive")) return <DriveCard notNow={notNow} quiet />;
  const offer = news?.next.offer;
  return offer && !asks.off.includes(offer.is as Offer) ? <HomeCard v={news!} card={offer} notNow={notNow} quiet /> : null;
}
