/**
 * Owner feedback trace (QA upgrade E): docs/feedback-trace.md names, for every owner beta-feedback item of December 3
 * and 4, the test file and the exact check that guards it. This suite reads that table and fails when a named file is
 * gone or a named check is no longer in its file, so a renamed or deleted guard is caught the day it happens.
 *
 *   npx tsx scripts/test-trace.mts      exits 1 on any failure
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
const DOC = path.join(ROOT, "docs/feedback-trace.md");
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
};

type Row = { line: number; date: string; item: string; file: string; name: string };

/** A table row: | Date | Feedback item | Source | `scripts/file` | `check name` |. The check is the last backtick span. */
export function parseTrace(md: string): { rows: Row[]; bad: { line: number; text: string }[] } {
  const rows: Row[] = [];
  const bad: { line: number; text: string }[] = [];
  md.split("\n").forEach((text, i) => {
    if (!/^\|\s*Dec \d/.test(text)) return;
    const cells = text.replace(/^\|/, "").replace(/\|\s*$/, "").split(/\s\|\s/).map((c) => c.trim());
    const file = /^`(scripts\/[^`]+)`$/.exec(cells[3] ?? "")?.[1];
    const name = /^`(.+)`$/.exec(cells.slice(4).join(" | "))?.[1];
    if (cells.length < 5 || !file || !name) bad.push({ line: i + 1, text });
    else rows.push({ line: i + 1, date: cells[0], item: cells[1], file, name });
  });
  return { rows, bad };
}

check("docs/feedback-trace.md is there", existsSync(DOC));
const md = existsSync(DOC) ? readFileSync(DOC, "utf8") : "";
const { rows, bad } = parseTrace(md);

/* the parser itself, on made-up rows */
{
  const t = parseTrace(["| Dec 4 | An item | src | `scripts/test-x.mts` | `a check: with a | pipe` |", "| Dec 3 | No file | src | test-x.mts | `x` |", "| Date | header |"].join("\n"));
  check("the parser reads a row, keeps a check name whole, and flags a row with no file", t.rows.length === 1 && t.rows[0].file === "scripts/test-x.mts" && t.rows[0].name === "a check: with a | pipe" && t.bad.length === 1 && t.bad[0].line === 2, t);
}

check("every Dec row names a test file and a check in backticks", bad.length === 0, bad);
check("both days are covered: December 3 and December 4", rows.some((r) => r.date === "Dec 3") && rows.some((r) => r.date === "Dec 4"), [...new Set(rows.map((r) => r.date))]);
check("the table is not emptied (at least 60 guards)", rows.length >= 60, rows.length);
const dupes = rows.filter((r, i) => rows.findIndex((x) => x.file === r.file && x.name === r.name) !== i);
check("no guard is listed twice", dupes.length === 0, dupes.map((d) => `${d.line}: ${d.name}`));
check("no em dash in the doc", !md.includes("—"));

const cache = new Map<string, string | null>();
const src = (f: string) => {
  if (!cache.has(f)) cache.set(f, existsSync(path.join(ROOT, f)) ? readFileSync(path.join(ROOT, f), "utf8") : null);
  return cache.get(f)!;
};
const missingFiles = [...new Set(rows.filter((r) => src(r.file) === null).map((r) => r.file))];
check("every named test file exists", missingFiles.length === 0, missingFiles);
const missing = rows.filter((r) => src(r.file) !== null && !src(r.file)!.includes(r.name));
check(`every named check is still in its file (${rows.length} guards over ${new Set(rows.map((r) => r.file)).size} files)`, missing.length === 0, missing.map((r) => `line ${r.line}: ${r.file}: ${r.name}`));
const unregistered = [...new Set(rows.map((r) => r.file))].filter((f) => !readFileSync(path.join(ROOT, "scripts/test-all.sh"), "utf8").includes(f));
check("every named test file runs in scripts/test-all.sh", unregistered.length === 0, unregistered);

console.log(`\n${passed} passed, ${failed} failed (feedback trace)`);
process.exit(failed ? 1 : 0);
