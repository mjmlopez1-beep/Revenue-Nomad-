/**
 * The Proof page's own numbers for its member (RN_PROOF_TRACK): how many companies visited and read, the usual time, what they sent
 * and downloaded, over 30 days. Counts alone, on every plan: no company is named here (Who's looking does that).
 */
import { caseParts, usable } from "../evidence/store";
import { loadSeed, loadState } from "../table";
import { dayOf } from "../visitors/core";
import { visitorsPool } from "../visitors/store";
import { bookIn } from "./core";
import { recordsOn } from "./seen";
import { titleOf } from "./store";

export const NUMBER_DAYS = 30;
export interface CaseNumbers {
  id: string;
  title: string;
  companies: number;
  /** The usual time a company read it: half read longer. 0: nobody did. */
  secs: number;
  leads: number;
  pdfs: number;
}
export interface ProofNumbers {
  companies: number;
  readers: number;
  leads: number;
  pdfs: number;
  cases: CaseNumbers[];
}
const middle = (xs: number[]) => ((s) => (s.length ? Math.round((s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2) : 0))([...xs].sort((a, b) => a - b));

/** Null: visits are not recorded. */
export async function proofNumbers(token: string | null, nowMs = Date.now()): Promise<{ numbers: ProofNumbers | null }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = caseParts.meOf(seed, s, token);
  if (!recordsOn()) return { numbers: null };
  const from = dayOf(nowMs, NUMBER_DAYS - 1);
  const rows = (
    await (await visitorsPool()).query<{ company: string; what: string; secs: number }>("SELECT company, what, sum(secs)::int AS secs FROM visitor_reads WHERE member = $1 AND day >= $2::date GROUP BY company, what", [me.id, from])
  ).rows;
  const b = bookIn(s, me.id);
  const leads = (b?.leads ?? []).filter((l) => l.at.slice(0, 10) >= from);
  const mine = new Set((s.evidence?.[me.id] ?? []).filter(usable).map((c) => c.id));
  const count = (ok: (what: string) => boolean) => new Set(rows.filter((r) => ok(r.what)).map((r) => r.company)).size;
  const cases = (b?.pages ?? [])
    .filter((p) => mine.has(p.caseId) && (p.on || rows.some((r) => r.what === p.caseId)))
    .map((p): CaseNumbers => {
      const read = rows.filter((r) => r.what === p.caseId);
      return { id: p.caseId, title: titleOf(s, me.id, p.caseId) || "Case study", companies: read.length, secs: middle(read.map((r) => r.secs)), leads: leads.filter((l) => l.caseId === p.caseId).length, pdfs: count((w) => w === `pdf:${p.caseId}`) };
    })
    .sort((a, b) => b.companies - a.companies || b.secs - a.secs || a.title.localeCompare(b.title));
  return { numbers: { companies: count(() => true), readers: count((w) => mine.has(w)), leads: leads.length, pdfs: count((w) => w.startsWith("pdf:")), cases } };
}
