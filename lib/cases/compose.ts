/**
 * What a two-page case (EvidenceCase.page) writes into the rest of the case, so every reader of an Evidence Bank case (match,
 * outreach, proposals, the connector) finds what it always did: `answers`, `outcomes`, `title`. And which parts are missing.
 * Pure, except nothing: the caller saves.
 */
import { EVIDENCE_LIMITS, withUnit, type EvidenceCase, type Outcome } from "../evidence/types";
import { doneOf, headOf, numsOf, timeHead, type PaperNum } from "./paper";
import { resultSentence } from "./read";
import type { CaseSource, CaseStudy, Gap } from "./types";
import { builtOf, changeWords, joinAnd, situationOf, upperStart } from "./words";

const sentenceOf = (n: PaperNum) => `${n.change && !n.when ? `${n.k} ${changeWords(n.change)}` : resultSentence(n)}.`;
/** A value with the date it was given, for the readers that keep a result as a before and an after. */
const dated = (v: string, when: string | undefined) => (v && when ? `${v} ${when}`.slice(0, EVIDENCE_LIMITS.outcomeValue) : v);

/** Fills answers, outcomes and title from the page, in place. Prose from an app (no picks) is left as it is. */
export function compose(c: EvidenceCase): void {
  const p = c.page;
  if (!p) return;
  if (p.wrong) c.answers.problem = p.wrong.length ? situationOf(p.wrong) : "";
  if (p.did) c.answers.did = p.did.length ? builtOf(p.did, "I") : "";
  if (p.nums) {
    const ns = numsOf(c);
    c.outcomes = ns.filter((n) => n.after).map((n): Outcome => ({ k: n.k, before: dated(n.before, n.was), after: dated(n.after, n.when) }));
    c.answers.numbers = [...ns.map(sentenceOf), ...(ns.length || !p.now ? [] : [`${upperStart(p.now)}.`])].join(" ");
  }
  const nums = numsOf(c);
  // The title others read holds no client name, so a hidden client never needs it cleaned.
  const n = nums[0];
  c.title = (p.head || (n ? (!n.change && !n.before && timeHead(n.k, n.after)) || upperStart(headOf({ client: "", nums: [n], now: "", role: "", hidden: true })) : p.now ? upperStart(p.now) : doneOf(c) ? doneOf(c) : c.role ? headOf({ client: "a past client", nums: [], now: "", role: c.role }) : "Fractional work")).slice(0, 120);
}

/** An outside change to the case's plain fields (the connector, an older screen): the page follows. `before` is the case as it was. */
export function follow(c: EvidenceCase, before: Pick<EvidenceCase, "answers" | "outcomes">): void {
  const p = c.page;
  if (!p) return;
  if (p.wrong && c.answers.problem !== before.answers.problem) delete p.wrong;
  if (p.did && c.answers.did !== before.answers.did) delete p.did;
  if (p.nums && JSON.stringify(c.outcomes) !== JSON.stringify(before.outcomes)) {
    const old = p.nums;
    p.nums = c.outcomes.slice(0, 3).map((o) => {
      const [b, a] = [withUnit(o.before, o.unit), withUnit(o.after, o.unit)];
      const src = old.find((x) => x.k === o.k && x.before === b && x.after === a)?.src;
      return { k: o.k, before: b, after: a, ...(src ? { src } : {}) };
    });
  }
}

/** The parts Merlin still has to ask, in the interview's order. Everything else on the page can be left out. */
export function gapsOf(c: Pick<EvidenceCase, "clientName" | "answers" | "outcomes" | "quote"> & { page?: CaseStudy }): Gap[] {
  const p = c.page ?? {};
  const out: Gap[] = [];
  const blank = (x: string | undefined) => !x?.trim() || /^\[[^\]]*\]$/.test(x.trim());
  if (blank(c.clientName)) out.push({ k: "client" });
  if (!p.wrong?.length && blank(c.answers.problem)) out.push({ k: "wrong" });
  if (!p.did?.length && blank(c.answers.did)) out.push({ k: "did" });
  const nums = p.nums ?? [];
  nums.forEach((n, i) => {
    if (!n.change && !n.noBefore && blank(n.before)) out.push({ k: "before", i });
  });
  nums.forEach((n, i) => {
    if (!n.src) out.push({ k: "source", i });
  });
  if (!nums.length && !p.now && !c.outcomes.length) out.push({ k: "result" });
  if (c.quote?.text && blank(c.quote.by) && blank(c.quote.title)) out.push({ k: "quoteBy" });
  return out;
}

const KIND_WORDS: Record<CaseSource["kind"], string> = { crm: "Their CRM", books: "Their books", report: "A report you ran", estimate: "Your best estimate", member: "Your own words", chat: "A past chat", file: "One of your files", email: "One of your emails" };
/** Where a figure is from, as the member checks it: "Your wrap-up email, September 2025". */
export function sourceWords(s: CaseSource | undefined, months: (m: string) => string): string {
  if (!s) return "";
  return [s.what || KIND_WORDS[s.kind], s.when ? months(s.when) : ""].filter(Boolean).join(", ");
}
export { joinAnd };
