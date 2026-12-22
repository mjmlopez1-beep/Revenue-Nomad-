"use client";

/**
 * The company page's How you get in (owner, Dec 16, 2026: "UI issue"): one short card, warm first.
 *
 *   route    a warm route (someone the member knows, or an introduction): the relationship map (RelMap.tsx), then
 *            the fractionals who worked there, then a note to who decides, said as one ("Or write directly").
 *   holder   a fractional who worked there, by name, leads: "Joshua is your warm way in", "Joshua is their Fractional
 *            CMO" with "Since May 2026" under it and their one button. A cold note follows, never above it.
 *   cold     only a note to someone never met: said honestly. "Write to Alharith directly", "No warm path to Alharith
 *            yet.", and one button. Never counted as a way in, never drawn as a tie, never a bare "them".
 *   locked   a locked company: its ways in open with it.   none: no path at all, the three next steps (NoPath).
 *
 * The order is relmapModel.ts wayLeadOf, the same as lib/wayIn.ts (Home, Crystal Ball and today's moves). The card keeps
 * the short-cards rule: its label tab, one headline, at most one line of 12 words or fewer, then rows with their
 * buttons; the rest behind How this works. Same side padding as every card (24, 16 on a phone). Nothing is sent from
 * here: every button opens a draft the member sends themself.
 */
import { useState } from "react";
import type { RouteView, WayInView } from "@/lib/paths/types";
import type { ReadPath } from "@/lib/read/theRead";
import type { CoInfo } from "../model";
import { HowThis } from "../HowThis";
import { Ic } from "./icons";
import { Av, Wait } from "./parts";
import { numWord } from "./model";
import { RelMap } from "./RelMap";
import { PersonDraftSheet } from "./PersonCard";
import { NoPath, SeatWayList } from "./CompanyPeople";
import type { NoPathSteps, ReportLine, SeatWay } from "./coIntel";
import { capFirst, coldLine, firstOf, isColdRoute, targetOf, warmRoutesOf, wayHead, wayLeadOf } from "./relmapModel";

/** Why a fractional who worked there is a warm way in: said once, behind How this works. */
const HOLDER_HOW = "A fractional who held a seat there knows the decision maker and how they buy. That makes them a warm path, and a referral partner later.";

export interface WayInCardProps {
  i: CoInfo;
  companyId: string;
  company: string;
  /** Every route found (one per person), best first. */
  routes: RouteView[];
  way: WayInView | null;
  /** The way in is still on its way. */
  waiting: boolean;
  sel: number;
  onSel: (n: number) => void;
  /** The fractionals who held seats there, as ways in (coIntel.ts seatWays), not one already on a route. */
  sways: SeatWay[];
  steps: NoPathSteps;
  report: ReportLine | null;
  fn: string | null;
  onDraft: () => void;
  onAsk: (r: RouteView) => void;
  onFull: () => void;
  onRecord: () => void;
  /**
   * The read's one way to the person it names (lib/read/theRead.ts Read.path). A warm path to someone else there is
   * said as the way to them ("Rowan can introduce you to Ivo"), and a cold note goes to them, never a second name.
   */
  readPath?: ReadPath | null;
  /** The title of the person the read names, for their row. */
  readTitle?: string | null;
}

export function WayInCard({ i, companyId, company, routes, way, waiting, sel, onSel, sways, steps, report, fn, onDraft, onAsk, onFull, onRecord, readPath, readTitle }: WayInCardProps) {
  const hidden = !!i.c.hidden;
  const holders = sways.map((w) => ({ first: w.s.name ? w.s.name.trim().split(/\s+/)[0] : null, now: w.s.active }));
  const warm = warmRoutesOf(routes);
  const cold = routes.find(isColdRoute) ?? null;
  const lead = wayLeadOf({ routes, holders, hidden });
  // The cold note goes to the person the read names when it is someone else on file (one person, one story).
  const coldOther = !!readPath && lead === "cold" && !!cold && firstOf(targetOf(cold)) !== readPath.to;
  const head = readPath?.kind === "through" && lead === "route" ? `${readPath.via} can introduce you to ${readPath.to}` : coldOther ? `Write to ${readPath!.to} directly` : wayHead({ routes, holders, hidden, numWord });
  const named = sways.filter((w) => !!w.s.name);
  const unnamed = sways.filter((w) => !w.s.name);
  return (
    <section className="m-panel m-tabbed wi" data-way-lead={waiting ? "wait" : lead}>
      <div className="m-panel-h">
        <div>
          <p className="m-eyebrow tab">How you get in</p>
          <h2 className="m-h3 wi-h" data-wi-head>
            {waiting ? `Finding your way in at ${company}` : head}
          </h2>
          {!waiting && lead === "cold" && cold && <p className="m-sub wi-sub">{coldOther ? `No warm path to ${readPath!.to} yet.` : coldLine(cold)}</p>}
        </div>
        {!waiting && lead === "route" && (
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={onFull}>
            Full path
            <Ic n="arrow" />
          </button>
        )}
      </div>
      {waiting ? (
        <div className="m-panel-b">
          <Wait line="Finding your warm path" shape="lines" rows={4} />
        </div>
      ) : lead === "route" ? (
        <>
          {/* The relationship map (RelMap.tsx), compact: the warm routes only; a cold note is a row of its own below. */}
          <RelMap routes={warm} way={way} companyId={companyId} company={company} i={i} sel={sel} onSel={onSel} compact onAsk={onAsk} toward={readPath?.kind === "through" ? readPath.to : null} />
          {(sways.length > 0 || cold) && (
            <div className="m-panel-b wi-more">
              <SeatWayList i={i} ways={sways} onRecord={onRecord} max={2} eyebrow="Fractionals who worked there" how={false} />
              {cold && <ColdRow route={cold} companyId={companyId} onAsk={onAsk} lead={false} />}
              {sways.length > 0 && <HowThis>{HOLDER_HOW}</HowThis>}
            </div>
          )}
        </>
      ) : lead === "holder" ? (
        <div className="m-panel-b wi-more">
          {/* Who leads the card needs no label over them: the headline says it. */}
          <SeatWayList i={i} ways={named.length ? named : sways} onRecord={onRecord} eyebrow={null} how={false} />
          {named.length > 0 && unnamed.length > 0 && <SeatWayList i={i} ways={unnamed} onRecord={onRecord} eyebrow="More fractionals who worked there" how={false} />}
          {cold && <ColdRow route={cold} companyId={companyId} onAsk={onAsk} lead={false} />}
          {/* One How this works, last on the card. */}
          <HowThis>{HOLDER_HOW}</HowThis>
        </div>
      ) : lead === "cold" && cold ? (
        <div className="m-panel-b wi-more">
          {coldOther ? <ReadRow name={readPath!.to} title={readTitle ?? null} onDraft={onDraft} /> : <ColdRow route={cold} companyId={companyId} onAsk={onAsk} lead />}
          {sways.length > 0 && <SeatWayList i={i} ways={sways} onRecord={onRecord} how={false} />}
          <HowThis>
            Merlin found nobody you know who is tied to {coldOther ? readPath!.to : firstOf(targetOf(cold))}. Connect Google or add your LinkedIn connections, and any warm path shows here.{sways.length > 0 ? ` ${HOLDER_HOW}` : ""}
          </HowThis>
        </div>
      ) : lead === "locked" ? (
        <div className="m-panel-b nopath">
          <p className="m-sub">Warm paths show once the company is open.</p>
        </div>
      ) : (
        <NoPath i={i} steps={steps} line={report} fn={fn} onDraft={onDraft} />
      )}
    </section>
  );
}

/**
 * A note to someone the member has never met, as one row: who (a name only where the member may see it), their role,
 * and Draft a note. `lead`: the card's main way (its button primary); else under the warm ways, labelled "Or write
 * directly", saying "No tie to you yet".
 */
function ColdRow({ route, companyId, onAsk, lead }: { route: RouteView; companyId: string; onAsk: (r: RouteView) => void; lead: boolean }) {
  const [open, setOpen] = useState(false);
  const t = targetOf(route);
  if (!t) return null;
  const named = !t.locked && !t.company;
  const sub = t.sub?.replace(/ · decides$/, "").replace(/^decides$/, "") || null;
  const line = lead ? sub : [sub, "No tie to you yet"].filter(Boolean).join(" · ");
  return (
    <div className="cvw wi-cold" data-wi-cold={lead ? "lead" : "more"}>
      {!lead && <p className="m-eyebrow muted">Or write directly</p>}
      <ul className="cvw-list">
        <li>
          <Av name={t.label} s={44} hid={!named} />
          <span className="cvw-t">
            <b>{named ? t.label : capFirst(t.label)}</b>
            {line && <small>{line}</small>}
          </span>
          <button type="button" className={`m-btn m-btn-sm ${lead ? "m-btn-primary" : "m-btn-secondary"}`} data-wi-draft onClick={() => (named ? setOpen(true) : onAsk(route))}>
            <Ic n="mail" />
            Draft a note
          </button>
        </li>
      </ul>
      {open && named && <PersonDraftSheet r={{ companyId, label: t.label, named: true, sub: t.sub, how: [route.chain] }} onClose={() => setOpen(false)} onNone={() => (setOpen(false), onAsk(route))} />}
    </div>
  );
}

/** The person the read names, as the card's one cold note: their name, their title, and Draft a note (the page's note to them). */
function ReadRow({ name, title, onDraft }: { name: string; title: string | null; onDraft: () => void }) {
  return (
    <div className="cvw wi-cold" data-wi-cold="read">
      <ul className="cvw-list">
        <li>
          <Av name={name} s={44} />
          <span className="cvw-t">
            <b>{name}</b>
            {title && <small>{title}</small>}
          </span>
          <button type="button" className="m-btn m-btn-sm m-btn-primary" data-wi-draft onClick={onDraft}>
            <Ic n="mail" />
            Draft a note
          </button>
        </li>
      </ul>
    </div>
  );
}
