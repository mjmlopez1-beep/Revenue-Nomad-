"use client";

/**
 * Who's looking on Home (RN_LOOK_HOME; what each says is the server's, lib/visitors/home.ts, and which one shows is slot.ts). `HomeLead`: someone sent the form on the member's
 * page, above everything until they reply or open the deal. It says what their list of leads says (evidence/proof/Leads.tsx). `HomeCard`: one card at most, between Today and Your targets.
 */
import { useState, type ReactNode } from "react";
import { useToast } from "../../../ui/shared";
import { SlackMark } from "../../../ui/ServiceIcon";
import { trySave } from "../../../ui/tryAgain";
import { shortDay } from "@/lib/pipeline";
import type { Offer } from "@/lib/visitors/asks";
import { firstWord, replyHref, roleAt } from "@/lib/visitors/lead";
import { FITS_WORDS, homeWords, howLong, kindWords, sizePlace } from "@/lib/visitors/words";
import type { HomeCardData, HomeCounts } from "@/lib/visitors/home";
import type { LookingRow } from "@/lib/visitors/read";
import { openPlans } from "../../Billing";
import { openEvidence } from "../../evidence/open";
import { loadPipeline, usePipeline } from "../../pipelineStore";
import { useApp } from "../../shell/pages";
import { askLookSetup, setCrystalView, setLookView } from "../crystalView";
import { setDealFocus } from "../dealFocus";
import { dealOf, dealStep, pastTarget } from "../dealState";
import { Ic } from "../icons";
import { FromVisit } from "../LookNote";
import { Logo, nameOf } from "../Looking";
import { useNextStep } from "../NextStep";
import { Av } from "../parts";
import * as proof from "../work/evidence/proof/api";
import type { HomeNews } from "./homeNew";
import { Mark, type MadeUp } from "./stepPics";
import "../looking.css";
import "./homeCard.css";

const longDay = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
export const Fits = () => (
  <span className="hc-fits">
    <Ic n="check" />
    {FITS_WORDS}
  </span>
);

/* ---------- a lead ---------- */

function whenWords(at: string): string {
  const d = new Date(at);
  const back = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  const day = back <= 0 ? "Today" : back === 1 ? "Yesterday" : d.toLocaleDateString("en-US", { month: "long", day: "numeric" });
  return `${day}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}
export function HomeLead({ v, onGone }: { v: HomeNews; onGone: (id: string) => void }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  /** The same lead after Undo. */
  const [now, setNow] = useState<proof.LeadView | null>(null);
  const sent = v.next.lead;
  if (!sent) return null;
  const l = now?.id === sent.id ? now : sent;
  const deal = l.deal;
  const first = firstWord(l.name);
  const role = roleAt(l);
  // Answered is saved at once. The card goes when the member is back from their email.
  const done = () => void trySave(toast, () => c.act({ type: "settings", leadDone: l.id }, { quiet: true, silentError: true }));
  const undo = async () => {
    setBusy(true);
    const r = await proof.leadUndo(l.id);
    setBusy(false);
    if (proof.failed(r)) return toast(r.error, true);
    setNow(r.leads.find((x) => x.id === l.id) ?? null);
    toast(deal!.was ? `${l.company!.name} is back at ${deal!.was}` : `${l.company!.name} is off your pipeline`, false, { only: true });
    void loadPipeline(true);
  };
  return (
    <section className="hc hc-lead" aria-labelledby="hc-lead-h" data-home-lead={l.id}>
      <div className="hc-l">
        <span className="hc-tab">{sent.waiting > 1 ? `${sent.waiting} new leads` : "New lead"}</span>
        <h2 id="hc-lead-h">{l.name} wants to talk to you.</h2>
        <div className="hc-who">
          <Av name={l.name} s={52} />
          <span>
            <b>{role || l.email}</b>
            {l.company?.locked ? <small data-lead-locked>Company record locked</small> : null}
            <small>{whenWords(l.at)}</small>
          </span>
        </div>
        {l.note ? <blockquote>“{l.note}”</blockquote> : null}
        <div className="hc-go">
          <a className="m-btn m-btn-primary" href={replyHref(l, c.me.name)} onClick={() => (done(), setTimeout(() => onGone(l.id), 400))} data-lead-reply>
            Reply to {first}
          </a>
          {deal ? (
            <button type="button" className="m-btn m-btn-secondary" onClick={() => (done(), setDealFocus(deal.id), c.openPage("pipeline"))} data-lead-deal>
              Open the deal
            </button>
          ) : null}
        </div>
        {sent.waiting > 1 ? (
          <a className="hc-all" href="/?p=evidence&lead=1" data-lead-all>
            See all leads
          </a>
        ) : null}
      </div>
      {l.reads.length || deal?.moved ? (
        <div className="hc-p">
          {l.reads.length ? (
            <>
              <h3>What {first} read</h3>
              <ul className="hc-reads">
                {l.reads.slice(0, 5).map((r, n) => (
                  <li key={n}>
                    <span>{r.title}</span>
                    {r.secs >= 1 ? <small>{howLong(r.secs).replace(/minutes?/, "min").replace(/seconds?/, "sec")}</small> : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {deal?.moved ? (
            <p className="hc-moved">
              <Ic n="check" />
              <span>{deal.was ? "Moved to Replied in Pipeline" : "Added to Pipeline at Replied"}</span>
              <button type="button" disabled={busy} onClick={() => void undo()} data-lead-undo>
                Undo
              </button>
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/* ---------- the numbers ---------- */

/** One span of days: the visits join the companies once 30 days of them are counted (x.since: the day the counting began, until then). */
function Counts({ x, low = false }: { x: HomeCounts; low?: boolean }) {
  const top = Math.max(1, ...x.days.map((d) => d.n));
  const whole = x.visits > 0 && !x.since;
  const tall = whole && x.days.length > 1;
  const visits = whole ? `${x.visits === 1 ? "visit" : "visits"} in 30 days` : null;
  const companies = x.companies ? `${x.companies === 1 ? "company" : "companies"}${whole ? "" : " in the last 30 days"}` : null;
  return (
    <figure className={`hc-n${low ? " low" : ""}`} data-home-counts aria-label={[visits && `${x.visits} ${visits}`, companies && `${x.companies} ${companies}`].filter(Boolean).join(", ")}>
      <div className="hc-big">
        {visits ? (
          <span>
            <b>{x.visits.toLocaleString("en-US")}</b>
            <small>{visits}</small>
          </span>
        ) : null}
        {companies ? (
          <span>
            <b>{x.companies}</b>
            <small>
              <i aria-hidden />
              {companies}
            </small>
          </span>
        ) : null}
      </div>
      {tall ? (
        <>
          <div className="hc-bars" aria-hidden>
            {x.days.map((d) => (
              <span key={d.day} title={d.n ? `${shortDay(d.day)}: ${d.n} ${d.n === 1 ? "visit" : "visits"}${d.named ? `, ${d.named} by a company Merlin knows` : ""}` : undefined}>
                {d.n - d.named ? <i style={{ height: `${((d.n - d.named) / top) * 100}%` }} /> : null}
                {d.named ? <i className="co" style={{ height: `${(d.named / top) * 100}%` }} /> : null}
              </span>
            ))}
          </div>
          <div className="hc-ax" aria-hidden>
            <span>{shortDay(x.days[0].day)}</span>
            <span>Today</span>
          </div>
        </>
      ) : null}
    </figure>
  );
}

/* ---------- the picture on an ask ---------- */

const EX: { name: MadeUp; kind: string; line: string; when: string; fits: boolean }[] = [
  { name: "Birchwell Software", kind: "Software company", line: "Read your pricing", when: "Today", fits: false },
  { name: "Dunmere Freight", kind: "Freight company", line: FITS_WORDS, when: "About page", fits: true },
];
export function Example({ free }: { free: boolean }) {
  return (
    <div className="hc-ex">
      <ul className="hc-float">
        {EX.map((x) => (
          <li key={x.name}>
            {free ? (
              <span className="lk-lock" aria-hidden style={{ width: 36, height: 36 }}>
                <Ic n="lock" />
              </span>
            ) : (
              <Mark n={x.name} s={36} />
            )}
            <span>
              <b>{free ? x.kind : x.name}</b>
              {x.fits ? <Fits /> : <small>{x.line}</small>}
            </span>
            <em>{x.when}</em>
          </li>
        ))}
      </ul>
      <div className="hc-float hc-slack">
        <SlackMark size={26} />
        <span>
          <b>{free ? "A software company read your pricing." : "Someone at Birchwell Software read your pricing."}</b>
          <small>Merlin in Slack, 10:42 AM</small>
        </span>
      </div>
    </div>
  );
}

/* ---------- the one card ---------- */

export function HomeCard({ v, card, notNow, quiet = false }: { /** The page's lime button is another (the new Home). */ quiet?: boolean; v: HomeNews; /** What slot.ts picked. */ card: HomeCardData; notNow: (id: Offer) => void }) {
  const c = useApp();
  const toast = useToast();
  const { counts } = v.next;
  const free = v.plan?.name === "free";
  const see = () => (setCrystalView("looking"), setLookView("30"), c.openPage("radar"));
  const setUp = () => (askLookSetup(), setCrystalView("looking"), c.openPage("radar"));
  const Not = ({ id, quiet = false }: { id: Offer; quiet?: boolean }) => (
    <button type="button" className={quiet ? "dl-link" : "m-btn m-btn-secondary"} onClick={() => notNow(id)} data-home-notnow>
      Not now
    </button>
  );
  const ask = (tab: ReactNode, head: string, line: string, go: ReactNode, side: ReactNode, cls = "") => (
    <section className={`hc ${cls}`} aria-labelledby="hc-h" data-home-card={card.is}>
      <div className="hc-l">
        <span className="hc-tab soft">{tab}</span>
        <h2 id="hc-h">{head}</h2>
        <p>{line}</p>
        <div className="hc-go">{go}</div>
      </div>
      <div className="hc-p">{side}</div>
    </section>
  );
  const thin = (head: string, line: string | null, go: ReactNode) => (
    <section className="hc hc-thin" aria-labelledby="hc-h" data-home-card={card.is}>
      <div>
        <span className="hc-tab">Who&apos;s looking</span>
        <h2 id="hc-h">{head}</h2>
        {line ? <p>{line}</p> : null}
      </div>
      <div className="hc-go">{go}</div>
    </section>
  );
  const go = (label: string, onClick: () => void) => (
    <button type="button" className={`m-btn ${quiet ? "m-btn-secondary" : "m-btn-primary"}`} onClick={onClick} data-home-go>
      {label}
    </button>
  );
  switch (card.is) {
    case "company":
      return <CompanyCard v={v} row={card.row} step={card.step ?? null} see={see} />;
    case "site":
      return ask("New", "See which companies visit your website", "Slack tells you the day they visit.", <>{go("Set it up", setUp)}<Not id="site" /></>, <Example free={free} />, "ex");
    case "rest":
      return ask(<><Ic n="check" />Your Proof page is tracked</>, "See who visits the rest of your website", "Merlin sees only your Proof page today.", <>{go("Track my website", setUp)}<Not id="rest" /></>, counts.companies || (counts.visits && !counts.since) ? <Counts x={counts} /> : <Example free={free} />, counts.companies || (counts.visits && !counts.since) ? "" : "ex");
    case "proof": {
      const n = card.studies.length;
      return ask(
        <><Ic n="check" />{n} case {n === 1 ? "study" : "studies"} ready</>, "Start your Proof page", n === 1 ? "One public page shows your case study." : "One public page shows all your case studies.",
        <>{go("See my Proof page", () => openEvidence(c))}<Not id="proof" /></>,
        <div className="hc-page" aria-hidden>
          <div className="hc-page-h">
            <Av name={card.name} s={44} />
            <b>{card.name}</b>
          </div>
          <ul>
            {card.studies.slice(0, 3).map((t, k) => (
              <li key={k}>{t}</li>
            ))}
          </ul>
        </div>, "page",
      );
    }
    case "silent":
      return thin(`No visits to ${card.website} since ${longDay(card.since)}.`, "A website change can remove the Merlin line.", <>{go("Check my website", setUp)}<Not id="silent" quiet /></>);
    case "quiet": {
      const what = card.where === "site" ? "Your website" : card.where === "proof" ? "Your Proof page" : "Your pages";
      const link = card.link;
      const copy = () => void navigator.clipboard.writeText(link!).then(() => toast("Your Proof link is copied."), () => toast("That didn't copy. Try again.", true));
      return thin(
        `${what} had ${counts.visits} ${counts.visits === 1 ? "visit" : "visits"} ${counts.since ? `since ${longDay(counts.since)}` : "in the last 30 days"}.`,
        link ? "Your Proof page is one more way to be found." : null,
        <>{link ? go("Copy my Proof link", copy) : null}<button type="button" className="m-btn m-btn-secondary" onClick={see}>See the visits</button></>,
      );
    }
  }
}

function CompanyCard({ v, row: r, step, see }: { v: HomeNews; row: LookingRow; step: string | null; see: () => void }) {
  const c = useApp();
  const { counts } = v.next;
  const pipe = usePipeline(false).view;
  const open = !!r.id && !r.locked && !r.shut;
  const next = useNextStep(open ? [r.id!] : []);
  const i = r.id ? c.byId.get(r.id) ?? null : null;
  const name = nameOf(r, i);
  const deal = r.id ? dealOf(pipe?.entries, r.id) : null;
  // A deal further on has a step of its own. Before that, a name is on the button only when there is a way to write to them.
  const label = pastTarget(deal) ? dealStep(deal) : step;
  const unnamed = r.locked;
  const free = v.plan?.name === "free";
  return (
    <>
      <section className="hc" aria-labelledby="hc-h" data-home-card="company">
        <div className="hc-l">
          <span className="hc-tab">Who&apos;s looking</span>
          <div className="hc-co">
            <Logo r={r} i={i} s={44} />
            <h2 id="hc-h">
              {unnamed ? kindWords(r.about) : name} {homeWords({ days: r.days ?? [], dayCount: r.dayCount ?? 0, latest: r.latest ?? v.today, back: r.back ?? false }, v.today)}
            </h2>
          </div>
          {r.fits ? <Fits /> : unnamed && sizePlace(r.about) ? <p>{sizePlace(r.about)}</p> : null}
          <div className="hc-go">
            {unnamed && free ? (
              <button type="button" className="m-btn m-btn-primary" onClick={() => openPlans("looking")} data-home-go>
                See names with Pro
              </button>
            ) : open && label ? (
              <button type="button" className="m-btn m-btn-primary" onClick={() => next.go(r.id!)} data-home-go>
                {label}
              </button>
            ) : r.id ? (
              <button type="button" className="m-btn m-btn-primary" onClick={() => c.openCompany(r.id!)} data-home-go>
                {unnamed || name.length > 24 ? "See the company" : `See ${name}`}
              </button>
            ) : null}
            {counts.companies > 1 || !r.id ? (
              <button type="button" className={`m-btn ${r.id || (unnamed && free) ? "m-btn-secondary" : "m-btn-primary"}`} onClick={see} data-home-all>
                {counts.companies > 1 ? `See all ${counts.companies}` : "See the visits"}
              </button>
            ) : null}
          </div>
        </div>
        <div className="hc-p">
          <Counts x={counts} />
        </div>
      </section>
      <FromVisit.Provider value>{next.sheet}</FromVisit.Provider>
    </>
  );
}
