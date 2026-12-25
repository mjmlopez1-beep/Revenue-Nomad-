import type { RnLinkRec } from "./model";

/**
 * Merlin used to ask Revenue Nomad about the address of the member's connected Google account too (until Dec 22, 2026). It asks
 * with their sign-in email alone now, and an answer never said which address found it, so, once:
 *
 *   not linked   a found answer goes. Their next visit asks again, with the sign-in email. Not now and the day of their last
 *                Check again stay; a "none" was true of the sign-in email as well, so it stays.
 *   linked       the member made that link: nothing on it changes, and a later "none" for the sign-in email leaves it as it
 *                is (`mine`), until the sign-in email finds a profile.
 *
 * Answers how many found answers went.
 */
export function signInOnly(links: Record<string, RnLinkRec> | undefined): number {
  let n = 0;
  for (const [id, r] of Object.entries(links ?? {})) {
    if (!r?.found) continue;
    if (r.imported) {
      r.mine = true;
      continue;
    }
    n++;
    if (r.dismissed || r.manualAt)
      links![id] = { at: "", found: false, ...(r.dismissed ? { dismissed: r.dismissed } : {}), ...(r.manualAt ? { manualAt: r.manualAt } : {}) };
    else delete links![id];
  }
  return n;
}
