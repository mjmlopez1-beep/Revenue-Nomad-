"use client";

/**
 * One deal: who it is with and what it is worth, where it stands, the one next step, four quick buttons, the people, and what
 * happened so far (lib/pipeToday.ts dealCard, facesOf, historyOf). Everything else that can be done on it is behind "More".
 */
import { dealCard, dollars, faceLine, facesOf, hereWords, historyOf, priceOf, stepAt, type HistoryRow } from "@/lib/pipeToday";
import { monthLong, paperOpens } from "@/lib/dealNext";
import { DEAL_PEOPLE_MAX, OPEN_STAGES, STAGE_WORDS, isOpen, shortDay, startNow, type PipelineRec } from "@/lib/pipeline";
import { SendRetry } from "../../../../send/SendRetry";
import { CardBox, Page, useMore } from "./kit";
import { Mark, nameOf, titleOf, useHost, whole } from "./host";

/** Rows of history before "See 6 more". */
const HISTORY_SHOWS = 4;

export function DealPage({ r, back, onBack }: { r: PipelineRec; back: string | null; onBack: () => void }) {
  const h = useHost();
  const { x } = h;
  const card = dealCard(r, x);
  const open = isOpen(r.stage);
  const shut = r.stage === "lost" || r.stage === "notnow";
  const at = stepAt(r);
  const price = priceOf(r);
  const priceTap = r.stage === "won" ? () => h.won(r.id) : r.stage === "proposal" ? () => h.sheet({ k: "terms", id: r.id }) : () => h.sheet({ k: "value", id: r.id });
  return (
    <Page
      back={back}
      onBack={onBack}
      head={
        <div className="pn-dh">
          <button type="button" className="pn-mark" aria-label={r.name ? `Open ${r.name}` : "Open this company"} onClick={() => h.tap("open", r)}>
            <Mark r={r} />
          </button>
          <div>
            <h1 data-page-h tabIndex={-1}>
              {titleOf(r)}
            </h1>
            {(open || r.pitch) && (
              <button type="button" className="pn-seat" onClick={() => h.sheet({ k: "seat", id: r.id })}>
                {r.pitch ?? "Add the seat you pitch"}
              </button>
            )}
          </div>
          {open || r.stage === "won" ? (
            <button type="button" className="m-btn m-btn-secondary" data-price onClick={priceTap}>
              {price ?? "Add a price"}
            </button>
          ) : (
            price && <b className="pn-worth">{price}</b>
          )}
        </div>
      }
    >
      <SendRetry company={r.company} className="pn-hint" />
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
      <CardBox id="next" lab={card.label} tone={card.tone} cls={open ? `is-next${card.tone === "hot" ? " is-hot" : ""}` : undefined} title={whole(card.title, r)} line={card.line} busy={h.busy("next")} taps={card.taps.map((t) => ({ t: t.t, go: () => h.tap(t.go, r, { key: "next" }) }))} />
      <div className="pn-quick" role="group" aria-label="Quick actions">
        <button type="button" onClick={() => h.write(r)}>
          Email
        </button>
        {!shut && (
          <button type="button" onClick={() => h.go({ k: "call", id: r.id })}>
            Log call
          </button>
        )}
        {(open || r.stage === "won") && (
          <button type="button" onClick={() => h.go({ k: "remind", id: r.id })}>
            Remind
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
  const amount = r.once ? `${dollars(r.once)} once` : r.value ? `${dollars(r.value)} a month` : null;
  const what = paper && (
    <span>
      <b>{paper.kind === "contract" ? "Contract" : "Proposal"}</b>
      <small>{paper.state}</small>
    </span>
  );
  const when = from ? `From ${monthLong(from, today)}${r.once ? "" : r.months ? `, for ${r.months === 1 ? "1 month" : `${r.months} months`}` : ", ongoing"}` : amount ? "No start month yet" : null;
  return (
    <section className="pn-card pn-secs" aria-label="Your proposal">
      {r.stage === "proposal" && (
        <button type="button" className="pn-sec" data-terms onClick={() => h.sheet({ k: "terms", id: r.id })}>
          <span>
            <b>{amount ?? "No price yet"}</b>
            {when && <small>{when}</small>}
          </span>
          <span className="pn-link">{!amount ? "Add a price" : !from ? "Add a month" : "Change"}</span>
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
            <b>Who decides at {nameOf(r)}?</b>
          </span>
          {add}
        </div>
      )}
    </section>
  );
}

function History({ r }: { r: PipelineRec }) {
  const h = useHost();
  const rows = historyOf(r);
  const { shown, left, more } = useMore(rows, HISTORY_SHOWS, r.id);
  const day = (v: HistoryRow) => shortDay(h.x.day(v.at));
  return (
    <section className="pn-card pn-secs" aria-label="History">
      {shown.map((v) =>
        v.note ? (
          <button key={v.key} type="button" className="pn-sec" aria-label={`Change your note: ${v.text}`} onClick={() => h.sheet({ k: "note", id: r.id, note: v.note! })}>
            <span>
              <b className="pn-note">{v.text}</b>
            </span>
            <small>{day(v)}</small>
          </button>
        ) : (
          <div key={v.key} className="pn-sec">
            <span>
              <b>{v.text}</b>
              {v.sub && <small>{v.sub}</small>}
            </span>
            <small>{day(v)}</small>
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
