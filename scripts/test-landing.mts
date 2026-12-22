/**
 * The first screen after an email's button keeps the email's promise (RN_LANDING, lib/landing.ts), on made-up data:
 *
 *   in process   the claim page's fact counted again (hiring, held seats, looked), what it says once a count falls, that a
 *                key only opens its own link's fact, that a link names nobody and no company its page keeps locked, who an
 *                invite is from, the connection both ways and who it leaves out, and that all of it is off by default
 *   in a browser at 390 and 1280: an invite, the three claim emails and a referred lead, from the link to the first screen
 *
 *   npx tsx scripts/test-landing.mts                                      in process
 *   npm run build && LANDING_PORT=7391 npx tsx scripts/test-landing.mts   both
 *   LANDING_SHOTS=<dir>   a picture of each step       LANDING_OFF=1   the same links with the switch off, pictures only
 *   LANDING_W=390         that width                   LANDING_ONLY=invite,lead
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { ID, PEERS, WORLD_UNSET, worldEnv, writeWorld } from "./homeLoopWorld.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.LANDING_PORT ?? 0);
const SHOTS = process.env.LANDING_SHOTS ?? "";
const OFF = process.env.LANDING_OFF === "1";
const list = (v: string | undefined) => (v ?? "").split(",").filter(Boolean);
const WIDTHS = list(process.env.LANDING_W).map(Number);
const ONLY = list(process.env.LANDING_ONLY);
const DAY = 86_400_000;
const T0 = Date.now();
const iso = (days: number) => new Date(T0 + days * DAY).toISOString();
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};

const dir = mkdtempSync(path.join(tmpdir(), "rn-landing-"));
const SEED_KEY = Buffer.alloc(32, 7).toString("base64");
for (const k of WORLD_UNSET) delete process.env[k];
Object.assign(process.env, worldEnv(dir), { RN_INTEL_SEED_KEY: SEED_KEY, RN_LANDING: "1" });

const { emptyGrow } = await import("../lib/growCore");
const { mailKeyOf } = await import("../lib/claimPilot");
const { claimToken } = await import("../lib/claimToken");
const { inviteCode } = await import("../lib/table");

const DANA = "mem_loop_dana";
const INV = "ivmadeuptaylor01";
const LEAD = "leadkeymadeup0000000001";
/** The seats the claim emails went to: [id, company, function, role, name, the fact the email led with, its key]. */
const SEATS = {
  demand: ["e_lnhiring01", "c_lphalcyon", "Sales", "Fractional VP Sales", "Taylor Reedmade", "demand", "cmkeydemand00001"],
  peers: ["e_lnpeers001", "c_lpcedarrow", "Customer Success", "Fractional CCO", "Jules Marchmade", "peers", "cmkeypeers000001"],
  looked: ["e_lnlooked01", "c_lpashgrove", "Finance", "Fractional CFO", "Kit Solmade", "looked", "cmkeylooked00001"],
  // The email said companies were hiring this function; none is now.
  gone: ["e_lngone0001", "c_lppinecrest", "Finance", "Fractional CFO", "Wren Aldermade", "demand", "cmkeygone0000001"],
  // The company has an open role, so the page never names it to a visitor.
  shut: ["e_lnshut0001", "c_lpnorthwind", "Marketing", "Fractional CMO", "Remy Oakmade", "looked", "cmkeyshut0000001"],
} as const;
type Seat = keyof typeof SEATS;
const claimPath = (k: Seat) => `/claim/${claimToken(SEATS[k][0])}?cm=${SEATS[k][6]}`;

function world(d: string, change?: (seed: any, st: any) => void) {
  writeWorld(d, T0);
  const [sf, f] = [path.join(d, "intel-seed.json"), path.join(d, "intel.json")];
  const seed = JSON.parse(readFileSync(sf, "utf8"));
  const st = JSON.parse(readFileSync(f, "utf8"));
  for (const [id, companyId, fn, role, operator] of Object.values(SEATS)) seed.engagements.push({ id, companyId, holderKey: `p_${id}`, holderFrom: "public profile", fields: { source: "Seat scan", role, function: fn, type: "Fractional", status: "Active", start: "2025-02", operator } });
  st.claimPilot = { sends: Object.fromEntries(Object.values(SEATS).map(([seat, , , , , hook, key]) => [key, { to: `h_${key}`, seat, hook, at: iso(-1), sent: iso(-1) }])), stopped: [] };
  const lookers = [...PEERS.slice(0, 5).map((x) => x.id), DANA];
  st.lockedViews = ["c_lpashgrove", "c_lpnorthwind"].flatMap((companyId) => lookers.map((memberId, i) => ({ memberId, companyId, day: iso(-i - 1).slice(0, 10) })));
  const email = "taylor.new@example.com";
  st.grow = { ...emptyGrow(), ...st.grow, invites: [{ id: INV, by: DANA, to: mailKeyOf(email), email, name: "Taylor", src: "one", at: iso(-1), sent: iso(-1), path: `/?ref=${inviteCode(DANA)}` }] };
  st.peers.links = [{ id: "ll_madeup", key: LEAD, by: DANA, companyId: "c_lpfernhill", name: "Lee Novemade", email: "lee.new@example.com", why: "They need a sales lead this quarter.", way: "know", at: iso(-1), exp: iso(6), sent: iso(-1) }];
  change?.(seed, st);
  writeFileSync(sf, JSON.stringify(seed));
  writeFileSync(f, JSON.stringify(st));
}

/* ---------- in process ---------- */

async function rules() {
  world(dir);
  const { claimPromise } = await import("../lib/claimPilot");
  const { claimPage, joinMember, tableInternals: T, loadSeed, loadState } = (await import("../lib/table")) as any;
  const { inviteFace, openInvite } = await import("../lib/grow");
  const { linksOf } = await import("../lib/paths/links");
  const { claimWords, promiseWords } = await import("../lib/claimMail");
  const read = async (k: Seat) => {
    const page = await claimPage(claimToken(SEATS[k][0]), null);
    return { page, p: await claimPromise(claimToken(SEATS[k][0]), SEATS[k][6], page.seat?.company ?? null) };
  };

  check("the page's line is the email's, word for word, for each fact", promiseWords("demand", 5, { company: "Acme", fn: "sales" }).line === claimWords("Acme", { k: "demand", n: 5, fn: "sales" }).line && (["peers", "looked"] as const).every((k) => promiseWords(k, 6, { company: "Acme", fn: null }).line === claimWords("Acme", { k, n: 6 }).line));

  const d = await read("demand");
  check("hiring: counted now", d.p?.k === "demand" && d.p.line === "5 companies are hiring a fractional sales leader now.", d.p);
  check("hiring: leads to Hiring now, that function", !!d.p && /v=hiring/.test(d.p.go) && decodeURIComponent(d.p.go).includes("fn:Sales"), d.p?.go);
  const p = await read("peers");
  check("held seats: counted now, and leads to that company", p.p?.k === "peers" && p.p.line === "2 fractionals who held seats there are on Merlin." && /^\/\?c=/.test(p.p.go) && !p.p.go.includes("c_lpcedarrow"), p.p);
  const l = await read("looked");
  check("looked: counted now, and leads to the seat", l.p?.k === "looked" && l.p.line === "6 fractionals looked at Ashgrove Works in the last 30 days." && /p=seats/.test(l.p.go), l.p);
  const g = await read("gone");
  check("nobody hiring that function now: no number, the seat itself", g.p?.k === "control" && g.p.line === "Make sure it's right." && /p=seats/.test(g.p.go), g.p);
  check("under the email's minimum: the smaller true number, right in the singular", promiseWords("demand", 2, { company: "Acme", fn: "sales" }).line === "2 companies are hiring a fractional sales leader now." && promiseWords("demand", 1, { company: "Acme", fn: "sales" }).line === "1 company is hiring a fractional sales leader now.");
  check("one fellow holder, or four lookers: never said", promiseWords("peers", 1, { company: "Acme", fn: null }).k === "control" && promiseWords("looked", 4, { company: "Acme", fn: null }).k === "control");

  const s = await read("shut");
  check("a company with an open role: counted, never named to whoever holds the link", s.page.seat.company === null && s.p?.k === "looked" && !JSON.stringify([s.page, s.p]).includes("Northwind"), s);
  const all = JSON.stringify([d, p, l, g, s]);
  check("a forwarded claim link names nobody", !new RegExp([...Object.values(SEATS).map((x) => x[4]), "Dana", ...PEERS.map((x) => x.name)].join("|")).test(all), all);
  check("another email's key opens nothing", (await claimPromise(claimToken(SEATS.demand[0]), SEATS.peers[6], null)) === null);
  check("a made-up key opens nothing", (await claimPromise(claimToken(SEATS.demand[0]), "cmkeynotonfile01", null)) === null);
  check("no em dash on any of it", !/[—–]/.test(JSON.stringify([d.p, p.p, l.p, g.p, s.p])));

  const face = await inviteFace(INV);
  check("an invite: the email's headline, name and title, and nothing else", !!face && face.head === "Dana wants to be able to send you work" && face.name === "Dana Whitmade" && Object.keys(face).sort().join() === "head,name,title", face);
  const to = ((await openInvite(INV)) as any)?.to as string;
  check("its link carries the invite's id", to.includes(`iv=${INV}`) && to.includes("ref="), to);
  check("no invite by that id: nothing", (await inviteFace("ivnotonfile")) === null);

  // The invited person joins with the address it went to; someone it was forwarded to joins with another.
  const taylor = await joinMember("Taylor Newmade", "taylor.new@example.com", inviteCode(DANA), "10.0.0.1");
  const other = await joinMember("Sasha Elsemade", "sasha.else@example.com", inviteCode(DANA), "10.0.0.2");
  const links = async (id: string) => {
    const [seed, st] = await Promise.all([loadSeed(), loadState()]);
    return linksOf(seed, st, T.memberIndex(seed, st).byId.get(id));
  };
  const has = (x: any, id: string) => (x instanceof Map ? x.has(id) : JSON.stringify(x).includes(id));
  check("joined at the invited address: connected both ways", has(await links(taylor.id), DANA) && has(await links(DANA), taylor.id));
  check("joined from a forwarded invite: not connected to Dana's network", !has(await links(other.id), DANA));

  process.env.RN_LANDING = "";
  // Links are worked out once per state: another join makes a new one.
  await joinMember("Pat Lastmade", "pat.last@example.com", null, "10.0.0.3");
  const offTo = ((await openInvite(INV)) as any)?.to as string;
  check("off: no fact on the claim page and no invite face", (await read("demand")).p === null && (await inviteFace(INV)) === null);
  check("off: the link as it was", !offTo.includes("iv="), offTo);
  check("off: the connection as it was, Dana's side only", !has(await links(taylor.id), DANA) && has(await links(DANA), taylor.id));
  process.env.RN_LANDING = "1";
}

/* ---------- in a browser ---------- */

async function walk(br: any, w: number) {
  const ph = w < 600;
  const BASE = `http://localhost:${PORT}`;
  const d = mkdtempSync(path.join(tmpdir(), "rn-landing-web-"));
  world(d);
  const env = { ...process.env, ...worldEnv(d, BASE), RN_LANDING: OFF ? "" : "1", TZ: "UTC" } as NodeJS.ProcessEnv;
  let log = "";
  const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env });
  server.stdout?.on("data", (x) => (log += x));
  server.stderr?.on("data", (x) => (log += x));
  const errors: string[] = [];
  const T = (s: string) => `${w}: ${s}`;
  const visit = async (u: string) => {
    const ctx = await br.newContext({ viewport: { width: w, height: ph ? 844 : 900 }, timezoneId: "UTC", ...(ph ? { isMobile: true, hasTouch: true } : {}) });
    await ctx.route((x: URL) => !x.href.startsWith(BASE) && !/^(data|blob):/.test(x.href), (r: any) => r.abort());
    await ctx.addInitScript("globalThis.__name = (f) => f;");
    const p = await ctx.newPage();
    p.setDefaultTimeout(20_000);
    p.on("pageerror", (e: Error) => errors.push(`${u}: ${e.message}`));
    p.on("response", (r: any) => r.status() >= 500 && errors.push(`${r.status()} ${r.url()}`));
    await p.goto(BASE + u, { waitUntil: "domcontentloaded", timeout: 60_000 });
    return p;
  };
  const shot = async (p: any, name: string) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await p.waitForTimeout(1500);
    await p.screenshot({ path: path.join(SHOTS, `${name}-${OFF ? "before" : "after"}-${w}.png`) });
  };
  const text = (p: any, sel = "body") => p.evaluate((x: string) => (document.querySelector<HTMLElement>(x)?.innerText ?? "").replace(/\s+/g, " ").trim(), sel) as Promise<string>;
  const sees = (p: any, re: RegExp, ms = 20_000) => p.waitForFunction(([x, fl]: string[]) => new RegExp(x, fl).test(document.body.innerText.replace(/\s+/g, " ")), [re.source, re.flags], { timeout: ms }).then(() => true, () => false) as Promise<boolean>;
  const want = (name: string, ok: boolean, detail?: unknown) => (OFF ? undefined : check(T(name), ok, detail));
  /** Set-up, to its end (as scripts/test-joined.mts walks it). */
  const setUp = async (p: any) => {
    await p.getByRole("button", { name: /Add your best fractional clients/ }).click();
    await p.locator("button:visible", { hasText: /^Sales$/ }).first().click();
    await p.locator("input:visible").first().click();
    await p.keyboard.type("Halc", { delay: 50 });
    await p.getByText("Halcyon Freight").first().click();
    await p.locator("button:visible", { hasText: /^United States$/ }).first().click();
    await p.getByRole("button", { name: /Show me my matches/ }).click();
    await p.getByRole("button", { name: /Looks right/ }).first().click();
    await p.getByRole("button", { name: /Get them by email/ }).click();
    // The last screen, when set-up has one more.
    await p.waitForTimeout(2500);
    const more = p.getByRole("button", { name: /^(Not now|Open Merlin|Finish|Done|Go to Home|Show me)/ });
    if (await more.count()) await more.first().click().catch(() => null);
  };
  const join = async (p: any, name: string) => {
    const f = p.locator(".mk-hero");
    await f.locator('button[type="submit"]').click();
    await f.locator('input[autocomplete="name"]').fill(name);
    await f.locator('button[type="submit"]').click();
  };
  const claim = async (p: any, email: string, name: string) => {
    await p.getByRole("button", { name: /Claim it, join free/ }).click();
    await p.locator('input[type="email"]').fill(email);
    await p.locator('input[autocomplete="name"]').fill(name);
    await p.getByRole("button", { name: /Join and claim it/ }).click();
    await p.locator(".cl-done").waitFor();
  };
  const on = (k: string) => !ONLY.length || ONLY.includes(k);

  try {
    let up = false;
    for (let k = 0; k < 240 && !up; k++) {
      up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    if (!up) return check(T("the server starts"), false, log.slice(-800));

    if (on("invite")) {
      const p = await visit(`/i/${INV}`);
      await p.locator(".mk-hero h1").waitFor();
      await p.waitForTimeout(1200);
      const hero = await text(p, ".mk-hero-copy");
      want("invite: the join page opens on Dana and the email's headline", /^DW Dana Whitmade.*Dana wants to be able to send you work/.test(hero), hero);
      want("invite: no credits before the promise", !/credits/i.test(hero.split("send you work")[0]) && !/Add one fact/.test(hero), hero);
      await shot(p, "invite-1-join");
      await join(p, "Taylor Newmade");
      await p.getByRole("button", { name: /Add your best fractional clients/ }).waitFor();
      await shot(p, "invite-2-setup");
      await setUp(p);
      if (!OFF) await p.waitForURL(/p=peers|who=/, { timeout: 20_000 }).catch(() => null);
      want("invite: after set-up, Dana's card, connected, with what Dana's companies open", await sees(p, /Dana Whitmade/), (await text(p)).slice(0, 800));
      await p.waitForTimeout(2000);
      await shot(p, "invite-3-first");
      if (!OFF) console.log(`      ${(await text(p)).slice(0, 500)}`);
    }
    for (const k of ["demand", "peers", "looked", "gone"] as const) {
      if (!on(k)) continue;
      const p = await visit(claimPath(k));
      await p.locator(".cl-h").waitFor();
      const card = await text(p, ".cl-card");
      const line = { demand: "5 companies are hiring a fractional sales leader now.", peers: "2 fractionals who held seats there are on Merlin.", looked: "6 fractionals looked at Ashgrove Works in the last 30 days.", gone: "Make sure it's right." }[k];
      want(`${k}: the claim page asks about the seat first, then says the email's line`, /^Is this your seat\?/.test(card) && card.includes(line), card);
      await shot(p, `claim-${k}-1-page`);
      await claim(p, `${k}.new@example.com`, SEATS[k][4]);
      const after = await text(p, ".cl-card");
      want(`${k}: claimed, the page says the same, never counting the member who claimed`, k === "gone" ? /Open your seat/.test(after) : after.includes(line), after);
      await shot(p, `claim-${k}-2-claimed`);
      await p.locator(".cl-card a.btn").click();
      const there = { demand: /p?v=hiring/, peers: /c=/, looked: /p=seats/, gone: /p=seats/ }[k];
      await p.waitForURL((u: URL) => u.pathname === "/", { timeout: 20_000 }).catch(() => null);
      await p.waitForTimeout(4000);
      const body = await text(p);
      const at = p.url() as string;
      want(`${k}: lands where it leads, not on set-up`, there.test(at) && !/Add your best fractional clients/.test(body), { at, body: body.slice(0, 600) });
      if (k === "demand") want("demand: the roles listed are that function's", /5 open roles/.test(body) && /Function: Sales|Sales 5/.test(body), body.slice(0, 900));
      if (k === "peers") want("peers: the fractionals there show", /Theo Grantmade|Dana Whitmade/.test(body), body.slice(0, 1500));
      if (k === "looked") want("looked: opens on the claimed seat", await p.evaluate(() => [...document.querySelectorAll<HTMLElement>("main *")].some((e) => !e.children.length && e.innerText === "Ashgrove Works" && e.getBoundingClientRect().top > 0 && e.getBoundingClientRect().top < innerHeight * 0.75)), body.slice(0, 900));
      await shot(p, `claim-${k}-3-first`);
    }
    if (on("lead")) {
      const p = await visit(`/l/${LEAD}`);
      await p.locator("[data-accept]").waitFor();
      await shot(p, "lead-1-page");
      await p.locator("[data-accept]").click();
      await p.locator(".mk-hero h1").waitFor();
      await p.waitForTimeout(1200);
      await shot(p, "lead-2-join");
      await join(p, "Lee Novemade");
      await setUp(p);
      if (!OFF) await p.waitForURL(/[?&]c=/, { timeout: 20_000 }).catch(() => null);
      await p.waitForTimeout(4000);
      const body = await text(p);
      want("lead: after set-up, the lead's company comes first", /[?&]c=/.test(p.url()) && /Fernhill Data/.test(body) && /Dana/.test(body), { at: p.url(), body: body.slice(0, 900) });
      await shot(p, "lead-3-first");
    }
    if (!OFF) check(T("no page error and no failed answer"), !errors.length, errors);
  } catch (e) {
    check(T("the walk finishes"), false, `${String((e as Error).stack ?? e).slice(0, 700)} ${log.slice(-300)}`);
  } finally {
    server.kill();
    rmSync(d, { recursive: true, force: true });
  }
}

try {
  if (!OFF) await rules();
  if (PORT && existsSync(path.join(ROOT, ".next/BUILD_ID"))) {
    const { execSync } = await import("node:child_process");
    const pw = createRequire(import.meta.url)(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
    const br = await pw.chromium.launch();
    try {
      for (const w of [390, 1280]) if (!WIDTHS.length || WIDTHS.includes(w)) await walk(br, w);
    } finally {
      await br.close();
    }
  } else console.log("SKIP the browser: set LANDING_PORT and run npm run build");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
void ID;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
