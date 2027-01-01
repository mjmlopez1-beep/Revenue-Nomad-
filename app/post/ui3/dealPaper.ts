/**
 * Open a deal's own proposal (in the editor) or contract (on Contracts), from any page that names it. The proposal's page is
 * asked for only when it is tapped, so the company page and the step sheet don't carry it.
 */
import type { PaperRec } from "@/lib/pipeline";
import { openContract } from "../contracts/open";

type Pages = Parameters<typeof openContract>[0] & { openPage: (p: "proposals") => void };
export function openDealPaper(c: Pages, paper: Pick<PaperRec, "kind" | "id">) {
  if (paper.kind === "contract") return openContract(c, paper.id);
  void import("../Activity").then((m) => m.openItem(c, { pr: paper.id }));
}
