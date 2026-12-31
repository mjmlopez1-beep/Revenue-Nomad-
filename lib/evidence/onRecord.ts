/**
 * What a company's own seats say for the closest proof, read from its record: why they hired, whether the founders still led the
 * selling, the functions open now and the ones whose seat ended. The same facts lib/evidence/store.ts companyFactsIn reads from the
 * table, so the company page, a note, the read and the connector agree with Evidence Bank's own match. Every one of them is free,
 * at a locked company too. Pure.
 */
import { companyHiringNow, openOnFile } from "../openNow";
import type { CompanyRec } from "../tableTypes";
import { FOUNDER_REASON, FOUNDER_WHY, type CompanyWork } from "./match";

const cellV = (c: { s: string; v?: string } | undefined): string | null => (c && c.s === "value" && c.v ? c.v : null);

export function workOn(c: Pick<CompanyRec, "engagements">, nowMs = Date.now()): CompanyWork {
  const reasons = new Set<string>();
  const openFns = new Set<string>();
  const endedFns = new Set<string>();
  let founderLed = false;
  for (const e of c.engagements) {
    const fn = cellV(e.cells.function);
    const reason = cellV(e.cells.reason);
    if (reason) reasons.add(reason);
    if (reason === FOUNDER_REASON || (cellV(e.cells.whyNow) ?? "").split(/,\s*/).includes(FOUNDER_WHY)) founderLed = true;
    if (!fn) continue;
    if (openOnFile(e)) {
      if (companyHiringNow(e, nowMs)) openFns.add(fn);
    } else if (cellV(e.cells.status) === "Ended") endedFns.add(fn);
  }
  return { founderLed, reasons: [...reasons].sort(), openFns: [...openFns].sort(), endedFns: [...endedFns].sort() };
}
