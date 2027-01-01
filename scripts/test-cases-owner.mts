/**
 * The two-page case studies and the public pages for the owner first (RN_CASES=owner, RN_CASE_PAGES=owner), and for the test members the owner made.
 *
 *   npx tsx scripts/test-cases-owner.mts       OWNER_PORT for the served part, SHOTS_DIR for pictures, OWNER_SKIP_SERVED=1 without it
 *
 *  1. Who has what, for each value of the switches, with Evidence Bank "Coming soon" (RN_SOON=evidence).
 *  2. Nothing before its Privacy day: 1.14 for a public page, a later version for the form on a private link.
 *  3. A public address answers for the owner's and their test members' pages alone; a private link they sent opens for anyone.
 *  4. The words a later Privacy version needs, printed nowhere yet.
 *  5. Served: a new test member and the owner, from the menu to a page taken down.
 * Every name here is made up.
 */
import path from "node:path";
import { OLD_CASES } from "./caseRig.mts";
import { DAY, WEB, catchLog, check, count, findPlaywright, newDir, ownEnv, say, shotsDir, startApp, tok, writeData } from "./pulseRig.mts";

const iso = (ms: number) => new Date(ms).toISOString();
const NOW = Date.now();
const ADMINS = "admin-pulserig@example.com,vera.pulserig@example.com";
const T_OWN = { id: "mem_tess", name: "Tess Rowan", email: "tess.rowan@example.com", title: "Fractional VP Sales", token: tok("tess"), at: iso(NOW - DAY), test: { plan: "pro", by: "mem_admin" } };
const T_OTHER = { id: "mem_otto", name: "Otto Lind", email: "otto.lind@example.com", title: "Fractional VP Sales", token: tok("otto"), at: iso(NOW - DAY), test: { plan: "pro", by: "mem_vera" } };
const JOINED = { id: "mem_june", name: "June Hart", email: "june.hart@example.com", title: "Fractional VP Sales", token: tok("june"), at: iso(NOW - DAY) };
const caseOf = (id: string) => ({ ...structuredClone(OLD_CASES[5]), id, clientName: "Coppervale Health", companyId: "c_copper" });
const world = (more: Record<string, unknown> = {}) => ({
  members: [T_OWN, T_OTHER, JOINED],
  profiles: Object.fromEntries(["mem_admin", "mem_vera", "mem_dana", "mem_tess", "mem_otto", "mem_june"].map((x) => [x, { function: "Sales", title: "Fractional VP Sales", onboarded: true }])),
  grow: { agreed: { mem_june: { v: "1.17", how: "join", at: iso(NOW - DAY) } } },
  billing: { members: Object.fromEntries(["mem_admin", "mem_vera", "mem_dana", "mem_tess", "mem_otto", "mem_june"].map((x) => [x, { trialStartedAt: iso(NOW - 5 * DAY), trialEndsAt: iso(NOW + 40 * DAY) }])), events: [], payments: [], ended: [] },
  ...more,
});

async function inProcess() {
  const dir = newDir("cases-owner");
  ownEnv(dir);
  Object.assign(process.env, { RN_ADMIN_EMAILS: ADMINS, RN_SOON: "evidence", RN_TEST_CLEANUP: "off" });
  delete process.env.RN_SCAN_TEST;
  writeData(dir, world());
  catchLog();
  const T = await import("../lib/table");
  const { soonFor, soonOf } = await import("../lib/soon");
  const { POLICY_114, startsAt } = await import("../lib/policy/core");
  const seed = await T.loadSeed();
  let s = await T.loadState();
  const ALL = ["mem_admin", "mem_vera", "mem_dana", "mem_june", "mem_tess", "mem_otto"];
  const mail = (id: string) => T.tableInternals.memberIndex(seed, s).byId.get(id)!.email!;
  const set = (o: Record<string, string>) => { for (const k of ["RN_CASES", "RN_CASE_PAGES", "RN_CASE_TALK"]) if (o[k]) process.env[k] = o[k]; else delete process.env[k]; };
  const who = (f: (id: string) => boolean) => ALL.filter(f).map((x) => x.slice(4)).join(" ");

  say("\n1. Who has the case studies");
  set({});
  check("off: nobody", who((x) => T.casesFor(s, x)) === "", who((x) => T.casesFor(s, x)));
  check("  and Evidence Bank is Coming soon for every member, test members too", who((x) => soonFor("evidence", mail(x))) === "dana june tess otto", who((x) => soonFor("evidence", mail(x))));
  set({ RN_CASES: "1" });
  check("RN_CASES=1: every admin, and the owner's test members past Coming soon", who((x) => T.casesFor(s, x)) === "admin vera tess", who((x) => T.casesFor(s, x)));
  set({ RN_CASES: "owner" });
  check("RN_CASES=owner: the owner and their test members alone", who((x) => T.casesFor(s, x)) === "admin tess", who((x) => T.casesFor(s, x)));
  check("  Evidence Bank opens for that test member, and stays Coming soon for everyone it was", who((x) => soonFor("evidence", mail(x))) === "dana june otto" && !soonOf(mail("mem_tess")).includes("evidence"), who((x) => soonFor("evidence", mail(x))));
  check("  their capital letters change nothing", !soonFor("evidence", mail("mem_tess").toUpperCase()));
  check("  the pages, links and Pulse ties go the same way", who((x) => T.pulseCaseFor(s, x)) === "admin tess");
  const view = async (id: string) => ((await T.buildView(tok(id.slice(4)))) as { me: { cases?: true; soon?: { keys: string[] } } }).me;
  check("  the page is told: the test member has it", (await view("mem_tess")).cases === true && !(await view("mem_tess")).soon?.keys.includes("evidence"));
  check("  another admin and a member are as with it off", !(await view("mem_vera")).cases && !(await view("mem_dana")).cases && !!(await view("mem_dana")).soon?.keys.includes("evidence"));

  say("\n2. Not before its day");
  const before = startsAt(POLICY_114.starts) - 1;
  const after = startsAt(POLICY_114.starts);
  set({ RN_CASES: "owner", RN_CASE_PAGES: "owner" });
  check("public pages, a moment before 1.14 starts: the test member, not the owner", who((x) => T.casePagesFor(s, x, before)) === "tess", who((x) => T.casePagesFor(s, x, before)));
  check("  from then on the owner too, and nobody else", who((x) => T.casePagesFor(s, x, after)) === "admin tess", who((x) => T.casePagesFor(s, x, after)));
  set({ RN_CASES: "owner", RN_CASE_PAGES: "1" });
  check("RN_CASE_PAGES=1 opens it no wider than RN_CASES=owner", who((x) => T.casePagesServed(seed, s, T.tableInternals.memberIndex(seed, s).byId.get(x)!, after)) === "admin tess");
  set({ RN_CASES: "1", RN_CASE_PAGES: "1" });
  check("both at 1: who joined with 1.14 or later at once, everyone else from its day", who((x) => T.casePagesServed(seed, s, T.tableInternals.memberIndex(seed, s).byId.get(x)!, before)) === "june tess" && who((x) => T.casePagesServed(seed, s, T.tableInternals.memberIndex(seed, s).byId.get(x)!, after)).split(" ").length >= 5);
  set({ RN_CASES: "owner", RN_CASE_TALK: "owner" });
  check("the form on a private link waits for its words: a test member alone", who((x) => T.caseTalkFor(s, x)) === "tess", who((x) => T.caseTalkFor(s, x)));

  say("\n3. What answers outside");
  const { findAt } = await import("../lib/proof/store");
  const CS = await import("../lib/caseShare/store");
  const up = (id: string, slug: string) => ({ slug, pages: [{ caseId: `ec_${id}`, slug: "coppervale", on: true, at: iso(NOW), hide: {}, snap: caseOf(`ec_${id}`) }], home: { on: true } });
  await T.tableInternals.mutate((x) => {
    x.evidence = Object.fromEntries(ALL.map((id) => [id, [caseOf(`ec_${id}`)]])) as never;
    x.proof = { by: Object.fromEntries(ALL.map((id) => [id, up(id, id.slice(4) + "-page")])), spent: [], reports: [] } as never;
  });
  s = await T.loadState();
  const stands = (at: number) => who((id) => !!findAt(seed, s, `${id.slice(4)}-page`, "coppervale", at) && !!findAt(seed, s, `${id.slice(4)}-page`, null, at));
  set({ RN_CASES: "owner", RN_CASE_PAGES: "owner" });
  check("every address but the owner's and their test member's is not found", stands(after) === "admin tess", stands(after));
  check("  before the day, the owner's neither", stands(before) === "tess", stands(before));
  const l = await CS.createLink(tok("tess"), { caseId: "ec_mem_tess", name: "Marcus Bell", email: "marcus@coppervale.example", company: "Coppervale Health" }, { origin: "https://post.example.com" });
  const page = await CS.casePage(l.url.split("/c/")[1]);
  check("a private link they send opens for anyone", page.status === "ok" && !!page.paper, page);
  const seen = JSON.stringify({ ...page, paper: { ...page.paper, quote: null } });
  check("  nothing the member typed for the reader is on it, or in its address", !/marcus|bell/i.test(seen + l.url), [l.url, seen.slice(0, 900)]);
  set({});
  check("the switch off again: the test member's link still opens", (await CS.casePage(l.url.split("/c/")[1])).status === "ok");

  say("\n4. The words that wait");
  const U = await import("../lib/policy/uses");
  const W = await import("../lib/policy/uses119");
  const said = [...U.caseLink, U.LEADS.title, ...U.LEADS.lines, U.LEADS_WHEN];
  for (const x of W.TALK_119) check(`published today: “${x.was}”`, said.filter((y) => y.includes(x.was)).length === 1 && !said.some((y) => y.includes(x.now)));
  check("  the new one is nowhere yet", !said.includes(W.TALK_119_ADD));
}

/** As it would be live: RN_CASES=owner, RN_CASE_PAGES=owner, RN_SOON=evidence, the rest off, and the real Privacy days. */
async function served() {
  const pw = findPlaywright();
  if (!pw) return check("a browser to look with", !!process.env.LOOK_NO_BROWSER);
  const shots = shotsDir();
  const dir = newDir("cases-owner-served");
  writeData(dir, world({ evidence: { mem_admin: OLD_CASES, mem_vera: [caseOf("ec_vera")] } }));
  const app = await startApp(Number(process.env.OWNER_PORT ?? 4880), dir, 0, { RN_CASES: "owner", RN_CASE_PAGES: "owner", RN_SOON: "evidence", RN_ADMIN_EMAILS: ADMINS, RN_SCAN_TEST: "", RN_TEST_CLEANUP: "off", RN_PROPOSALS3: "on" });
  const browser = await pw.chromium.launch();
  const errs: string[] = [];
  const open = async (id: string) => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 1000 }, userAgent: WEB, permissions: ["clipboard-read", "clipboard-write"] });
    if (id) await c.addCookies([{ name: "rn_table", value: tok(id), url: app.base }]);
    const p = await c.newPage();
    p.on("pageerror", (e) => errs.push(String(e)));
    return p;
  };
  type P = Awaited<ReturnType<typeof open>>;
  const shot = async (p: P, name: string) => {
    await p.waitForTimeout(450);
    check(`${name}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    if (shots) await p.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
  };
  try {
    say("\n5a. A new test member");
    const g = await open("tess");
    /** The start screen at three widths: color blocks, each with a picture of what it makes, no word cut and nothing over a button. */
    const startLooks = async (name: string, title: string) => {
      for (const [w, h] of [[1440, 1000], [2000, 1330], [390, 844]] as const) {
        await g.setViewportSize({ width: w, height: h });
        await g.waitForTimeout(500);
        await g.evaluate("window.__name = (x) => x");
        const at = await g.evaluate(() => {
          const box = (x: string) => document.querySelector(x)!.getBoundingClientRect();
          const ways = [...document.querySelectorAll<HTMLElement>("[data-start] [data-way]")];
          const over = (x: Element) => { const r = x.getBoundingClientRect(); x.scrollIntoView({ block: "center" }); const s = x.getBoundingClientRect(); return !!r && [0.02, 0.5, 0.98].every((k) => x.contains(document.elementFromPoint(s.left + s.width * k, s.top + s.height / 2))); };
          const colors = ways.map((x) => getComputedStyle(x.querySelector(":scope > div")!).backgroundColor);
          const pics = ways.map((x) => x.querySelectorAll(".cst-wp .pp-doc").length);
          const cut = ways.some((x) => [...x.querySelectorAll<HTMLElement>("h2, .m-btn, .cst-tab, .cst-wq")].some((y) => y.scrollWidth > y.clientWidth + 1 || y.getBoundingClientRect().right > x.getBoundingClientRect().right + 1));
          const clear = [...document.querySelectorAll("[data-start] [data-way] :is(.m-btn, h2:not(.pp-doc *))")].every(over);
          const pages = [...document.querySelectorAll("[data-start] .cst-wp .cst-shot")].every((x) => x.getBoundingClientRect().width > 90);
          const quote = [...document.querySelectorAll("[data-start] .pp-full blockquote p")].every((x) => getComputedStyle(x).color === "rgb(255, 255, 255)");
          const order = [box('[data-way="app"]').top, box('[data-way="questions"]').top, box(".cst-ex").top];
          for (const x of document.querySelectorAll("main, html")) x.scrollTop = 0;
          return { h1: document.querySelector("[data-start] h1")!.textContent, colors, pics, cut, clear, pages, quote, order, end: box('[data-way="questions"]').bottom - box(".cst-ex").bottom };
        });
        const plain = ["rgb(255, 255, 255)", "rgba(0, 0, 0, 0)"];
        check(`${name} at ${w}: its title, two color blocks with pictures, no word cut, every button clear, the quote readable`, at.h1 === title && at.colors.length === 2 && new Set(at.colors).size === 2 && !at.colors.some((x) => plain.includes(x)) && at.pics.join() === "3,1" && !at.cut && at.clear && at.pages && at.quote, at);
        check(w === 390 ? "  on a phone the example comes after both" : "  the blocks end level with the example", w === 390 ? at.order[0] < at.order[1] && at.order[1] < at.order[2] : Math.abs(at.end) < 2, at);
        await shot(g, `${name}-${w}`);
      }
      await g.setViewportSize({ width: 1440, height: 1000 });
    };
    const next = async (key: string) => (await g.locator("[data-next]").click(), await g.locator(`[data-flow="${key}"]`).waitFor());
    const pick = (t: string) => g.locator(".cst-q, .cst-qq").getByRole("button", { name: t, exact: true }).first().click();
    await g.goto(`${app.base}/`);
    const nav = g.locator(".m-nav [data-nav]");
    await nav.first().waitFor({ timeout: 40_000 });
    const names = await nav.evaluateAll((x) => x.map((e) => e.getAttribute("data-nav")));
    check("the menu: Evidence Bank right after Pipeline, no Coming soon on it", names.indexOf("evidence") === names.indexOf("pipeline") + 1 && !/soon/i.test(await g.locator('.m-nav [data-nav="evidence"]').innerText()), names);
    await shot(g, "t01-home");
    await g.locator('.m-nav [data-nav="evidence"]').click();
    await g.locator("[data-start]").waitFor({ timeout: 40_000 });
    await startLooks("t02-start", "Build your first case study");
    await g.locator("[data-questions]").click();
    await g.locator('[data-flow="client"]').waitFor();
    await shot(g, "t03-client");
    await g.locator(".cst-qq input, [data-flow] input").first().fill("Birchwell Software");
    await g.waitForTimeout(900);
    await shot(g, "t04-client-typed");
    const add = g.locator("[data-client], [data-add-client]").filter({ hasText: "Birchwell" }).first();
    if (await add.count()) await add.click();
    await next("when");
    await shot(g, "t05-when");
    if (await g.locator("[data-next]").isDisabled()) for (const [k, v] of [["Start", "2025-03"], ["End", "2025-12"]]) await g.getByLabel(new RegExp(k, "i")).first().fill(v).catch(() => {});
    await next("wrong");
    await pick("Founders closed every deal");
    await pick("Nobody trusted the forecast");
    await shot(g, "t06-wrong");
    await next("did");
    await pick("Wrote the sales process");
    await pick("Hired reps");
    await shot(g, "t07-did");
    await next("nums");
    await pick("Win rate");
    await g.getByLabel("Win rate, before").fill("18");
    await g.getByLabel("Win rate, after").fill("31");
    await pick("Their CRM");
    await shot(g, "t08-numbers");
    await next("quote");
    await g.getByLabel("What they said").fill("Tess gave us a sales team that runs without me.");
    await g.getByLabel("Who said it").fill("Marcus Bell");
    await g.getByLabel("Their title").fill("CEO");
    await shot(g, "t09-quote");
    await g.locator("[data-next]").click();
    await g.locator("[data-ready]").waitFor({ timeout: 30_000 });
    await shot(g, "t10-ready");
    await g.getByRole("button", { name: "Change it" }).click();
    await g.locator("[data-check]").waitFor();
    await shot(g, "t11-check");
    await g.locator("[data-looks-right]").click();
    await g.locator("[data-approve]").click();
    await g.locator("[data-use]").click();
    await g.locator("[data-useit]").waitFor();
    await shot(g, "t12-share");
    const dl = g.waitForEvent("download", { timeout: 30_000 });
    await g.getByRole("button", { name: "Download PDF" }).click();
    const file = await dl;
    check("the PDF downloads", /\.pdf$/.test(file.suggestedFilename()));
    if (shots) await file.saveAs(path.join(shots, "t13-case.pdf"));
    await g.locator('[data-usein="link"] button').click();
    await g.getByLabel("Their name").fill("Dana Whitfield");
    await g.getByLabel("Their company").fill("Millbrook AI");
    await g.getByRole("button", { name: "Create the link" }).click();
    await g.locator("[data-made]").waitFor();
    await shot(g, "t14-link");
    const url = `${app.base}/c/${(await g.evaluate(() => navigator.clipboard.readText())).split("/c/")[1]}`;
    const r = await open("");
    await r.goto(url);
    await r.locator(".pp-doc h1").first().waitFor();
    check("the private link opens signed out", /Birchwell/.test(await r.locator("main").innerText()));
    check("  Talk goes somewhere", /^(mailto:|https?:)/.test((await r.getByRole("link", { name: /^Talk to/ }).first().getAttribute("href")) ?? ""));
    await shot(r, "t15-buyer");

    say("\n5b. Public, and down again");
    await g.goto(`${app.base}/?p=evidence`);
    for (let i = 0; i < 5; i++) {
      await g.locator("[data-bank], .cst-back").first().waitFor({ timeout: 40_000 });
      if (await g.locator("[data-bank]").count()) break;
      await g.locator(".cst-back").first().click();
    }
    await shot(g, "t16-bank");
    await g.getByRole("button", { name: "New case study" }).click();
    await startLooks("t16b-next", "Build your next case study");
    await g.locator(".cst-back").click();
    await g.locator("[data-open-proof]").click();
    await g.locator("[data-company]").waitFor();
    await g.getByLabel("Name", { exact: true }).fill("Rowan Advisory");
    check("the example shows no Talk button: the public page has none while its form is off", !/Talk to Tess/.test(await g.locator(".prf-hold").innerText()), await g.locator(".prf-hold").innerText());
    await shot(g, "t17-company");
    await g.getByRole("button", { name: "Save my company" }).click();
    await g.locator("[data-public]").waitFor();
    await shot(g, "t18-publish");
    check("nothing public before Publish", (await fetch(`${app.base}/proof/tess-rowan`)).status === 404);
    await g.locator("[data-publish]").click();
    await g.locator("[data-start-proof]").waitFor();
    await shot(g, "t19-first");
    await g.locator("[data-publish-home]").click();
    await g.locator("[data-proof-edit]").waitFor();
    await shot(g, "t20-proof");
    const offered = await g.locator("main").innerText();
    check("nothing offered that is off: own address, website menu, leads, readers", !(await g.locator("[data-own-open], [data-new-leads], [data-open-site]").count()), offered);
    await r.goto(`${app.base}/proof/tess-rowan`);
    await shot(r, "t21-public-proof");
    const hrefs = await r.locator("a[href]").evaluateAll((x) => x.map((e) => (e as HTMLAnchorElement).getAttribute("href")!));
    for (const h of [...new Set(hrefs)].filter((x) => !/^(mailto:|#)/.test(x) && new URL(x, app.base).origin === app.base)) check(`a link on it answers: ${h}`, (await fetch(new URL(h, app.base), { redirect: "manual" })).status < 400);
    check("  no link to a form that is not there", hrefs.filter((x) => x.startsWith("#")).every((x) => x.length > 1) && !hrefs.includes("#talk"), hrefs);
    const at = await r.locator('a[href*="/proof/tess-rowan/"]').first().getAttribute("href");
    await r.goto(new URL(at!, app.base).href);
    await shot(r, "t22-public-case");
    await g.locator("[data-home-off]").click();
    await g.getByRole("alertdialog").getByRole("button", { name: "Take it down" }).click();
    await g.locator("[data-proof-edit]").waitFor({ state: "detached" });
    check("the Proof page is down at once", (await fetch(`${app.base}/proof/tess-rowan`)).status === 404);
    await shot(g, "t23-down");

    say("\n5b2. A new client name while a link is out");
    const toName = async () => {
      await g.goto(`${app.base}/?p=evidence`);
      await g.locator("[data-bank], [data-ready], [data-check], .cst-back").first().waitFor({ timeout: 40_000 });
      for (let i = 0; i < 5 && !(await g.locator("[data-bank]").count()); i++) (await g.locator(".cst-back").first().click(), await g.waitForTimeout(400));
      await g.locator("[data-case]").first().getByRole("button").first().click();
      await g.getByRole("button", { name: "Change it" }).click();
      await g.locator("[data-check] .pp-doc").getByRole("button").filter({ has: g.locator(".pp-cn") }).first().click();
      await g.locator('[data-edit="client"]').waitFor();
    };
    const type = async (name: string) => {
      await g.locator('[data-edit="client"] input').fill(name);
      await g.getByRole("button", { name: "Save the change" }).click();
    };
    const opensNow = async () => {
      await r.goto(url);
      await r.waitForTimeout(700);
      return /no longer shared/i.test(await r.locator("body").innerText()) ? "off" : await r.locator(".pp-cn strong").first().innerText();
    };
    await toName();
    check("the check page edits the client's name", (await g.locator('[data-edit="client"]').innerText()).includes("The client’s name") && (await g.locator('[data-edit="client"] input').inputValue()) === "Birchwell Software");
    await shot(g, "s01-name");
    await type("Birchwood Labs");
    const box = g.locator("[data-same]");
    await box.waitFor();
    for (const [w, h] of [[1440, 1000], [390, 844]] as const) {
      await g.setViewportSize({ width: w, height: h });
      await g.waitForTimeout(400);
      const at = (await box.boundingBox())!;
      check(`the question is in the middle of the screen at ${w}`, Math.abs(at.x + at.width / 2 - w / 2) < 2 && Math.abs(at.y + at.height / 2 - h / 2) < 2, at);
      check("  its words", /^Is this the same company\?\s+A different company ends the link you sent and your public page\s+Same company\s+Different company$/.test((await box.innerText()).trim()), await box.innerText());
      check("  the shade covers the whole screen, top bar and menu too", await g.evaluate(() => [[5, 5], [innerWidth - 5, 5], [innerWidth / 2, 30], [5, innerHeight - 5]].every(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".cst-same"))));
      if (shots) await g.screenshot({ path: path.join(shots, `s02-question-${w}.png`) });
    }
    await g.setViewportSize({ width: 1440, height: 1000 });
    await g.keyboard.press("Escape");
    await box.waitFor({ state: "detached" });
    check("closed without an answer: nothing is saved, and the typed name is still there", (await opensNow()) === "Birchwell Software" && (await g.locator('[data-edit="client"] input').inputValue()) === "Birchwood Labs");
    await g.getByRole("button", { name: "Save the change" }).click();
    await g.locator("[data-same-yes]").click();
    await g.locator('[data-edit="client"]').waitFor({ state: "detached" });
    await shot(g, "s03-same-saved");
    check("Same company: the link the buyer has opens, with the new name", (await opensNow()) === "Birchwood Labs", await opensNow());
    await toName();
    await type("Copperline Tools");
    await g.locator("[data-same-no]").click();
    await g.locator('[data-edit="client"]').waitFor({ state: "detached" });
    check("Different company: that link ends", (await opensNow()) === "off", await opensNow());
    if (shots) await r.screenshot({ path: path.join(shots, "s04-link-ended.png") });
    await toName();
    await type("Copperline Tool");
    await g.locator('[data-edit="client"]').waitFor({ state: "detached" });
    check("one letter put right asks nothing", !(await box.count()));

    say("\n5c. The owner with old cases, today");
    const o = await open("admin");
    await o.goto(`${app.base}/?p=evidence`);
    await o.locator("[data-bank]").waitFor({ timeout: 40_000 });
    await shot(o, "o01-bank");
    const early = Date.now() < Date.parse("2027-01-02T12:00:00Z");
    check(early ? "before 1.14 starts: no public page offered, and its API answers not found" : "from 1.14's day: public pages offered", early === !(await o.locator("[data-open-proof]").count()) && early === ((await o.evaluate(async () => (await fetch("/api/proof")).status)) === 404));

    say("\n5d. Everyone else");
    const v = await open("vera");
    await v.goto(`${app.base}/?p=evidence`);
    await v.waitForTimeout(3500);
    check("another admin: the Evidence Bank from before, none of the new one", !(await v.locator("[data-bank], [data-start]").count()) && (await v.evaluate(async () => (await fetch("/api/cases")).status)) === 404);
    await shot(v, "x01-other-admin");
    for (const id of ["dana", "otto", "june"]) {
      const d = await open(id);
      await d.goto(`${app.base}/?p=evidence`);
      await d.waitForTimeout(3000);
      check(`${id}: Coming soon, as before`, /coming soon/i.test(await d.locator("body").innerText()) && !(await d.locator("[data-bank], [data-start]").count()));
      if (id === "dana") await shot(d, "x02-member");
      await d.context().close();
    }
    check("no page threw", !errs.length, errs);
  } catch (e) {
    check("the walk ran to its end", false, (e as Error).stack);
    if (shots) for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: path.join(shots, `zz-stuck-${i}.png`) }).catch(() => {});
  } finally {
    await browser.close();
    await app.stop();
  }
}

if (!process.env.OWNER_SERVED_ONLY) await inProcess().catch((e: Error) => check("the part in process ran to its end", false, e.stack));
if (!process.env.OWNER_SKIP_SERVED) await served().catch((e: Error) => check("the served part ran to its end", false, e.stack));
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
