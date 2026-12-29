/**
 * One line in the log as the server starts (lib/table.ts, the web process): of the workflow runs still kept, how many had a step
 * that Merlin wrote, filled or sorted (not its own rules) in each of four kinds of run. Counts and the newest day only: no id, no
 * name and no text. Kept runs go back 90 days at most.
 *
 *   a  news of someone the member knows, or worked with
 *   b  a step before it found ways in, Google contacts or My best opportunities
 *   c  Merlin with tools, on a company
 *   d  a run that carried the stage of a deal
 *
 * Each counts only runs of a member whose Google account is connected now and was by the day of the run. Runs of the same kinds by
 * anyone else are said apart: whether Google was connected then isn't kept once it is disconnected.
 */
import type { State } from "../table";
import type { GraphRun, NodeRun } from "./graph";

const byMerlin = (n: NodeRun) =>
  n.status === "done" && (((n.type === "ai.write" || n.type === "ai.agent") && /^Merlin wrote it/.test(n.note)) || (n.type === "ai.extract" && /^Merlin filled/.test(n.note)) || (n.type === "ai.decide" && /, by Merlin\.$/.test(n.note)));
const FINDS = new Set(["find.gcontacts", "find.way", "find.best"]);

export function runKinds(r: GraphRun): { a: boolean; b: boolean; c: boolean; d: boolean } {
  const nodes = r.test ? [] : r.nodes ?? [];
  const at = nodes.findIndex(byMerlin);
  const last = nodes.length - 1 - [...nodes].reverse().findIndex(byMerlin);
  return {
    a: at >= 0 && (!!r.inApp || /\bsomeone you worked with\b/i.test(`${r.line}\n${r.item?.Line ?? ""}`)),
    b: at >= 0 && nodes.slice(0, last).some((n) => FINDS.has(n.type) && n.status === "done"),
    d: at >= 0 && !!r.item?.["Pipeline stage"],
    c: !!r.event?.company && nodes.some((n) => n.type === "ai.agent" && byMerlin(n)),
  };
}

export function keptRunsLine(s: Pick<State, "workflows" | "network">): string {
  const n = { a: 0, b: 0, c: 0, d: 0, runs: 0, apart: 0 };
  const members = new Set<string>();
  let newest = "";
  for (const [id, w] of Object.entries(s.workflows ?? {}))
    for (const r of w.graphRuns ?? []) {
      n.runs++;
      const k = runKinds(r);
      if (!k.a && !k.b && !k.c && !k.d) continue;
      const g = s.network?.[id]?.google;
      if (!g || !(g.connectedAt <= r.at)) {
        n.apart++;
        continue;
      }
      members.add(id);
      for (const x of ["a", "b", "c", "d"] as const) if (k[x]) n[x]++;
      if (r.at > newest) newest = r.at;
    }
  return `workflow runs kept: a ${n.a}, b ${n.b}, c ${n.c}, d ${n.d} of ${n.runs}, members ${members.size}${newest ? `, newest ${newest.slice(0, 10)}` : ""}; without Google connected now or by then ${n.apart}`;
}
