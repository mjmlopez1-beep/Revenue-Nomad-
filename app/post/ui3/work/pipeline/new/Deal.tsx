"use client";

/**
 * One deal: who it is with and what it is worth, where it stands, the one next step, four quick buttons, the people, and what
 * happened so far (lib/pipeToday.ts dealCard, facesOf, historyOf). Everything else that can be done on it is behind "More".
 */
import { priceWords } from "@/lib/dealMore";
import { dealCard, faceLine, facesOf, hereWords, historyOf, priceOf, stepAt, termLines, type HistoryRow } from "@/lib/pipeToday";
import { paperOpens } from "@/lib/dealNext";
import { DEAL_PEOPLE_MAX, OPEN_STAGES, STAGE_WORDS, isOpen, shortDay, startNow, type PipelineRec } from "@/lib/pipeline";
import { SendRetry } from "../../../../send/SendRetry";
import { CardBox, Page, useMore } from "./kit";
import { Mark, factsLine, mySeat, nameOf, titleIn, useHost, whole } from "./host";
import { DealSite } from "./DealSite";
import { LeadOn, useNewLead } from "../../evidence/proof/LeadOn";

/** Rows of history before "See 6 more". */
const HISTORY_SHOWS = 4;

export function DealPage({ r, back, onBack }: { r: PipelineRec; back: string | null; onBack: () => void }) {
  const h = useHost();
  const { x } = h;
  const card = dealCard(r, x);
  // A new lead's own card has the button that answers them.
  const lead = useNewLead(r.id) && r.stage === "replied";
  const taps = lead ? card.taps.filter((t) => t.go !== "write") : card.taps;
  const open = isOpen(r.stage);
  const shut = r.stage === "lost" || r.stage === "notnow";
  const at = stepAt(r);
  const price = priceOf(r);
  const facts = factsLine(h, r);
  const seat = r.pitch ?? mySeat(h);
  // One button for one thing: what the card has is left out of the row under it.
  const has = (go: string) => card.taps.some((t) => t.go === go);
  // The step itself is tapped to change it, as its Change button does. A step without one asks for the day.
  const change = !open ? undefined : (card.taps.find((t) => t.go === "day" || t.go === "meet")?.go ?? "day");
  const priceTap = r.stage === "proposal" ? () => h.sheet({ k: "terms", id: r.id }) : () => h.sheet({ k: "value", id: r.id });
  return (
    <Page
      back={back}
      onBack={onBack}
      head={
        <div className="pn-dh">
          <button type="button" className="pn-mark" tabIndex={-1} aria-hidden="true" aria-label={r.name ? `Open ${r.name}` : "Open this company"} onClick={() => h.tap("open", r)}>
            <Mark r={r} />
          </button>
          <div>
            <h1 data-page-h tabIndex={-1}>
              <button type="button" className="pn-co" data-co={r.company} aria-label={r.name ? `Open ${r.name}` : "Open this company"} onClick={() => h.tap("open", r)}>
                {titleIn(x, r)}
              </button>
            </h1>
            {facts ? (
              <small>{facts}</small>
            ) : (
              (open || r.pitch) && (
                <button type="button" className={`pn-seat${seat ? "" : " is-add"}`} onClick={() => h.sheet({ k: "seat", id: r.id })}>
                  {seat ?? "+ Add your role"}
                </button>
              )
            )}
          </div>
          {open ? (
            <button type="button" className="m-btn m-btn-secondary" data-price onClick={priceTap}>
              {price ?? "Add a price"}
            </button>
          ) : (
            // What a win pays is its card's own headline.
            price && r.stage !== "won" && <b className="pn-worth">{price}</b>
          )}
        </div>
      }
    >
      <SendRetry company={r.company} className="pn-hint" />
      <DealSite r={r} className="pn-link" />
      <LeadOn deal={r.id} />
      {at >= 0 && (
        <button type="button" className="pn-stage" aria-label={`${STAGE_WORDS[r.stage]}. ${hereWords(r, x)}. Move the deal`} onClick={() => h.sheet({ k: "stage", id: r.id })}>
          <span className="pn-bar" aria-hidden="true">
            {OPEN_STAGES.map((k, i) => (
              <i key={k} className={i < at ? "is-done" : i === at ? "is-now" : undefined} />
            ))}
          </span>
          <span className="pn-stage-t">
            <b>{STAGE_WORDS[r.stage]}</b>
            <small>{hereWords(r, x)}</small>
          </span>
        </button>
      )}
      <CardBox id="next" lab={card.label} tone={card.tone} cls={open ? `is-next${card.tone === "hot" ? " is-hot" : ""}` : undefined} title={whole(card.title, r)} line={card.line} lineHot={card.tone === "hot"} onOpen={change && (() => h.tap(change, r, { key: "next" }))} busy={h.busy("next")} taps={taps.map((t) => ({ t: t.t, go: () => h.tap(t.go, r, { key: "next" }) }))} />
      <div className="pn-quick" role="group" aria-label="Quick actions">
        {r.name !== null && (
          <button type="button" onClick={() => h.write(r)}>
            Email
          </button>
        )}
        {!shut && !has("log") && (
          <button type="button" onClick={() => h.go({ k: "call", id: r.id })}>
            Log call
          </button>
        )}
        <button type="button" aria-haspopup="dialog" onClick={() => h.sheet({ k: "more", id: r.id })}>
          More
        </button>
      </div>
      <Terms r={r} />
      <People r={r} />
      <History r={r} />
    </Page>
  );
}

/** What was proposed and when it runs, and the proposal or contract itself. */
function Terms({ r }: { r: PipelineRec }) {
  const h = useHost();
  const { today } = h.x;
  const paper = r.paper;
  if (r.stage !== "proposal" && !paper) return null;
  const from = startNow(r, today)?.start ?? r.start;
  const amount = priceWords(r);
  const what = paper && (
    <span>
      <b>{paper.kind === "contract" ? "Contract" : "Proposal"}</b>
      <small>{paper.state}</small>
    </span>
  );
  const when = termLines(r, from ?? null, today);
  return (
    <section className="pn-card pn-secs" aria-label="Your proposal">
      {r.stage === "proposal" && (
        <button type="button" className="pn-sec" data-terms onClick={() => h.sheet({ k: "terms", id: r.id })}>
          <span>
            <b>{amount ?? "No price yet"}</b>
            {when.map((t) => (
              <small key={t}>{t}</small>
            ))}
          </span>
          <span className="pn-link">{!amount ? "Add a price" : !from ? "Add start date" : "Change"}</span>
        </button>
      )}
      {paper &&
        (paperOpens(paper) ? (
          <button type="button" className="pn-sec" onClick={() => h.tap("paper", r)}>
            {what}
            <span className="pn-link">Open</span>
          </button>
        ) : (
          <div className="pn-sec">{what}</div>
        ))}
    </section>
  );
}

function People({ r }: { r: PipelineRec }) {
  const h = useHost();
  const faces = facesOf(r);
  const full = faces.length >= DEAL_PEOPLE_MAX;
  const add = full ? (
    <small>{DEAL_PEOPLE_MAX} people is the most.</small>
  ) : (
    <button type="button" className="pn-link" onClick={() => h.go({ k: "person", id: r.id })}>
      + Add a person
    </button>
  );
  return (
    <section className="pn-card pn-secs" aria-label="People">
      {faces.map((p, i) => (
        <div key={p.id} className="pn-sec">
          <button type="button" className="pn-face" aria-label={`Change ${p.name ?? p.role}`} onClick={() => h.go({ k: "person", id: r.id, who: p.id })}>
            <b>{p.name ?? p.role}</b>
            {faceLine(p) && <small>{faceLine(p)}</small>}
          </button>
          {i === faces.length - 1 && add}
        </div>
      ))}
      {!faces.length && (
        <div className="pn-sec">
          <span>
            <b>Who makes the call at {nameOf(r)}?</b>
          </span>
          {add}
        </div>
      )}
    </section>
  );
}

function History({ r }: { r: PipelineRec }) {
  const h = useHost();
  const rows = historyOf(r, h.x.day);
  const { shown, left, more } = useMore(rows, HISTORY_SHOWS, r.id);
  const words = (v: HistoryRow) => (
    <>
      <span>
        <b className={v.note ? "pn-note" : undefined}>{v.text}</b>
        {v.sub && <small className="pn-note">{v.sub}</small>}
      </span>
      <small>{shortDay(v.day)}</small>
    </>
  );
  return (
    <section className="pn-card pn-secs" aria-label="History">
      {shown.map((v) =>
        v.note || v.call ? (
          <button key={v.key} type="button" className="pn-sec" aria-label={`Change your note: ${v.sub ?? v.text}`} onClick={() => h.sheet({ k: "note", id: r.id, note: v.note ?? null, ...(v.call ? { call: v.call } : {}) })}>
            {words(v)}
          </button>
        ) : (
          <div key={v.key} className="pn-sec">
            {words(v)}
          </div>
        ),
      )}
      <div className="pn-end">
        <button type="button" className="pn-link" onClick={() => h.sheet({ k: "note", id: r.id, note: null })}>
          + Add a note
        </button>
        {left > 0 && (
          <button type="button" className="pn-link" onClick={more}>
            See {left} more
          </button>
        )}
      </div>
    </section>
  );
}
