/**
 * Set-up's "Use your Revenue Nomad profile" (RN_PROFILE_LINK, lib/rnlink/pasted.ts, stints.ts, pasteGate.ts): the profile page
 * behind a pasted link, opened once, whose past clients, roles and dates are on the review. Made-up data, a page on this machine.
 *
 *   npx tsx scripts/test-rnpaste.mts                       in process
 *   WALK=1 PORT=4390 npx tsx scripts/test-rnpaste.mts      then in a browser too, on a build (SHOT=<folder> keeps the pictures)
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { ID, TOK, WORLD_UNSET, worldEnv, writeWorld } from "./homeLoopWorld.mts";
import { findPlaywright } from "./perf-pages.mts";

let ok = 0;
let bad = 0;
const logged: string[] = [];
const out = console.log.bind(console);
for (const k of ["log", "info", "warn", "error"] as const) console[k] = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
const check = (name: string, pass: unknown, got?: unknown) => (pass ? (ok++, out(`PASS ${name}`)) : (bad++, out(`FAIL ${name}`, got === undefined ? "" : JSON.stringify(got)?.slice(0, 900))));

/* ---------- a made-up profile page ---------- */
const VERA = "11111111-2222-4333-8444-555555555555";
const job = (id: string, company: string, start: string | null, end: string | null, more: Record<string, unknown> = {}) => ({
  id: `eng-${id}`, engagement_type: "project", is_company_anonymous: false, company_name: company, company_website: "", role_held: "Head of Revenue Operations", role_title: null, industry_label: "SaaS",
  start_date: start && `${start}-01`, end_date: end && `${end}-28`, is_currently_active: !!start && !end, context: "", actions_taken: "", outcomes: "", tag_labels: [], verification_request: null, deleted_at: null, visibility_status: "private", ...more,
});
const JOBS = () => [
  job("a1", "Alderbrook Labs", "2020-02", "2021-03", { role_held: "Sales Operations Manager" }),
  job("a2", "Alderbrook Labs", "2021-04", "2022-06"),
  job("a3", "Alderbrook Labs", "2024-05", "2024-11", { role_held: "RevOps Advisor" }),
  job("b1", "Birchwell Software", "2022-07", "2023-12", { role_held: "Fractional RevOps" }),
  job("p1", "Pinecrest Labs", "2025-01", null),
  job("x1", "Harborline Data", "2019-01", "2019-12", { is_company_anonymous: true }),
  job("x2", "Kestrel Bio", "2018-01", "2018-12", { deleted_at: "2026-01-01" }),
];
interface P { first?: string; last?: string; id?: string; jobs?: Record<string, unknown>[]; shown?: (j: Record<string, unknown>) => boolean; status?: number; robots?: string; other?: boolean }
const push = (t: string) => `<script>self.__next_f.push([1,${JSON.stringify(t).replace(/</g, "\\u003c")}])</script>`;
const pageOf = (p: P): string => {
  const [first, last, jobs] = [p.first ?? "Vera", p.last ?? "Tran", p.jobs ?? JOBS()];
  const block = { id: p.id ?? VERA, operator_id: p.id ?? VERA, slug: null, canonical_path: `/operators/${p.id ?? VERA}`, first_name: first, last_name: last, role_category: "revenue_operations", engagements: jobs, reviews: [] };
  // Another person's card, with a name and jobs of its own.
  const other = { id: "99999999-2222-4333-8444-555555555555", first_name: "Marcus", last_name: "Bell", engagements: [job("z", "Millbrook AI", "2024-01", null)], reviews: [] };
  const words = jobs.filter((j) => !j.is_company_anonymous && !j.deleted_at && (p.shown?.(j) ?? true)).map((j) => `<li><b>${j.company_name}</b> ${j.role_held} ${String(j.start_date ?? "").slice(0, 4)} &#8211; ${j.end_date ? String(j.end_date).slice(0, 4) : "Present"}</li>`).join("");
  return `<!DOCTYPE html><html><head><title>${first} ${last}</title></head><body><h1>${first} ${last}</h1><ul>${words}</ul><p>Millbrook AI 2024</p>${p.other === false ? "" : push(`1:${JSON.stringify(other)}\n`)}${push(`2:${JSON.stringify(block)}\n`)}</body></html>`;
};
let page: P = {};
let hits: string[] = [];
const mock = createServer((req, res) => {
  const at = new URL(req.url ?? "/", "http://x").pathname;
  if (at === "/robots.txt") return void res.writeHead(200, { "content-type": "text/plain" }).end(page.robots ?? "User-agent: *\nAllow: /\n");
  hits.push(at);
  res.writeHead(page.status ?? 200, { "content-type": "text/html; charset=utf-8" }).end(pageOf(page));
});
await new Promise<void>((r) => mock.listen(0, "127.0.0.1", r));
const MOCK = `http://127.0.0.1:${(mock.address() as AddressInfo).port}`;
const LINK = `https://www.revenuenomad.com/operators/${VERA}`;

/* ---------- the world: Vera, who has set-up to do; the owner; a test member the owner made ---------- */
const T = { VERA: "tok-rnp-vera-00001", VEE: "tok-rnp-vee-000001", TEST: "tok-rnp-test-00001", NONE: "tok-rnp-none-00001", SHORT: "tok-rnp-short-0001", MADE: "tok-rnp-made-00001" } as const;
const MEM: Record<keyof typeof T, string> = { VERA: "mem_rnp_vera", VEE: "mem_rnp_vee", TEST: "mem_rnp_test", NONE: "mem_rnp_none", SHORT: "mem_rnp_short", MADE: "mem_rnp_made" };
const NAMES: Record<keyof typeof T, string> = { VERA: "Vera Tran", VEE: "Marcus Bell", TEST: "Sample Person", NONE: "Renee Oduya", SHORT: "Dan Whitfield", MADE: "Dana Whitfield" };
function world(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "rn-paste-"));
  writeWorld(dir);
  const f = path.join(dir, "intel.json");
  const s = JSON.parse(readFileSync(f, "utf8"));
  const at = new Date(Date.now() - 86_400_000).toISOString();
  s.members ??= [];
  for (const k of Object.keys(T) as (keyof typeof T)[]) {
    s.members.push({ id: MEM[k], name: NAMES[k], email: `${k.toLowerCase()}.rnp@example.com`, title: "Fractional RevOps", token: T[k], at, ...(k === "TEST" ? { test: { by: ID.LONG } } : k === "MADE" ? { test: { by: MEM.NONE } } : {}) });
    s.billing.members[MEM[k]] = s.billing.members[ID.NEW];
  }
  writeFileSync(f, JSON.stringify(s));
  return dir;
}
const EXTRA = { RN_SCAN_TEST: "1", RN_PLATFORM_BASE: MOCK, RN_PROFILE_LINK: "1", RN_ADMIN_EMAILS: "loop-long@example.com" };
for (const k of WORLD_UNSET) delete process.env[k];
const dir = world();
Object.assign(process.env, worldEnv(dir), EXTRA);

const { readRnPage, shownOnly } = await import("../lib/rnlink/page");
const M = await import("../lib/rnlink/model");
const S = await import("../lib/rnlink/stints");
const G = await import("../lib/rnlink/pasteGate");
const R = await import("../lib/rnlink/pasted");
const W = await import("../app/onboard/profileLink");
const A = await import("../app/onboard/audit");
const t = await import("../lib/table");
const model = await import("../app/post/model");
const { POLICY_116: POLICY, startsAt } = await import("../lib/policy/core");
type Act = Parameters<typeof t.perform>[1];
const BASE = "https://post.example.com";
const NOW = "2026-12";

/* ---------- 1. pure ---------- */
{
  const link = (v: string) => M.rnOperatorLink(v)?.end ?? null;
  check("a profile link in any form, by an id or a name", [LINK, `revenuenomad.com/operators/${VERA}`, `http://REVENUENOMAD.com/operators/${VERA.toUpperCase()}/?a=1#x`].every((v) => link(v) === VERA) && link("revenuenomad.com/operators/vera-tran") === "vera-tran");
  check("never another address: Merlin's own, a look-alike, one with a name in it, or a path further on", ["merlin.revenuenomad.com/operators/x1", "revenuenomad.com.evil.example/operators/x1", "evil.example/revenuenomad.com/operators/x1", "https://a@evil.example/operators/x1", "revenuenomad.com/vera-tran", "revenuenomad.com/operators/a1/../../admin", "revenuenomad.com:8080/operators/a1", "", null].every((v) => M.rnOperatorLink(v) === null));
  check("the box asks for that shape, and its example has it", W.linkSay("rn", "revenuenomad.com/vera-tran") !== null && W.linkSay("rn", LINK) === null && W.linkSay("rn", W.LINK_LIKE.rn) === null && W.linkSay("linkedin", W.LINK_LIKE.linkedin) === null);
  check("an id in a link names nobody, so it never disagrees with the member's name", A.linkName(LINK) === null && A.linkName("linkedin.com/in/vera-tran")?.join() === "vera,tran");

  const got = readRnPage(pageOf({}));
  const b = S.blockOf(got, VERA)!;
  check("the part of the page the link ends in, by its id", b.owner?.name === "Vera Tran" && b.jobs.length === 5 && b.hidden === 1 && S.blockOf(got, "someone-else") === null, got);
  const rows = S.clientsOnPage(b, NOW).map((c) => `${c.company}|${c.title}|${c.fn}|${c.start}|${c.end}|${c.current}`);
  check("jobs that follow on are one client from the first start to the last end; a time apart is its own; what goes on comes first", rows.join("\n") === [
    "Pinecrest Labs|Head of Revenue Operations|RevOps|2025-01|null|true",
    "Alderbrook Labs|RevOps Advisor|RevOps|2024-05|2024-11|false",
    "Birchwell Software|Fractional RevOps|RevOps|2022-07|2023-12|false",
    "Alderbrook Labs|Head of Revenue Operations|RevOps|2020-02|2022-06|false",
  ].join("\n"), rows);
  const one = (jobs: Record<string, unknown>[]) => S.clientsOnPage(S.blockOf(readRnPage(pageOf({ jobs })), VERA)!, NOW).map((c) => `${c.start}/${c.end}/${c.current}`);
  check("overlapping, and one inside another", one([job("1", "Dunmere Freight", "2020-01", "2022-01"), job("2", "Dunmere Freight", "2020-06", "2020-09"), job("3", "Dunmere Freight", "2021-12", "2023-02")]).join() === "2020-01/2023-02/false");
  check("one that goes on takes in the one before it", one([job("1", "Dunmere Freight", "2020-01", "2022-01"), job("2", "Dunmere Freight", "2022-02", null)]).join() === "2020-01/null/true");
  check("two months between is two rows; the next month is one", one([job("1", "Dunmere Freight", "2020-01", "2020-12"), job("2", "Dunmere Freight", "2021-02", "2021-05")]).length === 2 && one([job("1", "Dunmere Freight", "2020-01", "2020-12"), job("2", "Dunmere Freight", "2021-01", "2021-05")]).join() === "2020-01/2021-05/false");
  check("no dates, ended with no month, and an end still to come", one([job("1", "Dunmere Freight", null, null)]).join() === "null/null/false" && one([job("1", "Dunmere Freight", "2024-01", null, { is_currently_active: false })]).join() === "2024-01/null/false" && one([job("1", "Dunmere Freight", "2026-01", "2027-06")]).join() === "2026-01/null/true");
  check("a client whose name is held back is no client", S.clientsOnPage({ ...b, jobs: [{ ...b.jobs[0], company: "Confidential" }] }, NOW).length === 0);
  const some = shownOnly(readRnPage(pageOf({ shown: (j) => j.company_name !== "Birchwell Software" })), pageOf({ shown: (j) => j.company_name !== "Birchwell Software" }));
  check("only a client the page shows in its own text, whatever its data holds", S.blockOf(some, VERA)!.jobs.map((j) => j.company).join() === "Alderbrook Labs,Alderbrook Labs,Alderbrook Labs,Pinecrest Labs", some);
  const fits = (a: string, m: string) => S.nameFits(a, m);
  check("the name on the page fits: the same, a short first name, an initial, accents and middle names", fits("Vera Tran", "vera tran") && fits("Dan Whitfield", "Daniel Whitfield") && fits("Vera T.", "Vera Tran") && fits("Véra Tran", "Vera Tran") && fits("Vera Mai Tran", "Vera Tran"));
  check("and doesn't: another first or last name, or one word", !fits("Vera Tran", "Marcus Bell") && !fits("Vera Tran", "Mai Tran") && !fits("Vera Tran", "Vera Bell") && !fits("Vera", "Vera Tran") && !fits("V Tran", "Marcus Tran") && !fits("", "Vera Tran"));

  const clear = (a: string, m: string) => S.nameClear(a, m);
  check("in full on both sides is clear: middle names and accents aside", clear("Vera Tran", "vera tran") && clear("Véra Mai Tran", "Vera Tran"));
  check("a short first name or a last name's first letter only fits, so it is asked about", ["Dan Whitfield|Daniel Whitfield", "Dana Whitfield|Dan Whitfield", "Vera T.|Vera Tran"].every((x) => { const [a, m] = x.split("|"); return fits(a, m) && !clear(a, m); }));

  const on = { RN_PROFILE_LINK: "1" };
  const said = (v: string, how = "join") => ({ v, how });
  const now = Date.parse(`${POLICY.released}T20:00:00Z`);
  const day = startsAt(POLICY.starts);
  check("who it opens for: nobody while the switch is off", !G.rnPasteFor({ agreed: said("1.16"), ownersTest: true }, {}, day) && !G.rnPasteOn({ RN_PROFILE_LINK: "0", RN_SCAN_TEST: "1" }));
  check("who joined with 1.16 at once, who joined before from its day, the owner's test members at once", G.rnPasteFor({ agreed: said("1.16"), ownersTest: false }, on, now) && !G.rnPasteFor({ agreed: said("1.15"), ownersTest: false }, on, now) && !G.rnPasteFor({ ownersTest: false }, on, now) && G.rnPasteFor({ agreed: said("1.9"), ownersTest: false }, on, day) && G.rnPasteFor({ ownersTest: true }, on, now));
  check("turning on names in pods is no yes to this: whoever joined before 1.9 waits for the day, whatever version that kept", !G.rnPasteFor({ agreed: said("1.16", "switch"), ownersTest: false }, on, now) && G.rnPasteFor({ agreed: said("1.16", "switch"), ownersTest: false }, on, day));
  // From 1.15 to 1.16, as their yes is really kept (lib/policy/agree.ts).
  const AG = await import("../lib/policy/agree");
  const st = { pods: { list: [], share: {} } } as unknown as Parameters<typeof AG.agreeAtJoin>[0];
  const pods = { RN_PODS: process.env.RN_PODS, RN_POD_REACH: process.env.RN_POD_REACH };
  Object.assign(process.env, { RN_PODS: "1", RN_POD_REACH: "1" });
  const at = now;
  const open = (id: string, ms: number) => G.rnPasteFor({ agreed: st.grow?.agreed?.[id], ownersTest: false }, on, ms);
  AG.agreeAtJoin(st, "m15", "1.15", at);
  AG.agreeAtJoin(st, "m16", "1.16", at);
  AG.setNames(st, "old", true, at);
  const first = [open("m15", now), open("m16", now), open("old", now)];
  for (const id of ["m15", "m16", "old"]) { AG.setNames(st, id, false, at); AG.setNames(st, id, true, at); }
  check("from 1.15 to 1.16: closed until 1.16 starts, then open; names off and on again moves nobody", first.join() === "false,true,false" && [open("m15", now), open("m16", now), open("old", now)].join() === first.join() && ["m15", "m16", "old"].every((id) => open(id, day)) && st.grow!.agreed!.m15.v === "1.15" && st.grow!.agreed!.old.how === "switch", [first, st.grow?.agreed]);
  const late = Date.parse("2027-01-01T23:59:00-08:00");
  check("one minute to midnight in California on January 1 is still January 1: closed for everyone from before; open at noon UTC on January 2, in Hawaii too", !open("m15", late) && !open("old", late) && open("m16", late) && !open("m15", day - 1) && open("m15", day) && new Date(day).toLocaleDateString("en-CA", { timeZone: "Pacific/Honolulu" }) === POLICY.starts);
  for (const [k, v] of Object.entries(pods)) v === undefined ? delete process.env[k] : (process.env[k] = v);
}

/* ---------- 2. opened by the server ---------- */
const { POST } = await import("../app/api/rnlink/route");
const { NextRequest } = await import("next/server");
const ask = async (k: keyof typeof T | null, link: unknown = LINK, yes?: unknown) => {
  const r = await POST(new NextRequest(`${BASE}/api/rnlink`, { method: "POST", headers: { "content-type": "application/json", origin: BASE, host: "post.example.com", ...(k ? { cookie: `rn_table=${T[k]}` } : {}) }, body: JSON.stringify({ op: "page", link, yes }) }) as never, undefined as never);
  return { status: r.status, page: ((await r.json()) as { page?: any }).page };
};
const seats = async () => JSON.stringify(((s) => [s.engagements, s.companies, s.pendingSeats])((await t.loadState()) as never as Record<string, unknown>));
{
  const was = await seats();
  const a = await ask("VERA");
  check("Vera's own page: four clients and the count of one the profile hides", a.status === 200 && a.page?.read === "clients" && a.page.clients.length === 4 && a.page.hidden === 1, a);
  check("matched to the company on file by its whole name, the others by name alone", a.page?.clients.find((c: any) => c.company === "Pinecrest Labs")?.companyId === (await t.buildView(T.VERA)).companies.find((c) => c.name === "Pinecrest Labs")!.id && !a.page.clients.find((c: any) => c.company === "Birchwell Software").companyId, a.page?.clients);
  check("nothing of the hidden, the deleted or the other person's", !/Harborline|Kestrel|Millbrook|Marcus/.test(JSON.stringify(a)));
  check("no seat and no company is saved by it", (await seats()) === was);
  const told = (await t.loadState()).profiles[MEM.VERA]?.rnTold;
  check("the link is kept as their profile, and set-up has it in the box next time", told?.url === LINK && (await t.buildView(T.VERA)).me?.rnTold === LINK, told);
  check("and nothing about it is said to anyone else", !JSON.stringify(await t.buildView(T.VEE)).includes(VERA) && !(await t.loadState()).rnlink?.[MEM.VERA]);
  await ask("VERA");
  check("the same link again is answered from memory: the page was opened once", hits.length === 1, hits);
  const both = await Promise.all([ask("NONE"), ask("NONE")]);
  check("someone else's page: nothing of it comes back, nothing is kept, and two taps open it once", both.every((x) => JSON.stringify(x.page) === '{"read":"other"}') && hits.length === 2 && !(await t.loadState()).profiles[MEM.NONE]?.rnTold, both);
  const test = await ask("TEST");
  check("a test member the owner made may use any link", test.page?.read === "clients" && test.page.clients.length === 4 && test.page.clients.filter((c: any) => c.only).length === 3 && !a.page.clients.some((c: any) => c.only), test);
  // Another admin's test member: their own name's page, and still nothing for the list every member sees.
  page = { first: "Dana", last: "Whitfield" };
  const made = (await ask("MADE")).page;
  check("a test member someone else made: the same, a company not on file is only shown", made?.read === "clients" && made.clients.filter((c: any) => c.only).length === 3, made);
  const q0 = hits.length;
  const q = await ask("SHORT");
  check("Dana's page for Dan: asked first, with the name and what they do, nothing listed and nothing kept", JSON.stringify(q.page) === '{"read":"ask","name":"Dana Whitfield","does":"RevOps"}' && !(await t.loadState()).profiles[MEM.SHORT]?.rnTold, q);
  const yes = await ask("SHORT", LINK, true);
  check("their yes lists the clients and keeps the link, from the page already read", yes.page?.read === "clients" && yes.page.clients.length === 4 && hits.length === q0 + 1 && (await t.loadState()).profiles[MEM.SHORT]?.rnTold?.url === LINK, yes);
  check("a yes never opens a page with another name, and only a plain true is one", (await ask("NONE", LINK, true)).page?.read === "other" && (await ask("SHORT", LINK, "true")).page?.read === "ask");
  page = {};
  page = { jobs: [] };
  const none = await ask("VERA", "https://revenuenomad.com/operators/vera-no-block");
  check("a page that isn't the one the link names is never used", none.page?.read === "closed", none);
  page = { jobs: [], id: "22222222-2222-4333-8444-555555555555" };
  check("a profile with no clients says that", (await ask("VERA", "https://revenuenomad.com/operators/22222222-2222-4333-8444-555555555555")).page?.read === "none");
  page = { status: 500 };
  const down = await ask("VERA", "https://revenuenomad.com/operators/vera-down");
  page = { robots: "User-agent: *\nDisallow: /operators/\n" };
  const shut = await ask("VERA", "https://revenuenomad.com/operators/vera-shut");
  check("a page that fails, and one that asks not to be read", down.page?.read === "closed" && shut.page?.read === "closed", [down, shut]);
  page = {};
  const n = hits.length;
  const over = await ask("VERA", "https://revenuenomad.com/operators/vera-sixth");
  check("five pages a day, then the member hears it, and no page is opened", R.PAGES_A_DAY === 5 && over.page?.read === "limit" && hits.length === n, over);
  check("the one read before still answers from memory", (await ask("VERA")).page?.read === "clients" && hits.length === n);
  check("signed out: 401; any other address: not opened", (await ask(null)).status === 401 && (await ask("TEST", "https://merlin.revenuenomad.com/operators/x1")).page?.read === "closed" && hits.length === n);
  const lines = logged.filter((l) => /rnpage/.test(l));
  check("each read logs one word, and no log has the link, a name or a client", lines.length > 0 && lines.every((l) => /^rnpage outcome=(read|nothing|later)$/.test(l)) && !logged.some((l) => /operators\/|11111111|Vera|Alderbrook|Birchwell/.test(l)), [lines, logged.filter((l) => /operators\/|11111111|Vera|Alderbrook/.test(l))]);
  process.env.RN_PROFILE_LINK = "0";
  const off = await ask("TEST");
  check("switched off: no page is opened, and set-up isn't told to ask", off.page === undefined && !(await t.buildView(T.TEST)).me?.rnPaste && !(await t.buildView(T.VERA)).me?.rnTold && hits.length === n, off);
  process.env.RN_PROFILE_LINK = "1";
}

/* ---------- 3. on the review, and saved ---------- */
{
  const read = (await ask("VERA")).page;
  const roles = A.pageRoles(read.clients);
  const v = await t.buildView(T.VERA);
  const infos = model.deriveAll(v.companies);
  const pr = A.auditProposal(infos, v.me!, { link: LINK, roles });
  const line = pr.clients.map((c) => `${c.company}: ${A.clientLine(c)}`);
  check("the review lists all four, each ticked, with the page's own role and months", pr.clients.length === 4 && pr.clients.every((c) => c.pre && c.kind === "add") && line.some((x) => /^Alderbrook Labs: Head of Revenue Operations · /.test(x)) && !pr.clients.some((c) => /Add (the|its)/.test(c.note)), [line, pr.clients.map((c) => c.note)]);
  check("a job is never called fractional unless the page does", line.filter((x) => /fractional/i.test(x)).join() === line.filter((x) => /^Birchwell/.test(x)).join() && pr.fn === "RevOps", [line, pr.fn]);
  check("a company Merlin has says nothing; a new one says it is new", pr.clients.find((c) => c.company === "Pinecrest Labs")!.note === "" && pr.clients.find((c) => c.company === "Birchwell Software")!.note === "New to Merlin.");
  check("a typed client with no dates: a short line, once", A.auditProposal(infos, v.me!, { roles: A.quickRoles(["Coppervale Health"]) }).clients.map((c) => `${A.clientLine(c)}|${c.note}`).join() === "Past client|New to Merlin. Add its dates later, on Your seats.");
  const off = pr.clients.find((c) => c.company === "Birchwell Software")!;
  const plan = A.confirmPlan(infos, v.me!, pr, { off: [off.key] } as never);
  const kept = plan.seats.length;
  const acts = kept === 3 ? plan.seats : plan.seats.filter((a) => !JSON.stringify(a).includes("Birchwell"));
  for (const a of acts) await t.perform(T.VERA, a as Act, BASE);
  await t.perform(T.VERA, plan.profile(null) as Act, BASE);
  const s = (await t.loadState()) as never as Record<string, any>;
  const mine = JSON.stringify([s.pendingSeats, s.engagements]);
  const after = await t.buildView(T.VERA);
  const have = after.companies.filter((c) => /Alderbrook|Birchwell|Pinecrest/.test(c.name ?? "")).flatMap((c) => c.engagements.filter((e) => e.yours).map((e) => `${c.name} ${e.cells.start?.v} ${e.cells.end?.v} ${e.cells.type?.v ?? "-"}`)).sort();
  const waits = (after.me!.claimed ?? []).map((x) => x.company);
  check("Looks right saves what is left: two times at one client are two seats", have.length + waits.length >= 3 && have.filter((x) => /^Alderbrook/.test(x)).length === 2, { have, waits, acts: acts.length });
  check("no seat is saved as fractional from this page", !have.some((x) => /Fractional/.test(x)), have);
  check("the one taken off is nowhere", !mine.includes("Birchwell") && !have.some((x) => /Birchwell/.test(x)));
  const again = A.auditProposal(model.deriveAll(after.companies), after.me!, { link: LINK, roles });
  check("pasted again: a client in the same months is not listed twice", again.clients.filter((c) => c.kind === "add").map((c) => c.company).join() === "Birchwell Software", again.clients.map((c) => [c.company, c.kind, c.start]));
  // A test member's seats are the test member's.
  const tv = await t.buildView(T.TEST);
  const tpr = A.auditProposal(model.deriveAll(tv.companies), tv.me!, { roles: A.pageRoles((await ask("TEST")).page.clients) });
  const tp = A.confirmPlan(model.deriveAll(tv.companies), tv.me!, tpr);
  check("a test member is shown every client and saves only at companies on file", tpr.clients.length === 4 && tp.seats.length === 3 && !JSON.stringify(tp.seats).includes("Birchwell") && tpr.clients.filter((c) => c.note === A.TEST_ONLY_WORDS).map((c) => c.company).join() === "Birchwell Software", [tp.seats, tpr.clients.map((c) => c.note)]);
  const cos = (await t.loadState()).companies.length;
  for (const a of tp.seats) await t.perform(T.TEST, a as Act, BASE);
  await t.perform(T.TEST, tp.profile(null) as Act, BASE);
  const other = await t.buildView(TOK.LONG);
  check("what a test member adds from a page is on no other member's list", (await t.loadState()).companies.length === cos && !other.companies.some((c) => /Birchwell/.test(c.name ?? "")) && !JSON.stringify(other).includes("Sample Person"), other.companies.filter((c) => /Birchwell/.test(c.name ?? "")).map((c) => c.name));
}
{
  const all = [W.LINK_SAID.clients(1), W.LINK_SAID.clients(4), W.LINK_SAID.none, W.LINK_SAID.other, W.LINK_SAID.closed, W.LINK_SAID.limit, W.LINK_SAID.nothing];
  check("one line for each answer, plain and short, each naming what it is about", all.every((x) => x.split(" ").length <= 15 && !/—|^(It|This)\b/.test(x)) && new Set(all).size === all.length && W.linkRead({ read: "none" }) === W.LINK_SAID.none && W.linkRead({ read: "off" }) === null && W.linkRead({ read: "clients", clients: [{ company: "A" }, { company: "A" }], hidden: 2 })!.startsWith(W.LINK_SAID.clients(1)));
  const src = readFileSync("app/onboard/AutoSetup.tsx", "utf8");
  check("the page's clients stay out of the draft Merlin keeps while set-up is not done", (src.match(/!r\.own && !r\.page/g) ?? []).length === 2);
}

/* ---------- 4. in a browser ---------- */
if (process.env.WALK) {
  const pw = findPlaywright();
  if (!pw) out("SKIP the walk: no browser here");
  else {
    const PORT = Number(process.env.PORT ?? 4390);
    const base = `http://localhost:${PORT}`;
    const browser = await pw.chromium.launch();
    for (const short of [false, true]) {
      const env: NodeJS.ProcessEnv = { ...process.env, ...worldEnv(world(), base), ...EXTRA, ...(short ? { RN_SETUP3: "1" } : {}) };
      if (!short) delete env.RN_SETUP3;
      const sv = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env, stdio: ["ignore", "pipe", "pipe"] });
      let log = "";
      sv.stdout.on("data", (d) => (log += d));
      sv.stderr.on("data", (d) => (log += d));
      const kill = () => sv.kill("SIGTERM");
      process.on("exit", kill);
      let up = false;
      for (let i = 0; i < 160 && !up && sv.exitCode === null; i++) {
        await new Promise((r) => setTimeout(r, 400));
        up = await fetch(`${base}/api/health`).then((r) => r.ok, () => false);
      }
      if (!up) throw new Error(log.slice(-1500));
      const n = short ? "short" : "set-up";
      const go = async (k: keyof typeof T, way: "rn" | "linkedin", link: string, w: number, shot: string, wait?: string) => {
        const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, reducedMotion: "reduce" });
        await ctx.addCookies([{ name: "rn_table", value: T[k], url: base }]);
        await ctx.route((x) => !x.href.startsWith(base) && !/^(data|blob):/.test(x.href), (r) => r.abort());
        const p = await ctx.newPage();
        p.setDefaultTimeout(25_000);
        const drafts: string[] = [];
        p.on("request", (r) => void (r.method() === "POST" && /\/api\/table/.test(r.url()) && drafts.push(r.postData() ?? "")));
        await p.goto(base, { waitUntil: "domcontentloaded" });
        if (short) await p.locator(`[data-s3-way=${way}]`).click();
        else await p.getByRole("button", { name: way === "rn" ? /Use your Revenue Nomad profile/ : /Use your LinkedIn profile/ }).click();
        const box = p.locator(".as-way-form input[type=url], .s3-link input").first();
        const like = await box.getAttribute("placeholder");
        await box.fill(link);
        await box.press("Enter");
        const said = wait ? p.locator(wait) : short ? p.locator("[data-s3=client]") : p.locator("[data-link-said]").first();
        await said.waitFor();
        await p.waitForTimeout(900);
        const text = await p.evaluate(() => (document.querySelector("main") ?? document.body).innerText);
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        check(`${n} ${shot} at ${w}: nothing runs off the side`, wide <= 0, wide);
        if (process.env.SHOT) await p.screenshot({ path: path.join(process.env.SHOT, `${short ? "short-" : ""}${shot}-${w}.png`), fullPage: true });
        return { p, text, like, drafts, close: () => ctx.close() };
      };
      for (const w of [1440, 390]) {
        page = {};
        const f = await go("VERA", "rn", LINK, w, "found");
        check(`${n} at ${w}: says how many clients, and lists them`, f.text.includes("Merlin found 3 clients on your Revenue Nomad profile.") && ["Alderbrook Labs", "Birchwell Software", "Pinecrest Labs", "Head of Revenue Operations"].every((x) => f.text.includes(x)), f.text.slice(0, 1500));
        check(`${n} at ${w}: the example in the box is how the links look`, f.like === W.LINK_LIKE.rn, f.like);
        check(`${n} at ${w}: no month is asked for that the page has, and "Fractional RevOps" is said once a card`, !/Add (the end date|its dates|the month)/.test(f.text) && !/Fractional RevOps\s+RevOps/.test(f.text), f.text.slice(0, 1500));
        check(`${n} at ${w}: none of it is in what is saved before Looks right`, !f.drafts.some((d) => /Alderbrook|Birchwell/.test(d)), f.drafts);
        await f.close();
        const o = await go("NONE", "rn", LINK, w, "other");
        check(`${n} at ${w}: another person's profile adds nothing and says so`, o.text.includes("That Revenue Nomad profile has another name on it. Add your clients.") && !/Alderbrook|Birchwell/.test(o.text), o.text.slice(0, 900));
        await o.close();
        page = { first: "Dana", last: "Whitfield" };
        const you = await go("SHORT", "rn", LINK, w, "ask", "[data-link-ask]");
        const asks = you.p.locator("[data-link-ask]");
        check(`${n} at ${w}: a name that only fits asks one question with two buttons, and lists nothing`, (await asks.innerText()).replace(/\s+/g, " ").trim() === `${W.LINK_ASK.title} Dana Whitfield RevOps ${W.LINK_ASK.yes} ${W.LINK_ASK.no}` && !/Alderbrook|Birchwell/.test(you.text), await asks.innerText());
        await asks.getByRole("button", { name: w === 1440 ? W.LINK_ASK.yes : W.LINK_ASK.no }).click();
        await you.p.getByText(w === 1440 ? "Alderbrook Labs" : W.LINK_SAID.other).first().waitFor();
        check(`${n} at ${w}: ${w === 1440 ? "yes lists the clients" : "not me lists none and says why"}`, w === 1440 || !/Alderbrook|Birchwell/.test(await you.p.locator("body").innerText()));
        await you.close();
        page = {};
        const l = await go("NONE", "linkedin", "linkedin.com/in/renee-oduya", w, "nothing");
        check(`${n} at ${w}: a LinkedIn link that matches nothing says so`, l.text.includes("Merlin found no clients for that link. Add your clients."), l.text.slice(0, 900));
        await l.close();
      }
      kill();
      await new Promise((r) => (sv.exitCode !== null ? r(0) : sv.once("exit", r)));
    }
    await browser.close();
  }
}
mock.close();
out(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
