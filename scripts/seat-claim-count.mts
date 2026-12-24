/**
 * What "Are these yours?" changes for members who joined before it, as counts and nothing else (lib/table.ts seatKeepCounts, the
 * same numbers the server logs once it has started). Run it on a COPY of the data folder, never the live one:
 *
 *   RN_DATA_DIR=/path/to/copy RN_INTEL_SEED_KEY=... npx tsx scripts/seat-claim-count.mts
 */
if (!process.env.RN_DATA_DIR) {
  console.error("Set RN_DATA_DIR to a copy of the data folder.");
  process.exit(1);
}
const t = await import("../lib/table");
const k = t.seatKeepCounts(await t.loadSeed(), await t.loadState());
console.log(JSON.stringify(k));
process.exit(0);
export {};
