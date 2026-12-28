/**
 * One name, written two ways: "Norwood Dental, LLC" and "Norwood Dental". Pure, and safe in the browser.
 */
/** Left off a name in a sentence. "Dunmere Supply Co" keeps its "Co": that is what people call it. */
const LEGAL_END = /[\s,]+(?:inc(?:orporated)?|l\.?l\.?c|l\.?l\.?p|ltd|limited|corp(?:oration)?|plc|pllc|p\.?c|gmbh|b\.?v|pty|l\.?p)\.?$/i;
/** A name as a person says it: "Norwood Dental, LLC" is "Norwood Dental". */
export function saidName(raw: string): string {
  // "Bell-" at the end of one line and "Oduya" on the next.
  let s = raw.replace(/\s+/g, " ").replace(/(\p{L})- (?=\p{Lu})/gu, "$1-").replace(/^[\s"'(,.:;-]+|[\s"'(,:;-]+$/g, "").replace(/^the\s+(?=\p{Lu})/iu, "").trim();
  for (let i = 0; i < 2; i++) s = s.replace(LEGAL_END, "").trim() || s;
  return s.replace(/[.,;:]+$/, "").trim();
}
const key = (s: string) => saidName(s).toLowerCase().replace(/\s+(?:co|company)$/, "").replace(/[^\p{L}\p{N}]/gu, "");
/** The same client, for certain: the whole name, without "Inc." and the like. */
export const sameClient = (a: string, b: string): boolean => !!key(a) && key(a) === key(b);
/** Or a part of it at the start: "Norwood" for "Norwood Dental". */
export const nearName = (a: string, b: string): boolean => {
  const [x, y] = [key(a), key(b)];
  return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x))));
};
