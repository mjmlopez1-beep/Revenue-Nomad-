/**
 * What a whole pick's change reads as on a card: the owner's approved lines alone (app/post/ui3/companies/words.ts), from the newer of
 * its two changes that has one. A change with no approved line says nothing, and the card falls back to what else is true. Pure.
 */
import { sigHead } from "@/app/post/ui3/companies/words";
import type { RadarSigView, SigFacts } from "../radar/types";
import type { Moment, PickFact } from "./types";

const viewOf = (f: PickFact): Pick<RadarSigView, "kind" | "say"> | null => {
  const boss: SigFacts = f.fn === "Executive" ? { fn: f.fn, job: "CEO" } : { fn: f.fn };
  switch (f.k.split(":")[0]) {
    case "gone": return { kind: "departure", say: boss };
    case "boss": return { kind: "arrival", say: boss };
    case "search":
    case "leader-job": return f.fn && f.fn !== "any" && f.fn !== "Executive" ? { kind: "leader-seat", say: { fn: f.fn } } : null;
    case "first": return { kind: "first-seats", say: { fn: f.fn, first: 1 } };
    // Its records are the jobs themselves and one for the function.
    case "surge": return { kind: "team-build", say: { fn: f.fn, n: f.src.length - 1 } };
    case "managers": return f.fn ? null : { kind: "first-managers", say: {} };
    case "ai-job": return { kind: "gtm-ai", say: {} };
    default: return null;
  }
};
export function pickSign(m: Moment, nowMs: number): RadarSigView | null {
  for (const f of m.a.on >= m.b.on ? [m.a, m.b] : [m.b, m.a]) {
    const v = viewOf(f);
    const line = v && sigHead({ ...v, at: f.on, line: "" }, nowMs);
    if (line) return { ...v!, at: f.on, line };
  }
  return null;
}
