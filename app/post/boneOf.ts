/**
 * Which shape the app's frame waits with before anything is known but the address (app/Root.tsx Skeleton): the page
 * the address names, in bones (bones.tsx), under that page's name where the menu has one. Pure: no React, no styles.
 */
import type { BoneShape } from "./bones";

export interface AddressWait {
  shape: BoneShape;
  /** The page's name as the menu says it, or true where the page writes its own (Home's greeting, a company's name). */
  head: string | boolean;
  pills?: boolean;
}

const BY_PAGE: Record<string, AddressWait> = {
  table: { shape: "table", head: "Target Companies", pills: true },
  companies: { shape: "table", head: "Target Companies", pills: true },
  radar: { shape: "list", head: "Crystal Ball" },
  find: { shape: "cards", head: "Find", pills: true },
  network: { shape: "cards", head: "Warm Paths" },
  warm: { shape: "list", head: "Warm Paths" },
  people: { shape: "table", head: "People" },
  seats: { shape: "table", head: "Seats" },
  hiring: { shape: "table", head: "Hiring now" },
  rates: { shape: "table", head: "Rate benchmarks" },
  pipeline: { shape: "board", head: "Pipeline" },
  proposals: { shape: "list", head: "Proposals" },
  contracts: { shape: "list", head: "Contracts" },
  evidence: { shape: "list", head: "Evidence Bank" },
  alerts: { shape: "list", head: "Workflows" },
  workflows: { shape: "list", head: "Workflows" },
  // Settings lays out its own name: the sections at the left, the section's name beside them (the form shape draws both).
  settings: { shape: "form", head: false },
};

/** The wait for an address's query string ("?p=table"). No page named: Home, or the table a list address asks for. */
export function addressWait(search: string): AddressWait {
  const q = new URLSearchParams(search);
  if (q.get("c")) return { shape: "record", head: false };
  const p = q.get("p");
  if (p) return BY_PAGE[p] ?? { shape: "list", head: true };
  if (q.get("t") === "people") return BY_PAGE.people;
  if (q.get("v") || q.get("t")) return { shape: "table", head: true };
  return { shape: "home", head: true };
}
