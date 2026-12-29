/**
 * Picking a client agreement from Google Drive in a real browser, on the built app (npm run build first): a tap, Google's page, the
 * picker's page, Merlin again, and the file read into Money. RN_GDRIVE on. Google is made up twice over: a server here for its
 * pages and files, and a stand-in for its picker's script, which only Google can serve. The real picker is not tested here.
 *
 *   npx tsx scripts/test-gdrive-page.mts          PORT=4862 by default
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { chromium, moneyApp } from "./moneyApp.mts";
import { moneyMember, moneyToken } from "./moneyWorld.mts";
import { joinedWith113 } from "./policyOn.mts";
import { pdfOf, SAMPLES } from "./sow-samples.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 700)}`);
};
const FILE = "https://www.googleapis.com/auth/drive.file";
const pdf = await pdfOf(SAMPLES.find((x) => x.id === "retainer")!.text);
const google = createServer((req, res) => {
  const u = new URL(req.url ?? "/", "http://google.test");
  const json = (v: unknown) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify(v)));
  if (u.pathname.endsWith("/o/oauth2/v2/auth")) {
    res.writeHead(302, { location: `${u.searchParams.get("redirect_uri")}?state=${u.searchParams.get("state")}&code=good` });
    return res.end();
  }
  if (u.pathname === "/oauth2/token") return json({ access_token: "ACCESS-x", refresh_token: "REFRESH-x", expires_in: 3600, scope: FILE });
  if (u.searchParams.get("alt") === "media") return void res.end(pdf);
  if (u.pathname.startsWith("/drive/")) return json({ name: "Coppervale SOW.pdf", mimeType: "application/pdf", size: String(pdf.length) });
  json({});
});
await new Promise<void>((r) => google.listen(0, "127.0.0.1", () => r()));

/** What Google's script gives a page, as its documents describe it. It opens a frame of Google's and "picks" one file. */
const PICKER = `window.gapi = { load: function (n, o) { setTimeout(function () {
  var set = {}; window.__set = set;
  function B() {} ["AppId","OAuthToken","DeveloperKey","Origin","Title","MaxItems"].forEach(function (k) { B.prototype["set" + k] = function (v) { set[k] = v; return this; }; });
  B.prototype.enableFeature = function (f) { set.feature = f; return this; }; B.prototype.addView = function (v) { set.kinds = v.kinds; return this; }; B.prototype.setCallback = function (f) { set.cb = f; return this; };
  B.prototype.build = function () { return { setVisible: function () { var f = document.createElement("iframe"); f.src = "https://docs.google.com/picker"; f.id = "gp"; document.body.appendChild(f); } }; };
  function V() {} V.prototype.setMimeTypes = function (k) { this.kinds = k; return this; }; V.prototype.setMode = function () { return this; };
  window.google = { picker: { PickerBuilder: B, DocsView: V, ViewId: { DOCS: "all" }, DocsViewMode: { LIST: "list" }, Feature: { MULTISELECT_ENABLED: "multi" }, Response: { ACTION: "action", DOCUMENTS: "docs" }, Document: { ID: "id" }, Action: { PICKED: "picked", CANCEL: "cancel" } } };
  o.callback(); }, 0); } };`;

const br = await chromium().launch();
const KEY = "empty";
const app = await moneyApp(br, Number(process.env.PORT ?? 4862), "2026-12-24", [KEY], {
  RN_GDRIVE: "1", RN_MONEY_SOW: "1", GOOGLE_PICKER_KEY: "PICKER-KEY-test", GOOGLE_CLIENT_ID: "123456789012-made-up.apps.example", GOOGLE_CLIENT_SECRET: "secret-test",
  RN_SCAN_TEST: "1", RN_GOOGLE_API_TEST: `http://127.0.0.1:${(google.address() as AddressInfo).port}`,
}, (dir) => {
  const f = path.join(dir, "intel.json"), j = JSON.parse(readFileSync(f, "utf8"));
  joinedWith113(j, [moneyMember(KEY)]);
  writeFileSync(f, JSON.stringify(j));
});
try {
  const base = app.base;
  const h = await fetch(`${base}/`, { redirect: "manual" });
  check("every other page keeps its own policy", !h.headers.get("content-security-policy")!.includes("apis.google.com") && h.headers.get("x-frame-options") === "DENY");
  const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: "rn_table", value: moneyToken(KEY), url: base }]);
  let script = true;
  await ctx.route((u: URL) => u.hostname.endsWith("google.com"), (r: any) => (r.request().url().includes("api.js") ? (script ? r.fulfill({ contentType: "text/javascript", body: PICKER }) : r.abort()) : r.fulfill({ contentType: "text/html", body: "<p>Google's own frame</p>" })));
  const p = await ctx.newPage();
  const said: string[] = [];
  p.on("console", (m: any) => m.type() === "error" && said.push(m.text()));
  p.on("pageerror", (e: Error) => said.push(e.message));
  const go = `${base}/api/integrations/google/drive/start?back=${encodeURIComponent("/?p=pipeline")}&from=money`;
  await p.goto(go);
  await p.waitForSelector("#gp", { timeout: 15_000 });
  const set = await p.evaluate("({ ...__set, cb: 0 })");
  check("the tap goes through Google to the picker, on Merlin's own page", p.url().startsWith(`${base}/api/integrations/google/drive/page?k=`), p.url());
  check("the picker gets the short key, the project and the limit", set.OAuthToken === "ACCESS-x" && set.DeveloperKey === "PICKER-KEY-test" && set.AppId === "123456789012" && set.MaxItems === 10 && set.Origin === base && set.feature === "multi" && /google-apps.document.*spreadsheet.*pdf/.test(set.kinds), set);
  const frame = p.frames().find((f: any) => f.url().includes("docs.google.com"));
  check("its frame may open there", (await frame?.textContent("p")) === "Google's own frame");
  check("the page's policy stops nothing", !said.length, said);
  check("a script of anyone else is stopped", (await p.evaluate(`new Promise((r) => { const s = document.createElement("script"); s.src = "https://evil.example/x.js"; s.onerror = () => r("stopped"); s.onload = () => r("ran"); document.head.append(s); })`)) === "stopped" && said.some((x) => /Content Security Policy/.test(x)));
  await p.evaluate(`__set.cb({ action: "picked", docs: [{ id: "file_0000000001" }] })`);
  await p.waitForURL(/p=pipeline/, { timeout: 20_000 });
  check("picked: back on the page they tapped on", p.url().includes("/?p=pipeline"), p.url());
  const api = (body?: object) => p.evaluate(`fetch("/api/integrations/google/drive"${body ? `, { method: "POST", headers: { "content-type": "application/json" }, body: ${JSON.stringify(JSON.stringify(body))} }` : ""}).then((r) => r.json())`);
  const v = (await api()).view;
  check("the file waits by name", v.connected && v.files.length === 1 && v.files[0].name === "Coppervale SOW.pdf" && v.files[0].state === "wait", v);
  const r = await api({ op: "read", file: v.files[0].id, way: "rules" });
  check("read by the built server, in its own process: the client, the role and a draft in Money", r.ok && /Coppervale/.test(r.file.client) && r.file.role === "Fractional CRO" && !!r.file.draft, r);
  script = false;
  await p.goto(go);
  await p.waitForSelector("#no:not([hidden])", { timeout: 15_000 });
  check("Google's script does not load: said, with a way back", (await p.textContent("#say")) === "Google Drive did not open." && (await p.getAttribute("#no a", "href")) === "/?p=pipeline");
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  script = true;
  await p.click("#again");
  await p.waitForSelector("#gp");
  await p.evaluate(`__set.cb({ action: "cancel" })`);
  await p.waitForURL(/p=pipeline/, { timeout: 20_000 });
  check("Try again works, and closing the picker goes back", true);
  check("nothing broke on the server", !app.errors.length, app.errors);
} catch (e) {
  failed++;
  console.log(`FAIL stopped: ${(e as Error).stack}`);
}
await app.stop();
await br.close();
google.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
