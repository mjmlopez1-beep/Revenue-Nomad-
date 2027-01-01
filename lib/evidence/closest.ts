/**
 * The member's closest proof at a company: one rule every part of Merlin uses (the company read's "Your angle", the
 * outreach note's proof line, Opportunity evidence's Why you, Crystal Ball's order, the company page's Closest proof
 * card and the connector's get_company, find_clients and prep_meeting).
 *
 *   A ready case with a result (an outcome with what, before and after, as the member typed it) that reads Same or
 *   Close to the company (lib/evidence/match.ts, from the company's free facts: industry, size, revenue, how it sells),
 *   closest first. None: the caller falls back to the member's seats, as before.
 *
 * Only ready, checked cases ever reach here (lib/table.ts storyProofOf: a draft or one still marked Check this never
 * does). Pure, no I/O: safe on the page and the server.
 */
import { rankCases, type CompanyFacts, type CompanyWork } from "./match";
import type { MatchLabel } from "./types";
import { twoEnds } from "../cases/read";

/** A case as the proof list carries it (lib/outreachStory.ts CaseProof). */
export interface ProofCase {
  id: string;
  client: string;
  industry: string | null;
  size: string | null;
  revenue: string | null;
  fn: string | null;
  motion?: string | null;
  problems?: string[] | null;
  workType?: string[] | null;
  title?: string | null;
  strict?: true;
  outcome: { k: string; before: string; after: string; unit?: string } | null;
  took?: string | null;
}

/** The company's side: its free facts. The signals on file are optional. `work`: what its seats say, read only for a case that must share the work (`strict`). */
export type ProofCompany = { industry: string | null | undefined; size: string | null | undefined; revenue?: string | null; motion?: string | null } & Partial<Pick<CompanyFacts, "founderLed" | "reasons" | "openFns" | "endedFns">> & { work?: () => CompanyWork };

export interface ClosestProof<C extends ProofCase = ProofCase> {
  c: C;
  label: Exclude<MatchLabel, "Different">;
  same: string[];
  diff: string[];
}

const flat = (x: unknown) => String(x ?? "").trim();
/** A case with a result: what was measured, before and after. */
export const hasResult = (c: Pick<ProofCase, "outcome">) => !!c.outcome && !!flat(c.outcome.k) && !!flat(c.outcome.before) && !!flat(c.outcome.after) && twoEnds(c.outcome);

/** Every case with a result that reads Same or Close to the company, closest first. */
export function closestCases<C extends ProofCase>(cases: readonly C[] | null | undefined, co: ProofCompany): ClosestProof<C>[] {
  const withResult = (cases ?? []).filter(hasResult);
  if (!withResult.length) return [];
  const strict = withResult.some((c) => c.strict);
  const work = strict ? co.work?.() : undefined;
  const facts: CompanyFacts = {
    industry: flat(co.industry),
    size: flat(co.size),
    revenue: flat(co.revenue),
    motion: flat(co.motion),
    founderLed: !!co.founderLed,
    reasons: co.reasons ?? [],
    openFns: co.openFns ?? [],
    endedFns: co.endedFns ?? [],
    ...(work && { founderLed: work.founderLed, reasons: work.reasons, openFns: work.openFns, endedFns: work.endedFns }),
  };
  const byId = new Map(withResult.map((c, k) => [c.id || `#${k}`, c]));
  const ranked = rankCases(
    withResult.map((c, k) => ({
      id: c.id || `#${k}`,
      title: flat(c.title) || flat(c.client),
      updatedAt: "",
      industry: flat(c.industry),
      size: flat(c.size),
      revenue: flat(c.revenue),
      motion: flat(c.motion),
      fn: flat(c.fn),
      problems: c.problems ?? [],
      workType: c.workType ?? [],
    })),
    facts,
    strict,
  );
  return ranked.filter((r) => r.label !== "Different").map((r) => ({ c: byId.get(r.caseId)!, label: r.label as "Same" | "Close", same: r.same, diff: r.diff }));
}

/** The closest case with a result, or null (the caller falls back to seats). */
export const closestCase = <C extends ProofCase>(cases: readonly C[] | null | undefined, co: ProofCompany): ClosestProof<C> | null => closestCases(cases, co)[0] ?? null;

/** The result in the member's own numbers: "win rate from 22% to 31% in 6 months". */
export function resultWords(c: Pick<ProofCase, "outcome" | "took">): string {
  const o = c.outcome;
  if (!o) return "";
  const unit = (v: string) => `${v}${o.unit && v && !v.endsWith(o.unit) ? (/^[%x]$/.test(o.unit) ? o.unit : ` ${o.unit}`) : ""}`.trim();
  const k = /^[A-Z]{2,}/.test(flat(o.k)) ? flat(o.k) : flat(o.k).replace(/^./, (x) => x.toLowerCase());
  return `${k} from ${unit(flat(o.before))} to ${unit(flat(o.after))}${flat(c.took) ? ` in ${flat(c.took).replace(/^in\s+/i, "")}` : ""}`;
}

/** Crystal Ball's modest lift for a company where the member's proof fits: it orders inside a strength, never changes one. */
export const PROOF_RANK: Record<"Same" | "Close", number> = { Same: 0, Close: 1 };
/** The reason line under a company where the member's proof fits: "Your proof fits: win rate from 22% to 31% at a SaaS company". */
export function proofFitLine(p: Pick<ClosestProof, "c" | "label">): string {
  const who = flat(p.c.client).replace(/[.,;]+$/, "");
  const at = /^(?:A|An)\s/.test(who) ? who.charAt(0).toLowerCase() + who.slice(1) : who;
  return `Your proof ${p.label === "Same" ? "fits" : "is close"}: ${resultWords(p.c)}${at ? ` at ${at}` : ""}`;
}
