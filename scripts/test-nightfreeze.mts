/**
 * The nightly portfolio reader (lib/investors/run.ts, 07:00 UTC) never holds the server's one thread (live, Dec 23 and 24,
 * 2026: single saves of 2 to 24 seconds, every page waiting). In process, on a made-up table of production's size
 * (scripts/perf-world.mts: 7,400 companies, a state of about 24 MB) with 1,500
 * investor firms on file:
 *
 *   npx tsx scripts/test-nightfreeze.mts
 *
 *  - a run of first reads (a full page of 400 companies among them), of the same pages again and of a page with
 *    co-investors: no save's change over 200 ms, nothing else over 500 ms;
 *  - what is kept is what the old one-by-one search kept: the first company on file with the website, else the first with
 *    the name, else a new one; one Merlin company once a portfolio; one firm once;
 *  - the owner's list of 5,000 firms goes in without a hold either;
 *  - the log names the job of a slow save, and the clean-up on load says its line once, not each time the worker reads the state.
 *
 * FREEZE_DIGEST=1 prints a digest of what was kept (ids by name), to compare two versions of the code.
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { makeWorld } from "./perf-world.mts";

let passed = 0;
let failed = 0;
const say = console.log;
const lines: string[] = [];
console.log = (...a: unknown[]) => void lines.push(a.join(" "));
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  say(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 700)}`);
};
/** The longest one change of the job may hold the thread, and anything else it does (a step of the graph, a page read, the file written). */
const LIMIT = 200;
const OTHER = 500;

const w = makeWorld({});
const stateFile = path.join(w.dataDir, "intel.json");
{
  const s = JSON.parse(readFileSync(stateFile, "utf8"));
  const at = "2026-10-01T00:00:00.000Z";
  const firms: Record<string, unknown> = {};
  for (let i = 0; i < 1500; i++) firms[`inv_f${i}`] = { id: `inv_f${i}`, name: `Firm${i} Capital Partners`, website: i % 10 === 9 ? null : `firm${i}.example`, by: "import", at, source: "import", addedAt: at, companies: [] };
  s.investors = { firms };
  // Two companies on file that share a website, and two that share a name: the first one on file is the match.
  s.companies = [
    { id: "c_twin1", name: "Twin One", by: "seed", at }, { id: "c_twin2", name: "Twin Two", by: "seed", at },
    { id: "c_same1", name: "Samename Works", by: "seed", at }, { id: "c_same2", name: "Samename Works, Inc.", by: "seed", at },
  ];
  for (const id of ["c_twin1", "c_twin2"]) s.values[`${id}.website`] = { value: "twinsite.example", by: "seed", at, status: "live" };
  // The rest of production's size: company texts no part of this reads.
  s.companyNotes = Object.fromEntries(Array.from({ length: 7400 }, (_, i) => [`c_pf${i}`, { made: "x".repeat(2500) }]));
  writeFileSync(stateFile, JSON.stringify(s));
}
Object.assign(process.env, w.env("http://localhost"), { RN_INVESTORS: "1", RN_INVESTOR_GRAPH: "1", RN_SLOW_SECTION_MS: "100000" });
const T = await import("../lib/table");
const S = await import("../lib/slow");
const { runInvestors } = await import("../lib/investors/run");
await T.loadState();
await T.loadSeed();
say(`the state file: ${(statSync(stateFile).size / 1e6).toFixed(1)} MB`);

const hist = monitorEventLoopDelay({ resolution: 5 });
hist.enable();
type Item = { name: string; site?: string; coInvestors?: string[]; deal?: "platform" | "add-on"; addOnTo?: string; acquired?: string; status?: "current" | "realized" };
const worst = { change: 0, hold: 0 };
async function measured<R>(what: string, work: () => Promise<R>): Promise<R> {
  // What earlier work left for later (the shared tables warmed after a save) is not this one's.
  await new Promise((r) => setTimeout(r, 1500));
  S.slowReset();
  hist.reset();
  await new Promise((r2) => setTimeout(r2, 30));
  const t0 = Date.now();
  const r = await work();
  // The histogram counts a hold on the turn after it.
  await new Promise((r2) => setTimeout(r2, 30));
  const change = (S.slowTotals() as Record<string, { max: number }>)["state.change"]?.max ?? 0;
  const hold = Math.round(hist.max / 1e6);
  worst.change = Math.max(worst.change, change);
  worst.hold = Math.max(worst.hold, hold);
  say(`  ${what}: the longest change ${change} ms, the longest hold ${hold} ms, ${Date.now() - t0} ms in all`);
  if (process.env.FREEZE_ALL) say(JSON.stringify(Object.entries(S.slowTotals()).sort((a, b) => b[1].max - a[1].max).slice(0, 8)));
  return r;
}
/** A page of `n`: a third on file by website, a third by name, a third new. */
const page = (n: number, tag: string, o: { co?: boolean } = {}): Item[] =>
  Array.from({ length: n }, (_, i): Item => ({
    ...(i % 3 === 0 ? { name: `Other Name ${i}`, site: `www.perfco${(i * 17) % 7400}.example` } : i % 3 === 1 ? { name: `Perfco ${(i * 13) % 7400} Labs, Inc.` } : { name: `Newco ${tag} ${i} Works`, ...(i % 2 ? { site: `newco${tag}${i}.example` } : {}) }),
    ...(i % 7 === 0 ? { deal: "platform" as const } : i % 7 === 1 && i > 7 ? { deal: "add-on" as const, addOnTo: `Other Name ${i - (i % 3) - 3}` } : {}),
    ...(i % 5 === 0 ? { acquired: "2026-11-02" } : {}),
    ...(o.co && i % 2 === 0 ? { coInvestors: [`Firm${(i * 11) % 1500} Capital Partners`, `Newfirm ${tag} ${i % 40} Ventures`] } : {}),
  }));
const read = (items: Item[]) => ({ ok: true, url: "https://firm.example/portfolio", items }) as never;
const iso = (d: number) => new Date(Date.UTC(2026, 11, d)).toISOString();

const big = page(396, "a", { co: true });
big.push({ name: "Twins", site: "twinsite.example" }, { name: "Samename Works LLC" }, { name: "Newco a 5 Works again", site: "newcoa5.example" }, { name: "Twin Two", site: "twinsite.example" });
const r1 = await measured("a first read of a full page (400 companies)", () => T.saveInvestorRead("inv_f0", read(big), iso(20)));
const r2 = await measured("the same page again", () => T.saveInvestorRead("inv_f0", read(big), iso(21)));
const r3 = await measured("a second firm with 60 companies", () => T.saveInvestorRead("inv_f1", read(page(60, "b", { co: true })), iso(21)));
const r4 = await measured("the full page redone with 390 others", () => T.saveInvestorRead("inv_f0", read(page(390, "c")), iso(22)));
const targets = await measured("the firms to read", () => T.investorTargets());
// The owner's list, 5,000 firms: half on file, by website or by name, the rest new.
process.env.RN_INVESTOR_IMPORT = ["name,website", ...Array.from({ length: 4990 }, (_, i) => (i < 1500 && i % 2 ? `Firm${i} Capital Partners,` : i < 1500 ? `Firm ${i} by site,portfolio.firm${i}.example` : `Listed${i} Equity,${i % 4 ? `listed${i}.example` : ""}`))].join("\\n");
const imp = await measured("the owner's list of 4,990 firms", () => T.importInvestorFirmsFromEnv(iso(22)));
// The job itself: 12 due firms, each with a page of its own.
const html = (host: string) => `<html><body><main><section class="portfolio-grid">${Array.from({ length: 80 }, (_, i) => `<div class="portfolio-item"><a href="https://www.${i % 2 ? `perfco${(i * 31) % 7400}` : `${host.split(".")[0]}held${i}`}.example/"><h3>${i % 2 ? `Perfco ${(i * 31) % 7400} Labs` : `Held ${host.split(".")[0]} ${i} Works`}</h3></a></div>`).join("")}</section></main></body></html>`;
const ran = await measured("the job, 12 firms", () =>
  runInvestors({
    nowMs: Date.UTC(2026, 11, 24, 7),
    delayMs: 0,
    limit: 12,
    read: {
      fetchHome: async (d: string) => ({ ok: true, url: `https://${d}/`, host: d, status: 200, html: `<a href="/portfolio">Portfolio</a>`, truncated: false }) as never,
      fetchPage: async (u: string) => ({ ok: true, url: u, host: new URL(u).host, status: 200, html: html(new URL(u).host), truncated: false }) as never,
    },
  }),
);

/* ---------- what was kept ---------- */
const s = await T.loadState();
const nameOfFirm = (id: string) => s.investors!.firms[id]?.name ?? "?";
const ours = new Map(s.companies.map((c) => [c.id, `${c.name}|${s.values[`${c.id}.website`]?.value ?? ""}`]));
const co = (id: string) => (id.startsWith("c_pf") ? id : id === "c_twin1" || id === "c_twin2" || id === "c_same1" || id === "c_same2" ? id : ours.get(id) ?? "?");
const kept = {
  results: [r1, r2, r3, r4, imp, ran],
  targets: targets.map((x) => ({ ...x, id: nameOfFirm(x.id) })),
  companies: s.companies.map((c) => [co(c.id), c.by, c.at]),
  firms: Object.values(s.investors!.firms).map((f) => ({ ...f, id: f.name, companies: f.companies.map((c) => ({ ...c, companyId: co(c.companyId), ...(c.platformOf ? { platformOf: co(c.platformOf) } : {}) })) })),
  mentions: Object.entries(s.investors!.mentions ?? {}).map(([id, l]) => [co(id), l.map((m) => ({ ...m, firmId: nameOfFirm(m.firmId) }))]),
};
if (process.env.FREEZE_DIGEST) say(`digest ${createHash("sha256").update(JSON.stringify(kept)).digest("hex").slice(0, 16)}; ${kept.companies.length} companies, ${kept.firms.length} firms, ${kept.mentions.length} companies with mentions`);

check(`no change of the job's holds the thread over ${LIMIT} ms`, worst.change <= LIMIT, worst);
check(`and nothing else it does holds it over ${OTHER} ms at a stretch`, worst.hold <= OTHER, worst);
const f0 = s.investors!.firms.inv_f0.companies;
const at = (name: string) => f0.find((c) => c.name === name)?.companyId;
check("a website two companies share: the first one on file", at("Twins") === "c_twin1", at("Twins"));
check("a name two companies share: the first one on file", at("Samename Works LLC") === "c_same1", at("Samename Works LLC"));
check("a company added earlier on the same page is met again by its website, never added twice", !at("Newco a 5 Works again") && s.companies.filter((c) => s.values[`${c.id}.website`]?.value === "newcoa5.example").length === 1);
check("a company is in a portfolio once", new Set(f0.map((c) => c.companyId)).size === f0.length);
check("the same page again adds nothing", r2.added === 0 && r2.gone === 0 && r2.discovered === 0, r2);
check("each firm of the list is on file once", new Set(Object.values(s.investors!.firms).map((f) => f.name)).size === Object.keys(s.investors!.firms).length && imp?.known === 1500 && imp.added === 3490, imp);
check("the job read every firm", ran.read === 12 && ran.failed === 0 && ran.found >= 400, ran);

/* ---------- the log ---------- */
S.slowReset();
lines.length = 0;
process.env.RN_SLOW_SECTION_MS = "0";
await S.named("job investors", () => T.saveInvestorRead("inv_f2", read(page(6, "z")), iso(23)));
S.slowReset(); // the lines a minute start over
await T.perform(w.ME.token, { type: "Not Ours Qa" } as never).catch(() => undefined);
await T.perform(w.ME.token, { type: "follow", companyId: "none", on: true } as never).catch(() => undefined);
delete process.env.RN_SLOW_SECTION_MS;
check("a slow save's line names the job and the parts of the state it changed", lines.some((l) => /^slow section state\.change \(job investors; companies, investors, values\) \d+ms$/.test(l)), lines.filter((l) => /state\.change/.test(l)));
check("and nothing of the firm or its companies", !lines.some((l) => /inv_f2|Newco|Perfco|Firm2/.test(l)), lines);

check("a member's action is named", lines.some((l) => /^slow section state\.change \(action follow/.test(l)), lines.filter((l) => /state\.change/.test(l)));
check("a request's own words are never in it", !lines.some((l) => /Not Ours/.test(l)), lines);

// The worker reads the state again whenever the web process wrote it: the clean-up's line is for something cleaned, not for each read.
{
  const seedPath = process.env.RN_INTEL_SEED!;
  const sd = JSON.parse(readFileSync(seedPath, "utf8"));
  for (let i = 0; i < 7; i++) sd.engagements[i].fields.role = `${sd.engagements[i].fields.role} -`;
  writeFileSync(seedPath, JSON.stringify(sd));
  const st = JSON.parse(readFileSync(stateFile, "utf8"));
  st.leaders = { c_pf1: { at: iso(1), functions: {} } };
  const code = `
    const T = await import(${JSON.stringify(path.resolve("lib/table.ts"))}); const fs = await import("node:fs");
    const was = await T.loadState(); let reads = 1, last = was, ms = 0;
    for (let i = 0; i < 4; i++) { fs.utimesSync(${JSON.stringify(stateFile)}, new Date(), new Date(Date.now() + 1000 * (i + 1))); const t = performance.now(); const s = await T.loadState(); ms = Math.max(ms, performance.now() - t); if (s !== last) reads++; last = s; }
    console.log("reads " + reads + " longest " + Math.round(ms)); process.exit(0);`;
  delete process.env.RN_INVESTOR_IMPORT; // too long to hand on
  const file = path.join(w.dir, "worker.mts");
  writeFileSync(file, code);
  const out = spawnSync(process.execPath, ["--import", "tsx", file], { encoding: "utf8", maxBuffer: 1e8, env: { ...process.env, RN_ROLE: "worker", RN_WORKER_RELOAD_MS: "0" } }).stdout ?? "";
  const reads = /reads (\d+) longest (\d+)/.exec(out);
  say(`  the worker read the state again in ${reads?.[2]} ms at most`);
  check("the worker read the state five times", reads?.[1] === "5", out.slice(-400));
  check("and said its clean-up once", (out.match(/titles tidied 7/g) ?? []).length === 1 && (out.match(/^leaders:/gm) ?? []).length === 1, out.match(/^leaders:.*/gm));
}

rmSync(w.dir, { recursive: true, force: true });
say(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
