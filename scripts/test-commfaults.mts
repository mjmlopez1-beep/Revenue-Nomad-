/**
 * Community, the faults a design review found (Dec 2026). Each check fails without its fix.
 *
 *   npx tsx scripts/test-commfaults.mts                                       the words and the order, in process
 *   npm run build && COMMFAULTS_PORT=7391 npx tsx scripts/test-commfaults.mts  and the pages, in Chromium at 1440 and 2380
 *
 *   Pods        Talk fills the page with the members beside it and opens on the newest message; the whole board shows on a
 *               wide screen; "You have a way in" when it is the reader; no reach card alone; one way to count a pod; no
 *               "Only your pod sees this" under a card only the member sees; an invite link says the day it ends and can be
 *               renewed, and the old one stops; Pods opens on Overview, every page of a pod has an address.
 *   Messages    "By kind" lists the kinds there are, count apart from name; someone who left is "a former member", whole,
 *               in every line Merlin writes, with a plain line where the box was.
 *   Referrals   an invited partner has one "Invited" label, nothing cut; months in words; the biggest group first; one name
 *               for "Refer a company".
 *   Fractionals people show as soon as the list is in, before the cards that need the other reads.
 *
 * Every company, person and token is made up (scripts/commFaultsWorld.mts, scripts/homeLoopWorld.mts).
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { GONE_FIRST, NEWEST, POD, writeFaultsWorld } from "./commFaultsWorld.mts";
import { TOK, WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
import { FORMER_NAME, firstOrFormer, formerLine, keptWithoutName } from "../lib/formerName";
import { endedLink, linkEndsSoon, podCountSay, wayInSay } from "../lib/pods/core";
import { LEFT_LINE, closedNote, contextLine, hasLeft, kindsShown } from "../app/post/messages/model";
import { partnerGroups, seatLead } from "../app/post/partnersModel";
import { mayHaveDoors, rowsKept } from "../app/post/ui3/work/community/doors";
import { landing } from "../app/post/pods/live";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.COMMFAULTS_PORT ?? 0);
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 700)}`}`);
};
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const DAY = 86_400_000;

function words() {
  console.log("\nThe words");
  check("former: the words are kept whole where a first name is cut", firstOrFormer(FORMER_NAME) === FORMER_NAME && firstOrFormer("Dana Whitfield") === "Dana" && firstOrFormer("", "They") === "They");
  check("former: lower case inside a sentence, a capital at its start", formerLine(`You found ${FORMER_NAME} here. ${FORMER_NAME} wrote.`) === "You found a former member here. A former member wrote.");
  check("former: Merlin's kept lines name nobody, typed words stay", keptWithoutName("Vera invited you to connect as referral partners.\n\nVera says hi") === `${FORMER_NAME} invited you to connect as referral partners.\n\nVera says hi` && keptWithoutName("Vera referred this to you") === `${FORMER_NAME} referred this to you`);
  const cut = ["lib/table.ts", "lib/connectAsk.ts", "lib/grow.ts", "lib/growCore.ts", "lib/peersCore.ts", "lib/pipelineActions.ts", "lib/hiringNow.ts", "lib/day1.ts", "lib/company/record.ts", "app/post/Messages.tsx", "app/post/ui3/HomeLoop.tsx", "lib/pipeToday.ts", "app/post/Pipeline.tsx", "app/post/pipeline/model.ts", "app/post/pipeline/Board.tsx"].filter((f) => !/firstOrFormer/.test(src(f)));
  check("former: the emails, the bell, Home and Messages all cut a name the same way", !cut.length, cut);

  const conv = { id: "c", with: { id: "", name: FORMER_NAME, first: FORMER_NAME }, about: { companyId: "", engagementId: "" }, kind: "partners", started: true, status: "open", canSend: false, messages: [] } as never;
  check("former: the line over a conversation reads as a sentence", /\ba former member\b/.test(contextLine(conv, "peer" as never)) && !/\bA in\b/.test(contextLine(conv, "peer" as never)), contextLine(conv, "peer" as never));
  check("former: no other reason stands beside the plain line", hasLeft(conv) && closedNote(conv) === null && LEFT_LINE === "This person has left Merlin and can't get messages.");

  const none = { all: 3, unread: 0, intro: 2, lead: 0, q: 0, team: 0, peer: 1, draft: 0, closed: 0 } as never;
  const ks = kindsShown(none, "all" as never).map((f) => f.key);
  check("By kind: a kind with none is not listed", ks.length > 0 && ks.every((k) => (none as Record<string, number>)[k] > 0), ks);
  check("By kind: the kind picked now stays, even at none", kindsShown(none, "q" as never).some((f) => f.key === "q"));

  check("way in: the reader is you, never a pod-mate", wayInSay([{ mate: "me" }], "me") === "You have a way in" && wayInSay([{ mate: "a" }], "me") === "1 pod-mate has a way in" && wayInSay([{ mate: "me" }, { mate: "a" }, { mate: "b" }], "me") === "You and 2 pod-mates have a way in");
  check("a pod's size, said one way", podCountSay({ size: 1, room: 5, max: 8 }) === "1 member, 2 invited, 5 spots left" && podCountSay({ size: 8, room: 0, max: 8 }) === "8 members, full");
  const now = Date.now();
  check("a link is about to end three days before it does", linkEndsSoon(new Date(now + 2 * DAY).toISOString(), now) && !linkEndsSoon(new Date(now + 6 * DAY).toISOString(), now) && !linkEndsSoon(null, now));
  check("a pod nobody made a link for has none that ended", endedLink({ link: null, links: [] } as never, now) === null);

  const rec = (id: string, seat?: string) => ({ id, name: id, memberId: id, seats: seat ? [{ id: `s${id}`, co: seat, now: true }] : [], you: false, locked: false }) as never;
  check("Fractionals: nobody at a company the member can see means no card can come", !mayHaveDoors([rec("a"), rec("b")]) && mayHaveDoors([rec("a"), rec("b", "c1")]));
  check("Fractionals: people on screen keep their places, the rest go on without those on a card", rowsKept([rec("a"), rec("b"), rec("c"), rec("d")], ["a", "b"], new Set(["b", "d"])).map((r: { id: string }) => r.id).join("") === "abc" && rowsKept([rec("a"), rec("b")], [], new Set(["a"])).length === 1);
  const two = [{ id: "a" }, { id: "b" }];
  check("Pods opens on the last pod's Overview", JSON.stringify(landing(two as never, { last: "b", at: { b: 1 }, sec: { b: { k: "pod", id: "b", tab: "board" } } } as never)) === JSON.stringify({ k: "pod", id: "b", tab: "overview" }), landing(two as never, { last: "b", at: { b: 1 } } as never));

  const v = (x: string) => ({ s: "value", v: x });
  const seat = (id: string, fn: string, named: boolean, role?: string) => ({ id, cells: { function: v(fn), type: v("Fractional"), status: v("Active"), operator: named ? v("Marcus Bell") : { s: "empty" }, role: role ? v(role) : { s: "empty" }, start: v("2026-09") } });
  const co = (engs: unknown[]) => ({ c: { id: "c1", name: "Alderbrook Labs", cells: { industry: v("SaaS"), employees: v("51–200"), hq: v("Denver, CO") } }, engs }) as never;
  const g = partnerGroups([co([seat("1", "Finance", true), seat("2", "Finance", true), seat("3", "Technology", true), seat("4", "Technology", false), seat("5", "Technology", false)])], { icp: { industries: ["SaaS"], employees: [], revenue: [], countries: [] }, function: "Sales" } as never).groups.map((x) => x.fn);
  check("referral partners: the group with the biggest count first", JSON.stringify(g) === JSON.stringify(["Technology", "Finance"]), g);
  check("referral partners: a title starts with a capital, one written its own way stays", seatLead(seat("1", "Marketing", true, "head of communications") as never) === "Head of communications" && seatLead(seat("1", "Marketing", true, "eCommerce lead") as never) === "eCommerce lead");
  check("Refer a company opens a window of the same name", !/Refer this lead/.test(src("app/post/PeerSheets.tsx")) && /"Refer a company"/.test(src("app/post/PeerSheets.tsx")));
}

async function pages() {
  console.log("\nThe pages");
  const dir = mkdtempSync(path.join(tmpdir(), "rn-commfaults-"));
  writeFaultsWorld(dir);
  const BASE = `http://localhost:${PORT}`;
  const env: Record<string, string | undefined> = { ...process.env, ...worldEnv(dir, BASE), RN_POD_REACH: "1" };
  for (const k of WORLD_UNSET) delete env[k];
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env: env as NodeJS.ProcessEnv, stdio: ["ignore", "inherit", "inherit"] });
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
  if (!pw) {
    console.log("SKIP the pages in Chromium: Playwright is not installed");
    return void server.kill();
  }
  const browser = await pw.chromium.launch();
  try {
    for (let i = 0; i < 120; i++) {
      try {
        if ((await fetch(`${BASE}/api/health`)).ok) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
    const errors: string[] = [];
    const open = async (width: number, height = 900) => {
      const ctx = await browser.newContext({ viewport: { width, height } });
      await ctx.addCookies([{ name: "rn_table", value: TOK.LONG, url: BASE }]);
      await ctx.addInitScript("window.__name = (f) => f;");
      const p = await ctx.newPage();
      p.on("pageerror", (e: Error) => errors.push(e.message));
      return { ctx, p, go: async (q: string, ready: string) => (await p.goto(`${BASE}/${q}`, { waitUntil: "load" }), await p.locator(ready).first().waitFor({ timeout: 30_000 })) };
    };
    const box = async (l: { boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null> }) => (await l.boundingBox())!;
    /** Every button in it is whole: no words cut, and none on two lines. */
    const cutIn = (l: any) => l.evaluate((el: Element) => [...el.querySelectorAll("button, .btn, .m-btn")].filter((b) => [b, ...b.querySelectorAll("*")].some((x) => x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 1) || b.getBoundingClientRect().height > 60).map((b) => (b as HTMLElement).innerText));

    const w = await open(1440);
    await w.go(`?p=pods&pod=${POD.four}&pv=talk`, ".pd-talk");
    await w.p.waitForTimeout(700);
    {
      const main = await box(w.p.locator("main").first());
      const talk = await box(w.p.locator(".pd-thread").first());
      check("Talk fills the page: the conversation takes all but the pod's rail and the members", talk.width >= main.width - 580, { main: main.width, talk: talk.width });
      check("Talk opens on the newest message", await w.p.getByText(NEWEST).first().evaluate((el: Element) => { const r = el.getBoundingClientRect(); const t = el.closest(".pd-thread")!.getBoundingClientRect(); return r.top >= t.top - 1 && r.bottom <= t.bottom + 1; }));
      const mem = await box(w.p.locator("main .pd-side").first());
      check("Talk: the members stand beside it, not under it", mem.x >= talk.x + talk.width && mem.y < talk.y + talk.height, { mem, talk });
    }
    await w.go(`?p=pods&pod=${POD.solo}`, ".pd-ov-grid");
    {
      const t = await w.p.locator("main").innerText();
      check("alone in a pod: no line that compares it with itself", !/alone\. Together/i.test(t), t.slice(0, 500));
    }
    for (const [q, name] of [["pv=all", "the list of pods"], [`pod=${POD.solo}&pv=settings`, "the pod's settings"], [`pod=${POD.solo}&pv=invite`, "the invite page"], [`pod=${POD.solo}&pv=talk`, "Talk"]]) {
      await w.go(`?p=pods&${q}`, "main h1, main h2, main h3");
      await w.p.getByText("2 invited").first().waitFor({ timeout: 10_000 }).catch(() => {});
      const t = (await w.p.locator("main").innerText()) as string;
      check(`${name} says the pod's size the one way`, /1 member, 2 invited, 5 spots left/i.test(t), t.slice(0, 500));
    }
    await w.go(`?p=pods&pod=${POD.solo}&pv=companies`, "main li");
    {
      const t = await w.p.locator("main").innerText();
      check("companies: the reader's own way in says you", /You have a way in/.test(t) && !/1 pod-mate has a way in/.test(t), t.slice(0, 600));
    }
    await w.p.goto(`${BASE}/?p=pods&pod=${POD.four}&pv=board`, { waitUntil: "load" });
    await w.p.locator(".pd-col").first().waitFor();
    check("a pod's page has an address of its own", (await w.p.locator(".pd-col").count()) === 7);
    await w.p.goto(`${BASE}/?p=pods`, { waitUntil: "load" });
    await w.p.locator(".pd-ov-grid").first().waitFor({ timeout: 30_000 }).catch(() => {});
    check("Pods opens on Overview, not the page left last", (await w.p.locator(".pd-ov-grid").count()) > 0 && (await w.p.locator(".pd-col").count()) === 0, w.p.url());

    await w.go(`?p=pods&pod=${POD.four}&pv=invite`, "main .pd-h2");
    check("an invite link near its end says the day", /Your link ends (tomorrow|today|on |\w+)/.test(await w.p.locator("main").innerText()), (await w.p.locator("main").innerText()).slice(0, 500));
    await w.go(`?p=pods&pod=${POD.solo}&pv=invite`, "main .pd-h2");
    {
      const t = await w.p.locator("main").innerText();
      check("an invite link past its end says when it ended, never that it was turned off", /Your link ended/.test(t) && !/link is off/.test(t), t.slice(0, 500));
      check("the invite page: a card only the member sees, and no line that the pod sees it", /Only you see this/i.test(t) && !/Only your pod sees this/i.test(t), t.slice(-300));
      await w.p.getByRole("button", { name: "Renew link" }).first().click();
      await w.p.getByText(/Your link works until/).first().waitFor({ timeout: 10_000 }).catch(() => {});
      check("Renew link gives one that works", /Your link works until/.test(await w.p.locator("main").innerText()), (await w.p.locator("main").innerText()).slice(0, 400));
    }

    await w.go("?p=messages", ".ms2-rows button");
    await w.p.getByRole("button", { name: /By kind/ }).first().click();
    {
      const m = w.p.locator(".ms2-menu");
      await m.waitFor();
      const rows: { gap: number; n: number }[] = await m.evaluate((el: Element) => [...el.querySelectorAll("button")].map((b) => { const r = document.createRange(); const [a, z] = [b.firstChild!, b.lastChild!]; r.selectNodeContents(a); const x = r.getBoundingClientRect().right; r.selectNodeContents(z); return { gap: r.getBoundingClientRect().left - x, n: Number((z.textContent ?? "").replace(/\D/g, "")) }; }));
      check("By kind: room between each name and its count, and none at 0", rows.length > 0 && rows.every((r) => r.gap >= 16 && r.n > 0), rows);
      check("By kind: wide enough to read", (await box(m)).width >= 220, await box(m));
    }
    await w.go("?p=messages", ".ms2-rows button");
    await w.p.getByText("Next week works").first().click();
    await w.p.getByText(LEFT_LINE).first().waitFor({ timeout: 10_000 }).catch(() => {});
    {
      const t = await w.p.locator("main").innerText();
      check("someone who left: the plain line stands where the box was", t.split(LEFT_LINE).length === 2 && (await w.p.locator(".ms2-th textarea").count()) === 0, t.slice(-500));
      check("someone who left: never the letter A for a name", !/\bA in the\b|\bA in your\b|^A$/m.test(t), t.slice(0, 700));
      const left = await box(w.p.locator(".ms2-left"));
      const words = await w.p.locator(".ms2-left").evaluate((el: Element) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().bottom; });
      check("someone who left: the line has room under it", left.y + left.height - words >= 12, { left, words });
    }
    await w.p.getByText("Good to have you here").first().click();
    await w.p.waitForTimeout(500);
    {
      const t = await w.p.locator("main").innerText();
      check("someone who left: Merlin's own first line names nobody, what they typed stays", /A former member invited you to connect/.test(t) && !new RegExp(`${GONE_FIRST} invited you`).test(t) && /Good to have you here/.test(t), t.slice(-500));
    }
    {
      const bell = await (await w.p.request.get(`${BASE}/api/table?inbox=1`)).text();
      check("someone who left: the bell says a former member", /You and a former member are connected now/.test(bell) && !bell.includes(GONE_FIRST), bell.slice(0, 500));
      check("someone who joined from an invite and left is not named, and one still here is", (bell.match(/You and a former member are connected now/g) ?? []).length === 2 && /Maya joined Merlin and is now connected with you/.test(bell), bell.slice(0, 900));
      const pipe = await (await w.p.request.get(`${BASE}/api/table?pipeline=1`)).json();
      const lines = ((pipe.pipeline ?? pipe).entries as { log: { text: string }[] }[]).map((e) => e.log.map((l) => l.text).filter((t) => / referred this to you$/.test(t))).filter((x) => x.length === 2);
      check("a company two people referred: each line goes by its own referral, whoever was first", JSON.stringify(lines.map((x) => x.join(" / ")).sort()) === JSON.stringify(["A former member referred this to you / Maya referred this to you", "Maya referred this to you / A former member referred this to you"]), lines);
    }

    await w.go("?p=referrals", "main button");
    await w.p.getByRole("button", { name: "Refer a company" }).first().click();
    check("Refer a company opens Refer a company", ((await w.p.locator("[role=dialog] .pe-sheet-t").first().innerText()) as string) === "Refer a company");
    await w.p.keyboard.press("Escape");
    await w.p.getByRole("button", { name: "See partners" }).first().click();
    {
      const card = w.p.locator(".cm-pcard").filter({ hasText: "Tomas Reedmade" }).first();
      await card.waitFor();
      const t = (await card.innerText()) as string;
      check("an invited partner has one Invited label, and Send again is still there", (t.match(/Invited/g) ?? []).length === 1 && !/Invite sent/.test(t) && !/^Invite /m.test(t), t);
      const bad: string[] = [];
      for (const c of await w.p.locator(".cm-pcard").all()) bad.push(...(await cutIn(c)));
      const two = await card.locator("button").evaluateAll((bs: Element[]) => bs.filter((b) => /Send again|Open company/.test(b.textContent ?? "")).map((b) => Math.round(b.getBoundingClientRect().top)));
      check("an invited partner: Send again and Open company stand on one line", two.length === 2 && two[0] === two[1], two);
      check("referral partners: no button's words are cut or on two lines", !bad.length, bad);
      const all = (await w.p.locator("main").innerText()) as string;
      check("referral partners: months in words", /SaaS · [A-Z][a-z]{2} 20\d\d/.test(all) && !/· 20\d\d-\d\d/.test(all), all.slice(0, 700));
    }
    await w.ctx.close();

    const big = await open(2380, 1300);
    await big.go(`?p=pods&pod=${POD.four}&pv=board`, ".pd-col");
    await big.p.waitForTimeout(500);
    {
      const last = await box(big.p.locator(".pd-col").last());
      const over = await big.p.locator(".pd-col").last().evaluate((el: Element) => { let x: Element | null = el.parentElement; while (x && x.scrollWidth <= x.clientWidth + 1) x = x.parentElement; return !!x; });
      check("the whole board shows on a wide screen, Won included", last.x + last.width <= 2380 && !over, { last, over });
    }
    await big.go("?p=referrals", "main button");
    await big.p.getByRole("button", { name: "See partners" }).first().click();
    await big.p.locator(".cm-pcard").first().waitFor();
    const cut: string[] = [];
    for (const c of await big.p.locator(".cm-pcard").all()) cut.push(...(await cutIn(c)));
    check("referral partners on a wide screen: no button's words are cut or on two lines", !cut.length, cut);
    await big.go("?p=messages", ".ms2-rows button");
    await big.p.getByText("Dana Whitmade").first().click();
    await big.p.waitForTimeout(600);
    const forDana = await big.p.locator(".ms2-dt").count();
    await big.p.getByText("Next week works").first().click();
    await big.p.waitForTimeout(600);
    check("someone who left: the panel about a person is there for others, and closed for them", forDana === 1 && (await big.p.locator(".ms2-dt").count()) === 0, { forDana });
    await big.ctx.close();

    // People first: the pipeline's read is held, so the cards can't be worked out, and the list is there all the same.
    // Then the cards come: nobody on screen moves, and no button turns into someone else's.
    const seen = (p: any) => p.evaluate(() => [...document.querySelectorAll("[data-fx-list] li")].map((x) => ({ id: x.getAttribute("data-fx-card"), y: Math.round(x.getBoundingClientRect().top) })).filter((x) => x.y < innerHeight));
    const late = async (width: number, height: number, before?: string) => {
      const f = await open(width, height);
      if (before) await f.ctx.addInitScript(before);
      let letGo = () => {};
      const held = new Promise<void>((r) => (letGo = r));
      await f.p.route("**/api/table?pipeline=1*", async (route: any) => (await held, await route.continue()));
      await f.p.goto(`${BASE}/?p=peers`, { waitUntil: "load" });
      await f.p.locator("[data-fx-list] li").first().waitFor({ timeout: 15_000 }).catch(() => {});
      await f.p.waitForTimeout(1200);
      const place = (await f.p.locator("[data-doors-wait]").count()) as number;
      const a = await seen(f.p);
      /** A tap on the first person the moment the cards are in: does a card open? */
      const tap = f.p.evaluate(() => new Promise<boolean>((done) => { const go = () => { if (!document.querySelector("[data-doors]")) return void requestAnimationFrame(go); (document.querySelector("[data-fx-list] .cmx-open") as HTMLElement).click(); setTimeout(() => done(!!document.querySelector(".cm3-side")), 250); }; go(); }));
      letGo();
      await f.p.locator("[data-doors]").first().waitFor({ timeout: 15_000 }).catch(() => {});
      const opened = await tap;
      if (opened) await f.p.keyboard.press("Escape");
      await f.p.waitForTimeout(400);
      const b = await seen(f.p);
      const cards = (await box(f.p.locator("[data-doors]").first()))?.y;
      return { ...f, place, a, b, opened, cards };
    };
    const still = (x: { a: { id: string; y: number }[]; b: { id: string; y: number }[] }) => x.a.length > 0 && x.a.every((r, i) => x.b[i]?.id === r.id && Math.abs(x.b[i].y - r.y) <= 2);
    const f = await late(1440, 900);
    check("Fractionals: people show before the cards are worked out, with a place held for them", f.a.length > 0 && f.place === 1, f.a);
    check("Fractionals: the cards take the place held, and everyone on screen stays where they stood", still(f) && f.cards < f.b[0].y, { a: f.a, b: f.b, cards: f.cards });
    check("Fractionals: a tap as the cards come in does nothing, one a moment later opens", !f.opened && (await f.p.locator("[data-fx-list] .cmx-open").first().click(), await f.p.locator(".cm3-side").first().waitFor({ timeout: 5000 }), true));
    await f.ctx.close();
    const none = await late(1440, 900, `localStorage.setItem("m-fx-cards", "0")`);
    check("Fractionals: no place is held for a member who had no card last time, and cards that come go in under the screen", none.place === 0 && still(none) && none.cards >= 900 - 80, { place: none.place, cards: none.cards, a: none.a, b: none.b });
    check("Fractionals: the next look at the same visit has the cards on top", (await none.p.locator("[data-fx-view=know]").click(), await none.p.locator("[data-fx-view=all]").click(), await none.p.waitForTimeout(400), (await box(none.p.locator("[data-doors]"))).y < (await box(none.p.locator("[data-fx-list] li").first())).y));
    await none.ctx.close();
    const ph = await late(390, 844);
    check("Fractionals on a phone: no place is held, the first person is on the first screen, and nobody moves when the cards come", ph.place === 0 && ph.a[0]?.y < 700 && still(ph) && ph.cards >= 700, { place: ph.place, a: ph.a, b: ph.b, cards: ph.cards });
    check("Fractionals on a phone: no page wider than the screen", await ph.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    {
      const sent = ph.p.locator("[data-fx-card] .cn-pill");
      await sent.first().waitFor({ timeout: 5000 }).catch(() => {});
      const words = await sent.evaluateAll((bs: Element[]) => bs.map((b) => [...b.querySelectorAll("span")].filter((x) => getComputedStyle(x).display !== "none").map((x) => `${x.textContent}${x.scrollWidth > x.clientWidth + 1 ? " (cut)" : ""}`).join("|")));
      check("Fractionals on a phone: a sent invite reads Sent, whole", words.length > 0 && words.every((x: string) => x === "Sent"), words);
    }
    await ph.ctx.close();
    check("no page error", !errors.length, errors);
  } finally {
    await browser.close();
    server.kill("SIGTERM");
    rmSync(dir, { recursive: true, force: true });
  }
}

try {
  words();
  if (PORT) await pages();
  else console.log("SKIP the pages in Chromium: set COMMFAULTS_PORT (after a build)");
} catch (e) {
  check("the checks ran to the end", false, (e as Error).stack?.slice(0, 900));
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
