/**
 * The two-page case studies (RN_CASES, lib/cases; owner, 2026-12-28).
 *
 *   npx tsx scripts/test-cases.mts        CASES_PORT for the served part, SHOTS_DIR for pictures
 *
 * On a made-up Merlin (scripts/pulseRig.mts): Vera Tran, on the trial, and Frankie Free, whose trial ended.
 *  1. Off: every route, tool and page answers as before.
 *  2. The interview: each answer saved, what is missing asked, nothing made up, a figure and a quote each with its source.
 *  3. The client: named by default, their site read once the page is made, and hidden everywhere at one tap (links, the color,
 *     the logo, proposals in progress and proposals already sent).
 *  4. Plans: Free makes one through the questions, and links, drafts and the connector stay on Pro.
 *  5. Claude or ChatGPT: the steps, a saved draft, what breaks a rule left out and named, and the client never named by an app.
 *  6. The page a buyer opens, the booking link, the PDF.
 *  7. Privacy: nothing in admin, the export or the log, and nothing of another member's.
 *     And from a Revenue Nomad profile: offered only while it shows something unused, read only at a tap, Free makes one.
 *  8. Served, at 390 and 1440: the start, the 6 questions, the page, page 2, a link, the public page, the bank.
 */
import fs, { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { FULL_PAGE, LOGO } from "./caseRig.mts";
import { WEB, call, catchLog, check, count, findPlaywright, logged, newDir, ownEnv, refused, say, shotsDir, startApp, tok, writeData } from "./pulseRig.mts";

/* A made-up Revenue Nomad profile, as such a page is: three jobs, two of them reviewed. */
const rnJob = (id: string, company: string, more: Record<string, unknown>) => ({ id, is_company_anonymous: false, company_name: company, company_website: null, role_held: "Fractional VP Sales", industry_label: "SaaS", company_revenue_bucket: "1m_5m", start_date: "2025-03-01", end_date: "2025-12-31", is_currently_active: false, context: "Two founders sold every deal, with no written process.", actions_taken: "Wrote the sales process and set a weekly forecast. Hired the first two account executives.", outcomes: "", tag_labels: [], verification_request: null, ...more });
const rnReview = (id: string, by: string, title: string, words: string) => ({ review_request_id: id, reviewer_name: by, reviewer_title: title, would_hire_again: true, overall_rating: 5, written_note: words, submitted_at: "2026-09-08T10:00:00.000Z" });
const RN_JOBS = [
  rnJob("j1", "Alderbrook Labs", { outcomes: "Generated the first 20 inbound leads. Win rate went from 22% to 31%.", verification_request: { id: "q1" } }),
  rnJob("j2", "Birchwell Software", { start_date: "2024-07-01", end_date: "2025-01-31", outcomes: "Bookings rose 51%.", verification_request: { id: "q2" } }),
  rnJob("j3", "Harborline Data", { start_date: "2023-01-01", end_date: "2024-03-31" }),
];
const RN_WORDS_1 = "Dana built a sales process that our whole team still uses every week.";
let rnMore = 0;
const RN_PAGE = () => `<html><body><script>self.__next_f.push([1,${JSON.stringify(`1:${JSON.stringify({ engagements: RN_JOBS.map((j) => (rnMore && j.id === "j3" ? { ...j, verification_request: { id: "q3" } } : j)), reviews: [rnReview("q1", "Renee Oduya", "COO", RN_WORDS_1), rnReview("q2", "Marcus Bell", "Founder", "Dana brought a clear process and doubled the pace of our sales team."), ...(rnMore ? [rnReview("q3", "Vera Tran", "CEO", "Dana gave our sales team a forecast that people trust.")] : [])] })}\n`)}])</script></body></html>`;
const rnRec = (reviews = 2) => ({ at: new Date().toISOString(), found: true, data: { roleCategory: null, headline: null, industries: [], rate: null, availability: null, reputation: null, profileUrl: "https://revenuenomad.com/operators/dana-made-up", reviews, engagements: RN_JOBS.map((j) => ({ company: j.company_name, role: j.role_held, start: j.start_date.slice(0, 7), end: j.end_date.slice(0, 7), current: false, anon: false })) } });
const rnEnv = () => ({ RN_PLATFORM: "1", REVENUE_NOMAD_API_KEY: "0123456789abcdef".repeat(4), RN_PLATFORM_BASE: `http://127.0.0.1:${SITE}` });

/* The client's own website, on this machine. */
const asked: string[] = [];
const looked: string[] = [];
let rnVera = false;
const site = createServer((req, res) => {
  asked.push(`${req.headers.host} ${req.url}`);
  if (req.url?.startsWith("/api/v1/integrations/operators/lookup")) {
    looked.push(decodeURIComponent(req.url));
    const op = /email=vera/.test(decodeURIComponent(req.url)) && rnVera ? { found: true, profile: { profile_url: "https://revenuenomad.com/operators/dana-made-up" }, engagements: RN_JOBS.map((j) => ({ company: j.company_name, role: j.role_held, start_date: j.start_date, end_date: j.end_date, is_current: false })), review_summary: { count: 2 } } : null;
    return void res.writeHead(op ? 200 : 404, { "content-type": "application/json" }).end(JSON.stringify(op ?? { message: "not found" }));
  }
  if (req.url?.startsWith("/operators/")) return void res.writeHead(200, { "content-type": "text/html" }).end(RN_PAGE());
  if (req.url === "/robots.txt") return void res.writeHead(404).end();
  if (req.url === "/icon.svg") return void res.writeHead(200, { "content-type": "image/svg+xml" }).end(Buffer.from(LOGO.split(",")[1], "base64"));
  res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html><head><title>Larkfield Energy</title><meta name="theme-color" content="#1f5f4a"><link rel="icon" type="image/svg+xml" href="/icon.svg"></head><body>Solar for schools</body></html>`);
});
await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
const SITE = String((site.address() as AddressInfo).port);

const dir = newDir("cases");
// The made-up client's website is this machine, here and in the app started below. Everything else resolves as always.
const dnsFile = path.join(dir, "dns.cjs");
writeFileSync(dnsFile, `const d = require("node:dns/promises"); const was = d.lookup; d.lookup = (h, o) => (/(^|\\.)larkfield\\.example$/.test(h) ? Promise.resolve(o && o.all ? [{ address: "127.0.0.1", family: 4 }] : { address: "127.0.0.1", family: 4 }) : was(h, o)); require("node:module").syncBuiltinESMExports();`);
createRequire(import.meta.url)(dnsFile);
writeData(dir);
ownEnv(dir);
delete process.env.RN_CASES;
process.env.RN_ABOUT_TEST_PORT = SITE;
process.env.RN_PROPOSALS3 = "on";
Object.assign(process.env, rnEnv());
catchLog();

const T = await import("../lib/table");
const S = await import("../lib/cases/store");
const PA = await import("../lib/cases/paper");
const CS = await import("../lib/caseShare/store");
const E = await import("../lib/evidence/store");
const M = await import("../lib/mcp/evidence");
const P3 = await import("../lib/proposals/p3/server");
const { docAsPrinted } = await import("../lib/evidence/printed");
const R = await import("../app/api/cases/route");
const PDF = await import("../app/api/cases/pdf/route");
const { POLICY } = await import("../lib/policy/core");
const { CASE_LIMITS } = await import("../lib/cases/types");
const V = tok("vera");
const NOW = Date.now();
const json = (x: unknown) => JSON.stringify(x);
const seedOf = () => T.loadSeed();
const ctx = async (id: string, app = "Claude") => ({ member: (await T.memberForToken(tok(id)))!, origin: "https://post.example.com", app, cases: T.casesFor(await T.loadState(), `mem_${id}`) }) as never;
const LARK = /larkfield/i;

async function inProcess() {
  say("\n1. Off");
  check("the routes are not there", (await call(R.POST, { op: "save", client: { name: "Juniper Field" } }, "vera")).status === 404 && (await call(PDF.POST, { id: "x" }, "vera")).status === 404);
  check("the member's app is told nothing of it", !json(await T.buildView(V)).includes('"cases":true'));
  const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
  const toolsNow = async () => {
    const srv = new McpServer({ name: "t", version: "1" });
    M.registerEvidenceTools(srv, await ctx("vera"), (async (_c: unknown, w: () => Promise<unknown>) => w()) as never);
    return (srv as unknown as { _registeredTools: Record<string, { description?: string; inputSchema?: { shape?: Record<string, unknown> } }> })._registeredTools;
  };
  const offTools = await toolsNow();
  check("no steps tool, and save_evidence_case has no page fields", !offTools.case_study_steps && !json(Object.keys(offTools.save_evidence_case.inputSchema?.shape ?? {})).includes("still_running"));

  process.env.RN_CASES = "1";
  say("\n2. The interview");
  let v = await S.listCases(V, {}, NOW);
  check("their past clients are listed, the newest first, none with a case study", v.can === "all" && !v.cases.length && v.clients.length === 3 && v.clients.every((c) => !c.caseId) && v.clients[2].name === "Dunmere Freight", v.clients);
  check("an internal id is in none of it", !/"(c|e)_(lark|copper|dun)"/.test(json(v)));
  const lark = v.clients.find((c) => c.name === "Larkfield Energy")!;
  check("no client, no case study", !!(await refused(S.saveStudy(V, { client: { name: "  " } }, {}, NOW))));
  let r = await S.saveStudy(V, { client: { seatId: lark.seatId }, at: 2 }, {}, NOW);
  const id = r.id;
  check("a picked client brings their role and dates", r.at === "going" && r.c.clientName === "Larkfield Energy" && r.c.role === "Fractional VP Sales" && r.c.start === "2026-01" && r.c.end === "Ongoing" && r.c.page.at === 2, r.c);
  check("the client shows by name from the start, and their website is not read yet", r.c.clientNamed === true && !r.c.page.asked);
  check("what is missing is asked: what was wrong, what they did, a result", json(r.gaps.map((g) => g.k).sort()) === json(["did", "result", "wrong"]), r.gaps);
  check("it can't be marked ready while a question is left", (await refused(S.readyStudy(V, id, {}, NOW)))?.status === 409);
  check("the end can't be before the start, and nothing changed", !!(await refused(S.saveStudy(V, { id, start: "2026-05", end: "2025-01" }, {}, NOW))) && (await S.listCases(V, {}, NOW)).cases[0].c.start === "2026-01");
  r = await S.saveStudy(V, { id, wrong: ["Founders closed every deal", "Deals stalled after the quote"], did: ["Wrote the sales process", "Hired reps"], at: 5 }, {}, NOW);
  check("each tap is its own short statement", r.c.answers.problem === "Founders closed every deal. Deals stalled after the quote." && r.c.answers.did === "Wrote the sales process. Hired reps.", r.c.answers);
  {
    const { headOf, sourceLine } = await import("../lib/cases/paper");
    const src = sourceLine([{ k: "Win rate", src: { kind: "crm" } }, { k: "Revenue", src: { kind: "books" } }], "Larkfield Energy", "Vera");
    check("...so is where each figure is from", src === "Win rate comes from Larkfield Energy’s CRM. Revenue comes from its books.", src);
    const head = headOf({ client: "Larkfield Energy", nums: [], now: "the team follows one process", role: "" });
    check("...and a headline in words", head === "The team follows one process at Larkfield Energy", head);
    // Owner, Dec 29, 2026: "stop mocking text with the statement comma statement". Quoted examples of what not to write don't count.
    const { readFileSync, readdirSync } = await import("node:fs");
    const dir = "app/post/ui3/work/evidence/cases";
    const files = [...readdirSync(dir).filter((f) => /\.tsx?$/.test(f)).map((f) => `${dir}/${f}`), "app/post/ui3/work/evidence/share/BuyerSheet.tsx", "app/post/ui3/work/evidence/share/ShareSheet.tsx", "app/c/Paper.tsx", "lib/cases/pdf.ts", "lib/cases/store.ts", "lib/caseShare/types.ts"];
    const two = files.flatMap((f) => readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*(\/\/|\/?\*|\{?\/\*)/.test(l)).flatMap((l) => [...l.replace(/\/[/*].*$/, "").matchAll(/["`>]([A-Z][^"`<>]*[a-z}], (?:and|so|not|but|then) [a-z$][^"`<>]*)["`<]/g)].map((m) => `${f}: ${m[1]}`)));
    check("no line on these screens is two statements joined by a comma", !two.length, two);
  }
  r = await S.saveStudy(V, { id, nums: [{ k: "Win rate", before: "", after: "31%" }] }, {}, NOW);
  check("a number with no before and no source: both are asked", json(r.gaps.map((g) => g.k).sort()) === json(["before", "source"]), r.gaps);
  r = await S.saveStudy(V, { id, nums: [{ k: "Win rate", before: "18%", after: "31%", src: { kind: "crm" } }, { k: "Days to close", before: "", after: "58", noBefore: true, src: { kind: "crm" } }] }, {}, NOW);
  check("a before they don't know is left out, and not asked again", !r.gaps.length, r.gaps);
  r = await S.saveStudy(V, { id, quote: { text: "Vera gave Larkfield a sales team that runs without me.", by: "", title: "" } }, {}, NOW);
  check("a quote with nobody behind it is asked about", r.gaps.some((g) => g.k === "quoteBy"));
  r = await S.saveStudy(V, { id, quote: { text: "Vera gave Larkfield a sales team that runs without me.", by: "Marcus Bell", title: "CEO", src: { kind: "member" } } }, {}, NOW);
  check("too many of anything is cut to the limit the screen names", (await S.saveStudy(V, { id, wrong: Array.from({ length: 9 }, (_, i) => `Thing ${i} was wrong`) }, {}, NOW)).c.page.wrong!.length === CASE_LIMITS.wrong);
  r = await S.saveStudy(V, { id, wrong: ["Founders closed every deal", "Deals stalled after the quote"], at: 7 }, {}, NOW);
  r = await S.readyStudy(V, id, {}, NOW);
  check("ready, and the interview's place is forgotten", r.at === "ready" && r.c.page.at === undefined);
  const paper = async (cid: string) => {
    const [seed, s] = [await seedOf(), await T.loadState()];
    return S.paperFor(seed, s, (await T.memberForToken(V))!, s.evidence!.mem_vera.find((c) => c.id === cid)!);
  };
  await S.nameClient(V, id, false, {}, NOW);
  let p = await paper(id);
  check("hidden: the client is nowhere on the page, in the quote included, and the quote is their title's", !LARK.test(json(p)) && !json(p).includes("Marcus") && p.logo === null, p);
  check("every number on the page is one they typed", (json({ h: p.head, n: p.nums.map((n) => [n.k, n.before, n.after]) }).match(/\d+/g) ?? []).every((n) => ["18", "31", "58"].includes(n)), p);

  check("  its headline is the number's own sentence, and the source is the client's", p.head === "Win rate went from 18% to 31%" && /from the client’s CRM/.test(p.src), [p.head, p.src]);
  const head = (o: Partial<Parameters<typeof PA.headOf>[0]>) => PA.headOf({ client: "A freight carrier", nums: [], now: "", role: "", hidden: true, ...o });
  const num = (k: string, before: string, after: string, change?: string) => ({ nums: [{ k, before, after, ...(change ? { change } : {}) }] });
  check(
    "headlines read well with a hidden client",
    head(num("Member plans sold a month", "35", "110")) === "Member plans sold a month went from 35 to 110" &&
      head(num("Hours to a quote", "", "4")) === "Quotes go out in 4 hours" && head(num("Days to first result", "", "1 day")) === "1 day to first result" && head(num("Win rate", "", "31%")) === "Win rate came to 31%" &&
      head(num("Revenue", "", "", "up 45%")) === "Revenue went up 45%" && head({ now: "the team runs without the owner" }) === "The team runs without the owner" && head({ role: "Fractional CFO", client: "A client company" }) === "Fractional CFO",
  );
  check("  and with a named one", head({ ...num("Hours to a quote", "", "4"), client: "Dunmere Freight", hidden: false }) === "Quotes go out in 4 hours at Dunmere Freight" && head({ ...num("Win rate", "18%", "31%"), client: "Norwood Dental", hidden: false }) === "Norwood Dental’s win rate went from 18% to 31%");
  const colors = ["app/c/paper.css", "app/c/Paper.tsx", "lib/cases/pdf.ts", "app/post/ui3/work/evidence/cases/cases.css"].flatMap((f) => fs.readFileSync(f, "utf8").match(/#[0-9a-f]{6}/gi) ?? []);
  const beige = colors.filter((x) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)); return r > 200 && g > 190 && r >= g && b < g; });
  // The start page's gold card is the owner's (approved Dec 31, 2026), once.
  const others = beige.filter((x) => x !== "#fbdc92");
  check("no beige anywhere: the paper, its lines, its bars, the PDF and Merlin's screens around it", !others.length && beige.length - others.length <= 1, beige);

  say("\n3. The client named, then hidden everywhere");
  check("a hidden client's site is not read", !asked.length, asked);
  r = await S.nameClient(V, id, true, {}, NOW);
  check("named: their site is read, and its color and logo are on the page", r.c.clientNamed && r.c.page.brand?.domain === "larkfield.example" && !!r.c.page.brand.c && !!r.c.page.brand.logo && asked.length > 0, r.c.page.brand ?? asked);
  check("only the site's address was asked, nothing about the member", !asked.some((x) => /vera|mem_/i.test(x)));
  p = await paper(id);
  check("the page names them", p.client === "Larkfield Energy" && !!p.logo && json(p).includes("Marcus Bell"));
  const link = await CS.createLink(V, { caseId: id, name: "Dana Whitfield", company: "Millbrook AI" }, {}, NOW);
  const slug = link.url.split("/c/")[1];
  const pg = await CS.casePage(slug, NOW);
  check("a link opens the two-page design", pg.status === "ok" && LARK.test(json(pg)) && json(pg).includes("Win rate"), pg);
  check("the public page gives no id and nothing about the buyer", !/mem_vera|"ev_|Whitfield/.test(json(pg)), json(pg).match(/.{30}(mem_vera|"ev_|Whitfield).{30}/)?.[0]);
  // A proposal in progress, and one already sent.
  const pr = await P3.blank3(V, { companyName: "Millbrook AI" }, "https://post.example.com", NOW);
  await P3.patch3(V, pr.proposal.id, { proof: [id] }, "https://post.example.com", NOW);
  const proofNow = async () => (await T.loadState()).proposals!.find((x) => x.id === pr.proposal.id)!.p3!.proof;
  const named = await proofNow();
  check("a proposal has it as a designed block", named[0]?.paper?.client === "Larkfield Energy" && named[0].paper.nums.length === 2, named);
  const frozen = { blocks: [], p3: { proof: structuredClone(named), blocks: [] } } as never;
  const opened = async (to = {}) => docAsPrinted(await seedOf(), await T.loadState(), "mem_vera", structuredClone(frozen), to);
  check("  and a sent one reads the same while they are named", json(await opened()) === json(frozen));
  r = await S.nameClient(V, id, false, {}, NOW);
  check("hidden: the color and the logo are gone", !r.c.clientNamed && !r.c.page.brand);
  const old = await CS.casePage(slug, NOW);
  const now = (await CS.listLinks(V, id, {}, NOW)).links[0];
  const pg2 = await CS.casePage(now.url.split("/c/")[1], NOW);
  check("  the link hides them too", !LARK.test(json(old)) && pg2.status === "ok" && !LARK.test(json(pg2)) && !json(pg2).includes("Marcus"), pg2);
  check("  the proposal in progress", !LARK.test(json(await proofNow())) && !json(await proofNow()).includes("Marcus") && (await proofNow())[0].paper!.logo === null, await proofNow());
  check("  the proposal already sent, each time it opens", !LARK.test(json(await opened())) && !json(await opened()).includes("Marcus"), await opened());
  check("  except in one that is to them", LARK.test(json(await opened({ name: "Larkfield Energy" }))));
  process.env.RN_CASES = "";
  check("  with the switch off a sent proposal is left as it was", json(await opened()) === json(frozen));
  process.env.RN_CASES = "1";
  const dun = v.clients.find((c) => c.name === "Dunmere Freight")!;
  await S.nameClient(V, id, true, {}, NOW);
  r = await S.saveStudy(V, { id, client: { seatId: dun.seatId } }, {}, NOW);
  check("another client on the same case study: nothing of the first one stays", r.c.clientName === "Dunmere Freight" && r.c.clientNamed && !r.c.page.brand && !r.c.page.does);
  check("  and no link of it still says the first one's name", !(await CS.listLinks(V, id, {}, NOW)).links.some((l) => LARK.test(l.url)));
  await S.nameClient(V, id, false, {}, NOW);
  r = await S.saveStudy(V, { id, client: { name: "Juniper Field" } }, {}, NOW);
  check("a member who hid the client keeps it hidden through a change of client", !r.c.clientNamed);
  await S.saveStudy(V, { id, client: { seatId: lark.seatId }, quote: { text: "Vera gave Larkfield a sales team that runs without me.", by: "Marcus Bell", title: "CEO" } }, {}, NOW);
  await S.readyStudy(V, id, {}, NOW);
  r = await S.saveStudy(V, { client: { name: "Kestrel Bio" } }, {}, NOW);
  check("a client Merlin has no record of is taken as typed, and is not on Merlin before the case is finished", r.c.clientName === "Kestrel Bio" && !json((await T.loadState()).companies ?? {}).includes("Kestrel"), r.c);
  await S.removeStudy(V, r.id);
  // A quote from a Revenue Nomad review: only what is public there.
  const rv = (await S.saveStudy(V, { client: { name: "Harborline Data" }, quote: { text: "Vera fixed our forecast.", by: "Renee Oduya", title: "COO" } }, {}, NOW)).id;
  const REV = { text: "Vera fixed our forecast, and the board trusts it now.", by: "Renee Oduya", title: "COO", on: "2026-11-02", again: true };
  const quoteNow = async () => (await S.listCases(V, {}, NOW)).cases.find((c) => c.id === rv)!.c.quote;
  await T.tableInternals.mutate((s) => {
    const c = s.evidence!.mem_vera.find((x) => x.id === rv)!;
    c.quote = { text: REV.text, by: REV.by, title: REV.title, where: "" };
    c.rn = { key: "k", readAt: new Date(NOW).toISOString(), review: REV };
  });
  check("a Revenue Nomad review: the reviewer's words can be cut shorter, their title stays the public one", (await S.saveStudy(V, { id: rv, quote: { text: "the board trusts it now", by: "Renee Oduya", title: "Chief of Staff" } }, {}, NOW)).c.quote?.title === "COO");
  check("  new words under the reviewer's name are refused, and nothing changes", /own words/.test((await refused(S.saveStudy(V, { id: rv, quote: { text: "Vera doubled our revenue.", by: "renee oduya", title: "COO" } }, {}, NOW)))?.message ?? "") && (await quoteNow())?.text === "the board trusts it now");
  await M.saveEvidenceTool(await ctx("vera"), { case_id: rv, quote: "Vera doubled our revenue.", quote_by: "Renee Oduya", quote_title: "CEO" } as never);
  check("  and an app that sends new ones leaves the review as it stands", json(await quoteNow()).includes(REV.text) && (await quoteNow())?.title === "COO", await quoteNow());
  check("  someone else's words are taken as typed", (await S.saveStudy(V, { id: rv, quote: { text: "The team follows one plan.", by: "Dana Whitfield", title: "CEO" } }, {}, NOW)).c.quote?.by === "Dana Whitfield");
  await S.saveStudy(V, { id: rv, quote: { text: REV.text, by: REV.by, title: REV.title } }, {}, NOW);
  check("  another client on the case: the review goes", !(await S.saveStudy(V, { id: rv, client: { name: "Juniper Field" } }, {}, NOW)).c.quote);
  await S.removeStudy(V, rv);
  await S.saveStudy(V, { id, notes: false }, {}, NOW);
  check("kept out of drafts when they say so", (await S.listCases(V, {}, NOW)).cases[0].c.page.notes === false);
  await S.saveStudy(V, { id, notes: true }, {}, NOW);

  say("\n3b. A client typed here goes on Merlin");
  const on = async (name: string) => (await T.loadState()).companies.filter((c) => c.name === name);
  const siteOf = async (cid: string) => (await T.loadState()).values[`${cid}|website`] ?? Object.entries((await T.loadState()).values).find(([k]) => k.includes(cid) && k.includes("website"))?.[1];
  const TOLD = { wrong: ["Leads got no reply"], did: ["Fixed the CRM"], now: "Every lead gets a reply" };
  const typed = async (name: string, site?: string, t = V) => (await S.saveStudy(t, { client: { name, ...(site ? { site } : {}) }, ...TOLD }, {}, NOW)).id;
  const drop = async (...ids: string[]) => { for (const x of ids) await S.removeStudy(V, x); };
  const mb = await typed("Quillfern Press", "https://www.quillfern.example/about");
  check("while the case waits for its check, nothing is added", !(await on("Quillfern Press")).length);
  await S.readyStudy(V, mb, {}, NOW);
  const co = await on("Quillfern Press");
  check("finished, its client is a company with no author and only the day", co.length === 1 && co[0].by === T.UNNAMED_MEMBER && /T00:00:00\.000Z$/.test(co[0].at) && json(Object.keys(co[0]).sort()) === json(["at", "by", "id", "name"]), co);
  const w = await siteOf(co[0].id);
  check("  with its website, given by nobody", /quillfern\.example/.test(w?.value ?? "") && w?.by === T.UNNAMED_MEMBER && /T00:00:00\.000Z$/.test(w.at), w);
  const raw = (await T.loadState()) as unknown as Record<string, unknown>;
  const elsewhere = json({ ...raw, evidence: null, companies: (raw.companies as { id: string }[]).filter((c) => c.id !== co[0].id), values: Object.fromEntries(Object.entries(raw.values as object).filter(([k]) => !k.includes(co[0].id))) });
  check("  no other fact, credit, seat or follow has its name or id, and the case itself does not hold the id", !elsewhere.includes("Quillfern Press") && !elsewhere.includes(co[0].id) && !json(raw.evidence).includes(co[0].id) && Object.keys(raw.values as object).filter((k) => k.includes(co[0].id)).length === 1, Object.entries({ ...raw, companies: null }).filter(([, x]) => json(x ?? null).includes("Quillfern Press") || json(x ?? null).includes(co[0].id)).map(([k, x]) => [k, json(x).slice(Math.max(0, json(x).search(/Quillfern Press/) - 80)).slice(0, 200)]));
  const Own = await import("../lib/ownNames");
  const mineHas = async (t: string) => (await Own.ownNamesFor(t, NOW))?.find((x) => x.name === "Quillfern Press");
  check("  its member finds it in their own search and it opens, though the case doesn't say which it is", !!(await mineHas(V))?.company && !!(await mineHas(V))?.case, await mineHas(V));
  check("  and nobody else's own names have it", !(await mineHas(tok("dana"))));
  for (const who of ["dana", "admin"]) {
    const seen = (await T.buildView(tok(who), { fresh: true })) as unknown as { companies: { name: string }[] };
    const theirs = seen.companies.filter((c) => c.name === "Quillfern Press");
    const vera = json(theirs).includes("mem_vera") || json(theirs).includes("Vera Tran");
    check(`  ${who === "admin" ? "an admin" : "another member"} is not told who typed it, nor when it was named`, !vera && !json(seen).includes(T.UNNAMED_MEMBER) && !json(seen).includes('"named":["') && !json(seen).includes("Leads got no reply") && (who !== "admin" || theirs.length === 1), theirs);
  }
  check("  nor is anything of it in the log or the admin's export of members", !logged.some((x) => /quillfern/i.test(x)) && !json(await T.exportState()).includes('"named":["'));
  await T.tableInternals.mutate((s) => void (s.companies = s.companies.filter((c) => c.name !== "Quillfern Press")));
  await S.saveStudy(V, { id: mb, headline: "Every lead gets a reply" }, {}, NOW);
  check("  one that an admin took off is not put back by another change to the case", !(await on("Quillfern Press")).length);

  const pc = await typed("Pinecrest Labs", "pinecrest.example");
  await S.nameClient(V, pc, false, {}, NOW);
  await S.readyStudy(V, pc, {}, NOW);
  await S.saveStudy(V, { id: pc, client: { name: "Pinecrest Labs", site: "pinecrest-labs.example" } }, {}, NOW);
  await E.saveCase(V, { id: pc, role: "Fractional VP Sales" } as never, {}, NOW);
  check("with the client's name hidden, nothing is added", !(await on("Pinecrest Labs")).length && !json((await T.loadState()).values).includes("pinecrest"));
  await S.nameClient(V, pc, true, {}, NOW);
  check("  shown again, it is", (await on("Pinecrest Labs")).length === 1);
  await S.nameClient(V, pc, false, {}, NOW);
  await S.nameClient(V, pc, true, {}, NOW);
  check("  once, however often it is hidden and shown", (await on("Pinecrest Labs")).length === 1);
  await S.saveStudy(V, { id: pc, client: { name: "Kestrel Bio" } }, {}, NOW);
  check("another client on a finished case is added too", (await on("Kestrel Bio")).length === 1 && !(await siteOf((await on("Kestrel Bio"))[0].id)));
  for (const odd of ["Client A", "TBD"]) {
    await S.saveStudy(V, { id: pc, client: { name: odd } }, {}, NOW);
    check(`  "${odd}" is no company: it stays the member's alone`, !(await on(odd)).length && (await S.listCases(V, {}, NOW)).cases.find((c) => c.id === pc)!.c.clientName === odd);
  }
  const many = (await T.loadState()).companies.length;
  await S.saveStudy(V, { id: pc, client: { name: "Harborline Data" } }, {}, NOW);
  await S.saveStudy(V, { id: pc, client: { name: "harborline data" } }, {}, NOW);
  check("  one Merlin has is not added again", (await T.loadState()).companies.filter((c) => /^harborline data$/i.test(c.name)).length <= 1 && (await T.loadState()).companies.length <= many + 1);
  const { namedToday } = await import("../lib/cases/named");
  const times = async () => (await T.loadState()).profiles.mem_vera?.named ?? [];
  check("  the day's count has times only, and drops them a day later", (await times()).length >= 3 && (await times()).every((x) => /^\d{4}-/.test(x)) && namedToday(await T.loadState(), "mem_vera", NOW) === (await times()).length && namedToday(await T.loadState(), "mem_vera", NOW + 25 * 3_600_000) === 0, await times());
  const kept = await times();
  await T.tableInternals.mutate((s) => void (s.profiles.mem_vera!.named = Array(149).fill(new Date(NOW).toISOString())));
  await S.saveStudy(V, { id: pc, client: { name: "Quillfern Tools" } }, {}, NOW);
  await S.saveStudy(V, { id: pc, client: { name: "Quillfern Works" } }, {}, NOW);
  check("  the 150th fact of a day is added, and past it the name is taken and stays theirs", (await on("Quillfern Tools")).length === 1 && !(await on("Quillfern Works")).length && (await S.listCases(V, {}, NOW)).cases.find((c) => c.id === pc)!.c.clientName === "Quillfern Works");
  // One day's limit for both places a client is named (lib/moneyStore.ts, lib/cases/named.ts), and the facts they add count too.
  const Mo = await import("../lib/moneyStore");
  Object.assign(process.env, { RN_PIPE2: "1", RN_MONEY: "1" });
  const clock = Date.now();
  const room = (n: number) => T.tableInternals.mutate((s) => void (s.profiles.mem_vera!.named = Array(150 - n).fill(new Date(clock).toISOString())));
  const inMoney = async (name: string) => (await Mo.moneyTap(V, { op: "addClient", name, term: { kind: "retainer", amount: "$4,000" } }))?.ok === true;
  await room(2);
  const inOrder = [await inMoney("Tarrowby Works"), namedToday(await T.loadState(), "mem_vera", clock)];
  await S.saveStudy(V, { id: pc, client: { name: "Tarrowby Tools" } }, {}, clock);
  check("one named in Money and one on a case study take the day's last two places", inOrder[0] === true && inOrder[1] === 149 && (await on("Tarrowby Works")).length === 1 && (await on("Tarrowby Tools")).length === 1 && namedToday(await T.loadState(), "mem_vera", clock) === 150, inOrder);
  await S.saveStudy(V, { id: pc, client: { name: "Tarrowby Mills" } }, {}, clock);
  check("  past it neither adds one, and both names stay the member's own", (await inMoney("Tarrowby Farms")) && !(await on("Tarrowby Mills")).length && !(await on("Tarrowby Farms")).length && JSON.stringify((await T.loadState()).money!.mem_vera).includes("Tarrowby Farms"));
  await room(1);
  await S.saveStudy(V, { id: pc, client: { name: "Tarrowby Rail" } }, {}, clock);
  check("  the other way round: the case study takes the last place, and Money adds none", (await on("Tarrowby Rail")).length === 1 && (await inMoney("Tarrowby Glass")) && !(await on("Tarrowby Glass")).length);
  check("  Money keeps no count of its own", !("named" in (await T.loadState()).money!.mem_vera));
  await Mo.moneyTick(clock + 25 * 3_600_000);
  check("  a day later the times are gone by themselves", !(await T.loadState()).profiles.mem_vera?.named);
  await T.tableInternals.mutate((s) => void (delete s.money!.mem_vera));
  for (const k of ["RN_PIPE2", "RN_MONEY"]) delete process.env[k];
  await T.tableInternals.mutate((s) => void (s.profiles.mem_vera!.named = kept));
  const by = await M.saveEvidenceTool(await ctx("vera"), { client_name: "Fernhollow Works", problem: "Leads got no reply.", what_i_did: "Fixed the CRM.", results: [{ label: "Replies in a day", before: "10", after: "90", unit: "%", source: { kind: "report", what: "Your May report", when: "2026-05" } }] } as never);
  const fh = (await S.listCases(V, {}, NOW)).cases.find((c) => c.c.clientName === "Fernhollow Works")!;
  check("one their Claude saved waits for the member's check", by.saved === true && !(await on("Fernhollow Works")).length);
  if (!fh.gaps.length) await S.readyStudy(V, fh.id, {}, NOW);
  check("  and is added once they checked it", (await on("Fernhollow Works")).length === 1, fh.gaps);
  delete process.env.RN_CASES;
  await E.saveCase(V, { id: pc, clientName: "Tallowby Systems", clientNamed: true } as never, {}, NOW);
  check("  with the switch off, nothing is ever added", !(await on("Tallowby Systems")).length);
  process.env.RN_CASES = "1";
  await drop(mb, pc, fh.id);

  say("\n4. Plans");
  const F = tok("free");
  v = await S.listCases(F, {}, NOW);
  check("Free: one, and the page says so", v.can === "one" && /one case study/.test(v.plan?.line ?? "") && !!v.plan?.href, v.plan);
  let f = await S.saveStudy(F, { client: { name: "Norwood Dental" }, wrong: ["Leads got no reply"], did: ["Fixed the CRM"], now: "Every lead gets a reply" }, {}, NOW);
  f = await S.readyStudy(F, f.id, {}, NOW);
  check("  made and ready with no number, as they told it", f.at === "ready");
  const second = await refused(S.saveStudy(F, { client: { name: "Pinecrest Labs" } }, {}, NOW));
  check("  a second one is on Pro, said in one sentence", !!second && /one case study/.test(second.message), second);
  check("  its PDF is theirs", (await S.pdfOf(F, f.id, {}, NOW)).bytes.length > 5000);
  check("  a link is on Pro", !!(await refused(CS.createLink(F, { caseId: f.id, name: "Dana" }, {}, NOW))));
  check("  and so is the connector", (await M.caseStepsTool(await ctx("free"))).can_use === false && (await M.saveEvidenceTool(await ctx("free"), { client_name: "Pinecrest Labs" })).can_use === false);
  check("another member's case study can't be read, changed or removed", !!(await refused(S.saveStudy(F, { id, role: "x" }, {}, NOW))) && !!(await refused(S.readyStudy(F, id))) && !!(await refused(S.removeStudy(F, id))) && !!(await refused(S.nameClient(F, id, true))) && !!(await refused(S.pdfOf(F, id))));

  say("\n5. Claude or ChatGPT");
  const onTools = await toolsNow();
  const words = `${onTools.case_study_steps?.description} ${onTools.save_evidence_case.description}`;
  check("the steps tool is there, and tells no app to look in chats, memory or email", !!onTools.case_study_steps && !/(search|look|read|check|go) (in|through|at|your|the member's) ?(past|chat|memory|conversation|email|inbox)/i.test(words), words);
  const st = await M.caseStepsTool(await ctx("vera", "ChatGPT"));
  check("the steps: the fields, the rules and the past clients with none yet", st.can_use === true && !LARK.test(json(st.past_clients_without_a_case)) && json(st).includes("Coppervale Health"), st);
  check("  no credit, no look in chats or memory", !/memory|past chats|inbox/i.test(json(st)));
  const sv = await M.saveEvidenceTool(await ctx("vera"), {
    client_name: "Coppervale Health", client_does: "Home care for older adults", start: "2026-05", end: "Ongoing", problem: "Referrals went unanswered for days.", what_i_did: "Built one intake team.",
    results: [{ label: "Referrals answered in a day", before: "40", after: "92", unit: "%", source: { kind: "report", what: "Your May report", when: "2026-05" } }, { label: "New patients", after: "58" }],
    headline: "Referrals answered in a day went from 40% to 92%", chart: { kind: "year", label: "Patients", points: [{ when: "2025", value: "120" }] }, quotes: [{ text: "Vera fixed our front door." }],
    steps: [{ date: "2019-01", what: "Too early" }, { date: "2026-06", what: "The intake team starts" }],
  } as never);
  const got = (await S.listCases(V, {}, NOW)).cases.find((c) => c.c.clientName === "Coppervale Health")!;
  check("saved as a private draft to check, from Claude", sv.saved === true && got.at === "check" && /claude/i.test(got.from ?? ""), sv);
  check("  the client shows by name", got.c.clientNamed);
  await S.nameClient(V, got.id, false, {}, NOW);
  const un = await M.saveEvidenceTool(await ctx("vera"), { case_id: got.id, client_named: true } as never);
  check("  one the member hid stays hidden, whatever an app sends", !(await S.listCases(V, {}, NOW)).cases.find((c) => c.id === got.id)!.c.clientNamed && json(un.left_out).includes("client_named"), un.left_out);
  check("  a chart of one point and a date before the work are left out and named", !got.c.page.chart && got.c.page.steps?.length === 1 && json(sv.left_out).includes("chart") && json(sv.left_out).includes("steps 1"), sv.left_out);
  check("  Merlin asks only for what is missing", got.gaps.length > 0 && got.gaps.every((g) => g.k === "before" || g.k === "source" || g.k === "quoteBy"), got.gaps);
  check("  it is in no proposal, card or link before the member checks it", !E.readyAllIn(await seedOf(), await T.loadState(), "mem_vera").some((x) => json(x).includes("intake")) && !!(await refused(CS.createLink(V, { caseId: got.id, name: "Dana" }, {}, NOW))) && (await refused(S.pdfOf(V, got.id)))?.status === 409);
  const bad = await M.saveEvidenceTool(await ctx("vera"), { case_id: got.id, headline: "Revenue grew 900% in a month" } as never);
  const after = (await S.listCases(V, {}, NOW)).cases.find((c) => c.id === got.id)!;
  check("  a headline with a number that is in no result is left out", after.c.page.head !== "Revenue grew 900% in a month" && json(bad.left_out).includes("headline"), bad.left_out);

  say("\n6. The booking link and the PDF");
  check("a booking link needs no https in front", (await S.setBooking(V, "calendly.com/vera-tran")).booking === "https://calendly.com/vera-tran");
  check("  words that are no link are refused, and a script never gets in", !!(await refused(S.setBooking(V, "call me"))) && !!(await refused(S.setBooking(V, "javascript:alert(1)"))));
  const l2 = (await CS.createLink(V, { caseId: id, name: "Renee Oduya" }, {}, NOW)).url.split("/c/")[1];
  check("  the public page has it", json(await CS.casePage(l2, NOW)).includes("calendly.com/vera-tran"));
  check("  it leaves in no admin export", !json(await T.exportState()).includes("calendly.com/vera-tran"));
  await S.setBooking(V, "");
  const mailed = await S.setBooking(V, "", "vera@tran.example");
  const other = json(await CS.casePage(l2, NOW));
  check("another email of theirs shows on the page and takes the button, never the one they sign in with", mailed.email === "vera@tran.example" && other.includes("mailto:vera@tran.example") && !other.includes("vera.pulserig@example"), mailed);
  check("  what isn't an email is refused, and emptied it is the sign-in one again", !!(await refused(S.setBooking(V, "", "vera at tran"))) && (await S.setBooking(V, "", "")).email === "vera.pulserig@example.com" && !json(await T.buildView(tok("dana"))).includes("tran.example"));
  check("  taken off, the button is an email", !json(await CS.casePage(l2, NOW)).includes("calendly.com") && json(await CS.casePage(l2, NOW)).includes("vera.pulserig@example.com"));
  const pdf = await S.pdfOf(V, id, {}, NOW);
  check("the PDF's own name does not name a hidden client", Buffer.from(pdf.bytes.slice(0, 5)).toString() === "%PDF-" && !LARK.test(pdf.name), pdf.name);
  const { PDFDocument } = await import("pdf-lib");
  check("  one page", (await PDFDocument.load(pdf.bytes)).getPageCount() === 1);
  await S.saveStudy(V, { id, chart: { ...FULL_PAGE.chart }, owned: FULL_PAGE.owned, steps: [{ date: "2026-02", what: "Moved the team to one playbook" }, { date: "2026-04", what: "Two reps started" }], still: FULL_PAGE.still }, {}, NOW);
  check("  two with the detail", (await PDFDocument.load((await S.pdfOf(V, id, {}, NOW)).bytes)).getPageCount() === 2);

  say("\n7. Privacy");
  const exp = json(await T.exportState());
  check("the admin export has no case study", !["runs without me", "Marcus Bell", "ounders closed every deal", "Built one intake team"].some((x) => exp.includes(x)));
  check("no word of a case study is in the log", !logged.some((x) => /runs without me|Marcus Bell|founders closed|intake team/i.test(x)), logged.filter((x) => /Marcus|founders/i.test(x)).slice(0, 2));
  check("signed out, nothing", (await call(R.POST, { op: "save", client: { name: "x" } })).status === 401);
  check("a body that is no answer is refused, not a crash", (await call(R.POST, "[1,2", "vera")).status === 400 && (await call(R.POST, { op: "nope" }, "vera")).status === 400);
  await S.removeStudy(V, id);
  const left = await T.loadState();
  check("removed: it goes, with its links", !(left.evidence?.mem_vera ?? []).some((c) => c.id === id) && !(left.caseShare?.mem_vera ?? []).some((l) => l.caseId === id) && (await CS.casePage(l2, NOW)).status !== "ok");
}

/** What the member's Claude saves in the served part: two whole, one with gaps. */
const FROM_CLAUDE = [
  {
    client_name: "Coppervale Health", client_does: "Home care for older adults", start: "2026-05", end: "Ongoing", problem: "Referrals went unanswered for days and nobody owned them.", what_i_did: "Built one intake team and a daily referral review.",
    results: [{ label: "Referrals answered in a day", before: "40", after: "92", unit: "%", source: { kind: "report", what: "Your May report", date: "2026-05" } }, { label: "Days to first visit", before: "9", after: "3", source: { kind: "report", what: "Your May report", date: "2026-05" } }],
    headline: "Referrals answered in a day went from 40% to 92%", quotes: [{ text: "Families hear from us the same day now.", by: "Renee Oduya", title: "COO", source: { kind: "email", what: "A thank-you note", date: "2026-09" } }],
    owned: [{ name: "Intake", detail: "One team of four" }, { name: "Referral review", detail: "Every morning" }], steps: [{ date: "2026-05", what: "The intake team starts" }, { date: "2026-08", what: "Every referral has an owner" }], still_running: ["The morning review", "The intake script"],
  },
  { client_name: "Dunmere Freight", client_does: "Freight for food makers", start: "2024-02", end: "2024-12", problem: "Quotes took a week to go out.", what_i_did: "Wrote one quote template and a price list.", results: [{ label: "Hours to a quote", after: "4" }], quotes: [{ text: "We answer before anyone else does.", title: "CEO" }] },
  { client_name: "Norwood Dental", client_does: "Twelve dental practices", role: "Fractional VP Sales", start: "2023-03", end: "2024-01", problem: "Each practice sold its own plan.", what_i_did: "Built one member plan for every practice.", results: [{ label: "Member plans sold a month", before: "35", after: "110", source: { kind: "books", what: "Their books", date: "2024-01" } }] },
];
/** Connect Vera's Claude as Claude does it (register, sign-in, token), and save over the connector. */
async function connectClaude(base: string) {
  const { createHash, randomBytes } = await import("node:crypto");
  const back = "https://claude.ai/api/mcp/auth_callback";
  const post = async (url: string, body: unknown, headers: Record<string, string> = {}) => (await fetch(`${base}${url}`, { method: "POST", redirect: "manual", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) })).json();
  const { client_id } = await post("/api/oauth/register", { client_name: "Claude", redirect_uris: [back], token_endpoint_auth_method: "none" });
  const verifier = randomBytes(32).toString("base64url");
  const q = new URLSearchParams({ response_type: "code", client_id, redirect_uri: back, state: "st", code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", resource: `${base}/api/mcp`, scope: "table" });
  const to = (await fetch(`${base}/api/oauth/authorize?${q}`, { redirect: "manual" })).headers.get("location") ?? "";
  const yes = await post("/api/oauth/authorize", { r: new URL(to, base).searchParams.get("r"), allow: true }, { cookie: `rn_table=${V}`, origin: base });
  const form = new URLSearchParams({ grant_type: "authorization_code", code: new URL(yes.redirect).searchParams.get("code") ?? "", client_id, redirect_uri: back, code_verifier: verifier, resource: `${base}/api/mcp` });
  const { access_token } = (await (await fetch(`${base}/api/oauth/token`, { method: "POST", body: form })).json()) as { access_token: string };
  check("Claude connects through Merlin's own sign-in", !!access_token);
  let n = 0;
  const tool = async (name: string, args: unknown) => {
    const r = await fetch(`${base}/api/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${access_token}`, "mcp-protocol-version": "2025-06-18" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name, arguments: args } }) });
    return r.text();
  };
  check("  the steps come over the connector", /still_running/.test(await tool("case_study_steps", {})));
  return async (x: unknown) => /saved\W+true/.test(await tool("save_evidence_case", x));
}

async function fromProfile() {
  say("\n8. From a Revenue Nomad profile");
  const D = tok("dana");
  const view = async (id = "dana") => S.listCases(tok(id), {}, NOW);
  const link = async (id: string, rec: unknown) => T.tableInternals.mutate((s) => void ((s.rnlink ??= {})[`mem_${id}`] = rec as never));
  const asks = () => looked.length;
  const old1 = await view();
  check("a member from before Privacy 1.8 nobody looked up: the card with no count and no client, and nothing is looked up", json(old1.rn) === json({ ask: true, reviews: null, clients: [] }) && !old1.rnAsk && asks() === 0, old1.rn);
  await T.tableInternals.mutate((s) => void (delete s.evidence!.mem_free));
  const t1 = await call(R.POST, { op: "reviews" }, "free");
  check("their tap asks with the sign-in email alone; none found says so, and the card is gone", t1.j.none === true && asks() === 1 && /email=free\.pulserig/.test(looked[0]) && !(await view("free")).rn, [t1, looked]);
  await T.tableInternals.mutate((s) => void (((s.grow ??= {} as never).agreed ??= {}).mem_dana = { v: POLICY.version, at: new Date(NOW).toISOString(), how: "join", google: [] }));
  check("one Privacy 1.8 covers: the page is told to ask, and offers nothing until then", (await view()).rnAsk === true && !(await view()).rn);
  await link("dana", { at: new Date(NOW).toISOString(), found: false });
  check("no profile: nothing is offered", !(await view()).rn && !(await view()).rnAsk);
  await link("dana", { ...rnRec(), mine: true });
  check("a profile another email found: nothing is offered", !(await view()).rn);
  await link("dana", { ...rnRec(), data: { ...rnRec().data, engagements: [] } });
  check("a profile with no work on it: nothing is offered", !(await view()).rn);
  await link("dana", rnRec());
  const before = asked.length;
  check("their own profile: 2 reviews and the three clients, and looking reads nothing", json((await view()).rn) === json({ reviews: 2, clients: ["Alderbrook Labs", "Birchwell Software", "Harborline Data"] }) && asked.length === before, (await view()).rn);
  const r = await call(R.POST, { op: "reviews" }, "dana");
  const v = await view();
  const of = (n: string) => v.cases.find((c) => c.c.clientName === n)!;
  check("one tap makes three, each client named, and nothing is offered again", (r.j.ids as string[])?.length === 3 && v.cases.length === 3 && v.cases.every((c) => c.c.clientNamed) && !v.rn, [r, v.rn]);
  const al = of("Alderbrook Labs");
  check("a review and results: ready, the review word for word as the quote", al.at === "ready" && al.c.quote?.text === RN_WORDS_1 && al.c.quote.by === "Renee Oduya" && al.c.quote.title === "COO", al);
  check("  every figure and the quote say they are from the profile", al.c.page.nums?.length === 2 && al.c.page.nums.every((n) => /Revenue Nomad/.test(n.src?.what ?? "")) && /Revenue Nomad/.test(al.c.page.qsrc?.what ?? ""), al.c.page);
  check("  a change is kept as the change it is, no before made up", json(of("Birchwell Software").c.page.nums?.map((n) => [n.k, n.before, n.after, n.change])) === json([["Bookings", "", "", "up 51%"]]), of("Birchwell Software").c.page);
  const h = of("Harborline Data");
  check("no result: it waits, and only the result is asked", h.at === "check" && json(h.gaps) === json([{ k: "result" }]), h);
  check("  it goes nowhere until then", !E.readyAllIn(await seedOf(), await T.loadState(), "mem_dana").some((x) => json(x).includes(h.id)));
  check("words the reviewer never said are refused under their name", !!(await refused(S.saveStudy(D, { id: al.id, quote: { text: "Dana is the best there is.", by: "Renee Oduya", title: "COO" } }, {}, NOW))));
  await S.nameClient(D, al.id, false, {}, NOW);
  const hid = json(S.paperFor(await seedOf(), await T.loadState(), (await T.memberForToken(D))!, (await T.loadState()).evidence!.mem_dana.find((c) => c.id === al.id)!));
  check("hidden, neither the client nor the reviewer's name is on the page", !/Alderbrook|Renee/.test(hid) && /31%/.test(hid), hid);
  await S.removeStudy(D, h.id);
  check("one they removed is not offered again", !(await view()).rn);
  const { dropUnlinked } = await import("../lib/rnlink/expire");
  const old = structuredClone((await T.loadState()).rnlink!);
  dropUnlinked(old, NOW + 40 * 86_400_000);
  check("  not after 30 days either, when the answer itself goes: what is left names no client", !!old.mem_dana?.read?.keys.length && !old.mem_dana.data && !/Alderbrook|Birchwell|Harborline/i.test(json(old.mem_dana)), old.mem_dana);
  rnMore = 1;
  await T.tableInternals.mutate((s) => void (s.rnlink!.mem_dana.data!.reviews = 3));
  check("a new review on the profile: offered again", (await view()).rn?.reviews === 3);
  check("  read once more it makes nothing twice, and the offer ends", (await call(R.POST, { op: "reviews" }, "dana")).status === 200 && (await view()).cases.length === 2 && !(await view()).rn, (await view()).rn);
  rnMore = 0;
  await T.tableInternals.mutate((s) => void (delete s.evidence!.mem_free));
  await link("free", rnRec());
  const f = await call(R.POST, { op: "reviews" }, "free");
  const fv = await view("free");
  check("Free makes one, the one that says the most, and is offered no second", (f.j.ids as string[])?.length === 1 && fv.cases.length === 1 && fv.cases[0].at === "ready" && !fv.rn, [f, fv.cases.map((c) => c.c.clientName)]);
  check("  a second read is refused", (await call(R.POST, { op: "reviews" }, "free")).status === 403);
  rnVera = true;
  const had = (await view("vera")).cases.length;
  const t2 = await call(R.POST, { op: "reviews" }, "vera");
  check("a member from before Privacy 1.8 with a profile: one tap looks it up and makes the pages", (t2.j.ids as string[])?.length === 3 && looked.length === 2 && (await view("vera")).cases.length === had + 3 && !(await view("vera")).rn, [t2, looked]);
  check("signed out, nothing is read", (await call(R.POST, { op: "reviews" })).status === 401);
}

async function served() {
  say("\n9. Served");
  const port = Number(process.env.CASES_PORT || process.env.PORT || 5896);
  const pw = findPlaywright();
  check("Playwright is here", !!pw);
  if (!pw) throw new Error("Playwright isn't installed here (npm i -g playwright).");
  const shots = shotsDir();
  for (const width of [390, 1440]) {
    const sdir = newDir(`cases-${width}`);
    writeData(sdir, { flags: { rnSignIn: true }, rnlink: { mem_dana: rnRec(), mem_vera: { at: new Date().toISOString(), found: false }, mem_free: { at: new Date().toISOString(), found: false } } });
    const phone = width === 390;
    const app = await startApp(port, sdir, 0, { ...rnEnv(), RN_CASES: "1", RN_PROPOSALS: "on", RN_ABOUT_TEST_PORT: SITE, RN_PROPOSALS3: "on", NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require ${dnsFile}`.trim() });
    const browser = await pw.chromium.launch();
    try {
      const view = { viewport: { width, height: phone ? 844 : 900 }, deviceScaleFactor: 2 };
      const c = await browser.newContext({ ...view, permissions: ["clipboard-read", "clipboard-write"] });
      await c.addCookies([{ name: "rn_table", value: V, url: app.base }]);
      const g = await c.newPage();
      const errs: string[] = [];
      g.on("pageerror", (e) => errs.push(String(e)));
      const shot = async (name: string, full = false) => {
        check(`${name} at ${width}: no sideways scroll`, await g.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
        if (!shots) return;
        await g.waitForTimeout(400);
        await g.screenshot({ path: path.join(shots, `${name}-${width}.png`), fullPage: full });
      };
      const next = async (to: string) => {
        await g.locator("[data-next]").click();
        await g.locator(`[data-flow="${to}"]`).waitFor({ timeout: 15_000 });
      };
      const pick = (x: string) => g.locator(`[data-pick="${x}"]`).first().click();
      // Owner, Dec 31, 2026: a class of the paper was one of the app's too (.lk-full), so Full color drew 440 px wide in every box inside Merlin.
      const LOOKS = ["full", "light", "classic"];
      /** Every paper on the page that does not fill the box it is in, with its look. */
      const narrow = (page: typeof g) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".pp-doc")].flatMap((x) => {
        const box = x.closest<HTMLElement>(".cst-shot, .cst-page");
        // The start page's small pages are turned a few degrees, as the owner approved: measured straight, since a turned rectangle reads wider than it is.
        const was = box?.style.transform ?? "";
        if (box) box.style.transform = "none";
        const [a, b] = [x.getBoundingClientRect().width, box?.clientWidth ?? 0];
        if (box) box.style.transform = was;
        return box && Math.abs(a - b) <= 2 ? [] : [`${x.className}: ${Math.round(a)} of ${b}`];
      }));
      /** The app's own rules that reach into a paper by a class it carries: none may. */
      const reached = (page: typeof g) => page.evaluate(() => {
        const out = new Set<string>();
        const els = [...document.querySelectorAll(".pp-doc, .pp-doc *")].filter((x) => x.classList.length);
        const walk = (rules: CSSRuleList) => {
          for (const r of rules) {
            if (r instanceof CSSStyleRule) {
              const own = r.selectorText.split(/,(?![^(]*\))/).filter((s) => !/\.(pp-|few\b|mid\b)/.test(s) && /\.[\w-]/.test(s));
              for (const s of own) {
                const last = s.trim().split(/[\s>+~]+(?![^(]*\))/).pop()!;
                try {
                  if (/\.[\w-]/.test(last) && els.some((x) => x.matches(s) && [...x.classList].some((k) => new RegExp(`\\.${k}(?![\\w-])`).test(last)))) out.add(s.trim());
                } catch { /* not a selector matches() takes */ }
              }
            }
            if ("cssRules" in r) walk((r as CSSGroupingRule).cssRules);
          }
        };
        for (const s of document.styleSheets) try { walk(s.cssRules); } catch { /* another site's */ }
        return [...out];
      });
      const fills = async (page: typeof g, where: string, each: (look: string) => Promise<unknown>) => {
        for (const w of [1280, 1440, 2000]) {
          await page.setViewportSize({ width: w, height: 1000 });
          for (const look of LOOKS) {
            await each(look);
            await page.waitForTimeout(250);
            const bad = await narrow(page);
            check(`${where} at ${w}, ${look}: every paper fills its box`, !bad.length && (await page.locator(`.pp-doc.pp-${look}`).count()) > 0, bad);
            if (shots && w > 1280) await page.screenshot({ path: path.join(shots, `fills-${where.replace(/\W+/g, "-")}-${look}-${w}.png`), fullPage: true });
          }
        }
        // What tsx puts round a named function, which the page has not got.
        await page.evaluate("globalThis.__name ??= (f) => f");
        const theirs = await reached(page);
        check(`${where}: no rule of the app reaches into a paper`, !theirs.length, theirs);
        await page.setViewportSize({ width, height: 900 });
      };
      await g.goto(`${app.base}/?p=evidence`);
      await g.locator("[data-start]").waitFor({ timeout: 40_000 });
      check("the start: two ways in, both apps by name", (await g.locator("[data-way]").count()) === 2 && /Claude/.test(await g.locator('[data-way="app"]').innerText()) && /ChatGPT/.test(await g.locator('[data-way="app"]').innerText()));
      check("  one way to it: the menu's own item on a computer, More on a phone, and no way back to Settings", !(await g.locator(".u3-views-back").count()) && (await g.locator('.m-nav [data-nav="evidence"][aria-current="page"]').count()) === (phone ? 0 : 1) && !(await g.locator(".m-crumb").allInnerTexts()).join().includes("Settings"));
      const ground = await g.evaluate(() => { let e: Element | null = document.querySelector(".cst"); while (e && getComputedStyle(e).backgroundColor === "rgba(0, 0, 0, 0)") e = e.parentElement; return e ? getComputedStyle(e).backgroundColor : ""; });
      check("  the page is the cool ground", ground === "rgb(246, 248, 247)", ground);
      await shot("01-start", phone);
      // The example has one look: the other two are put on the same paper, which is all a look is.
      if (!phone) await fills(g, "start", (look) => g.evaluate((k) => document.querySelectorAll(".pp-doc").forEach((x) => (x.className = x.className.replace(/pp-(full|light|classic)/, `pp-${k}`))), look));
      await g.locator('[data-way="app"]').getByRole("button", { name: /ChatGPT/ }).click();
      await g.locator('[data-connect="chatgpt"]').waitFor();
      check("ChatGPT not connected: its own steps", /ChatGPT/.test(await g.locator('[data-connect="chatgpt"]').innerText()));
      await shot("02-connect-chatgpt", phone);
      await g.locator(".cst-back").first().click();
      await g.locator("[data-questions]").click();
      await g.locator('[data-flow="client"]').waitFor();
      await g.locator('[data-client="Larkfield Energy"]').click();
      await shot("03-client");
      await next("when");
      await next("wrong");
      await pick("Founders closed every deal");
      await pick("Deals stalled after the quote");
      await pick("Nobody trusted the forecast");
      await pick("Leads got no reply");
      check("a fourth pick says the limit", /one of your 3 off first/.test(await g.locator(".cst-say").innerText()));
      await shot("04-wrong");
      await next("did");
      await pick("Wrote the sales process");
      await pick("Coached the team every week");
      await pick("Hired reps");
      await next("nums");
      await pick("Win rate");
      await pick("Days to close");
      await g.getByLabel("Win rate, before").fill("18");
      await g.getByLabel("Win rate, after").fill("31");
      await g.getByLabel("Days to close, before").fill("94");
      await g.getByLabel("Days to close, after").fill("58");
      await pick("Their CRM");
      if (!phone) check("the page beside the questions is at least 420 wide", await g.locator(".cst-live .cst-shot").evaluate((x) => x.getBoundingClientRect().width >= 420));
      await shot("05-numbers", phone);
      await next("quote");
      await g.getByLabel("What they said").fill("Vera gave us a sales team that runs without me.");
      await g.getByLabel("Who said it").fill("Marcus Bell");
      await g.getByLabel("Their title").fill("CEO");
      await shot("06-quote");
      await g.locator("[data-next]").click();
      await g.locator("[data-ready]").waitFor({ timeout: 30_000 });
      const page = await g.locator("[data-ready]").innerText();
      check("the page is made: their numbers, the quote and who said it", /Larkfield Energy/.test(page) && /31%/.test(page) && /58/.test(page) && /Marcus Bell/.test(page), page.slice(0, 900));
      check("no question about being named, one quiet control to hide it", (await g.locator("[data-hide]").innerText()).trim() === "Hide the client’s name" && !/fine with/i.test(page));
      const looks = async () => {
        const [p, quote, line, band, h1, words] = await g.evaluate(() => ["blockquote p", "blockquote", ".pp-bd p", ".pp-bd", "h1", ".pp-tw p"].map((x) => getComputedStyle(document.querySelector(`.cst-page ${x}`)!)).map((x) => ({ color: x.color, face: x.fontFamily })));
        return { quote: p.color === quote.color, band: line.color === band.color, face: h1.face, words: words.color };
      };
      const lk = await looks();
      check("the member sees the page a buyer opens: the quote and the client's line read on their color, words in ink", lk.quote && lk.band && lk.words === "rgb(20, 33, 29)", lk);
      await shot("07-ready", true);
      for (const look of ["light", "classic", "full"]) {
        await g.locator(`[data-look="${look}"]`).click();
        await g.locator(`[data-look="${look}"][aria-checked="true"]`).waitFor();
        await g.waitForTimeout(300);
        if (look === "classic") check("  Classic has its own headline letters", /Fraunces/.test((await looks()).face), await looks());
        await shot(`08-look-${look}`, true);
      }
      await g.getByRole("button", { name: "Add the detail" }).click();
      await g.locator('[data-flow="chart"]').waitFor();
      await g.getByPlaceholder("New-client revenue").fill("New-client revenue");
      const figs = g.locator(".cst-ys input.cst-in");
      for (const [i, x] of ["$1.3M", "$1.4M", "$2.6M"].entries()) await figs.nth(i).fill(x);
      await pick("Their books");
      if (!phone) check("the page beside the question draws the bars", await g.evaluate(() => [...document.querySelectorAll(".cst-live .pp-yr i")].filter((x) => x.getBoundingClientRect().height > 4).length === 3));
      await shot("09-chart", phone);
      await next("owned");
      await pick("Sales process");
      await pick("Hiring");
      await pick("Forecast");
      await g.getByLabel("Hiring", { exact: true }).last().fill("Two reps, both still there");
      await next("steps");
      await next("quote2");
      await next("still");
      await pick("The sales process");
      await pick("The weekly forecast");
      await g.locator("[data-next]").click();
      await g.locator("[data-ready]").waitFor();
      await g.waitForTimeout(400);
      check("  the first date says who starts", /Vera starts as Fractional VP Sales/.test(await g.locator("[data-ready]").innerText()));
      await shot("10-two-pages", true);
      if (!phone) {
        await g.locator(".cst-page .two").scrollIntoViewIfNeeded();
        await g.locator(".cst-page .two").evaluate((x) => x.scrollIntoView({ block: "start" }));
        await shot("10-two-pages-second");
      }
      await g.getByRole("button", { name: "Change it" }).click();
      await g.locator("[data-check]").waitFor();
      await shot("11-check", phone);
      await g.locator("[data-looks-right]").click();
      await g.locator("[data-approve]").click();
      await g.locator("[data-use]").click();
      await g.locator("[data-useit]").waitFor();
      check("the notes row says what it does", /Merlin offers it when you write to a similar company/.test(await g.locator('[data-usein="notes"]').innerText()));
      await shot("12-use", phone);
      const dl = g.waitForEvent("download", { timeout: 30_000 });
      await g.getByRole("button", { name: "Download PDF" }).click();
      check("the PDF downloads", /case-study\.pdf$/.test((await dl).suggestedFilename()));
      await g.locator('[data-usein="link"] button').click();
      await g.getByLabel("Their name").fill("Dana Whitfield");
      await g.getByLabel("Their company").fill("Millbrook AI");
      await g.getByRole("button", { name: "Create the link" }).click();
      await g.locator("[data-made]").waitFor();
      const url = await g.evaluate(() => navigator.clipboard.readText());
      check("the link is copied", /\/c\/[\w-]+$/.test(url), url);

      const bc = await browser.newContext({ ...view, userAgent: WEB });
      await bc.addInitScript({ content: 'Object.defineProperty(Navigator.prototype, "webdriver", { get() { return false; } })' });
      const b = await bc.newPage();
      b.on("pageerror", (e) => errs.push(String(e)));
      await b.goto(`${app.base}/c/${url.split("/c/")[1]}`);
      await b.waitForTimeout(4500);
      const text = await b.locator("main").innerText();
      check("the buyer's page: the work, and that Vera sees it is opened", /Larkfield Energy/.test(text) && /31%/.test(text) && /Talk to Vera/.test(text) && /see|sees/.test(text), text.slice(-500));
      check("  nothing about the buyer or an id is in it", !/Whitfield|mem_vera|tok-/.test(await b.content()));
      check("  no sideways scroll", await b.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      if (shots) await b.screenshot({ path: path.join(shots, `13-public-${width}.png`), fullPage: true });
      await b.close();
      await g.reload();
      await g.locator("[data-bank]").waitFor({ timeout: 40_000 });
      check("the bank: the page, and that Dana opened it", /Dana Whitfield opened the link/.test(await g.locator("[data-bank]").innerText()), await g.locator("[data-bank]").innerText());
      await shot("14-bank", phone);
      await g.locator('[data-case="Larkfield Energy"]').getByRole("button", { name: "Share" }).click();
      await g.locator('[data-usein="link"] button').click();
      await g.getByRole("button", { name: "Draft a follow-up" }).click();
      await g.locator("[data-note]").waitFor();
      const note = await g.locator("[data-note] textarea").inputValue();
      check("the follow-up is drafted with the case study and its link", /Dana/.test(note) && note.includes("/c/"), note);
      await shot("15-follow-up", phone);

      // A proposal in progress takes it as a designed block.
      const made = await g.evaluate(async () => (await fetch("/api/proposals3", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "blank", companyName: "Millbrook AI" }) })).status);
      check("a proposal is started", made === 200, made);
      await g.locator(".cst-back").first().click();
      await g.locator(".cst-back").first().click();
      await g.locator("[data-useit]").waitFor();
      await g.locator('[data-usein="proposal"] button').click();
      await g.locator("[data-proposals] .cst-cli").first().click();
      await g.getByRole("button", { name: "Add to Proof" }).click({ timeout: 40_000 });
      await g.locator("[data-case-block]").first().waitFor({ timeout: 40_000 });
      await g.locator("[data-case-block]").first().evaluate((x) => x.scrollIntoView({ block: "center" }));
      check("the proposal has the case study's block", /31%/.test(await g.locator("[data-case-block]").first().innerText()));
      await g.waitForTimeout(1500);
      await shot("25-proposal");
      await g.goto(`${app.base}/?p=evidence`);

      // Claude: connected over the real sign-in, asked, and three case studies saved over the real connector.
      await g.reload();
      await g.locator("[data-bank]").waitFor({ timeout: 40_000 });
      const save = await connectClaude(app.base);
      await g.getByRole("button", { name: "New case study" }).click();
      await g.locator('[data-build="claude"]').click();
      await g.locator('[data-send="claude"]').waitFor({ timeout: 15_000 });
      check("Claude connected: the request, ready to send", /Build my case studies in Merlin/.test(await g.locator('[data-send="claude"]').innerText()) && /claude\.ai/.test((await g.locator("[data-open-app]").getAttribute("href")) ?? ""));
      await shot("17-press-send", phone);
      await g.getByRole("button", { name: "Copy the request" }).click();
      await g.locator('[data-waiting="claude"]').waitFor();
      await shot("18-waiting", phone);
      for (const x of FROM_CLAUDE) check(`Claude saves ${x.client_name}`, await save(x));
      await g.locator("[data-got]").nth(2).waitFor({ timeout: 40_000 });
      check("three show by themselves, and the one with gaps asks only for them", (await g.locator("[data-got]").count()) === 3 && /missing/.test(await g.locator('[data-got="Dunmere Freight"]').innerText()), await g.locator("[data-built]").innerText());
      await g.waitForTimeout(3_500);
      await shot("19-three-arrived", phone);
      await g.locator('[data-got="Dunmere Freight"]').getByRole("button", { name: /Answer/ }).click();
      await g.locator("[data-flow]").first().waitFor();
      await shot("20-only-the-gaps", phone);
      await g.reload();
      await g.locator("[data-bank]").waitFor({ timeout: 40_000 });
      await g.locator('[data-case="Coppervale Health"]').getByRole("button", { name: "Check it" }).click();
      await g.locator("[data-check]").waitFor();
      check("Claude's page is checked before it is used", /Coppervale/.test(await g.locator("[data-check]").innerText()));
      await shot("21-check-from-claude", phone);
      await g.evaluate(() => localStorage.setItem("rn_cases_app", JSON.stringify({ app: "chatgpt", at: new Date(Date.now() - 11 * 60_000).toISOString() })));

      const fc = await browser.newContext(view);
      await fc.addCookies([{ name: "rn_table", value: tok("free"), url: app.base }]);
      const fp = await fc.newPage();
      await fp.goto(`${app.base}/?p=evidence`);
      await fp.locator("[data-start]").waitFor({ timeout: 40_000 });
      check("Free starts with the questions, and Pro is one card", (await fp.locator('[data-way="app"]').count()) === 0 && (await fp.locator("[data-plan]").count()) === 1);
      if (shots) await fp.screenshot({ path: path.join(shots, `16-free-${width}.png`), fullPage: phone });
      fp.on("pageerror", (e) => errs.push(String(e)));
      await fp.locator("[data-questions]").click();
      await fp.locator('[data-flow="client"]').waitFor();
      const on = async (to: string) => (await fp.locator("[data-next]").click(), fp.locator(`[data-flow="${to}"]`).waitFor({ timeout: 15_000 }));
      const tap = (x: string) => fp.locator(`[data-pick="${x}"]`).first().click();
      await fp.locator('[data-flow="client"] input').first().fill("Pinecrest Labs");
      await fp.keyboard.press("Tab");
      await on("when");
      await on("wrong");
      await tap("Leads got no reply");
      await on("did");
      await tap("Hired reps");
      await on("nums");
      await tap("Win rate");
      await fp.getByLabel("Win rate, before").fill("20");
      await fp.getByLabel("Win rate, after").fill("29");
      await tap("Their CRM");
      await on("quote");
      await fp.locator("[data-next]").click();
      await fp.locator("[data-ready]").waitFor({ timeout: 30_000 });
      // The page itself, never the first small picture of a look: that one is kept out of sight, with no words to read, until its box is measured (Shot.tsx).
      const paper = async () => (await fp.locator("[data-ready] .cst-page .pp-doc").innerText()) as string;
      const first = await paper();
      check("Free makes one, the client named", /Pinecrest/.test(first), first.slice(0, 300));
      check("  in every picture of it too", (await fp.locator("[data-ready] .pp-doc").allTextContents()).every((t: string) => /Pinecrest/.test(t)));
      await fp.locator("[data-hide] [role=switch]").click();
      await fp.locator("[data-hide] small").waitFor();
      check("  and hidden with one tap", !/Pinecrest/.test(await paper()) && (await fp.locator("[data-ready] .pp-doc").allTextContents()).every((t: string) => !/Pinecrest/.test(t)) && /29%/.test(await fp.locator("[data-ready]").innerText()));
      if (shots) await fp.screenshot({ path: path.join(shots, `22-free-made-${width}.png`), fullPage: true });
      if (!phone) await fills(fp, "ready", async (look) => (await fp.locator(`[data-look="${look}"]`).click(), await fp.locator(`.cst-page .pp-${look}`).waitFor({ timeout: 10_000 })));
      await fp.locator("[data-approve]").click();
      await fp.locator("[data-use]").click();
      await fp.locator("[data-useit]").waitFor();
      if (shots) await fp.screenshot({ path: path.join(shots, `23-free-use-${width}.png`), fullPage: phone });
      await fp.locator(".cst-back").first().click();
      await fp.locator("[data-bank]").waitFor();
      check("a hidden client's card says so once", ((await fp.locator("[data-bank]").innerText()).match(/hidden/gi) ?? []).length === 1 && /Name hidden on the page/.test(await fp.locator('[data-case="Pinecrest Labs"]').innerText()), await fp.locator("[data-bank]").innerText());
      check("Free's bank: their one, and no button for a second", (await fp.locator("[data-case]").count()) === 1 && (await fp.getByRole("button", { name: "New case study" }).count()) === 0);
      if (shots) await fp.screenshot({ path: path.join(shots, `24-free-bank-${width}.png`), fullPage: phone });

      const dc = await browser.newContext(view);
      await dc.addCookies([{ name: "rn_table", value: tok("dana"), url: app.base }]);
      const d = await dc.newPage();
      d.on("pageerror", (e) => errs.push(String(e)));
      const dshot = async (name: string) => {
        check(`${name} at ${width}: no sideways scroll`, await d.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
        await d.waitForTimeout(400);
        if (shots) await d.screenshot({ path: path.join(shots, `${name}-${width}.png`), fullPage: true });
      };
      await d.goto(`${app.base}/?p=evidence`);
      await d.locator('[data-way="reviews"]').waitFor({ timeout: 40_000 });
      check("a member with a Revenue Nomad profile: a third way in, with how many reviews", (await d.locator("[data-way]").count()) === 3 && /2 reviews/i.test(await d.locator('[data-way="reviews"]').innerText()) && /Use my Revenue Nomad reviews/.test(await d.locator('[data-way="reviews"]').innerText()));
      await dshot("28-start-reviews");
      // One of the clients has a case study already, made with the questions.
      const send = async (x: unknown) => (await d.request.post(`${app.base}/api/cases`, { data: x, headers: { origin: app.base } })).json();
      const mine = await send({ op: "save", client: { name: "Alderbrook Labs" }, role: "Fractional VP Sales", start: "2025-03", end: "2025-12", wrong: ["Founders closed every deal"], did: ["Wrote the sales process"], nums: [{ k: "Win rate", before: "22%", after: "31%", src: { kind: "crm" } }] });
      const own = (await send({ op: "ready", id: mine.id })).at;
      check("their own case study is ready", own === "ready", own);
      await d.reload();
      await d.locator("[data-bank]").waitFor({ timeout: 40_000 });
      check("the bank offers the same for the two clients left", /Birchwell Software and Harborline Data are on your profile/.test(await d.locator('[data-bank] [data-way="reviews"]').innerText()));
      await dshot("29-bank-reviews");
      await d.locator("[data-reviews]").click();
      await d.locator("[data-made-rn]").waitFor({ timeout: 30_000 });
      const got = await d.locator("[data-made-rn]").innerText();
      check("one tap: three pages, the ready ones say so, and the other says what is missing", (await d.locator("[data-got]").count()) === 3 && (got.match(/Ready to use/g) ?? []).length === 2 && /1 part is missing/.test(got), got);
      await dshot("30-from-reviews");
      await d.locator('[data-got="Harborline Data"]').getByRole("button", { name: /Answer 1 question/ }).click();
      await d.locator("[data-flow]").first().waitFor();
      await d.reload();
      // Not approved yet: the card asks for that first, and Share takes its place.
      check("a case nobody approved has no Share", (await d.locator('[data-case="Alderbrook Labs"]').getByRole("button", { name: "Share" }).count()) === 0);
      await d.locator('[data-case="Alderbrook Labs"]').getByRole("button", { name: "Approve it" }).click();
      await d.locator('[data-case="Alderbrook Labs"]').getByRole("button", { name: "Share" }).click();
      await d.locator('[data-usein="link"] button').click();
      const card = d.locator("[data-booking]");
      check("the email their pages show is said, and starts as the sign-in one", /Your pages show dana\.pulserig@example\.com/.test(await card.innerText()) && (await d.getByLabel("The email on your pages").inputValue()) === "dana.pulserig@example.com");
      await d.getByLabel("The email on your pages").fill("dana@whitfield.example");
      await d.getByRole("button", { name: "Save both" }).click();
      await d.getByText("Your pages show dana@whitfield.example").waitFor();
      await dshot("31-email-on-the-page");
      // A member nobody looked up: Merlin asks Revenue Nomad only when they tap.
      const had = looked.length;
      await dc.addCookies([{ name: "rn_table", value: tok("admin"), url: app.base }]);
      await d.goto(`${app.base}/?p=evidence`);
      await d.locator('[data-way="reviews"]').waitFor({ timeout: 40_000 });
      const ask = await d.locator('[data-way="reviews"]').innerText();
      check("not looked up yet: the same card, no count and no client", /Use my Revenue Nomad reviews/.test(ask) && !/\d|on your profile/.test(ask) && looked.length === had, [ask, looked.slice(had)]);
      await dshot("32-start-not-looked-up");
      await d.locator("[data-reviews]").click();
      await d.locator('[data-way="no-profile"]').waitFor({ timeout: 30_000 });
      check("  tapped, with none found: it says so, with the way to make one", looked.length === had + 1 && /admin-pulserig@example\.com/.test(await d.locator('[data-way="no-profile"]').innerText()) && /revenuenomad\.com\/signup/.test((await d.locator('[data-way="no-profile"] a').getAttribute("href")) ?? ""));
      await dshot("33-no-profile");
      await d.reload();
      await d.locator("[data-start]").waitFor({ timeout: 40_000 });
      await d.waitForTimeout(1500);
      check("  and afterwards the card is gone", (await d.locator('[data-way="reviews"], [data-way="no-profile"]').count()) === 0);
      await d.close();
      check(`no page error at ${width}`, !errs.length, errs);
    } catch (e) {
      check(`the walk at ${width} ran to its end`, false, String(e));
    } finally {
      await browser.close();
      await app.stop();
    }
  }
}

try {
  if (!process.env.CASES_SERVED_ONLY) await inProcess()
    .then(fromProfile)
    .catch((e: Error) => check("the part in process ran to its end", false, `${e.stack}`));
  if (!process.env.CASES_SKIP_SERVED) await served();
} finally {
  site.close();
}
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
