/** Every place in app/ and lib/ that writes to the browser's storage, by file and what it writes (scripts/test-kept-text.mts). */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
export const files = (dirs = ["app", "lib", "public"]): string[] =>
  dirs.flatMap((d) => readdirSync(join(ROOT, d), { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.(tsx?|jsx?|mjs|html)$/.test(f.name)).map((f) => join(f.parentPath, f.name).slice(ROOT.length + 1)));

/** Comments out, so a sentence about storage is no write. Strings stay. */
const bare = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;{}(,])\/\/[^\n]*/g, "$1");
/** What stands between a call's brackets. */
function args(s: string, open: number): string {
  let n = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "(") n++;
    else if (s[i] === ")" && !--n) return s.slice(open + 1, i);
  }
  return s.slice(open + 1, open + 200);
}
const STORES = String.raw`(?:localStorage|sessionStorage)`;
const WRITES: RegExp[] = [
  /(?:\.|\?\.)setItem\s*\(/g,
  /\["setItem"\]\s*\(/g,
  /\bstore\.set\s*\(/g,
  /\bindexedDB\s*\.\s*open\s*\(/g,
  /\bcaches\s*\.\s*open\s*\(/g,
  /\bcookieStore\s*\.\s*set\s*\(/g,
];
const SETS: RegExp[] = [/\bdocument\.cookie\s*=(?!=)\s*([^;\n]*)/g, new RegExp(String.raw`\b${STORES}\.(?!setItem|getItem|removeItem|clear|key\b|length)\w+\s*=(?!=)[^;\n]*`, "g"), new RegExp(String.raw`\b${STORES}\[[^\]]+\]\s*=(?!=)[^;\n]*`, "g"), new RegExp(String.raw`Object\.assign\(\s*(?:window\.)?${STORES}[^;\n]*`, "g")];

export function writesIn(src: string): string[] {
  const s = bare(src);
  const out: string[] = [];
  for (const re of WRITES) for (const m of s.matchAll(re)) out.push(`${m[0].includes("store.set") ? "store " : /setItem/.test(m[0]) ? "" : `${m[0].split(/[\s.]/)[0]} `}${args(s, m.index! + m[0].length - 1)}`);
  for (const re of SETS) for (const m of s.matchAll(re)) out.push(m[0]);
  return out.map((x) => x.replace(/\s+/g, " ").trim());
}
export const allWrites = (): { file: string; what: string }[] => files().flatMap((file) => writesIn(readFileSync(join(ROOT, file), "utf8")).map((what) => ({ file, what })));
if (process.argv[2] === "list") for (const w of allWrites()) console.log(`  [${JSON.stringify(w.file)}, ${JSON.stringify(w.what)}, ""],`);
