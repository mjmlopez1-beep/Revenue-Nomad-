/**
 * The built app with Google Drive on (RN_GDRIVE) and a made-up Google: its sign-in and files are a server on this machine, and its
 * picker's script, which only Google can serve, is a stand-in that waits for `pick`. For scripts/test-gdrive-screens.mts, and by
 * hand for pictures. Every company, person and file is invented.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { chromium, moneyApp, READER } from "./moneyApp.mts";
import { browserClock, moneyMember, moneyToken } from "./moneyWorld.mts";
import { WORLDS } from "./moneyWorlds.mts";
import { joinedWith113 } from "./policyOn.mts";
import { pdfOf, pictureOf, SAMPLES, wordOf } from "./sow-samples.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const DAY = "2026-12-24";
const deal = (client: string, role: string, pay: string, from: string, to: string, notice = "Neither party may end this agreement before its last day.") => [
  "# Services Agreement", `| Client | ${client}`, "| Consultant | Vera Tran, Tran Advisory LLC",
  "## Term", `This agreement starts on ${from} and ends on ${to}. It does not renew.`,
  "## Services", `The Consultant will act as the Client's ${role}.`,
  "## Fees", `The Client pays a monthly retainer of ${pay}, invoiced on the first of each month.`,
  "## Ending this agreement", notice,
  "## Signatures", `| For ${client} | For Tran Advisory LLC`, "| Signature: /s/ Dana Whitfield | Signature: /s/ Vera Tran", "| Name: Dana Whitfield, COO | Name: Vera Tran", "| Date: February 20, 2026 | Date: February 21, 2026",
];
const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const FILES: Record<string, { name: string; mime: string; body: Buffer }> = {
  file_coppervale: { name: "Coppervale Health agreement.pdf", mime: "application/pdf", body: await pdfOf(deal("Coppervale Health", "fractional Chief Revenue Officer", "$6,500", "April 1, 2026", "June 30, 2027")) },
  file_norwood000: { name: "Norwood Dental SOW.pdf", mime: "application/pdf", body: await pdfOf(deal("Norwood Dental", "fractional Chief Revenue Officer", "$4,000", "September 1, 2026", "February 28, 2027")) },
  file_larkfield0: { name: "Larkfield Energy contract.docx", mime: WORD, body: wordOf(deal("Larkfield Energy", "fractional VP of Sales", "$5,000", "March 1, 2026", "September 30, 2027")) },
  // One question is left on this one.
  file_question00: { name: "Birchwell Software SOW.pdf", mime: "application/pdf", body: await pdfOf(SAMPLES.find((x) => x.id === "retainer")!.text.map((t) => t.replaceAll("Coppervale Health, Inc.", "Birchwell Software, Inc."))) },
  file_invoice000: { name: "December invoice.pdf", mime: "application/pdf", body: await pdfOf(SAMPLES.find((x) => x.id === "invoice")!.text) },
  file_scan000000: { name: "Scanned agreement.pdf", mime: "application/pdf", body: await pictureOf() },
};
const SCOPE = "https://www.googleapis.com/auth/drive.file";
/** What Google's script gives a page, as its documents describe it. It "opens" and waits: __set.cb is what the member picks. */
const PICKER = `window.gapi = { load: function (n, o) { setTimeout(function () {
  var set = {}; window.__set = set;
  function B() {} ["AppId","OAuthToken","DeveloperKey","Origin","Title","MaxItems"].forEach(function (k) { B.prototype["set" + k] = function (v) { set[k] = v; return this; }; });
  B.prototype.enableFeature = function () { return this; }; B.prototype.addView = function () { return this; }; B.prototype.setCallback = function (f) { set.cb = f; return this; };
  B.prototype.build = function () { return { setVisible: function () { var d = document.createElement("i"); d.id = "gp"; d.textContent = "picker"; document.body.appendChild(d); } }; };
  function V() {} V.prototype.setMimeTypes = function () { return this; }; V.prototype.setMode = function () { return this; };
  window.google = { picker: { PickerBuilder: B, DocsView: V, ViewId: { DOCS: "all" }, DocsViewMode: { LIST: "list" }, Feature: { MULTISELECT_ENABLED: "multi" }, Response: { ACTION: "action", DOCUMENTS: "docs" }, Action: { PICKED: "picked", CANCEL: "cancel" }, Document: { ID: "id" } } };
  o.callback(); }, 0); } };`;

export async function driveApp(port: number, o: { on?: boolean; keys: string[]; fresh?: string[] }) {
  const google = createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://google.test");
    const json = (v: unknown) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify(v)));
    if (u.pathname.endsWith("/o/oauth2/v2/auth")) {
      res.writeHead(302, { location: `${u.searchParams.get("redirect_uri")}?state=${u.searchParams.get("state")}&${google_.denies ? "error=access_denied" : "code=good"}` });
      return res.end();
    }
    if (u.pathname === "/oauth2/token") return json({ access_token: "ACCESS-x", refresh_token: "REFRESH-x", expires_in: 3600, scope: SCOPE });
    const f = FILES[/\/files\/([\w-]+)/.exec(u.pathname)?.[1] ?? ""];
    if (f && u.searchParams.get("alt") === "media") return void setTimeout(() => res.end(f.body), google_.slow);
    if (f) return json({ name: f.name, mimeType: f.mime, size: String(f.body.length) });
    json({});
  });
  /** `denies`: the member says no at Google. `slow`: how long a file takes to arrive. */
  const google_ = { denies: false, slow: 0 };
  await new Promise<void>((r) => google.listen(0, "127.0.0.1", () => r()));
  for (const k of o.keys) (WORLDS as Record<string, unknown>)[k] ??= () => ({ ...WORLDS.bare(), today: DAY });
  const br = await chromium().launch();
  let home = "";
  const app = await moneyApp(br, port, DAY, o.keys, {
    ...(o.on === false ? {} : { RN_GDRIVE: "1" }), ...READER, RN_BI: "1", RN_ASK: "1", RN_MONEY_SOW: "1", RN_CASES: "1", RN_EVIDENCE: "1", RN_GOOGLE: "1", RN_GOOGLE_VERIFIED: "1",
    GOOGLE_PICKER_KEY: "PICKER-KEY-test", GOOGLE_CLIENT_ID: "123456789012-made-up.apps.example", GOOGLE_CLIENT_SECRET: "secret-test", SLACK_CLIENT_ID: "1.2", SLACK_CLIENT_SECRET: "made-up",
    RN_SCAN_TEST: "1", RN_GOOGLE_API_TEST: `http://127.0.0.1:${(google.address() as AddressInfo).port}`,
  }, (dir) => {
    home = dir;
    // Members who have not been through set-up yet, and one name for everyone in the pictures.
    const f = path.join(dir, "intel.json"), j = JSON.parse(readFileSync(f, "utf8"));
    for (const k of o.fresh ?? []) (j.profiles[moneyMember(k)] = {}), delete j.billing?.members?.[moneyMember(k)];
    joinedWith113(j, o.keys.map(moneyMember));
    writeFileSync(f, JSON.stringify(j));
    const s = path.join(dir, "intel-seed.json"), k = JSON.parse(readFileSync(s, "utf8"));
    for (const m of k.members) if (o.keys.some((x) => moneyMember(x) === m.id)) {
      m.name = "Vera Tran";
      if (o.fresh?.some((x) => moneyMember(x) === m.id)) delete m.title;
    }
    // Companies to look at, so set-up has something to match.
    for (const name of ["Coppervale Health", "Norwood Dental", "Alderbrook Labs", "Juniper Field", "Kestrel Bio", "Harborline Data"])
      if (!k.companies.some((c: any) => c.fields.name === name)) k.companies.push({ id: `c_${name.slice(0, 5).toLowerCase()}`, fields: { name, website: `${name.toLowerCase().replaceAll(" ", "")}.example`, industry: "Healthcare", employees: "51-200", businessModel: "B2B", motion: "Sales-led", customerSize: "Mid-market", dealSize: "$15K–$50K", salesCycle: "30–90 days", hq: "Denver, CO" } });
    writeFileSync(s, JSON.stringify(k));
  });
  /** One member's own browser, at `w`. */
  const open = async (key: string, url: string, w = 1440, scale = 1) => {
    const ctx = await br.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, deviceScaleFactor: scale, timezoneId: "America/New_York", reducedMotion: "reduce", hasTouch: w < 600, isMobile: w < 600 });
    await ctx.addCookies([{ name: "rn_table", value: moneyToken(key), url: app.base }]);
    await ctx.route((u: URL) => !u.href.startsWith(app.base) && !/^(data|blob):/.test(u.href), (r: any) => (r.request().url().includes("google.com/js/api.js") ? r.fulfill({ contentType: "text/javascript", body: PICKER }) : r.request().url().startsWith("http://127.0.0.1:") ? r.continue() : r.abort()));
    await ctx.addInitScript(`globalThis.__name = (f) => f;${browserClock(DAY)}`);
    const p = await ctx.newPage();
    p.setDefaultTimeout(20_000);
    const asked: string[] = [];
    p.on("request", (r: any) => asked.push(new URL(r.url()).pathname));
    p.on("pageerror", (e: Error) => app.errors.push(`${key}: ${e.message}`));
    p.on("response", (r: any) => r.status() >= 500 && app.errors.push(`${key}: ${r.status()} ${r.url()}`));
    await p.goto(app.base + url, { waitUntil: "domcontentloaded" });
    return Object.assign(p, { asked }) as any;
  };
  /** In Google's picker: these files, or none (closed). */
  const pick = async (p: any, ids: string[]) => {
    await p.waitForSelector("#gp", { state: "attached", timeout: 30_000 });
    await p.evaluate(`__set.cb(${JSON.stringify(ids.length ? { action: "picked", docs: ids.map((id) => ({ id })) } : { action: "cancel" })})`);
    await p.waitForURL((u: URL) => !u.pathname.includes("/drive/"), { timeout: 30_000, waitUntil: "domcontentloaded" });
  };
  const stop = async () => {
    await app.stop();
    await br.close();
    google.close();
  };
  /** What is on file now. */
  const state = () => JSON.parse(readFileSync(path.join(home, "intel.json"), "utf8"));
  return { app, state, open, pick, google: google_, stop };
}
