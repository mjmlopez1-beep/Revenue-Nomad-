/**
 * The member's own role in an agreement ("Fractional CRO"), when the file names one and only one. Two different roles, or none, is
 * null: onboarding asks instead. Pure, and run where the file is read (lib/apart/jobs.ts).
 */
import { readLines } from "../proposals/reader";

const HOW = "(fractional|interim|part[- ]time)";
const FIELD = "(?:sales|marketing|revenue|finance|operations|technology|product(?: marketing)?|people|growth|partnerships|customer success|revenue operations|business development|engineering|enablement|demand generation|human resources)";
const TITLE = `(chief (?:revenue|marketing|financial|finance|operating|technology|product|people|customer|growth|commercial|executive|human resources|information|sales) officer|c(?:ro|mo|fo|oo|to|po|co|eo|io|hro|so)|(?:vp|v\\.p\\.|vice president)(?:,| of)? ${FIELD}|head of ${FIELD}|director of ${FIELD}|(?:sales|marketing|finance|revenue|product|operations) (?:leader|director))`;
const FIND = new RegExp(`\\b${HOW}\\s+${TITLE}\\b`, "gi");
const SHORT: Record<string, string> = {
  revenue: "CRO", marketing: "CMO", financial: "CFO", finance: "CFO", operating: "COO", technology: "CTO", product: "CPO", people: "Chief People Officer", customer: "CCO", growth: "Chief Growth Officer",
  commercial: "Chief Commercial Officer", executive: "CEO", "human resources": "CHRO", information: "CIO", sales: "Chief Sales Officer",
};
const cap = (s: string) => s.toLowerCase().replace(/\b(?!of\b)[a-z]/g, (c) => c.toUpperCase());

export function roleIn(text: string): string | null {
  const seen = new Set<string>();
  for (const m of text.replace(/\s+/g, " ").matchAll(FIND)) {
    const how = /^part/i.test(m[1]) ? "Part-time" : cap(m[1]);
    const t = m[2].toLowerCase();
    const chief = /^chief (.+) officer$/.exec(t);
    const vp = /^(?:vp|v\.p\.|vice president)(?:,| of)? (.+)$/.exec(t);
    seen.add(`${how} ${chief ? SHORT[chief[1]] : /^c[a-z]{2,3}$/.test(t) ? t.toUpperCase() : vp ? `VP of ${cap(vp[1])}` : cap(t)}`);
    if (seen.size > 1) return null;
  }
  return [...seen][0] ?? null;
}
/** The same from the file itself. A file that can't be read names no role: why is the reader's to say. */
export async function roleOf(name: string, buf: Buffer): Promise<string | null> {
  try {
    const doc = await readLines(name, Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength));
    return roleIn(doc.lines.map((l) => l.text).join("\n").slice(0, 200_000));
  } catch {
    return null;
  }
}
