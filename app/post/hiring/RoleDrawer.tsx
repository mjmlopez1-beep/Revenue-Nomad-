"use client";

/**
 * Hiring now's right drawer for one open role (HiringNow.dc.html, the role panel): the role and who
 * is hiring, the posting (one purchase with its rate and hours once the company is open), Closest
 * evidence (Evidence Bank, Close only: the member's case most like it), the way in, and the actions:
 * open the company, draft a note, add to pipeline, pass to a fractional who fits better.
 *
 * Every lock here is the table's own cell (Tables.tsx RowFact, NameAndTitle) or the record's
 * Unlock company button, so it spends exactly as there: one purchase, the question first where
 * the app asks. Nothing in the drawer spends on a stray click.
 */
import { COMPANY_PRICE, RATES_PRO } from "@/lib/tableFields";
import { SidePanel } from "../ui";
import { planPrice, type PriceMe } from "../price";
import { planKind } from "../display";

/** Who is hiring's line, priced by the member's plan (price.ts): never "1 credit" beside a name the plan shows free. */
export function whoLine(me: PriceMe, open: boolean, rel: string | null | undefined): string {
  const lead = open ? rel ?? "Hiring for the seat" : "Hiring for the seat";
  const pr = planPrice(me, "person", { companyOpen: open });
  if (pr.free) return open ? `${lead}.` : `${lead}. Opens free with the company.`;
  if (pr.capped) return `${lead}. Opens with the company. More open tomorrow.`;
  // Free: a name and title open with the company (owner decision, Dec 16, 2026). Billing off: a credit after it.
  if (planKind(me) === "free") return open ? `${lead}.` : `${lead}. Opens with the company.`;
  return open ? `${lead}. Name and title: 1 credit.` : `${lead}. Opens after the company, then 1 credit.`;
}
import type { Me, PersonRec } from "@/lib/tableTypes";
import { bestBuyer } from "@/lib/moves";
import { IconLock, IconX } from "../../ui/shared";
import { NameAndTitle, engCell } from "../Tables";
import { UnlockCompany } from "../company/sections/Unlock";
import { bundleLead, isOpenRole, shown, type CoInfo, type Row } from "../model";
import { fitOf, fnOf, listedOf, pastHires, rateOf, type Status, type WayIn } from "./hiringModel";
import { useClosest } from "../useClosest";
import { closestOf, labelWords } from "../workbench/closest";
import { useAppMaybe } from "../shell/pages";
import { plural } from "../hooks";
import { coLine } from "../find/findModel";
import { withCommas } from "@/lib/withCommas";
import { CO_ACT_WORDS, IN_PIPELINE } from "../ui3/coActs";
import { evidenceSoonNow } from "@/lib/soon";

/**
 * The member's Evidence Bank case most like this company (GET /api/evidence/closest), with why: it
 * goes into the note and the Proof part of a proposal. Or the way to the first case. Close only.
 */
function ClosestCase({ companyId }: { companyId: string }) {
  const { summary } = useClosest([companyId], true);
  const app = useAppMaybe();
  const r = closestOf(companyId);
  const go = (label: string) =>
    app ? (
      <button type="button" className="tp-flink" onClick={() => app.openPage("evidence")}>
        {label}
      </button>
    ) : null;
  return (
    <section className="hn-sec" aria-label="Closest case study">
      <h3 className="hn-k">Closest case study</h3>
      {!summary ? (
        <span className="hn-sub">Looking in your Evidence Bank.</span>
      ) : !summary.ready ? (
        <>
          <strong>No case yet</strong>
          <span className="hn-sub">
            {summary.drafts ? `${plural(summary.drafts, "draft")} from your seats ${summary.drafts === 1 ? "waits" : "wait"} in Evidence Bank. Finish one and the closest shows here.` : "Write your first case and the closest shows here."} {go(summary.drafts ? "Finish a case" : "Write a case")}
          </span>
        </>
      ) : r ? (
        <>
          <strong>{r.title || "Your closest case"}</strong>
          <span className="hn-sub">
            {labelWords(r.label)}
            {r.same.length ? `: ${r.same.slice(0, 2).join(", ")}` : ""}. It goes into your note and a proposal's case studies. {go("Open the case")}
          </span>
        </>
      ) : (
        <>
          <strong>No close case</strong>
          <span className="hn-sub">
            None of your {plural(summary.ready, "ready case")} is matched to this company. {go("See your cases")}
          </span>
        </>
      )}
    </section>
  );
}

/** Who is hiring for a role: a person on the role marked Hiring for the seat, else the company's best buyer on file. */
export function whoIsHiring(i: CoInfo, r: Row, fn: string | null): { p: PersonRec; rel: string | null } | null {
  const e = r.e!;
  const onRole = e.people.find((p) => p.cells.relationship?.s === "value" && p.cells.relationship.v === "Hiring for the seat") ?? e.people[0];
  if (onRole) return { p: onRole, rel: shown(onRole.cells.relationship) };
  const b = bestBuyer(i.c, fn);
  return b ? { p: b.p, rel: b.rel } : null;
}

export const roleTitle = (r: Row) => {
  const e = r.e!;
  const fn = fnOf(e);
  return shown(e.cells.role) ?? (fn && fn !== "Other" ? `Fractional ${fn}` : "A fractional role");
};

export function RoleDrawer({
  r,
  me,
  status,
  way,
  inPipe,
  close,
  onClose,
  onOpenRecord,
  onNote,
  onPipeline,
  onPass,
  onAddPerson,
  onWay,
  onRates,
  line,
}: {
  r: Row;
  me: Me;
  status: Status;
  way: WayIn;
  inPipe: boolean;
  /** Close features are open (Evidence Bank is a Close feature). */
  close: boolean;
  onClose: () => void;
  onOpenRecord: () => void;
  onNote: () => void;
  onPipeline: () => void;
  onPass: () => void;
  onAddPerson: () => void;
  onWay: () => void;
  onRates: () => void;
  /** What just happened here ("Referred to Rita. You earn 5 credits when they pick it up."), with its link. */
  line: { text: string; go?: { label: string; do: () => void } } | null;
}) {
  const i = r.i;
  const e = r.e!;
  const c = i.c;
  const open = !c.hidden;
  const fn = fnOf(e);
  const fit = fitOf(r, me);
  const listed = listedOf(e);
  const rate = rateOf(r);
  const hoursOn = e.cells.hours && e.cells.hours.s !== "empty";
  const postOn = e.cells.posting?.s === "value";
  const bought = rate === "value" || postOn;
  const who = whoIsHiring(i, r, me.function);
  const facts = [shown(c.cells.industry), shown(c.cells.revenue), shown(c.cells.employees) ? `${shown(c.cells.employees)} people` : null, shown(c.cells.hq)].filter(Boolean).join(" · ");
  const roles = i.engs.filter(isOpenRole).length;
  const tags = [
    shown(e.cells.type),
    listed.words,
    fit.tier ? `${fit.label} fit: ${fit.why}` : "Not your function",
    `Past fractional hires: ${pastHires(i).replace(/^\d+ hires?: /, "")}`,
    ...(c.following ? ["You follow this company"] : []),
    ...(roles > 1 ? [`${withCommas(roles)} open roles here`] : []),
    ...(e.unseen ? ["Not seen in the last scan"] : []),
    open ? "Open for you" : "",
  ].filter(Boolean) as string[];
  const opens = me.proOpens;
  const primary: "open" | "pass" | "note" = !open ? "open" : fit.tier === 0 ? "pass" : status.k === "pitched" ? "open" : "note";
  const btn = (k: typeof primary | "pipe", on = false) => `hn-act${primary === k ? " hn-act-primary" : on ? " on" : ""}`;
  return (
    <SidePanel className="wb-tools hn-drawer" label="Role details" onClose={onClose}>
      <div className="hn-dr">
        <div className="hn-dr-top">
          <span className="hn-cap">
            Open role · {fn ?? "Function not listed"} · {status.label}
          </span>
          <button type="button" className="hn-x" aria-label="Close" onClick={onClose}>
            <IconX size={16} />
          </button>
        </div>
        <h2 className="hn-dr-role">{roleTitle(r)}</h2>
        <div className="hn-dr-co">
          <span className={`hn-tile${open ? "" : " locked"}`} aria-hidden>
            {open ? c.name.split(/\s+/).filter((w) => w !== "and").map((w) => w[0]).join("").slice(0, 2) : <IconLock size={13} />}
          </span>
          <span className="hn-dr-co-t">
            <strong>{open ? c.name : (c.shownName ?? coLine(i).name)}</strong>
            <span>{facts || i.teaser || "Industry, size and HQ not on file yet"}</span>
          </span>
        </div>
        <ul className="hn-tags" aria-label="About this role">
          {tags.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>

        <section className="hn-box" aria-label="The posting">
          <h3>The posting</h3>
          {!open ? (
            <p>
              The title, function and listed date are free.{" "}
              {rate === "none" ? "No rate was posted. The posting and its hours open with the company." : rate === "pro" ? `The posting and its hours open with the company. ${RATES_PRO}.` : "The posting, its rate and its hours open with the company."}
            </p>
          ) : bought ? (
            <>
              <p className="hn-post-facts">
                <strong>{rate === "none" ? "No rate posted" : rate === "pro" ? RATES_PRO : engCell(i, e, "rate")}</strong>
                <strong>{hoursOn ? <>{engCell(i, e, "hours")} hours a week</> : "Hours not posted"}</strong>
              </p>
              {postOn && e.cells.posting?.s === "value" && /^https?:\/\//i.test(e.cells.posting.v) && (
                <a className="hn-link" href={e.cells.posting.v} target="_blank" rel="noopener noreferrer">
                  Read the full posting
                </a>
              )}
            </>
          ) : (
            <>
              <p>
                You can see this company, so its posting is one purchase: the full text{rate === "none" || rate === "pro" ? "" : ", the posted rate"} and the hours.{rate === "none" ? " No rate was posted." : rate === "pro" ? ` ${RATES_PRO}.` : ""}
              </p>
              <span className="hn-buy">{engCell(i, e, bundleLead(e) ?? "rate")}</span>
            </>
          )}
          <button type="button" className="tp-flink hn-link" onClick={onRates}>
            {fn ? `${fn} rate benchmarks` : "Rate benchmarks"}
          </button>
        </section>

        <section className="hn-sec" aria-label="Who is hiring">
          <h3 className="hn-k">Who is hiring</h3>
          {who ? (
            <div className="hn-who">
              <NameAndTitle i={i} e={e} p={who.p} />
              <span className="hn-sub">{whoLine(me, open, who.rel)}</span>
            </div>
          ) : (
            <div className="hn-who">
              <strong className="hn-muted">Nobody on file yet</strong>
              <span className="hn-sub">Know who is hiring here? Tell Merlin.</span>
              {open && (
                <button type="button" className="hn-earn" data-earn="1 credit" aria-label="Add who is hiring, plus 1 credit" onClick={onAddPerson}>
                  Add who is hiring
                </button>
              )}
            </div>
          )}
        </section>

        {/* Evidence Bank is a Close feature (BUILD_PLAN part 8): its place here shows only on Ultra. */}
        {close && !evidenceSoonNow() && <ClosestCase companyId={c.id} />}

        <section className="hn-sec" aria-label="Your warm path">
          <h3 className="hn-k">Your warm path</h3>
          <strong>{way.text}</strong>
          <span className="hn-sub">
            {way.has ? (open ? way.sub : "A fellow fractional held a seat here. Their name is free once the company is open.") : "Nobody you know is linked to this company yet."}{" "}
            <button type="button" className="tp-flink" onClick={onWay}>
              {way.has && open ? "See the path" : "Find a path in Warm paths"}
            </button>
          </span>
        </section>

        <div className="hn-acts">
          {!open ? (
            <span className="hn-open">
              <UnlockCompany id={c.id} rate={rate !== "none" && rate !== "pro"} roles />
              {/* At the trial's daily cap the unlock above says the one answer (P12); nothing more here. */}
              {!(opens && opens.left <= 0) && (
                <span className="hn-sub">
                  {opens ? `Free to open on your trial: ${opens.left} of ${withCommas(opens.of)} companies left today, each with everything on it.` : `Normally ${COMPANY_PRICE} credits.`} It also opens the posting{roles > 1 ? " for every open role here." : ", its rate and hours."}
                </span>
              )}
            </span>
          ) : (
            <button type="button" className={`${btn("open")} hn-wide`} onClick={onOpenRecord}>
              Open the company page
            </button>
          )}
          <button type="button" className={btn("note")} onClick={onNote}>
            Draft a note
          </button>
          <button type="button" className={btn("pipe", inPipe)} aria-pressed={inPipe} onClick={onPipeline}>
            {inPipe ? (status.k === "pitched" ? `${IN_PIPELINE} · Reached out` : IN_PIPELINE) : CO_ACT_WORDS.pipeline}
          </button>
          <button type="button" className={`${btn("pass")} hn-wide`} onClick={onPass}>
            Refer it to a fractional who fits better
          </button>
          {line && (
            <span role="status" className="hn-line">
              {line.text}{" "}
              {line.go && (
                <button type="button" className="tp-flink" onClick={line.go.do}>
                  {line.go.label}
                </button>
              )}
            </span>
          )}
        </div>
      </div>
    </SidePanel>
  );
}
