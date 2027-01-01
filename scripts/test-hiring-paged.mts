/**
 * Hiring now, 50 at a time from the server (lib/hiringNow.ts), against the list worked out from the member's whole table.
 *
 *   npx tsx scripts/test-hiring-paged.mts      exits 1 on any failure
 *
 * In process, on the made-up world (scripts/perf-world.mts: made-up companies, members and roles; HIRE_COMPANIES sets its
 * size, 2,400 by default). For members on Free, the trial and Pro, and for every sort, each function alone and two at once,
 * searches, and each quick filter alone and together:
 *   - the pages, put together, are the full list, in the same order (buildView's companies through today's pipeline:
 *     applyFilters on "hiring", one row per opening, the quick filter, the sort);
 *   - "Showing 50 of N": N is that list's length; the per-function numbers and "All" are exact;
 *   - Free: no locked company's name, website or logo, no locked role's title or posting, and no rate anywhere in the JSON;
 *     the trial and Pro: names and rates as the table has them;
 *   - the drawer (hiringCompany): a locked company described, never named, with counts but no names for its ways in and
 *     who decides; an open one named with its record for Draft outreach; an unknown id is undefined, no token is null;
 *   - the kept list: a second read builds nothing new, and the index is built once per part.
 */
import { rmSync } from "node:fs";
import { makeHiringWorld } from "./hiring-world.mts";

const W = makeHiringWorld({ companies: Number(process.env.HIRE_COMPANIES ?? 2400) });
const env = W.env("http://127.0.0.1:1");
Object.assign(process.env, env);
const T = await import("../lib/table");
const P = await import("../lib/paths");
const H = await import("../lib/hiringNow");
const M = await import("../app/post/model");
const L = await import("../app/post/hiring/hireList");
const { warmLayersOf } = await import("../lib/paths/layers");
const { foundFor } = await import("../lib/paths");

let failures = 0;
let passes = 0;
function check(ok: unknown, what: string, extra?: unknown) {
  if (ok) passes++;
  else {
    failures++;
    console.log(`FAIL ${what}`, extra === undefined ? "" : JSON.stringify(extra).slice(0, 400));
  }
}

type Ask = import("../app/post/hiring/hireList").HireAsk;
const asks: Ask[] = [];
for (const s of L.HIRE_SORTS) asks.push({ ...L.NO_ASK, sort: s.key });
for (const f of L.HIRE_FUNCTIONS) asks.push({ ...L.NO_ASK, fns: [f] });
asks.push({ ...L.NO_ASK, fns: ["Sales", "RevOps"], sort: "best" });
asks.push({ ...L.NO_ASK, q: "perfco 1" });
asks.push({ ...L.NO_ASK, q: "fintech", sort: "hq" });
asks.push({ ...L.NO_ASK, q: "zzzz-nothing" });
for (const c of L.HIRE_CHIPS) asks.push({ ...L.NO_ASK, chips: [c.key] });
asks.push({ ...L.NO_ASK, chips: ["fresh", "warm"], fns: ["Marketing"], sort: "revenue" });
asks.push({ ...L.NO_ASK, chips: ["rate"], sort: "employees" });
asks.push({ ...L.NO_ASK, fns: ["Sales", "Marketing", "Finance"], q: "labs", sort: "fn" });

const now = Date.now();
// Free, trial, Pro, Free, trial, Pro (perf-world.mts: ACTIVE[i] by i % 3).
const members = W.ACTIVE.slice(0, 6);
// Warm paths: each member's own made-up connections file (a third at companies on Merlin).
for (const m of members.slice(0, 4)) await P.importConnections(m.token, W.linkedIn(900, m.id));
const firstBuilds = H.hiringIndexBuilds();
for (const m of members) {
  const v = await T.buildView(m.token);
  const me = v.me!;
  const rows = M.rowsFor("engagements", M.deriveAll(v.companies));
  const R = (await T.memberRecs(m.token))!;
  const plan = R.free ? "Free" : R.named ? "trial" : "Pro";
  // The reference warm count: Warm Paths' people there (lib/paths/layers.ts), and 1 for a locked company the member's file reaches.
  const Ly = warmLayersOf(R.seed, R.s, R.member, now);
  const F = foundFor(R.seed, R.s, R.member, now);
  const warm = new Map<string, number>();
  for (const [id, x] of Ly.cos) warm.set(T.tableInternals.pubId(id), x.keys.length + x.links.length + x.sight.length);
  for (const id of F.lockedWays) if (!warm.has(T.tableInternals.pubId(id))) warm.set(T.tableInternals.pubId(id), 1);
  const warmOf = (pub: string) => warm.get(pub) ?? 0;
  const listOf = (a: Ask) => {
    const got = M.oneRolePerOpening(M.applyFilters(rows, L.filtersOf(a), "hiring", a.q, me, true).rows).filter((r) => a.chips.every((c) => L.chipTest(c, r, warmOf, now)));
    return L.sortRoles(got, a.sort, me);
  };
  let pagesRead = 0;
  for (const a of asks) {
    const ref = listOf(a);
    const keys: string[] = [];
    let from: number | null = 0;
    let first: Awaited<ReturnType<typeof H.hiringPage>> = null;
    let guard = 0;
    while (from !== null && guard++ < 400) {
      const p = await H.hiringPage(m.token, a, from, L.HIRE_PAGE, { nowMs: now });
      if (!p) break;
      pagesRead++;
      first ??= p;
      check(p.rows.length <= L.HIRE_PAGE, `${plan}: a page carries at most 50 rows`);
      keys.push(...p.rows.map((r) => r.key));
      from = p.next;
      if (from === null && p.rows.length === 0 && keys.length === 0) break;
    }
    const tag = `${plan} ${m.id} ${L.askKey(a)}`;
    check(first, `${tag}: answered`);
    if (!first) continue;
    check(JSON.stringify(keys) === JSON.stringify(ref.map((r) => r.e!.id)), `${tag}: the pages put together are the full list, in order`, { got: keys.slice(0, 5), want: ref.slice(0, 5).map((r) => r.e!.id), n: [keys.length, ref.length] });
    check(first.total === ref.length, `${tag}: "Showing 50 of N" is exact`, [first.total, ref.length]);
    check(first.all === listOf({ ...a, fns: [] }).length, `${tag}: "All" is exact`);
    if (a === asks[0] || a.q || a.chips.length) {
      for (const f of L.HIRE_FUNCTIONS) check(first.byFn[f] === listOf({ ...a, fns: [f] }).length, `${tag}: ${f}'s number is exact`, [first.byFn[f], listOf({ ...a, fns: [f] }).length]);
    }
  }
  check(pagesRead > asks.length, `${plan}: more than one page read`);
  if (members.indexOf(m) < 4) for (const c of L.HIRE_CHIPS) check(listOf({ ...L.NO_ASK, chips: [c.key] }).length > 0, `${plan}: the made-up world has rows for ${c.label}`);

  // What leaves for this member: every page of the plain ask.
  const all: import("../app/post/hiring/hireList").HireRow[] = [];
  for (let from: number | null = 0; from !== null; ) {
    const p = (await H.hiringPage(m.token, L.NO_ASK, from, L.HIRE_PAGE, { nowMs: now }))!;
    all.push(...p.rows);
    from = p.next;
  }
  const json = JSON.stringify(all);
  const locked = all.filter((r) => r.co.locked);
  if (plan === "Free") {
    check(locked.length > 0, "Free: locked companies are in the list");
    let leaked = 0;
    for (const r of locked) {
      if (r.co.name !== null || r.co.domain !== null || r.posting !== null) leaked++;
      if (!/^(A|An) .+ company$|^This company$/.test(r.co.said)) leaked++;
      if (!/^Fractional (.+ )?role$/.test(r.title)) leaked++;
    }
    check(leaked === 0, "Free: a locked row has no name, domain or posting, a described company and a function title", leaked);
    // The real names behind the locked rows (made-up "Perfco N Labs" and "perfcoN.example") are nowhere in the JSON.
    const lockedNums = locked.map((r) => {
      const internal = [...R.base.keys()].find((id) => T.tableInternals.pubId(id) === r.co.id);
      return internal ? internal.replace("c_pf", "") : null;
    }).filter((x): x is string => !!x);
    check(lockedNums.length === locked.length, "Free: every locked row's company found in the made-up world");
    const leakName = lockedNums.filter((n) => json.includes(`"Perfco ${n} Labs"`) || json.includes(`perfco${n}.example`));
    check(leakName.length === 0, "Free: no locked company's name or website anywhere in the JSON", leakName.slice(0, 3));
    check(!all.some((r) => r.rate.k === "value" && r.co.locked), "Free: no rate on a locked row");
    check(!/\$\d/.test(JSON.stringify(locked)), "Free: no dollar figure in any locked row");
  } else {
    check(locked.length === 0, `${plan}: nothing is locked by name`);
    check(all.every((r) => r.co.name && !/^(A|An) .+ company$/.test(r.co.said)), `${plan}: every company named`);
  }

  // The drawer.
  const pick = (locked[0] ?? all[0])!;
  const d = await H.hiringCompany(m.token, pick.co.id, { nowMs: now });
  check(d, `${plan}: the drawer answers for a listed company`);
  if (d) {
    check(d.id === pick.co.id && d.said === pick.co.said && d.locked === pick.co.locked, `${plan}: the drawer agrees with the row`);
    check(d.ways.n === pick.warm, `${plan}: the drawer's ways in count is the row's warm count`, [d.ways.n, pick.warm]);
    check(d.roles.some((r) => r.key === pick.key), `${plan}: the drawer lists the row's role`);
    check(!/linkedin/i.test(JSON.stringify({ ...d, rec: null })), `${plan}: the drawer never names LinkedIn`);
    if (d.locked) {
      check(d.name === null && d.domain === null && d.rec === null && d.ways.rows.length === 0 && d.decides.rows.length === 0, "Free: a locked drawer has no name, no record and no names for its ways in or who decides");
      const n = [...R.base.keys()].find((id) => T.tableInternals.pubId(id) === d.id)?.replace("c_pf", "");
      check(n && !JSON.stringify(d).includes(`Perfco ${n} Labs`), "Free: the locked drawer's JSON never names the company");
    } else {
      check(d.name && d.rec && d.rec.id === d.id, `${plan}: an open drawer is named and carries its record for Draft outreach`);
    }
  }
  check((await H.hiringCompany(m.token, "nope-not-a-company")) === undefined, `${plan}: an unknown company is undefined`);
}
check((await H.hiringPage(null, L.NO_ASK)) === null, "no token: null");
check((await H.hiringPage("tok-nobody", L.NO_ASK)) === null, "a token that is nobody's: null");
check((await H.hiringCompany(null, "x")) === null, "the drawer with no token: null");
check(H.hiringIndexBuilds() - firstBuilds <= 4, "the index is built once per shared part", H.hiringIndexBuilds() - firstBuilds);
{
  // HIRE_ROWS_MAX: one read carries at most that many rows, and reading on from there gives the rest.
  const m = members[2];
  const big = (await H.hiringPage(m.token, L.NO_ASK, 0, 5000, { nowMs: now }))!;
  check(big.rows.length === Math.min(H.HIRE_ROWS_MAX, big.total), "one read carries at most HIRE_ROWS_MAX rows", [big.rows.length, big.total]);
  if (big.total > H.HIRE_ROWS_MAX) check(big.next === H.HIRE_ROWS_MAX, "and says where the next read starts", big.next);
  const none = (await H.hiringPage(m.token, L.NO_ASK, 0, 0, { nowMs: now }))!;
  check(none.rows.length === 0 && none.total === big.total, "n=0 answers the counts with no rows");
}

// After writes: another member follows companies and a trial member opens one. The parts are built again, the index
// derives again only the companies a write changed, and every list is still exactly the one from the whole table.
{
  const writer = W.members[200];
  const pubs = (await H.hiringPage(writer.token, L.NO_ASK, 0, 10, { nowMs: now }))!.rows.map((r) => r.co.id);
  const before = H.hiringIndexDerives();
  for (const id of pubs.slice(0, 3)) await T.perform(writer.token, { type: "follow", companyId: id, on: true } as never);
  for (const m of members) {
    const v = await T.buildView(m.token);
    const rows = M.rowsFor("engagements", M.deriveAll(v.companies));
    for (const a of [L.NO_ASK, { ...L.NO_ASK, fns: ["Sales", "Finance"] }, { ...L.NO_ASK, q: "labs", sort: "best" as const }]) {
      const ref = L.sortRoles(M.oneRolePerOpening(M.applyFilters(rows, L.filtersOf(a), "hiring", a.q, v.me!, true).rows), a.sort, v.me!);
      const got = await H.hiringRowsForTest(m.token, a, now);
      check(JSON.stringify(got?.map((r) => r.e!.id)) === JSON.stringify(ref.map((r) => r.e!.id)), `after writes ${m.id} ${L.askKey(a)}: still the full list, in order`, [got?.length, ref.length]);
    }
  }
  const again = H.hiringIndexDerives() - before;
  check(again < 60, "after a write the index derives only the companies it changed, never every company again", again);
}

// The page cache: the same ask again is the same rows, without a new build.
{
  const m = members[2];
  const t0 = performance.now();
  const a = await H.hiringPage(m.token, L.NO_ASK, 0);
  const t1 = performance.now();
  const b = await H.hiringPage(m.token, L.NO_ASK, 0);
  const t2 = performance.now();
  check(JSON.stringify(a) === JSON.stringify(b), "a second read is the same page");
  check(t2 - t1 <= Math.max(25, t1 - t0), "a second read is from the kept list", [t1 - t0, t2 - t1]);
}

rmSync(W.dir, { recursive: true, force: true });
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
