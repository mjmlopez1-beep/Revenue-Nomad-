/**
 * A company with nothing on file costs nothing (owner order, Dec 25, 2026; lib/emptyRow.ts). In process, on a made-up seed
 * and state in a temporary data dir, billing live with made-up Stripe settings; fetch is replaced, so nothing leaves the
 * machine.
 *
 *   npx tsx scripts/test-empty-rows.mts      exits 1 on any failure
 *
 * Covered:
 *  - what counts as something on file: each fact a company can hold, a seat, a role, a person, a raise, a leader, a team
 *    page read, what a member said. A name, a website, a LinkedIn page, a logo and an investor's list are nothing
 *  - the mark on the lists and the price of an unlock are one rule, for every company there is
 *  - Free, the trial (also with its opens of the day used) and Pro: an empty one opens for 0 credits and takes no free
 *    company, no trial open and none of the day's unlocks; what is opened is the member's for good
 *  - 40 a member a UTC day on any plan, in one call or many, in the app or the connector: the 41st is refused and writes nothing
 *  - many at once: they count as 0 in the quote and in the run, whatever else is asked for with them
 *  - the first fact gives it its price again, for whoever has not opened it; a page left open never charges for "free"
 *  - the connector and the member's credit list say the same
 *  - no list leads with them, by any order
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { oneDay } from "./oneDay.mjs";

await oneDay(2); // one free company a day, 40 on the trial
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-emptyrows-"));
const BASE = "https://post.example.com";
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const today = new Date(NOW).toISOString().slice(0, 10);

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${(JSON.stringify(detail) ?? "undefined").slice(0, 900)}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

const FREE = "tok-empty-vera-01";
const FREE2 = "tok-empty-fran-01";
const POOR = "tok-empty-paul-01";
const TRIAL = "tok-empty-marc-01";
const FULL = "tok-empty-full-01";
const PRO = "tok-empty-rene-01";
const UNDO = "tok-empty-una-001";
const UNDO2 = "tok-empty-ugo-001";

async function main() {
  const { COMPANY_FACTS, COMPANY_PRICE, TRIAL_OPENS_DAILY, TRIAL_OPENS_USED, EMPTY_OPENS_DAILY, EMPTY_OPENS_USED, HIDDEN_COMPANY } = await import("../lib/tableFields");
  const PW = await import("../lib/priceWords");

  /* ---------- the made-up world ---------- */
  const who = (k: string, name: string) => ({ name, website: `${k}.example`, linkedin: `linkedin.com/company/${k}` });
  /** Companies with nothing on file but who they are: enough to open one after the other. */
  const BARE = 170;
  const bare = (k: number) => `c_bare${k}x001`;
  const something: Record<string, string> = {};
  const companies: { id: string; fields: Record<string, string> }[] = [];
  for (let k = 0; k < BARE; k++) companies.push({ id: bare(k), fields: who(`bare${k}`, `Alderbrook Kiln ${k}`) });
  const add = (id: string, name: string, fields: Record<string, string> = {}, what?: string) => {
    companies.push({ id, fields: { ...who(id.slice(2), name), ...fields } });
    if (what) something[id] = what;
  };
  for (const [n, f] of COMPANY_FACTS.entries()) add(`c_fact_${f}`, `Birchwell Works ${n}`, { [f]: f === "employees" ? "51–200" : f === "revenue" ? "$5M–$20M" : "SaaS" }, `a fact: ${f}`);
  add("c_seat00001", "Coppervale Health", {}, "a past seat");
  add("c_role00001", "Dunmere Freight", {}, "an open role");
  add("c_person001", "Harborline Data", {}, "a person");
  add("c_raise0001", "Juniper Field", {}, "a raise");
  add("c_leader001", "Kestrel Bio", {}, "who leads a function");
  add("c_ceo000001", "Larkfield Energy", {}, "who runs it");
  add("c_team00001", "Millbrook AI", {}, "a team page read");
  add("c_career001", "Norwood Dental", {}, "a role in its career feed");
  add("c_said00001", "Pinecrest Labs", {}, "a leader a member named");
  add("c_need00001", "Pinecrest Kilns", {}, "a need a member heard");
  // Nothing on file, though Merlin has looked, or an investor lists it, or a fact there was taken off.
  add("c_tried0001", "Alderbrook Tried");
  add("c_talent001", "Alderbrook Talent");
  add("c_listed001", "Alderbrook Listed");
  add("c_gone00001", "Alderbrook Gone", { industry: "SaaS" });
  // Its own site says a fact, kept while RN_SITE_FACTS was on. The switch is off here, so nothing of it shows.
  add("c_site00001", "Alderbrook Site");
  // Fewer facts than any of the others: only a website.
  companies.push({ id: "c_name00001", fields: { name: "Alderbrook Name" } });
  const empties = new Set([...Array.from({ length: BARE }, (_, k) => bare(k)), "c_tried0001", "c_talent001", "c_listed001", "c_gone00001", "c_site00001", "c_name00001", "c_port00001"]);

  const member = (id: string, name: string, token: string) => ({ id, name, email: `${id}@example.com`, title: "Fractional CMO", token });
  const seed = {
    builtAt: ago(60),
    members: [member("m_vera", "Vera Tran", FREE), member("m_fran", "Fran Freeplan", FREE2), member("m_paul", "Paul Poorly", POOR), member("m_marc", "Marcus Bell", TRIAL), member("m_full", "Fay Fullday", FULL), member("m_rene", "Renee Oduya", PRO), member("m_una", "Una Backstep", UNDO), member("m_ugo", "Ugo Backstep", UNDO2)],
    companies,
    engagements: [
      { id: "e_seat00001", companyId: "c_seat00001", verified: false, fields: { source: "Member success story", operator: "Quinn Past", role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2026-02", status: "Ended", end: "2026-06" } },
      { id: "e_role00001", companyId: "c_role00001", verified: false, fields: { source: "Job board", role: "Fractional CMO", function: "Marketing", type: "Fractional", status: "Open role", start: today.slice(0, 7) } },
    ],
    contacts: [{ id: "p_person001", companyId: "c_person001", fields: { name: "Hana Harbor", title: "CEO" } }],
  };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  const lead = { level: "chief", kind: "full-time", how: "team page", url: "https://kestrel.example/team", seenAt: ago(5) };
  const isFree = { trialStartedAt: ago(30), trialEndsAt: ago(16) };
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      companies: [{ id: "c_port00001", name: "Alderbrook Port", by: "portfolio", at: ago(12) }],
      ledger: [{ memberId: "m_paul", delta: -100, reason: "unlock", ref: "c_old.identity", at: ago(9) }],
      values: { "c_gone00001.industry": { value: "SaaS", by: "seed", at: ago(3), status: "removed" } },
      unlocks: {},
      seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(1)])),
      profiles: Object.fromEntries(seed.members.map((m) => [m.id, { function: "Marketing", onboarded: true }])),
      // Everything the trial opens in a day is used.
      planOpens: { m_full: Object.fromEntries(Array.from({ length: TRIAL_OPENS_DAILY }, (_, k) => [`c_old${k}`, new Date(NOW).toISOString()])) },
      leaders: {
        c_leader001: { status: "found", ok: true, v: 9, checkedAt: ago(5), functions: { Sales: lead } },
        c_ceo000001: { status: "found", ok: true, v: 9, checkedAt: ago(5), functions: {}, top: { ...lead, name: "Lena Lark", title: "CEO", rank: 0 } },
        c_team00001: { status: "none", ok: true, v: 9, team: true, teamAt: ago(5), checkedAt: ago(5), functions: {} },
        c_tried0001: { status: "failed", ok: false, v: 9, checkedAt: ago(5), functions: {} },
      },
      careerRoles: {
        c_career001: { at: ago(2), roles: [{ t: "Head of Marketing", u: "https://jobs.norwood.example/1", s: today, f: "Marketing", l: 1 }] },
        c_talent001: { at: ago(2), roles: [{ t: "Join our talent community", u: "https://jobs.talent.example/1", s: today, f: null }] },
      },
      leaderReports: { c_said00001: { Sales: [{ by: "m_rene", role: "CRO", at: ago(4) }] } },
      siteFacts: { c_site00001: { founded: { year: 2011, page: "https://site00001.example/about", at: ago(4) } } },
      needReports: { c_need00001: { Finance: [{ by: "m_rene", at: ago(4) }] } },
      funding: { lastRunAt: null, lastRunDay: null, days: {}, events: [], raises: [{ companyId: "c_raise0001", fileNum: "021-000001", accessions: ["0001"], filed: ago(20).slice(0, 10), lastFiled: ago(20).slice(0, 10), firstSale: null, sold: 5_000_000, offered: 5_000_000, band: "$5M–$10M", round: null, industry: null, rule: "name", at: ago(19), source: "daily" }], last: null, totals: { filings: 0, read: 0, matched: 0, unmatched: {} } },
      investors: {
        firms: {
          inv_1x00001: {
            id: "inv_1x00001", name: "Coppervale Capital", website: "coppervalecapital.example", by: "seed", at: ago(30), lastRead: { at: ago(1), ok: true, v: 2 },
            companies: ["c_listed001", "c_port00001"].map((companyId) => ({ companyId, name: "Alderbrook Listed", firstSeen: ago(12), source: { kind: "portfolio", url: "https://coppervalecapital.example/companies" } })),
          },
        },
      },
      billing: {
        members: {
          m_vera: isFree, m_fran: isFree, m_paul: isFree, m_una: isFree, m_ugo: isFree,
          m_marc: { trialStartedAt: ago(3), trialEndsAt: ago(-11) }, m_full: { trialStartedAt: ago(3), trialEndsAt: ago(-11) },
          m_rene: { proUntil: new Date(NOW + 20 * DAY).toISOString(), interval: "month", paidSince: ago(40), subscriptionId: "sub_rene" },
        },
        events: [], payments: [], ended: [],
      },
    }),
  );
  Object.assign(process.env, {
    RN_DATA_DIR: dir,
    RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
    RN_STARTER_CREDITS: "25",
    RN_PUBLIC_URL: BASE,
    RN_ID_SECRET: "empty-rows-test-id-secret",
    RN_LOGO_LOOKUP: "off",
    RN_SCAN_TEST: "1",
    RN_DIGEST: "0",
    RN_BILLING: "1",
    STRIPE_SECRET_KEY: "sk_test_emptyrows",
    STRIPE_WEBHOOK_SECRET: "whsec_test_emptyrows",
    STRIPE_PRICE_MONTH: "price_month_emptyrows",
    STRIPE_PRICE_YEAR: "price_year_emptyrows",
  });
  for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RESEND_API_KEY", "RN_EMAIL_FROM", "RN_ADMIN_EMAILS", "RN_NAMES_ASIDE", "RN_SITE_FACTS", "RN_FREE_COMPANY"]) delete process.env[k];
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

  const T = await import("../lib/table");
  const Q = await import("../lib/unlockQuote");
  const tools = await import("../lib/mcp/tools");
  const { forgetView } = await import("../lib/mcp/view");
  const pub = T.tableInternals.pubId;
  const idOf = new Map([...companies.map((c) => c.id), "c_port00001"].map((id) => [pub(id), id]));
  const view = (token: string) => T.buildView(token);
  type V = Awaited<ReturnType<typeof view>>;
  const coOf = (v: V, id: string) => v.companies.find((c) => c.id === pub(id))!;
  const act = async (token: string, a: object, opts: object = {}) => {
    try {
      return { ok: true as const, r: await T.perform(token, a as Parameters<typeof T.perform>[1], BASE, opts as never) };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  };
  type Got = Awaited<ReturnType<typeof act>>;
  const said = (x: Got) => (x.ok ? x.r.message : `refused: ${x.error}`);
  const unlock = (id: string, more: object = {}) => ({ type: "unlock", entity: "company", id: pub(id), field: "identity", ...more });
  const items = (...ids: string[]) => ids.map((id) => ({ entity: "company", id: pub(id), field: "identity" }));
  const lines = async (memberId: string) => (await T.loadState()).ledger.filter((l) => l.memberId === memberId && l.reason === "unlock" && !String(l.ref).startsWith("c_old"));
  /** What the day still opens for a member, and their credits: an empty company moves none of it. */
  const room = (v: V) => ({ credits: v.me!.credits, unlocks: v.me!.unlocksLeft, free: v.me!.freeCompany, trial: v.me!.proOpens?.left ?? null });

  /* ---------- 1. what is nothing ---------- */
  console.log("\n1. What counts as something on file");
  const v0 = await view(FREE);
  const names = (v: V) => new Set(v.companies.filter((c) => c.empty).map((c) => idOf.get(c.id)!));
  const marked = names(v0);
  check("Vera is on Free with billing live, and every company is locked", v0.me?.plan?.name === "free" && v0.companies.every((c) => c.hidden), v0.me?.plan);
  eq("each made-up company is on the list", [...Object.keys(something), ...empties].filter((id) => !coOf(v0, id)), []);
  eq(`each of ${Object.keys(something).length} kinds of thing on file keeps a company from reading empty (${COMPANY_FACTS.length} facts, seats, roles, people, raises, leaders, team pages, what members said)`, [...marked].filter((id) => something[id]), []);
  eq("a name, a website, a LinkedIn page and a logo are nothing, and nor are an investor's list, a site that gave nothing, a talent pool or a fact taken off", [...empties].filter((id) => !marked.has(id)), []);
  eq("  and nothing else reads so", marked.size, empties.size);
  const vt = await view(TRIAL);
  eq("the trial's list marks the same ones", [...names(vt)].sort(), [...marked].sort());
  const vp = await view(PRO);
  // A fact its own site gives is a fact, while that part is on (lib/facts/types.ts partOn).
  {
    const { noFacts } = await import("../lib/emptyRow");
    const at = { page: "https://a.example", at: ago(2) };
    const kinds = { place: { ...at, city: "Denver" }, size: { ...at, n: 40 }, founded: { ...at, year: 2011 }, raise: { ...at, usd: 5e6 } };
    const nothing = (facts: object) => noFacts({ siteFacts: { c_x: facts } } as never, "c_x", () => false, NOW);
    const read = (on: string | null) => {
      if (on === null) delete process.env.RN_SITE_FACTS;
      else process.env.RN_SITE_FACTS = on;
      return Object.entries(kinds).filter(([k, f]) => !nothing({ [k]: f })).map(([k]) => k);
    };
    eq("a fact from its own site counts while its part is on, and never with the switch off", [read("1"), read("place"), read("size"), read(null)], [["place", "size", "founded", "raise"], ["place"], ["size", "founded", "raise"], []]);
    const costs = async (on: boolean) => {
      if (on) process.env.RN_SITE_FACTS = "1";
      else delete process.env.RN_SITE_FACTS;
      const r = await act(FREE, unlock("c_site00001"), { dryRun: true });
      return r.ok ? (r.r as { spent?: number }).spent ?? 0 : r.error;
    };
    eq("  so such a company has its price then, and opens for 0 as before with it off", [await costs(true), await costs(false)], [COMPANY_PRICE, 0]);
    process.env.RN_SITE_FACTS = "1";
    eq("  a read that gave nothing is nothing", nothing({ seen: ["https://a.example"] }), true);
    delete process.env.RN_SITE_FACTS;
  }
  check("on Pro nothing is locked, so nothing is marked", vp.companies.every((c) => !c.hidden && !c.empty));

  /* ---------- 2. the mark is the price ---------- */
  console.log("\n2. The mark on the list is what an unlock costs");
  const off: unknown[] = [];
  for (const id of [...Object.keys(something), bare(0), "c_tried0001", "c_talent001", "c_listed001", "c_gone00001", "c_name00001", "c_port00001"]) {
    const d = await act(FREE, unlock(id), { dryRun: true });
    const cost = d.ok ? d.r.spent ?? 0 : -1;
    if (cost !== (marked.has(id) ? 0 : COMPANY_PRICE)) off.push([id, cost, said(d)]);
  }
  eq(`every company marked empty costs 0, every other one ${COMPANY_PRICE} credits`, off, []);

  /* ---------- 3. one at a time ---------- */
  console.log("\n3. Free, the trial and Pro each open one");
  const opened = async (label: string, token: string, memberId: string, id: string) => {
    const before = await view(token);
    const r = await act(token, unlock(id, { free: true }));
    const after = await view(token);
    const c = coOf(after, id);
    check(`${label}: it opens for 0 credits, and says so`, r.ok && /^Opened Alderbrook Kiln \d+\. Nothing is on file there yet, so no credit was spent\.$/.test(r.r.message), said(r));
    eq(`${label}: no credit, no free company, no trial open and none of the day's unlocks are used`, room(after), room(before));
    check(`${label}: its name, website and LinkedIn page show`, !c.hidden && !c.empty && /^Alderbrook Kiln/.test(c.name) && c.cells.website?.s === "value" && c.cells.linkedin?.s === "value", { hidden: c.hidden, cells: c.cells });
    const l = (await lines(memberId)).filter((x) => x.ref === `${id}.identity`);
    eq(`${label}: one line in the credit list, of 0`, l.map((x) => [x.delta, x.why]), [[0, "empty"]]);
    const s = await T.loadState();
    check(`${label}: it is the member's for good, not a trial open`, (s.unlocks[`${id}.identity`] ?? []).includes(memberId) && !s.planOpens?.[memberId]?.[id]);
    return after;
  };
  await opened("Free", FREE, "m_vera", bare(1));
  await opened("the trial", TRIAL, "m_marc", bare(1));
  const capped = await act(FULL, unlock("c_seat00001"));
  check(`the trial, today's ${TRIAL_OPENS_DAILY} opens used: a company with something on it waits for tomorrow`, !capped.ok && capped.error === TRIAL_OPENS_USED, said(capped));
  await opened("the trial with today's opens used", FULL, "m_full", bare(1));
  const paul = (await view(POOR)).me!;
  check("Free without a credit: Paul has none", paul.credits <= 0, paul.credits);
  await opened("Free without a credit", POOR, "m_paul", bare(1));
  const pro0 = room(vp);
  const proTry = await act(PRO, unlock(bare(1), { free: true }));
  check("Pro: it is open already, nothing to unlock and nothing spent", !proTry.ok && /no credit was spent/.test(proTry.error), said(proTry));
  eq("Pro: nothing is used", room(await view(PRO)), pro0);
  const again = await act(FREE, unlock(bare(1), { free: true }));
  check("a second tap opens nothing more and spends nothing", !again.ok && /no credit was spent/.test(again.error) && (await lines("m_vera")).length === 1, said(again));

  /* ---------- 4. billing off: the free pilot ---------- */
  console.log("\n4. With billing off, the free company of the day stays");
  delete process.env.RN_BILLING;
  const pilot = await view(FREE2);
  check("the free pilot has a free company today", pilot.me!.freeCompany === true, room(pilot));
  await opened("the free pilot", FREE2, "m_fran", bare(2));
  process.env.RN_BILLING = "1";

  /* ---------- 5. many at once ---------- */
  console.log("\n5. Many at once");
  const b0 = room(await view(FREE));
  const mix = items(bare(3), "c_seat00001", bare(4), "c_person001", bare(5));
  const q1 = await Q.quoteUnlock(FREE, mix);
  eq("3 empty ones beside 2 others: the quote counts them as 0", [q1!.cost, q1!.fits, q1!.stop], [2 * COMPANY_PRICE, 5, null]);
  const run1 = await act(FREE, { type: "unlockMany", items: mix });
  const b1 = room(await view(FREE));
  eq("  the run spends that", [b0.credits - b1.credits, b0.unlocks - b1.unlocks], [2 * COMPANY_PRICE, 2 * COMPANY_PRICE]);
  check("  and says which opened for nothing", run1.ok && /3 more companies opened free\. Nothing is on file there yet\./.test(run1.r.message), said(run1));
  const allBare = await act(FREE, { type: "unlockMany", items: items(bare(6), bare(7)) });
  check("only empty ones: nothing is spent", allBare.ok && allBare.r.message === "Opened 2 companies. Nothing is on file there yet, so no credits were spent.", said(allBare));
  const whole = [bare(8), bare(9)].flatMap((id) => ["identity", "website", "linkedin"].map((field) => ({ entity: "company", id: pub(id), field })));
  const q2 = await Q.quoteUnlock(FREE, whole);
  eq("asked for with their website and LinkedIn page: still 0", [q2!.cost, q2!.stop], [0, null]);
  const run2 = await act(FREE, { type: "unlockMany", items: whole });
  eq("  and run so", [run2.ok, room(await view(FREE))], [true, b1]);
  // 40 a member a day (UTC), and no more.
  const lots = Array.from({ length: 130 }, (_, k) => bare(20 + k));
  const wrote = async (id: string) => { const s = await T.loadState(); return JSON.stringify([s.ledger.length, Object.entries(s.unlocks).filter(([, who]) => who.includes(id)).length]); };
  const emptyLines = async (id: string) => (await lines(id)).filter((l) => l.why === "empty").length;
  eq("the limit is the trial's: 40 a day, in the words the order gives", [EMPTY_OPENS_DAILY, EMPTY_OPENS_USED], [40, "You opened 40 today. More open tomorrow."]);
  for (const [label, token, id] of [["the trial with today's opens used", FULL, "m_full"], ["Free without a credit", POOR, "m_paul"]] as const) {
    const before = room(await view(token));
    const had = await emptyLines(id);
    const left = 40 - had;
    const was = await wrote(id);
    const over = await act(token, { type: "unlockMany", items: items(...lots.slice(0, left + 1)) });
    check(`${label}: one call for one more than today's 40 is refused whole, and says how many are left`, had === 1 && !over.ok && over.error === `You can open ${left} more companies with nothing on file today (40 a day). More open tomorrow.`, said(over));
    eq("  nothing opened, nothing written", await wrote(id), was);
    const q = await Q.quoteUnlock(token, items(...lots));
    eq("  130 asked for: the quote offers the ones that fit, at 0", [q!.cost, q!.fits, q!.stop], [0, left, over.ok ? "" : over.error]);
    const most = await act(token, { type: "unlockMany", items: items(...lots.slice(0, left - 1)) });
    // Two taps at once on the last one: one opens.
    const two = await Promise.all([act(token, unlock(lots[60], { free: true })), act(token, unlock(lots[61], { free: true }))]);
    eq("  two taps at once on the last one open one", [most.ok, two.filter((r) => r.ok).length, await emptyLines(id)], [true, 1, 40]);
    const full = await wrote(id);
    for (const [how, a] of [["alone", unlock(lots[70], { free: true })], ["from an older page", unlock(lots[70])], ["in a list", { type: "unlockMany", items: items(lots[70]) }], ["with 40 more", { type: "unlockMany", items: items(...lots.slice(70, 111)) }]] as const) {
      const r = await act(token, a);
      check(`  the 41st, ${how}: refused, nothing written`, !r.ok && r.error === EMPTY_OPENS_USED && (await wrote(id)) === full, said(r));
    }
    const ctx = { member: (await T.memberForToken(token))!, origin: BASE };
    for (const confirm of [false, true]) {
      forgetView(id);
      const r = await tools.unlock(ctx, { entity: "company", id: pub(lots[70]), field: "identity", confirm }).then(() => "opened", (e: Error) => e.message);
      eq(`  the 41st through the connector${confirm ? ", confirmed" : ", asked for the price"}: the same words, nothing written`, [r, (await wrote(id)) === full], [EMPTY_OPENS_USED, true]);
    }
    const after = await view(token);
    eq("  the 40 stay open, and no credit, open or unlock is used", [lots.filter((x) => !coOf(after, x).hidden).length, coOf(after, bare(1)).hidden ?? false, room(after)], [39, false, before]);
    // The day after: yesterday's no longer count.
    await T.tableInternals.mutate((s) => void (s.ledger = s.ledger.map((l) => (l.memberId === id && l.why === "empty" ? { ...l, at: ago(1) } : l))));
    const next = await act(token, unlock(lots[70], { free: true }));
    eq("  the next day it opens again, and yesterday's stay open", [next.ok, lots.filter((x) => !coOf(after, x).hidden).length, !coOf(await view(token), lots[0]).hidden], [true, 39, true]);
  }
  // One priced company and 39 empty ones in one go, then Undo: the priced one locks again, the 39 stay open and stay counted.
  for (const [label, token, id, byId] of [["Undo", UNDO, "m_una", true], ["Undo from an older page, by its time alone", UNDO2, "m_ugo", false]] as const) {
    const start = room(await view(token));
    const r = await act(token, { type: "unlockMany", items: items("c_seat00001", ...lots.slice(0, 39)) });
    const got = r.ok ? r.r : null;
    const paid = room(await view(token));
    const back = await act(token, { type: "undoUnlock", at: got?.undo, ...(byId ? { undoId: got?.undoId } : {}) });
    const v = await view(token);
    eq(`${label}: the 3 credits are back and the priced company is locked`, [r.ok, start.credits - paid.credits, back.ok, room(v), coOf(v, "c_seat00001").hidden], [true, COMPANY_PRICE, true, start, true]);
    eq("  the 39 empty ones stay open, and stay counted for the day", [lots.filter((x) => !coOf(v, x).hidden).length, await emptyLines(id)], [39, 39]);
    const fortieth = await act(token, unlock(lots[50], { free: true }));
    const more = await act(token, unlock(lots[51], { free: true }));
    check("  the next one is the 40th and opens, the one after is refused", fortieth.ok && !more.ok && more.error === EMPTY_OPENS_USED && (await emptyLines(id)) === 40, [said(fortieth), said(more)]);
  }
  const overTrial = await Q.quoteUnlock(FULL, items("c_seat00001", bare(10)));
  check("the trial with today's opens used: a company with something on it still stops a run, in the same words as before", overTrial!.fits === 0 && overTrial!.stop === TRIAL_OPENS_USED, overTrial);

  /* ---------- 6. the first fact ---------- */
  console.log("\n6. The first fact gives it a price again");
  const late = bare(11);
  await act(FREE, unlock(late, { free: true }));
  const stalePage = coOf(await view(FREE2), late);
  check("two members see it as empty; one opens it", stalePage.empty === true && !coOf(await view(FREE), late).hidden);
  const fill = await act(PRO, { type: "fill", entity: "company", id: pub(late), field: "industry", value: "SaaS" });
  check("a third adds a fact there", fill.ok, said(fill));
  const now1 = coOf(await view(FREE2), late);
  check("  whoever has not opened it sees it locked, with its fact and no longer empty", now1.hidden === true && !now1.empty && now1.cells.industry?.s === "value", now1);
  const f0 = room(await view(FREE2));
  const stale = await act(FREE2, unlock(late, { free: true }));
  check("  a page that still says free is refused in plain words, never charged", !stale.ok && stale.error === PW.EMPTY_NO_MORE && /3 credits now\. Nothing was spent\.$/.test(PW.EMPTY_NO_MORE), said(stale));
  eq("  so nothing is spent", room(await view(FREE2)), f0);
  const paid = await act(FREE2, unlock(late));
  eq("  the next tap, at its price, costs 3 credits", [paid.ok, f0.credits - room(await view(FREE2)).credits], [true, COMPANY_PRICE]);
  const kept = coOf(await view(FREE), late);
  check("  who opened it while it was empty keeps it, the new fact included, at no charge", !kept.hidden && kept.cells.industry?.s === "value" && (await lines("m_vera")).filter((l) => l.ref === `${late}.identity`).length === 1, kept.cells.industry);

  /* ---------- 7. the connector ---------- */
  console.log("\n7. The connector");
  const ctx = { member: (await T.memberForToken(FREE2))!, origin: BASE };
  forgetView(ctx.member.id);
  const got = (await tools.getCompany(ctx, { company: pub(bare(12)) })) as Record<string, unknown>;
  const text = JSON.stringify(got);
  check("an empty one reads nothing_on_file, 0 credits, and never its name", /"nothing_on_file":true/.test(text) && text.includes(PW.NOTHING_HERE) && /0 credits/.test(text) && !/Alderbrook Kiln/.test(text) && !/3 credits/.test(text), text);
  const other = JSON.stringify(await tools.getCompany(ctx, { company: pub("c_role00001") }));
  check("one with something on it reads as before", !/nothing_on_file/.test(other) && /3 credits/.test(other), other);
  const cBefore = room(await view(FREE2));
  const ask = (await tools.unlock(ctx, { entity: "company", id: pub(bare(12)), field: "identity" })) as { would_spend: number; would_open: string; message: string };
  check("asked what it costs: nothing, as nothing is on file there", ask.would_spend === 0 && ask.would_open === "the company: its name, website, logo and LinkedIn" && ask.message === `This costs nothing. ${PW.NOTHING_THERE}. Nothing was spent.`, ask);
  const yes = (await tools.unlock(ctx, { entity: "company", id: pub(bare(12)), field: "identity", confirm: true })) as { confirmed: boolean; message: string };
  check("opened: the same words as in the app", yes.confirmed && /Nothing is on file there yet, so no credit was spent\./.test(yes.message), yes);
  eq("  and nothing is used", room(await view(FREE2)), cBefore);
  forgetView(ctx.member.id);
  const found = (await tools.searchCompanies(ctx, { limit: 25 } as never)) as { companies?: { nothing_on_file?: boolean }[] };
  const list = found.companies ?? [];
  const lastFull = list.map((c) => !!c.nothing_on_file).lastIndexOf(false);
  const firstEmpty = list.findIndex((c) => c.nothing_on_file);
  check("a search never puts one before a company with something on file", list.length > 0 && (firstEmpty < 0 || firstEmpty > lastFull), { n: list.length, firstEmpty, lastFull });

  /* ---------- 8. the credit list ---------- */
  console.log("\n8. The member's credit list");
  const { ledgerLine } = await import("../app/post/ledger");
  await T.tableInternals.mutate((s) => {
    s.ledger.push({ memberId: "m_vera", delta: 3, reason: "refund", ref: `${bare(1)}.identity`, at: new Date().toISOString(), why: "empty" });
  });
  const hist = (await T.buildView(FREE)).ledger ?? [];
  const openLine = hist.find((l) => l.reason === PW.EMPTY_LINE);
  const backLine = hist.find((l) => l.reason === PW.EMPTY_REFUND);
  check("an open of nothing: 0, with its company", !!openLine && openLine.delta === 0 && ledgerLine(openLine, 25).text.startsWith("Opened free, nothing was on file"), openLine);
  check("credits given back: the plain line the owner asked for", !!backLine && backLine.delta === 3 && ledgerLine(backLine, 25).text === "Given back: nothing was on file", backLine && ledgerLine(backLine, 25));

  /* ---------- 9. the pages' words ---------- */
  console.log("\n9. What the pages say");
  const D = await import("../app/post/display");
  const { planPrice, companyOpensNow } = await import("../app/post/price");
  const { quoteWords } = await import("../app/post/workbench/quote");
  const { topOf } = await import("../app/post/ui3/company/pageModel");
  const UM = await import("../app/post/ui3/model");
  const PM = await import("../app/post/model");
  check("the words are the ones the order gives", PW.NOTHING_HERE === "Nothing is on file here yet." && PW.OPEN_EMPTY === "Open it free");
  const views = { Free: await view(FREE2), "the trial": await view(TRIAL), "the trial with today's opens used": await view(FULL), "Free without a credit": await view(POOR) };
  for (const [label, v] of Object.entries(views)) {
    const me = v.me!;
    const c = v.companies.find((x) => x.empty)!;
    const i = PM.deriveAll([c])[0];
    const p = planPrice(me, "company", { empty: true });
    check(`${label}: "Open it free", now, and no other price or limit`, p.credits === 0 && p.free && !p.capped && p.tag === PW.OPEN_EMPTY && companyOpensNow(me, c) && D.freeCompanyNow(me, c) && !D.companyLater(me, c) && !D.proOpensUsed(me, c) && D.unlockFreeWords(me, c) === PW.OPEN_EMPTY, p);
    check(`${label}: its row and its page say "${PW.NOTHING_HERE}"`, UM.coLine(i) === PW.NOTHING_HERE && i.teaser === PW.NOTHING_HERE, [UM.coLine(i), i.teaser]);
  }
  const full = views["the trial with today's opens used"].me!;
  check("one with something on it reads as before at the trial's cap", planPrice(full, "company").capped && D.proOpensUsed(full) && !companyOpensNow(full));
  const t1 = topOf({ name: null, locked: true, empty: true, record: { status: null, wayIn: null, nextStep: null } as never, deal: null, daysSince: () => 0 });
  const t2 = topOf({ name: "Alderbrook Kiln", locked: true, empty: true, record: { status: null, wayIn: null, nextStep: null } as never, deal: null, daysSince: () => 0 });
  eq("its page never promises who decides", [t1.head, t2.head], ["Open this company to see its name.", "Open Alderbrook Kiln to add what you know."]);
  // The page's own facts card, drawn: none at an empty company; at one with something on it, a locked fact names no price of its own (the whole company opens, for the price on its button).
  const React = (await import("react")).default;
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { Facts } = await import("../app/post/ui3/company/Cards");
  const { AppCtxProvider } = await import("../app/post/shell/pages");
  const { UiCtx, CellUiCtx } = await import("../app/post/ui");
  const factsCard = (v: V, c: V["companies"][number]) => {
    const ui = { me: v.me, busy: new Set(), openAdd: () => {} } as never;
    const card = React.createElement(Facts, { i: PM.deriveAll([c])[0], name: null, fn: null });
    return renderToStaticMarkup(React.createElement(AppCtxProvider, { value: { me: v.me } as never }, React.createElement(UiCtx.Provider, { value: ui }, React.createElement(CellUiCtx.Provider, { value: ui }, card)))).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  };
  for (const [label, v] of Object.entries(views)) {
    const none = v.companies.filter((c) => c.hidden && c.empty && c.cells.website?.s === "locked");
    const some = v.companies.filter((c) => c.hidden && !c.empty && c.cells.website?.s === "locked");
    check(`${label}: an empty company's page has no card of facts, though its website is on file`, none.length > 0 && none.every((c) => factsCard(v, c) === ""), none.length && factsCard(v, none[0]));
    const drawn = some.slice(0, 20).map((c) => factsCard(v, c));
    check(`${label}: at one with something on it, the website opens with the company and names no price`, drawn.length > 0 && drawn.every((t) => /Website Opens after the company/.test(t) && !/credit|Unlock/i.test(t)), drawn[0]);
  }
  const quote = { items: 5, fits: 5, cost: 0, credits: 9, stop: null, batches: [] } as never;
  check("the trial's bulk quote counts only the ones that take an open", / Uses 2 of the 30 /.test(` ${JSON.stringify(quoteWords(quote, ["company", "companies"], 30, 3))}`) && !/ Uses /.test(JSON.stringify(quoteWords(quote, ["company", "companies"], 30, 5))), quoteWords(quote, ["company", "companies"], 30, 3));

  /* ---------- 10. the lists ---------- */
  console.log("\n10. No list leads with them");
  const TM = await import("../app/post/ui3/targetsModel");
  const after = (rows: { c: { empty?: boolean } }[]) => {
    const e = rows.map((r) => !!r.c.empty);
    const first = e.indexOf(true);
    return { empties: e.filter(Boolean).length, behind: first < 0 ? 0 : e.slice(first).filter((x) => !x).length };
  };
  const bad: unknown[] = [];
  let lists = 0;
  for (const [label, v] of Object.entries(views)) {
    const infos = PM.deriveAll(v.companies);
    const see = (name: string, rows: { c: { empty?: boolean } }[]) => {
      lists++;
      const a = after(rows);
      if (a.behind || !a.empties) bad.push([label, name, a]);
    };
    see("the table as served", v.companies.map((c) => ({ c })));
    for (const icp of [undefined, { industries: ["SaaS"], employees: ["51–200"] }, { industries: ["Real Estate"], employees: ["1,001–5,000"] }]) {
      const me = { ...v.me!, icp, function: "Marketing" } as never;
      const L = TM.targetLists(TM.targetRows(TM.baseRows(infos, me), me, { counts: null, warm: null, lockedAt: null, inPipe: new Set<string>() } as never));
      see(`Companies, ideal client ${JSON.stringify(icp)}`, L.all.map((r) => ({ c: r.i.c })));
    }
    const rows = infos.map((i) => ({ key: i.c.id, i })) as never[];
    for (const s of PM.sortsFor("companies")) {
      see(`the older table by ${s.key}`, PM.sortRows(rows, s.key, false, "", { me: v.me as never }).map((r) => ({ c: r.i.c })));
      see(`the older table by ${s.key}, what is missing first`, PM.sortRows(rows, s.key, true, "", { me: v.me as never }).map((r) => ({ c: r.i.c })));
    }
  }
  eq(`${lists} lists of Free and trial members, by every order there is: each ends with them`, bad, []);
  // Crystal Ball picks by what is on file: one with nothing on it is never in it, whoever looks.
  const radar = await import("../lib/radar");
  await radar.runRadar({ now: new Date(NOW).toISOString() });
  const picked = await Promise.all(([["Free", FREE2], ["the trial", TRIAL], ["Pro", PRO]] as const).map(async ([label, tok]) => {
    const rows = (await radar.radarView(tok))?.rows ?? [];
    const none = new Set(Array.from({ length: BARE }, (_, k) => pub(bare(k))));
    return [label, rows.length, rows.filter((r) => none.has(r.id)).length] as const;
  }));
  check(`Crystal Ball never has one (${picked.map(([l, n]) => `${l}: ${n} in it`).join(", ")})`, picked.every(([, , n]) => n === 0) && picked.some(([, n]) => n > 0), picked);
  check("a locked company still reads \"Locked company\", never its name", views.Free.companies.filter((c) => c.empty).every((c) => c.name === HIDDEN_COMPANY || !/Alderbrook/.test(c.name)));

  console.log(`\n${passes} passed, ${failures} failed`);
}

main()
  .catch((e) => {
    console.error(e);
    failures++;
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    process.exit(failures ? 1 : 0);
  });
