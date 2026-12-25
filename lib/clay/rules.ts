/**
 * Who is never sent to Clay (the owner's rule): a person in California, a person outside the United
 * States, and a person who opted out (Remove my name, /remove). Asked before anything leaves Merlin.
 *
 * - California: the person's own location when Merlin has one (lib/california.ts, the rule used
 *   everywhere). Where Merlin has no location for the person, the company's HQ stands in, and an HQ
 *   in California keeps them in Merlin: sending is the stricter case, so unknown leans to never.
 * - Outside the United States: the person's own location when it names another country, else the
 *   company's HQ. An HQ Merlin can't place is treated as outside: only people known to be in the US
 *   are sent.
 * - Opted out: the person's name is on the company's Remove my name list.
 *
 * Pure: no Node imports.
 */
import { californian } from "../california";
import { normalizeHq } from "../geo";
import type { NeverWhy } from "./types";

export interface PlaceFacts {
  /** The person's own location as their profile gives it, when Merlin has it. */
  location?: string | null;
  /** A yes or no an import kept. */
  california?: boolean | null;
  /** The company's HQ country and region (lib/geo.ts normalizeHq), as the member's view has them. */
  companyCountry?: string | null;
  companyRegion?: string | null;
  optedOut?: boolean;
}

const US = "United States";

export function neverWhy(p: PlaceFacts): NeverWhy | null {
  if (p.optedOut) return "opted_out";
  if (californian({ location: p.location ?? undefined, california: p.california ?? null })) return "california";
  const own = p.location ? normalizeHq(p.location) : null;
  if (own?.country && own.country !== US) return "abroad";
  if (own?.country === US) return own.region === "California" ? "california" : null;
  if (p.companyCountry !== US) return "abroad";
  if (p.companyRegion === "California") return "california";
  return null;
}
