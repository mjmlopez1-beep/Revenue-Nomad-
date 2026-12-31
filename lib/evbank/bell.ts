/**
 * The bell's line for one reader of a private link (RN_EVBANK; lib/caseShare/store.ts writes it, once a reader a day, and never for the
 * member's own visit). A hidden client is not named. The lead someone's form makes has its own line (lib/visitors/tell.ts).
 */
import type { ShareLink } from "../caseShare/types";
import type { EvidenceCase } from "../evidence/types";
import { tableInternals as T, type Seed, type State } from "../table";
import { dealsOf } from "./deals";
import { clientOn } from "./readers";
import * as W from "./words";

export function openBell(seed: Seed, s: State, memberId: string, l: ShareLink, c: EvidenceCase, kind: "first" | "reader" | "back" | "talk", reader: number): { line: string; sub?: string } {
  const study = W.yourStudy(clientOn(c, true, l.hideClient));
  if (l.many) return kind === "talk" ? { line: `Someone who opened your ${W.manyName(l.to.name)} wants to talk.` } : { line: `Someone opened your ${W.manyName(l.to.name)}.`, sub: W.up(study) };
  const x = { to: l.to.name, ...(l.to.company && l.to.company === l.to.name ? { co: true } : {}) };
  // Who a second reader is, nobody knows: not even when they tap Talk.
  if (reader > 0) return kind === "talk" ? { line: `Someone new on ${W.possess(W.firstOf(l.to.name))} link wants to talk.`, sub: W.forwardLine(x) } : { line: W.forwardHead(x, 1), sub: W.forwardLine(x) };
  const me = T.memberIndex(seed, s).byId.get(memberId);
  const deals = me ? dealsOf(seed, s, me) : null;
  const co = deals?.find(l.to.company);
  const sub = deals?.at(co?.id) ? W.inPipeline(co!.name).replace(/\.$/, "") : x.co ? null : l.to.company;
  return { line: kind === "talk" ? `${W.whoIs(x)} wants to talk.` : `${W.whoIs(x)} opened ${study}.`, ...(sub ? { sub } : {}) };
}
