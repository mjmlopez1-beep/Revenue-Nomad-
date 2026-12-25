/**
 * Is a website the client's own? A look is worn without a question only when the page itself says so: its title, the name it
 * gives itself or the words of its logo hold the client's whole name, not one word of it, and nothing there says the opposite.
 * An address alone never answers: a registrar, a buyer and a company that shares a word all have one. Pure.
 */
import type { BrandRead } from "./types";

const LEGAL = /[\s,]+(incorporated|inc|llc|l\.l\.c|ltd|limited|corp|corporation|company|co|plc|pllc|p\.?c|gmbh|llp|lp|pa|p\.a)\.?$/i;
const bare = (n: string) => n.slice(0, 160).replace(LEGAL, "").replace(LEGAL, "");
/** Its words, small, without accents, "&", "and" and "the". */
const wordsOf = (s: string): string[] =>
  s.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/['’.]/g, "").split(/[^\p{L}\p{N}]+/u).filter((w) => w && w !== "and" && w !== "the");
/** A web address in a sentence is not a name: "larkfield.example is for sale". */
const ADDRESS = /\b(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi;

/** Does a text hold the whole name, from the start of a word to the end of one ("McCown Gordon" is "McCownGordon")? */
export function holds(text: string, name: string): boolean {
  const want = wordsOf(bare(name)).join("");
  if (want.length < 2) return false;
  const t = wordsOf(/\.[a-z]{2,}$/i.test(name.trim()) ? text : text.replace(ADDRESS, " "));
  for (let i = 0; i < t.length; i++) {
    let run = "";
    for (let j = i; j < t.length && run.length < want.length; j++) if ((run += t[j]) === want) return true;
  }
  return false;
}

/** The name on the page is there because it is over, for sale, or somebody else's now. */
const OVER = /\bfor sale\b|\bfor purchase\b|\bdomain( name)?\b|\bexpired?\b|\bno longer\b|\bunavailable\b|\bprivate site\b|\b(is|are) (now|part of|joining)\b|\bpart of\b|\b(joins|joined|acquired|acquires|merged?|merges|formerly|has become|becomes|rebranded)\b/i;
/** Words a logo is called that name nobody. */
const BLAND = new Set("logo logos home homepage page link to our my company website web site image img picture icon header footer nav navigation menu white black dark light color colour colored full main primary secondary brand branding svg png go back return of for click here visit official inc llc desktop mobile alt default horizontal vertical stacked new small large opens in a an".split(" "));
/** The logo says another name, and nothing of the client's. */
export function another(label: string, name: string): boolean {
  const said = wordsOf(label.replace(ADDRESS, " ")).filter((w) => !BLAND.has(w) && !/^\d+$/.test(w));
  const theirs = wordsOf(bare(name));
  if (said.join("").length < 3 || !theirs.length) return false;
  const [p, q] = [said.join(""), theirs.join("")];
  const first = (l: string[]) => l.map((w) => w[0]).join("");
  return !(said.some((w) => theirs.includes(w)) || p.includes(q) || q.includes(p) || theirs.some((w) => w.length >= 4 && p.includes(w)) || said.some((w) => w.length >= 4 && q.includes(w)) || first(theirs) === p || first(said) === q || first(wordsOf(name)) === p);
}

/** Does this website name the client itself? */
export function namesIt(name: string, r: Pick<BrandRead, "says">): boolean {
  const s = r.says;
  if (!s || !name.trim()) return false;
  if (s.logo && another(s.logo, name)) return false;
  if (s.logo && holds(s.logo, name)) return !s.page.some((t) => OVER.test(t) && !OVER.test(name));
  return s.page.some((t) => holds(t, name)) && !s.page.some((t) => OVER.test(t) && !OVER.test(name));
}
/** The very same name: capitals, accents, spaces and a legal ending apart. */
export const oneName = (a: string, b: string): boolean => wordsOf(bare(a)).join("") === wordsOf(bare(b)).join("");
/** A shorter word is too often a word of its own once two letters change places ("Trail", "Trial"). */
const SWAP_LEAST = 8;
/**
 * The same client under a name put right ("Larkfeild", "Larkfield Inc"), and not another one. Names one letter apart are two
 * companies as often as not, so only two neighbors that changed places in one long word are a slip of the keys.
 */
export function sameClient(a: string, b: string): boolean {
  if (oneName(a, b)) return true;
  const [p, q] = [a, b].map((n) => wordsOf(bare(n)));
  const off = p.flatMap((w, i) => (w === q[i] ? [] : [i]));
  if (p.length !== q.length || off.length !== 1) return false;
  const [x, y] = [p[off[0]], q[off[0]]];
  let i = 0;
  while (i < x.length && x[i] === y[i]) i++;
  return x.length >= SWAP_LEAST && x.slice(0, i) + (x[i + 1] ?? "") + x[i] + x.slice(i + 2) === y;
}
