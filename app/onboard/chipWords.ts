/** The shorter set-up's words for a suggestion (Setup3.tsx). Pure, so scripts/test-setup3.mts reads them. */
import type { IcpChip } from "./audit";

export const sizeWords = (v: string) => (/^1,001\+$/.test(v) ? "Over 1,000" : v.replace(/–/g, " to "));
const SELL_TO: Record<string, string> = { B2B: "Sells to businesses", B2C: "Sells to consumers", D2C: "Sells its own products", B2B2C: "Sells through businesses", B2G: "Sells to government" };
/** A suggestion in the words a person would say. The value saved stays Merlin's own. */
export function chipSay(c: Pick<IcpChip, "k" | "v">): string {
  if (c.k === "employees") return `${sizeWords(c.v)} people`;
  if (c.k === "businessModel") return SELL_TO[c.v] ?? c.v;
  if (c.k === "sellsTo") return `Sells to ${c.v}`;
  if (c.k === "revenue") return `${c.v} revenue`;
  if (c.k === "customerSize") return `${c.v} customers`;
  if (c.k === "dealSize") return `${sizeWords(c.v)} deals`;
  if (c.k === "salesCycle") return `${sizeWords(c.v)} to close`;
  return c.v;
}
