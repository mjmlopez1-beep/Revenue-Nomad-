/**
 * The branch with RN_FIRST_REPLY off against the live release, as a member sees them. Two servers on one made-up world. Each member's walk
 * runs on both in step, one window per member at a time, and after every step what each draws is compared: markup, words, every element's place,
 * colors, font and spacing, and the picture byte for byte. A step that differs is read again after a pause (a message fading, a card loading),
 * so what is listed at the end stayed different.  ONLY=NEW,LONG  CONTROL=1 (the release against itself)  FLAG=1 (the switch on in mine)
 */
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
const RELEASE = "658ed6ff0837b7fc08f7a2b69526fc2957d7e2ce";
const MINE = process.cwd(), REL = path.join(process.env.RUNNER_TEMP ?? tmpdir(), "fr-release"), W = MINE;
const sh = (cmd: string, args: string[], cwd = MINE) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", env: { ...process.env, RN_BUILD_SKIP_TYPES: "1" }, maxBuffer: 1 << 28 });
  if (r.status) throw new Error(`${cmd} ${args.join(" ")}: ${(r.stderr || r.stdout).slice(-600)}`);
};
// Two suites run side by side on GitHub: one builds the release, the other waits for it.
for (let i = 0; ; i++) {
  try { mkdirSync(`${REL}.lock`); break; } catch (e) { if (i > 900) throw e; await new Promise((r) => setTimeout(r, 1000)); }
}
try {
  if (!existsSync(`${REL}/.next/BUILD_ID`)) {
    if (!existsSync(REL)) {
      sh("git", ["fetch", "--quiet", "--depth", "1", "origin", RELEASE]);
      sh("git", ["worktree", "add", "--quiet", "--detach", REL, RELEASE]);
      symlinkSync(path.join(MINE, "node_modules"), path.join(REL, "node_modules"));
    }
    sh("npm", ["run", "build"], REL);
  }
} finally { rmSync(`${REL}.lock`, { recursive: true, force: true }); }
const { worldEnv } = await import(W + "/scripts/homeLoopWorld.mts");
const { FR_TOK: TOK, writeFirstReplyWorld } = await import(W + "/scripts/firstReplyWorld.mts");
const ONLY = (process.env.ONLY ?? "").split(",").filter(Boolean);
const dir = mkdtempSync(path.join(tmpdir(), "fr-render-"));
mkdirSync(dir + "/a"); writeFirstReplyWorld(dir + "/a"); cpSync(dir + "/a", dir + "/b", { recursive: true });
const P0 = Number(process.env.P0 ?? 4725);
const PORTS = [P0, P0 + 1];
// The public ids need the world's own settings, before the app's code is read.
Object.assign(process.env, worldEnv(dir + "/a", `http://localhost:${P0}`));
const pub = (await import(W + "/lib/table.ts")).tableInternals.pubId;
const logs = ["", ""];
const srv = [[MINE, dir + "/a"], [REL, dir + "/b"]].map(([cwd, d], i) => {
  const c = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORTS[i])], { cwd, stdio: ["ignore", "pipe", "pipe"], env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", TZ: "UTC", ...worldEnv(d, `http://localhost:${PORTS[i]}`), RN_RADAR: "0", RN_JOBS: "0", ...(false ? { RN_FIRST_REPLY: "1" } : {}) } as any });
  c.stdout.on("data", (x) => (logs[i] += x)); c.stderr.on("data", (x) => (logs[i] += x));
  return c;
});
const stop = () => srv.forEach((c) => c.kill("SIGTERM"));
process.on("exit", stop);
for (const port of PORTS) for (let i = 0; i < 160; i++) { if (await fetch(`http://localhost:${port}/api/health`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }
const { chromium } = createRequire(import.meta.url)(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
const b = await chromium.launch({ args: ["--disable-partial-raster", "--disable-skia-runtime-opts", "--disable-lcd-text"] });
type Cap = { html: string; marks: number; text: string; png: Buffer; box: string };
let same = 0, words = 0, again = 0; const bad: string[] = [], soft: string[] = [];
/** React's own marks around a part that may load later: comments, no element and no word. In Next's empty hidden box for the page's title they come and go with the timing. */
const MARK = /<!--\/?\$[?!]?-->/g, TITLE_BOX = /<div hidden="">(?:<!--\/?\$[?!]?-->)*<\/div>/g;
const T0 = Date.now();
const secs = () => `${Math.round((Date.now() - T0) / 1000)} s`;
const norm = (h: string) => {
  const ids = new Map<string, string>();
  return h.replace(/\bpl[0-9a-f]{16}\b/g, (x) => (ids.has(x) ? ids.get(x)! : (ids.set(x, `DEAL${ids.size}`), ids.get(x)!))).replace(new RegExp(`localhost:(${PORTS.join("|")})`, "g"), "HOST").replace(/\/_next\/static\/[^"'\s)&]+/g, "ASSET").replace(/(?:«[rR][^»]*»|:[rR][0-9a-zA-Z]+:|_[rR]_[0-9a-z]+_)/g, (x) => (ids.has(x) ? ids.get(x)! : (ids.set(x, `ID${ids.size}`), ids.get(x)!)));
};
/** Nothing loading, and the page the same for half a second. */
async function settle(p: any) {
  await p.mouse.move(1, 1).catch(() => {});
  await p.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  let last = "", at = Date.now();
  for (const t0 = Date.now(); Date.now() - t0 < 9_000; ) {
    const h = await p.evaluate(() => `${document.body.innerHTML.length} ${document.body.innerText}`).catch(() => "");
    if (h !== last) ((last = h), (at = Date.now()));
    if (Date.now() - at >= 500) return;
    await p.waitForTimeout(120);
  }
}
async function cap(p: any): Promise<Cap> {
  const [html, text, box] = await p.evaluate(() => {
    const c = document.body.cloneNode(true) as HTMLElement;
    c.querySelectorAll("script, link, style, noscript, template, next-route-announcer").forEach((x) => x.remove());
    // The order of an element's attributes says only which was set last, not what they are.
    for (const x of [c, ...c.querySelectorAll("*")]) { const a = [...x.attributes].map((y) => [y.name, y.value] as const).sort((p, q) => (p[0] < q[0] ? -1 : 1)); a.forEach(([n]) => x.removeAttribute(n)); a.forEach(([n, v]) => x.setAttribute(n, v)); }
    const box = [...document.body.querySelectorAll<HTMLElement>("*")].filter((x) => x.offsetParent && !["SCRIPT", "STYLE"].includes(x.tagName)).map((x) => { const r = x.getBoundingClientRect(), s = getComputedStyle(x); return [x.tagName, x.className && typeof x.className === "string" ? `.${x.className}` : "", Math.round(r.left * 10), Math.round(r.top * 10), Math.round(r.width * 10), Math.round(r.height * 10), s.color, s.backgroundColor, s.font, s.padding, s.margin, s.border, s.borderRadius, s.boxShadow, s.letterSpacing, s.textDecorationLine].join(" "); }).join("\n");
    return [c.outerHTML, document.body.innerText, box];
  });
  const h = norm(html).replace(TITLE_BOX, '<div hidden=""></div>');
  return { html: h.replace(MARK, ""), marks: (h.match(MARK) ?? []).length, text, box, png: await p.screenshot({ animations: "disabled", caret: "hide" }) };
}
/** How two pictures differ: how many pixels, by how much at most, and where. */
const blank = await (await b.newContext()).newPage();
const pixels = (a: Buffer, r: Buffer): Promise<string> =>
  blank.evaluate(async ([p, q]: string[]) => {
    const read = async (s: string) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d")!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
    const [x, y] = [await read(p), await read(q)];
    if (x.width !== y.width || x.height !== y.height) return "another size";
    let n = 0, most = 0, l = 1e9, t = 1e9, rr = 0, bb = 0;
    for (let i = 0; i < x.data.length; i += 4) { const d = Math.max(Math.abs(x.data[i] - y.data[i]), Math.abs(x.data[i + 1] - y.data[i + 1]), Math.abs(x.data[i + 2] - y.data[i + 2])); if (!d) continue; const px = (i / 4) % x.width, py = Math.floor(i / 4 / x.width); n++; most = Math.max(most, d); l = Math.min(l, px); t = Math.min(t, py); rr = Math.max(rr, px); bb = Math.max(bb, py); }
    return `${n} pixels, by ${most} of 255 at most, in ${l},${t} to ${rr},${bb}`;
  }, [a.toString("base64"), r.toString("base64")]);
const near = (a: string, b: string) => { let d = 0; while (d < a.length && a[d] === b[d]) d++; return [a, b].map((x) => JSON.stringify(x.slice(Math.max(0, d - 90), d + 120))); };
const NOTE = /^(See note|See the note|Write|Write to .*|Write back|Ask .*|Message .*|Follow up.*|Add to .*|Add as .*|Reply to .*|Nudge .*|Send .*|Draft .*|Find .*'s email|Get .*'s email)$/;
const DEEP = ["NEW", "LONG", "DAY1", "FREE"];
/** One member at one width, on both servers in step. */
async function walk(k: string, w: number) {
  const pages: any[] = [], ctxs: any[] = [];
  for (const port of PORTS) {
    const BASE = `http://localhost:${port}`;
    const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 800 }, timezoneId: "UTC", ...(w < 500 ? { hasTouch: true, isMobile: true } : {}), permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addCookies([{ name: "rn_table", value: TOK[k], url: BASE }]);
    await ctx.addInitScript("window.__name = (f) => f; Math.random = () => 0.42;");
    await ctx.route((u: URL) => u.host !== `localhost:${port}` && /^https?:$/.test(u.protocol), (r: any) => (r.request().isNavigationRequest() ? r.fulfill({ contentType: "text/html", body: "<title>away</title>" }) : r.abort()));
    const p = await ctx.newPage(); p.setDefaultTimeout(20_000);
    ctxs.push(ctx); pages.push(p);
  }
  const both = <T,>(f: (p: any, i: number) => Promise<T>): Promise<T[]> => Promise.all(pages.map(f));
  const nm = `${k} ${w}`;
  let steps = 0;
  const look = async (name: string) => {
    steps++;
    let x!: Cap, y!: Cap, why: string[] = [];
    for (const wait of [0, 1200, 3500, 6000]) {
      if (wait) (again++, await new Promise((r) => setTimeout(r, wait)));
      await both(settle);
      [x, y] = await both(cap);
      why = [x.html !== y.html ? "markup" : "", x.text !== y.text ? "words" : "", x.box !== y.box ? "places or looks" : "", !x.png.equals(y.png) ? "picture" : ""].filter(Boolean);
      if (!why.length) break;
    }
    words += x.text.length;
    if (!why.length && x.marks !== y.marks) (soft.push(`${nm} ${name}: ${x.marks} marks and ${y.marks}`), console.log(`${secs()}  MARKS ${soft.at(-1)}`));
    if (!why.length) return void same++;
    const src = x.html !== y.html ? near(x.html, y.html) : x.box !== y.box ? near(x.box, y.box) : null;
    bad.push(`${nm} ${name}: ${why.join(", ")}${why.includes("picture") ? ` (${await pixels(x.png, y.png)})` : ""}${src ? ` MINE ${src[0]} RELEASE ${src[1]}` : ""}`);
    console.log(`${secs()}  DIFF ${bad.at(-1)}`);
  };
  const at = (q: string) => both(async (p, i) => { await p.goto(`http://localhost:${PORTS[i]}/${q}`, { waitUntil: "domcontentloaded", timeout: 60_000 }); await p.waitForSelector("h1", { timeout: 30_000 }).catch(() => {}); });
  const has = async (sel: string, inside = "") => { const n = await both((p) => (inside ? p.locator(inside).last() : p).locator(sel).count()); return n.every((x) => x > 0); };
  const tap = async (f: (p: any) => any) => { const ok = await both((p) => f(p).click({ timeout: 8_000 }).then(() => true, () => false)); return ok.every(Boolean); };
  const D = "[role=dialog], .m-sheet";
  const sheets = async (tag: string, q: string, most: number) => {
    await both(settle);
    const names = await both((p) => p.evaluate((re: string) => { const r = new RegExp(re); return [...document.querySelectorAll<HTMLElement>("main button, main a")].filter((x) => x.offsetParent && r.test(x.innerText.trim())).map((x) => x.innerText.trim()); }, NOTE.source));
    if (names[0].join() !== names[1].join()) return void (bad.push(`${nm} ${tag}: not the same buttons: ${names[0].join(", ")} / ${names[1].join(", ")}`), console.log("DIFF " + bad.at(-1)));
    for (const label of [...new Set(names[0])].slice(0, most)) {
      const t = `${tag} > ${label}`;
      if (!(await tap((p) => p.locator("main button:visible, main a:visible", { hasText: new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }).first()))) continue;
      await both((p) => p.waitForTimeout(600));
      await look(t);
      if (!(await has(D))) {
        if (await has("[data-co-go=way]:visible")) { await tap((p) => p.locator("[data-co-go=way]:visible").first()); await both((p) => p.waitForTimeout(700)); await look(`${t} > its note`); }
      }
      if (await has("[data-other-ways]:visible")) { await tap((p) => p.locator("[data-other-ways]:visible").first()); await look(`${t} > other ways`); }
      const copy = (p: any) => p.locator(D).last().locator("button:visible", { hasText: /^\s*Copy( the)?( note)?\s*$/ }).first();
      if ((await both((p) => copy(p).count())).every((n) => n > 0)) {
        await tap(copy);
        await look(`${t} > copied`);
        const not = (p: any) => p.locator("button:visible", { hasText: /^\s*Not yet\s*$/ }).last();
        if ((await both((p) => not(p).count())).every((n) => n > 0)) { await tap(not); await look(`${t} > not yet`); }
      }
      await at(q);
      await both(settle);
    }
  };
  try {
    await at(""); await look("home");
    const deep = DEEP.includes(k);
    if (deep) await sheets("home", "", 3);
    await at("?p=pipeline"); await look("pipeline"); if (deep) await sheets("pipeline", "?p=pipeline", 2);
    for (const c of deep ? ["c_lpnorthwind", "c_lpquarryan", "c_lpbrightline"] : ["c_lpquarryan"]) { const q = `?c=${pub(c)}`; await at(q); await look(`company ${c}`); if (deep) await sheets(`company ${c}`, q, 2); }
    if (deep) { await at("?p=warm"); await look("warm"); await sheets("warm", "?p=warm", 2); }
    if (["NEW", "FREE", "PAID", "DAY1"].includes(k)) {
      for (const q of ["credits", "billing", "settings", "rates", "table", "messages", "proposals", "notifications", "integrations"]) { await at(`?p=${q}`); await look(q); }
      await at("?p=billing"); await both(settle);
      const up = (p: any) => p.locator("button:visible", { hasText: /Upgrade|Keep (Pro|Ultra)|See plans|Go Pro|Get Pro/ }).first();
      if ((await both((p) => up(p).count())).every((n) => n > 0)) { await tap(up); await look("plans"); if (await has("[data-compare] summary")) { await tap((p) => p.locator("[data-compare] summary").last()); await look("plans, every feature"); } }
    }
    if (k === "NEW") for (const q of ["terms", "privacy"]) { await at(q); await look(`/${q}`); }
  } catch (e: any) { bad.push(`${nm} stopped: ${String(e.message).split("\n")[0]}`); console.log("DIFF " + bad.at(-1)); }
  for (const c of ctxs) await c.close();
  console.log(`${secs()}  ${nm}: ${steps} looks; in all ${same} the same, ${bad.length} not`);
}
const jobs = Object.keys(TOK).filter((k) => !ONLY.length || ONLY.includes(k)).sort((a, z) => Number(DEEP.includes(z)) - Number(DEEP.includes(a)));
// One window per member at a time: what a tap changes is then the same on both sides.
const one = async () => { for (let k = jobs.shift(); k; k = jobs.shift()) for (const w of (process.env.WIDTHS ?? "390,1280").split(",").map(Number)) await walk(k, w); };
await Promise.all(Array.from({ length: Number(process.env.AT_ONCE ?? 3) }, one));
for (const [i, l] of logs.entries()) if (/COLD PASS|Error:/.test(l)) bad.push(`${i ? "release log" : "my log"}: ${l.split("\n").filter((x) => /COLD PASS|Error:/.test(x)).slice(0, 3).join(" ")}`);
await b.close(); stop();
rmSync(dir, { recursive: true, force: true });
// Last, so the end of a failed log has all of it.
console.log(`${words} characters read, ${again} looks read again, ${secs()}`);
for (const x of soft.slice(0, 10)) console.log("MARKS (no failure) " + x);
for (const x of bad.slice(0, 34)) console.log("DIFF " + x);
console.log(`\n${same} passed, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
