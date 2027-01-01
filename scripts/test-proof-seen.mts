/**
 * Who read a member's public pages, and who wrote (RN_PROOF_TRACK, RN_PROOF_LEADS; lib/proof/numbers.ts, lib/visitors/read.ts, the
 * screens in app/post/ui3), on a real Postgres and a made-up Merlin (scripts/pulseRig.mts).
 *
 *   RN_TEST_DATABASE_URL=postgres://… npx tsx scripts/test-proof-seen.mts     PROOF_PORT for the served part, SHOTS_DIR for pictures
 *
 *  1. What Who's looking is told: the case study by the member's own title, for how long, and a download apart from a read.
 *  2. The Proof page's numbers: 30 days, companies counted once, and another member's nowhere.
 *  3. A case study that is gone takes what was read of it along.
 *  4. Served at 390 and 1440: the numbers, the row and its panel, the deal with its reason and Undo, the company, an admin's reports.
 */
import { cpSync } from "node:fs";
import pg from "pg";
import path from "node:path";
import { call, catchLog, check, count, findPlaywright, newDir, ownEnv, say, shotsDir, startApp, tok, writeData } from "./pulseRig.mts";
import * as M from "../app/post/ui3/look2/model";
import type { PipelineEntry } from "../lib/pipeline";

const BASE = process.env.RN_TEST_DATABASE_URL ?? "";
if (!BASE) {
  console.log("RN_TEST_DATABASE_URL is not set, so what is read on a public page is not tested here.");
  process.exit(process.env.CI ? 1 : 0);
}
const DB = `rn_proof_${process.pid}`;
const admin = new pg.Client({ connectionString: BASE });
await admin.connect();
await admin.query(`CREATE DATABASE ${DB}`);
const url = ((u) => ((u.pathname = `/${DB}`), u.toString()))(new URL(BASE));
const dir = newDir("proof-seen");
writeData(dir);
ownEnv(dir);
const ON = {
  RN_CASES: "1", RN_CASE_PAGES: "1", RN_PROOF_LEADS: "1", RN_PROOF_TRACK: "1", RN_VISITORS: "1", RN_VISITORS_SITES: "1", RN_VISITORS_POLICY: "draft", RN_LOOK2: "1", RN_LOOK_HOME: "1",
  RN_PIPE2: "1", RN_BI: "1", RN_ADMIN3: "1", DATABASE_URL: url,
};
Object.assign(process.env, ON);
catchLog();
const json = (x: unknown) => JSON.stringify(x);
const V = tok("vera");
const DAY = 86_400_000;

async function run() {
  const T = await import("../lib/table");
  const C = await import("../lib/cases/store");
  const S = await import("../lib/proof/store");
  const L = await import("../lib/proof/leads");
  const N = await import("../lib/proof/numbers");
  const VS = await import("../lib/visitors/store");
  const R = await import("../lib/visitors/read");
  const study = async (client: string, site: string, k: string, before: string, after: string) => {
    const { id } = await C.saveStudy(V, { client: { name: client, site }, role: "Fractional VP Sales", start: "2025-03", end: "2025-12", wrong: ["Founders closed every deal"], did: ["Hired two reps"], nums: [{ k, before, after, src: { kind: "crm" } }], quote: { text: "The team sells without me now.", by: "Marcus Bell", title: "CEO", src: { kind: "member" } } } as never, {});
    await C.readyStudy(V, id, {});
    await S.publish(V, id, {});
    return id;
  };
  const lark = await study("Larkfield Energy", "larkfield.example", "Win rate", "18%", "31%");
  const dun = await study("Dunmere Freight", "dunmere.example", "Days to close", "94", "58");
  await S.publishHome(V, {});

  say("\n1. Who's looking");
  const site = await VS.proofSite("mem_vera");
  const at = (company: string) => ({ key: site.key, fn: "Sales", company });
  const now = Date.now();
  await VS.noteProofRead("mem_vera", at("juniperfield.example"), [{ what: "proof", secs: 20 }, { what: lark, secs: 175 }, { what: `pdf:${lark}`, secs: 0 }], false, now);
  await VS.noteProofRead("mem_vera", at("birchwell.example"), [{ what: lark, secs: 40 }], false, now - DAY);
  await VS.noteProofRead("mem_vera", at("birchwell.example"), [{ what: dun, secs: 61 }], false, now - 40 * DAY);
  // Each open is a visit, wherever it is from: a case study and the Proof page count as the website does.
  for (const [ip, back] of [["203.0.113.21", 0], ["203.0.113.22", 0], ["203.0.113.23", DAY]] as const) await VS.noteProofOpen("mem_vera", ip, "America/New_York", now - back);
  await VS.flushVisitors();
  const me = (await T.memberForToken(V))!;
  const v = (await R.lookingView(me, "https://post.example.com", now))!;
  const row = v.mine.find((r) => r.website === "juniperfield.example")!;
  check("the row holds what it read, by the member's own titles", json(row?.reads?.map((r) => [r.title, r.secs, !!r.pdf])) === json([["Larkfield Energy", 175, false], ["Proof page", 20, false], ["Larkfield Energy", 0, true]]), row?.reads);
  const rows = M.shownRows(M.rowsOf(v, new Set()), M.START, v.today, { fits: () => true, warm: () => true, known: () => false });
  const juni = rows.find((x) => x.key === row.key)!;
  check("in words: what and for how long", M.lastWords(juni) === "Read Larkfield Energy for 3 minutes", M.lastWords(juni));
  check("  a download is said apart, and each thing once", json(juni.seen.map((e) => e.read)) === json(["Read Larkfield Energy for 3 minutes", "Read your Proof page for 20 seconds", "Downloaded the Larkfield Energy PDF"]), juni.seen);
  check("  the panel says the longest read", M.visitWords(M.mainRead(juni)!) === "Read Larkfield Energy for 3 minutes");
  const hid = (secs: number, pdf?: true) => M.visitWords({ day: v.today, kind: "case", title: "A software company", secs, ...(pdf ? { pdf } : {}) });
  check("a hidden client is never a name", hid(60) === "Read your case study about a software company for 1 minute" && hid(0, true) === "Downloaded the PDF of your case study about a software company" && M.studyWords("A software company") === "Case study about a software company", [hid(60), hid(0, true)]);
  check("a read before the days picked is in neither", rows.find((x) => x.r?.website === "birchwell.example")?.seen.length === 1);
  const homeOf = async () => (await R.lookingHome(me, "https://post.example.com", now))!.next!;
  const h = await homeOf();
  check("Home counts visits to case study pages and the Proof page", h.counts.visits === 3 && h.counts.companies === 2, h.counts);
  check("  and says the company that read last", h.card?.is === "company" && h.card.row.website === "juniperfield.example", h.card);
  const free = (await R.lookingView((await T.memberForToken(tok("dana")))!, "https://post.example.com", now))!;
  check("another member is told of none of it", !json(free).includes("Larkfield Energy") && !free.mine.length);

  say("\n2. The numbers");
  const n = (await N.proofNumbers(V, now)).numbers!;
  check("30 days, each company once", n.companies === 2 && n.readers === 2 && n.pdfs === 1 && n.leads === 0, n);
  check("  by case study, the most read first", json(n.cases.map((c) => [c.title, c.companies, c.secs, c.pdfs])) === json([["Larkfield Energy", 2, 108, 1], ["Dunmere Freight", 0, 0, 0]]), n.cases);
  check("another member's are their own", ((x) => x.companies === 0 && !x.cases.length)((await N.proofNumbers(tok("dana"), now)).numbers!));
  const API = await import("../app/api/proof/route");
  const { NextRequest } = await import("next/server");
  const get = async (id: string) => (API.GET as unknown as (r: unknown) => Promise<Response>)(new NextRequest("https://post.example.com/api/proof?numbers=1", id ? { headers: { cookie: `rn_table=${tok(id)}` } } : {}));
  check("the route: theirs, and nobody's signed out", ((await (await get("vera")).json()) as { numbers: { companies: number } }).numbers.companies === 2 && (await get("")).status === 401);

  say("\n3. The lead");
  const iso = new Date(now).toISOString();
  await T.tableInternals.mutate((s) => {
    const log = ((s.pipeline ??= {}).mem_vera ??= { entries: [], intros: [] } as never);
    log.entries.push({ id: "pe_seen_1", companyId: "c_juni", stage: "sent", channel: "email", to: {}, source: "self", dates: { sent: iso }, via: { sent: "tap" }, due: null, follow: 0, lastOut: iso, seen: {}, notes: [], log: [], createdAt: iso, updatedAt: iso } as unknown as PipelineEntry);
    s.proof!.by.mem_vera.leads = [{ id: "pl_seen_1", at: iso, name: "Dana Whitfield", email: "dana@juniperfield.example", title: null, company: { id: null, name: "Juniper Field", website: "juniperfield.example" }, note: "We just hired our first sales team. Can we talk this week?", reads: [{ kind: "case", title: "Larkfield Energy", secs: 175 }, { kind: "proof", title: "Proof page", secs: 20 }], caseId: lark }];
  });
  await L.settleLead("mem_vera", "pl_seen_1");
  const one = (await L.leadsView(V)).leads[0];
  check("the deal at Sent is at Replied, and says from where", one.deal?.id === "pe_seen_1" && one.deal.moved && one.deal.was === "Sent", one.deal);
  check("the number of leads, on the page and on its case study", ((x) => x.leads === 1 && x.cases[0].leads === 1)((await N.proofNumbers(V, now)).numbers!));

  // The served part works on a copy, before the case study goes.
  const RPT = await import("../lib/proof/store");
  check("a report is kept", await RPT.report("vera-tran", null, "permission", now));
  // Another member's page: a full list, two messages that are likely spam, and a deal whose lead is gone.
  await T.tableInternals.mutate((s) => {
    const x = (id: string, more: object) => ({ id, at: iso, title: null, company: null, note: null, reads: [], caseId: null, settled: true as const, told: true as const, name: "Marcus Bell", email: `${id}@kestrel.example`, ...more });
    s.proof!.by.mem_dana = { slug: "dana-made", pages: [], spent: [], leads: [x("pl_d1", { doubt: true, note: "Two links for you" }), x("pl_d2", { doubt: true, name: "Renee Oduya", note: "Can we talk next week?" }), x("pl_d3", { over: true })], full: { n: 37, at: iso } } as never;
    ((s.pipeline ??= {}).mem_dana ??= { entries: [], intros: [] } as never).entries.push({ id: "pe_seen_2", companyId: "c_lark", stage: "replied", channel: "email", to: { name: "Renee Oduya" }, source: "self", dates: { replied: iso }, via: { replied: "tap" }, due: null, follow: 0, lastOut: null, seen: {}, notes: [], log: [], page: { named: true }, createdAt: iso, updatedAt: iso } as unknown as PipelineEntry);
  }, { durable: true });
  const kept = newDir("proof-seen-web");
  cpSync(dir, kept, { recursive: true });
  if (process.env.PROOF_SERVED !== "0") await served(kept);

  say("\n4b. Two people at one company");
  {
    const D = await import("../lib/dayList");
    const F = await import("../lib/firstReply");
    const { cardDeal } = await import("../lib/visitors/lead");
    await T.tableInternals.mutate((s) => {
      const leads = s.proof!.by.mem_vera.leads!;
      leads.unshift({ ...leads[0], id: "pl_seen_2", at: new Date(now + 60_000).toISOString(), name: "Marcus Bell", email: "marcus@juniperfield.example", reads: [], settled: undefined, entry: undefined, undo: undefined, told: undefined, done: undefined } as unknown as (typeof leads)[number]);
    });
    await L.settleLead("mem_vera", "pl_seen_2");
    const both = (await L.leadsView(V)).leads;
    const [marcus, dana] = ["pl_seen_2", "pl_seen_1"].map((id) => both.find((l) => l.id === id)!);
    check("Marcus writes after Dana: the deal is Dana's to have moved", marcus.deal?.moved !== true && dana.deal?.moved === true && cardDeal(marcus) === null && cardDeal(dana) === "pe_seen_1", [marcus.deal, dana.deal]);
    const rows = (deal: string | null, d: NonNullable<Awaited<ReturnType<typeof D.homeDay>>>) => F.withoutLead(d, deal).follow.filter((f) => f.entry === "pe_seen_1").map((f) => f.title);
    const day = (await D.homeDay(V))!;
    check("  Marcus has the card, and Dana's reply stays in Follow up", rows(cardDeal(marcus), day).join() === "Dana Whitfield at Juniper Field replied", day.follow);
    check("  while Dana's own card is up, that row waits", rows(cardDeal(dana), day).length === 0, day.follow);
  }

  say("\n5. A case study that is gone");
  await C.removeStudy(V, lark);
  await new Promise((r) => setTimeout(r, 400));
  const left = (await (await VS.visitorsPool()).query<{ what: string }>("SELECT what FROM visitor_reads WHERE member = 'mem_vera'")).rows.map((r) => r.what);
  check("what was read and downloaded of it goes with it", !left.some((w) => w.includes(lark)) && left.includes(dun), left);
  void call;
}

async function served(sdir: string) {
  say("\n4. Served");
  const pw = findPlaywright();
  if (!pw) throw new Error("Playwright isn't installed here (npm i -g playwright).");
  const shots = shotsDir();
  const app = await startApp(Number(process.env.PROOF_PORT || process.env.PORT || 5898), sdir, 0, ON);
  const browser = await pw.chromium.launch();
  try {
    for (const width of [390, 1440]) {
      const c = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: shots ? 2 : 1 });
      await c.addCookies([{ name: "rn_table", value: V, url: app.base }]);
      const g = await c.newPage();
      const errs: string[] = [];
      g.on("pageerror", (e) => errs.push(String(e)));
      /** Home's lead, and its Open the deal: that deal's own page, with where the message moved it and one Undo. */
      const fromHome = async () => {
        await g.goto(`${app.base}/`);
        const card = g.locator("[data-home-lead]");
        await card.waitFor({ timeout: 40_000 });
        check("Home has the lead, where it moved the deal and its Undo", (await card.innerText()).includes("Moved to Replied in Pipeline") && (await card.locator("[data-lead-undo]").count()) === 1, await card.innerText());
        await shot("26-home");
        const home = await g.locator("[data-home-loop]").innerText();
        check("  the lead shows once: no Follow up row and no first reply beside its card", home.split("Dana Whitfield").length === 2 && (await g.getByText("Reply to Dana", { exact: true }).filter({ visible: true }).count()) === 1 && !/Your first reply|up to date/.test(home) && home.includes("You have a new lead."), home.slice(0, 700));
        await card.locator("[data-lead-deal]").click();
        await g.getByRole("dialog", { name: "Deal with Juniper Field" }).or(g.locator(".pn-page, .pn-top").filter({ visible: true })).first().waitFor({ timeout: 40_000 });
        await g.locator("[data-lead-moved]").first().waitFor({ timeout: 40_000 });
        const write = (await g.locator("a, button").filter({ visible: true }).allInnerTexts()).filter((x) => /^(Reply|Write|Email)\b/.test(x.trim()));
        check("  Open the deal opens that deal, with one Undo and a way to write", (await g.locator("[data-lead-undo]").filter({ visible: true }).count()) >= 1 && write.length >= 1, [g.url(), write]);
        await shot("27-home-deal");
      };
      const shot = async (name: string) => {
        const wide = await g.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        check(`${name} at ${width}: no sideways scroll`, wide <= 1, wide);
        if (!shots) return;
        await g.waitForTimeout(500);
        await g.screenshot({ path: path.join(shots, `${name}-${width}.png`), fullPage: true });
      };
      await g.goto(`${app.base}/?p=evidence`);
      await g.locator("[data-open-proof]").click({ timeout: 40_000 });
      await g.locator(".prf-t").waitFor();
      check("the numbers, and one thing to do next", (await g.locator(".prf-nums dd").allInnerTexts()).join() === "2,2,1,1" && /1 person wants to talk to you\./.test(await g.locator(".prf-next h2").innerText()));
      await shot("20-numbers");
      await g.goto(`${app.base}/?p=radar&look=1`);
      const r = g.locator("[data-looking-row]").filter({ hasText: "Juniper Field" });
      await r.waitFor({ timeout: 40_000 });
      check("the row says what they read", (await r.innerText()).includes("Read Larkfield Energy for 3 minutes"));
      await r.click();
      check("beside it, in a sentence", (await g.locator("[data-look-read]").innerText()) === "Someone at Juniper Field read Larkfield Energy for 3 minutes.");
      await shot("21-looking");
      await g.goto(`${app.base}/?p=pipeline`);
      // On a computer the deal stands beside the table: a tap on its row, not on its name, which opens the whole deal over it.
      const beside = g.locator(".bi-tab tbody tr", { hasText: "Juniper Field" }).locator("td").nth(1);
      if (width === 1440) await beside.click({ timeout: 40_000 });
      else await g.getByText("Juniper Field").first().click({ timeout: 40_000 });
      await g.locator("[data-lead-moved]").first().waitFor();
      check("the deal says who moved it", (await g.locator("[data-lead-moved]").first().innerText()).includes("Moved to Replied by Dana’s message"));
      const acts = g.locator("[data-lead-on]").first().locator(".cst-acts > *");
      check("the first button answers them, in lime, and Done is quiet beside it", (await acts.allInnerTexts()).join() === "Reply to Dana,Done" && /m-btn-primary/.test((await acts.first().getAttribute("class"))!));
      check("  and nothing else on the page says it again", (await g.getByText("Reply to Dana", { exact: true }).filter({ visible: true }).count()) === 1);
      if (width === 1440) check("  in view without a scroll", ((b) => !!b && b.y + b.height <= 900)(await acts.first().boundingBox()));
      await shot("22-deal");
      if (width === 1440) {
        await g.locator("tr", { hasText: "Juniper Field" }).locator(".bi-open").first().click();
        const whole = g.getByRole("dialog", { name: "Deal with Juniper Field" });
        await whole.locator("[data-lead-moved]").waitFor();
        check("its name opens the whole deal, with one Reply and one Undo in it", (await whole.getByText("Reply to Dana", { exact: true }).filter({ visible: true }).count()) === 1 && (await whole.locator("[data-lead-undo]").count()) === 1);
      }
      if (width === 390) {
        // Opening the deal settles the lead: not yet here, the computer's turn comes next.
        const keep = (r: import("playwright").Route) => (/"leadDone"/.test(r.request().postData() ?? "") ? r.fulfill({ json: {} }) : r.continue());
        await g.route(/\/api\/table/, keep);
        await fromHome();
        await g.unroute(/\/api\/table/, keep);
      }
      await g.goto(`${app.base}/?c=${await g.evaluate(() => fetch("/api/proof?leads=1").then((x) => x.json()).then((x) => x.leads[0].company.id))}`);
      await g.locator('[data-lead-on="Dana Whitfield"]').waitFor({ timeout: 40_000 });
      check("one Reply on the company's page too", (await g.getByText("Reply to Dana", { exact: true }).filter({ visible: true }).count()) === 1);
      await shot("23-company");
      // A full list: how many were turned away, and room again in two presses.
      const c2 = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: shots ? 2 : 1 });
      await c2.addCookies([{ name: "rn_table", value: tok("dana"), url: app.base }]);
      const d = await c2.newPage();
      await d.goto(`${app.base}/?p=evidence&lead=1`);
      const full = d.locator("[data-leads-full]");
      await full.waitFor({ timeout: 40_000 });
      check("a full list says how many were turned away", (await full.locator("h2").innerText()) === "Your list is full. 37 messages turned away.", await full.innerText());
      check("  and their pipeline loads", !(await d.getByText("Your pipeline didn't load").count()));
      if (shots) await d.screenshot({ path: path.join(shots, `30-full-${width}.png`) });
      await full.locator("[data-leads-room]").click();
      check("  they read each message before it goes", (await full.locator("h2").innerText()) === "Delete 2 messages?" && (await full.locator("[data-spam]").count()) === 2 && (await full.innerText()).includes("Can we talk next week?") && (await d.locator("[data-lead]").count()) === 3);
      await full.locator('[data-spam="Renee Oduya"] input').uncheck();
      check("  one they untick stays", (await full.locator("h2").innerText()) === "Delete 1 message?");
      if (shots) await d.screenshot({ path: path.join(shots, `31-full-sure-${width}.png`) });
      await full.getByRole("button", { name: "Go back" }).click();
      check("no error in the page", !errs.length, errs);
      if (width === 1440) {
        await fromHome();
        await g.goto(`${app.base}/`);
        await g.getByText("Dana Whitfield at Juniper Field replied").waitFor({ timeout: 40_000 });
        const looked = g.locator('[data-home-card="company"]');
        await looked.waitFor({ timeout: 40_000 });
        const line = (await looked.innerText()).replace(/\s+/g, " ");
        check("  Who's looking says its next line, and Reply to Dana is there once", /birchwell/i.test(line) && !/Juniper Field|Dana/.test(line) && line.includes("See all 2") && (await g.getByText("Reply to Dana", { exact: true }).filter({ visible: true }).count()) === 1, line);
        check("  it counts the companies alone until 30 days of visits are counted", line.includes("2 companies in the last 30 days") && !/\d visits?\b/.test(line), line);
        check("  its card gone, the Follow up row is back", (await g.locator("[data-home-lead]").count()) === 0 && (await g.locator("main").first().innerText()).includes("1 thing needs you."));
        await shot("28-home-after");
        await g.goto(`${app.base}/?p=pipeline`);
        await g.locator("tr", { hasText: "Juniper Field" }).locator(".bi-open").first().click({ timeout: 40_000 });
        await g.getByRole("dialog", { name: "Deal with Juniper Field" }).locator("[data-lead-undo]").click();
        await g.locator("[data-lead-moved]").first().waitFor({ state: "detached" });
        const back = await g.evaluate(() => fetch("/api/table?pipeline=1").then((x) => x.json()));
        check("Undo: back at Sent, and the message stays", /"stage":"sent"/.test(json(back)) && (await g.evaluate(() => fetch("/api/proof?leads=1").then((x) => x.json()).then((x) => x.leads.length))) === 1);
        const a = await browser.newContext({ viewport: { width, height: 900 } });
        await a.addCookies([{ name: "rn_table", value: tok("admin"), url: app.base }]);
        const p = await a.newPage();
        const rows = await a.request.get(`${app.base}/api/admin/proof`);
        check("an admin reads the reports, a member doesn't", rows.status() === 200 && (await c.request.get(`${app.base}/api/admin/proof`)).status() === 403);
        await p.goto(`${app.base}/?p=metrics#/data`);
        const gone = p.locator("[data-a3-sender]");
        await gone.waitFor({ timeout: 40_000 });
        await gone.locator("input").first().fill("nobody@birchwell.example");
        await gone.getByRole("button", { name: "Find leads" }).click();
        await gone.getByText("Merlin has nothing from this person.").waitFor();
        const mail = await g.evaluate(() => fetch("/api/proof?leads=1").then((x) => x.json()).then((x) => x.leads[0].email as string));
        await gone.locator("input").first().fill(mail);
        await gone.getByRole("button", { name: "Find leads" }).click();
        await gone.getByText("1 lead will change.").waitFor();
        // By the name alone: found, shown by its page, and gone only once it is ticked.
        await gone.locator("input").first().fill("renee@larkfield.example");
        await gone.locator("input").nth(1).fill("Renee Oduya");
        await gone.getByRole("button", { name: "Find leads" }).click();
        await gone.getByText("Only the name matches.").waitFor();
        const pick = gone.locator("[data-a3-namesakes]");
        check("the admin sees the page and how many deals, and can't delete before a tick", /\/proof\/dana-made\s*1 deal with this name/.test(await pick.innerText()) && (await gone.locator("[data-a3-sender-go]").isDisabled()), await pick.innerText());
        if (shots) await gone.screenshot({ path: path.join(shots, "28-admin-name.png") });
        await pick.locator("input").check();
        await gone.locator("[data-a3-sender-go]").click();
        await p.getByText("What this person sent is deleted").first().waitFor();
        await gone.locator("input").first().fill("renee@larkfield.example");
        await gone.locator("input").nth(1).fill("Renee Oduya");
        await gone.getByRole("button", { name: "Find leads" }).click();
        await gone.getByText("Merlin has nothing from this person.").waitFor();
        check("the admin sees that a list is full", (await p.locator("[data-a3-leads-full]").innerText()).includes("1 lead list is full."));
        if (shots) await p.locator("[data-a3-leads-full]").screenshot({ path: path.join(shots, "29-admin-full.png") });
        await full.locator("[data-leads-room]").click();
        await full.locator("[data-leads-room]").click();
        await full.waitFor({ state: "detached" });
        const bin = d.locator("[data-leads-bin]");
        check("  the likely spam goes, the rest stays", (await d.locator("[data-lead]").count()) === 1 && (await bin.locator("h2").innerText()) === "Merlin deletes 2 messages within 24 hours.");
        if (shots) await d.screenshot({ path: path.join(shots, "32-full-bin.png") });
        await bin.locator("[data-leads-back]").click();
        await bin.waitFor({ state: "detached" });
        check("  Undo brings them back", (await d.locator("[data-lead]").count()) === 3);
        {
          // 60 likely spam, 50 on the screen: only those 50 are asked to go.
          const many = Array.from({ length: 60 }, (_, i) => ({ id: `pl_m${i}`, at: new Date().toISOString(), name: `Made Up ${i}`, first: "Made", email: `made${i}@birchwell.example`, title: null, company: null, note: null, reads: [], from: "", deal: null, undone: false, done: false, spam: true }));
          const e = await c2.newPage();
          let asked: string[] | null = null;
          await e.route(/\/api\/proof(\?leads=1)?$/, async (r) => {
            const b = r.request().method() === "POST" ? (JSON.parse(r.request().postData() ?? "{}") as { op?: string; ids?: string[] }) : null;
            if (b?.op === "leadRoom") return (asked = b.ids ?? []), r.fulfill({ json: { leads: many.slice(50), bin: 50 } });
            return /leads=1/.test(r.request().url()) ? r.fulfill({ json: { leads: many, full: { turned: 3, spam: 60 } } }) : r.continue();
          });
          await e.goto(`${app.base}/?p=evidence&lead=1`);
          const f = e.locator("[data-leads-full]");
          await f.locator("[data-leads-room]").click({ timeout: 40_000 });
          const first = await f.locator("h2").innerText();
          await f.getByRole("button", { name: "Show more" }).click();
          const all = await f.locator("h2").innerText();
          await f.getByRole("button", { name: "Go back" }).click();
          await f.locator("[data-leads-room]").click();
          await f.locator("[data-leads-room]").click();
          await f.waitFor({ state: "detached" });
          check("  of 60, the 50 on the screen are counted and go; the 10 below stay", first === "Delete 50 messages?" && all === "Delete 60 messages?" && (asked as string[] | null)?.join() === many.slice(0, 50).map((x) => x.id).join(), { first, all, asked });
          await e.close();
        }
        await gone.locator("input").nth(1).fill("");
        await gone.locator("input").first().fill(mail);
        await gone.getByRole("button", { name: "Find leads" }).click();
        await gone.getByText("1 lead will change.").waitFor();
        if (shots) await gone.screenshot({ path: path.join(shots, "25-admin-sender.png") });
        await gone.locator("[data-a3-sender-go]").click();
        await p.getByText("What this person sent is deleted").first().waitFor();
        check("an admin deletes what a sender sent", (await g.evaluate(() => fetch("/api/proof?leads=1").then((x) => x.json()).then((x) => x.leads.length))) === 0);
        await p.goto(`${app.base}/?p=metrics#/c/pages`);
        await p.reload();
        await p.locator("[data-a3-page]").first().waitFor({ timeout: 40_000 });
        if (shots) await p.screenshot({ path: path.join(shots, "24-admin-1440.png") });
        await p.getByRole("button", { name: "Take the page down" }).click();
        await p.locator('[data-a3-page="removed"]').waitFor();
        check("  and takes a page down for everyone", (await fetch(`${app.base}/proof/vera-tran`)).status === 404);
      }
      await c.close();
    }
  } finally {
    await browser.close();
    await app.stop();
  }
}
await run().catch((e: Error) => check("the run came to its end", false, e.stack));
await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`).catch(() => {});
await admin.end().catch(() => {});
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
