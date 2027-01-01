/**
 * The versions of the kept passes (lib/radar/passFile.ts) this server can read. After a release that changes the code that
 * makes them, the ones the last server kept answer for OLD_CODE_MS at most, while this server's own are worked out behind
 * the pages (owner decision, Dec 23, 2026). Only when every record they were made from, the seed and the switches are the
 * same as now, so nothing was taken down, hidden, closed, merged or deleted since.
 *
 * A version not named here is thrown away, never guessed at. So is a file whose content is not that version's.
 *
 * To change what a pass holds (the type KeptPasses): raise DETECT_FORMAT (signals.ts) and name the new version here with its
 * print. scripts/test-kept-passes.mts fails until both are done. The old version stays here only with a reader that turns it
 * into the new one, and a check of that reader on a file of that version.
 *
 * To stop the old ones answering at all (they hold something that must not be shown): raise DETECT_FORMAT and take the
 * old version away. Versions 1 and before may never come back: they could name a person known only from one member's
 * Google account. Version 2 has no reader: two releases wrote different content under it (a sales build with and without
 * `first`), and a file does not say which. Version 3 has none either: it was shaped as version 4 was, but a "people moved"
 * signal in it could come from a person who is on nobody's record since (lib/people/fromState.ts). Version 4 has none: it holds
 * students' and assistants' jobs as roles, and does not say whether a role is fractional, interim or full-time. Version 5 is
 * the next one without the facts beside a line (SigFacts), and a card without them says the line: it reads as it is. Versions
 * 6 and 7 have none: they could hold a company's job cuts, and did not mark a leader told by their title alone. Version 6 was
 * never live. Version 7 was, on December 31, 2026.
 */
import { RADAR_KINDS } from "./types";
import type { KeptPasses } from "./signals";

/** How long passes made by the last release's code may answer. */
const OLD_CODE_MS = 10 * 60_000;
/** The same, or less for the checks (RN_OLD_PASSES_MS); never more. 0: they never answer. */
export const oldCodeMs = (): number => ((n) => (process.env.RN_OLD_PASSES_MS && Number.isFinite(n) && n >= 0 ? Math.min(n, OLD_CODE_MS) : OLD_CODE_MS))(Number(process.env.RN_OLD_PASSES_MS));

export interface PassReader {
  /** A print of the type KeptPasses in that version (scripts/type-samples.mts shapePrint). */
  shape: string;
  /** The passes as this server reads them, or null when the content is not that version's. */
  read: (p: unknown) => KeptPasses | null;
}

type Any = Record<string, unknown>;
const obj = (x: unknown): x is Any => !!x && typeof x === "object" && !Array.isArray(x) && !(x instanceof Map);
const KINDS = new Set<unknown>(RADAR_KINDS);
const words = (x: unknown) => Array.isArray(x) && x.every((y) => typeof y === "string");
const textOrNull = (x: unknown) => x === null || typeof x === "string";
const signal = (x: unknown): boolean =>
  obj(x) && typeof x.key === "string" && KINDS.has(x.kind) && typeof x.at === "string" && typeof x.atMs === "number" && typeof x.companyId === "string" && textOrNull(x.engagementId) && textOrNull(x.fn) && textOrNull(x.title) && obj(x.co) && words(x.hiredFns);
const entry = (x: unknown): boolean => {
  if (!obj(x) || !("pick" in x)) return signal(x);
  if (x.pick === "end") return (x.byEnd === null || signal(x.byEnd)) && (x.byStatus === null || signal(x.byStatus)) && typeof x.endAt === "number" && typeof x.statusAt === "number";
  return x.pick === "open" && signal(x.base) && obj((x.base as Any).reopen) && typeof x.at === "number" && Array.isArray(x.opens) && x.opens.every((y) => typeof y === "number");
};
const moves = (x: unknown): boolean =>
  obj(x) && typeof x.total === "number" && typeof x.companies === "number" && obj(x.byStage) && Object.values(x.byStage).every((a) => obj(a) && Object.values(a).every((b) => obj(b) && Object.values(b).every((n) => typeof n === "number")));

function read5(p: unknown): KeptPasses | null {
  if (!obj(p) || Object.keys(p).sort().join() !== "counts,detect,fills,standing") return null;
  if (!Array.isArray(p.detect) || !p.detect.every(entry) || !Array.isArray(p.standing) || !p.standing.every(signal) || !moves(p.counts)) return null;
  if (!(p.fills instanceof Map) || ![...p.fills].every(([k, v]) => typeof k === "string" && Array.isArray(v) && v.every((x) => obj(x) && typeof x.fn === "string" && typeof x.ym === "string"))) return null;
  return p as unknown as KeptPasses;
}

export const READERS: Readonly<Record<string, PassReader>> = {
  "2.5": { shape: "438443d5f8716cd7", read: read5 },
  "2.8": { shape: "0d706b327dbd6d6b", read: read5 },
};
export const readerOf = (format: unknown): PassReader | null => (typeof format === "string" && Object.hasOwn(READERS, format) ? READERS[format] : null);
