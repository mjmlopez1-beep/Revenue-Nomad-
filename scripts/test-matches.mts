/**
 * Checks of the match lists (owner audit, 2026-12-07), in process on made-up records only:
 *
 *   1. Hiring and role matches: one row per company and role, never one per contact (two people on one open role, or
 *      the same role listed twice, are one row); a full-time job is left out of every fractional list (Hiring now,
 *      Companies' open role, Crystal Ball, the connector's open roles) and shows only when the member filters
 *      Type for Full-time.
 *   2. Prospect lists never offer the member's own companies: a seat they hold or held (a client now, a past client, a
 *      former employer) or a deal they won. Crystal Ball (every signal kind, kept rows too), Act now, today's moves,
 *      the connector's find_clients, Companies and My Network's opportunities and decision makers.
 *   3. Words: list values read "SMB software, SaaS"; a follow-up names the person or says "Follow up at nTop"; a
 *      drafted note never reads "undefined", "null", a doubled stop or a placeholder name.
 *   4. Earning and spending a credit look different: "+1 credit" on the earn coin, "1 credit" on a spend mark with
 *      its own ink, on every lock price that spends.
 *
 *   npx tsx scripts/test-matches.mts      exits 1 on any failure
 *
 * No server, no network, no private seed: the companies and members here are made up (Skylark Consulting stands
 * for a member's former employer).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Cell, EngagementRec, Me, PersonRec } from "../lib/tableTypes";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-matches-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();

/* ---------- a made-up seed for the server's lists (part 2) ---------- */
const coSeed = (id: string, name: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "Software Development", employees: "51-200", hq: "Denver, CO" } });
const seed = {
  builtAt: iso(t0 - 200 * DAY),
  members: [{ id: "mem_pat", name: "Pat Rowe", email: "pat@rowe.example", title: "Fractional VP Sales", token: "tok-matches-pat" }],
  // Skylark: the member's former employer (their own seat there). Ferncliff: a deal they won. Tallpine: a real prospect.
  companies: [coSeed("c_skylark", "Skylark Consulting"), coSeed("c_ferncliff", "Ferncliff Labs"), coSeed("c_tallpine", "Tallpine Software")],
  engagements: [],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const now = iso(t0);
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {
      "e_pat_skylark.operator": { value: "Pat Rowe", by: "mem_pat", at: iso(t0 - 300 * DAY) },
      "e_pat_skylark.function": { value: "Sales", by: "mem_pat", at: iso(t0 - 300 * DAY) },
      "e_pat_skylark.status": { value: "Ended", by: "mem_pat", at: iso(t0 - 300 * DAY) },
    },
    unlocks: {},
    seen: { mem_pat: iso(t0 - DAY) },
    profiles: { mem_pat: { function: "Sales", onboarded: true, icp: { industries: ["Software Development"], employees: [], revenue: [], countries: [] } } },
    billing: { members: { mem_pat: { trialStartedAt: iso(t0 - 3 * DAY), trialEndsAt: iso(t0 + 11 * DAY) } }, events: [], payments: [], ended: [] },
    engagements: [{ id: "e_pat_skylark", by: "mem_pat", at: iso(t0 - 300 * DAY), companyId: "c_skylark", source: "Member" }],
    pipeline: {
      mem_pat: {
        entries: [
          { id: "p_fern", companyId: "c_ferncliff", stage: "won", channel: "email", to: {}, source: "manual", dates: { won: iso(t0 - 20 * DAY) }, via: {}, due: null, follow: 0, lastOut: iso(t0 - 30 * DAY), seen: {}, notes: [], log: [], updatedAt: iso(t0 - 20 * DAY) },
        ],
      },
    },
    // A Sales leader left each company lately: an opening for a VP Sales at every one of them, but two are Pat's own.
    leaderDepartures: [
      { companyId: "c_skylark", fn: "Sales", kind: "full-time", level: "VP", at: iso(t0 - 2 * DAY), seenAt: iso(t0 - 2 * DAY - 60 * DAY) },
      { companyId: "c_ferncliff", fn: "Sales", kind: "full-time", level: "VP", at: iso(t0 - 3 * DAY), seenAt: iso(t0 - 3 * DAY - 60 * DAY) },
      { companyId: "c_tallpine", fn: "Sales", kind: "full-time", level: "VP", at: iso(t0 - 4 * DAY), seenAt: iso(t0 - 4 * DAY - 60 * DAY) },
    ],
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_ID_SECRET: "matches-test-id-secret",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RESEND_API_KEY", "RN_SIGNALS", "RN_PATHS", "RN_BILLING"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}`);
};
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

/* ---------- made-up client records (part 1) ---------- */
const v = (x: string): Cell => ({ s: "value", v: x, ver: 0 }) as Cell;
const empty: Cell = { s: "empty" };
const dayAgo = (n: number) => new Date(t0 - n * DAY).toISOString().slice(0, 10);
const person = (id: string, name: string): PersonRec => ({ id, source: "Member", cells: { name: v(name), title: v("CRO"), relationship: v("Hiring for the seat") } }) as unknown as PersonRec;
function role(id: string, fn: string, title: string, more: Partial<EngagementRec> = {}, cells: Record<string, Cell> = {}): EngagementRec {
  return {
    id,
    source: "Demand scan",
    verified: false,
    people: [],
    updatedAt: null,
    yours: false,
    opened: dayAgo(3),
    openedAt: iso(t0 - 3 * DAY),
    closed: null,
    cells: { function: v(fn), role: v(title), status: v("Open role"), type: v("Fractional"), rate: empty, hours: empty, posting: empty, operator: empty, ...cells },
    ...more,
  } as EngagementRec;
}
function co(id: string, name: string, engs: EngagementRec[], people: { p: PersonRec; e: EngagementRec | null }[] = []) {
  const c = { id, name, hidden: false, iconDomain: null, cells: { industry: v("SaaS") }, engagements: engs, people: people.map((x) => x.p), friendly: { score: 50, tier: "Medium", fractional: 1, open: engs.length, functions: ["Sales"], operators: 0, recent: 0 }, following: false, updatedAt: null };
  return { c, engs, people, domain: null, fns: ["Sales"], fnState: { hired: [], hiring: ["Sales"], story: [] }, hiringFns: ["Sales"], latest: engs[0] ?? null, locked: [], unlockedByMe: false, teaser: "", hay: name.toLowerCase(), nameHay: name.toLowerCase(), leads: [] } as never;
}
const me = { id: "mem_pat", function: "Sales", icp: null, clients: [] } as unknown as Me;

async function main() {
  const MR = await import("../lib/matchRules");
  const M = await import("../app/post/model");
  const U3 = await import("../app/post/ui3/model");

  /* ===== 1. one row per company and role; full-time left out ===== */
  console.log("\n1. Hiring and role matches");
  check("the same role, said two ways, is one key", MR.roleKey("c1", "Fractional VP Sales (Remote)") === MR.roleKey("c1", "VP Sales - Interim"));
  check("two roles at one company stay two; one role at two companies stays two", MR.roleKey("c1", "VP Sales") !== MR.roleKey("c1", "Head of Marketing") && MR.roleKey("c1", "VP Sales") !== MR.roleKey("c2", "VP Sales"));
  check("a role with no title is keyed by its function", MR.roleKey("c1", null, "Sales") === MR.roleKey("c1", "", "Sales") && MR.roleKey("c1", null, "Sales") !== MR.roleKey("c1", null, "Marketing"));
  check(
    "full-time: by type or by title; fractional, part-time and 'not full-time' never",
    MR.isFullTimeRole({ type: "Full-time", title: "VP Sales" }) && MR.isFullTimeRole({ title: "Full Time Controller" }) && MR.isFullTimeRole({ title: "Permanent Head of RevOps" }) &&
      !MR.isFullTimeRole({ type: "Fractional", title: "Fractional CFO" }) && !MR.isFullTimeRole({ title: "Part-time CFO" }) && !MR.isFullTimeRole({ title: "CFO (not full-time)" }) && !MR.isFullTimeRole({ title: "Interim CRO, full-time for 3 months" }),
  );

  // Northwind: one VP Sales role with two hiring contacts, and the same role listed again on another board; a full-time AE.
  const vp = role("e_nw_vp", "Sales", "Fractional VP Sales");
  const vpAgain = role("e_nw_vp2", "Sales", "VP Sales (Remote)");
  const ae = role("e_nw_ae", "Sales", "Account Executive", {}, { type: v("Full-time") });
  const dana = person("p_dana", "Dana Whitfield");
  const lee = person("p_lee", "Lee Park");
  vp.people = [dana, lee];
  const northwind = co("c_nw", "Northwind Clinics", [vp, vpAgain, ae], [{ p: dana, e: vp }, { p: lee, e: vp }]);
  const cedar = co("c_cp", "Cedar and Pine", [role("e_cp_mkt", "Marketing", "Head of Marketing")]);
  const infos = [northwind, cedar];
  const F = M.EMPTY_FILTERS;
  const keyOf = (r: { key: string }) => r.key;
  const peopleHiring = M.applyFilters(M.rowsFor("people", infos), F, "hiring", "", me).rows;
  check("Hiring now on people: one row for Northwind's VP Sales, not one per contact", peopleHiring.filter((r) => r.i.c.id === "c_nw").length === 1, peopleHiring.map(keyOf));
  const seatsHiring = M.applyFilters(M.rowsFor("engagements", infos), F, "hiring", "", me).rows;
  check("Hiring now on roles: the VP Sales listed twice is one row, Cedar's role its own", JSON.stringify(seatsHiring.map(keyOf)) === JSON.stringify(["e_nw_vp", "e_cp_mkt"]), seatsHiring.map(keyOf));
  check("the rows-only count agrees (one per role)", M.applyFilters(M.rowsFor("engagements", infos), F, "hiring", "", me, true).rows.length === 2);
  check("a full-time job is not in Hiring now", !seatsHiring.some((r) => r.key === "e_nw_ae"));
  const ft = M.applyFilters(M.rowsFor("engagements", infos), { ...F, type: ["Full-time"] }, "hiring", "", me);
  check("filtering Type for Full-time shows it, and only it", JSON.stringify(ft.rows.map(keyOf)) === JSON.stringify(["e_nw_ae"]), ft.rows.map(keyOf));
  check("the Type facet still counts the full-time job, so the member can pick it", (M.applyFilters(M.rowsFor("engagements", infos), F, "hiring", "", me).facets.lists.type["Full-time"] ?? 0) === 1);
  const ftOnly = co("c_ft", "Quarryline Apps", [role("e_ft", "Sales", "Full-time Sales Director", {}, { type: v("Full-time") })]);
  check("Companies: a company whose only opening is full-time is not hiring", U3.openRole(ftOnly, "Sales") === null && U3.openRole(northwind, "Sales")?.e.id === "e_nw_vp");
  check("its buying signal doesn't count a full-time job as an open role", U3.buyingSignals(ftOnly, me).find((x) => x.key === "hiringNow")?.on === false);
  check("My Network's opportunities: one per company and role (onePerKey over roleKey)", MR.onePerKey([{ c: "c_nw", r: "VP Sales" }, { c: "c_nw", r: "Fractional VP Sales" }, { c: "c_cp", r: "VP Sales" }], (x) => MR.roleKey(x.c, x.r)).length === 2);
  check("My Network's Opportunities list is built one per company and role", /onePerKey\(xs, \(x\) => roleKey\(x\.i!\.c\.id, x\.demand!\.line/.test(src("app/post/ui3/Network.tsx")) && /base = tab === "opps" \? people\.filter\(isOpp\)/.test(src("app/post/ui3/Network.tsx")));
  check("the connector's open roles: one per company and role, never full-time", /isFullTimeRole\(\{ type: shown\(e\.cells\.type\)/.test(src("lib/mcp/tools.ts")) && /roleKey\(i\.c\.id, shown\(e\.cells\.role\)/.test(src("lib/mcp/tools.ts")));
  check("Crystal Ball's open roles leave full-time jobs out", /isFullTimeRole\(\{ type: T\.live\(e, s, "type"\)/.test(src("lib/radar/signals.ts")));

  /* ===== 2. the member's own companies are never prospects ===== */
  console.log("\n2. Prospect lists leave out former employers and clients");
  const own = MR.ownCompanyIds({ clients: [{ id: "pub_a" }], yours: ["pub_b"], won: ["pub_c"] });
  check("ownCompanyIds: clients, own seats and won deals", ["pub_a", "pub_b", "pub_c"].every((x) => own.has(x)) && own.size === 3);
  check("notProspect: a prospect yes, an own company no", MR.notProspect(own)("pub_z") && !MR.notProspect(own)("pub_b") && !MR.notProspect(own)(null));

  const t = await import("../lib/table");
  const radar = await import("../lib/radar");
  const S = await import("../lib/signals");
  const RM = await import("../lib/radar/match");
  const T = t.tableInternals;
  const P = (id: string) => T.pubId(id);
  const seed0 = await t.loadSeed();
  const s0 = await t.loadState();
  const ids = T.memberOwnCompanyIds(seed0, s0, "mem_pat");
  check("the server's own companies: the former employer (own seat) and the won deal, never the prospect", ids.has("c_skylark") && ids.has("c_ferncliff") && !ids.has("c_tallpine"), [...ids]);
  const prof = RM.profileOf(seed0, s0, "mem_pat", "Sales");
  check("Crystal Ball's profile carries them", !!prof.clients?.has("c_skylark") && !!prof.clients?.has("c_ferncliff"));
  for (const kind of ["role", "funding", "departure", "adjacent", "gap"]) {
    const sig = { key: `x:${kind}`, kind, companyId: "c_skylark", fn: kind === "adjacent" ? "Finance" : "Sales", hiredFns: [], co: { industry: "Software Development" }, at: now, atMs: t0 } as never;
    check(`Crystal Ball never matches a ${kind} signal at the member's former employer`, RM.matchWhy(sig, { ...prof, any: true }) === null);
  }
  const rv = await radar.radarView("tok-matches-pat", null, now, "30d");
  const rows = (rv?.rows ?? []).map((r) => r.id);
  check("Crystal Ball lists the prospect and neither own company", rows.includes(P("c_tallpine")) && !rows.includes(P("c_skylark")) && !rows.includes(P("c_ferncliff")), rows);
  const mPat = t.memberByToken(seed0, "tok-matches-pat", s0)!;
  const raw = await S.signalsIn(seed0, s0, t0);
  const an = await S.computeActNow({ seed: seed0, s: s0, m: mPat, nowMs: t0 }, raw);
  check("Act now never lists an own company", !an.rows.some((r) => r.id === P("c_skylark") || r.id === P("c_ferncliff")), an.rows.map((r) => r.id));
  const ms = await t.moveState("tok-matches-pat", t0);
  check("today's moves hide both own companies", !!ms && ms.hidden.has(P("c_skylark")) && ms.hidden.has(P("c_ferncliff")) && !ms.hidden.has(P("c_tallpine")), ms ? [...ms.hidden] : null);
  const pubs = await t.memberOwnPubIds("mem_pat");
  check("the connector's find_clients reads them by public id, and skips them in both its lists", pubs.has(P("c_skylark")) && pubs.has(P("c_ferncliff")) && /if \(own\.has\(i\.c\.id\) \|\| picked\.has\(i\.c\.id\)/.test(src("lib/mcp/jobs.ts")) && /picked\.has\(i\.c\.id\) \|\| own\.has\(i\.c\.id\)/.test(src("lib/mcp/jobs.ts")));
  // The Opportunities rule is the tab's own scope now (targetsModel.ts TAB_HAS.opps, FUNC-6), so it is asked directly:
  // the same hiring row is an opportunity as a prospect and never as an own company or a client.
  const TM = await import("../app/post/ui3/targetsModel");
  const oppRow = (o: Record<string, unknown>) => ({ hidden: false, fit: { client: false }, own: false, hire: true, i: { c: {} }, ...o }) as never;
  check(
    "Companies: an own company is never an opportunity or hiring for my expertise",
    TM.TAB_HAS.opps(oppRow({})) && !TM.TAB_HAS.opps(oppRow({ own: true })) && !TM.TAB_HAS.opps(oppRow({ fit: { client: true } })) && /opps: \(r\) => !r\.hidden && !r\.fit\.client && !r\.own && /.test(src("app/post/ui3/targetsModel.ts")) && /hire: !mine && /.test(src("app/post/ui3/targetsModel.ts")),
  );
  // The hiring tile counts what its list holds: the count (lib/countRules.ts hiringOf, also Home's and the connector's)
  // never counts a client or a seat that is the member's own, whatever their open roles.
  const CR = await import("../lib/countRules");
  const hiringCos = [co("c_h_own", "Skylark Own", [role("e_h_own", "Sales", "Fractional VP Sales")]), co("c_h_mine", "Ferncliff Mine", [role("e_h_mine", "Sales", "Interim CRO", { yours: true })]), co("c_h_pro", "Tallpine Prospect", [role("e_h_pro", "Sales", "Fractional Head of Sales")])];
  const meOwn = { ...me, clients: [{ id: "c_h_own" }] } as unknown as Me;
  const hc = CR.hiringOf(hiringCos, meOwn);
  const tileRows = TM.baseRows(hiringCos, meOwn).filter((r) => r.hire).map((r) => r.i.c.id);
  check("Companies and Home: the hiring count leaves out an own client and an own seat, and agrees with the rows", hc.companies === 1 && JSON.stringify(tileRows) === JSON.stringify(["c_h_pro"]) && CR.hiringOf(hiringCos, me).companies === 2, { hc, tileRows });
  check("My Network: nobody at an own company is an opportunity or a decision maker to win", /const demand = own \? null/.test(src("app/post/ui3/Network.tsx")) && /f: \(x\) => x\.dm && !x\.client/.test(src("app/post/ui3/Network.tsx")));

  /* ===== 3. words ===== */
  console.log("\n3. Words");
  check('values read as one clean list: "SMB software, SaaS"', MR.cleanList(["SMB Software", "SaaS"]) === "SMB software, SaaS");
  check("a signal line: values listed, then the sentence", MR.sentenceParts(["SMB Software", "SaaS", "Money in usually means hiring"]) === "SMB software, SaaS. Money in usually means hiring");
  check("a sentence on its own stays a sentence", MR.sentenceParts(["A seat like yours may need cover"]) === "A seat like yours may need cover");
  const PL = await import("../lib/pipeline");
  check('"Follow up at nTop" with nobody known; the name when there is one', PL.followUpWords({ stage: "sent", channel: "email", to: {}, days: 2, stageDays: 2, follow: 0 } as never, "nTop").title === "Follow up at nTop" && PL.followUpWords({ stage: "sent", channel: "email", to: { name: "Sam Ito" }, days: 2, stageDays: 2, follow: 0 } as never, "nTop").title === "Follow up with Sam at nTop");
  // The connector's cold note is the outreach engine's (lib/moveNote.ts draftNote, lib/outreachStory.ts).
  const MN = await import("../lib/moveNote");
  const n = MN.draftNote({ kind: "roleCold", company: "nTop", to: null, since: null, saw: null, me: { first: "Pat", name: "Pat Rowe", as: "an interim CRO", fn: "Sales", clients: null }, seat: null, role: "VP Sales", link: null, story: { company: { name: "nTop", locked: false, industry: "SaaS", size: "51-200", revenue: null, region: null, shape: null, triggers: [{ id: "t:role:e1", kind: "role", fn: "Sales", title: "VP Sales", day: null, from_label: "An open role", field: "seat:e1" }] }, proof: { cases: [], seats: [{ fn: "Sales", industry: "SaaS", size: "51-200", revenue: null }] }, tie: null } } as never, null);
  check("a note to nobody named opens Hi there, and nothing in it is broken", n.body.startsWith("Hi there,") && !MR.UNTIDY.test(n.body) && !/\[/.test(n.body), n.body);
  check("tidyLine mends a template's leftovers", MR.tidyLine("Follow up with them at nTop..") === "Follow up at nTop." && MR.tidyLine("At undefined Acme , today") === "At Acme, today");

  /* ===== 4. earning and spending look different ===== */
  console.log("\n4. Earning and spending a credit");
  const PM = await import("../app/post/ui3/personModel");
  check("earn: the coin reads +1 credit (data-earn, '+' added by the style)", PM.earnMark({ credits: 1 })["data-earn"] === "1 credit" && /content: "\+" attr\(data-earn\)/.test(src("app/globals.css")));
  check("spend: the mark reads 1 credit, never with a plus, and nothing for free", PM.spendMark(1)["data-spend"] === "1 credit" && PM.spendMark(2)["data-spend"] === "2 credits" && PM.spendMark(0)["data-spend"] === undefined);
  const css = src("app/globals.css");
  const spendRule = css.match(/\n\[data-spend\] \{[^}]*\}/)?.[0] ?? "";
  check("the spend mark has its own ink (ember), not the earn coin's lime, and no plus", /color: var\(--spend-ink\)/.test(spendRule) && !/--earn|--volt/.test(spendRule) && !/attr\(data-spend\)/.test(css), spendRule);
  check("every lock price that spends carries the spend mark", /className="lock-price" \{\.\.\.\(broke \? \{\} : spendMark\(cost\)\)\}/.test(src("app/post/ui.tsx")) && /data-spend="1 credit">1 credit</.test(src("app/ui/shared.tsx")) && /tp-ua-cost num" \{\.\.\.spendMark\(cost\)\}/.test(src("app/post/company/sections/Unlock.tsx")) && /spendMark\(v\.price\)/.test(src("app/post/ui3/PersonCard.tsx")));
  check("a person card's price says credits in the plural when it is more than one", !/\} credit\s*$/m.test(src("app/post/ui3/PersonCard.tsx").split("\n").filter((l) => /· \{/.test(l)).join("\n")));
}

main()
  .catch((e) => {
    failures++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
