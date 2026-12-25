/**
 * Crystal Ball's ranking by age (owner, 2026-12-11: "I've opened this page once a day for 2 weeks and it's been the same
 * companies. Inspire Software has continued to be at the top despite there being nothing new this week"), without a
 * server or a network.
 *
 *   npx tsx scripts/test-crystal-rank.mts      exits 1 on any failure
 *
 * The bug: a signal with no day of its own ("Date not on file") had no age, so it never lost its strength and was in every
 * range, and inside a strength the page ranked by the day a row was last listed, so a state listed again every morning
 * sat on top every day. Now every signal has an age: its own day, else the day Merlin first saw it (RadarState.seen, the
 * daily run's), else unknown, which reads as old. Covered, on a made-up seed and state:
 *   - an undated old signal ranks below a dated one from this week of the same strength, and is never High;
 *   - a signal Merlin first saw 6 days ago is New (its row says so), one first seen 7 days ago is not, one of unknown age never;
 *   - New ranks above older signals of the same strength;
 *   - the counts agree with the list;
 *   - recordSeen: the first run keeps what is already there as old (""), later ones note the day, a still-true state under
 *     the event it stands for, and old keys gone from the table are forgotten;
 *   - the page reads the same rule (Crystal.tsx sigIsNew, crystalModel.ts leadSig and whyLine).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-cb-rank-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const ago = (n: number) => iso(-n * DAY).slice(0, 10);

const NAMES: Record<string, string> = {
  c_undated: "Inkwell Software",
  c_dated: "Juniper Ledger",
  c_undatedm: "Kestrel Mills",
  c_datedm: "Lantern Bay Labs",
  c_seen: "Mossgate Analytics",
  c_oldgap: "Nettlefield Cloud",
  c_seen7: "Orchard Peak Data",
};
const companies = Object.entries(NAMES).map(([id, name]) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } }));
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({ builtAt: iso(-400 * DAY), members: [{ id: "mem_rex", name: "Rex Rank", email: "rex.rank@example.com", title: "Fractional VP Sales", token: "tok-rex-rank" }], companies, engagements: [], contacts: [] }),
);
/** A kept row: `a` its own day, `o` a state still true, neither: kept before signals carried a day ("Date not on file"). */
const row = (k: string, c: string, kind: string, l: string, b: "High" | "Medium" | "Low", more: { a?: string; o?: 1 } = {}) => ({ k, c, kind, l, b, w: "why", ...more });
const days = {
  [ago(1)]: [row("gap:x3:Sales", "c_seen", "gap", "No Sales leader on their team page", "Medium", { o: 1 }), row("gap:x5:Sales", "c_seen7", "gap", "No Sales leader on their team page", "Medium", { o: 1 })],
  [ago(2)]: [row("end:x2", "c_dated", "seat", "Fractional Sales seat ended", "High", { a: ago(2) }), row("hire:x6", "c_datedm", "adjacent", "Hired a fractional CMO", "Medium", { a: ago(3) })],
  [ago(3)]: [row("gap:x4:Sales", "c_oldgap", "gap", "No Sales leader on their team page", "Medium", { o: 1 })],
  // Listed later than the dated ones, as a row kept every morning would be: the old ranking put these first in their band.
  [ago(0)]: [row("end:x1", "c_undated", "seat", "Fractional Sales seat ended", "High"), row("end:x7", "c_undatedm", "seat", "Fractional Sales seat ended", "Medium")],
};
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: { mem_rex: iso(-3600_000) },
    profiles: { mem_rex: { function: "Sales", onboarded: true, icp: { industries: ["SaaS"], employees: [], revenue: [], countries: [] } } },
    radar: {
      lastRunAt: iso(-DAY),
      lastRunDay: ago(1),
      members: { mem_rex: { sent: {}, days } },
      // First seen 6 days ago: New. 7 days ago: not. "": kept before Merlin noted first days, so old.
      seen: { "gap:x3:Sales": ago(6), "gap:x5:Sales": ago(7), "gap:x4:Sales": "" },
      stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 },
    },
  }),
);

Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0" });
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RN_BILLING", "RN_FUNDING"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}`);
};
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

async function main() {
  const t = await import("../lib/table");
  const radar = await import("../lib/radar");
  const types = await import("../lib/radar/types");
  const CM = await import("../app/post/crystal/crystalModel");
  const pub = (id: string) => t.tableInternals.pubId(id);
  const today = ago(0);
  const v = await radar.radarView("tok-rex-rank", null, new Date(t0).toISOString(), "30d");
  const order = (v?.rows ?? []).map((r) => r.id);
  const at = (c: string) => order.indexOf(pub(c));
  const rowOf = (c: string) => v?.rows.find((r) => r.id === pub(c));
  const isNew = (c: string) => (rowOf(c)?.sigs ?? []).some((g) => types.sigIsNew(g, today));

  console.log("\nAn undated old signal sinks");
  check("every company is listed", Object.keys(NAMES).every((c) => at(c) >= 0), order);
  check("an undated old High signal is never High: at most Medium", rowOf("c_undated")?.band === "Medium", rowOf("c_undated"));
  check("the dated High signal from this week keeps its High and ranks first", rowOf("c_dated")?.band === "High" && at("c_dated") === 0, order);
  check("of equal strength (Medium), the undated old one ranks below the one dated this week", at("c_datedm") < at("c_undatedm"), order);
  check("and below a state Merlin first saw this week", at("c_seen") < at("c_undatedm") && at("c_seen") < at("c_undated"), order);
  check("an undated signal says date not known, never a date", CM.whyLine(rowOf("c_undated")!.sigs![0], today) === "Fractional Sales seat ended, date not known");
  // Release review 2026-12-11: "Date not on file" on a High signal. With no day of its own, the line says when Merlin first saw it.
  const seenSig = { kind: "seat" as const, line: "Fractional Sales seat ended", seen: "2026-12-03" };
  check("a signal with no day of its own says when Merlin first saw it", CM.whyLine(seenSig, "2026-12-11") === "Fractional Sales seat ended, seen Dec 3" && CM.sigWhen(seenSig, "2026-12-11") === "Seen Dec 3", CM.whyLine(seenSig, "2026-12-11"));
  const stSeen = CM.strengthOf({ band: "High", sigs: [{ ...seenSig, band: "High" }] }, "2026-12-11");
  check("its strength says first seen, and is not dated", stSeen.reason === "1 signal, first seen Dec 3" && !stSeen.dated, stSeen);
  const SW = await import("../app/post/ui3/signalWords");
  check("High with nothing dated never says reach out now", !/hire a fractional soon/i.test(SW.strengthHelp(stSeen)) && /hire a fractional soon/i.test(SW.strengthHelp({ word: "High", dated: true })), SW.strengthHelp(stSeen));

  console.log("\nNew: first seen in the last 7 days");
  check("a state Merlin first saw 6 days ago carries that day, and is New", rowOf("c_seen")?.sigs?.[0]?.seen === ago(6) && isNew("c_seen"), rowOf("c_seen"));
  check("first seen 7 days ago: not New", !isNew("c_seen7"));
  check("first seen before Merlin noted first days: no day sent, never New", !rowOf("c_oldgap")?.sigs?.[0]?.seen && !isNew("c_oldgap"), rowOf("c_oldgap"));
  check("undated with nothing on file: never New", !isNew("c_undated") && !isNew("c_undatedm"));
  check("New ranks above older signals of the same strength", at("c_seen") < at("c_seen7") && at("c_seen") < at("c_oldgap") && at("c_datedm") < at("c_seen7"), order);
  check("the pure rule: 6 days New, 7 not, unknown never", types.sigIsNew({ seen: ago(6) }, today) && !types.sigIsNew({ seen: ago(7) }, today) && !types.sigIsNew({}, today) && types.sigIsNew({ at: ago(0) }, today));
  check("its own day wins over first seen", types.sigAge({ at: ago(40), seen: ago(1) }, today) === 40);
  check("rankAge: unknown age last", types.rankAge([{ band: "Medium" }], "Medium", today).age === Infinity && types.rankAge([{ band: "Medium", seen: ago(2) }], "Medium", today).fresh === 0);

  console.log("\nThe counts agree with the list");
  check("the 30 days switcher counts the companies listed", v?.ranges?.find((r) => r.range === "30d")?.companies === order.length, v?.ranges);

  console.log("\nrecordSeen (the daily run)");
  const d = { radar: types.emptyRadar() } as never as Parameters<typeof radar.recordSeen>[0];
  const now = t0;
  radar.recordSeen(d, [{ key: "gap:a:Sales", at: iso(0), standing: true }], now);
  const seen = () => (d as unknown as { radar: { seen: Record<string, string> } }).radar.seen;
  check("the first run keeps what is already there with no day: old, never all new at once", seen()["gap:a:Sales"] === "");
  radar.recordSeen(d, [{ key: "gap:a:Sales", at: iso(0), standing: true }, { key: "still:gap:b:Sales", at: iso(0), standing: true }, { key: "fund:c:x", at: iso(-2 * DAY) }], now);
  check("later runs note the day: a still-true state under its event's key, from the morning it was first listed", seen()["gap:b:Sales"] === today && seen()["gap:a:Sales"] === "");
  check("an event from when Merlin saw it", seen()["fund:c:x"] === ago(2));
  radar.recordSeen(d, [{ key: "gap:b:Sales", at: iso(0), standing: true }], now);
  check("a key gone from the table and old (or with no day) is forgotten; a recent one is kept", !("gap:a:Sales" in seen()) && seen()["fund:c:x"] === ago(2) && seen()["gap:b:Sales"] === today);

  console.log("\nThe page reads the same rule");
  const cs = src("app/post/ui3/Crystal.tsx");
  check("New this week on the page is sigIsNew, and the row says New", /fresh: \(row\.sigs \?\? \[\]\)\.some\(\(g\) => sigIsNew\(g, today\)\)/.test(cs) && /data-new-tag/.test(cs));
  check("the row's line is a new signal first, else its strongest", CM.leadSig([{ band: "High" as const, at: ago(40) }, { band: "Low" as const, at: ago(1) }], today)?.band === "Low" && CM.leadSig([{ band: "Low" as const, at: ago(40) }, { band: "High" as const, at: ago(50) }], today)?.band === "High");
  check("the daily run notes first days", /recordSeen\(d, \[\.\.\.all, \.\.\.standing\], nowMs\)/.test(src("lib/radar/index.ts")));
}

try {
  await main();
} catch (e) {
  failures++;
  console.log("FAIL threw:", e);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
