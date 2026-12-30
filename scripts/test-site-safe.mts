/**
 * A member's website connection can't be mixed up, replaced from outside, or leave anything behind (lib/site, RN_SITE_CONNECT). On a
 * made-up Webflow and a made-up WordPress (scripts/siteRig.mts): nothing leaves the machine.
 *
 *   npx tsx scripts/test-site-safe.mts        exits 1 on any failure
 *
 *  1. The start is Merlin's own page's to ask, for every builder.
 *  2. Each key is ended at the builder it is from, and nowhere else.
 *  3. A second website waits until the first is disconnected. Connecting twice never ends the key in use.
 *  4. Disconnect leaves nothing on the page.
 *  5. RN_SITE_ONLY names every address of the website it lets in.
 *  6. The WordPress password in the return address: never in the path, the log, the next address or a Referer.
 */
import { writeFileSync } from "node:fs";
import { createServer, get } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { catchLog, check, count, logged, newDir, ownEnv, say, tok, writeData } from "./pulseRig.mts";
import { SITE_2, SITE_ID, madeUpWebflow, madeUpWordpress } from "./siteRig.mts";

const HOME = "https://post.example.com";
const NAV = (more: string) => `<!doctype html><html><head><link rel="stylesheet" href="/wp-content/a.css"></head><body><header><nav>${more}</nav></header></body></html>`;
let wp: ReturnType<typeof madeUpWordpress>;
/** What www.quillfern.example shows while it is a Webflow website. */
let page: null | (() => string) = null;
const site = createServer((req, res) => {
  if (page && req.url !== "/robots.txt") return void res.writeHead(200, { "content-type": "text/html" }).end(page());
  if (/quillfern\.example/.test(req.headers.host ?? "")) return void wp.handle(req, res);
  res.writeHead(404).end();
});
await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
const port = String((site.address() as AddressInfo).port);
const HOST = `http://quillfern.example:${port}`;
const newWp = (set: object = {}) => (wp = Object.assign(madeUpWordpress(HOST, (m, head) => NAV(head + m.map((x) => `<a href="${x.u}">${x.t}</a>`).join(""))), set));
newWp();
const w = await madeUpWebflow((s) => `<html><body>${s}</body></html>`);
/* Every address of the made-up Webflow a key was sent to end at, with that key. */
const ended = () => w.bodies.filter((x) => /revoke/.test(x.at)).map((x) => String(x.body.access_token));

const dir = newDir("site-safe");
const dns = path.join(dir, "dns.cjs");
writeFileSync(dns, `const d = require("node:dns/promises"); const was = d.lookup; d.lookup = (h, o) => (/\\.example$/.test(h) ? Promise.resolve(o && o.all ? [{ address: "127.0.0.1", family: 4 }] : { address: "127.0.0.1", family: 4 }) : was(h, o)); require("node:module").syncBuiltinESMExports();`);
createRequire(import.meta.url)(dns);
writeData(dir);
ownEnv(dir);
for (const k of ["RN_SITE_ONLY", "RN_VISITORS"]) delete process.env[k];
Object.assign(process.env, { RN_CASES: "1", RN_CASE_PAGES: "1", RN_SITE_CONNECT: "1", RN_SITE_WORDPRESS: "1", RN_WEBFLOW_FAKE: w.base, WEBFLOW_CLIENT_ID: "made-up-client", WEBFLOW_CLIENT_SECRET: "made-up-secret", RN_ABOUT_TEST_PORT: port });
catchLog();
const T = await import("../lib/table");
const C = await import("../lib/cases/store");
const P = await import("../lib/proof/store");
const S = await import("../lib/site/store");
const API = await import("../app/api/integrations/site/[op]/route");
const BACK = { webflow: await import("../app/api/integrations/webflow/callback/route"), wordpress: await import("../app/api/integrations/wordpress/callback/route") };
const { NextRequest } = await import("next/server");
type Route = (r: unknown, c?: unknown) => Promise<Response>;
type B = keyof typeof BACK;
const V = tok("vera");
const refused = async (p: Promise<unknown>) => p.then(() => null, (e: { status?: number; why?: string }) => e);
const conn = async () => (await T.loadState()).proof?.by.mem_vera?.site;
const clear = () => T.tableInternals.mutate((s) => void delete s.proof!.by.mem_vera.site);

/** The start as a page asks for it. `from`: that page's own address, or null when the browser says none. */
async function start(b: string, from: string | null = HOME, at = "quillfern.example") {
  const r = await (API.POST as unknown as Route)(
    new NextRequest(`${HOME}/api/integrations/site/start`, { method: "POST", headers: { cookie: `rn_table=${V}`, "content-type": "application/json", ...(from ? { origin: from } : {}) }, body: JSON.stringify({ builder: b, site: at }) }),
    { params: Promise.resolve({ op: "start" }) },
  );
  const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
  return { status: r.status, url: j.url ?? "", error: j.error ?? "", cookie: /rn_site=([^;]+)/.exec(r.headers.get("set-cookie") ?? "")?.[1] ?? "" };
}
/** Through the yes page: the address the builder sends the member back to. */
async function agree(b: B, url: string): Promise<string> {
  if (b === "webflow") return `${HOME}/api/integrations/webflow/callback?code=good-code&state=${new URL(url).searchParams.get("state")}`;
  return new Promise((ok, no) => get(url.replace(HOST, `http://127.0.0.1:${port}`), { headers: { host: "quillfern.example" } }, (r) => (r.resume(), ok(r.headers.location ?? ""))).on("error", no));
}
const land = (b: B, to: string, cookie: string, more: Record<string, string> = {}, who = `rn_table=${V}; `) => (BACK[b].GET as unknown as Route)(new NextRequest(to, { headers: { cookie: `${who}rn_site=${cookie}`, ...more } }));
const saidOf = (r: Response) => /site=(\w+)/.exec(r.headers.get("location") ?? "")?.[1] ?? String(r.status);
/** Straight to the store, so what the routes refuse first can be tried behind them too. */
const opened = (b: B) => S.startSite(V, b, "quillfern.example", HOME);
async function yes(b: B, s?: { url: string; cookie: string }) {
  const x = s ?? (await opened(b));
  return saidOf(await land(b, await agree(b, x.url), x.cookie));
}
const sure = async (name: string, work: () => Promise<unknown>) => {
  try {
    const x = await work();
    check(name, x === true, x);
  } catch (e) {
    check(name, false, e instanceof Error ? e.message : e);
  }
};

const { id: study } = await C.saveStudy(V, { client: { name: "Birchwell Software", site: "birchwell.example" }, role: "Fractional VP Sales", start: "2025-03", end: "2025-12", wrong: ["Founders closed every deal"], did: ["Hired two reps"], nums: [{ k: "Win rate", before: "18%", after: "31%", src: { kind: "crm" } }] } as never, {});
await C.readyStudy(V, study, {});
await P.publish(V, study, {});
await P.publishHome(V, {});

say("\n1. Who may start");
for (const b of ["webflow", "wordpress", "lovable", "wix"]) {
  await sure(`${b}: a link on another website starts nothing`, async () => {
    const r = await (API.GET as unknown as Route)(new NextRequest(`${HOME}/api/integrations/site/start?builder=${b}&site=quillfern.example`, { headers: { cookie: `rn_table=${V}`, "sec-fetch-site": "cross-site", referer: "https://elsewhere.example/" } }), { params: Promise.resolve({ op: "start" }) });
    return !r.headers.get("set-cookie") && !/authorize|installer/.test(r.headers.get("location") ?? "");
  });
  await sure(`${b}: nor does a form there, or a request that doesn't say where it is from`, async () => {
    const all = [await start(b, "https://elsewhere.example"), await start(b, "null"), await start(b, null)];
    return all.every((x) => x.status === 403 && !x.url && !x.cookie) || all;
  });
}
await sure("Merlin's own page starts it, and gets the builder's address", async () => ((x) => (x.status === 200 && x.url.startsWith(`${w.base}/oauth/authorize?`) && !!x.cookie) || x)(await start("webflow")));
await sure("a website that can't be connected is said in words", async () => ((x) => (x.status === 409 && x.error === "Your website didn’t let Merlin connect.") || x)(await start("wordpress", HOME, "larkfield.example")));

say("\n2. Each key ends where it is from");
await sure("Webflow, then WordPress: Webflow is sent its own key and never the password", async () => {
  await yes("webflow");
  const n = w.bodies.length;
  const is = await yes("wordpress");
  const sent = JSON.stringify(w.bodies.slice(n));
  return (is === "connected" && (await conn())?.builder === "wordpress" && ended().join() === "key-1-made-up" && !w.keys.size && !/EFGH|vera/.test(sent)) || { is, sent, keys: [...w.keys] };
});
await sure("and back: the password is deleted at WordPress, Webflow is sent nothing of it", async () => {
  const n = w.bodies.length;
  const is = await yes("webflow");
  return (is === "connected" && wp.revoked && w.keys.size === 1 && !/EFGH|vera/.test(JSON.stringify(w.bodies.slice(n)))) || { is, revoked: wp.revoked, keys: [...w.keys] };
});

say("\n3. One website at a time");
const first = "Disconnect www.quillfern.example first.";
await S.putSite(V, HOME);
await S.publishSite(V, HOME);
await sure("the script is on the first website: the start says what to do", async () => ((x, y) => (x.status === 409 && x.error === first && y.error === first && !x.cookie) || [x, y])(await start("webflow"), await start("wordpress")));
await sure("a yes that comes back late for a second website: refused, and the first stays as it was", async () => {
  const c = (await conn())!;
  // The yes page was opened before the first was connected.
  await clear();
  const late = await opened("webflow");
  await T.tableInternals.mutate((s) => void (s.proof!.by.mem_vera.site = c));
  w.sites = [SITE_2];
  const is = await yes("webflow", late);
  w.sites = [SITE_ID];
  const now = await conn();
  return (is === "first" && now?.site?.id === SITE_ID && now.keys === c.keys && !!now.put && w.live.some((x) => /^merlin/.test(x.id))) || { is, id: now?.site?.id };
});
await sure("a yes at another builder too: refused, and the password it made is deleted", async () => {
  newWp();
  const c = (await conn())!;
  await clear();
  const late = await opened("wordpress");
  await T.tableInternals.mutate((s) => void (s.proof!.by.mem_vera.site = c));
  const is = await yes("wordpress", late);
  return (is === "first" && wp.revoked && (await conn())?.builder === "webflow") || { is, revoked: wp.revoked };
});
await sure("its key ends at Webflow: the website is not forgotten while the link is public", async () => {
  const c = (await conn())!;
  const alive = [...w.keys];
  w.keys.clear();
  const no = await refused(S.publishSite(V, HOME));
  const v = await S.siteView(V, HOME);
  const other = await start("wordpress");
  const late = await opened("webflow");
  w.sites = [SITE_2];
  const second = await yes("webflow", late);
  w.sites = [SITE_ID];
  const kept = await conn();
  const again = await yes("webflow");
  const now = await conn();
  const ok = no?.status === 409 && v.at?.ended === "up" && v.at.url === c.site!.url && other.error === first && second === "first" && kept?.site?.id === SITE_ID && !!kept?.put && again === "connected" && !now?.ended && now?.keys !== c.keys && JSON.stringify(now?.put) === JSON.stringify(c.put);
  return ok || { no: no?.status, at: v.at, other, second, again, now, alive };
});
await sure("disconnected after it ended: said that the link is still there", async () => {
  const c = structuredClone((await conn())!);
  const keys = [...w.keys];
  w.keys.clear();
  await refused(S.publishSite(V, HOME));
  const off = await S.offSite(V, HOME);
  keys.forEach((k) => w.keys.add(k));
  await T.tableInternals.mutate((s) => void (s.proof!.by.mem_vera.site = c));
  return (off.left === "Webflow" && !off.at) || off;
});
await sure("disconnected: every key Merlin got is ended, and the second can be connected", async () => {
  const off = await S.offSite(V, HOME);
  const left = [...w.keys];
  w.sites = [SITE_2];
  const is = await yes("webflow");
  const at = (await conn())?.site?.id;
  await S.offSite(V, HOME);
  w.sites = [SITE_ID];
  return (!off.at && !left.length && !w.live.some((x) => /^merlin/.test(x.id)) && is === "connected" && at === SITE_2) || { left, is, at };
});
// Webflow doesn't say whether ending one key ends the others the same person gave. Here it does.
w.whole = true;
await sure("connected twice, where ending one key ends them all: the key in use still works", async () => {
  const [a, b] = [await yes("webflow"), await yes("webflow")];
  const put = await S.putSite(V, HOME);
  return (a === "connected" && b === "connected" && put.at?.step === "publish") || { a, b, at: put.at };
});
await sure("connected twice with the link already there: the link and what is known of it stay", async () => {
  await S.publishSite(V, HOME);
  const c = (await conn())!;
  await clear();
  const late = await opened("webflow");
  await T.tableInternals.mutate((s) => void (s.proof!.by.mem_vera.site = c));
  const is = await yes("webflow", late);
  const now = await conn();
  return (is === "connected" && JSON.stringify(now?.put) === JSON.stringify(c.put) && now?.upAt === c.upAt && !!(await S.putSite(V, HOME)).at?.url) || { is, now };
});
await sure("a yes for a website that isn't let in leaves the one in use working", async () => {
  await clear();
  await yes("webflow");
  process.env.RN_SITE_ONLY = "larkfield.example";
  const is = await yes("webflow");
  delete process.env.RN_SITE_ONLY;
  return (is === "failed" && (await S.putSite(V, HOME)).at?.step === "publish") || { is, at: (await S.siteView(V, HOME)).at };
});
await sure("disconnected: none of those keys is left there", async () => (await S.offSite(V, HOME), !w.keys.size || [...w.keys]));
await sure("account closed after connecting twice: none is left either", async () => {
  await yes("webflow");
  await yes("webflow");
  await T.tableInternals.mutate((s) => S.forgetSiteIn(s, "mem_vera"));
  await new Promise((r) => setTimeout(r, 300));
  return (!w.keys.size && !(await conn())) || [...w.keys];
});
w.whole = false;

say("\n4. Disconnect leaves nothing on the page");
page = () => `<html><body>${w.live.map((x) => `<script src="https://cdn.example/${x.id}-1.0.0.js"></script>`).join("")}</body></html>`;
await sure("published in Webflow by the member, without a word to Merlin: off means off", async () => {
  await yes("webflow");
  await S.putSite(V, HOME);
  w.live = [...w.applied];
  await S.offSite(V, HOME);
  return !w.live.some((x) => /^merlin/.test(x.id)) || w.live;
});
await sure("never public: nothing of the member's is published for it", async () => {
  await yes("webflow");
  await S.putSite(V, HOME);
  const n = w.publishes;
  await S.offSite(V, HOME);
  return w.publishes === n && !w.applied.some((x) => /^merlin/.test(x.id));
});
await sure("the key was ended at Webflow first: the member is told the link is still there", async () => {
  await yes("webflow");
  await S.putSite(V, HOME);
  await S.publishSite(V, HOME);
  w.keys.clear();
  const off = (await S.offSite(V, HOME)) as { at: unknown; left?: string };
  w.applied = w.live = [];
  return (!off.at && off.left === "Webflow") || off;
});
page = null;
await sure("WordPress: the link goes after the editor wrote it again its own way", async () => {
  newWp({ block: true });
  const was = wp.nav.raw;
  await yes("wordpress");
  const v = await S.putSite(V, HOME);
  if (!wp.nav.raw.includes(v.link)) return "never added";
  wp.nav.raw = wp.nav.raw.replace(/<!-- wp:navigation-link \{"label":"Case studies".*$/, `<!-- wp:navigation-link {"className":"is-new","label":"Case studies","url":"${v.link}","kind":"custom","isTopLevelLink":true} /-->`);
  await S.putSite(V, HOME);
  const twice = wp.nav.raw.split(v.link).length - 1;
  await S.offSite(V, HOME);
  return (twice === 1 && !wp.nav.raw.includes(v.link) && wp.nav.raw.trim() === was.trim()) || { twice, raw: wp.nav.raw };
});

say("\n5. RN_SITE_ONLY");
const only = async (x: string) => {
  process.env.RN_SITE_ONLY = x;
  const is = await yes("webflow");
  delete process.env.RN_SITE_ONLY;
  if (is === "connected") await S.offSite(V, HOME);
  return is;
};
await sure("one of the website's two addresses is not enough", async () => (await only("quillfern.webflow.io")) === "failed" && (await only("www.quillfern.example")) === "failed");
await sure("and the log says how many are missing, never which", async () => logged.some((x) => /RN_SITE_ONLY leaves out 1 of 2 addresses/.test(x)) || logged.slice(-3));
for (const x of [",", "https://", " , / ", "http://,https://"]) await sure(`set to "${x}", which names no address, it lets nobody in`, async () => (await only(x)) === "failed");
await sure("spaces alone are not set", async () => (await only("  ")) === "connected");
await sure("both are, however they are typed", async () => (await only(" https://WWW.quillfern.example/ , quillfern.webflow.io")) === "connected");

say("\n6. The password in the return address");
{
  newWp();
  const s = await opened("wordpress");
  const to = await agree("wordpress", s.url);
  const clean = (r: Response) => !/EFGH|password|user_login/.test(JSON.stringify([...r.headers])) && (r.headers.get("referrer-policy") ?? "") === "no-referrer";
  await sure("it comes back after the question mark, never in the path", async () => new URL(to).searchParams.get("password") === wp.PASS && !/EFGH|%20/.test(new URL(to).pathname));
  const all: [string, () => Promise<Response>][] = [
    ["signed out", () => land("wordpress", to, s.cookie, {}, "")],
    ["with no cookie of the start", () => land("wordpress", to, "")],
    ["with the switch off", async () => { delete process.env.RN_SITE_CONNECT; const r = await land("wordpress", to, s.cookie); process.env.RN_SITE_CONNECT = "1"; return r; }],
    ["when Merlin's own code breaks", async () => {
      // The website answers with something no code expects.
      const was = wp.handle;
      wp.handle = async (_q, r) => void r.writeHead(200, { "content-type": "application/json" }).end("null");
      const r = await land("wordpress", to, s.cookie).finally(() => void (wp.handle = was));
      return r;
    }],
  ];
  for (const [when, go] of all) await sure(`${when}: nothing carries it on`, async () => ((r) => ((r.status === 303 || r.status === 404) && clean(r)) || [r.status, [...r.headers]])(await go()));
  const s2 = await opened("wordpress");
  await sure("connected: the same", async () => ((r) => (saidOf(r) === "connected" && clean(r)) || saidOf(r))(await land("wordpress", await agree("wordpress", s2.url), s2.cookie)));
  const { slowRequest } = await import("../lib/slow");
  slowRequest("GET", new URL(to).pathname, [...new URL(to).searchParams.keys()], 60_000, 303);
  const { pathKey } = await import("../lib/errorRate");
  await sure("a slow answer and an error are logged by the path alone", async () => logged.some((x) => /slow/.test(x) && /wordpress/.test(x)) && !/\?|EFGH/.test(pathKey(to.replace(HOME, ""))));
  const b64 = Buffer.from(`vera:${wp.PASS}`).toString("base64").slice(0, 20);
  await sure("nothing of any key, password or website is in the log", async () => ((x) => !x.length || x)(logged.filter((l) => /EFGH|quillfern|fernhollow|-made-up|made-up-secret|g1\./i.test(l) || l.includes(b64))));
}

await w.stop();
site.close();
console.log(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
