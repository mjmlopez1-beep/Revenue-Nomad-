/**
 * A person's title as saved, without what a copied list or a merged pair of columns leaves at its ends (owner, 2026-12-23:
 * ", President & CEO" on a card): a leading or trailing comma, semicolon, colon, dash, pipe, slash, bullet or space.
 * Punctuation inside stays ("VP, Sales", "Co-Founder & CEO"), and so does a closing period ("Sales Mgr."). With no letter
 * or number left it is no title: "". The one rule for every title Merlin reads or saves (lib/table.ts valueOf, cleanValue,
 * a member's own files, the website reader). Pure, no imports.
 */
const EDGE = String.raw`[\s,;:|/\\_~*•·‣▪●◦∙・–—―‒−\-\u200b-\u200f\u2060\ufeff]+`;
const LEAD = new RegExp(`^(?:${EDGE}|\\.+(?=\\s|$))+`);
const TRAIL = new RegExp(`${EDGE}$`);
export function tidyTitle(raw: string | null | undefined): string {
  const t = String(raw ?? "").replace(LEAD, "").replace(TRAIL, "");
  return /[\p{L}\p{N}]/u.test(t) ? t : "";
}

/** Tidies `o[key]` in place when it is a title that needs it; with nothing left the key goes (`keep`: it stays as it was). True when it changed. */
export function tidyTitleAt(o: object | null | undefined, key: string, keep = false): boolean {
  const r = o as Record<string, unknown> | null | undefined;
  const was = r?.[key];
  if (typeof was !== "string" || !was) return false;
  const now = tidyTitle(was);
  if (now === was || (!now && keep)) return false;
  if (now) r![key] = now;
  else delete r![key];
  return true;
}
