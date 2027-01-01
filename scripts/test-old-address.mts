/**
 * Merlin's old address (lib/oldAddress.ts): the host's own address keeps answering after Merlin moved to RN_PUBLIC_URL.
 *   npx tsx scripts/test-old-address.mts      exits 1 on any failure
 *
 *  1. A page asked for there: 308 to the same path and query on RN_PUBLIC_URL, not kept by any cache. Sign-in, case,
 *     share and signing links arrive whole.
 *  2. What stays: the API, Next's files, files, anything but GET and HEAD, and every other host.
 *  3. A forged host only ever leads to RN_PUBLIC_URL, and never in a loop. No redirect without RN_PUBLIC_URL, with one
 *     that is not https, or with one that is a railway.app address.
 *  4. A request refused there says where Merlin is now, on every route with that refusal; elsewhere the words are as before.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 600)}`);
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-old-address-"));
const NEW = "https://merlin.example.com";
const OLD = "made-up-app.up.railway.app";
Object.assign(process.env, { RN_DATA_DIR: dir, RN_LOGO_LOOKUP: "off", RN_PUBLIC_URL: NEW });

try {
  const { NextRequest, NextResponse } = await import("next/server");
  const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
  const { middleware, config } = await import("../middleware");
  const { guarded } = await import("../lib/apiGuard");
  // As the server sees it: its own address in the url, the asked one in the headers.
  const ask = (p: string, h: Record<string, string> = { host: OLD }, method = "GET") => middleware(new NextRequest(`http://localhost:8080${p}`, { method, headers: { "x-forwarded-proto": "https", ...h } }));
  const to = (r: Response) => (r.status === 308 ? r.headers.get("location") : null);

  console.log("\n1. A page asked for on the old address");
  for (const p of ["/", "/?k=AbC_123-xyz", "/?p=network&open=a%20b%26c&x=%2Fpath%3Fq#", "/c/AbC_123-xyz", "/s/AbC_123-xyz", "/sign/AbC_123-xyz?from=mail&n=1", "/?ref=abc123&utm_source=a+b", "/rates/cmo", "/caf%C3%A9?q=%E2%9C%93"]) {
    const want = NEW + p.replace(/#$/, "");
    const r = ask(p);
    check(`${p} arrives whole`, to(r) === want, to(r));
  }
  const root = ask("/");
  check("it is a 308 that nothing keeps", root.status === 308 && root.headers.get("cache-control") === "no-store");
  check("HEAD goes too", to(ask("/data", { host: OLD }, "HEAD")) === `${NEW}/data`);
  check("the proxy's host header counts first, as publicOrigin reads it", to(ask("/", { host: "10.0.0.1:8080", "x-forwarded-host": `${OLD}, inner` })) === `${NEW}/`);
  check("a port, capitals or a last dot change nothing", [`${OLD}:443`, OLD.toUpperCase(), `${OLD}.`].every((host) => to(ask("/", { host })) === `${NEW}/`));
  check("a path that looks like another site stays a path", to(ask("//evil.example/x")) === `${NEW}//evil.example/x`, to(ask("//evil.example/x")));

  console.log("\n2. What stays");
  const seen = (url: string) => unstable_doesMiddlewareMatch({ config, nextConfig: {}, url });
  check("the API, Next's files and files never reach it", !["/api/health", "/api/paths", "/api/billing/webhook", "/api/integrations/slack/callback?code=1", "/_next/static/a.js", "/robots.txt", "/.well-known/oauth-authorization-server", "/merlin/hat.png"].some(seen));
  check("(pages do)", ["/", "/c/abc", "/s/abc", "/sign/abc", "/privacy"].every(seen));
  check("a POST to a page is left alone", ask("/", { host: OLD }, "POST").status === 200);
  check("Merlin's own address is left alone", ask("/?k=abc", { host: "merlin.example.com" }).status === 200);
  check("so is this computer, and any other host", ["localhost:3000", "other.example.com", "up.railway.app", "up.railway.app.evil.example", "xup.railway.app"].every((host) => ask("/", { host }).status === 200));

  console.log("\n3. Forged hosts, loops and settings");
  const forged = [{ host: "evil.up.railway.app" }, { host: OLD, "x-forwarded-host": "evil.up.railway.app" }, { host: OLD, "x-forwarded-host": "evil.example" }, { host: "evil.example", "x-forwarded-host": OLD }, { host: `evil.example/${OLD}` }, { host: `evil.example@${OLD}` }];
  check("a forged host never becomes the place to go", forged.every((h) => [null, `${NEW}/x`].includes(to(ask("/x", h)))), forged.map((h) => to(ask("/x", h))));
  check("already on Merlin's address by either header: no redirect, so no loop", ask("/", { host: "merlin.example.com", "x-forwarded-host": OLD }).status === 200 && ask("/", { host: OLD, "x-forwarded-host": "merlin.example.com" }).status === 200);
  const withUrl = <T,>(v: string | undefined, f: () => T): T => {
    if (v === undefined) delete process.env.RN_PUBLIC_URL;
    else process.env.RN_PUBLIC_URL = v;
    try {
      return f();
    } finally {
      process.env.RN_PUBLIC_URL = NEW;
    }
  };
  for (const v of [undefined, "", "  ", "merlin.example.com", "http://merlin.example.com", `https://${OLD}`, "https://other.up.railway.app/", "https://thing.railway.app", "not an address"])
    check(`RN_PUBLIC_URL ${v === undefined ? "unset" : JSON.stringify(v)}: no redirect`, withUrl(v, () => ask("/?k=abc")).status === 200);
  check("a last slash on RN_PUBLIC_URL adds nothing", withUrl(`${NEW}/`, () => to(ask("/c/abc"))) === `${NEW}/c/abc`);

  console.log("\n4. A tab still open on the old address");
  const SAY = "Open Merlin at merlin.example.com, then try again.";
  const WAS = "That request didn't come from a Merlin page. Reload the page and try again.";
  const files = readdirSync("app/api", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith("route.ts") && readFileSync(path.join("app/api", f), "utf8").includes("didn't come from a Merlin page"));
  check("(the routes with that refusal were found)", files.length >= 20, files.length);
  const post = async (f: string, host: string, origin: string) => {
    const route = (await import(path.resolve("app/api", f))) as { POST: (r: unknown, c: unknown) => Promise<Response> };
    const req = new NextRequest(`http://localhost:8080/api/${path.dirname(f)}`, { method: "POST", headers: { host, origin, "x-forwarded-proto": "https", "content-type": "application/json" }, body: "{}" });
    const r = await route.POST(req, { params: Promise.resolve({ op: "start" }) });
    return { status: r.status, error: ((await r.json().catch(() => ({}))) as { error?: string }).error, type: r.headers.get("content-type") ?? "" };
  };
  for (const f of files) {
    const there = await post(f, OLD, `https://${OLD}`);
    // Some routes are off here and answer before they look at where a request came from.
    if (there.error !== SAY) check(`${path.dirname(f)}: off here, and says nothing of its own`, there.status !== 403 || there.error !== WAS, there);
    else check(`${path.dirname(f)}: 403, and where to go`, there.status === 403 && there.type.includes("json"), there);
  }
  const paths = await post("paths/route.ts", OLD, `https://${OLD}`);
  check("Warm paths, where it was found", paths.status === 403 && paths.error === SAY, paths);
  const other = await post("paths/route.ts", "merlin.example.com", "https://evil.example");
  check("another site's page on Merlin's address hears the same as before", other.status === 403 && other.error === WAS, other);
  process.env.RN_PUBLIC_URL = `https://x.up.railway.app`;
  const none = await post("paths/route.ts", OLD, `https://${OLD}`);
  process.env.RN_PUBLIC_URL = NEW;
  check("no better address to name: the words are as before", none.error === WAS, none);
  const no = NextResponse.json({ error: "Not yours." }, { status: 403 });
  const kept = await guarded(async (_r: Request) => no)(new Request(`https://${OLD}/api/x`, { method: "POST", headers: { host: OLD } }));
  check("any other 403 is returned as it came", kept === no);
} catch (e) {
  failed++;
  console.log(`FAIL the suite stopped: ${(e as Error).stack ?? e}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
