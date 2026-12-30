/**
 * Connect on Who's looking (RN_LOOK_CONNECT: lib/rnlink/known.ts, connect.ts; RN_LOOK_EMAIL: otherEmail.ts; app/post/ui3/look2/ConnectProfile.tsx,
 * ExampleList.tsx), on the made-up world in scripts/look2-world.mts and a real Postgres. Revenue Nomad is a page on this machine.
 *
 *   RN_TEST_DATABASE_URL=postgres://… npm run build && npx tsx scripts/test-look-connect.mts     SHOTS=<folder> keeps the pictures
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import * as X from "./warm2-world.mts";
import { LOOK_ENV, writeLook } from "./look2-world.mts";

const BASE = process.env.RN_TEST_DATABASE_URL ?? "";
if (!BASE) {
  console.log("RN_TEST_DATABASE_URL is not set, so Connect on Who's looking is not tested here.");
  process.exit(process.env.CI ? 1 : 0);
}
const ROOT = path.join(import.meta.dirname, "..");
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 1200)}`}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/* ---------- Revenue Nomad, made up: which email has which profile ---------- */
const MINE = "11111111-2222-4333-8444-555555555555";
const OTHER = "99999999-2222-4333-8444-555555555555";
const LINK = `https://www.revenuenomad.com/operators/${MINE}`;
const has: Record<string, string> = {};
let asked: string[] = [];
const rn = createServer((q, res) => {
  const email = new URL(q.url ?? "/", "http://x").searchParams.get("email") ?? "";
  asked.push(email);
  const id = has[email];
  res.writeHead(id ? 200 : 404, { "content-type": "application/json" });
  res.end(JSON.stringify(id ? { found: true, profile: { role_category: null, headline: null, industries: [], hourly_rate: null, availability: null, reputation_index: null, profile_url: `https://revenuenomad.com/operators/${id}` }, engagements: [], reviews: [] } : { found: false }));
});
await new Promise<void>((r) => rn.listen(0, "127.0.0.1", () => r()));

/* ---------- the world: none has a pasted link; tess is a test member the owner (jo) made; go has no link at all ---------- */
const dir = mkdtempSync(path.join(tmpdir(), "rn-lookc-"));
writeLook(dir);
const mail = (k: string) => `${k}@merlin-people-made-up.co`;
{
  const f = path.join(dir, "intel.json");
  const s = JSON.parse(readFileSync(f, "utf8"));
  const at = new Date(Date.now() - 86_400_000).toISOString();
  // The one-time removal of old test records ran long ago here: Tess stays.
  s.flags = { testCleanup: { at, counts: {} } };
  s.members ??= [];
  s.members.push({ id: "mem_tess", name: "Tess Trymade", email: mail("tess"), title: "Fractional RevOps", token: X.TOK("tess"), at, test: { by: "mem_jo", plan: "pro" } });
  s.billing.members.mem_tess = s.billing.members.mem_go;
  s.profiles ??= {};
  for (const id of ["mem_none", "mem_tess"]) s.profiles[id] = { ...(s.profiles[id] ?? s.profiles.mem_none ?? {}), onboarded: at, rnTold: { url: LINK, at } };
  s.profiles.mem_tess = { ...s.profiles.mem_go, ...s.profiles.mem_tess };
  s.grow ??= {};
  s.grow.agreed = { ...s.grow.agreed, mem_tess: s.grow.agreed?.mem_none };
  writeFileSync(f, JSON.stringify(s));
}
const DB = `rn_lookc_${process.pid}`;
const adminDb = new pg.Client({ connectionString: BASE });
await adminDb.connect();
await adminDb.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
await adminDb.query(`CREATE DATABASE ${DB}`);
const url = (() => { const u = new URL(BASE); u.pathname = `/${DB}`; return u.toString(); })();
const db = new pg.Pool({ connectionString: url, max: 3 });
const children: ChildProcess[] = [];
const outer: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL|GOOGLE_|RESEND_|STRIPE_|FIRECRAWL)/.test(k)) outer[k] = v;
for (const k of Object.keys(process.env)) if (!(k in outer)) delete process.env[k];
const ON = { ...LOOK_ENV, RN_LOOK_CONNECT: "1", RN_CASES: "1", RN_KEEPSAKES: "1", RN_REPUTATION_SYNC: "1", RN_ADMIN_EMAILS: mail("jo"), RN_PLATFORM: "1", REVENUE_NOMAD_API_KEY: "made-up-key-for-this-suite", RN_PLATFORM_BASE: `http://127.0.0.1:${(rn.address() as AddressInfo).port}`, DATABASE_URL: url };
const live = path.join(dir, "live");
mkdirSync(live);
for (const f of ["intel-seed.json", "intel.json"]) cpSync(path.join(dir, f), path.join(live, f));
Object.assign(process.env, ON, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: "https://merlin.example.com" });

try {
  const t = await import("../lib/table");
  const R = await import("../lib/visitors/read");
  const K = await import("../lib/rnlink/known");
  const C = await import("../lib/rnlink/connect");
  const E = await import("../lib/rnlink/otherEmail");
  const S = await import("../lib/visitors/store");
  const { CONNECT_WORDS: W } = await import("../lib/visitors/words");
  const meOf = async (id: string) => { const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]); return t.memberByToken(seed, X.TOK(id.slice(4)), s)!; };
  const view = async (id: string) => (await R.lookingView(await meOf(id), "https://merlin.example.com", Date.now()))!;
  const place = async (id: string) => (await view(id)).places.find((p) => p.id === "profile")! as Any;
  const pages = async () => { await S.syncProfiles(); return (await db.query("SELECT member FROM visitor_pages")).rows.map((r) => r.member); };

  /* ---------- one answer to which profile ---------- */
  const st = (p: object, r?: object) => ({ profiles: { m: p }, ...(r ? { rnlink: { m: r } } : {}) }) as Any;
  check("a pasted link is the one the member told Merlin, and never says it is theirs", K.knownProfile(st({ rnTold: { url: LINK, at: "" } }), "m")?.by === "told");
  check("so is the one saved in Settings", K.knownProfile(st({ rnOperator: MINE }), "m")?.url === LINK);
  check("one Revenue Nomad has for their email comes first", K.knownProfile(st({ rnTold: { url: LINK, at: "" } }, { at: "", found: true, data: { profileUrl: `https://revenuenomad.com/operators/${OTHER}` } }), "m")?.by === "email");
  check("nothing told, nothing known", K.knownProfile(st({}), "m") === null && K.profileEnd("https://x.example/a") === null && K.profileEnd(`${LINK}?a=1`) === MINE);
  check("the switches: Connect needs Who's looking, and another email needs Connect", !K.connectOn({ ...ON, RN_LOOK2: "" }) && K.connectOn(ON) && !E.otherEmailOn(ON) && E.otherEmailOn({ ...ON, RN_LOOK_EMAIL: "1" }) && !E.otherEmailOn({ ...ON, RN_LOOK_EMAIL: "1", RN_LOOK_CONNECT: "" }));

  /* ---------- Connect ---------- */
  check("a member who pasted a link: the row knows it, and it is not linked", (await place("mem_none")).known === true && !(await place("mem_none")).linked);
  check("one who gave none: as before", !("known" in (await place("mem_go"))) && (await view("mem_go")).look2?.connect === true);
  asked = [];
  const no = await C.connectProfile(X.TOK("none"));
  check("no profile for the sign-in email: nothing is linked, and the member is told which email to use", no?.step === "email" && no.email === mail("none") && !no.other && asked.join() === mail("none") && !(await place("mem_none")).linked && !(await pages()).includes("mem_none"), [no, asked]);
  const test = await C.connectProfile(X.TOK("tess"));
  const shown = await place("mem_tess");
  check("a test member the owner made: Connected, linked to nothing, so nobody's visitors can be theirs", test?.step === "connected" && shown.shown === true && !shown.linked && !(await pages()).includes("mem_tess") && !(await t.loadState()).rnlink?.mem_tess?.imported, [test, shown]);
  /* ---------- Connect writes the link and nothing else ---------- */
  {
  const keptNow = async () => { const s = (await t.loadState()) as Any; const { rnlink, ...rest } = JSON.parse(JSON.stringify(s)); return { rest: JSON.stringify([rest.profiles, rest.companies, rest.engagements, rest.people, rest.billing?.members?.mem_go?.credits, rest.events]), rn: rnlink as Any }; };
  const clear = (id: string, r?: object) => t.tableInternals.mutate((d) => { const m = ((d as Any).rnlink ??= {}); if (r) m[id] = r; else delete m[id]; });
  const old = new Date(Date.now() - 3 * 86_400_000).toISOString();
  has[mail("go")] = OTHER;
  await clear("mem_go");
  const was = await keptNow();
  const yes = await C.connectProfile(X.TOK("go"));
  const now = await keptNow();
  const rec = now.rn.mem_go;
  check("Revenue Nomad has a profile for the sign-in email: Connected, and the link is all that is written", yes?.step === "connected" && rec.imported.seats === 0 && rec.imported.facts === 0 && !rec.kept && now.rest === was.rest && (await place("mem_go")).linked === true, [yes, rec]);
  await C.connectProfile(X.TOK("go"));
  check("tapped again: the same link, with its day", JSON.stringify((await keptNow()).rn.mem_go.imported) === JSON.stringify(rec.imported));
  await clear("mem_go", { ...rec, at: old, imported: undefined, mine: true });
  has[mail("go")] = "";
  asked = [];
  const mine = await C.connectProfile(X.TOK("go"));
  check("a profile found another way than by the sign-in email is not linked: that email is asked about, and named", mine?.step === "email" && asked.join() === mail("go") && !(await keptNow()).rn.mem_go.imported, [mine, asked]);
  has[mail("tess")] = OTHER;
  await clear("mem_tess");
  const tess = await C.connectProfile(X.TOK("tess"));
  check("a test member whose sign-in email has a real profile: Connected, and never linked to it", tess?.step === "connected" && !(await keptNow()).rn.mem_tess?.imported && !(await pages()).includes("mem_tess"), tess);
  delete has[mail("go")];
  delete has[mail("tess")];
  await clear("mem_go");
  await clear("mem_tess");
  }
  check("nobody signed in connects nothing", (await C.connectProfile("nobody")) === null);

  /* ---------- another email ---------- */
  const sent: { to: string; text: string }[] = [];
  const post = (async (to: string, _s: string, text: string) => (sent.push({ to, text }), true)) as Any;
  has["vera@alderbrook.example"] = MINE;
  has["marcus@birchwell.example"] = OTHER;
  check("off: no other email is looked up", (await E.askOther(X.TOK("none"), "vera@alderbrook.example", post))?.ok === false && !asked.includes("vera@alderbrook.example"));
  process.env.RN_LOOK_EMAIL = "1";
  const ask = async (email: string, k = "none") => { const r = await E.askOther(X.TOK(k), email, post); await (r as Any)?.sent; return r && { ok: r.ok, why: (r as Any).why }; };
  check("half an email is not looked up", (await ask("vera@"))?.why === "email");
  const [strange, someone] = [await ask("nobody@alderbrook.example"), await ask("marcus@birchwell.example")];
  check("an email with no profile, or with someone else's, gets no code", !sent.length);
  const right = await ask(" Vera@Alderbrook.example ");
  check("the answer is the same words every time, whoever has a profile", JSON.stringify([strange, someone]) === JSON.stringify([right, right]) && right?.ok);
  const code = /^\d{6}$/m.exec(sent[0]?.text ?? "")?.[0] ?? "";
  check("the same profile's email gets a 6-digit code, and only that email", sent.length === 1 && sent[0].to === "vera@alderbrook.example" && !!code, sent);
  const wrong = code === "000000" ? "000001" : "000000";
  check("a wrong code links nothing, and another member's try is not this one's", !(await E.proveOther(X.TOK("none"), wrong))?.ok && !(await E.proveOther(X.TOK("go"), code))?.ok && !(await place("mem_none")).linked);
  check("a code past its 10 minutes links nothing", !(await E.proveOther(X.TOK("none"), code, Date.now() + E.CODE_MS + 1000))?.ok);
  for (let i = 1; i < E.TRIES; i++) await E.proveOther(X.TOK("none"), wrong);
  check(`after ${E.TRIES} wrong tries the right code is no good either`, !(await E.proveOther(X.TOK("none"), code))?.ok);
  await ask("vera@alderbrook.example");
  const again = /^\d{6}$/m.exec(sent[1]?.text ?? "")?.[0] ?? "";
  const done = await E.proveOther(X.TOK("none"), `${again.slice(0, 3)} ${again.slice(3)}`);
  const linked = await place("mem_none");
  check("the right code links the profile, once", done?.ok && linked.linked && !linked.known && (await pages()).includes("mem_none") && !(await E.proveOther(X.TOK("none"), again))?.ok, [done, linked]);
  const kept = JSON.stringify(await t.loadState());
  check("the email they typed is kept nowhere", !kept.includes("vera@alderbrook") && !kept.includes("marcus@birchwell"));
  const days: (string | undefined)[] = [];
  for (let i = 0; i <= E.ASKS_A_DAY; i++) days.push((await ask(`a${i}@alderbrook.example`, "tess"))?.why);
  check(`no more than ${E.ASKS_A_DAY} a day, and none once the profile is linked`, days.filter((x) => x === "limit").length === 1 && days.at(-1) === "limit" && (await ask("a@alderbrook.example"))?.why === "off", days);
  delete process.env.RN_LOOK_EMAIL;

  /* ---------- 3. in a browser ---------- */
  asked = [];
  await db.query("DELETE FROM visitor_pages");
  const PORT = Number(outer.LOOKC_PORT ?? 7571);
  const U = `http://localhost:${PORT}`;
  const next = async (env: Record<string, string>) => {
    const p = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: { ...outer, ...ON, RN_DATA_DIR: live, RN_INTEL_SEED: path.join(live, "intel-seed.json"), RN_PUBLIC_URL: U, RN_SCAN_TEST: "1", RN_STRICT_PASSES: "log", ...env } as unknown as NodeJS.ProcessEnv });
    children.push(p);
    let log = "";
    for (const o of [p.stdout!, p.stderr!]) o.on("data", (d) => (log = (log + d).slice(-3000)));
    let up = false;
    for (let i = 0; i < 480 && !up && p.exitCode === null; i++) (up = await fetch(`${U}/api/health`).then((r) => r.ok, () => false)) || (await sleep(250));
    if (!up) throw new Error(`the server did not start: ${log}`);
    return async () => { p.kill(); for (let i = 0; i < 60 && p.exitCode === null && p.signalCode === null; i++) await sleep(100); };
  };
  const require = createRequire(import.meta.url);
  const pw = (() => { try { return require("playwright"); } catch { return require(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright")); } })() as typeof import("playwright");
  const browser = await pw.chromium.launch();
  type Page = import("playwright").Page;
  const errors: string[] = [];
  const open = async (k: string, w: number, to = "/?p=radar&look=1") => {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, reducedMotion: "reduce", deviceScaleFactor: SHOTS ? 2 : 1 });
    await ctx.addInitScript("window.__name = (f) => f;");
    await ctx.addCookies([{ name: "rn_table", value: X.TOK(k), url: U }]);
    await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
    const p = await ctx.newPage();
    p.setDefaultTimeout(20_000);
    p.on("pageerror", (e) => errors.push(`${k} ${w}: ${e.message}`));
    await p.goto(U + to, { waitUntil: "domcontentloaded" });
    return p;
  };
  const shot = async (p: Page, name: string, w: number, full = true) => {
    await sleep(300);
    const o = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, cut: [...document.querySelectorAll<HTMLElement>("[data-looking] h1, [data-looking] h2, [data-looking] .m-btn, [data-look-example] b, [data-look-example] small, [role=dialog] h2, [role=dialog] .m-btn")].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText) }));
    check(`${name} at ${w}: nothing runs off the side, no cut words`, o.over <= 0 && !o.cut.length, o);
    if (SHOTS) await p.addStyleTag({ content: "nav.m-tabbar, .m-tabbar { display: none !important; } .ui3 header { position: static !important; }" });
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`), fullPage: full });
  };
  const pagesIn = async () => (await db.query("SELECT member FROM visitor_pages")).rows.map((r) => r.member);
  const row = (p: Page) => p.locator("[data-look-profile]");

  let stop = await next({});
  for (const w of [1440, 390]) {
    const p = await open("none", w);
    await row(p).waitFor();
    const at = await row(p).innerText();
    check(`the row at ${w}: one button, Connect, and neither Create it nor I already have one`, (await row(p).getByRole("button").count()) === 1 && (await row(p).getByRole("button", { name: "Connect", exact: true }).count()) === 1 && !/Create it|already have one/.test(at), at);
    const ex = p.locator("[data-look-example]");
    const [a, b] = [await row(p).boundingBox(), await ex.boundingBox()];
    check(`the picture of what they get at ${w}: ${w > 1000 ? "beside the places" : "under them"}`, a && b && (w > 1000 ? b.x >= a.x + a.width : b.y >= a.y + a.height) && (await ex.locator("li").count()) === 5, [a, b]);
    const left = p.locator("[data-look-scene]");
    check(`the address is asked for right there at ${w}, with one lime button, and the case studies are a row`, (await left.locator("#lk-site").count()) === 1 && (await left.locator(".m-btn-primary").allInnerTexts()).join() === "Add your website" && (await left.getByText("Your case studies").count()) === 1 && (await p.evaluate(() => document.activeElement?.id)) !== "lk-site");
    await shot(p, "connect-row", w);
    await row(p).getByRole("button", { name: "Connect", exact: true }).click();
    const d = p.getByRole("dialog");
    await d.waitFor();
    check(`the pop-up at ${w} asks one thing, with Connect and Cancel`, (await d.innerText()).includes(W.ask) && (await d.getByRole("button", { name: "Cancel" }).count()) === 1 && (await d.getByRole("button", { name: "Connect", exact: true }).count()) === 1);
    const [h, x] = [await d.locator("h2").boundingBox(), await d.getByRole("button", { name: "Close" }).boundingBox()];
    check(`and its cross at ${w} is beside the headline`, h && x && x.x >= h.x + h.width && x.y < h.y + h.height, [h, x]);
    await shot(p, "connect-ask", w, false);
    await d.getByRole("button", { name: "Cancel" }).click();
    await d.waitFor({ state: "detached" });
    await row(p).getByRole("button", { name: "Connect", exact: true }).click();
    await d.getByRole("button", { name: "Connect", exact: true }).click();
    await d.getByText(W.other).waitFor();
    check(`no profile for their email at ${w}: it says which email to use`, (await d.innerText()).includes(W.same(mail("none"))) && (await d.getByRole("link", { name: W.open }).count()) === 1);
    await shot(p, "connect-other", w, false);
    await p.context().close();

    const q = await open("tess", w);
    await row(q).waitFor();
    if (w === 1440) {
      await row(q).getByRole("button", { name: "Connect", exact: true }).click();
      await q.getByRole("dialog").getByRole("button", { name: "Connect", exact: true }).click();
    }
    await row(q).getByText(W.soon).waitFor();
    check(`connected at ${w}: a green Connected, what is still to come under it, and no button left`, (await row(q).locator(".l2-on").innerText()).trim() === W.on && (await row(q).getByRole("button").count()) === 0 && (await q.locator("[data-look-example]").count()) === 1);
    await shot(q, "connect-done", w);
    await q.context().close();
  }
  {
    const p = await open("go", 1440);
    await row(p).waitFor();
    check("a member whose profile Merlin doesn't know has the two ways in as before", (await row(p).getByRole("button", { name: "I already have one" }).count()) === 1 && (await row(p).getByRole("button", { name: "Connect", exact: true }).count()) === 0);
    await p.context().close();
    // The address typed in the scene is added with that one tap.
    const g = await open("go", 1440);
    await g.locator("[data-look-scene] #lk-site").fill("theirsite-made-up.example");
    await g.getByRole("button", { name: "Add your website" }).click();
    await g.locator("[data-look-line]").waitFor();
    check("the address typed there is added with that one tap, and the page goes on to its line", (await g.locator("[data-look-scene]").count()) === 0 && (await g.locator("[data-look-line]").innerText()).includes("theirsite-made-up.example"));
    await g.context().close();
    // Settings has the link already.
    const s = await open("none", 1440, "/?p=settings&sec=profile");
    const link = s.locator("#ks-rn");
    check("Settings has the link they gave in its box, ready to save", await link.waitFor({ state: "attached" }).then(async () => (await link.inputValue()) === LINK, () => false));
    await s.context().close();
    // Revenue Nomad has it for their sign-in email now: linked for real, with its switch.
    has[mail("bea")] = MINE;
    const f = await open("bea", 1440);
    await row(f).waitFor();
    await f.request.post(`${U}/api/rnlink`, { data: { op: "connect" }, headers: { origin: U } });
    await f.reload();
    await row(f).locator(".l2-on").waitFor();
    check("Revenue Nomad has the profile for their email: linked, and its row says Connected", (await row(f).innerText()).includes(W.soon) && (await pagesIn()).includes("mem_bea"), await row(f).innerText());
    await row(f).getByRole("button", { name: W.off }).click();
    await row(f).getByRole("button", { name: W.back }).click();
    await row(f).locator(".l2-on").waitFor();
    check("they can turn it off, and on again", true);
    await f.context().close();
  }
  await stop();
  stop = await next({ RN_LOOK_EMAIL: "1", RN_CASES: "" });
  {
    const p = await open("none", 1440);
    await row(p).waitFor();
    check("no case studies row while they are off for the member", (await p.getByText("Your case studies").count()) === 0);
    await row(p).getByRole("button", { name: "Connect", exact: true }).click();
    const d = p.getByRole("dialog");
    await d.getByRole("button", { name: "Connect", exact: true }).click();
    await d.getByLabel(W.which).fill("someone@alderbrook.example");
    await shot(p, "connect-which", 1440, false);
    await d.getByRole("button", { name: W.send }).click();
    await d.getByLabel(W.code).fill("123456");
    await shot(p, "connect-code", 1440, false);
    await d.getByRole("button", { name: W.check }).click();
    await d.getByText(W.wrong).waitFor();
    check("with the other switch on: the email, then the code, and a code nobody was sent is wrong", true);
    await p.context().close();
  }
  await stop();
  stop = await next({ RN_LOOK_CONNECT: "" });
  {
    const p = await open("none", 1440);
    await row(p).waitFor();
    const r = await p.request.post(`${U}/api/rnlink`, { data: { op: "connect" }, headers: { origin: U } });
    const v = await p.request.get(`${U}/api/visitors/mine`).then((x) => x.text());
    check("off: the page is as it was, no picture, no Connect, and the server says nothing new", (await p.locator("[data-look-example]").count()) === 0 && (await row(p).getByRole("button", { name: "I already have one" }).count()) === 1 && !(await r.text()).includes('"connect"') && !/"known"|"connect"/.test(v));
    await p.context().close();
  }
  await stop();
  await browser.close();
  check("no page threw", !errors.length, errors);
} catch (e) {
  check("the suite ran to its end", false, e instanceof Error ? e.stack : e);
}
children.forEach((c) => c.kill("SIGKILL"));
rn.close();
await db.end().catch(() => {});
await sleep(300);
await adminDb.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`).catch(() => {});
await adminDb.end();
rmSync(dir, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
