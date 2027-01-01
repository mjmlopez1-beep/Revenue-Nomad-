/**
 * How Pipeline and Money begin (RN_PIPE_START, lib/pipeStart.ts, app/post/ui3/work/pipeline/start; the owner's rules of Dec 31, 2026):
 *
 *   npx tsx scripts/test-pipestart.mts                                     who has it, what ends each start page, what never comes back
 *   npm run build && PIPESTART_PORT=4932 npx tsx scripts/test-pipestart.mts   and then the pages, in Chromium at 1440 and 390
 *
 * A start page stays on every visit until something on that page is tapped, or there is real work to show. Leaving by the menu, the
 * top bar, the bell or search, a reload, another device or days going by never end it, and a tap on empty space or a picture doesn't.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { TOK, WORLD_UNSET } from "./homeLoopWorld.mts";
import { oneDay } from "./oneDay.mjs";
import { findPlaywright } from "./perf-pages.mts";
import { idOf, startEnv, tokOf, waiting, writePipeStart, type Member0 } from "./pipeStartWorld.mts";

await oneDay(4);
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 900)}`}`);
};
const ROOT = path.join(import.meta.dirname, "..");
const PORT = Number(process.env.PIPESTART_PORT ?? 0);
const only = process.env.PIPESTART_WALK ? new RegExp(process.env.PIPESTART_WALK) : null;
const dir = mkdtempSync(path.join(tmpdir(), "rn-pipestart-"));
const DAY = 86_400_000;
/** Real companies a person's name or a page's word reads like. */
const REAL: [string, string][] = [["LinkedIn", "linkedin.com"], ["1871", "1871.com"], ["Link", "link.com"], ["500", "500.co"], ["Homepage", "homepage.com"], ["Kate Spade", "katespade.com"], ["Eli Lilly", "lilly.com"], ["Charles Schwab", "schwab.com"]];
const fresh = (keys: readonly string[], plan: "pro" | "free" = "pro"): Member0[] => keys.map((k) => [k, "target", plan]);
const world = (name: string, members: readonly Member0[], more?: (seed: Any, s: Any) => void) => {
  const d = path.join(dir, name);
  mkdirSync(d);
  writePipeStart(d, members, Date.now(), more);
  return d;
};

/** A thousand companies in one member's pipeline. */
const thousand = (seed: Any, s: Any) => {
  const id = idOf("Many");
  const one = s.pipeline.mem_h4_note_pro.entries[0];
  const co = seed.companies[0];
  s.pipeline[id] = { intros: [], entries: Array.from({ length: 1000 }, (_, k) => {
    const c = { ...co, id: `c_psm${k}`, fields: { ...co.fields, name: `Madeup Works ${k}`, website: `madeupworks${k}.example` } };
    seed.companies.push(c);
    return { ...structuredClone(one), id: `psmany${k}`, companyId: c.id };
  }) };
};
const SERVER: Member0[] = [...fresh(["Add", "Undo", "Not", "Late", "Client", "Goal", "Away", "Close", "Plan", "Look", "Off", "Want", "Call", "Prop", "Deal"]), ...fresh(["Free"], "free"), ["Had", "note", "pro"], ["Many", "note", "pro"], ["Late2", "late", "pro"]];
const UNSET = [...WORLD_UNSET, "RN_HOME3", "RN_SETUP3", "RN_FIRST_REPLY", "RN_FIRSTDAY", "RN_SESSION", "DATABASE_URL", "RN_PROPOSALS"];
Object.assign(process.env, startEnv(world("a", SERVER, (seed, s) => (thousand(seed, s), waiting(s, "Call", "call"), waiting(s, "Prop", "proposal")))), { RN_ADMIN_EMAILS: "look.start@example.com" });
for (const k of UNSET) delete process.env[k];
delete process.env.RN_PIPE_START;

const T = await import("../lib/table");
const A = await import("../lib/pipelineActions");
const M = await import("../lib/moneyStore");
// Birchwell Software, Dunmere Freight and Larkfield Energy in this world, by the id a page has.
const [BIRCH, DUN, LARK] = ["c_lpnorthwind", "c_lpfernhill", "c_lpmapleton"].map((x) => T.tableInternals.pubId(x));
const today = new Date().toISOString().slice(0, 10);
const view = async (k: string): Promise<Any> => A.pipelineViewFor(SERVER.some(([x]) => x === k) ? tokOf(k) : k);
const start = async (k: string): Promise<Any> => (await view(k)).start;
const act = async (k: string, a: Any): Promise<Any> => T.perform(tokOf(k), a, "https://post.example.com").then((r: Any) => ({ ok: true, ...r }), (e: Error) => ({ ok: false, message: e.message }));
const begun = (k: string, key: string, want?: string) => act(k, { type: "pipeline.begun", key, ...(want ? { want } : {}) });
const add = (k: string, id: string) => act(k, { type: "pipeline.add", companyIds: [id] });
const money = (k: string, op: Any) => M.moneyTap(tokOf(k), { today, ...op });
const kept = async (k: string) => ((await T.loadState()) as Any).pipeline?.[idOf(k)]?.begun;

try {
  console.log("\n1. Off, for the owner, for everyone");
  const { createTestMember } = await import("../lib/testMembers");
  check("off: Pipeline says nothing of it, and Me neither", !("start" in (await view("Off"))) && !("pipeStart" in ((await T.buildView(tokOf("Off"))).me as Any)));
  check("off: its action is not there", !(await begun("Off", "deals")).ok && (await kept("Off")) === undefined);
  await add("Off", BIRCH);
  check("off: a first company leaves no mark", (await kept("Off")) === undefined);
  process.env.RN_PIPE_START = "owner";
  await createTestMember(tokOf("Look"), { plan: "free" });
  const testTok = (await T.loadState()).members.at(-1)!.token;
  check("owner: the owner and the test members the owner made", !!(await start("Look"))?.deals && !!(await start(testTok))?.deals);
  check("owner: nobody else", !(await start("Add")) && !(await start(TOK.LONG)));
  process.env.RN_PIPE_START = "1";
  process.env.RN_BI = "0";
  check("without the look it is drawn on, nobody has it", !(await start("Add")) && !("pipeStart" in ((await T.buildView(tokOf("Add"))).me as Any)));
  process.env.RN_BI = "1";
  check("everyone at 1", !!(await start("Add"))?.deals && ((await T.buildView(tokOf("Add"))).me as Any).pipeStart === true);

  console.log("\n2. Pipeline: what ends its start page");
  const s0 = await start("Add");
  check("a new member: both start pages, and no action yet", s0.deals && s0.money && !s0.act && !s0.fresh, s0);
  check("read again and again, days later too: still there, and nothing is saved", !!(await A.pipelineViewFor(tokOf("Add"), Date.now() + 9 * DAY))?.start?.deals && (await kept("Add")) === undefined);
  await add("Add", BIRCH);
  const s1 = await start("Add");
  check("the first company ends it, and the note to them is the one action", !s1.deals && s1.fresh && s1.act?.key === "note", s1);
  check("Money's own page is untouched by it", s1.money === true);
  const made = await add("Undo", BIRCH);
  const u = await act("Undo", { type: "pipeline.remove", id: (await view("Undo")).entries[0].id });
  const s2 = await start("Undo");
  check("Undo of the first one: the working page with nothing on it, never the start page", (await view("Undo")).entries.length === 0 && !s2.deals && s2.fresh, { made, u, s2 });
  await begun("Not", "deals");
  const s3 = await start("Not");
  check("Not now: gone, with the first company as the one action", !s3.deals && s3.fresh && s3.act?.key === "first" && s3.act.id === null, s3);
  await begun("Not", "first");
  check("...and that one put away does not come back", !(await start("Not")).act);
  check("an existing member with deals never sees it, and keeps their own list", !(await start("Had")).deals && !(await start("Had")).fresh);
  await money("Late", { op: "addClient", name: "Alderbrook Labs", term: { kind: "retainer", amount: "7000", until: null, next: null, notice: 30 } });
  check("a client in Money ends Money's page, not Pipeline's", !!(await start("Late")).deals && !(await start("Late")).money, await start("Late"));
  check("an unknown key saves nothing", !(await begun("Want", "everything")).ok && (await kept("Want")) === undefined);

  console.log("\n3. The one action, until it is done once");
  const id = (await view("Add")).entries[0].id;
  await add("Add", DUN);
  check("the newest target has the note", (await start("Add")).act?.id === (await view("Add")).entries.find((e: Any) => e.id !== id)?.id);
  await act("Add", { type: "pipeline.move", id, stage: "sent" });
  check("sent once: the note is behind them, for the other target too", (await start("Add")).act?.key !== "note", await start("Add"));
  await act("Add", { type: "pipeline.move", id, stage: "reach" });
  check("moved back to Target: it stays behind them", (await start("Add")).act?.key !== "note", await start("Add"));
  check("a follow-up that is due", (await start("Late2")).act?.key === "follow", await start("Late2"));
  await begun("Late2", "follow");
  check("put away: the next one waits for its own day", (await start("Late2")).act === undefined, await start("Late2"));

  const c0 = await start("Call");
  check("a call in two days: getting ready for it is the one action", c0.act?.key === "call" && c0.act.id === (await view("Call")).entries[0].id && !c0.deals, c0);
  await begun("Call", "call");
  check("...once", !(await start("Call")).act, await start("Call"));
  check("a proposal with a check-in due: that is the one action", (await start("Prop")).act?.key === "proposal", await start("Prop"));
  const pid = (await view("Prop")).entries[0].id;
  await act("Prop", { type: "pipeline.move", id: pid, stage: "meeting" });
  check("moved back to Meeting with no call ahead: nothing is asked", !(await start("Prop")).act, await start("Prop"));
  await act("Prop", { type: "pipeline.move", id: pid, stage: "proposal" });
  await begun("Prop", "proposal");
  check("...and put away, once", !(await start("Prop")).act, await start("Prop"));

  console.log("\n3b. A name typed in Add a deal");
  const names = async (): Promise<string[]> => (await T.loadState()).companies.map((c) => c.name);
  const typed = (company: string, website?: string) => act("Deal", { type: "add", company, website, askSite: true });
  const SITE = "Add their website so Merlin knows the company.";
  const list0 = await names();
  for (const n of ["Vera Tran", "Marcus Bell", "Dana", "123", "12 34", "https://", "Client 1", "client #2"]) {
    const r = await typed(n);
    check(`"${n}" is on no list, and the website is asked for`, !r.ok && r.message === SITE, r);
  }
  const linked = await typed("Marcus Bell", "linkedin.com");
  check("LinkedIn's own address is not their website, and the line says so", !linked.ok && linked.message === "Add the company's own website, like company.com.", linked);
  const mail = await typed("John Smith", "gmail.com");
  check("nor is gmail.com", !mail.ok && mail.message === linked.message, mail);
  check("nothing went on the shared list", (await names()).join() === list0.join(), await names());
  const byName = await typed("Renee Oduya", "cinderhollow.example");
  const byNumber = await typed("123", "alderfield.example");
  const [n1, n2] = (await names()).slice(-2);
  check("with their website, the company goes by the website's name", byName.ok && byNumber.ok && /^cinder ?hollow$/i.test(n1) && /^alder ?field$/i.test(n2), [byName, byNumber, n1, n2]);
  const again = await typed("Dana", "https://www.cinderhollow.example/about");
  // A real company with its website is never refused, and goes by the name it was typed with (the coordinator's list, Dec 31, 2026).
  for (const [n, site] of REAL) {
    const r = await typed(n, site);
    check(`"${n}" with ${site} goes in as "${n}"`, r.ok && (await names()).at(-1) === n, [r.message, (await names()).at(-1)]);
  }
  const mill = await typed("Harborline Mill", "gmail.com");
  const after = await T.loadState();
  check("a company's name with gmail.com goes in without it", mill.ok && after.companies.at(-1)!.name === "Harborline Mill" && !JSON.stringify(after.values).includes("gmail.com"), mill);
  const list1 = (await names()).length;
  check("the same website again is the same company", again.ok && again.id === byName.id && list1 === list0.length + 3 + REAL.length, again);
  const plain = await typed("Quillfen Studio");
  check("a company's own name goes in as typed, with no website", plain.ok && (await names()).at(-1) === "Quillfen Studio", plain);
  const onFile = await typed("Dunmere Freight");
  check("a company on file is that company", onFile.ok && onFile.id === DUN, onFile);
  const dealt = await act("Deal", { type: "pipeline.deal", companyId: byName.id, stage: "sent", value: null, pitch: null });
  check("and the deal goes there", dealt.ok && (await view("Deal")).entries.some((e: Any) => e.company === byName.id), dealt);

  console.log("\n4. Money");
  await begun("Want", "money", "goal");
  const w = await start("Want");
  check("a tap on Set my goal: the page is behind them, and the goal comes first after it", !w.money && w.ahead[0] === "goal" && !!w.deals, w);
  await money("Goal", { op: "setGoal", amount: "17000" });
  check("a goal ends Money's page", !(await start("Goal")).money, await start("Goal"));
  await money("Client", { op: "addClient", name: "Millbrook AI", term: { kind: "retainer", amount: "7000", until: null, next: null, notice: 30 } });
  const cl = (await M.moneyFor(tokOf("Client"), { today }))!.clients[0];
  await money("Client", { op: "removeClient", client: cl.id });
  check("the first client taken off again: Money's page never comes back", !(await start("Client")).money, await start("Client"));
  const e1 = (await add("Away", LARK), (await view("Away")).entries[0].id);
  await act("Away", { type: "pipeline.move", id: e1, stage: "proposal" });
  check("a deal at Proposal is money: that page goes too", !(await start("Away")).money, await start("Away"));

  console.log("\n5. Plans, the member view, the account");
  await begun("Free", "deals");
  await T.tableInternals.mutate((s: Any) => void (s.billing.members[idOf("Free")] = structuredClone(s.billing.members[idOf("Add")])));
  check("a new plan does not bring it back", !(await start("Free")).deals);
  await T.tableInternals.mutate((s: Any) => void delete s.billing.members[idOf("Plan")]);
  check("...nor end it", !!(await start("Plan")).deals);
  const seen = await T.perform(tokOf("Look"), { type: "pipeline.begun", key: "deals" } as Any, "https://post.example.com", { asMember: true } as Any).then(() => true, () => false);
  check("an admin looking as a member saves nothing", (await kept("Look")) === undefined, { seen, kept: await kept("Look") });
  await begun("Close", "deals");
  const { closeAccount, purgeDue } = await import("../lib/account");
  await closeAccount(tokOf("Close"), {});
  await purgeDue(Date.now() + 400 * DAY);
  check("closing the account deletes what it had begun", (await kept("Close")) === undefined);

  console.log("\n6. Free, and what a card may say");
  const D = await import("../lib/dayList");
  const day = (await D.homeDay(tokOf("Goal"), "UTC", Date.now(), null, "look")) as Any;
  check("no company is there because it visited their website", !/visit/i.test(JSON.stringify(day.picks)));
  check("every company shown has a reason of its own", day.picks.every((p: Any) => p.head && !/^You haven't added/.test(p.head)), day.picks.map((p: Any) => p.head));

  console.log("\n7. A thousand companies");
  const time = async () => {
    const t: number[] = [];
    for (let k = 0; k < 7; k++) {
      const t0 = performance.now();
      await view("Many");
      t.push(performance.now() - t0);
    }
    return t.sort((a, b) => a - b)[3];
  };
  await time();
  const on = await time();
  delete process.env.RN_PIPE_START;
  const off = await time();
  process.env.RN_PIPE_START = "1";
  check(`Pipeline is read as fast as before (${on.toFixed(0)} ms, ${off.toFixed(0)} ms off)`, on < off * 1.25 + 15, { on, off });

  const pw = PORT ? findPlaywright() : null;
  if (!pw) console.log("\nSKIP the pages: PIPESTART_PORT is not set, or no browser");
  else {
    console.log("\n8. The pages");
    const base = `http://localhost:${PORT}`;
    const PEOPLE = ["Stay", "Add", "Cancel", "Name", "Not", "Fail", "Else", "Hold", "MStay", "MClient", "MGoal", "MFiles", "MBuild", "MDeal", "MNot", "MFail", "Phone", "PhoneM", "Words", "Clicks", "Call", "Prop", "Person"];
    const FREE = ["Free", "Pro", "Unlock"];
    const errors: string[] = [];
    const serve = async (name: string, flags: Record<string, string>) => {
      const env: Any = { ...process.env, ...startEnv(world(name, [...fresh(PEOPLE), ...fresh(FREE, "free"), ["Had", "note", "pro"], ["None", "empty", "pro"]], (_, s) => (waiting(s, "Call", "call"), waiting(s, "Prop", "proposal"))), base), ...flags };
      for (const k of UNSET) if (!(k in flags)) delete env[k];
      const sv: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: "ignore" });
      for (let i = 0; i < 150; i++) {
        await new Promise((r) => setTimeout(r, 400));
        if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break;
      }
      return async () => {
        const gone = new Promise((r) => sv.once("exit", r));
        sv.kill("SIGTERM");
        await gone;
      };
    };
    const br = await pw.chromium.launch();
    const open = async (k: string, width = 1440, q = "?p=pipeline"): Promise<Any> => {
      const ctx = await br.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, timezoneId: "UTC", reducedMotion: "reduce" });
      await ctx.addCookies([{ name: "rn_table", value: tokOf(k), url: base }]);
      await ctx.route((x: URL) => !x.href.startsWith(base) && !/^(data|blob):/.test(x.href), (r: Any) => r.abort());
      await ctx.addInitScript("globalThis.__name = (f) => f");
      const p = await ctx.newPage();
      p.setDefaultTimeout(20_000);
      p.on("pageerror", (e: Any) => errors.push(`${k}: ${String(e).slice(0, 200)}`));
      await p.goto(`${base}/${q}`, { waitUntil: "domcontentloaded" });
      return p;
    };
    const HILL = '[data-start="deals"]';
    const MONEY = '[data-start="money"]';
    const up = (p: Any, q: string) => p.locator(q).first().waitFor();
    /** One designed action on the page, this one. */
    const oneAct = async (p: Any, k: string) => (await up(p, `[data-start-act="${k}"]`), (await p.locator("[data-start-act]").count()) === 1);
    const gone = (p: Any, q: string) => p.locator(q).waitFor({ state: "detached" });
    const side = (p: Any, name: string) => p.locator("nav button, nav a", { hasText: new RegExp(`^${name}`) }).first().click();
    const toMoney = async (p: Any) => (await up(p, HILL), await side(p, "Money"), await up(p, MONEY));
    /** What the server has for them, whatever the page shows. */
    const has = async (k: string): Promise<Any> => (await fetch(`${base}/api/table?pipeline=1`, { headers: { cookie: `rn_table=${tokOf(k)}` } }).then((r) => r.json())).start;
    const until = async (f: () => Promise<boolean>) => {
      for (let i = 0; i < 40; i++) {
        if (await f()) return true;
        await new Promise((r) => setTimeout(r, 150));
      }
      return false;
    };
    const walk = async (name: string, f: () => Promise<void>) => {
      if (only && !only.test(name)) return;
      try {
        await f();
      } catch (e) {
        check(`${name}: ${(e as Error).message.split("\n").slice(0, 6).join(" ")}`, false);
        if (process.env.PIPESTART_SHOT) for (const c of br.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${process.env.PIPESTART_SHOT}/fail-${name.replace(/\W+/g, "-")}.png` }).catch(() => {});
      }
      for (const c of br.contexts()) await c.close();
    };
    /** A page nothing on it was tapped: a new device sees the same, and nothing was saved. */
    const stays = async (say: string, k: string, q: string) => {
      const key = q === HILL ? "deals" : "money";
      const s = await has(k);
      const p = await open(k);
      if (q === MONEY) await toMoney(p);
      else await up(p, q);
      check(`${say}: it is there on the next visit`, s?.[key] === true, s);
      await p.context().close();
    };
    /** Behind them for good: on the server, after a reload, and on another device at another width. */
    const over = async (say: string, k: string, q: string) => {
      const key = q === HILL ? "deals" : "money";
      const saved = await until(async () => !(await has(k))?.[key]);
      const p = await open(k, 1440);
      if (q === MONEY) await side(p, "Money");
      await p.locator(q === MONEY ? ".bi-page h1" : ".bi-page, .pn").first().waitFor();
      await p.waitForTimeout(700);
      const back = await p.locator(q).count();
      await p.reload();
      await p.waitForTimeout(1500);
      check(`${say}: gone for good, on a second device and after a reload`, saved && back === 0 && (await p.locator(HILL).count()) === (q === MONEY && (await has(k)).deals ? 1 : 0), { saved, back });
      await p.context().close();
    };
    let stop = await serve("p1", {});
    try {
      await walk("Pipeline stays", async () => {
        const p = await open("Stay");
        await up(p, `${HILL} [data-pick-add]`);
        check("New members land on Deals", (await p.locator("nav [aria-current]", { hasText: /^Deals$/ }).count()) > 0 || (await p.locator(HILL).isVisible()));
        await p.locator(".ps-land").click({ position: { x: 640, y: 300 }, force: true });
        await p.locator(".ps-stages li").first().click({ position: { x: 30, y: 180 } });
        await p.locator(".ps-hero .h4-art").click({ position: { x: 20, y: 20 } });
        await p.locator("#ps-h").click();
        await p.waitForTimeout(500);
        check("a tap on the land, a stage, a picture or the headline ends nothing", (await p.locator(HILL).isVisible()) && (await has("Stay")).deals === true);
        for (const to of ["Companies", "Home", "Money"]) {
          await side(p, to);
          await p.waitForTimeout(900);
          if (to === "Money") await side(p, "Deals");
          else await side(p, "Pipeline");
          await up(p, HILL);
        }
        check("left by the menu three times, and there again each time", true);
        await p.locator('header button[aria-label*="otif" i], button[aria-label*="notif" i]').first().click();
        await p.waitForTimeout(500);
        await p.keyboard.press("Escape");
        const find = p.locator('input[placeholder^="Search companies"], button:has-text("Search companies")').first();
        await find.click();
        await p.waitForTimeout(500);
        await p.keyboard.press("Escape");
        await p.waitForTimeout(500);
        check("the bell and the search change nothing", (await p.locator(HILL).isVisible()) && (await has("Stay")).deals === true);
        await p.reload();
        await up(p, HILL);
        await stays("Pipeline, after all of it", "Stay", HILL);
      });
      await walk("Pipeline add", async () => {
        const p = await open("Add");
        await p.locator(`${HILL} .h4-say [data-pick-add]`).click();
        await gone(p, HILL);
        await oneAct(p, "note");
        const now: Any = await p.evaluate(() => ({ h1: document.querySelector(".bi-hd h1")?.textContent, hero: document.querySelectorAll(".ps-land, .h4-hero").length, more: document.querySelector("[data-suggested]")?.getAttribute("data-suggested"), acts: document.querySelectorAll("[data-start-act]").length }));
        check("right after the first add: the working board, no landscape, no hero, one designed action", now.hero === 0 && now.acts === 1 && now.h1 === "Your deals", now);
        await p.locator('[data-start-act="note"] h2').waitFor();
        const say = await p.locator('[data-start-act="note"]').innerText();
        check("the note is ready, in Sent", /^Your note to \w+ is ready\.\s+Read the note$/.test(say.trim()), say);
        check("companies that fit wait in Target, plain, while there are fewer than three", now.more === "3", now);
        await p.getByRole("button", { name: "Undo" }).click();
        await until(async () => (await p.locator("[data-start-act]").count()) === 0);
        check("Undo of the first add: the working board with its button to add, never the start page", (await p.locator(HILL).count()) === 0 && (await p.locator(".bi-hd h1").innerText()) === "Your deals" && (await p.locator(".bi-hd button", { hasText: "+ Add a deal" }).count()) === 1);
        for (let k = 0; k < 3; k++) {
          await p.locator("[data-suggested] [data-pick-add]:enabled").first().click();
          await p.waitForTimeout(900);
        }
        check("three of their own: the suggestions are gone", await until(async () => (await p.locator("[data-suggested]").count()) === 0));
        await p.locator("[data-start-away]").click();
        check("the action put away is gone", await until(async () => (await p.locator("[data-start-act]").count()) === 0));
        await over("Add to pipeline", "Add", HILL);
      });
      await walk("Pipeline Add a deal, then closed", async () => {
        const p = await open("Cancel");
        await p.locator(`${HILL} [data-start-add]`).click();
        await p.locator(".pl2-drawer").waitFor();
        await until(async () => !(await has("Cancel")).deals);
        await p.waitForTimeout(1200);
        check("the form is open: the page under it has not changed", (await p.locator(HILL).count()) === 1 && (await p.locator(".pl2-drawer").count()) === 1);
        await p.keyboard.press("Escape");
        await gone(p, HILL);
        check("closed: the working page, with the first company as its one action", await oneAct(p, "first"));
        await over("Add a deal, closed", "Cancel", HILL);
      });
      await walk("Pipeline a company's name", async () => {
        const p = await open("Name");
        await p.locator(`${HILL} .ps-co-t`).first().click();
        await p.waitForTimeout(1500);
        await over("A company's name", "Name", HILL);
      });
      await walk("Pipeline Not now", async () => {
        const p = await open("Not");
        await p.locator(`${HILL} [data-start-not]`).click();
        await gone(p, HILL);
        check("Not now passes the page, with one designed action on it", (await oneAct(p, "first")) && (await p.locator("[data-suggested]").count()) === 1);
        await over("Not now", "Not", HILL);
      });
      await walk("Pipeline a tap that does not save", async () => {
        const p = await open("Fail");
        await up(p, `${HILL} [data-pick-add]`);
        await p.route("**/api/table*", (r: Any) => (r.request().method() === "POST" ? r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"That didn\'t save."}' }) : r.fallback()));
        await p.locator(`${HILL} [data-start-not]`).click();
        await p.waitForTimeout(1500);
        const one = await p.locator(HILL).count();
        await p.locator(`${HILL} .h4-say [data-pick-add]`).click();
        await p.waitForTimeout(2000);
        check("Not now and Add to pipeline that fail: the page stays", one === 1 && (await p.locator(HILL).count()) === 1);
        await p.locator(`${HILL} [data-start-add]`).click();
        await p.locator(".pl2-drawer").waitFor();
        await p.keyboard.press("Escape");
        await p.waitForTimeout(1500);
        check("Add a deal closed, and never saved: the page stays", (await p.locator(HILL).count()) === 1);
        await p.context().close();
        await stays("After three taps that failed", "Fail", HILL);
      });
      await walk("Pipeline, added somewhere else", async () => {
        const p = await open("Else");
        await up(p, HILL);
        await fetch(`${base}/api/table`, { method: "POST", headers: { "content-type": "application/json", origin: base, cookie: `rn_table=${tokOf("Else")}` }, body: JSON.stringify({ action: { type: "pipeline.add", companyIds: [BIRCH] } }) });
        await over("A company added on another page", "Else", HILL);
      });
      await walk("An existing member", async () => {
        const p = await open("Had");
        await p.locator(".bi-page h1").waitFor();
        await p.waitForTimeout(1500);
        check("a member with deals never sees it, and has their list", (await p.locator(HILL).count()) === 0 && (await p.locator('.bi-tabs [aria-pressed="true"]').innerText()) === "List" && (await p.locator("[data-suggested]").count()) === 0);
      });
      await walk("Free", async () => {
        const p = await open("Free");
        await up(p, `${HILL} [data-pick-open]`);
        const t: Any = await p.evaluate(() => ({ free: document.querySelectorAll("[data-start] [data-pick-open]").length, pro: document.querySelectorAll("[data-start-pro]").length, text: (document.querySelector("[data-start]") as HTMLElement).innerText, first: (document.querySelector("[data-start] h1") as HTMLElement).innerText }));
        check("one free unlock, and one ask for Pro", t.free === 1 && t.pro === 1, t);
        check("a locked company is This company, and no visitor is offered", t.first.startsWith("This company") && !/visited/i.test(t.text), t.first);
        await side(p, "Home");
        await p.locator(".h4[data-home4] h1").first().waitFor();
        check("the free one is the same company as on Home", (await p.locator(".h4[data-home4] h1, .h4-hero h1").first().innerText()).replace(/\s+/g, " ") === t.first.replace(/\s+/g, " "), await p.locator(".h4 h1").first().innerText());
        const q = await open("Unlock");
        await q.locator(`${HILL} [data-pick-open]`).first().click();
        await over("Unlock free", "Unlock", HILL);
        const r = await open("Pro");
        await r.locator("[data-start-pro]").click();
        await until(async () => !(await has("Pro")).deals);
        await r.waitForTimeout(1000);
        check("the Pro page is over it: nothing under it changed", (await r.locator(HILL).count()) === 1);
        await r.keyboard.press("Escape");
        await gone(r, HILL);
        await over("See names with Pro, then back", "Pro", HILL);
      });
      await walk("A call ahead", async () => {
        const p = await open("Call");
        const act = await oneAct(p, "call");
        const say: string = await p.locator('[data-start-act="call"]').innerText();
        check("a call ahead: who, when, and one button", act && /^Your call with Dana is .+ at 2(:00)? PM\.\s+Get ready$/.test(say.trim()), say);
        const m = await open("Call", 390);
        await oneAct(m, "call");
        const top: string = await m.locator(".pn").first().innerText();
        check("a phone never says there is nothing to do above it", top.includes("Here's your next step.") && !/Nothing to do/.test(top), top.slice(0, 200));
        await p.locator('[data-start-act="call"] [data-start-go]').click();
        await gone(p, '[data-start-act="call"]');
        await p.locator("h1", { hasText: "Dunmere Freight" }).first().waitFor();
        check("Get ready opens that company, and is done", !(await has("Call")).act);
        const q = await open("Call");
        await q.locator(".bi-page h1").first().waitFor();
        await q.waitForTimeout(1200);
        check("on another device it is behind them", (await q.locator("[data-start-act]").count()) === 0);
      });
      await walk("A proposal to check on", async () => {
        const p = await open("Prop");
        const act = await oneAct(p, "proposal");
        const say: string = await p.locator('[data-start-act="proposal"]').innerText();
        check("a proposal with a check-in due: the company and one button", act && /^Check in on your proposal to Larkfield Energy\.\s+Write a note$/.test(say.trim()), say);
        await p.locator('[data-start-act="proposal"] [data-start-go]').click();
        const box = p.locator("textarea:visible").first();
        await box.waitFor();
        await until(async () => (await box.inputValue()).length > 20);
        check("Write a note opens the note, and sends nothing", (await box.inputValue()).length > 20 && (await has("Prop")).act?.key === "proposal", await box.inputValue());
        await p.context().close();
        const q = await open("Prop");
        await oneAct(q, "proposal");
        await q.locator("[data-start-away]").click();
        check("put away, it is gone", await until(async () => (await q.locator("[data-start-act]").count()) === 0 && !(await has("Prop")).act));
      });
      await walk("Add a deal, a person's name", async () => {
        const p = await open("Person");
        const deals = async (): Promise<Any[]> => (await fetch(`${base}/api/table?pipeline=1`, { headers: { cookie: `rn_table=${tokOf("Person")}` } }).then((r) => r.json())).entries ?? [];
        await p.locator(`${HILL} [data-start-add]`).click();
        const box = p.locator(".pl2-drawer");
        await box.waitFor();
        const field = box.locator("input").first();
        await field.fill("Renee Oduya");
        await p.waitForTimeout(600);
        await field.press("Enter");
        const ask = box.locator(".site-ask");
        await ask.waitFor();
        check("the website is asked for, with no way past it", (await ask.locator("button", { hasText: "Skip" }).count()) === 0 && !/new to Merlin/.test(await box.innerText()), await ask.innerText());
        await box.getByRole("button", { name: "Add deal", exact: true }).click();
        await box.getByText("Add their website so Merlin knows the company.").waitFor();
        check("Add deal says so, and adds nothing", (await deals()).length === 0);
        await ask.locator("input").fill("pinecrestlabs.example");
        await box.getByRole("button", { name: "Add deal", exact: true }).click();
        check("with the website, the deal is at the company of that website", await until(async () => (await deals()).some((e) => /^pinecrest ?labs$/i.test(e.name))), await deals());
      });
      await walk("Money stays", async () => {
        const p = await open("MStay");
        await toMoney(p);
        const said: string = (await p.locator(MONEY).innerText()).replace(/\s+/g, " ");
        check("Money: the gap to the goal, the line under it, and an example that says so", said.startsWith("Close the gap to your income goal. See how much to add and when each contract ends.") && /Third client Gap to goal Example/.test(said) && said.includes("See how far you have to go."), said);
        await p.locator(".pm-art").click({ position: { x: 300, y: 200 } });
        await p.locator(".pm-ways li b").first().click();
        await side(p, "Companies");
        await p.waitForTimeout(800);
        await side(p, "Pipeline");
        await p.waitForTimeout(500);
        await side(p, "Money");
        await up(p, MONEY);
        await p.reload();
        await p.waitForTimeout(1500);
        await stays("Money, after the chart, a title, the menu and a reload", "MStay", MONEY);
        check("and Pipeline has its own", (await has("MStay")).deals === true);
      });
      await walk("Money Not now", async () => {
        const p = await open("MNot");
        await toMoney(p);
        await p.locator(`${MONEY} [data-start-not]`).click();
        await gone(p, MONEY);
        const act = await oneAct(p, "client");
        const t: string = await p.locator(".bi-page").innerText();
        check("the working page, its example says it is one, and one designed action", act && /An example of your next 12 months/.test(t) && (t.match(/Add a client/g) ?? []).length === 1, t.slice(0, 300));
        await over("Money, Not now", "MNot", MONEY);
      });
      for (const [k, go, name] of [["MClient", "client", "Add a client"], ["MGoal", "goal", "Set my goal"], ["MBuild", "build", "Build my list"]] as const)
        await walk(`Money ${name}`, async () => {
          const p = await open(k);
          await toMoney(p);
          await p.locator(`${MONEY} [data-money-go="${go}"]`).click();
          await p.waitForTimeout(1500);
          await p.locator("button", { hasText: /^‹\s*Money$|^Money$|Back|Cancel/ }).first().click({ timeout: 3000 }).catch(() => p.keyboard.press("Escape"));
          await over(`${name}, then back`, k, MONEY);
          check(`...and it is the one designed action there`, (await has(k)).ahead[0] === go || go === "build", await has(k));
        });
      await walk("Money Choose files", async () => {
        const p = await open("MFiles");
        await toMoney(p);
        const pick = p.waitForEvent("filechooser");
        await p.locator(`${MONEY} [data-money-go="upload"]`).click();
        await pick;
        await until(async () => !(await has("MFiles")).money);
        await p.waitForTimeout(1200);
        check("the file picker is open: the page has not changed", (await p.locator(MONEY).count()) === 1);
        await p.locator("[data-start-files]").evaluate((e: Element) => e.dispatchEvent(new Event("cancel")));
        await gone(p, MONEY);
        check("closed with no file: the working page, and uploading is the one action", await oneAct(p, "upload"));
        await over("Choose files, closed", "MFiles", MONEY);
      });
      await walk("Money Add a deal", async () => {
        const p = await open("MDeal");
        await toMoney(p);
        await p.locator(`${MONEY} [data-money-go="deal"]`).click();
        await p.locator(".pl2-drawer").waitFor();
        await p.waitForTimeout(1200);
        check("the form is open: the page under it has not changed", (await p.locator(MONEY).count()) === 1);
        await p.keyboard.press("Escape");
        await over("Add a deal in Money, closed", "MDeal", MONEY);
      });
      await walk("Money, a tap that does not save", async () => {
        const p = await open("MFail");
        await toMoney(p);
        await p.route("**/api/table*", (r: Any) => (r.request().method() === "POST" ? r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"That didn\'t save."}' }) : r.fallback()));
        await p.locator(`${MONEY} [data-start-not]`).click();
        await p.waitForTimeout(1500);
        check("Not now that fails: the page stays", (await p.locator(MONEY).count()) === 1);
        await p.context().close();
        await stays("Money, after a tap that failed", "MFail", MONEY);
      });
      await walk("Every size", async () => {
        for (const w of [1440, 1280, 1024, 834, 390]) {
          const p = await open("Words", w);
          await up(p, `${HILL} [data-pick-add]`);
          await p.waitForTimeout(500);
          const x: Any = await p.evaluate(() => {
            const el = document.querySelector("[data-start]") as HTMLElement;
            const over: string[] = [];
            const box = (e: Element) => e.getBoundingClientRect();
            for (const li of el.querySelectorAll(".ps-stages li")) {
              const [a, b] = [box(li.querySelector("p")!), box(li.querySelector(".ps-pic")!)];
              if (a.bottom > b.top && a.top < b.bottom && a.right > b.left && a.left < b.right) over.push((li as HTMLElement).innerText);
            }
            return { wide: document.documentElement.scrollWidth - innerWidth, over, small: [...el.querySelectorAll("button, a")].filter((e) => box(e).height > 0 && box(e).height < 43.5).map((e) => (e as HTMLElement).innerText), prop: el.innerText.includes("Merlin reminds you to check in."), build: /tracks engagement/.test(el.innerText) };
          });
          check(`${w}: it fits, big taps, no words on a picture`, x.wide <= 0 && !x.over.length && !x.small.length, x);
          check(`${w}: Proposals is coming soon, so the old line stands`, x.prop && !x.build);
          await p.context().close();
          const m = await open("PhoneM", w);
          await up(m, HILL);
          if (w < 1024) await m.locator("button", { hasText: /^Money$/ }).first().click();
          else await side(m, "Money");
          await up(m, MONEY);
          const y: Any = await m.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll("[data-start] button")].filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => (e as HTMLElement).innerText) }));
          check(`${w}: Money's fits, with big taps`, y.wide <= 0 && !y.small.length, y);
          const z: Any = await m.evaluate(() => {
            const art = document.querySelector(".pm-art") as HTMLElement;
            const a = art.getBoundingClientRect();
            const svg = [...art.querySelectorAll("svg")].filter((e) => e.getBoundingClientRect().height > 0);
            const words = [...svg.flatMap((e) => [...e.querySelectorAll("text")]), ...art.querySelectorAll(".pm-key li")].map((e) => ({ t: e.textContent ?? "", b: e.getBoundingClientRect() }));
            const hit = words.flatMap((x, i) => words.slice(i + 1).filter((o) => x.b.left < o.b.right - 1 && x.b.right > o.b.left + 1 && x.b.top < o.b.bottom - 1 && x.b.bottom > o.b.top + 1).map((o) => `${x.t} / ${o.t}`));
            return { charts: svg.length, hit, out: words.filter((x) => x.b.left < a.left || x.b.right > a.right || x.b.top < a.top || x.b.bottom > a.bottom).map((x) => x.t), tiny: Math.min(...words.map((x) => x.b.height)), flags: words.filter((x) => /goal:|Goal reached|Contract ends/.test(x.t)).length };
          });
          check(`${w}: one chart, its three flags, and no word on another`, z.charts === 1 && z.flags === 3 && !z.hit.length && !z.out.length && z.tiny > 12, z);
          await m.context().close();
        }
      });
      await walk("Nothing that fits", async () => {
        const p = await open("None");
        await up(p, `${HILL} [data-start-add]`);
        check("no match: the member names the first company, and no list is padded", (await p.locator(`${HILL} [data-pick]`).count()) === 0 && (await p.locator(`${HILL} [data-start-add]`).count()) === 1);
      });
      check("no page broke", !errors.length, errors);
    } finally {
      await stop();
    }
    stop = await serve("p2", { RN_PROPOSALS: "on", RN_MONEY_SOW: "0", RN_MONEY_BUILD: "0" });
    try {
      await walk("Proposals open", async () => {
        for (const w of [1440, 1280, 390]) {
          const p = await open("Words", w);
          await up(p, `${HILL} [data-pick-add]`);
          await p.waitForTimeout(500);
          const x: Any = await p.evaluate(() => {
            const li = [...document.querySelectorAll(".ps-stages li")][3] as HTMLElement;
            const say = li.querySelector("p")!;
            const [a, b] = [say.getBoundingClientRect(), li.querySelector(".ps-pic")!.getBoundingClientRect()];
            const land = document.querySelector(".ps-land")!.getBoundingClientRect();
            // The sun, as it stands on the stretched land.
            const [sx, sy, rx, ry] = [land.left + (1014 / 1080) * land.width, land.top + (226 / 520) * land.height, (116 / 1080) * land.width, (116 / 520) * land.height];
            const r = document.createRange();
            r.selectNodeContents(say);
            const hit = [...r.getClientRects()].some((q) => [[q.right, q.bottom], [q.right, q.top]].some(([px, py]) => ((px - sx) / rx) ** 2 + ((py - sy) / ry) ** 2 < 1));
            return { text: say.textContent, lines: Math.round(a.height / parseFloat(getComputedStyle(say).lineHeight)), pic: a.bottom > b.top && a.left < b.right && a.right > b.left && a.top < b.bottom, hit };
          });
          check(`${w}: a member who can open Proposals reads what Merlin does there, clear of the sun and the picture`, x.text === "Merlin builds your proposal and tracks engagement." && !x.pic && (w < 600 || !x.hit), x);
          await p.context().close();
        }
        const p = await open("Words");
        await toMoney(p);
        const n = await p.locator(".pm-ways li").evaluateAll((l: Element[]) => l.map((e) => e.className));
        check("Money with uploads and the apps off: one way in, and no hole", n.join() === "goal", n);
      });
    } finally {
      await stop();
    }
    stop = await serve("p3", { RN_PIPE_START: "0" });
    try {
      await walk("Off", async () => {
        const p = await open("Words");
        await p.locator(".bi-page, .pn").first().waitFor();
        await p.waitForTimeout(2000);
        check("off: no start page, no designed action, no suggestion", (await p.locator("[data-start], [data-start-act], [data-suggested]").count()) === 0);
        const h = await open("Words", 1440, "");
        await h.locator("[data-pick-add]").first().waitFor();
        check("off: Home says Add to pipeline too", (await h.locator("[data-pick-add]").first().innerText()) === "Add to pipeline");
      });
      check("no page broke", !errors.length, errors);
    } finally {
      await stop();
      await br.close();
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
