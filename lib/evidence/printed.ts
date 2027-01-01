/**
 * A member's case study as it may be printed for a buyer: the shared page (/c/<token>), a proposal's Proof, the connector and
 * the card all ask here first (printer, asPrinted), and a proposal already sent passes through docAsPrinted each time it opens.
 *
 * Someone at the client can take their name off (Remove my name), or be in California, after the case was written. Then the
 * quote carries their title alone ("The COO") and their name in any other words reads "someone there". The table is asked each
 * time (lib/table.ts nameOffAt). What the member wrote is never changed, and their own Evidence Bank shows it as they typed it.
 *
 * Call these on the committed state (loadState()), not a draft inside mutate: they read the table's graph, built once for it.
 */
import { everyText, outcomeAs, peopleOf } from "./scrub";
import { namesOff, withoutNames } from "../personName";
import { nameOffAt, tableInternals as T, type Seed, type State } from "../table";
import { clientLabelOf } from "./label";
import { toStandard } from "../industryMap";
import type { FrozenDoc } from "../proposals/types";
import type { EvidenceCase } from "./types";
import { casesOn } from "../cases/flag";
import { proofHidden, wordsHidden } from "../cases/hide";
import type { PaperBlockData } from "../cases/paper";
import type { CaseStudy } from "../cases/types";

const offAt = (seed: Seed, s: State, c: EvidenceCase) => nameOffAt(seed, s, { companyId: c.companyId, name: c.clientName, site: c.clientSite });

/** Every word of a two-page case study (RN_CASES), its second quote too: one list, so a part added there is cleaned here. */
const pageWords = (p: CaseStudy | undefined): string[] => (p ? [p.does, p.head, p.now, ...(p.wrong ?? []), ...(p.did ?? []), ...(p.nums ?? []).flatMap((n) => [n.k, n.before, n.after, n.change]), p.chart?.label, ...(p.chart?.keys ?? []), ...(p.chart?.points ?? []).flatMap((x) => [x.l, x.t]), ...(p.owned ?? []).flatMap((x) => [x.name, x.detail]), ...(p.steps ?? []).map((x) => x.what), ...(p.still ?? []), ...(p.services ?? []), ...(p.team ?? []).map((x) => x.title), p.quote2?.text, p.quote2?.title].filter((x): x is string => !!x) : []);
function pageAs(p: CaseStudy, t: (x: string) => string, off: (name: string) => boolean): CaseStudy {
  const put = (k: "does" | "head" | "now") => (p[k] === undefined ? {} : { [k]: t(p[k]!) });
  return {
    ...p,
    ...put("does"),
    ...put("head"),
    ...put("now"),
    ...(p.wrong ? { wrong: p.wrong.map(t) } : {}),
    ...(p.did ? { did: p.did.map(t) } : {}),
    ...(p.nums ? { nums: p.nums.map((n) => ({ ...n, k: t(n.k), before: t(n.before), after: t(n.after), ...(n.change ? { change: t(n.change) } : {}) })) } : {}),
    ...(p.chart ? { chart: { ...p.chart, label: t(p.chart.label), points: p.chart.points.map((x) => ({ ...x, l: t(x.l), t: t(x.t) })), ...(p.chart.keys ? { keys: p.chart.keys.map(t) as [string, string] } : {}) } } : {}),
    ...(p.owned ? { owned: p.owned.map((x) => ({ name: t(x.name), detail: t(x.detail) })) } : {}),
    ...(p.steps ? { steps: p.steps.map((x) => ({ ...x, what: t(x.what) })) } : {}),
    ...(p.still ? { still: p.still.map(t) } : {}),
    ...(p.services ? { services: p.services.map(t) } : {}),
    ...(p.team ? { team: p.team.map((x) => ({ ...x, title: t(x.title) })) } : {}),
    ...(p.quote2 ? { quote2: { ...p.quote2, text: t(p.quote2.text), title: t(p.quote2.title), by: p.quote2.by && off(p.quote2.by) ? "" : p.quote2.by } } : {}),
  };
}

/** The words of one case as they may be printed: `t` takes the names out of any of them, `quote` is who said what, without a name that may not show. */
export interface Printer {
  /** Somebody's name is out. */
  some: boolean;
  t: (x: string) => string;
  quote: EvidenceCase["quote"];
  /** Whether this person's name may not show at this client. */
  off: (name: string) => boolean;
}
const nameIn = (seed: Seed, s: State, id: string) => (seed.members.find((m) => m.id === id) ?? s.members.find((m) => m.id === id))?.name ?? "";
/** Whose case it is, by name: their own name is never taken for a hidden client's. */
export function whose(seed: Seed, s: State, c: Pick<EvidenceCase, "id">): string {
  const id = Object.keys(s.evidence ?? {}).find((k) => s.evidence![k].some((x) => x.id === c.id));
  return id ? nameIn(seed, s, id) : "";
}
export function printer(seed: Seed, s: State, c: EvidenceCase): Printer {
  const off = offAt(seed, s, c);
  const by = c.quote?.by.trim() ?? "";
  const words = [c.title, c.soldTo, ...c.problems, ...Object.values(c.answers), c.took, c.text, c.quote?.text, ...(c.checks ?? []), ...c.outcomes.flatMap((o) => [o.k, o.before, o.after]), ...c.workedWith.map((w) => w.title), ...(c.wins ?? []).flatMap((w) => [w.what, w.detail]), ...pageWords(c.page)].map((x) => String(x ?? ""));
  const by2 = c.page?.quote2?.by.trim() ?? "";
  const gone = [...new Set([...[by, by2].filter((x) => x && off(x)), ...words.flatMap((x) => namesOff(x, off))])];
  if (!gone.length) return { some: false, t: (x) => x, quote: c.quote, off };
  const t = (x: string) => withoutNames(x, off, gone);
  return { some: true, t, quote: c.quote && { ...c.quote, text: t(c.quote.text), by: gone.includes(by) ? "" : c.quote.by }, off };
}

const FACTS = [["industry", "industry", "industry"], ["size", "employees", "employees"], ["revenue", "revenue", "revenue"]] as const;
/**
 * A case as the app calling now may have it. Merlin fills in the client's industry, size and revenue from its record of the
 * member's seat. ChatGPT is not given one read from a job posting where the company has a listing not cleared for it
 * (lib/scan/cleared.ts), so that fact and its words in the label are left out. The case itself, and every other app's, stay.
 */
export function withoutListing(seed: Seed, s: State, c: EvidenceCase, cut: { companies: ReadonlySet<string> }): EvidenceCase {
  if (!c.companyId || !cut.companies.has(c.companyId)) return c;
  const g = T.graph(seed, s);
  const co = g.companies.get(c.companyId);
  const seat = c.seatId ? g.engagements.get(c.seatId) : undefined;
  const gone = FACTS.filter(([k, f, std]) => co && c[k] && T.valueOf(co, s, f)?.by === "scan" && !(seat && T.live(seat, s, f)) && toStandard(std, String(T.live(co, s, f) ?? "")) === c[k]);
  if (!gone.length) return c;
  const out: EvidenceCase = { ...c };
  for (const [k] of gone) out[k] = "";
  if (c.clientLabel === clientLabelOf(c)) {
    out.clientLabel = clientLabelOf(out);
    for (const [a, b] of [[c.clientLabel, out.clientLabel], [lowerStart(c.clientLabel), lowerStart(out.clientLabel)]]) out.text = out.text.split(a).join(b);
  }
  return out;
}
const lowerStart = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);

/** The whole case, for a proposal, the connector and the card. */
export function asPrinted(seed: Seed, s: State, c: EvidenceCase): EvidenceCase {
  const { some, t, quote, off } = printer(seed, s, c);
  if (!some) return c;
  return {
    ...c,
    title: t(c.title),
    soldTo: t(c.soldTo),
    problems: c.problems.map(t),
    answers: { problem: t(c.answers.problem), did: t(c.answers.did), numbers: t(c.answers.numbers) },
    ...(c.took ? { took: t(c.took) } : {}),
    text: t(c.text),
    outcomes: c.outcomes.map((o) => outcomeAs(o, t)),
    workedWith: c.workedWith.map((w) => ({ ...w, title: t(w.title) })),
    ...(c.checks ? { checks: c.checks.map(t) } : {}),
    ...(quote ? { quote } : {}),
    ...(c.page ? { page: pageAs(c.page, t, off) } : {}),
  };
}

/** A case's line in Proof ends with who said it in brackets: with the name off, the title alone. */
const byTitle = (x: string) => x.replace(/\(someone there, (?:the )?([^()]+)\)/gi, "(The $1)");

/** A two-page case study's block in Proof, with the names taken off; a quote's name alone is nobody. */
const blockAs = (p: PaperBlockData, t: (x: string) => string): PaperBlockData => ({ ...p, role: t(p.role), head: t(p.head), nums: p.nums.map((n) => everyText(n, t)), quote: p.quote ? { text: t(p.quote.text), by: t(p.quote.by).replace(/^someone there(?:, (?:the )?(.+))?$/i, (_m, x: string | undefined) => (x ? `The ${x}` : "")) } : null });
const blockWords = (p: PaperBlockData | undefined) => (p ? [p.role, p.head, ...p.nums.flatMap((n) => [n.k, n.before, n.after, n.change ?? ""]), ...(p.quote ? [p.quote.text, p.quote.by] : [])] : []);

type Client = { companyId?: string | null; name?: string; site?: string };

/** The clients a frozen Proof names by itself, for a case deleted since: a story's client, and what a line opens with ("Larkfield Energy: ..."). */
function named(doc: FrozenDoc): Client[] {
  const lines = doc.blocks.filter((b) => isProof(b.kind, b.title)).flatMap((b) => b.text.split("\n").map((l) => l.replace(/^- /, "").match(/^([^:"]{2,80}?)[:.](?:\s|$)/)?.[1] ?? ""));
  return [...new Set([...(doc.p3?.proof.map((c) => c.client) ?? []), ...lines])].filter(Boolean).slice(0, 12).map((name) => ({ name }));
}
const isProof = (kind: string | undefined, title: string) => kind === "proof" || (!kind && /\bproof\b|case stud|work like this/i.test(title));

/** RN_CASES: a client the member hides now is out of what they sent before too, unless the proposal is to that client. */
function clientsOff(seed: Seed, s: State, memberId: string, doc: FrozenDoc, to: Client): FrozenDoc {
  const is = (a: string | undefined, b: string | undefined) => !!a?.trim() && a.trim().toLowerCase() === b?.trim().toLowerCase();
  const all = s.evidence?.[memberId] ?? [];
  // Another case study of theirs still names the same client: that yes stands.
  const hidden = all.filter((c) => !c.clientNamed && c.clientName && !is(c.clientName, to.name) && !(to.companyId && c.companyId === to.companyId) && !all.some((x) => x.clientNamed && is(x.clientName, c.clientName)));
  // By every name it had, so a proposal sent before the member put one right loses that one too.
  const off = hidden.flatMap((c) => [c.clientName!, ...(c.clientWas ?? []).map((x) => x.name ?? "")].filter((n, i, all) => n && !is(n, to.name) && all.indexOf(n) === i).map((clientName) => ({ ...c, clientName })));
  // Whoever the proposal is to and every client who shows keep their names, however near.
  const near = { keep: [to.name ?? "", ...all.filter((c) => c.clientNamed).map((c) => c.clientName ?? "")], own: [nameIn(seed, s, memberId)], people: all.flatMap(peopleOf) };
  return off.reduce((d, c) => {
    const t = wordsHidden(c, near);
    return {
      ...d,
      blocks: d.blocks.map((b) => ({ ...b, text: t(b.text) })),
      ...(d.p3 ? { p3: { ...d.p3, proof: d.p3.proof.map((p) => proofHidden(p, c, near)), blocks: d.p3.blocks.map((b) => ({ ...b, title: t(b.title), heading: t(b.heading), body: t(b.body), quotes: b.quotes.map((q) => ({ text: t(q.text), who: t(q.who) })) })) } } : {}),
    };
  }, doc);
}

/**
 * A sent proposal's words as its reader may see them now: the frozen document itself, and its hash, stay as they were sent.
 * Only its case studies and what repeats them: in Proof a first name alone goes too, elsewhere the whole name does, and never
 * for the company the proposal is to (its own people read their own words there). `to` is that company.
 */
export function docAsPrinted(seed: Seed, s: State, memberId: string, sent: FrozenDoc, to: Client = {}): FrozenDoc {
  // Only hides, so it is casesOn, never casesFor: a hidden name waits for no member's date.
  const doc = casesOn() ? clientsOff(seed, s, memberId, sent, to) : sent;
  const cases = s.evidence?.[memberId] ?? [];
  const same = (c: Client) => (!!to.companyId && c.companyId === to.companyId) || (!!to.name?.trim() && c.name?.trim().toLowerCase() === to.name.trim().toLowerCase());
  const at: Client[] = [...cases.map((c) => ({ companyId: c.companyId, name: c.clientName, site: c.clientSite })), ...named(doc)].filter((c) => c.companyId || c.name || c.site);
  if (!at.length) return doc;
  const asks = (list: Client[]) => ((offs) => (name: string) => offs.some((f) => f(name)))(list.map((c) => nameOffAt(seed, s, { companyId: c.companyId ?? undefined, name: c.name, site: c.site })));
  /** The words with these names out; the document's own names are found first, so a first name in one line goes with the whole name in another. */
  const cleaner = (off: (name: string) => boolean, texts: string[], whole: boolean) => {
    const gone = [...new Set(texts.flatMap((x) => namesOff(x, off)))];
    return gone.length ? (x: string) => byTitle(withoutNames(x, off, gone, whole)) : (x: string) => x;
  };
  const p3 = doc.p3;
  const said = (b: NonNullable<FrozenDoc["p3"]>["blocks"][number]) => [b.title, b.heading, b.body, ...b.quotes.flatMap((q) => [q.text, q.who])];
  const inProof = [...doc.blocks.filter((b) => isProof(b.kind, b.title)).map((b) => b.text), ...(p3 ? [...p3.proof.flatMap((c) => [c.title, c.story, ...c.outs.map((o) => o.k), ...blockWords(c.paper)]), ...p3.blocks.filter((b) => isProof(b.kind, b.title)).flatMap(said)] : [])];
  const rest = [...doc.blocks.filter((b) => !isProof(b.kind, b.title)).map((b) => b.text), ...(p3 ? p3.blocks.filter((b) => !isProof(b.kind, b.title)).flatMap(said) : [])];
  const t = cleaner(asks(at), inProof, false);
  const w = cleaner(asks(at.filter((c) => !same(c))), rest, true);
  return {
    ...doc,
    blocks: doc.blocks.map((b) => ({ ...b, text: (isProof(b.kind, b.title) ? t : w)(b.text) })),
    ...(p3
      ? {
          p3: {
            ...p3,
            proof: p3.proof.map((c) => ({ ...c, title: t(c.title), story: t(c.story), outs: c.outs.map((o) => ({ ...o, k: t(o.k) })), ...(c.paper ? { paper: blockAs(c.paper, t) } : {}) })),
            blocks: p3.blocks.map((b) => {
              const x = isProof(b.kind, b.title) ? t : w;
              return { ...b, title: x(b.title), heading: x(b.heading), body: x(b.body), quotes: b.quotes.map((q) => ({ ...q, text: x(q.text), who: x(q.who) })) };
            }),
          },
        }
      : {}),
  };
}
