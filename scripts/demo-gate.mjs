/**
 * What stands in front of the private test copy (scripts/demo.mjs loads it into the server with --import, before server.js):
 *
 *   IN      only a browser that opened the private link /demo/<key> once. Every page, picture and answer is 404 to anybody else.
 *   QUIET   every answer says noindex, nofollow.
 *   WHO     /demo/as signs the visitor in as Vera, the new member, the Free member or the CFO; /demo/over puts the world back.
 *   LOCKED  the server reaches nothing but itself and the copy's own database: no name is looked up, no page is fetched, no email leaves.
 *
 * Loaded only with RN_DEMO=1. Without it this file does nothing.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import dns from "node:dns";
import http from "node:http";
import net from "node:net";
import { syncBuiltinESMExports } from "node:module";
import { isMainThread } from "node:worker_threads";

// Whoever reads the log may go away: without this the server spins on its own error message and answers nobody.
for (const out of [process.stdout, process.stderr]) out.on("error", () => {});

/** The server's exit code that asks scripts/demo.mjs to put the world back. */
export const OVER = 86;
/** A secret word worked out from the copy's key. */
export const CHECK_WORD = (key, what) => createHmac("sha256", key).update(`word:${what}`).digest("base64url").slice(0, 32);
/** As lib/demo/start.ts demoToken. */
const tokenOf = (key, who) => `demo_${createHmac("sha256", key).update(`member:${who}`).digest("base64url").slice(0, 32)}`;
/** As lib/demo/world.ts DEMO_WHO. */
const WHO = ["vera", "fresh", "free", "dana"];

if (process.env.RN_DEMO === "1" && process.env.RN_DEMO_KEY) {
  lock();
  if (isMainThread) door(process.env.RN_DEMO_KEY);
}

/* ---------- nothing leaves ---------- */
function lock() {
  const own = new Set(["127.0.0.1", "::1", "localhost", "0.0.0.0", "::"]);
  let db = "";
  try {
    db = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).hostname : "";
  } catch {
    /* no database, then */
  }
  const inside = (host) => !host || own.has(String(host).toLowerCase()) || (!!db && String(host).toLowerCase() === db.toLowerCase());
  const refused = () => Object.assign(new Error("The test copy reaches nothing outside itself"), { code: "ECONNREFUSED", demo: true });
  const lookup = dns.lookup;
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    // connect(options), connect(port, host) and connect(path): Node hands the first two on as one list, sometimes already made.
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const o = first && typeof first === "object" ? first : { port: first, host: typeof args[1] === "string" ? args[1] : undefined };
    if (o.path || inside(o.host)) return connect.apply(this, args);
    process.nextTick(() => this.destroy(refused()));
    return this;
  };
  const back = (args) => {
    const cb = args.at(-1);
    if (typeof cb === "function") process.nextTick(cb, refused());
  };
  dns.lookup = function (host, ...rest) {
    return inside(host) ? lookup.call(dns, host, ...rest) : back(rest);
  };
  const plookup = dns.promises.lookup;
  dns.promises.lookup = (host, ...rest) => (inside(host) ? plookup.call(dns.promises, host, ...rest) : Promise.reject(refused()));
  for (const name of Object.keys(dns)) if (/^(resolve|reverse|lookupService)/.test(name) && typeof dns[name] === "function") dns[name] = (...args) => back(args);
  for (const name of Object.keys(dns.promises)) if (/^(resolve|reverse|lookupService)/.test(name) && typeof dns.promises[name] === "function") dns.promises[name] = () => Promise.reject(refused());
  for (const R of [dns.Resolver, dns.promises.Resolver])
    for (const name of ["resolve", "resolve4", "resolve6", "resolveAny", "resolveCaa", "resolveCname", "resolveMx", "resolveNaptr", "resolveNs", "resolvePtr", "resolveSoa", "resolveSrv", "resolveTxt", "reverse"])
      if (R?.prototype) R.prototype[name] = R === dns.Resolver ? (...args) => back(args) : () => Promise.reject(refused());
  syncBuiltinESMExports();
}

/* ---------- the way in ---------- */
function door(key) {
  const pass = CHECK_WORD(key, "pass");
  const up = `/demo/up/${CHECK_WORD(key, "up")}`;
  const same = (a, b) => {
    const [x, y] = [Buffer.from(String(a)), Buffer.from(String(b))];
    return x.length === y.length && timingSafeEqual(x, y);
  };
  const cookieOf = (req, name) => (req.headers.cookie ?? "").split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";
  const secure = (req) => (String(req.headers["x-forwarded-proto"] ?? "").split(",")[0].trim() === "https" ? "; Secure" : "");
  const MONTH = 30 * 86_400;
  const signIn = (req, who) => [
    `rn_table=${tokenOf(key, who)}; Path=/; Max-Age=${MONTH}; HttpOnly; SameSite=Lax${secure(req)}`,
    // Says who, for the switch on the page (app/DemoSwitch.tsx). It opens nothing.
    `demo_who=${who}; Path=/; Max-Age=${MONTH}; SameSite=Lax${secure(req)}`,
  ];
  const answer = (res, status, body, headers = {}) => {
    res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", ...headers });
    res.end(body);
    return true;
  };
  /**
   * The copy's own page between two people: what the browser kept of the last one goes, then Home opens. `wait`: "Start over" asks until the
   * server is back.
   */
  const between = (res, line, cookies, wait = false) => {
    const go = `try{localStorage.clear();sessionStorage.clear()}catch(e){}location.replace("/")`;
    const script = wait ? `var n=0;function ask(){fetch("/demo/ready",{cache:"no-store"}).then(function(r){if(!r.ok)throw 0;${go}}).catch(function(){n++<240&&setTimeout(ask,500)})}setTimeout(ask,1500)` : go;
    const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Test copy</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#FAF9F4;color:#0B1D18;font:600 22px/1.3 system-ui,sans-serif;text-align:center"><p style="max-width:20em;padding:16px">${line}</p><script>${script}</script></body></html>`;
    return answer(res, 200, page, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'", ...(cookies ? { "Set-Cookie": cookies } : {}), ...(wait ? { Connection: "close" } : {}) });
  };
  /** True when it answered the request itself. */
  function meet(req, res) {
    const write = res.writeHead;
    // Set again as the answer is written: a page's own headers can replace what was set before.
    res.writeHead = function (...args) {
      this.setHeader("X-Robots-Tag", "noindex, nofollow");
      return write.apply(this, args);
    };
    const at = (req.url ?? "/").split("?")[0];
    if (at === up) {
      req.url = "/api/health";
      return false;
    }
    if (req.method === "GET" && at.startsWith("/demo/") && same(at.slice(6), key))
      return between(res, "Opening the test copy.", [`demo_pass=${pass}; Path=/; Max-Age=${MONTH}; HttpOnly; SameSite=Lax${secure(req)}`, ...signIn(req, "vera")]);
    if (!same(cookieOf(req, "demo_pass"), pass)) return answer(res, 404, "Not found");
    if (!at.startsWith("/demo/")) return false;
    // The rest is the switch's own, from the copy's own pages only.
    if (at === "/demo/ready") return answer(res, 200, "ready");
    if (req.method !== "POST" || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) return answer(res, 404, "Not found");
    const who = at.slice("/demo/as/".length);
    if (at.startsWith("/demo/as/") && WHO.includes(who)) return between(res, "One moment.", signIn(req, who));
    if (at === "/demo/over") {
      between(res, "Putting the made-up world back. This takes a few seconds.", signIn(req, "vera"), true);
      setTimeout(() => process.exit(OVER), 150);
      return true;
    }
    return answer(res, 404, "Not found");
  }
  const emit = http.Server.prototype.emit;
  http.Server.prototype.emit = function (event, ...args) {
    if (event === "request" && meet(args[0], args[1])) return true;
    if (event === "upgrade") return args[1]?.destroy(), true;
    return emit.call(this, event, ...args);
  };
}
