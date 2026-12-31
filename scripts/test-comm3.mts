/**
 * Community in the look of Dec 28, 2026 (RN_COMM3), and what it lets a member do that it did not before.
 *
 *   npx tsx scripts/test-comm3.mts                                 the lines and the rules, in process
 *   npm run build && COMM3_PORT=7391 npx tsx scripts/test-comm3.mts  and the pages, in Chromium at 1440, 1280 and 390
 *
 *   Fractionals  tick several and invite: only people who can be invited have a tick, the sheet says who it goes to and what
 *                they get, nothing goes before Send, and the invite's own rules hold (asked not to be emailed, on Merlin already,
 *                asked already, so many at a time). Every function is in All filters. Nobody moves when the first group comes late.
 *   Partners     Message for someone on Merlin opens their conversation, Invite for someone who isn't.
 *   Board        add a company that is on file, one that is not, and one the pod knows; only stored days on a card.
 *   Pods         old addresses open the right tab, Back works, Say hello has its button once somebody has joined.
 *   Off          today's pages, none of this.
 *
 * Every company, person and token is made up (scripts/comm3World.mts).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { NOTE, NO_MAIL, POD, writeComm3World } from "./comm3World.mts";
import { TOK, WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
import { FUNCTIONS } from "../lib/tableFields";
import { cardLine, messagesLine, podLine, setupSteps, wroteWhen } from "../app/post/ui3/work/community/new/words3";
import { eachOnce } from "../app/post/ui3/work/community/doors";
import { screenFromQuery } from "../app/post/pods/live";
import { stopServer } from "./testServer.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.COMM3_PORT ?? 0);
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};

function words() {
  console.log("\nThe lines");
  const now = new Date(2026, 5, 17, 15, 0);
  const at = (d: number, h = 9) => new Date(2026, 5, 17 - d, h, 0).toISOString();
  check("when someone wrote", [wroteWhen(at(0), now), wroteWhen(at(0, 13), now), wroteWhen(at(1), now), wroteWhen(at(2), now), wroteWhen(at(12), now)].join("|") === "this morning|this afternoon|yesterday|on Monday|on Jun 5", [wroteWhen(at(2), now), wroteWhen(at(12), now)]);
  const conv = (unread: number, first = "Dana", pod = false) => ({ unread, with: { name: first, first }, messages: [{ mine: false, who: first, at: at(1), text: "Hi" }, { mine: true, who: "You", at: at(0), text: "Hello" }], ...(pod ? { pod: { id: "p" } } : {}) }) as never;
  check("Messages names the one person who waits, and counts more", messagesLine([conv(1), conv(0)], now) === "Dana wrote to you yesterday." && /^Two people wrote/.test(messagesLine([conv(1), conv(3)], now)) && messagesLine([conv(0)], now) === messagesLine([], now), [messagesLine([conv(1), conv(3)], now), messagesLine([], now)]);
  check("Messages: someone who left is a former member in a sentence", messagesLine([conv(1, "A former member", true)], now) === "A former member wrote to your pod yesterday.");
  const t = Date.parse(at(0));
  const line = (c: object) => cardLine({ column: "sent", by: "Maya", ...c }, t);
  check("a card's day is the day it last moved, else the day it was added, else no day", line({ at: at(9), movedAt: at(2) })?.text === "2 days ago" && line({ at: at(9) })?.said === "Added" && line({}) === null, [line({ at: at(9), movedAt: at(2) }), line({ at: at(9) })]);
  check("a suggested card says who it is from", line({ column: "suggested", at: at(9) })?.text === "From Maya" && line({ column: "suggested", by: "You" })?.text === "From you");
  const steps = (size: number, talk: number, live: number) => setupSteps({ size, talk: Array(talk).fill({}), board: { live } });
  check("Say hello waits until somebody has joined, then has its button, then is done", steps(1, 0, 0).hello === "later" && steps(2, 0, 1).hello === "now" && steps(2, 1, 1).hello === "done" && steps(1, 0, 0).show && steps(2, 0, 1).show && !steps(2, 1, 1).show);
  check("a pod of one says so on every tab", ["overview", "board", "talk"].every((x) => podLine({ size: 1, members: [], changed: [], talk: [], invited: [], board: { live: 0 }, map: {} } as never, x) === "You are the only person in this pod."));
  const ids = (seen: number, card: string, gone: string, all = "abcdefg") => eachOnce([...all].map((id) => ({ id })), seen, new Set(card), new Set(gone)).map((r) => r.id).join("");
  check("each person once: a row let go becomes the next person's, the others keep their place", ids(4, "bd", "bd") === "aecfg" && ids(4, "bd", "b") === "aecdfg" && ids(4, "bg", "") === "abcdef" && ids(4, "b", "b", "abcd") === "abcd" && ids(4, "", "") === "abcdefg", [ids(4, "bd", "bd"), ids(4, "bd", "b"), ids(4, "bg", "")]);
  const tab = (q: string) => (screenFromQuery(new URLSearchParams(q)) as { tab?: string } | null)?.tab;
  check("a pod's addresses: the ones there were, and Members", tab("p=pods&pod=x&pv=talk") === "talk" && tab("p=pods&pod=x&pv=board") === "board" && tab("p=pods&pod=x&pv=members") === "members", [tab("p=pods&pod=x&pv=talk"), tab("p=pods&pod=x&pv=members")]);
}

async function pages() {
  console.log("\nThe pages");
  const require = createRequire(import.meta.url);
  const pw = (() => {
    try {
      return require("playwright");
    } catch {}
    try {
      return require(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
    } catch {
      return null;
    }
  })();
  if (!pw) return void console.log("SKIP the pages in Chromium: Playwright is not installed");
  const BASE = `http://localhost:${PORT}`;
  const dir = mkdtempSync(path.join(tmpdir(), "rn-comm3-"));
  writeComm3World(dir);
  // Where email goes: here, never out.
  const mail: { to: string; subject: string }[] = [];
  const post = createServer((q, r) => {
    let b = "";
    q.on("data", (x) => (b += x));
    q.on("end", () => {
      const m = JSON.parse(b || "{}");
      for (const one of Array.isArray(m) ? m : [m]) mail.push({ to: String(one.to), subject: String(one.subject) });
      r.setHeader("content-type", "application/json");
      r.end(JSON.stringify({ id: `m${mail.length}` }));
    });
  });
  await new Promise<void>((r) => post.listen(0, "127.0.0.1", r));
  let server: ChildProcess | null = null;
  /** Gone, with what it still had to write, before its folder goes. */
  const stop = () => stopServer(server);
  const start = async (on: boolean) => {
    await stop();
    const env: Record<string, string | undefined> = { ...process.env, ...worldEnv(dir, BASE), RN_POD_REACH: "1" };
    for (const k of WORLD_UNSET) delete env[k];
    Object.assign(env, { RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: `http://127.0.0.1:${(post.address() as { port: number }).port}/emails`, RN_COMM3: on ? "1" : "" });
    server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env: env as NodeJS.ProcessEnv, stdio: ["ignore", "inherit", "inherit"] });
    for (let i = 0; i < 120; i++) {
      try {
        if ((await fetch(`${BASE}/api/health`)).ok) return;
      } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
  };
  await start(true);
  const browser = await pw.chromium.launch();
  try {
    const errors: string[] = [];
    const open = async (width: number, height: number, phone = false) => {
      const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      await ctx.addCookies([{ name: "rn_table", value: TOK.LONG, url: BASE }]);
      await ctx.addInitScript("window.__name = (f) => f;");
      const p = await ctx.newPage();
      p.on("pageerror", (e: Error) => errors.push(e.message));
      return { ctx, p, go: async (q: string, ready: string) => (await p.goto(`${BASE}/${q}`, { waitUntil: "load" }), await p.locator(ready).first().waitFor({ timeout: 30_000 })) };
    };
    const state = async () => {
      await new Promise((r) => setTimeout(r, 1200));
      return JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));
    };
    const w = await open(1440, 900);
    const p = w.p;

    console.log("\nFractionals: tick several and invite");
    await w.go("?p=peers", "[data-doors] [data-fx-card]");
    {
      const rows: { act: string; tick: boolean }[] = await p.locator("tr[data-fx-card]").evaluateAll((xs: Element[]) => xs.map((x) => ({ act: ((x.querySelector(".cx3-act") as HTMLElement).innerText ?? "").trim(), tick: !!x.querySelector("[data-pick]") })));
      check("Message for people on Merlin, Invite and a tick for those who are not", rows.length >= 8 && rows.every((r) => r.tick === /^Invite\b/.test(r.act)) && rows.some((r) => r.tick) && rows.some((r) => /^Message/.test(r.act)), rows);
    }
    check("no line says how many people are on file", (await p.locator(".cx3-chips button").first().innerText()).trim() === "All" && (await p.locator("[data-fx-more]").innerText()).trim() === "See more");
    // Everyone, so there are three to tick whoever came first.
    await p.locator("[data-fx-more]").click().catch(() => {});
    await p.locator("[data-pick]").nth(2).waitFor();
    const names: string[] = [];
    for (const i of [0, 1, 2]) {
      const t = p.locator("[data-pick]").nth(i);
      names.push(((await t.getAttribute("aria-label")) as string).replace(/^Pick /, ""));
      await t.focus();
      await p.keyboard.press("Space");
    }
    check("ticks work from the keyboard, and the button counts them", /Invite 3 people/.test(await p.locator("[data-invite-picks]").innerText()));
    await p.locator("[data-invite-picks]").click();
    const sheet = p.locator("[role=dialog]");
    await sheet.locator("[data-invite-row]").first().waitFor();
    await sheet.getByLabel(/'s email/).nth(2).waitFor({ timeout: 10_000 });
    {
      const t = (await sheet.innerText()) as string;
      check("the sheet says who it goes to and what they get", /Invite 3 people/.test(t) && names.every((n) => t.includes(n)) && /What they get/.test(t), t.slice(0, 700));
      check("nothing has gone yet", mail.length === 0);
    }
    const mails = sheet.locator("input[type=email]");
    await mails.nth(0).fill("first.pick@example.org");
    await mails.nth(1).fill(NO_MAIL);
    await mails.nth(2).fill("dana.loop@example.com");
    await p.waitForTimeout(300);
    check("typing sends nothing", mail.length === 0);
    await sheet.getByRole("button", { name: /^Send/ }).first().click();
    await sheet.locator("[data-invite-row=sent]").first().waitFor({ timeout: 15_000 }).catch(() => {});
    await p.waitForTimeout(1500);
    {
      const t = (await sheet.innerText()) as string;
      const to = mail.map((m) => m.to).join(" ");
      check("Send reaches the one who can be invited, and nobody else", mail.length === 1 && to.includes("first.pick@example.org"), mail);
      check("someone who asked not to be emailed is said on their row", /asked Merlin not to email them/i.test(t), t.slice(0, 900));
      check("someone on Merlin already is said on their row", /on Merlin/i.test(t), t.slice(0, 900));
    }
    await p.keyboard.press("Escape");
    await p.waitForTimeout(1500);
    {
      const row = p.locator("tr[data-fx-card]").filter({ hasText: names[0] }).first();
      check("someone invited has no tick, and reads as asked", (await row.locator("[data-pick]").count()) === 0 && /Invited|Sent|asked/i.test(await row.innerText()), await row.innerText());
      check("the picks are cleared", (await p.locator("[data-invite-picks]").count()) === 0 && (await p.locator("[data-pick]:checked").count()) === 0);
    }

    console.log("\nFractionals: filters, and late first group");
    await p.locator("[data-fx-filters]").click();
    {
      const list = p.locator(".cx3-panel .cx3-opts-l").first();
      await list.waitFor();
      const t = (await list.innerText()) as string;
      check("All filters lists every function Merlin has", FUNCTIONS.every((f) => t.includes(f)), t);
      const cut = await list.evaluate((el: Element) => { const b = el.getBoundingClientRect().bottom; return [...el.querySelectorAll("button")].some((x) => { const r = x.getBoundingClientRect(); return r.top < b - 6 && r.bottom > b + 6; }) && el.getBoundingClientRect().height > 280; });
      check("the function list opens tall, a row cut at its edge", cut);
      await p.keyboard.press("Escape");
      // The focus goes back just after the panel has left the page (app/ui/layer.tsx useLayer), so the read waits for that moment.
      await p.waitForFunction(() => !document.querySelector(".cx3-panel") && document.activeElement?.hasAttribute("data-fx-filters"), null, { timeout: 3000 }).catch(() => {});
      check("Escape closes it and gives the focus back", (await p.locator(".cx3-panel").count()) === 0 && (await p.evaluate(() => document.activeElement?.hasAttribute("data-fx-filters"))));
    }
    const late = async (width: number, height: number, phone: boolean, before?: string) => {
      const f = await open(width, height, phone);
      if (before) await f.ctx.addInitScript(before);
      let letGo = () => {};
      const held = new Promise<void>((r) => (letGo = r));
      await f.p.route("**/api/table?pipeline=1*", async (route: any) => (await held, await route.continue()));
      await f.p.goto(`${BASE}/?p=peers`, { waitUntil: "load" });
      await f.p.locator("tr[data-fx-card]").first().waitFor({ timeout: 15_000 }).catch(() => {});
      await f.p.waitForTimeout(1200);
      const seen = () => f.p.evaluate(() => [...document.querySelectorAll("tr[data-fx-card]:not([data-door])")].map((x) => ({ id: x.getAttribute("data-fx-card"), y: Math.round(x.getBoundingClientRect().top) })).filter((x) => x.y < innerHeight));
      const place = await f.p.locator("[data-doors-wait]").count();
      const a = await seen();
      letGo();
      await f.p.locator("[data-doors]").first().waitFor({ timeout: 15_000 }).catch(() => {});
      await f.p.waitForTimeout(700);
      const b = await seen();
      const y = (await f.p.locator("[data-doors]").first().boundingBox())?.y ?? -1;
      const both = () => f.p.evaluate(() => { const up = [...document.querySelectorAll("[data-door-who]")].map((x) => x.getAttribute("data-door-who")); return { up: up.length, twice: [...document.querySelectorAll("tr[data-fx-card]:not([data-door])")].map((x) => x.getAttribute("data-fx-card")).filter((x) => up.includes(x)) }; });
      const now = await both();
      if (phone) await f.p.evaluate(() => window.scrollBy(0, 60));
      else await (await f.p.mouse.move(700, 600), f.p.mouse.wheel(0, 120));
      await f.p.waitForTimeout(500);
      const then = await both();
      const all = await f.p.locator("tr[data-fx-card]").count();
      await f.ctx.close();
      // Every place stands; the only rows that changed are the ones of people who now stand in the first group.
      const stay = a.length > 0 && a.every((r: any, i: number) => Math.abs((b[i]?.y ?? -99) - r.y) <= 3);
      return { place, a, b, y, now, then, all, stay, same: stay && a.every((r: any, i: number) => b[i].id === r.id) };
    };
    const l1 = await late(1440, 900, false);
    check("people show first, with a place held for the group over them, and nobody moves as it comes", l1.place === 1 && l1.stay && l1.a.every((r: any, i: number) => l1.b[i].id === r.id || !l1.b.some((x: any) => x.id === r.id)) && l1.y < l1.b[0].y, l1);
    const l2 = await late(1440, 900, false, `localStorage.setItem("m-fx-cards", "0")`);
    check("no place for a member who had none last time, and a late group goes in under everyone on screen", l2.place === 0 && l2.same && l2.y > l2.a[l2.a.length - 1].y, l2);
    check("the people in the first group are not on the list too", l1.now.up === 3 && !l1.now.twice.length && !l1.then.twice.length, l1);
    check("a late group: nobody is there twice once the page moves", l2.then.up === 3 && !l2.then.twice.length && l2.all === 12, l2);
    const l3 = await late(390, 844, true);
    check("on a phone no place is held, and nobody moves", l3.place === 0 && l3.same && l3.a[0].y < 760 && !l3.then.twice.length, l3);

    console.log("\nReferral partners");
    await w.go("?p=referrals&rp=partners", ".cx3-pt tr .cx3-act");
    check("Referral partners has an address of its own", /Referral partners/.test(await p.locator("main h1").innerText()));
    {
      const acts = (await p.locator(".cx3-pt tbody .cx3-act").allInnerTexts()) as string[];
      check("every row has Message or Invite", acts.length > 4 && acts.every((a) => /Message|Invite|Sent|Send again/.test(a)) && acts.some((a) => /Message/.test(a)) && acts.some((a) => /Invite/.test(a)), acts);
      await p.locator(".cx3-pt tbody tr").filter({ hasText: "Maya" }).first().getByRole("button", { name: /Message/ }).click();
      await p.waitForTimeout(1500);
      const t = (await p.locator("body").innerText()) as string;
      check("Message opens a place to write to that partner, and sends nothing", /Maya/.test(t) && (await p.locator("textarea").count()) > 0 && mail.length === 1, t.slice(0, 500));
    }
    await w.go("?p=referrals&rp=partners", "[data-back]");
    await p.locator("[data-back]").click();
    await p.locator(".cx3-ways").waitFor({ timeout: 10_000 }).catch(() => {});
    check("its back link returns to Referrals", (await p.locator(".cx3-ways").count()) === 1);
    check("a referral waiting shows the company, who sent it and their words", /Coppervale Health is yours if you want it/.test(await p.locator("main").innerText()) && /Dana says/.test(await p.locator("main").innerText()));

    console.log("\nThe board");
    await w.go(`?p=pods&pod=${POD.four}&pv=board`, "[data-card-open]");
    {
      const days = (await p.locator(".cx3-bc > small").allInnerTexts()) as string[];
      check("a card says only what is stored: who suggested it, or days since it moved or was added", days.length === 10 && days.every((d) => /^(From |(Moved|Added)?\s*(Today|Yesterday|\d+ days ago))/.test(d.trim())), days);
      check("the whole board fits, its seven stages", (await p.locator(".cx3-col").count()) === 7 && (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
      await p.locator("[data-card-open]").first().click();
      const t = (await p.locator(".cx3-panel").innerText()) as string;
      check("a card opens: its note, who it is for, the function, that it came from inside", t.includes(NOTE) && /Nadia/.test(t) && /Finance/.test(t) && /From inside/.test(t) && /Plan account/.test(t), t);
      await p.keyboard.press("Escape");
    }
    const add = async (typed: string, pick?: RegExp) => {
      await p.locator("[data-board-add]").click();
      const box = p.locator(".cx3-panel input").first();
      await box.fill(typed);
      await p.waitForTimeout(900);
      if (pick) await p.locator(".cx3-panel [role=option]").filter({ hasText: pick }).first().click();
      else await p.keyboard.press("Enter");
      await p.waitForTimeout(900);
      const before = ((await state()).pods.list.find((x: any) => x.id === POD.four).board.cards as unknown[]).length;
      await p.locator("[data-add-go]").click();
      await p.locator(".cx3-panel").waitFor({ state: "detached", timeout: 15_000 }).catch(() => {});
      const s = await state();
      const cards = s.pods.list.find((x: any) => x.id === POD.four).board.cards as { companyId: string; column: string }[];
      return { before, after: cards.length, last: cards[cards.length - 1], shut: (await p.locator(".cx3-panel").count()) === 0, s };
    };
    const a1 = await add("Alderbrook", /Alderbrook Labs/);
    check("add a company on file from the board: nothing before the tap, one card after", a1.before === 10 && a1.after === 11 && a1.last.companyId === "c_cf0" && a1.shut, { ...a1, s: 0 });
    const a2 = await add("Thistledown Pantry");
    for (const b of await p.locator(".cx3-colmore").all()) await b.click().catch(() => {});
    check("add a company Merlin has never heard of: it goes on file and on the board", a2.after === 12 && !!a2.last.companyId && a2.shut && /Thistledown Pantry/.test(await p.locator(".cx3-cols").innerText()), { ...a2, s: 0 });
    // A person's name is on no list: the website is asked for right there, and the company goes by it.
    const was = (await state()) as any;
    await p.locator("[data-board-add]").click();
    await p.locator(".cx3-panel input").first().fill("Marcus Bell");
    await p.waitForTimeout(900);
    await p.keyboard.press("Enter");
    await p.locator(".cx3-panel .site-ask").waitFor();
    await p.locator("[data-add-go]").click();
    check("a person's name: the panel asks for their website and nothing is added", /Add their website so Merlin knows the company\./.test(await p.locator(".cx3-panel [role=alert]").innerText()) && (await state()).companies.length === was.companies.length, await p.locator(".cx3-panel").innerText());
    await p.locator(".cx3-panel .site-ask input").fill("tarnhollow.example");
    await p.locator("[data-add-go]").click();
    await p.locator(".cx3-panel").waitFor({ state: "detached" });
    for (const b of await p.locator(".cx3-colmore").all()) await b.click().catch(() => {});
    {
      const s = (await state()) as any;
      check("...then the company goes on the board by its website's name", /^tarn ?hollow$/i.test(s.companies.at(-1).name) && s.companies.length === was.companies.length + 1 && !JSON.stringify(s.companies).includes("Marcus Bell") && /Tarn ?hollow/i.test(await p.locator(".cx3-cols").innerText()), s.companies.at(-1));
    }
    await p.locator("[data-board-add]").click();
    await p.locator("[data-add-co]").first().click();
    await p.waitForTimeout(1200);
    check("Add on a company the pod knows puts it on the board", ((await state()).pods.list.find((x: any) => x.id === POD.four).board.cards as unknown[]).length === 14);

    console.log("\nPods and Messages");
    await w.go(`?p=pods&pod=${POD.four}`, "[data-card=needs]");
    check("Overview: what needs you is an ask from a pod-mate", /Maya asked you for an intro/.test(await p.locator("[data-card=needs]").innerText()), await p.locator("[data-card=needs]").innerText());
    for (const [q, on] of [["pv=companies", "Companies"], ["pv=talk", "Messages"], ["pv=members", "Members"], ["pv=settings", "Settings"]]) {
      await w.go(`?p=pods&pod=${POD.four}&${q}`, ".cx3-tabs");
      const cur = (await p.locator(".cx3-tabs [aria-current], .cx3-tabs [aria-selected=true]").first().innerText().catch(() => "")) as string;
      check(`?${q} opens ${on}`, cur.startsWith(on), cur);
    }
    await w.go(`?p=pods&pod=${POD.four}&pv=board`, ".cx3-cols");
    await p.locator(".cx3-tabs").getByText("Members", { exact: false }).first().click();
    await p.locator(".cx3-mates").waitFor();
    await p.goBack();
    await p.locator(".cx3-cols").waitFor({ timeout: 10_000 }).catch(() => {});
    check("Back returns to the board", (await p.locator(".cx3-cols").count()) === 1);
    await w.go(`?p=pods&pod=${POD.solo}`, "[data-card=setup]");
    check("a pod of one: three steps, and Say hello has no button yet", /You can write once somebody has joined/.test(await p.locator("[data-card=setup]").innerText()) && (await p.locator("[data-hello]").count()) === 0);
    await w.go("?p=messages", ".ms2-row");
    await p.locator("[data-new-message]").click();
    await p.waitForTimeout(1200);
    check("New message goes to people the member can write to", (await p.locator("[data-fx-list], .cx3-panel, [role=dialog]").count()) > 0, p.url());
    await w.ctx.close();

    console.log("\nEvery page at every width");
    const all = ["?p=peers", "?p=referrals", "?p=referrals&rp=partners", "?p=messages", "?p=pods&pv=all", ...["overview", "companies", "board", "talk", "members", "settings"].map((v) => `?p=pods&pod=${POD.four}&pv=${v}`), `?p=pods&pod=${POD.solo}`];
    for (const [width, height, phone] of [[1280, 800, false], [390, 844, true]] as const) {
      const x = await open(width, height, phone);
      const wide: unknown[] = [];
      for (const q of all) {
        await x.go(q, ".cx3 h1, .cx3 h2");
        await x.p.waitForTimeout(500);
        const o = await x.p.evaluate(() => ({ page: document.documentElement.scrollWidth, seen: innerWidth, h1: [...document.querySelectorAll("main h1")].filter((h) => (h as HTMLElement).offsetHeight).length }));
        if (o.page > o.seen || o.h1 !== 1) wide.push({ q, ...o });
      }
      check(`at ${width}: no page wider than the screen, one headline each`, !wide.length, wide);
      await x.ctx.close();
    }
    check("no page error", !errors.length, errors);

    console.log("\nOff");
    await start(false);
    const off = await open(1440, 900);
    const there: string[] = [];
    for (const [q, today] of [["?p=peers", ".cmx-list"], ["?p=referrals", "main button"], ["?p=messages", ".ms2-rows"], [`?p=pods&pod=${POD.four}&pv=board`, ".pd-col"], [`?p=pods&pod=${POD.four}&pv=members`, ".pd-ov-grid"]]) {
      await off.go(q, today);
      if (await off.p.locator(".cx3, .cx3m, [data-pick], [data-board-add]").count()) there.push(q);
    }
    check("off: today's pages, none of the new look", !there.length, there);
    await off.go(`?p=pods&pod=${POD.four}&pv=members`, ".pd-ov-grid");
    check("off: an address of the new look opens Overview, marked in the menu", (await off.p.locator("[aria-current]").filter({ hasText: "Overview" }).count()) > 0);
    const pod = await (await off.p.request.get(`${BASE}/api/pods?pod=${POD.four}`)).text();
    check("off: the server's answer has nothing new", !/"movedAt"|"forIds"|"comm3"/.test(pod));
    await off.ctx.close();
  } finally {
    await browser.close();
    await stop();
    post.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

try {
  words();
  if (PORT) await pages();
  else console.log("SKIP the pages in Chromium: set COMM3_PORT (after a build)");
} catch (e) {
  check("the checks ran to the end", false, (e as Error).stack?.slice(0, 900));
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
