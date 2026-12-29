/**
 * Getting around Pods, in a real browser (owner-approved mockups of Dec 15, 2026: podrail-desktop, podrail-switcher,
 * podrail-phone). With RN_PODS on, it checks:
 *
 *   1. where the Pods item lands: no pods, the list (start one or accept an invite); one pod, straight into it; several,
 *      the most recently active one; always on its Overview, and the Board keeps its filter;
 *   2. desktop: inside a pod the main sidebar folds to icons and the pod rail opens beside it (switcher, the four sections,
 *      members, Invite a fractional, Pod settings, Back to Merlin); leaving the pod unfolds the sidebar;
 *   3. the switcher: every pod with its unread dot, invites waiting with Join, All pods, Create another pod;
 *   4. browser Back steps back through the sections, a direct link to an account plan opens it, and the network map's
 *      Plan button opens the picked company's plan (a real click, a failure with Try again, one plan on a second open);
 *   5. Overview: the headline counts only companies another member opens (never the member's own), equal to the pod's
 *      "adds"; opportunity cards never sit above Board or Talk; no section tabs under the cards;
 *   6. phones: Pods in the bottom bar in place of Paths (Paths moves into More), the pod bar under the top bar and its sheet;
 *   7. the bar: tap targets of 44 on the phone, buttons 36, 44 or 48 tall with corners of 12, the six type sizes, no em dash,
 *      no sideways scroll, and short cards (one supporting line at most, of 12 words or fewer).
 *
 *   BASE=http://localhost:PORT SEED_FILE=<the journey's made-up seed> npx tsx scripts/test-pods-ui.mts
 *
 * With RN_COMM3=1 (the server and this script) it is the look of Dec 28, 2026 (app/post/ui3/work/community/new/Pods3.tsx), and
 * the same things are checked where they are now: the menu stays whole and the pod has its tabs on the page, computer and phone
 * (Overview, Companies, Board, Messages, Members, Settings), the pods are behind the pod's name, and leaving is the menu.
 *
 * The server runs on that seed and the journey's state with RN_UI3=on RN_PODS=1 RN_POD_REACH=1 (scripts/test-all.sh).
 * It makes its own pods through /api/pods as made-up members. PODUI_SHOTS=<dir> keeps screenshots (podrail-real-*.png).
 * Every person and company on screen is made up.
 */
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { emptyMemory, landing, remember, readMemory, screenFromQuery, screenToQuery } from "../app/post/pods/live";
import { PHONE_TABS, viewsFor } from "../app/post/ui3/navGroups";
import { BOARD_COLUMNS } from "../lib/pods/core";

const BASE = process.env.BASE ?? "";
const SEED_FILE = process.env.SEED_FILE ?? "";
const SHOTS = process.env.PODUI_SHOTS ?? "";
/** The look of Dec 28, 2026. */
const NEW = process.env.RN_COMM3 === "1";

let fails = 0;
let passes = 0;
function check(name: string, ok: unknown, detail?: unknown) {
  if (ok) passes++;
  else {
    fails++;
    console.log(`FAIL ${name}${detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
  }
}

async function playwright(): Promise<any> {
  const { createRequire } = await import("node:module");
  const { execSync } = await import("node:child_process");
  const req = createRequire(import.meta.url);
  try {
    return req("playwright");
  } catch {
    return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
}

/** A screen's address: p=pods and its keys. */
function qs(s: Parameters<typeof screenToQuery>[0]): string {
  const q = new URLSearchParams({ p: "pods" });
  for (const [k, v] of Object.entries(screenToQuery(s))) if (v !== null) q.set(k, v);
  return q.toString();
}

/* ---------- pure: where Pods lands, and what it remembers ---------- */

function pure() {
  const pods = (xs: [string, string][]) => xs.map(([id, lastAt]) => ({ id, lastAt }));
  check("no pods: the list", landing([], emptyMemory()).k === "list");
  const one = landing(pods([["a", "2026-12-01T00:00:00Z"]]), emptyMemory());
  check("one pod: straight in, on Overview", one.k === "pod" && one.id === "a" && one.tab === "overview", one);
  const two = pods([["a", "2026-12-01T00:00:00Z"], ["b", "2026-12-05T00:00:00Z"]]);
  const l2 = landing(two, emptyMemory());
  check("several: the most recently active", l2.k === "pod" && l2.id === "b", l2);
  let m = remember(emptyMemory(), { k: "pod", id: "a", tab: "board" }, "2026-12-09T00:00:00Z");
  const l3 = landing(two, m);
  check("several: a later visit wins, on its Overview", l3.k === "pod" && l3.id === "a" && l3.tab === "overview", l3);
  m = remember(m, { k: "plan", id: "a", co: "x" }, "2026-12-10T00:00:00Z");
  const l4 = landing(two, m);
  check("a visit to a plan counts too, and Pods still opens on Overview", l4.k === "pod" && l4.id === "a" && l4.tab === "overview", l4);
  check("memory reads back", JSON.stringify(readMemory(JSON.stringify(m))) === JSON.stringify(m));
  check("memory survives junk", JSON.stringify(readMemory("{nope")) === JSON.stringify(emptyMemory()));
  check("a left pod is not landed on", landing(pods([["b", "2026-12-01T00:00:00Z"]]), m).k === "pod" && (landing(pods([["b", "2026-12-01T00:00:00Z"]]), m) as { id: string }).id === "b");
  check("phone bar: Pipeline has Pods' place (owner, Dec 22, 2026)", PHONE_TABS.join() === "today,radar,companies,pipeline");
  check("Pods is a tab of Community, only for a member who has it", viewsFor("messages", () => true).some((v) => v.key === "pods") && !viewsFor("messages", (k) => k !== "pods").some((v) => v.key === "pods"));
  const back = (s: Parameters<typeof screenToQuery>[0]) => screenFromQuery(new URLSearchParams(qs(s)));
  for (const s of [{ k: "pod", id: "p1", tab: "overview" }, { k: "pod", id: "p1", tab: "companies" }, { k: "pod", id: "p1", tab: "board" }, { k: "pod", id: "p1", tab: "talk" }, { k: "list" }, { k: "plan", id: "p1", co: "c1" }, { k: "settings", id: "p1" }] as const)
    check(`address round trip ${JSON.stringify(s)}`, JSON.stringify(back(s as never)) === JSON.stringify(s), back(s as never));
}

/* ---------- the made-up pods ---------- */

type Seed = { members: { id: string; name: string; token: string; email: string }[] };

async function api(token: string, q: string | Record<string, unknown>) {
  const post = typeof q !== "string";
  const r = await fetch(`${BASE}/api/pods${post ? "" : q}`, {
    method: post ? "POST" : "GET",
    headers: { cookie: `rn_table=${token}`, "content-type": "application/json", origin: BASE },
    body: post ? JSON.stringify(q) : undefined,
  });
  const j = (await r.json().catch(() => ({}))) as any;
  if (!r.ok) throw new Error(`${post ? (q as { op: string }).op : q}: ${r.status} ${j.error ?? ""}`);
  return j;
}

/** A member's public id, found by name from inside a pod (the invite search). */
async function findPub(token: string, pod: string, first: string, last: string): Promise<string> {
  const r = await api(token, `?pod=${pod}&find=${encodeURIComponent(first)}`);
  const hit = (r.members as { id: string; name: string }[]).find((m) => m.name.startsWith(first) && m.name.split(" ")[1]?.startsWith(last[0]));
  if (!hit) throw new Error(`no member ${first} ${last[0]}. in the invite search`);
  return hit.id;
}

async function setup(seed: Seed) {
  const tok = (i: number) => seed.members[i].token;
  const nm = (i: number) => seed.members[i].name.split(" ");
  const V = 61;
  const start = async (i: number, name: string) => {
    const r = await api(tok(i), { op: "start", name });
    const pods = (r.list?.pods ?? (await api(tok(i), "")).list.pods) as { id: string; name: string }[];
    const p = pods.find((x) => x.name === name);
    if (!p) throw new Error(`pod ${name} not started`);
    return p.id;
  };
  const invite = async (lead: number, pod: string, who: number) => api(tok(lead), { op: "invite", pod, member: await findPub(tok(lead), pod, nm(who)[0], nm(who)[1]) });
  // Harbor Five: the viewer leads, four seat holders join and share.
  const A = await start(V, "Harbor Five");
  for (const i of [1, 2, 3, 4, 60]) {
    await invite(V, A, i);
    await api(tok(i), { op: "join", pod: A, share: true });
  }
  await api(tok(V), { op: "share", pod: A, on: true });
  // Second Desk: another member leads, the viewer and one more join.
  const B = await start(7, "Second Desk");
  await invite(7, B, V);
  await invite(7, B, 5);
  await api(tok(V), { op: "join", pod: B, share: true });
  await api(tok(5), { op: "join", pod: B, share: true });
  // North Loop: invites the viewer, who hasn't answered.
  const C = await start(8, "North Loop");
  await invite(8, C, V);
  // Harbor Five's board and Talk.
  const pv = (await api(tok(V), `?pod=${A}`)).pod;
  const cos = (pv.opened as { id: string }[]).map((t) => t.id);
  if (cos.length < 2) throw new Error(`Harbor Five opened ${cos.length} companies for the viewer; the checks need 2`);
  await api(tok(2), { op: "card", pod: A, company: cos[0] });
  const pv2 = (await api(tok(2), `?pod=${A}`)).pod;
  const card = pv2.board.cards[0];
  if (card) await api(tok(2), { op: "move", pod: A, card: card.id, column: BOARD_COLUMNS[2].key });
  await api(tok(V), { op: "card", pod: A, company: cos[1] });
  await api(tok(V), { op: "plan", pod: A, company: cos[1] });
  await api(tok(1), { op: "talk", pod: A, text: "I know the finance lead at the second one. Happy to make the intro." });
  await api(tok(3), { op: "talk", pod: A, text: "Same here, I can share notes from my seat there." });
  // Second Desk is the most recently active pod.
  await new Promise((r) => setTimeout(r, 1100));
  await api(tok(5), { op: "talk", pod: B, text: "Welcome in. Two companies on our list need a finance lead." });
  return { A, B, C, plan: cos[1], V };
}

/* ---------- the browser ---------- */

/** The bar's measures on the screen as it stands. */
async function bar(pg: any, where: string, phone: boolean) {
  const r = await pg.evaluate(([phone, now]: [boolean, boolean]) => {
    const vis = (e: Element) => {
      const b = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      return b.width > 0 && b.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const SIZES = new Set(["12px", "14px", "16px", "20px", "28px", "40px"]);
    const scope = [...document.querySelectorAll(".pd-root, .pr-rail, .pr-pop, .pr-sheet, .pr-mbar")];
    const els = scope.flatMap((r) => [r, ...r.querySelectorAll("*")]).filter(vis);
    const sizes = [...new Set(els.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())).map((e) => getComputedStyle(e).fontSize))].filter((s) => !SIZES.has(s));
    const btns = els.filter((e) => e.matches(".pd-btn")).map((e) => ({ t: (e.textContent || "").trim().slice(0, 30), h: Math.round(e.getBoundingClientRect().height), r: getComputedStyle(e).borderTopLeftRadius })).filter((b) => ![36, 44, 48].includes(b.h) || b.r !== "12px");
    // The new look's own buttons: 44, or 36 on a row, corners of 11. A board card is one of seven across: its button is 32 with
    // corners of 9 on a computer, and 44 on a phone.
    if (now) btns.push(...els.filter((e) => e.matches(".bi-btn")).map((e) => ({ t: (e.textContent || "").trim().slice(0, 30), h: Math.round(e.getBoundingClientRect().height), r: getComputedStyle(e).borderTopLeftRadius, card: !!e.closest(".cx3-bc") })).filter((b) => (b.card ? b.h !== (phone ? 44 : 32) || b.r !== "9px" : ![36, 44].includes(b.h) || b.r !== "11px")));
    const small = phone
      ? els.filter((e) => e.matches("button, a[href], [role=menuitem]") && !e.closest(".m-mtop, .m-tabbar")).map((e) => ({ t: (e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 30), w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) })).filter((b) => b.h < 44 || b.w < 44)
      : [];
    const text = scope.map((r) => (r as HTMLElement).innerText).join("\n");
    const cards = [...document.querySelectorAll(".pd-root .pd-card")].filter(vis).map((c) => {
      const lines = [...c.querySelectorAll(":scope > p")].filter(vis).map((p) => (p.textContent || "").trim()).filter(Boolean);
      return { h: (c.querySelector("h2, h3")?.textContent || "").trim().slice(0, 40), lines };
    });
    if (now)
      cards.push(
        ...[...document.querySelectorAll(".pd-root .cx3-one, .pd-root .cx3-setup")].filter(vis).map((c) => ({
          h: (c.querySelector("h2")?.textContent || "").trim().slice(0, 40),
          lines: [...c.querySelectorAll(":scope > p, :scope > small")].filter(vis).map((p) => (p.textContent || "").trim()).filter(Boolean),
        })),
      );
    return { sizes, btns, small, dash: /—/.test(text), wide: document.documentElement.scrollWidth > window.innerWidth + 1, cards };
  }, [phone, NEW]);
  check(`${where}: the six type sizes`, !r.sizes.length, r.sizes);
  check(`${where}: buttons 36, 44 or 48 tall with corners of ${NEW ? "11 or " : ""}12`, !r.btns.length, r.btns);
  check(`${where}: tap targets of 44`, !r.small.length, r.small);
  check(`${where}: no em dash`, !r.dash);
  check(`${where}: no sideways scroll`, !r.wide);
  const long = r.cards.filter((c: { lines: string[] }) => c.lines.length > 1 || c.lines.some((l) => l.split(/\s+/).length > 12));
  check(`${where}: short cards`, !long.length, long);
}

async function shot(pg: any, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await pg.screenshot({ path: path.join(SHOTS, `podrail-real-${name}.png`) });
}

const settle = (pg: any, ms = 900) => pg.waitForLoadState("networkidle").catch(() => undefined).then(() => pg.waitForTimeout(ms));

/**
 * The network map's Plan button, the way a member uses it (the QA report of Dec 17, 2026: the button did nothing). A real
 * click, so the button has to be on screen or reachable by scrolling the page; a failure says so with Try again; the plan
 * opens for the company picked; a second open lands on the same plan and makes no second record.
 */
async function mapPlan(pg: any, seed: Seed, made: Awaited<ReturnType<typeof setup>>, q: (pg: any) => URLSearchParams) {
  const token = seed.members[made.V].token;
  const plansOf = async () => (await api(token, `?pod=${made.A}`)).pod.plans as { company: { id: string }; steps: unknown[] }[];
  const onPlan = (co: string) => pg.waitForFunction((c: string) => { const u = new URLSearchParams(location.search); return u.get("pv") === "plan" && u.get("co") === c; }, co, { timeout: 8000 }).then(() => true, () => false);
  await pg.goto(`${BASE}/?${qs({ k: "map", id: made.A })}`, { waitUntil: "networkidle" });
  await settle(pg);
  const pick = pg.locator(".pd-planpick select");
  const btn = pg.locator("[data-plan-open]");
  const cos: string[] = await pick.locator("option").evaluateAll((xs: HTMLOptionElement[]) => xs.map((x) => x.value).filter(Boolean));
  const before = await plansOf();
  const co = cos.find((c) => !before.some((p) => p.company.id === c)) ?? cos[0];
  check("map: companies to plan", !!co, cos);
  if (!co) return;
  // A failure: the button says so beside it, with Try again, and the map stays.
  await pg.route("**/api/pods", (r: any) => (r.request().method() === "POST" ? r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "That didn't go through. Try again." }) }) : r.continue()));
  await pick.selectOption(co);
  const clicked = await btn.click({ timeout: 5000 }).then(() => true, (e: Error) => e.message.split("\n")[0]);
  check("map: the Plan button is on screen and takes a click", clicked === true, clicked);
  await pg.locator(".pd-planpick .pd-failed").waitFor({ timeout: 5000 }).catch(() => undefined);
  check("map: a failed open says so, with Try again", (await pg.locator(".pd-planpick .pd-failed", { hasText: "The plan didn't open." }).count()) === 1 && (await pg.locator(".pd-planpick .pd-failed button", { hasText: "Try again" }).count()) === 1);
  check("map: a failed open stays on the map", q(pg).get("pv") === "map", pg.url());
  await pg.unroute("**/api/pods");
  // Try again opens it.
  await pg.locator(".pd-planpick .pd-failed button", { hasText: "Try again" }).click({ timeout: 5000 }).catch(() => undefined);
  check("map: Try again opens that company's plan", await onPlan(co), pg.url());
  await pg.locator(".pd-eyebrow", { hasText: "Account plan" }).waitFor({ timeout: 8000 }).catch(() => undefined);
  check("map: the plan is drawn", (await pg.locator(".pd-eyebrow", { hasText: "Account plan" }).count()) === 1);
  // Back to the map and Plan again: the same plan, no second record, nothing empty added.
  await pg.goBack();
  await settle(pg);
  await pick.selectOption(co, { timeout: 5000 }).catch(() => undefined);
  await btn.click({ timeout: 5000 }).catch(() => undefined);
  check("map: Plan opens that company's plan", await onPlan(co), pg.url());
  const after = await plansOf();
  check("map: one plan for the company after opening it twice", after.filter((p) => p.company.id === co).length === 1 && after.length === before.length + 1, { before: before.length, after: after.length });
}

async function browser(seed: Seed, made: Awaited<ReturnType<typeof setup>>) {
  const pw = await playwright();
  const br = await pw.chromium.launch();
  const ctxFor = async (i: number, phone: boolean) => {
    const ctx = await br.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await ctx.addInitScript("window.__name = (f) => f;");
    await ctx.addCookies([{ name: "rn_table", value: seed.members[i].token, url: BASE }]);
    const pg = await ctx.newPage();
    const errs: string[] = [];
    pg.on("pageerror", (e: Error) => errs.push(e.message));
    pg.on("console", (m: any) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
    return { ctx, pg, errs };
  };
  const q = (pg: any) => new URL(pg.url()).searchParams;
  const railed = (pg: any) => pg.evaluate(() => !!document.querySelector("aside.m-nav.u3-rail"));
  const rail = (pg: any) => pg.locator(".pr-rail");
  // The pod's own way around: the rail, or the tabs on its page. Its sections, the open one, the pods, and the way out.
  const ways = (pg: any) => pg.locator(NEW ? "nav.cx3-tabs" : ".pr-rail");
  const sec = (k: string) => (NEW ? `nav.cx3-tabs [data-sec="${k}"]` : k === "settings" ? ".pr-footbtn >> text=Pod settings" : `.pr-sec[data-sec="${k}"]`);
  const on = (pg: any) => pg.locator(NEW ? 'nav.cx3-tabs [aria-current="page"]' : ".pr-sec.on").getAttribute("data-sec", { timeout: 5000 }).catch(() => null);
  const pods = NEW ? ".cx3-podname button" : ".pr-switch";
  /** The pod's sentence: a headline of its own, or the line under its name. */
  const says = async (pg: any) => (NEW ? `${await pg.locator("h1").first().innerText()} | ${await pg.locator(".cx3-hd p").first().innerText()}` : ((await pg.locator("h1").first().innerText()) as string));
  /** A choice over the board. The new look counts beside it. */
  const pick = (w: string) => (NEW ? new RegExp(`^${w} [\\d,]+$`) : new RegExp(`^${w}$`));

  // No pods: the list, to start one or accept an invite.
  {
    const { ctx, pg } = await ctxFor(63, false);
    await pg.goto(`${BASE}/?p=pods`, { waitUntil: "networkidle" });
    await settle(pg);
    check("no pods: Pods lands on the list", (await pg.locator("h1").first().innerText()).includes("Your pods"), await pg.locator("h1").first().innerText());
    check("no pods: no pod rail", !(await rail(pg).count()) && !(await ways(pg).count()));
    check("no pods: the sidebar stays full", !(await railed(pg)));
    await ctx.close();
  }

  // Overview never counts the member's own companies: a seat holder's own companies are in the pod's list, never in opened.
  {
    const pod = (await api(seed.members[2].token, `?pod=${made.A}`)).pod;
    const me = pod.members.find((m: { me: boolean }) => m.me).id;
    const own = (pod.targets as { id: string; ties: { mate: string }[] }[]).filter((t) => t.ties.some((y) => y.mate === me)).map((t) => t.id);
    check("a member with a seat has companies of their own in the pod's list", own.length > 0);
    check("opened: none of the member's own companies", !(pod.opened as { id: string }[]).some((t) => own.includes(t.id)), own);
    check("opened: every one opened by another member", (pod.opened as { ties: { mate: string }[] }[]).every((t) => t.ties.some((y) => y.mate !== me)));
  }

  // One pod: straight into it.
  {
    const { ctx, pg } = await ctxFor(60, false);
    await pg.goto(`${BASE}/?p=pods`, { waitUntil: "networkidle" });
    await settle(pg);
    check("one pod: Pods opens it", q(pg).get("pod") === made.A, pg.url());
    check("the look asked for is the one drawn", ((await pg.locator(".cx3").count()) > 0) === NEW);
    check("one pod: on Overview", (await on(pg)) === "overview", await on(pg));
    const pod = (await api(seed.members[60].token, `?pod=${made.A}`)).pod;
    const h = NEW ? (await says(pg)).match(/Your pod opened ([\d,]+) compan/)?.[1].replace(/,/g, "") ?? null : await pg.locator("h1[data-opened]").getAttribute("data-opened").catch(() => null);
    check("the headline counts what the pod adds", h !== null && pod.map.adds > 0 && Number(h) === pod.map.adds, { h, adds: pod.map.adds });
    await ctx.close();
  }

  // Several pods, desktop.
  {
    const { ctx, pg, errs } = await ctxFor(made.V, false);
    await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await settle(pg);
    check("outside a pod the sidebar is full", !(await railed(pg)));
    await pg.goto(`${BASE}/?p=pods`, { waitUntil: "networkidle" });
    await settle(pg);
    check("several pods: the most recently active opens", q(pg).get("pod") === made.B, pg.url());
    if (NEW) {
      check("inside a pod the menu stays whole, with no second one beside it", !(await railed(pg)) && !(await rail(pg).count()));
      check("the pod has its tabs on the page", (await ways(pg).count()) === 1 && (await pg.locator(sec("overview")).isVisible()));
    } else {
      check("inside a pod the sidebar folds", await railed(pg));
      check("the pod rail opens", (await rail(pg).count()) === 1);
    }
    // The switcher.
    await pg.click(pods);
    await pg.waitForSelector(".pr-pop");
    const pop = await pg.locator(".pr-pop").innerText();
    check("switcher: every pod", pop.includes("Harbor Five") && pop.includes("Second Desk"), pop);
    check("switcher: the invite with Join", pop.includes("Invite to North Loop") && (await pg.locator(".pr-invite .pd-btn", { hasText: "Join" }).count()) === 1, pop);
    check("switcher: All pods and Create another pod", pop.includes("All pods") && pop.includes("Create another pod"));
    check("switcher: unread dot on Harbor Five", (await pg.locator(`.pr-podrow[data-pod="${made.A}"] .pr-unread`).count()) === 1);
    await settle(pg, 200);
    await shot(pg, "desktop-switcher");
    await bar(pg, "desktop switcher", false);
    await pg.click(`.pr-podrow[data-pod="${made.A}"]`);
    await settle(pg);
    check("switcher: moves to the pod", q(pg).get("pod") === made.A, pg.url());
    if (NEW) {
      const tabs = await pg.locator("nav.cx3-tabs [data-sec]").evaluateAll((xs: HTMLElement[]) => xs.map((x) => x.innerText.split(/\s*\n|\s+\d/)[0].trim()));
      check("tabs: Overview, Companies, Board, Messages, Members, Settings", tabs.join() === "Overview,Companies,Board,Messages,Members,Settings", tabs);
      check("tabs: Members counts them", new RegExp(`Members\\s*${(await api(seed.members[made.V].token, `?pod=${made.A}`)).pod.size}$`).test(await pg.locator(sec("members")).innerText()), await pg.locator(sec("members")).innerText());
      check("the head: Invite a fractional", (await pg.locator(".cx3-hd button", { hasText: "Invite a fractional" }).count()) === 1);
      check("what the pod sees is said once", (await pg.getByText("Only your pod sees this").count()) <= 1);
    } else {
      const railText = await rail(pg).innerText();
      for (const w of ["Overview", "Companies", "Board", "Talk", "Members", "Invite a fractional", "Pod settings", "Back to Merlin"]) check(`rail: ${w}`, railText.toLowerCase().includes(w.toLowerCase()));
    }
    check("Talk shows its unread", (await pg.locator(NEW ? `${sec("talk")} .cx3-tag` : `${sec("talk")} .pr-dotn`).count()) === 1);
    check("Companies shows what is new", (await pg.locator(NEW ? `${sec("companies")} .cx3-tag` : `${sec("companies")} .pr-new`).count()) === 1);
    check("Overview: the headline", (NEW ? /^Harbor Five\b[\s\S]*\| Your pod opened \d+ compan/ : /Harbor Five opened \d+ compan/).test(await says(pg)), await says(pg));
    check("Overview: Needs you", (await pg.locator('[data-card="needs"]').count()) === 1);
    check("Overview: What changed", (await pg.getByText("What changed").count()) > 0);
    check("Overview: no multipliers", !/\d\s*[x×]\b/.test(await pg.locator(".pd-root").innerText()));
    check("no section tabs under the cards", !(await pg.locator(".pd-tabs").count()) && (!NEW || (await pg.locator("nav.cx3-tabs ~ * nav, nav.cx3-tabs ~ nav").count()) === 0));
    await shot(pg, "desktop-overview");
    await bar(pg, "desktop overview", false);
    // Sections, and Back.
    await pg.click(sec("companies"));
    await settle(pg);
    check("Companies: its address", q(pg).get("pv") === "companies", pg.url());
    await settle(pg, 800);
    await pg.click(sec("board"));
    await settle(pg);
    check("Board: no opportunity cards above it", !(await pg.locator(".pd-opps, .pd-top, [data-opps]").count()));
    check("Board: its heading", NEW ? (await on(pg)) === "board" && /^Harbor Five/.test(await pg.locator("h1").first().innerText()) && (await pg.locator('section[aria-label="Board"]').count()) === 1 : (await pg.locator("h1").first().innerText()) === "Board");
    await bar(pg, "desktop board", false);
    await pg.click(sec("talk"));
    await settle(pg);
    check("Talk: its heading", NEW ? (await on(pg)) === "talk" && (await pg.locator('.cx3-talk [role="log"]').count()) === 1 : (await pg.locator("h1").first().innerText()) === "Talk");
    check("Talk: no opportunity cards above it", !(await pg.locator(".pd-opps, .pd-top, [data-opps]").count()));
    const T = NEW
      ? { send: ".cx3-talk button[type=submit]", box: ".cx3-talk textarea", msg: ".ms2-b", mine: ".ms2-grp.me .ms2-m", del: ".cx3-del", ask: ".cx3-sure" }
      : { send: ".pd-compose button[type=submit]", box: ".pd-compose textarea", msg: ".pd-msg", mine: ".pd-thread li.mine", del: ".pd-del", ask: ".pd-del-ask" };
    check("Talk: the button just says Send", (await pg.locator(T.send).innerText()) === "Send", await pg.locator(T.send).innerText());
    await pg.fill(T.box, "Rapid test");
    for (let i = 0; i < 6; i++) await pg.locator(T.send).click({ force: true, timeout: 500 }).catch(() => {});
    await settle(pg, 1200);
    check("Talk: six quick taps post one message", (await pg.locator(T.msg, { hasText: "Rapid test" }).count()) === 1, await pg.locator(T.msg, { hasText: "Rapid test" }).count());
    check("Talk: the box is empty after a send", (await pg.inputValue(T.box)) === "");
    await pg.locator(T.mine, { hasText: "Rapid test" }).locator(T.del).click();
    check("Talk: Delete asks first", (await pg.locator(T.ask).innerText()).startsWith("Delete this message?"));
    await pg.locator(`${T.ask} button`, { hasText: "No" }).click();
    check("Talk: No keeps it", (await pg.locator(T.msg, { hasText: "Rapid test" }).count()) === 1);
    await pg.locator(T.mine, { hasText: "Rapid test" }).locator(T.del).click();
    await pg.locator(`${T.ask} button`, { hasText: "Yes" }).click();
    await settle(pg, 800);
    check("Talk: Yes deletes it", (await pg.locator(T.msg, { hasText: "Rapid test" }).count()) === 0);
    await pg.goBack();
    await settle(pg);
    check("Back: to Board", q(pg).get("pv") === "board" && (await on(pg)) === "board", pg.url());
    await pg.goBack();
    await settle(pg);
    check("Back again: to Companies", q(pg).get("pv") === "companies", pg.url());
    await pg.goForward();
    await settle(pg);
    // The Board's filter, then Back to Merlin and the Pods item.
    await pg.locator("button", { hasText: pick("Mine") }).first().click();
    await settle(pg);
    check("Board filter: Mine", (await pg.locator('button[aria-pressed="true"]', { hasText: pick("Mine") }).count()) === 1);
    // Out of the pod: Back to Merlin on the rail, or any page in the menu, which never left.
    await pg.click(NEW ? '.m-nav [data-nav="today"]' : ".pr-footbtn >> text=Back to Merlin");
    await settle(pg);
    check("Out of the pod: its way around closes", !(await ways(pg).count()) && !(await rail(pg).count()));
    check("Out of the pod: the sidebar is whole", !(await railed(pg)));
    // Pods is a tab of Community (owner, Dec 22, 2026).
    await pg.click('.m-nav [data-nav="community"]');
    // In the new look the menu names Community's pages under it, and the row over the page is only for a screen without the menu.
    if (NEW) await pg.locator('.m-nav [data-line="pods"]').waitFor({ timeout: 8000 }).catch(() => undefined), await settle(pg);
    if (NEW) check("Community's pages are named once, in the menu", (await pg.locator('.m-nav [data-line="pods"]').isVisible()) && !(await pg.locator('[data-view="pods"]').isVisible().catch(() => false)));
    await pg.click(NEW ? '.m-nav [data-line="pods"]' : '[data-view="pods"]');
    await settle(pg);
    check("Pods again: the same pod", q(pg).get("pod") === made.A, pg.url());
    check("Pods again: on its Overview, what is new first", !q(pg).get("pv") && (await on(pg)) === "overview", pg.url());
    await pg.click(sec("board"));
    await settle(pg);
    check("Pods again: the Board keeps its filter", (await pg.locator('button[aria-pressed="true"]', { hasText: pick("Mine") }).count()) === 1);
    await pg.locator("button", { hasText: pick("All") }).first().click();
    await settle(pg, 400);
    // Settings, from the rail or its tab.
    await pg.click(sec("settings"));
    await settle(pg);
    const set = await pg.locator(".pd-root").innerText();
    check("settings: invite, link and activity for the leader", set.includes("Invite, link and activity"), set.slice(0, 300));
    await bar(pg, "desktop settings", false);
    // A direct link to an account plan.
    await pg.goto(`${BASE}/?${qs({ k: "plan", id: made.A, co: made.plan })}`, { waitUntil: "networkidle" });
    await settle(pg);
    check("a plan link opens the plan", q(pg).get("pv") === "plan" && q(pg).get("co") === made.plan, pg.url());
    // The rail stays beside a plan; with the menu whole instead, the plan has its own way back into the pod.
    if (NEW) check("a plan link keeps the menu, and has a way back to the pod", !(await railed(pg)) && (await pg.locator(".pd-back").first().isVisible()));
    else check("a plan link keeps the rail", (await rail(pg).count()) === 1);
    await mapPlan(pg, seed, made, q);
    check("desktop: no page errors", !errs.length, errs.slice(0, 3));
    await ctx.close();
  }

  // Phones.
  {
    const { ctx, pg, errs } = await ctxFor(made.V, true);
    await pg.goto(`${BASE}/?p=pods&pod=${made.A}`, { waitUntil: "networkidle" });
    await settle(pg);
    const tabs = await pg.locator(".m-tabbar [data-nav]").evaluateAll((xs: Element[]) => xs.map((x) => x.getAttribute("data-nav")));
    check("phone bar: the five places", tabs.join() === "today,radar,companies,pipeline,more", tabs);
    check("phone bar: Paths moved out", !tabs.includes("warm"), tabs);
    if (NEW) {
      const at = () => pg.evaluate(() => { const b = document.querySelector('nav.cx3-tabs [aria-current="page"]')?.getBoundingClientRect(); return b ? { in: b.left >= 0 && b.right <= innerWidth + 1, h: Math.round(b.height) } : null; });
      check("phone: the pod's tabs, on Overview", (await ways(pg).isVisible()) && (await on(pg)) === "overview");
      check("phone: no second bar, no rail", !(await pg.locator(".pr-mbar, .pr-rail").count()));
      await shot(pg, "phone-overview");
      await bar(pg, "phone overview", true);
      for (const k of ["companies", "board", "talk", "members", "settings"]) {
        await pg.locator(sec(k)).click();
        await settle(pg);
        const a = await at();
        check(`phone: ${k} opens, its tab in view and 44 tall`, (await on(pg)) === k && !!a?.in && a.h >= 44, { url: pg.url(), a });
        await bar(pg, `phone ${k}`, true);
        await shot(pg, `phone-${k}`);
      }
      await pg.click(pods);
      await pg.waitForSelector(".pr-pop");
      await settle(pg, 400);
      const box = await pg.locator(".pr-pop").boundingBox();
      check("phone: the pods open inside the screen", !!box && box.x >= 0 && box.x + box.width <= 391, box);
      await bar(pg, "phone switcher", true);
      await shot(pg, "phone-switcher");
      await pg.click(`.pr-podrow[data-pod="${made.B}"]`);
      await settle(pg);
      check("phone: the switcher moves to the pod and closes", q(pg).get("pod") === made.B && !(await pg.locator(".pr-pop").count()), pg.url());
    } else {
      check("phone: the pod bar", (await pg.locator(".pr-mbar").isVisible()) && (await pg.locator(".pr-mbar .pr-lime").innerText()) === "Overview");
      check("phone: no desktop rail", !(await pg.locator(".pr-rail").isVisible().catch(() => false)));
      await shot(pg, "phone-overview");
      await bar(pg, "phone overview", true);
      await pg.click(".pr-mbar-btn");
      await pg.waitForSelector(".pr-sheet");
      await settle(pg, 400);
      const sheet = await pg.locator(".pr-sheet").innerText();
      for (const w of ["Overview", "Companies", "Board", "Talk", "Invite", "Pod settings"]) check(`sheet: ${w}`, sheet.includes(w), sheet);
      await shot(pg, "phone-sheet");
      await bar(pg, "phone sheet", true);
      await pg.click('.pr-sheet .pr-sec[data-sec="talk"]');
      await settle(pg);
      check("sheet: goes to Talk", q(pg).get("pv") === "talk" && (await pg.locator(".pr-mbar .pr-lime").innerText()) === "Talk", pg.url());
      check("sheet: closes", !(await pg.locator(".pr-sheet").count()));
      await bar(pg, "phone talk", true);
    }
    // More holds Paths, and Pods.
    await pg.click('.m-tabbar [data-nav="more"], .m-tabbar button:has-text("More")');
    await settle(pg, 500);
    check("More: Pods", (await pg.locator('.u3-more [data-nav="pods"]').count()) === 1);
    check("More: Paths", (await pg.locator('.u3-more a[href*="p=warm"]').count()) > 0, await pg.locator(".u3-more").innerText().catch(() => "no More"));
    check("phone: no page errors", !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  await br.close();
}

async function main() {
  pure();
  if (!BASE || !SEED_FILE) {
    console.log("SKIP browser: set BASE and SEED_FILE (the journey's made-up seed)");
  } else {
    const seed = JSON.parse(readFileSync(SEED_FILE, "utf8")) as Seed;
    if (!seed.members.every((x) => /@example\.com$/.test(x.email))) throw new Error("refusing to run: the seed is not the made-up one");
    const made = await setup(seed);
    await browser(seed, made);
  }
  console.log(`pods-ui: ${passes} passed, ${fails} failed`);
  if (fails) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
