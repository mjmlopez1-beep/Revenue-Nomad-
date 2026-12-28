/**
 * The scan (lib/table.ts runScan, 12:00 UTC), and the other jobs that save, never hold the server's one thread (live, Dec 23 and 24, 2026: a save of
 * 2.8 seconds and a pause of 7.7). In process, on a made-up table of production's size (scripts/perf-world.mts: 7,400
 * companies, a state of about 24 MB), as runScan does it, with made-up career feeds, boards and postings:
 *
 *   npx tsx scripts/test-nightfreeze-scan.mts
 *
 *  - four scans over 18 days: 400 career feeds of 45 postings, 1,500 roles from the boards, roles that go, come back, are
 *    screened out, are listed twice and are closed at the posting, with unlocks of them paid for: no change over 200 ms,
 *    nothing else over 500 ms;
 *  - what is kept is what the old one-piece scan kept, by count (KEPT, from the code before);
 *  - the jobs found by the same look, each under the same limits: the leaders' order of reading, the first About texts of a
 *    process, websites found, accounts deleted, the day's size bands, a long queue of invites and the weekly email.
 *
 * FREEZE_ALL=1 prints where the time went. FREEZE_DIGEST=1 prints a digest of everything kept, and FREEZE_DUMP=<file> writes
 * it out: run both on the code before and after a change to the scan, and they must match.
 */
import { createHash } from "node:crypto";
import { readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { makeWorld, productionShape } from "./perf-world.mts";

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
const LIMIT = 200;
const OTHER = 500;
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1, 12);
const at = (d: number) => new Date(T0 + d * DAY).toISOString();

// The made-up table is the same on every run: its dates count back from T0.
const now = Date.now;
Date.now = () => T0;
const w = makeWorld({});
productionShape(w);
Date.now = now;
const stateFile = path.join(w.dataDir, "intel.json");
const BOARDS = 400;
const boardAt = (i: number) => (i * 17) % w.N;
{
  const s = JSON.parse(readFileSync(stateFile, "utf8"));
  s.scan = { lastRunAt: null, sources: [], roles: {}, ats: Object.fromEntries(Array.from({ length: BOARDS }, (_, i) => [`perfco${boardAt(i)}.example`, { board: { ats: i % 2 ? "lever" : "greenhouse", slug: `board${i}` }, at: at(-20), ...(i % 40 === 9 ? { via: "guess", rule: 1 } : { via: "site" }) }])) };
  s.companyNotes = Object.fromEntries(Array.from({ length: w.N }, (_, i) => [`c_pf${i}`, { made: "x".repeat(1500) }]));
  writeFileSync(stateFile, JSON.stringify(s));
  // Nobody wrote down an industry, and every company has a long About: the scan reads the words of those hiring now (lib/industryMap.ts).
  const seed = JSON.parse(readFileSync(w.seedFile, "utf8"));
  for (const [i, c] of seed.companies.entries()) {
    delete c.fields.industry;
    if (i % 37) c.fields.about = `${i % 5 ? "Good work for families and farms" : `Perfco ${i} is a freight brokerage in Ohio`}. ${"We care for every load, every road and every person on the way, in small towns and large ones. ".repeat(9)}`;
  }
  writeFileSync(w.seedFile, JSON.stringify(seed));
}
Object.assign(process.env, w.env("http://localhost"), { RN_SLOW_SECTION_MS: "100000" });
/** A line dated by the real clock (a credit given back as the state loads) reads "now" in the digest. */
const began = JSON.stringify(new Date().toISOString());
const T = await import("../lib/table");
const S = await import("../lib/slow");
const { collectOpenRoles } = await import("../lib/scan/collect");
// Loaded after a scan's save: here each file is read and compiled as it loads, half a second a built server never spends.
await Promise.all([import("../lib/notify/events"), import("../lib/radar")]);
const I = T.tableInternals;
await T.loadState();
await T.loadSeed();
say(`the state file: ${(statSync(stateFile).size / 1e6).toFixed(1)} MB`);

const hist = monitorEventLoopDelay({ resolution: 5 });
hist.enable();
const worst = { change: 0, hold: 0, at: "" };
async function measured<R>(what: string, work: () => Promise<R>): Promise<R> {
  await new Promise((r) => setTimeout(r, 1500));
  S.slowReset();
  hist.reset();
  await new Promise((r2) => setTimeout(r2, 30));
  const t0 = Date.now();
  const r = await S.named("job scan", work);
  await new Promise((r2) => setTimeout(r2, 30));
  const change = (S.slowTotals() as Record<string, { max: number }>)["state.change"]?.max ?? 0;
  const hold = Math.round(hist.max / 1e6);
  worst.change = Math.max(worst.change, change);
  if (hold > worst.hold) (worst.hold = hold), (worst.at = what);
  say(`  ${what}: the longest change ${change} ms, the longest hold ${hold} ms, ${Date.now() - t0} ms in all`);
  if (process.env.FREEZE_ALL) say(JSON.stringify(Object.entries(S.slowTotals()).sort((a, b) => b[1].max - a[1].max).slice(0, 8)));
  return r;
}

/* ---------- the made-up feeds, boards and postings ---------- */
const LOREM = "You will own the plan and the numbers, work with customers and partners across regions, and help a growing group ship good work every week. ";
const TITLES = ["Account Executive", "Software Engineer", "Staff Accountant", "Customer Success Manager", "Head of Sales", "Content Marketing Manager", "Recruiter", "Product Designer", "VP Marketing", "Sales Development Representative"];
const words = (i: number) => `<p>${LOREM.repeat(28)}</p><p>${i % 3 ? "Full-time role. Our sales team is growing." : "Reports to the CEO. You will be our first sales hire."}</p>`;
/** A feed's postings on day `d`: a tenth of them change between scans, and one board in four lists a fractional role. */
function feedJobs(i: number, d: number) {
  const jobs = Array.from({ length: 45 }, (_, j) => ({ n: j < 40 ? j : j + d * 10, title: `${TITLES[(i + j) % TITLES.length]}${j % 4 ? "" : `, Region ${j}`}`, text: words(i + j) }));
  if (i % 4 === 0 && !(d > 0 && i % 16 === 0)) jobs.push({ n: 900, title: `Fractional ${["CFO", "CMO", "Head of Sales", "COO"][(i / 4) % 4]}`, text: `<p>A fractional role, 15 hours per week.</p>${words(i)}` });
  return jobs;
}
const feed = (d: number) => async (url: string) => {
  const i = Number(/board(\d+)/.exec(url)?.[1] ?? -1);
  await new Promise((r) => setTimeout(r, 1));
  if (i < 0 || (d > 10 && i % 50 === 7)) return { status: 404, text: "" };
  const host = `https://www.perfco${boardAt(i)}.example`;
  const jobs = feedJobs(i, d);
  if (url.includes("greenhouse")) return { status: 200, text: JSON.stringify({ jobs: jobs.map((j) => ({ title: j.title, absolute_url: `${host}/jobs/${j.n}`, first_published: at(-5), content: j.text, location: { name: "Remote" } })) }) };
  return { status: 200, text: JSON.stringify(jobs.map((j) => ({ text: j.title, hostedUrl: i % 40 === 9 && d > 0 ? `https://www.someoneelse${i}.example/${j.n}` : `https://jobs.lever.co/board${i}/${j.n}`, createdAt: T0 - 5 * DAY, descriptionPlain: j.text, categories: { location: "Remote" } }))) };
};
const SEATS = ["CFO", "CMO", "Head of Sales", "COO", "CTO", "VP Marketing", "VP Finance"];
/** The boards' roles on day `d`: some at companies on file (by website, by name), some new, some listed twice, some gone or screened out later. */
const boardJobs = (d: number) =>
  Array.from({ length: 1500 }, (_, i) => i)
    .filter((i) => !(d > 0 && i % 9 === 0))
    .map((i) => ({
      title: i % 11 === 3 && d === 1 ? `${SEATS[i % 7]}` : `Fractional ${SEATS[i % 7]}`,
      company: i % 3 === 0 ? `Perfco ${(i * 13) % w.N} Labs` : i % 3 === 1 ? `Boardco ${i % 400} Works` : `Renamed ${i} Group`,
      ...(i % 3 === 2 ? { companyUrl: `https://perfco${(i * 7) % w.N}.example` } : {}),
      url: `https://jobs.board${i % 3}.example/r/${i}`,
      location: "Remote",
      description: `<p>${i % 11 === 3 && d === 1 ? "A full-time role, 40 hours a week." : `A fractional, part-time role. ${10 + (i % 20)} hours per week.`}</p>${LOREM.repeat(20)}`,
      ...(i % 11 === 3 && d === 1 ? { employment: "Full-time" } : {}),
      postedAt: at(d - (i % 9)),
      source: `qa-board-${i % 3}`,
      kind: "listing" as const,
    }));
/** What the scans keep on this table, as the one-piece scan did (Dec 24, 2026). Change it only when the scan is meant to keep something else. */
// 1024 seats and 3491 roles until Dec 28, 2026: a role its board just listed no longer closes on one look at its page, so two
// more of the copies on file are still open when the next scan makes one role of the two.
const KEPT = "369 companies, 1022 seats, 3489 roles, 357 feeds";
const posting = async (url: string) => {
  const i = Number(/\/r\/(\d+)/.exec(url)?.[1] ?? -1);
  return i % 5 === 0 ? { status: 404, url, text: "" } : { status: 200, url, text: `<html><body><h1>Role ${i}</h1><p>Apply now</p></body></html>` };
};

/** One scan, as runScan runs it. */
async function scan(d: number) {
  const careers = await measured(`day ${d}, the career feeds to read`, () => T.careerSources({ feed: feed(d) as never, site: (async () => ({ status: 0, text: "" })) as never, now: T0 + d * DAY, max: 0 }));
  const boards = [0, 1, 2].map((k) => ({ name: `qa-board-${k}`, fetchJobs: async () => boardJobs(d).filter((j) => j.source === `qa-board-${k}`) as never }));
  const found = await measured(`day ${d}, the feeds and boards read and screened`, () => collectOpenRoles({ sources: [...boards, ...careers.sources], now: T0 + d * DAY }));
  const saved = await measured(`day ${d}, the career feeds kept`, () => careers.save());
  const result = await measured(`day ${d}, ${found.all.length} roles stored`, () => T.applyScan({ roles: found.all, sources: found.sources, screenedOut: found.screenedOut }, at(d), d ? 60 : 900));
  // Members pay for what opened: later scans pay some of it back.
  if (d === 0) await unlockSome();
  const checked = await measured(`day ${d}, the postings checked`, () => T.checkOpenPostings({ fetch: posting as never, now: at(d + 0.1), skipSeenSince: d ? at(d) : undefined }));
  return { careers: saved, result, checked, sources: found.sources, screened: found.screenedOut.length };
}
async function unlockSome() {
  await I.mutate((s) => {
    let i = 0;
    // One role in 20 is on file twice, as an older scan filed it, under a second title.
    for (const [k, r] of Object.entries(s.scan.roles).filter(([, x]) => x.source !== "seed" && !x.closedAt)) {
      if (++i % 20) continue;
      const id = `e_copy${i}`;
      s.engagements.push({ id, companyId: r.companyId, by: "scan", at: at(0.1), source: "Demand scan" } as never);
      for (const f of ["role", "function", "status", "posting"]) if (s.values[`${r.engagementId}.${f}`]) s.values[`${id}.${f}`] = { ...s.values[`${r.engagementId}.${f}`], ...(f === "role" ? { value: `${s.values[`${r.engagementId}.role`].value} (Remote)` } : {}) };
      s.scan.roles[`copy:${k}`] = { ...r, engagementId: id, firstSeen: at(0.1), source: "qa-board-old", url: `https://old.example/${i}` };
    }
    i = 0;
    for (const r of Object.values(s.scan.roles)) {
      if (r.source === "seed" || ++i % 2) continue;
      for (const [k, n] of [[`${r.engagementId}.role`, 1], [`${r.companyId}.identity`, 3]] as const) {
        const m = w.members[(i >> 1) % 7].id;
        (s.unlocks[k] ??= []).push(m);
        s.ledger.push({ memberId: m, delta: -n, reason: "unlock", ref: k, at: at(0.2) } as never);
      }
    }
  });
}
const out = [await scan(0), await scan(1), await scan(14), await scan(18)];

/* ---------- what was kept ---------- */
const s = await T.loadState();
const count = `${s.companies.length} companies, ${s.engagements.length} seats, ${Object.keys(s.scan.roles).length} roles, ${Object.keys(s.careerRoles ?? {}).length} feeds`;
{
  // Ids made on this run read as their place in what was kept, whatever they are.
  const ids = new Map<string, string>();
  const place = (id: string) => ids.get(id) ?? (ids.set(id, `#${ids.size}`), ids.get(id)!);
  const kept = { out, companies: s.companies, engagements: s.engagements, contacts: s.contacts, scan: s.scan, salesBuild: s.salesBuild, teamBuild: s.teamBuild, careerRoles: s.careerRoles, leaders: s.leaders, values: s.values, unlocks: s.unlocks, verifications: s.verifications, ledger: s.ledger };
  const text = JSON.stringify(kept).replace(/"((?:c|e)_[^".]+)(?=[".])/g, (all, id) => (/^._(pf|copy)/.test(id) ? all : `"${place(id)}`)).replace(/"\d{4}-\d\d-\d\dT[\d:.]+Z"/g, (x) => (x >= began ? '"now"' : x));
  const digest = createHash("sha256").update(text).digest("hex").slice(0, 16);
  if (process.env.FREEZE_DIGEST) say(`digest ${digest}; ${count}`);
  if (process.env.FREEZE_DUMP) writeFileSync(process.env.FREEZE_DUMP, text);
}
say(JSON.stringify(out.map((x) => ({ ...x, sources: undefined }))));
check("the scans keep what they kept before", count === KEPT, count);
{
  const s = await T.loadState();
  const got = Object.entries(s.values).filter(([k, v]) => /^c_pf\d+\.industry$/.test(k) && v.value === "Freight & Trucking").length;
  check("the companies hiring now whose words name an industry have it", got > 20, got);
}
check(`no change of the scan's holds the thread over ${LIMIT} ms`, worst.change <= LIMIT, worst);
check(`and nothing else it does holds it over ${OTHER} ms at a stretch`, worst.hold <= OTHER, worst);

/* ---------- the other jobs that save ---------- */
// Email goes to a made-up server in this process, never out.
let mails = 0;
const mailServer = http.createServer((q, a) => {
  q.resume();
  q.on("end", () => a.setHeader("content-type", "application/json").end(JSON.stringify({ id: `m${++mails}` })));
});
await new Promise<void>((r) => mailServer.listen(0, "127.0.0.1", r));
Object.assign(process.env, { RN_EMAIL_API_URL: `http://127.0.0.1:${(mailServer.address() as { port: number }).port}/emails`, RESEND_API_KEY: "re_madeup", RN_EMAIL_FROM: "Merlin <qa@example.com>", RN_DIGEST: "1" });
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const purged = w.members.slice(1, 4).map((m: { id: string }) => m.id);
await I.mutate((d) => {
  const D = d as unknown as Record<string, unknown> & { closures: Record<string, unknown> };
  D.grow = { invites: Array.from({ length: 300 }, (_, i) => ({ id: `in${i}`, by: w.members[10 + (i % 200)].id, to: `h${i}`, email: `x${i}@example.com`, src: i % 2 ? "one" : "contacts", at: ago(i % 5), queued: true, path: "/join" })), pairs: [], swept: {}, mapSeen: {}, noMail: [], cap: {}, offer: {} };
  D.closures = Object.fromEntries(purged.map((id: string) => [id, { at: ago(40), purgeAt: ago(1) }]));
  // Most members have the weekly email off here: one takes about 80 ms to write.
  for (const m of w.members.slice(60)) ((d.profiles[m.id] ??= {}) as { digestOff?: boolean }).digestOff = true;
  for (let j = 0; j < 40; j++) {
    const [id, companyId] = [`e_week${j}`, `c_pf${j * 11}`];
    d.engagements.push({ id, companyId, by: "scan", at: ago(1), source: "Demand scan" } as never);
    for (const [k, value] of [["role", "Fractional CFO"], ["function", "Finance"], ["status", "Open role"]]) d.values[`${id}.${k}`] = { value, by: "scan", at: ago(1), status: "live" } as never;
    d.scan.roles[`week${j}`] = { engagementId: id, companyId, firstSeen: ago(1), lastSeen: ago(0), closedAt: null, url: `https://j.example/${j}`, source: "qa", postedAt: ago(1) } as never;
  }
});
/** One job under the limits, and what it did. */
async function job<R>(name: string, work: () => Promise<R>, did: (r: R) => boolean | Promise<boolean>) {
  Object.assign(worst, { change: 0, hold: 0, at: "" });
  const r = await measured(name, work);
  check(`${name}: did its work, no change over ${LIMIT} ms, nothing else over ${OTHER} ms`, (await did(r)) && worst.change <= LIMIT && worst.hold <= OTHER, { ...worst, did: await did(r) });
}
const web = await import("../lib/websites/store");
const { recordHeadcount } = await import("../lib/radar/signals");
const { purgeDue } = await import("../lib/account");
const { growTick } = await import("../lib/grow");
const ids = Array.from({ length: 20 }, (_, i) => `c_pf${i * 37}`);
await job("the leaders' order of reading", () => T.leadersTargets(), (r) => r.length > 1000);
await job("a process's first About texts", () => T.saveAbout(ids.map((companyId, i) => ({ companyId, s: "filled", text: `Made up company number ${i} makes property management software for small firms.`, hash: `h${i}`, host: `${companyId}.example` })) as never, null), (r) => r.length === 20 && r.every((x) => x === "filled"));
const bare = (await web.websiteTargets()).slice(0, 20) as { id?: string; companyId?: string }[];
await job(
  "websites found",
  () => web.saveWebsites([...bare, bare[0]].map((c, i) => ({ companyId: c.companyId ?? c.id, s: "found", domain: i === 2 ? "found1.example" : i === 3 ? "perfco5.example" : `found${i}.example`, confidence: "high", tried: 1, read: 1 })) as never, null),
  // The third names a site this batch just took, the fourth one on file, and the last is a company that has one now.
  (r) => (say(`  ${JSON.stringify(r)}`), new Set(r).size > 1 && r.filter((x) => x === r[0]).length === 18 && r[2] !== r[0] && r[3] !== r[0] && r[20] !== r[0]),
);
await job("the day's size bands", () => I.mutate((d, seed) => recordHeadcount(d, seed, ago(0)), { graph: true }), (r) => r >= 0);
await job("three closed accounts deleted", () => purgeDue(NOW), async (r) => r === 3 && Object.values((await T.loadState()).closures ?? {}).every((c) => !!(c as { purgedAt?: string }).purgedAt));
await job("300 invites waiting to go", () => growTick(NOW, "http://localhost"), (r) => r.sent > 100);
const { stretchReset, stretchStats } = await import("../lib/radar/steps");
stretchReset();
await job("the weekly email", () => T.sendDigests(ago(0), "http://localhost"), (r) => r > 20 && mails > r);
{
  // In one go with the first member's map it was that job's longest hold: 310 ms alone on a machine, 566 beside two suites (Dec 25, 2026).
  const w = stretchStats().world ?? { n: 0, runs: 0 };
  check("the weekly email: what every member's map is matched against is worked out in steps", w.n - w.runs >= 2, w);
}
mailServer.close();

rmSync(w.dir, { recursive: true, force: true });
say(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
