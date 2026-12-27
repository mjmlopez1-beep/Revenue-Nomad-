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
import { namesOff, withoutNames } from "../personName";
import { nameOffAt, type Seed, type State } from "../table";
import type { FrozenDoc } from "../proposals/types";
import type { EvidenceCase } from "./types";

const offAt = (seed: Seed, s: State, c: EvidenceCase) => nameOffAt(seed, s, { companyId: c.companyId, name: c.clientName, site: c.clientSite });

/** The words of one case as they may be printed: `t` takes the names out of any of them, `quote` is who said what, without a name that may not show. */
export interface Printer {
  /** Somebody's name is out. */
  some: boolean;
  t: (x: string) => string;
  quote: EvidenceCase["quote"];
}
export function printer(seed: Seed, s: State, c: EvidenceCase): Printer {
  const off = offAt(seed, s, c);
  const by = c.quote?.by.trim() ?? "";
  const words = [c.title, c.soldTo, ...c.problems, ...Object.values(c.answers), c.took, c.text, c.quote?.text, ...(c.checks ?? []), ...c.outcomes.map((o) => o.k), ...c.workedWith.map((w) => w.title), ...(c.wins ?? []).flatMap((w) => [w.what, w.detail])].map((x) => String(x ?? ""));
  const gone = [...new Set([...(by && off(by) ? [by] : []), ...words.flatMap((x) => namesOff(x, off))])];
  if (!gone.length) return { some: false, t: (x) => x, quote: c.quote };
  const t = (x: string) => withoutNames(x, off, gone);
  return { some: true, t, quote: c.quote && { ...c.quote, text: t(c.quote.text), by: gone.includes(by) ? "" : c.quote.by } };
}

/** The whole case, for a proposal, the connector and the card. */
export function asPrinted(seed: Seed, s: State, c: EvidenceCase): EvidenceCase {
  const { some, t, quote } = printer(seed, s, c);
  if (!some) return c;
  return {
    ...c,
    title: t(c.title),
    soldTo: t(c.soldTo),
    problems: c.problems.map(t),
    answers: { problem: t(c.answers.problem), did: t(c.answers.did), numbers: t(c.answers.numbers) },
    ...(c.took ? { took: t(c.took) } : {}),
    text: t(c.text),
    outcomes: c.outcomes.map((o) => ({ ...o, k: t(o.k) })),
    workedWith: c.workedWith.map((w) => ({ ...w, title: t(w.title) })),
    ...(c.checks ? { checks: c.checks.map(t) } : {}),
    ...(quote ? { quote } : {}),
  };
}

/** A case's line in Proof ends with who said it in brackets: with the name off, the title alone. */
const byTitle = (x: string) => x.replace(/\(someone there, (?:the )?([^()]+)\)/gi, "(The $1)");

type Client = { companyId?: string | null; name?: string; site?: string };

/** The clients a frozen Proof names by itself, for a case deleted since: a story's client, and what a line opens with ("Larkfield Energy: ..."). */
function named(doc: FrozenDoc): Client[] {
  const lines = doc.blocks.filter((b) => isProof(b.kind, b.title)).flatMap((b) => b.text.split("\n").map((l) => l.replace(/^- /, "").match(/^([^:"]{2,80}?)[:.](?:\s|$)/)?.[1] ?? ""));
  return [...new Set([...(doc.p3?.proof.map((c) => c.client) ?? []), ...lines])].filter(Boolean).slice(0, 12).map((name) => ({ name }));
}
const isProof = (kind: string | undefined, title: string) => kind === "proof" || (!kind && /\bproof\b|case stud|work like this/i.test(title));

/**
 * A sent proposal's words as its reader may see them now: the frozen document itself, and its hash, stay as they were sent.
 * Only its case studies and what repeats them: in Proof a first name alone goes too, elsewhere the whole name does, and never
 * for the company the proposal is to (its own people read their own words there). `to` is that company.
 */
export function docAsPrinted(seed: Seed, s: State, memberId: string, doc: FrozenDoc, to: Client = {}): FrozenDoc {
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
  const inProof = [...doc.blocks.filter((b) => isProof(b.kind, b.title)).map((b) => b.text), ...(p3 ? [...p3.proof.flatMap((c) => [c.title, c.story, ...c.outs.map((o) => o.k)]), ...p3.blocks.filter((b) => isProof(b.kind, b.title)).flatMap(said)] : [])];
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
            proof: p3.proof.map((c) => ({ ...c, title: t(c.title), story: t(c.story), outs: c.outs.map((o) => ({ ...o, k: t(o.k) })) })),
            blocks: p3.blocks.map((b) => {
              const x = isProof(b.kind, b.title) ? t : w;
              return { ...b, title: x(b.title), heading: x(b.heading), body: x(b.body), quotes: b.quotes.map((q) => ({ ...q, text: x(q.text), who: x(q.who) })) };
            }),
          },
        }
      : {}),
  };
}
