/**
 * Counts what the honest leader reads (lib/leaders/types.ts teamReadAt, teamEvidence, leaderDepartureOk) change in the
 * stored leadership reads. Read-only: it reads the state file (RN_DATA_DIR/intel.json, or a path given) and prints
 * counts only, never a company, a name or an address. Nothing is written: the correction applies when the app works
 * out its signals, so the state needs no migration.
 *
 *   RN_DATA_DIR=/data npx tsx scripts/audit-leader-reads.mts
 *   npx tsx scripts/audit-leader-reads.mts /path/to/intel.json
 *
 * The counts:
 *   records                     leadership reads on file
 *   team reads, old rule        reads the app counted as a team page read in the last 90 days (any page at a team address)
 *   team reads, new rule        those that showed people (a newer reader, or an older read that found someone on a team page)
 *   none claims dropped         companies where the old rule let the app say "no <function> leader" and the new one does not
 *   departures                  "Leader left" entries in the last 180 days
 *   departures, no sighting     of those, with no earlier sighting on file (stored before both days were kept): not shown now
 *   departures, nobody on page  of those, at a company whose current read found nobody on a team page (the cut-short pattern)
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { KNOWN_DAYS, leaderDepartureOk, teamEvidence, teamReadAt, type LeadersRecord } from "../lib/leaders/types";

const file = process.argv[2] ?? path.join(process.env.RN_DATA_DIR ?? "data", "intel.json");
let raw: string;
try {
  raw = readFileSync(file, "utf8");
} catch {
  console.log(`audit-leader-reads: no state file at ${file}. Nothing to count.`);
  process.exit(2);
}
const s = JSON.parse(raw) as { leaders?: Record<string, LeadersRecord>; leaderDepartures?: { companyId: string; fn: string; at: string; seenAt?: string }[] };
const nowMs = Date.now();
const DAY = 86_400_000;

/** The rule before this change: any team flag or teamAt in the last KNOWN_DAYS. */
const oldTeamAt = (rec: LeadersRecord): string | null => {
  const at = rec.teamAt ?? (rec.team && rec.ok !== false && (rec.status === "found" || rec.status === "none") ? rec.checkedAt : undefined);
  if (!at) return null;
  const age = nowMs - Date.parse(at);
  return Number.isFinite(age) && age <= KNOWN_DAYS * DAY ? at : null;
};

const recs = Object.entries(s.leaders ?? {});
let oldTeam = 0;
let newTeam = 0;
let dropped = 0;
let droppedNoneAtAll = 0;
for (const [, r] of recs) {
  const o = oldTeamAt(r);
  const n = teamReadAt(r, nowMs);
  if (o) oldTeam++;
  if (n) newTeam++;
  if (o && !n) {
    dropped++;
    if (!Object.keys(r.functions ?? {}).length && !r.top) droppedNoneAtAll++;
  }
}
const deps = (s.leaderDepartures ?? []).filter((x) => nowMs - Date.parse(x.at) < 180 * DAY);
const noSighting = deps.filter((x) => !leaderDepartureOk(x));
const nobodyNow = noSighting.filter((x) => {
  const r = s.leaders?.[x.companyId];
  return !r || !teamEvidence({ functions: r.functions, top: r.top });
});
const depCos = new Set(deps.map((x) => x.companyId));
const bogusCos = new Set(noSighting.map((x) => x.companyId));

console.log(
  JSON.stringify(
    {
      records: recs.length,
      teamReadsOldRule: oldTeam,
      teamReadsNewRule: newTeam,
      noneClaimsDropped: dropped,
      noneClaimsDroppedReadFoundNobody: droppedNoneAtAll,
      departures: deps.length,
      departureCompanies: depCos.size,
      departuresNoEarlierSighting: noSighting.length,
      departureCompaniesNoEarlierSighting: bogusCos.size,
      departuresNoSightingNobodyOnTeamPageNow: nobodyNow.length,
    },
    null,
    2,
  ),
);
