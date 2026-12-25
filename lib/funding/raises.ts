/**
 * Raises kept per offering (State.funding.raises): an original Form D and its D/A amendments are
 * one raise. Pure, so the backfill, the daily run and the tests share it.
 *
 * A filing joins a raise on file when it has the raise's SEC file number, when it is one of the
 * raise's filings already, when its previous accession is one of them (a D/A), or when it is for
 * the same company with the same date of first sale (a correction filed as a new D). Else, with
 * something sold, it starts a raise. The latest filing's amounts win: a D/A says how much was sold
 * by then. Nothing about a person is ever passed in.
 */
import { FUNDING_SOURCE, raiseDay, type FundingRaise, type FundingRecord, type FundingRule, type FundingState } from "./types";
import { amountBand } from "./sec";

/** One filing as a raise reads it, once matched to a company. */
export interface RaiseFiling {
  companyId: string;
  rule: FundingRule;
  fileNum: string;
  accession: string;
  previousAccession: string | null;
  /** YYYY-MM-DD */
  filed: string;
  firstSale: string | null;
  sold: number | null;
  offered: number | null;
  round: string | null;
  industry: string | null;
}

/** The raise on file this filing belongs to, if any. */
export function raiseFor(raises: readonly FundingRaise[], x: Pick<RaiseFiling, "companyId" | "fileNum" | "accession" | "previousAccession" | "firstSale">): FundingRaise | undefined {
  return (
    raises.find((r) => (!!x.fileNum && r.fileNum === x.fileNum) || r.accessions.includes(x.accession) || (!!x.previousAccession && r.accessions.includes(x.previousAccession))) ??
    (x.firstSale ? raises.find((r) => r.companyId === x.companyId && r.firstSale === x.firstSale) : undefined)
  );
}

/**
 * Put one filing into the raises: "added" (a new raise), "updated" (a filing of a raise on file:
 * its amounts when it is the latest), "same" (read before), or "none" (nothing sold, no raise).
 */
export function mergeFiling(raises: FundingRaise[], x: RaiseFiling, nowIso: string, via: FundingRaise["via"]): "added" | "updated" | "same" | "none" {
  const r = raiseFor(raises, x);
  if (r) {
    if (x.fileNum && !r.fileNum) r.fileNum = x.fileNum;
    if (r.accessions.includes(x.accession)) {
      // A legacy event read again from the data sets: its exact amounts come now.
      if (r.sold == null && x.sold != null && x.sold > 0) {
        Object.assign(r, amounts(x));
        delete r.about;
      }
      return "same";
    }
    r.accessions.push(x.accession);
    if (x.filed < r.filed) r.filed = x.filed;
    if (x.filed >= r.lastFiled) {
      r.lastFiled = x.filed;
      if (x.sold != null && x.sold > 0) Object.assign(r, amounts(x));
      if (x.round) r.round = x.round;
      if (x.industry) r.industry = x.industry;
    }
    if (!r.firstSale && x.firstSale) r.firstSale = x.firstSale;
    return "updated";
  }
  if (!(x.sold != null && x.sold > 0)) return "none";
  raises.push({
    companyId: x.companyId,
    fileNum: x.fileNum,
    accessions: [x.accession],
    filed: x.filed,
    lastFiled: x.filed,
    firstSale: x.firstSale,
    ...amounts(x),
    round: x.round,
    industry: x.industry,
    rule: x.rule,
    at: nowIso,
    via,
    source: FUNDING_SOURCE,
  });
  return "added";
}

const amounts = (x: Pick<RaiseFiling, "sold" | "offered">) => ({ sold: x.sold, offered: x.offered, band: amountBand(x.sold ?? 0) });

/** A legacy event as a raise (its band and day; the exact amount comes when the data sets read its filing). */
export function raiseOfRecord(e: FundingRecord): FundingRaise {
  return { companyId: e.companyId, fileNum: "", accessions: [e.accession], filed: e.filed, lastFiled: e.filed, firstSale: e.firstSale, sold: null, offered: null, band: e.band, about: e.about, round: e.round, industry: null, rule: "name", at: e.at, via: "daily", source: FUNDING_SOURCE };
}

/** Raises still kept: those that happened inside `keepMs` before now, for companies still on file. */
export function keptRaises(raises: readonly FundingRaise[], nowMs: number, keepMs: number, onFile?: (id: string) => boolean): FundingRaise[] {
  return raises.filter((r) => nowMs - Date.parse(`${raiseDay(r)}T12:00:00Z`) <= keepMs && (!onFile || onFile(r.companyId)));
}

/** Raises by company. */
export function raisesByCompany(raises: readonly FundingRaise[] | undefined): Map<string, FundingRaise[]> {
  const m = new Map<string, FundingRaise[]>();
  for (const r of raises ?? []) {
    const l = m.get(r.companyId);
    if (l) l.push(r);
    else m.set(r.companyId, [r]);
  }
  return m;
}

/** The raises in the state, with any legacy event (kept before raises were) read in as one. A copy: changing it changes no state. */
export function raisesInState(f: Pick<FundingState, "raises" | "events"> | undefined): FundingRaise[] {
  const out: FundingRaise[] = (f?.raises ?? []).map((r) => ({ ...r, accessions: [...r.accessions] }));
  for (const e of f?.events ?? []) if (!out.some((r) => r.accessions.includes(e.accession))) out.push(raiseOfRecord(e));
  return out;
}
