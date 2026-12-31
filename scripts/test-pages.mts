/**
 * The company page on one scroll and the menu of six places (owner, Dec 22, 2026), on a made-up world (pagesWorld.mts).
 *
 *   npx tsx scripts/test-pages.mts            the rules, in process, then the pages in Chromium on a server of its own
 *   PAGES_PORT=4870                           the server's port (needs `npm run build` first)
 *   PAGES_SHOTS=<dir>                         also write pictures there
 *
 * It checks: no tabs and one lime button on the company page at every stage and plan, nobody and no way in said twice,
 * every old ability still reachable, no locked name in anything sent to a Free member, every old address landing in the
 * right place, the six places in the menu, counts equal to their lists, and no page wider than a phone.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { CO, SECRET, STAGED, TOK, WHO, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./pagesWorld.mts";

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const PORT = Number(process.env.PAGES_PORT ?? 4870);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.PAGES_SHOTS ?? "";
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- the rules ---------- */

async function rules() {
  const M = await import("../app/post/ui3/company/pageModel");
  const N = await import("../app/post/ui3/navGroups");
  const P = await import("../app/post/place");

  console.log("\nThe top card");
  const way = { kind: "intro" as const, nodes: [{ label: "You", sub: null, role: "you" as const }, { label: "Priya Ramanmade", sub: null, role: "via" as const }, { label: "Tom Marshmade", sub: "CEO", role: "decides" as const }], head: "Priya Ramanmade can introduce you.", button: "Ask Priya", route: "r1" };
  const st = (key: string, ask: unknown = null, line = key) => ({ key, word: key, line, at: "2026-12-16T00:00:00Z", ask }) as never;
  const step = (key: string, label: string) => ({ key, label, due: null, late: 0 }) as never;
  const deal = { to: { name: "Tom Marshmade", role: "CEO", label: "Tom" }, seat: false, won: undefined } as never;
  const top = (record: never, o: { locked?: boolean; name?: string | null; deal?: never } = {}) => M.topOf({ name: o.name === undefined ? "Northwind Labs" : o.name, locked: !!o.locked, record, deal: o.deal ?? deal, daysSince: () => 6 });
  const t = (key: string, s: never, ask: unknown = null, line?: string) => top({ status: st(key, ask, line), wayIn: way, nextStep: s } as never);
  check("not a target: Add to pipeline is the one button, and nothing to put off", ((x) => x.act === "add" && x.button === "Add to pipeline" && x.notNow === null)(t("none", step("add", "Add to pipeline"))));
  check("a target: the way in is the headline, its label the record's own", ((x) => x.head === way.head && x.button === "Ask Priya" && x.notNow === "close")(t("reach", step("ask", "Ask Priya"))));
  check("an intro asked for: when, and Nudge", ((x) => x.head === "You asked Priya 6 days ago." && x.act === "nudge" && x.button === "Nudge Priya")(t("reach", step("nudge", "Nudge Priya"), { who: "Priya Ramanmade" }, "Asked Priya, 6 days ago")));
  check("sent: who it went to, and when", t("sent", step("follow", "Follow up")).head === "You wrote to Tom 6 days ago.");
  check("replied: who replied", t("replied", step("reply", "Reply to Tom")).head === "Tom replied 6 days ago.");
  check("won: their client, and the terms", ((x) => x.head === "Northwind Labs is your client." && x.act === "terms")(t("won", step("none", ""))));
  check("lost and not now are said plainly, each with Reopen it", ["lost", "notnow"].every((k) => ((x) => x.act === "reopen" && x.button === "Reopen it" && /^You (lost|said not now to) Northwind Labs on Dec 16\.$/.test(x.head))(t(k, step("none", "")))));
  check("locked: never a name", ((x) => x.act === "unlock" && !/Northwind/.test(x.head))(top({ status: st("none"), wayIn: way, nextStep: step("open", "") } as never, { locked: true, name: null })));
  check("every headline names its subject: never a bare It or This", !["none", "reach", "sent", "replied", "meeting", "proposal", "won", "lost", "notnow", "quiet"].some((k) => /^(It|This)\b(?! company)/.test(t(k, step("follow", "Follow up")).head)));
  {
    const n = [{ label: "You", sub: null, role: "you" }, { label: "Priya Ramanmade", sub: null, role: "via" }, { label: "Tom Marshmade", sub: "CEO", role: "decides" }] as never;
    check("a note sent straight to who decides shows nobody in between; one sent to the person in between keeps them", M.chainOf({ nodes: n }, st("sent"), { name: "Tom Marshmade" } as never).map((x) => x.label).join() === "You,Tom Marshmade" && M.chainOf({ nodes: n }, st("sent"), { name: "Priya Ramanmade" } as never).length === 3);
  }
  {
    const { liveRecord } = await import("../app/post/ui3/company/useRecord.ts");
    const deal = { id: "d1", company: "c1", stage: "reach", dates: { reach: "2026-12-20" }, updatedAt: "2026-12-20", due: null, follow: 0, to: { name: null } };
    const ask = { id: "i1", who: "Dana Askmade", askedAt: "2026-12-22T10:00:00Z", side: "asked", status: "asked", company: "c1", entry: "d1" };
    const base = { id: "c1", name: "Madeup Co", reason: null, wayIn: { kind: "intro", nodes: [], head: "", button: "Ask Dana", route: null }, status: { key: "reach", word: "Target", line: "Target", at: "2026-12-20", ask: null }, nextStep: { key: "ask", label: "Ask Dana", due: null, late: 0 } };
    const asked = liveRecord(base as never, { entries: [deal], intros: [ask] } as never, false, "2026-12-22");
    const undone = liveRecord(asked, { entries: [deal], intros: [] } as never, false, "2026-12-22");
    check("an intro asked, then undone, changes the step at once, before the server answers", asked.nextStep.label === "Nudge Dana" && undone.nextStep.label === "Ask Dana" && undone.status.ask === null, [asked.nextStep, undone.nextStep]);
  }
  {
    const R = (day: string | null, fn: string, dayKind = "posted") => ({ title: "VP", day, fn, dayKind });
    const n = (r: ReturnType<typeof R>, won: string | null = "2026-12-10", fn: string | null = "Sales") => M.newOpenings([r], won, fn).length;
    check("a client's new opening: posted after the win, in the member's function, with a real posting day", n(R("2026-12-18", "Sales")) === 1 && !n(R("2026-12-01", "Sales")) && !n(R("2026-12-18", "Finance")) && !n(R("2026-12-18", "Sales", "seen")) && !n(R(null, "Sales")) && !n(R("2026-12-18", "Sales"), null) && !n(R("2026-12-18", "Sales"), "2026-12-10", null));
  }
  {
    const none = { all: [], decides: null, seats: [], routes: [], way: { nodes: [], route: null }, hidden: false };
    const rows = M.peopleRows({ ...none, with: { name: "Rhea Stone", role: "CEO" } } as never);
    check("whoever the deal is with is on the list, so the page never says nobody is", rows.length === 1 && rows[0].label === "Rhea Stone" && rows[0].why === "CEO, your contact on this deal" && !M.peopleRows(none as never).length, rows);
    check("history names the company, never a bare it", M.logWords("You moved it to Won", "Quarry Analytics") === "You moved Quarry Analytics to Won" && M.logWords("Moved it to Meeting", "Acme") === "You moved Acme to Meeting", [M.logWords("You moved it to Won", "Quarry Analytics"), M.logWords("Moved it to Meeting", "Acme")]);
  }
  check("the way over a live deal is who it went to, never an intro nobody took", M.chainOf({ nodes: [way.nodes[0], way.nodes[1], { label: "Who decides", sub: null, role: "decides" }] }, st("proposal"), { name: "Mina Chomade", role: "CEO" } as never).map((n) => n.label).join() === "You,Mina Chomade");

  console.log("\nWhere an old tab or anchor lands");
  const lands: [string, string][] = [["#co-tab-overview", "facts"], ["#co-tab-seats", "people"], ["#co-tab-people", "people"], ["#co-tab-ways", "people"], ["#co-tab-roles", "why"], ["#co-tab-notes", "notes"], ["#co-tab-deal", "top"], ["#co-record", "facts"], ["#co-panel", "facts"], ["#evidence", "why"], ["#backers", "facts"], ["#co-gates", "top"], ["#co-notes-h", "notes"], ["#co-people", "people"], ["#co-why", "why"]];
  for (const [a, s] of lands) check(`${a} lands on ${s}`, M.sectionFor(a) === s, M.sectionFor(a));
  check("an anchor the page never had goes nowhere", M.sectionFor("#constructor") === null && M.sectionFor("") === null);

  console.log("\nLists");
  check("a list never hides a single row behind See all", M.firstOf([1, 2, 3, 4, 5, 6], 5).length === 6 && M.firstOf([1, 2, 3, 4, 5, 6, 7], 5).length === 5 && M.firstOf([1, 2, 3, 4, 5, 6, 7], 5, 6).length === 6);
  const F = M.factOrder(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"], Object.fromEntries("abcdefghij".split("").map((k, n) => [k, { s: n < 8 ? "value" : "empty", v: "x" }])) as never);
  check("facts: the ones on file first, and two to add always in sight", F.on === 8 && F.all.length === 10 && F.first.length === 7 && F.first.slice(-2).join() === "i,j", F);
  const H = M.mergeHistory([{ at: "2026-12-18", sort: "2026-12-18", text: "Head of Sales posted" }, { at: "2026-12-18", sort: "2026-12-18", text: "Head of Sales posted." }, { at: "2027-03", sort: "2027-03", text: "later" }, { at: "2026-12-22", sort: "2026-12-22T01", text: "You added Northwind Labs" }], "2026-12-22");
  check("one history: newest first, nothing twice, nothing from a day still to come", H.length === 2 && M.historyHead(H, "2026-12-22", "Northwind Labs") === "You added Northwind Labs today.", H);
  check("the deal log in the member's words", M.logWords("Target: you added it from a list", "Northwind Labs") === "You added Northwind Labs" && M.logWords("Sent by email", "Northwind Labs") === "You wrote by email" && M.logWords("They replied (your Gmail)", null) === "They replied (your Gmail)", M.logWords("Sent by email", "Northwind Labs"));

  console.log("\nThe menu");
  check("six places, in the approved order", N.UI3_GROUP_KEYS.main.join() === "today,radar,companies,warm,pipeline,community");
  check("behind the gear: Plan and credits, then Settings", N.UI3_GROUP_KEYS.more.slice(0, 2).join() === "plan,settings" && N.UI3_LABEL.plan === "Plan and credits");
  check("the phone bar: Home, Crystal Ball, Companies, Pipeline", N.PHONE_TABS.join() === "today,radar,companies,pipeline");
  const old = ["today", "radar", "pods", "companies", "warm", "people", "engagements", "hiring", "rates", "pipeline", "yourseats", "alerts", "proposals", "contracts", "evidence", "fractionals", "messages", "settings", "billing", "credits", "agent", "metrics"];
  const placed = new Set<string>([...Object.values(N.UI3_GROUP_KEYS).flat(), ...Object.keys(N.PARENT)]);
  check("every page of the old menu has a place now", old.every((k) => placed.has(k)), old.filter((k) => !placed.has(k)));
  const inTwo = new Set<string>([...N.PHONE_TABS, ...N.PHONE_MORE.flatMap((g) => g.keys), ...N.VIEWS.companies.map((v) => v.key), "hiring"]);
  check("on a phone every page is two taps away or fewer", old.every((k) => inTwo.has(k)), old.filter((k) => !inTwo.has(k)));
  // Changed (owner, Dec 23, 2026): one row of four, Referrals its own.
  check("Community is Messages, Fractionals, Referrals and Pods", N.viewsFor("fractionals", () => true).map((v) => v.label).join() === "Messages,Fractionals,Referrals,Pods" && N.viewsFor("messages", (k) => k !== "pods").length === 3);
  check("Companies is Companies, People and Seats", N.viewsFor("people", () => true).map((v) => v.label).join() === "Companies,People,Seats");
  check("a page inside Settings, and the rates, have the way back", N.backOf("yourseats") === "settings" && N.backOf("alerts") === "settings" && N.backOf("rates") === "pipeline" && N.backOf("companies") === null && N.backOf("hiring") === null);
  check("with the two-page case studies Evidence Bank is a place of its own, after Pipeline, and in More on a phone", N.mainKeys(true).join() === "today,radar,companies,warm,pipeline,evidence,community" && N.mainKeys().join() === N.UI3_GROUP_KEYS.main.join() && N.backOf("evidence", true) === null && N.menuKeyOf("evidence", true) === "evidence" && N.menuCrumbs("evidence", [], "Evidence Bank", (k) => N.UI3_LABEL[k] ?? k, true).crumbs.length === 0 && N.PHONE_MORE.some((g) => g.keys.includes("evidence")));
  check("  without them it stays in Settings", N.backOf("evidence") === "settings" && N.menuKeyOf("evidence") === "settings");
  check("the breadcrumb says the place, then the page", ((x) => x.crumbs.map((c) => c.label).join() === "Companies" && x.title === "People")(N.menuCrumbs("people", [], "People", (k) => N.UI3_LABEL[k] ?? k)));

  console.log("\nOld addresses");
  const me = { function: "Sales", icp: null } as never;
  const at = (s: string) => ((p) => p.p ?? (p.home ? "home" : `${p.t}/${p.v}`))(P.parsePlace(me, s, new Set(), undefined, { ui2: true, ui3: true }));
  const addr: [string, string][] = [
    ["?v=hiring", "engagements/hiring"], ["?t=seats&v=hiring", "engagements/hiring"], ["?p=messages", "messages"], ["?p=peers", "peers"], ["?p=fractionals", "peers"], ["?p=partners", "peers"], ["?p=pods", "pods"], ["?p=seats", "seats"],
    ["?p=evidence", "evidence"], ["?p=alerts", "alerts"], ["?p=workflows", "alerts"], ["?p=agent", "agent"], ["?p=claude", "agent"], ["?p=rates", "rates"], ["?p=billing&plans=1", "billing"], ["?p=credits", "credits"], ["?p=settings", "settings"],
    ["?p=integrations", "settings"], ["?p=notifications", "settings"], ["?p=network", "warm"], ["?p=getin", "warm"], ["?p=network&google=connected", "settings"], ["?p=proposals", "proposals"], ["?p=proposals&dc=x", "contracts"], ["?p=contracts", "contracts"],
    ["?p=radar", "radar"], ["?sig=2026-12-20", "radar"], ["?p=find", "find"], ["?p=pipeline", "pipeline"], ["?p=community", "messages"], ["?p=plan", "billing"], ["", "home"],
  ];
  for (const [a, want] of addr) check(`${a || "/"} is ${want}`, at(a) === want, at(a));
  check("Notifications is Settings, at its switches (it once opened Workflows)", P.settingsSecOf("?p=notifications") === "notif");
  check("Settings lists the pages that live there, by plain names", ["Your seats", "Your case studies", "Your own alerts", "Your agents", "Plan"].every((n) => read("app/post/settings/model.ts").includes(`name: "${n}"`)));

  console.log("\nThe source");
  const co = ["app/post/ui3/Company.tsx", ...["Top", "Cards", "People", "DealSheet"].map((f) => `app/post/ui3/company/${f}.tsx`)].map(read).join("\n");
  check("the company page has no tab list, tab or tab panel", !/role="tab(list|panel)?"/.test(co));
  check("its status, person and step are the company record's, never its own", !/wayInKind\(|function statusOf|stageOf\(/.test(co) && /@\/lib\/company\/record/.test(co));
  check("no em dash in what a member reads", !/\u2014/.test(co));
}

/* ---------- the pages ---------- */

async function pages() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "rn-pages-"));
  writeWorld(dir);
  const env: Record<string, string> = { ...(process.env as Record<string, string>), NODE_ENV: "production", TZ: "UTC", ...worldEnv(dir, BASE) };
  for (const k of WORLD_UNSET) delete env[k];
  const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  server.stdout?.on("data", (d) => (log += d));
  server.stderr?.on("data", (d) => (log += d));
  const stop = () => {
    try {
      server.kill("SIGTERM");
    } catch {}
    rmSync(dir, { recursive: true, force: true });
  };
  process.on("exit", stop);
  let up = false;
  for (let i = 0; i < 120 && !up; i++) {
    await sleep(500);
    up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
  }
  if (!up) return check(`the server started on ${PORT}`, false, log.slice(-1500));

  const pw = (() => {
    const tries = ["playwright"];
    const g = spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout?.trim();
    if (g) tries.push(path.join(g, "playwright"));
    for (const p of tries) {
      try {
        return require(p);
      } catch {}
    }
    return null;
  })();
  if (!pw) return check("Playwright is here", false);
  process.env.RN_ID_SECRET = env.RN_ID_SECRET;
  const { tableInternals } = await import("../lib/table");
  const pub = (id: string) => tableInternals.pubId(id);
  const NORTH = pub(CO.north);
  const get = async (who: Who, q: string) => {
    const r = await fetch(BASE + q, { headers: { cookie: `rn_table=${TOK[who]}` } });
    return { status: r.status, text: await r.text() };
  };

  console.log("\nThe record on the wire");
  const rec = async (who: Who, id = NORTH) => JSON.parse((await get(who, `/api/table?record=${id}&tz=UTC`)).text).records[0];
  for (const [who, stage] of Object.entries(STAGED) as [Who, string][]) check(`${who}: its status is the deal's`, (await rec(who)).status.key === stage);
  check("nobody signed in: refused", (await fetch(`${BASE}/api/table?record=${NORTH}`)).status === 401);
  check("a bad id: nothing comes back", JSON.parse((await get("NONE", "/api/table?record=../../etc")).text).records.length === 0);

  // The reason names the company exactly where the member's own view names it (Dec 22, 2026).
  const free = await rec("FREE");
  check("Free, locked: the reason says This company, and nothing on the wire names it", free.name === null && /This company/i.test(free.reason?.line ?? "") && !JSON.stringify(free).includes("Northwind"), free);
  const tried = await rec("TRIAL");
  check("the trial, whose lists name it: the reason names it, and the way in stays shut", tried.name === null && /^Northwind Labs/.test(tried.reason?.line ?? "") && tried.wayIn.kind === "locked", tried);
  check("open to the member: the reason names it", /Northwind Labs/.test((await rec("TARGET")).reason?.line ?? ""));

  const browser = await pw.chromium.launch();
  type Page = Record<string, any>;
  const open = async (who: Who, url: string, w = 1280, h = 900): Promise<Page> => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(w < 700 ? { isMobile: true, hasTouch: true } : {}) });
    await ctx.addCookies([{ name: "rn_table", value: TOK[who], url: BASE }]);
    // tsx names the functions it hands the page (__name): the page has none of its own.
    await ctx.addInitScript("globalThis.__name = (f) => f");
    const p = await ctx.newPage();
    p.wire = [] as string[];
    p.errs = [] as string[];
    p.on("response", async (r: any) => {
      if (r.url().startsWith(`${BASE}/api/`)) p.wire.push(`${r.url()} ${await r.text().catch(() => "")}`);
    });
    p.on("pageerror", (e: Error) => p.errs.push(e.message));
    await p.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => {});
    return p;
  };
  const settle = async (p: Page, sel: string) => {
    const ok = await p.waitForSelector(sel, { timeout: 45_000 }).then(() => true, () => false);
    await p.waitForLoadState("networkidle").catch(() => {});
    await p.waitForTimeout(400);
    return ok;
  };
  const READY = '[data-co-top]:not([data-co-top="wait"])';
  /** What the company page shows: its lime buttons, tabs, people and sections, its height and its width. */
  const look = (p: Page) =>
    p.evaluate(() => {
      const seen = (e: Element) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
      };
      const page = document.querySelector("[data-company-page]")!;
      const all = [...page.querySelectorAll<HTMLElement>("a,button")].filter(seen);
      const people = [...page.querySelectorAll<HTMLElement>("[data-co-person] b")].map((e) => e.textContent!.trim());
      const main = page.closest("main")!;
      return {
        lime: all.filter((e) => getComputedStyle(e).backgroundColor === "rgb(201, 242, 77)").map((e) => e.textContent!.trim()),
        tabs: page.querySelectorAll('[role="tab"],[role="tablist"],[role="tabpanel"]').length,
        people,
        head: page.querySelector("#co-top-h")?.textContent ?? "",
        said: +(page.querySelector("[data-co-people]")?.getAttribute("data-co-people") ?? 0),
        peopleHead: page.querySelector("#co-people-h")?.textContent ?? "",
        ids: [...page.querySelectorAll("[id^='co-']")].map((e) => e.id).filter((x) => /^co-(top|why|fit|people|facts|notes)$/.test(x)),
        text: page.textContent ?? "",
        height: main.scrollHeight,
        wide: Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll("main")].map((m) => m.scrollWidth - m.clientWidth)),
        small: all.filter((e) => e.getBoundingClientRect().height < 32 && e.matches(".m-btn,.btn")).map((e) => e.textContent!.trim()),
      };
    });

  console.log("\nThe company page, at every stage and plan");
  for (const who of WHO)
    for (const w of who === "TARGET" || who === "NONE" || who === "FREE" ? [390, 820, 1280] : who === "SENT" || who === "WON" ? [390, 1280] : [390]) {
      const p = await open(who, `/?c=${NORTH}`, w, w < 700 ? 844 : 900);
      if (!check1(await settle(p, READY), `${who} at ${w}: the page opens`, log.slice(-400))) continue;
      const v = await look(p);
      check(`${who} at ${w}: no tabs`, v.tabs === 0, v.tabs);
      check(`${who} at ${w}: exactly one lime button`, v.lime.length === 1, v.lime);
      check(`${who} at ${w}: everyone once, and the headline's count is the list's`, new Set(v.people).size === v.people.length && v.said >= v.people.length && (v.said === 0 || v.peopleHead.startsWith(`${v.said} `)), { people: v.people, said: v.said, head: v.peopleHead });
      check(`${who} at ${w}: nothing wider than the screen`, v.wide <= 0, v.wide);
      if (w === 390) check(`${who}: under four phone screens`, v.height < 4 * 844, v.height);
      if (w === 390) check(`${who}: the way in is said once`, (v.text.match(/can introduce you/g) ?? []).length <= 1, v.text.match(/can introduce you/g));
      // Each face stands beside its own name, in the list and in the way in; the list's buttons are one height.
      const faces = await p.evaluate(() => {
        const r = (e: Element) => e.getBoundingClientRect();
        const cut = [...document.querySelectorAll("[data-co-person]")].filter((x) => {
          const f = x.querySelector(".cop-who > :first-child")!, b = x.querySelector(".cop-who b")!;
          return r(f).right > r(b).left + 0.5 || r(f).left < r(x).left - 0.5;
        }).map((x) => x.textContent!.slice(0, 40));
        const tops = [...document.querySelectorAll(".cop-chain li")].map((x) => Math.round(r(x.querySelector(".cop-you, .m-av")!).top));
        const under = [...document.querySelectorAll(".cop-chain li")].every((x) => r(x.querySelector("b")!).top >= r(x.querySelector(".cop-you, .m-av")!).bottom);
        const high = [...new Set([...document.querySelectorAll(".cop-act :is(.m-btn, .btn)")].map((x) => Math.round(r(x).height)))];
        return { cut, tops, under, high };
      });
      check(`${who} at ${w}: no face covers a name, the way in stands in one line, one button height`, !faces.cut.length && new Set(faces.tops).size <= 1 && faces.under && faces.high.length <= 1, faces);
      const icons = await p.evaluate(() => [...document.querySelectorAll(".cop svg")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height > 48).length);
      check(`${who} at ${w}: every icon has a size`, icons === 0, icons);
      const taps = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-co-page] button, [data-co-page] a, .cop button, .cop a")].filter((b) => b.getClientRects().length && !b.closest(".sr-only")).filter((b) => {
        b.scrollIntoView({ block: "center" });
        const r = b.getBoundingClientRect();
        const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !h || !(b.contains(h) || h.contains(b));
      }).map((b) => (b.textContent ?? "").trim().slice(0, 40)));
      check(`${who} at ${w}: every button and link takes its own tap`, taps.length === 0, taps);
      await p.evaluate(() => window.scrollTo(0, 0));
      check(`${who} at ${w}: no error on the page`, p.errs.length === 0, p.errs);
      if (who === "NONE") check(`NONE at ${w}: Add to pipeline, with the way in under it`, v.lime[0] === "Add to pipeline" && /Priya Ramanmade can introduce you/.test(v.text), v.lime);
      if (who === "TARGET") check(`TARGET at ${w}: the way in's own step`, v.lime[0] === "Ask Priya", v.lime);
      if (who === "WON") {
        check(`WON at ${w}: no signal from before the win reads as a prospect's; a role posted since, in their function, is a new opening`, !/Why now/.test(v.text) && /New opening/.test(v.text) && /posted a new role: Head of Sales\./.test(v.text), v.text.slice(0, 500));
      }
      if (w >= 1000) {
        const pair = await p.evaluate(() => [...(document.querySelector(".cop-two.level")?.children ?? [])].map((e) => Math.round(e.getBoundingClientRect().height)));
        check(`${who} at ${w}: Why now and the ideal client stand level`, new Set(pair).size <= 1, pair);
      }
      if (who === "WON") check("WON: a client and since when, never a target", / has been your client since [A-Z][a-z]{2} \d{4}\.$/.test(v.head) && !/In your pipeline|Add to pipeline/.test(v.text), v.head);
      if (who === "FREE") {
        check(`FREE at ${w}: the lime button is the unlock, with its price`, /3 credits/.test(v.lime[0] ?? ""), v.lime);
        // Juniper Grid is one the member has a warm way into (theirs to see), and Eli shows in Fractionals: Northwind and its people never do.
        const bad = SECRET.filter((s) => p.wire.some((x: string) => x.includes(s)) || v.text.includes(s));
        check(`FREE at ${w}: no locked name on the page or in anything sent to it`, bad.length === 0, bad.map((s) => [s, p.wire.find((x: string) => x.includes(s))?.slice(0, 120)]));
      }
      if (who === "FREE") check(`FREE at ${w}: Why now says This company, as the page's heading does not name it`, await p.evaluate(() => /This company/i.test(document.querySelector("#co-why-h")?.textContent ?? "")), v.text.slice(0, 200));
      if (who === "TRIAL") {
        const b = await p.evaluate(() => {
          const e = document.querySelector<HTMLElement>("[data-co-unlock]")!, l = document.querySelector<HTMLElement>(".cop-left")!;
          const [x, y] = [e.getBoundingClientRect(), l.getBoundingClientRect()];
          return { words: e.textContent!.trim(), left: l.textContent!.trim(), under: y.top >= x.bottom, room: e.scrollWidth <= e.clientWidth && x.height < 60 };
        });
        check(`TRIAL at ${w}: See who decides, with what is left of today under it`, b.words === "See who decides" && /^\d+ compan(y|ies) left today$/.test(b.left) && b.under && b.room, b);
        check(`TRIAL at ${w}: Why now names the company its heading names`, await p.evaluate(() => /Northwind Labs/.test(document.querySelector("#co-why-h")?.textContent ?? "") && /Northwind Labs/.test(document.querySelector("h1.cop-name")?.textContent ?? "")));
      }
      if (SHOTS) await shot(p, `company-${who.toLowerCase()}`, w);
      await p.context().close();
    }

  console.log("\nFree finds a company by its exact name");
  {
    const p = await open("FREE", "/");
    await p.waitForLoadState("networkidle").catch(() => {});
    await p.getByRole("combobox", { name: "Search companies, seats and people" }).first().fill("Northwind Labs");
    const hit = p.locator(".gs-panel").getByText("Found by its exact name").first();
    await hit.waitFor({ timeout: 20_000 }).catch(() => {});
    await hit.click().catch(() => {});
    await settle(p, "#co-why-h");
    const said = await p.evaluate(() => ({ h1: document.querySelector("h1.cop-name")?.textContent, why: document.querySelector("#co-why-h")?.textContent }));
    check("the page's heading names it, and so does Why now", said.h1 === "Northwind Labs" && /^Northwind Labs/.test(said.why ?? "") && !/this company/i.test(said.why ?? ""), said);
    await p.context().close();
  }

  console.log("\nAdd to pipeline, then the next step, in place");
  {
    const p = await open("NONE", `/?c=${NORTH}`);
    await settle(p, READY);
    await p.click('[data-co-act="pipeline"]');
    const ok = await p.waitForSelector('[data-co-status="reach"] [data-co-go="way"]', { timeout: 15_000 }).then(() => true, () => false);
    // The way's button is there; its words come with the page's next draw. The last look is the one that counts.
    let v = await look(p);
    for (let i = 0; i < 25 && v.lime.join() !== "Ask Priya"; i++) (await p.waitForTimeout(200), (v = await look(p)));
    check("the card moves on to the way in, still one lime button", ok && v.lime.join() === "Ask Priya", { ok, lime: v.lime });
    await p.click("[data-co-notnow]");
    const nn = await p.waitForSelector('[data-co-status="notnow"]', { timeout: 15_000 }).then(() => true, () => false);
    check("Not now is said, with Reopen it", nn && (await look(p)).lime.join() === "Reopen it");
    await p.click('[data-co-go="reopen"]');
    check("and reopening brings the step back", await p.waitForSelector('[data-co-status="reach"]', { timeout: 15_000 }).then(() => true, () => false));
    await p.click('[data-co-go="way"]');
    check("the button opens Priya's note, and nothing is sent", await p.waitForSelector('[role="dialog"]', { timeout: 15_000 }).then(() => true, () => false));
    await p.context().close();
  }

  console.log("\nEvery old ability is still reachable");
  {
    const p = await open("PROPOSAL", `/?c=${NORTH}`);
    await settle(p, READY);
    await p.click(".cop-moreb");
    const menu = await p.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].map((e) => e.textContent!.trim()));
    for (const w of ["Write a note", "See every way in", "Refer it to a fractional", "Bring in a partner", "Change the deal", "See what to charge", "Find companies like it", "Add what you know", "Watch it", "Copy link"]) check(`More: ${w}`, menu.some((m: string) => m.startsWith(w)), menu);
    await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((e) => e.textContent!.startsWith("Change the deal"))!.click());
    check("the deal: every stage, the value and the seat pitched", (await p.waitForSelector("[data-co-deal]", { timeout: 10_000 }).then(() => true, () => false)) && (await p.evaluate(() => document.querySelectorAll("[data-co-deal] [data-move]").length === 8 && document.querySelectorAll("[data-co-deal] input").length === 2)));
    await p.keyboard.press("Escape");
    await p.waitForTimeout(400);
    await p.click('[data-co-all="facts"]');
    check("facts open in place: About, functions hired, all of them", await p.evaluate(() => document.querySelectorAll("[data-co-fact]").length === Number(document.querySelector("[data-co-facts]")!.getAttribute("data-co-facts")) && !!document.querySelector("[data-co-more]")));
    check("a fact on file opens its sheet to confirm, fix or report", await (async () => {
      await p.click('[data-co-fact="industry"] [data-fact-tap]');
      const ok = await p.waitForSelector('[role="dialog"]', { timeout: 8000 }).then(() => true, () => false);
      await p.keyboard.press("Escape");
      await p.waitForTimeout(400);
      return ok;
    })());
    check("a missing fact offers Add, and what it earns", await p.evaluate(() => /Add/.test(document.querySelector('[data-co-fact="sellsTo"]')?.textContent ?? "")));
    check("add a person, add a seat", await p.evaluate(() => !!document.querySelector('[data-co-add="person"]') && !!document.querySelector('[data-co-add="seat"]')));
    await p.click("[data-co-seats]");
    check("every seat in full, in place", (await p.waitForSelector('[data-co-sheet="seats"]', { timeout: 8000 }).then(() => true, () => false)) && (await p.evaluate(() => /Gale Suttermade/.test(document.querySelector('[data-co-sheet="seats"]')!.textContent!))));
    await p.keyboard.press("Escape");
    await p.waitForTimeout(400);
    await p.click('[data-co-person] button.cop-who');
    check("a person's name opens their card, with fix or report a detail", (await p.waitForSelector(".pc", { timeout: 8000 }).then(() => true, () => false)) && (await p.evaluate(() => !!document.querySelector("[data-person-details]"))));
    await p.keyboard.press("Escape");
    await p.fill("#co-note-new", "They want help by March");
    await p.click("[data-co-note-save]");
    check("a private note is kept in the one history", await p.waitForFunction(() => /They want help by March/.test(document.querySelector(".cop-hist")?.textContent ?? ""), null, { timeout: 10_000 }).then(() => true, () => false));
    check("the role's posting opens from Why now", await p.evaluate(() => !!document.querySelector('[data-co-why] a[href^="https://jobs.example/"]')));
    check("a past fractional's row carries the seat's dates and rate", await p.evaluate(() => /Mar 2025 to Nov 2026.*\$9,500 a month/.test(document.querySelector("[data-co-people]")!.textContent!)));
    await p.context().close();
  }
  {
    const p = await open("NONE", `/?c=${pub(CO.quiet)}`, 390, 844);
    await settle(p, READY);
    const v = await look(p);
    check("a company with next to nothing: no empty section, still one lime button", !v.ids.includes("co-why") && v.lime.length === 1, v.ids);
    await p.context().close();
  }

  console.log("\nOld anchors land on the right section");
  for (const [a, s] of [["#co-tab-people", "people"], ["#co-tab-notes", "notes"], ["#co-record", "facts"]] as const) {
    const p = await open("TARGET", `/?c=${NORTH}${a}`, 390, 844);
    await settle(p, READY);
    await p.waitForTimeout(900);
    const top = await p.evaluate((id: string) => document.getElementById(id)?.getBoundingClientRect().top ?? 9999, `co-${s}`);
    check(`${a} opens at ${s}`, top > -40 && top < 700, top);
    await p.context().close();
  }

  console.log("\nThe menu");
  {
    const p = await open("TARGET", "/?p=table");
    await settle(p, ".m-nav");
    const nav = await p.evaluate(() => [...document.querySelectorAll(".m-nav .u3-navlist [data-nav]")].map((e) => e.getAttribute("data-nav")));
    check("the sidebar: six places, and nothing the member can't use yet", nav.join() === "today,radar,companies,warm,pipeline,community", nav);
    await p.click(".m-gear");
    await p.waitForSelector(".u3-gear [role=menuitem]", { timeout: 10_000 }).catch(() => null);
    const gear = await p.evaluate(() => [...document.querySelectorAll(".u3-gear [role=menuitem]")].map((e) => e.textContent!.trim()));
    check("the gear: Plan and credits, Settings, Sign out", gear.join() === "Plan and credits,Settings,Sign out", gear);
    if (SHOTS) await shot(p, "menu", 1280);
    await p.context().close();
    const m = await open("TARGET", "/", 390, 844);
    await settle(m, ".m-tabbar");
    const bar = await m.evaluate(() => [...document.querySelectorAll(".m-tabbar > *")].map((e) => (e.textContent ?? "").replace(/\d+/g, "").trim()));
    check("the phone bar: Home, Crystal Ball, Companies, Pipeline, More", bar.join() === "Home,Crystal Ball,Companies,Pipeline,More", bar);
    await m.click('.m-tabbar [data-nav="more"]');
    await m.waitForSelector(".u3-more");
    const more = await m.evaluate(() => [...document.querySelectorAll(".u3-more [data-nav]")].map((e) => e.getAttribute("data-nav")));
    check("More: everything else by name, Proposals and Contracts not yet", ["warm", "messages", "fractionals", "pods", "yourseats", "evidence", "alerts", "billing", "credits", "settings", "agent", "rates"].every((k) => more.includes(k)) && !more.includes("proposals") && !more.includes("contracts"), more);
    if (SHOTS) await m.waitForTimeout(900), await shot(m, "phone-more", 390, true);
    await m.context().close();
  }

  console.log("\nEvery old address opens its page, in its new place");
  const dest: [string, string, string | null, string][] = [
    // the address, the place marked in the menu, the view on, words on the page
    ["/?p=radar", "radar", null, "Crystal Ball"],
    ["/?v=hiring", "radar", null, "Role posted"],
    ["/?t=companies", "companies", "companies", "Companies"],
    ["/?t=people", "companies", "people", "People"],
    ["/?t=seats", "companies", "engagements", "Seats"],
    ["/?p=warm", "warm", null, "Warm Paths"],
    ["/?p=network", "warm", null, "Warm Paths"],
    ["/?p=pipeline", "pipeline", null, "Pipeline"],
    ["/?p=rates", "pipeline", null, "Rate benchmarks"],
    ["/?p=messages", "community", "messages", "Messages"],
    ["/?p=peers", "community", "fractionals", "Fractionals"],
    ["/?p=pods", "community", "pods", "pod"],
    ["/?p=seats", "", null, "seats"],
    ["/?p=evidence", "", null, "Evidence"],
    ["/?p=workflows", "", null, "Workflows"],
    ["/?p=agent", "", null, "Agent access"],
    ["/?p=notifications", "", null, "Notifications"],
    ["/?p=billing&plans=1", "", "billing", "Plan"],
    ["/?p=credits", "", "credits", "Credits"],
    ["/?p=settings&sec=conn", "", null, "Connections"],
    ["/?p=proposals", "", null, "Coming soon"],
    ["/?p=contracts", "", null, "Coming soon"],
  ];
  {
    const p = await open("TARGET", "/");
    await settle(p, ".m-nav");
    for (const [url, place, view, words] of dest) {
      await p.goto(BASE + url, { waitUntil: "domcontentloaded" });
      await settle(p, "main");
      await p.waitForFunction((w: string) => (document.querySelector("main")?.textContent ?? "").includes(w), words, { timeout: 25_000 }).catch(() => {});
      await p.waitForTimeout(300);
      const v = await p.evaluate(() => ({ on: document.querySelector('.m-nav [aria-current="page"]')?.getAttribute("data-nav") ?? "", view: document.querySelector('.u3-view[aria-current="page"]')?.getAttribute("data-view") ?? null, text: document.querySelector("main")?.textContent ?? "", bars: document.querySelectorAll(".u3-views").length }));
      check(`${url}: ${words}, under ${place || "the gear"}${view ? `, on ${view}` : ""}`, v.on === place && v.view === view && v.text.includes(words) && v.bars <= 1, { ...v, text: v.text.slice(0, 160) });
      if (SHOTS && /messages|v=hiring|sec=conn|t=people/.test(url)) await shot(p, url.replace(/\W+/g, "-").slice(1), 1280, true);
    }
    check("no error on any of them", p.errs.length === 0, p.errs);
    await p.context().close();
  }

  console.log("\nCrystal Ball, each company once");
  for (const w of [390, 820, 1024, 1280]) {
    const p = await open("NONE", "/?p=radar", w, w < 700 ? 844 : 900);
    await settle(p, "[data-card],[data-empty-fix]");
    const v = await p.evaluate(() => {
      const ids = [...document.querySelectorAll("[data-card]")].map((e) => e.getAttribute("data-card"));
      const n = (t: string) => Number([...document.querySelectorAll(".cb-tabs .m-tab")].find((e) => e.textContent!.startsWith(t))?.querySelector(".m-tc")?.textContent ?? NaN);
      return { ids, all: n("All"), role: n("Role posted"), wide: document.documentElement.scrollWidth - innerWidth, top: !!document.querySelector("[data-top-row]") };
    });
    check(`at ${w}: no company twice, and All counts the list`, new Set(v.ids).size === v.ids.length && v.all === v.ids.length && !v.top, v);
    await p.evaluate(() => ([...document.querySelectorAll<HTMLElement>(".cb-tabs .m-tab")].find((e) => e.textContent!.startsWith("Role posted"))!).click());
    const ok = await p.waitForSelector("[data-role-posted] [data-hire-row]", { timeout: 20_000 }).then(() => true, () => false);
    await p.waitForFunction(() => /v=hiring/.test(location.search), null, { timeout: 10_000 }).catch(() => {});
    const r = await p.evaluate(() => ({ rows: document.querySelectorAll("[data-hire-row]").length + document.querySelectorAll("[data-hire-also]").length, n: Number([...document.querySelectorAll(".cb-tabs .m-tab")].find((e) => e.textContent!.startsWith("Role posted"))?.querySelector(".m-tc")?.textContent ?? NaN), add: document.querySelectorAll('[data-role-posted] [data-co-act="pipeline"]').length, cos: document.querySelectorAll("[data-hire-row]").length, url: location.search }));
    check(`at ${w}: Role posted has no number of its own, and lists roles, each with Add to pipeline, at Hiring now's address`, ok && r.rows > 0 && Number.isNaN(r.n) && r.add === r.cos && /v=hiring/.test(r.url), r);
    // Every targets button whole, inside its card or table.
    const cut = await p.evaluate(() => [...document.querySelectorAll('[data-role-posted] [data-co-act="pipeline"]')].filter((b) => {
      const x = b.getBoundingClientRect(), box = b.closest(".hn2-table-box, li")!.getBoundingClientRect();
      return x.right > box.right || x.left < box.left || (b as HTMLElement).scrollWidth > (b as HTMLElement).clientWidth + 1;
    }).length);
    check(`at ${w}: every targets button on Role posted is whole`, cut === 0, cut);
    if (SHOTS) await shot(p, "crystal-role-posted", w);
    await p.context().close();
  }
  // The same places on a phone: nothing wider than the screen, and the view bar in reach.
  for (const [name, url, sel] of [["community", "/?p=messages", ".m-tabbar"], ["fractionals", "/?p=peers", ".m-tabbar"], ["settings", "/?p=settings", ".m-tabbar"], ["people", "/?t=people", ".m-tabbar"]] as const) {
    const p = await open("TARGET", url, 390, 844);
    await settle(p, sel);
    await p.waitForTimeout(2500);
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`${name} on a phone: nothing wider than the screen`, wide <= 0, wide);
    if (SHOTS) await shot(p, name, 390, true);
    await p.context().close();
  }

  console.log("\nMute is gone, and one from before is kept");
  {
    const mute = async (who: Who, on: unknown) => {
      const r = await fetch(`${BASE}/api/table`, { method: "POST", headers: { "Content-Type": "application/json", origin: BASE, cookie: `rn_table=${TOK[who]}` }, body: JSON.stringify({ action: { type: "peer.mute", memberId: pub("mem_pages_eli"), ...(on === undefined ? {} : { on }) } }) });
      return { ok: r.ok, text: await r.text() };
    };
    for (const on of [true, undefined, "false", 1]) {
      const r = await mute("NONE", on);
      check(`the server refuses a new mute (on: ${JSON.stringify(on)})`, !r.ok && /Mute isn't on Merlin anymore/.test(r.text), r.text.slice(0, 200));
    }
    for (const who of ["NONE", "MEETING"] as Who[])
      for (const w of [390, 1280]) {
        const p = await open(who, "/?p=fractionals", w, w < 700 ? 844 : 900);
        const card = p.locator("[data-fx-card], [data-door]", { hasText: "Eli" }).first();
        await card.waitFor({ timeout: 30_000 }).catch(() => {});
        const list = await p.evaluate(() => document.body.textContent ?? "");
        await card.locator(".cmx-open").first().click().catch(() => {});
        await p.waitForSelector(".fy-panel", { timeout: 15_000 }).catch(() => {});
        await p.waitForTimeout(500);
        const side = (await p.locator(".fy-panel").first().textContent().catch(() => "")) ?? "";
        if (SHOTS) await shot(p, `fractional-card-${who === "NONE" ? "plain" : "muted-before"}`, w, true);
        if (who === "NONE") check(`NONE at ${w}: the card and its page say nothing of Mute`, /Team up on a company/.test(side) && !/mute/i.test(side) && !/\b(un)?muted?\b/i.test(list), side.slice(0, 300));
        else {
          check(`MEETING at ${w}: the one they muted shows Unmute`, /Unmute Eli/.test(side), side.slice(0, 300));
          if (w === 1280) {
            await p.locator(".fy-panel").getByRole("button", { name: "Unmute Eli" }).click();
            await p.waitForFunction(() => !/Unmute/.test(document.body.textContent ?? ""), null, { timeout: 15_000 }).catch(() => {});
            await p.waitForTimeout(6000);
            check("one tap lifts it, and nothing of Mute is left", !/\b(un)?muted?\b/i.test(await p.evaluate(() => (document.querySelector("main")?.textContent ?? "") + (document.querySelector(".fy-panel")?.textContent ?? ""))));
          }
        }
        await p.context().close();
      }
  }
  await browser.close();
  stop();

  function check1(ok: boolean, name: string, detail?: unknown) {
    check(name, ok, detail);
    return ok;
  }
  async function shot(p: Page, name: string, w: number, screen = false) {
    mkdirSync(SHOTS, { recursive: true });
    if (!screen) {
      const h = await p.evaluate(() => Math.max(document.documentElement.scrollHeight, (document.querySelector("main")?.scrollHeight ?? 0) + 80));
      await p.setViewportSize({ width: w, height: Math.min(6000, h) });
      await p.waitForTimeout(400);
    }
    await p.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`) });
  }
}

async function main() {
  await rules();
  if (process.env.PAGES_RULES_ONLY !== "1") await pages();
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}
void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
