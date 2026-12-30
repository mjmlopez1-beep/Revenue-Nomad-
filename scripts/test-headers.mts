/**
 * The Referrer-Policy of Merlin's addresses, as a built server sends it (next.config.ts), and what a real browser then says about the
 * page before. A route's own header is not proof: the one for every address wins over it. Needs a build.
 *
 *   npm run build && npx tsx scripts/test-headers.mts        exits 1 on any failure
 */
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { check, count, findPlaywright, newDir, say, startApp, tok, writeData } from "./pulseRig.mts";

const dir = newDir("headers");
writeData(dir);
const app = await startApp(Number(process.env.HEADERS_PORT ?? 5961), dir, 0, { RN_PULSE: "1" });
const X = "made-up-link-value-0123456789";
try {
  say("\n1. As served");
  const want: [string, string[]][] = [
    ["strict-origin-when-cross-origin", ["/", "/privacy", "/api/health"]],
    ["strict-origin", [`/?k=${X}`, `/?k=${X}&p=messages`, `/?p=pods&join=a&link=${X}`, `/claim/${X}`, `/claim/${X}?k=${X}`, `/c/${X}`, `/i/${X}`, `/l/${X}`, `/s/${X}`, `/sign/${X}`, `/signed/${X}`, `/oauth/consent?x=${X}`, `/api/pulse/stop?t=${X}`, `/api/grow/stop?i=${X}`, `/api/claim-mail/stop?i=${X}`, `/api/table/unsubscribe?m=a&s=${X}`, `/api/integrations/google/drive/page?k=${X}`]],
    ["no-referrer", [`/api/go?m=a&t=${X}&to=/`, `/api/radar/go?m=a&s=${X}&to=/`, `/api/account/restore?k=${X}`, `/api/oauth/authorize?state=${X}`, ...["google", "slack", "clay", "granola"].map((b) => `/api/integrations/${b}/callback?code=${X}&state=${X}`), ...["clay/start", "granola/start"].map((b) => `/api/integrations/${b}`)]],
  ];
  for (const [policy, all] of want)
    for (const at of all) {
      const r = await fetch(`${app.base}${at}`, { redirect: "manual", headers: { cookie: `rn_table=${tok("vera")}` } });
      const got = r.headers.get("referrer-policy");
      check(`${at.replaceAll(X, "…")} (${r.status}): ${policy}`, got === policy, got);
    }

  say("\n2. In a browser");
  /** Another website. */
  const seen: (string | undefined)[] = [];
  const other = createServer((q, r) => (seen.push(q.headers.referer), r.writeHead(200, { "content-type": "text/html" }).end("<p>Another website</p>")));
  await new Promise<void>((r) => other.listen(0, "127.0.0.1", r));
  // "localhost" and not 127.0.0.1: a site of its own to the browser.
  const there = `http://localhost:${(other.address() as AddressInfo).port}/`;
  /** Merlin's server through a door that writes down what each request says of the page before it: what is really sent, not what the browser's tools report. */
  const told: { url: string; from: string }[] = [];
  const door = createServer((q, r) => {
    told.push({ url: q.url ?? "", from: q.headers.referer ?? "" });
    q.pipe(request(`${app.base}${q.url}`, { method: q.method, headers: q.headers }, (a) => (r.writeHead(a.statusCode ?? 502, a.headers), a.pipe(r))).on("error", () => r.destroy()));
  });
  await new Promise<void>((r) => door.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(door.address() as AddressInfo).port}`;
  const pw = findPlaywright();
  if (!pw) throw new Error("This check needs a browser (playwright).");
  const { chromium } = pw;
  const b = await chromium.launch();
  for (const at of [`/?k=${X}`, `/claim/${X}`, `/s/${X}`, `/sign/${X}`, `/api/grow/stop?i=${X}`]) {
    const name = at.replaceAll(X, "…");
    const p = await (await b.newContext()).newPage();
    told.length = 0;
    await p.goto(`${base}${at}`, { waitUntil: "load" });
    await p.waitForTimeout(800);
    const own = [...told];
    seen.length = 0;
    await Promise.all([p.waitForURL(there), p.evaluate((u) => { const a = document.createElement("a"); a.href = u; document.body.append(a); a.click(); }, there)]);
    check(`${name}: another website is told Merlin's name at most`, seen.length > 0 && seen.every((x) => !x || x === `${base}/`), seen);
    const mine = own.filter((x) => x.from.includes(X));
    check(`${name}: nor do Merlin's own requests repeat the address`, own.length > 1 && !mine.length, `${mine.length} of ${own.length}: ${mine.map((x) => x.url).join(", ")}`);
    await p.context().close();
  }
  await b.close();
  other.close();
  door.close();
} finally {
  await app.stop();
}
console.log(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
