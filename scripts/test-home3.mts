/**
 * The new Home (RN_HOME3, lib/home3.ts, app/post/ui3/home3; owner, Dec 30, 2026, drawing B): one company leads, next up, one ask with
 * its picture, two small tiles. On Home's made-up world (scripts/homeLoopWorld.mts):
 *
 *   npx tsx scripts/test-home3.mts                                       who has it, the server's day, and what each part says
 *   npm run build && HOME3_PORT=7311 npx tsx scripts/test-home3.mts       and then the page, in Chromium at 390 and 1280
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ID, PICKABLE, TOK, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";
import { oneDay } from "./oneDay.mjs";
import { findPlaywright } from "./perf-pages.mts";

await oneDay(3);
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 900)}`}`);
};
const ROOT = path.join(import.meta.dirname, "..");
const PORT = Number(process.env.HOME3_PORT ?? 0);
const DAY = 86_400_000;
const dir = mkdtempSync(path.join(tmpdir(), "rn-home3-"));
const world = (name: string) => {
  const d = path.join(dir, name);
  mkdirSync(d);
  writeWorld(d);
  const f = path.join(d, "intel.json");
  const s = JSON.parse(readFileSync(f, "utf8"));
  // Nothing to pick, and one target from last week.
  s.pipeline[ID.CALM] = { entries: [{ ...s.pipeline[ID.NEW].entries[0], id: "plcalm1" }], intros: [] };
  writeFileSync(f, JSON.stringify(s));
  return d;
};
const LOOK = { RN_UI2: "on", RN_WARM2: "1", RN_LOOK2: "1", RN_JOBS: "0" };
Object.assign(process.env, worldEnv(world("a")), LOOK, { RN_ADMIN_EMAILS: "loop-new@example.com,loop-long@example.com" });
for (const k of [...WORLD_UNSET, "RN_HOME3", "RN_SETUP3", "RN_LOOK_HOME", "RN_FIRST_REPLY", "DATABASE_URL"]) delete process.env[k];

const T = await import("../lib/table");
const D = await import("../lib/dayList");
const P = await import("../app/post/ui3/home3/plan");
const H = await import("../lib/home3");
const now = Date.now();
const me = async (tok: string) => (await T.buildView(tok)).me as Any;
const dayOf = async (k: Who): Promise<Any> => D.homeDay(TOK[k], "UTC", now);

try {
  console.log("\n1. Who has it");
  check("off: nobody, and Me says nothing of it", !("home3" in (await me(TOK.NEW))));
  const before = JSON.stringify(await dayOf("NEW"));
  const was = JSON.parse(before);
  check("off: the day carries nothing of the new Home's", was.picks.length > 0 && !was.picks.some((p: Any) => "way" in p || p.can === "pro") && !was.targets.some((t: Any) => "later" in t), was.picks);
  process.env.RN_HOME3 = "owner";
  const { createTestMember } = await import("../lib/testMembers");
  await createTestMember(TOK.NEW, { plan: "free" });
  const mine = (await T.loadState()).members.at(-1)!.token;
  await createTestMember(TOK.LONG, { plan: "free" });
  const theirs = (await T.loadState()).members.at(-1)!.token;
  check("owner: the owner and the test members the owner made", (await me(TOK.NEW)).home3 === true && (await me(mine)).home3 === true);
  check("owner: no other member, another admin and their test members included", ![await me(TOK.LONG), await me(theirs), await me(TOK.FREE)].some((m) => m.home3));
  process.env.RN_HOME3 = "1";
  check("everyone at 1", (await me(TOK.FREE)).home3 === true);

  console.log("\n2. The day");
  const day = await dayOf("NEW");
  check("each company of the day carries its way in", day.picks.length > 1 && day.picks.every((p: Any) => p.way), day.picks);
  const lead = P.leadOf(day);
  check("the day's first company leads", lead.is === "pick" && lead.p === day.picks[0], lead);
  check("the lead's way in names somebody", P.hasWay(P.wayOf(lead)), P.wayOf(lead));
  check("next up: two at most, never the lead", P.nextOf(day, lead).length <= 2 && !P.nextOf(day, lead).some((p) => lead.is === "pick" && p === lead.p));
  const long = await dayOf("LONG");
  const fl = P.leadOf(long);
  check("something to follow up leads before a new company", fl.is === "follow" && fl.f === long.follow[0], fl);
  check("Pipeline's tile counts what the lead does not say", P.pipeWords(long, fl) === `${long.follow.length - 1} more deals need a follow-up.`, P.pipeWords(long, fl));

  const free = await dayOf("FREE");
  const said = JSON.stringify(free);
  const NAMES = PICKABLE.flatMap(([id, n]) => [id, n]);
  check("Free: no locked company's name or id is in the answer", !NAMES.some((n) => said.includes(n)), NAMES.filter((n) => said.includes(n)));
  check("Free: one to open free, and the next one says what Pro does", free.picks[0]?.can === "open-free" && free.picks[1]?.can === "pro" && !free.picks.some((p: Any) => p.way), free.picks);
  check("Free: the one behind Pro never leads", P.leadOf({ ...free, picks: free.picks.slice(1), targets: [] }).is === "none");

  const calm = await dayOf("CALM");
  const cl = P.leadOf(calm);
  check("nothing new: a target still waiting for its note leads", cl.is === "target", cl);
  check("and Pipeline's tile does not say it again", P.pipeWords(calm, cl) === null, P.pipeWords(calm, cl));
  const e = calm.targets[0].entry;
  await T.perform(TOK.CALM, { type: "pipeline.hideRow", key: H.waitKey(e) } as Any);
  const later = await dayOf("CALM");
  check("Not now: the target stays on Pipeline and stops leading", later.targets.length === 1 && later.targets[0].later === true && P.leadOf(later).is === "none", later.targets);
  check(`for ${H.WAIT_DAYS} days`, H.waitOff({ [H.waitKey(e)]: new Date(now).toISOString() }, e, now + (H.WAIT_DAYS - 1) * DAY) && !H.waitOff({ [H.waitKey(e)]: new Date(now).toISOString() }, e, now + H.WAIT_DAYS * DAY));
  await T.perform(TOK.CALM, { type: "pipeline.hideRow", key: H.waitKey(e), undo: true } as Any);
  check("Undo brings it back", P.leadOf(await dayOf("CALM")).is === "target");

  console.log("\n3. The words");
  const w = (x: object) => x as Any;
  check("a locked company never says who is known there", P.wayLine(undefined) === null && P.wayLine(w({ kind: "locked" })) === null && P.wayLine(w({ kind: "find", head: "x" })) === "You know nobody there yet.");
  check("no way in is said as that", P.isCold(w({ kind: "write", record: true, nodes: [{ role: "you" }, { role: "decides" }] })) && !P.isCold(w({ kind: "write", linked: true, record: true, nodes: [{ role: "you" }, { role: "decides" }] })));
  check("how new the news is", P.ageLine("Signal this week") === "New this week." && P.ageLine("Signal 20 days ago") === "The news is from 20 days ago." && P.ageLine("anything else") === null);
  check("the network's tile: one and many", P.netWords(1, 0)!.say === "1 fractional serves your buyers." && P.netWords(3, 0)!.say === "3 fractionals serve your buyers." && P.netWords(0, 1)!.say === "You have a way into 1 company." && P.netWords(0, 0) === null);
  check("Home says Crystal Ball's own number", P.newWords(0) === "No new companies today." && P.newWords(1) === "1 company is new this week." && P.newWords(4) === "4 companies are new this week.");
  check("the ask is never what the lead's own button does", P.skipOf(lead).join() === "pipeline,draft,sent" && P.skipOf({ is: "none" }).join() === "pipeline");

  console.log("\nAsks that stay");
  const J = await import("../app/post/journey");
  const every = [...new Set([...J.JOURNEY_ORDER, ...J.JOURNEY_AFTER3])];
  check("Not now is only on what needs an outside account or another person", every.filter((k) => !P.staysOn(k)).sort().join() === "invite,network,sent,slack", every.filter((k) => !P.staysOn(k)));
  check("an email they can't pay for never holds the asks after it", P.cantNow({ credits: 2 }).join() === "unlock" && P.cantNow({ credits: 25, unlocksLeft: 0 }).join() === "unlock" && !P.cantNow({ credits: 3 }).length && !P.cantNow({ credits: 0, plan: { freeEmails: 1 } }).length);
  check("a role reads one way inside a sentence, and a company's own name is left alone", P.sayRole("Birchwell Software is hiring a Fractional CRO.") === "Birchwell Software is hiring a fractional CRO." && P.sayRole("Fractional Works is hiring a Fractional VP Sales.") === "Fractional Works is hiring a fractional VP Sales." && P.sayRole("A fractional CFO seat just ended at Kestrel Bio.") === "A fractional CFO seat just ended at Kestrel Bio.");

  if (!PORT) console.log("\nHOME3_PORT is not set: the page is not opened here");
  else {
    console.log("\n4. The page");
    const base = `http://localhost:${PORT}`;
    const env: Any = { ...process.env, ...worldEnv(world("b"), base), ...LOOK, RN_HOME3: "1" };
    for (const k of WORLD_UNSET) delete env[k];
    const sv: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: "ignore" });
    process.on("exit", () => sv.kill("SIGTERM"));
    for (let i = 0; i < 160 && !(await fetch(`${base}/api/health`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 400));
    const br = await findPlaywright()!.chromium.launch();
    const errs: string[] = [];
    const open = async (k: Who, width: number) => {
      const ctx = await br.newContext({ viewport: { width, height: 900 }, timezoneId: "UTC", reducedMotion: "reduce" });
      await ctx.addCookies([{ name: "rn_table", value: TOK[k], url: base }]);
      await ctx.route((x: URL) => !x.href.startsWith(base) && !/^(data|blob):/.test(x.href), (r: Any) => r.abort());
      await ctx.addInitScript("window.__name = (f) => f;");
      const p = await ctx.newPage();
      p.setDefaultTimeout(20_000);
      p.on("pageerror", (x: Error) => errs.push(`${k} ${width}: ${x.message}`));
      await p.goto(base, { waitUntil: "domcontentloaded" });
      await p.locator("[data-home3] [data-day-head]").first().waitFor();
      return p;
    };
    try {
      for (const k of ["NEW", "LONG", "FREE", "CALM", "DAY1", "TRIAL"] as Who[])
        for (const width of [390, 1280]) {
          const p = await open(k, width);
          await p.waitForTimeout(2000);
          const got = await p.evaluate(() => {
            const all = (q: string) => [...document.querySelectorAll<HTMLElement>(`[data-home3] ${q}`)].filter((x) => x.offsetParent);
            const lines = all(":is(h1, h2, h3, p, small, .h3-row-t b)").map((x) => x.innerText.trim());
            const ask = document.querySelector<HTMLElement>("[data-home3] [data-h3-ask]");
            return { ask: ask?.dataset.h3Ask ?? null, notNow: !!ask?.querySelector("[data-home-notnow]"), lime: all(".m-btn-primary").length, h1: all("h1").length, asks: all(":is([data-h3-ask], [data-home-card], [data-name-ask])").length, over: document.documentElement.scrollWidth - innerWidth, small: all("button, a").filter((x) => x.getBoundingClientRect().height < 40).map((x) => x.innerText), long: lines.filter((x) => x.split(/\s+/).length > 12), bare: lines.filter((x) => /^(It|This)\b(?! company)/.test(x)), text: (document.querySelector("[data-home3]") as HTMLElement).innerText };
          });
          check(`${k} ${width}: one lime button, one headline, one ask at most, nothing past the edge, taps big enough, short lines`, got.lime === 1 && got.h1 === 1 && got.asks <= 1 && got.over <= 0 && !got.small.length && !got.long.length && !got.bare.length, { ...got, text: undefined });
          check(`${k} ${width}: Not now only where the ask (${got.ask ?? "none"}) needs someone or something outside Merlin`, !got.ask || got.notNow === !P.staysOn(got.ask as never), got.ask);
          check(`${k} ${width}: every role reads "a fractional ..."`, !/\ban? Fractional /.test(got.text), got.text.match(/.{0,40}\ban? Fractional .{0,30}/)?.[0]);
          if (k === "FREE") check(`${k} ${width}: no locked company is named`, !PICKABLE.some(([, n]) => got.text.includes(n)));
          await p.context().close();
        }
      let p = await open("NEW", 1280);
      const first = await p.locator("[data-h3-lead]").getAttribute("data-h3-lead");
      await p.locator("[data-h3-lead] [data-target-go]").click();
      await p.locator("[role=dialog]").first().waitFor();
      check("the lead's button opens the note", true);
      await p.keyboard.press("Escape");
      await p.locator("[data-h3-tile=network] [data-h3-map]").click();
      await p.locator(".w2-map").waitFor().catch(async () => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, "map-miss.png") }); throw new Error("no map"); });
      const words = async () => (await p.locator(".u3-wrap[data-w2-view]").innerText()).slice(0, 700);
      const people = await words();
      if (process.env.SHOTS) await p.waitForTimeout(1500).then(() => p.screenshot({ path: path.join(process.env.SHOTS!, "map-people.png"), fullPage: true }));
      check("Explore network on the tile opens the map", people.length > 20, people);
      await p.context().close();
      p = await open("DAY1", 1280);
      const co = (await p.locator("[data-h3-lead] h1").innerText()).split(" is ")[0];
      await p.locator("[data-h3-lead] [data-h3-map]").click();
      await p.locator(".w2-map").waitFor();
      if (process.env.SHOTS) await p.waitForTimeout(1500).then(() => p.screenshot({ path: path.join(process.env.SHOTS!, "map-company.png"), fullPage: true }));
      check("Explore network beside a company opens the map on that company", (await words()).includes(`${co} on your map`), await words());
      await p.context().close();
      p = await open("NEW", 1280);
      await p.locator("[data-h3-lead] [data-lead-notnow]").click();
      await p.waitForFunction((x: string) => document.querySelector("[data-h3-lead]")?.getAttribute("data-h3-lead") !== x, first);
      check("Not now: the next company leads", (await p.locator("[data-h3-lead]").getAttribute("data-h3-lead")) !== first);
      const stays = await p.locator("[data-h3-ask]").getAttribute("data-h3-ask");
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.locator("[data-h3-ask]").waitFor();
      check("an ask done inside Merlin is there again, and never blocks Home", P.staysOn(stays as never) && (await p.locator("[data-h3-ask]").getAttribute("data-h3-ask")) === stays, stays);
      await p.getByRole("button", { name: "Open pipeline" }).click();
      await p.locator("[data-home3]").waitFor({ state: "detached" });
      await p.context().close();
      p = await open("DAY1", 1280);
      const ask = await p.locator("[data-h3-ask]").getAttribute("data-h3-ask");
      await p.locator("[data-h3-ask] [data-home-notnow]").click();
      await p.locator("[data-h3-ask]").waitFor({ state: "detached" });
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.locator("[data-home3] [data-day-head]").first().waitFor();
      await p.waitForTimeout(2000);
      check("Not now to an ask: gone for good, and no other the same day", !!ask && (await p.locator("[data-h3-ask], [data-home-card]").count()) === 0);
      await p.context().close();
      // "Too many requests" for longer than the page's four quick tries: Home comes by itself, with no tap and no storm.
      {
        const c4 = await br.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "UTC" });
        await c4.addCookies([{ name: "rn_table", value: TOK.NEW, url: base }]);
        const until = Date.now() + 25_000;
        let no = 0;
        await c4.route(/\/api\/table\?(home|pipeline)=1/, (r: Any) => (Date.now() < until ? (no++, r.fulfill({ status: 429, headers: { "retry-after": "5" }, json: { error: "slow" } })) : r.continue()));
        const p4 = await c4.newPage();
        await p4.goto(base, { waitUntil: "domcontentloaded" });
        const came = await p4.locator("[data-home3] [data-day-head]").first().waitFor({ timeout: 60_000 }).then(() => true, () => false);
        check("too many requests: Home comes back by itself", came && no > 0, { came, no });
        check("too many requests: asked again a few times, never a storm", no <= 16, no);
        await c4.close();
        // The day can't be read at all, for longer than the page waits: it says so, and still comes by itself once Merlin answers.
        const c5 = await br.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "UTC" });
        await c5.addCookies([{ name: "rn_table", value: TOK.NEW, url: base }]);
        let down = true;
        await c5.route(/\/api\/table\?home=1/, (r: Any) => (down ? r.fulfill({ status: 500, json: { error: "down" } }) : r.continue()));
        const p5 = await c5.newPage();
        await p5.goto(base, { waitUntil: "domcontentloaded" });
        await p5.locator("[data-day-failed]").waitFor({ timeout: 40_000 });
        down = false;
        check("a day that failed comes by itself, with no tap", await p5.locator("[data-home3] [data-day-head]").first().waitFor({ timeout: 45_000 }).then(() => true, () => false));
        await c5.close();
      }
      // Home's own code can't be had: said, with a way to ask again, never bones for good.
      const ctx = await br.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "UTC" });
      await ctx.addCookies([{ name: "rn_table", value: TOK.NEW, url: base }]);
      let shut = true;
      let kept = 0;
      await ctx.route(/\/_next\/static\/.*\.js/, async (r: Any) => {
        try {
          const res = await r.fetch();
          const body = await res.text();
          await (shut && body.includes("data-h3-tile") ? (kept++, r.abort()) : r.fulfill({ response: res, body }));
        } catch {
          // The page is closed: what was still on its way is nobody's.
        }
      });
      p = await ctx.newPage();
      p.setDefaultTimeout(40_000);
      await p.goto(base, { waitUntil: "domcontentloaded" });
      await p.locator("[data-home-wait] [data-retry]").waitFor();
      check("Home that can't be had says so", kept > 0 && (await p.locator("[data-home-wait]").innerText()).includes("Home didn't load."), kept);
      shut = false;
      await p.locator("[data-home-wait] [data-retry]").click();
      await p.locator("[data-home3] [data-day-head]").first().waitFor();
      check("Try again brings it", true);
      await ctx.close();
      check("no page error", !errs.length, errs);
    } finally {
      await br.close();
      sv.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 800));
    }
  }
} catch (e) {
  // A stack, never a bare "failed".
  check("the suite ran to its end", false, String((e as Error).stack).slice(0, 900));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
