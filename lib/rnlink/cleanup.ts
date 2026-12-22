import type { RnLinkRec } from "./model";

/** Availability was kept before Dec 2026 and is read nowhere now: it goes from every link, and nothing else does. Answers how many links had one. */
export function dropAvailability(links: Record<string, RnLinkRec> | undefined): number {
  let n = 0;
  for (const r of Object.values(links ?? {})) {
    const had = [r?.kept, r?.data].filter((x): x is NonNullable<typeof x> => !!x && "availability" in x);
    for (const x of had) delete (x as { availability?: unknown }).availability;
    if (had.length) n++;
  }
  return n;
}
