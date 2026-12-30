/** A made-up Webflow on this machine: its yes page, its Data API as far as Merlin uses it, and the website it publishes. */
import { createHash, createHmac } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

export const SITE_ID = "a1".repeat(12);
export const SITE_2 = "b2".repeat(12);
const DOMAIN = "c3".repeat(12);
type Script = { id: string; version: string; location: string };
export async function madeUpWebflow(page: (scripts: string) => string) {
  const w = {
    base: "",
    /** Every address asked, as "GET /v2/sites". */
    asked: [] as string[],
    bodies: [] as { at: string; body: Record<string, unknown> }[],
    keys: new Set<string>(),
    codes: new Set<string>(["good-code"]),
    sites: [SITE_ID],
    /** The next answer to this path is this status, with these words. */
    fail: null as null | { at: RegExp; status: number; body?: unknown },
    registered: [] as { id: string; displayName: string; version: string; sourceCode: string }[],
    applied: [{ id: "someoneelses", version: "2.0.0", location: "header" }] as Script[],
    live: [] as Script[],
    publishes: 0,
    /** Ending one key ends every key here. */
    whole: false,
    n: 0,
  };
  const read = async (req: IncomingMessage) => {
    let t = "";
    for await (const x of req) t += x;
    try {
      return JSON.parse(t || "{}") as Record<string, unknown>;
    } catch {
      return {};
    }
  };
  const codeOf = (l: Script[]) => l.map((x) => `<script>${w.registered.find((r) => r.id === x.id && r.version === x.version)?.sourceCode ?? ""}</script>`).join("");
  const server = createServer(async (req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    if (u.pathname === "/public") return void res.writeHead(200, { "content-type": "text/html" }).end(page(codeOf(w.live)));
    if (u.pathname === "/oauth/authorize") return void res.writeHead(302, { location: `${u.searchParams.get("redirect_uri")}?code=good-code&state=${u.searchParams.get("state")}` }).end();
    const body = await read(req);
    const at = `${req.method} ${u.pathname}`;
    w.asked.push(at);
    w.bodies.push({ at, body });
    const say = (status: number, x: unknown) => void res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(x));
    if (w.fail?.at.test(at)) {
      const f = w.fail;
      w.fail = null;
      return say(f.status, f.body ?? { code: "error", message: "no" });
    }
    if (at === "POST /oauth/access_token") {
      if (!w.codes.has(String(body.code)) || body.client_secret !== "made-up-secret") return say(400, { error: "invalid_grant" });
      const key = `key-${++w.n}-made-up`;
      w.keys.add(key);
      return say(200, { access_token: key, token_type: "bearer", scope: "sites:read" });
    }
    if (at === "POST /oauth/revoke_authorization") {
      const did = w.keys.delete(String(body.access_token));
      if (did && w.whole) w.keys.clear();
      return say(200, { did_revoke: did });
    }
    if (!w.keys.has((req.headers.authorization ?? "").replace("Bearer ", ""))) return say(401, { code: "not_authorized", message: "Request not authorized" });
    if (at === "GET /v2/sites") {
      const day = "2026-12-01T00:00:00.000Z";
      return say(200, { sites: w.sites.map((id, i) => ({ id, displayName: i ? "Fernhollow Works" : "Quillfern Advisory", shortName: i ? "fernhollow" : "quillfern", lastPublished: day, lastUpdated: day, customDomains: i ? [] : [{ id: DOMAIN, url: "www.quillfern.example", lastPublished: day }, { id: "d4".repeat(12), url: "new.quillfern.example", lastPublished: null }] })) });
    }
    const m = /^(\w+) \/v2\/sites\/([0-9a-f]{24})\/(.+)$/.exec(at);
    if (!m || !w.sites.includes(m[2])) return say(404, { code: "resource_not_found" });
    const what = `${m[1]} ${m[3]}`;
    if (what === "GET registered_scripts") return say(200, { registeredScripts: w.registered.map(({ sourceCode: _s, ...x }) => x) });
    if (what === "GET custom_code") return w.applied.length ? say(200, { scripts: w.applied }) : say(404, { code: "resource_not_found", message: "No custom code" });
    if (what === "POST registered_scripts/inline") {
      const x = body as { displayName: string; version: string; sourceCode: string };
      if (!/^[A-Za-z0-9]{1,50}$/.test(x.displayName) || x.sourceCode.length > 2000) return say(400, { code: "validation_error" });
      if (w.registered.some((r) => r.displayName === x.displayName && r.version === x.version)) return say(409, { code: "duplicate" });
      const row = { ...x, id: x.displayName.toLowerCase() };
      w.registered.push(row);
      return say(201, { id: row.id, displayName: x.displayName, version: x.version });
    }
    if (what === "PUT custom_code") return (w.applied = body.scripts as Script[]), say(200, { scripts: w.applied });
    if (what === "DELETE custom_code") return (w.applied = []), void res.writeHead(204).end();
    if (what === "POST publish") return w.publishes++, (w.live = [...w.applied]), say(202, { customDomains: body.customDomains, publishToWebflowSubdomain: body.publishToWebflowSubdomain });
    return say(404, { code: "route_not_found" });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  w.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return Object.assign(w, { DOMAIN, stop: () => new Promise<void>((r) => server.close(() => r())) });
}

/**
 * A made-up WordPress: its yes page, the REST addresses Merlin may ask, and the page it shows. `handle` answers a request to it, and says
 * no to every other address, so a test sees what was asked.
 */
export function madeUpWordpress(home: string, page: (menu: { t: string; u: string }[], head: string) => string) {
  const PASS = "abcd EFGH 1234 ijkl MNOP 5678";
  type Item = { id: number; title: string; url: string; at: number; parent: number };
  const w = {
    asked: [] as string[],
    PASS,
    block: false,
    admin: true,
    yes: true,
    revoked: false,
    /** The theme's places, each with the menu in it. */
    places: { primary: { name: "primary", description: "Primary Menu", menu: 3 }, footer: { name: "footer", description: "Footer Menu", menu: 4 } } as Record<string, { name: string; description: string; menu: number }>,
    items: [{ id: 11, title: "Services", url: `${home}/services`, at: 1, parent: 0 }, { id: 12, title: "Team", url: `${home}/team`, at: 2, parent: 11 }, { id: 13, title: "About", url: `${home}/about`, at: 3, parent: 0 }] as Item[],
    nav: { id: 21, raw: `<!-- wp:navigation-link {"label":"Services","url":"${home}/services"} /-->\n<!-- wp:page-list /-->` },
    header: `<!-- wp:group --><!-- wp:navigation {"ref":21,"overlayMenu":"mobile"} /--><!-- /wp:group -->`,
    navs: 1,
    head: "",
    n: 100,
  };
  const shown = () => (w.block ? [...w.nav.raw.matchAll(/navigation-link (\{.*?\}) \/-->/g)].map((m) => JSON.parse(m[1]) as { label: string; url: string }).map((x) => ({ t: x.label, u: x.url })) : w.items.filter((x) => !x.parent).sort((a, b) => a.at - b.at).map((x) => ({ t: x.title, u: x.url })));
  const handle = async (req: IncomingMessage, res: import("node:http").ServerResponse): Promise<void> => {
    const u = new URL(req.url ?? "/", home);
    const say = (status: number, x: unknown) => void res.writeHead(status, { "content-type": "application/json; charset=UTF-8" }).end(JSON.stringify(x));
    if (u.pathname === "/robots.txt") return void res.writeHead(404).end();
    if (u.pathname === "/wp-admin/authorize-application.php") {
      const to = new URL(u.searchParams.get(w.yes ? "success_url" : "reject_url")!);
      if (w.yes) for (const [k, v] of [["site_url", home], ["user_login", "vera"], ["password", PASS]]) to.searchParams.set(k, v);
      return void res.writeHead(302, { location: to.href }).end();
    }
    if (!u.pathname.startsWith("/wp-json")) return void res.writeHead(200, { "content-type": "text/html" }).end(page(shown(), w.head));
    let t = "";
    for await (const x of req) t += x;
    const body = JSON.parse(t || "{}") as Record<string, unknown>;
    const at = `${req.method} ${u.pathname.slice(8)}${u.search}`;
    w.asked.push(at);
    if (at === "GET /") return say(200, { name: "Quillfern Advisory", home, authentication: { "application-passwords": { endpoints: { authorization: `${home}/wp-admin/authorize-application.php` } } } });
    if (w.revoked || req.headers.authorization !== `Basic ${Buffer.from(`vera:${PASS}`).toString("base64")}`) return say(401, { code: "rest_not_logged_in" });
    if (at === "GET /wp/v2/users/me?context=edit") return say(200, { id: 1, capabilities: { edit_posts: true, ...(w.admin ? { edit_theme_options: true } : {}) } });
    if (at === "GET /wp/v2/users/me/application-passwords/introspect") return say(200, { uuid: "0d0c0b0a-1111-4222-8333-444455556666", name: "Merlin" });
    if (at === "DELETE /wp/v2/users/me/application-passwords/0d0c0b0a-1111-4222-8333-444455556666") return (w.revoked = true), say(200, { deleted: true });
    if (!w.admin) return say(403, { code: "rest_cannot_view" });
    if (at === "GET /wp/v2/themes?status=active") return say(200, [{ stylesheet: "made-up", is_block_theme: w.block }]);
    if (at === "GET /wp/v2/menu-locations") return say(200, w.places);
    if (at === "GET /wp/v2/menu-items?per_page=100&menus=3") return say(200, w.items.map((x) => ({ id: x.id, title: { rendered: x.title }, url: x.url, menu_order: x.at, parent: x.parent, menus: 3 })));
    if (at === "POST /wp/v2/menu-items") {
      if (body.menus !== 3 || body.status !== "publish") return say(400, { code: "rest_invalid_param" });
      const x = { id: ++w.n, title: String(body.title), url: String(body.url), at: Number(body.menu_order), parent: 0 };
      w.items.push(x);
      return say(201, { id: x.id });
    }
    const one = /^(GET|DELETE) \/wp\/v2\/menu-items\/(\d+)\?/.exec(at);
    if (one) {
      const x = w.items.find((y) => y.id === Number(one[2]));
      if (!x) return say(404, { code: "rest_post_invalid_id" });
      if (one[1] === "DELETE") w.items = w.items.filter((y) => y !== x);
      return say(200, one[1] === "DELETE" ? { deleted: true } : { id: x.id, title: { raw: x.title }, url: x.url });
    }
    if (at === "GET /wp/v2/template-parts?context=edit") return say(200, [{ id: "made-up//header", area: "header", content: { raw: w.header } }, { id: "made-up//footer", area: "footer", content: { raw: `<!-- wp:navigation {"ref":99} /-->` } }]);
    const nav = () => ({ id: w.nav.id, status: "publish", content: { raw: w.nav.raw } });
    if (at === "GET /wp/v2/navigation?per_page=100&status=publish&context=edit") return say(200, [nav(), { id: 99, content: { raw: "" } }].slice(0, w.navs));
    if (at === `GET /wp/v2/navigation/${w.nav.id}?context=edit`) return say(200, nav());
    if (at === `POST /wp/v2/navigation/${w.nav.id}`) return (w.nav.raw = String(body.content)), say(200, nav());
    return say(404, { code: "rest_no_route" });
  };
  return Object.assign(w, { handle, shown });
}

/** A made-up Lovable: its login, its tools as far as Merlin uses them, and the website it publishes, whose menu is only in its script. */
export async function madeUpLovable(home: string) {
  const MENU = "src/components/Header.tsx";
  const FILES = { [MENU]: ['const links = [', '  { label: "Services", href: "/services" },', '  { label: "About", href: "/about" },', "];"], "index.html": ["<head>", "  <title>Quillfern Advisory</title>", "</head>"] } as Record<string, string[]>;
  type Files = Record<string, string[]>;
  const copy = (f: Files): Files => JSON.parse(JSON.stringify(f)) as Files;
  const w = {
    base: "",
    tools: [] as string[],
    said: [] as string[],
    tokens: 0,
    /** Seconds a key lasts. */
    lasts: 3600,
    dead: false,
    slow: 0,
    status: "completed",
    credits: true,
    code: copy(FILES),
    live: copy(FILES),
    FILES,
    draft: null as null | { id: string; code: Files },
    /** What it writes beside what it was asked. */
    more: null as null | ((f: Files) => void),
    challenge: "",
    publishes: 0,
    ended: false,
    n: 0,
  };
  let key = "";
  let again = "";
  const diff = () => Object.keys(FILES).concat(Object.keys(w.draft!.code).filter((f) => !FILES[f])).flatMap((f) => {
    const [a, b] = [w.code[f] ?? [], w.draft!.code[f] ?? []];
    if (a.join("\n") === b.join("\n")) return [];
    const [gone, come] = [a.filter((x) => !b.includes(x)), b.filter((x) => !a.includes(x))];
    const keep = a.filter((x) => b.includes(x));
    return [`diff --git a/${f} b/${f}`, "index 1..2 100644", w.code[f] ? `--- a/${f}` : "--- /dev/null", `+++ b/${f}`, `@@ -1,${keep.length + gone.length} +1,${keep.length + come.length} @@`, ...keep.map((x) => ` ${x}`), ...gone.map((x) => `-${x}`), ...come.map((x) => `+${x}`)];
  }).join("\n");
  const write = (m: string) => {
    const f = w.draft!.code;
    const url = /It opens (\S+)\. Use/.exec(m)?.[1];
    if (url) {
      f[MENU].splice(3, 0, `  { label: "Case studies", href: "${url}" },`);
      const line = /<script>.*<\/script>/.exec(m)?.[0];
      if (line) f["index.html"].splice(2, 0, `  ${line}`);
    } else for (const x of Object.keys(f)) f[x] = f[x].filter((l) => !m.includes(l.trim()) || l.trim().length < 20);
    w.more?.(f);
  };
  const tool = (name: string, a: Record<string, unknown>): unknown => {
    if (name === "list_projects") return { projects: [{ id: "p-1", display_name: "Quillfern Advisory", editor_url: "https://lovable.dev/projects/p-1", preview_url: "https://id-preview--p-1.lovable.app/", published_url: "https://quillfern.lovable.app/", custom_domain: `${home.replace("http:", "https:").replace(/:\d+$/, "")}/` }] };
    if (a.project_id !== "p-1") throw new Error("not found");
    if (name === "create_draft") return { draft_id: (w.draft = { id: `d-${++w.n}`, code: copy(w.code) }).id, status: "open" };
    if (name === "deploy_project") return (w.publishes++, (w.live = copy(w.code)), { url: home });
    if (name === "get_message") return { message_id: a.message_id, status: w.slow-- > 0 ? "in_progress" : w.status };
    if (!w.draft) throw new Error("no draft");
    if (name === "send_message") {
      if (!w.credits) throw new Error("You have run out of credits");
      if (a.draft_id !== w.draft.id || a.wait !== false) throw new Error("not to a draft");
      w.said.push(String(a.message));
      write(String(a.message));
      return { message_id: `m-${w.n}` };
    }
    if (name === "get_diff") return { diff: diff() };
    if (a.draft_id !== w.draft.id) throw new Error("another draft");
    if (name === "accept_draft") w.code = w.draft.code;
    else if (name !== "reject_draft") throw new Error("no such tool");
    w.draft = null;
    return { status: "ok" };
  };
  const server = createServer(async (req, res) => {
    const u = new URL(req.url ?? "/", w.base);
    let t = "";
    for await (const x of req) t += x;
    const say = (status: number, x: unknown) => void res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(x));
    if (u.pathname === "/oauth/.well-known/openid-configuration") return say(200, { issuer: `${w.base}/oauth`, authorization_endpoint: `${w.base}/oauth/authorize`, token_endpoint: `${w.base}/oauth/token`, revocation_endpoint: `${w.base}/oauth/revoke` });
    if (u.pathname === "/oauth/authorize") {
      w.challenge = u.searchParams.get("code_challenge") ?? "";
      return void res.writeHead(302, { location: `${u.searchParams.get("redirect_uri")}?code=good-code&state=${u.searchParams.get("state")}` }).end();
    }
    if (u.pathname === "/oauth/revoke") return (w.ended = true), say(200, {});
    if (u.pathname === "/oauth/token") {
      const q = new URLSearchParams(t);
      const ok = q.get("client_secret") === "made-up-secret" && (q.get("grant_type") === "refresh_token" ? q.get("refresh_token") === again : q.get("code") === "good-code" && createHash("sha256").update(q.get("code_verifier") ?? "").digest("base64url") === w.challenge);
      if (!ok || w.dead) return say(400, { error: "invalid_grant" });
      w.tokens++;
      return say(200, { access_token: (key = `lov-key-${w.tokens}`), refresh_token: (again = `lov-again-${w.tokens}`), expires_in: w.lasts });
    }
    if (req.headers.authorization !== `Bearer ${key}`) return say(401, {});
    const m = JSON.parse(t) as { id?: number; method: string; params?: { name: string; arguments: Record<string, unknown> } };
    if (m.id === undefined) return void res.writeHead(202).end();
    if (m.method === "initialize") return say(200, { jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "x", version: "1" } } });
    w.tools.push(m.params!.name);
    try {
      return say(200, { jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: JSON.stringify(tool(m.params!.name, m.params!.arguments)) }] } });
    } catch (e) {
      return say(200, { jsonrpc: "2.0", id: m.id, result: { isError: true, content: [{ type: "text", text: (e as Error).message }] } });
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  w.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  /** The public website. */
  const handle = (req: IncomingMessage, res: import("node:http").ServerResponse): void => {
    if (req.url === "/robots.txt") return void res.writeHead(404).end();
    if (req.url === "/assets/index-1.js") return void res.writeHead(200, { "content-type": "text/javascript" }).end(w.live[MENU].join("\n"));
    res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html>${w.live["index.html"].join("\n").replace("</head>", '<meta property="og:image" content="https://quillfern.lovable.app/a.png"><script type="module" src="/assets/index-1.js"></script></head>')}<body><div id="root"></div></body></html>`);
  };
  return Object.assign(w, { handle, MENU, stop: () => server.close() });
}

/** A made-up Wix: its install page, its three addresses, and the website the app's one piece of code runs on. */
export async function madeUpWix(site: string, code: string, page: (scripts: string) => string) {
  const w = { base: "", asked: [] as string[], fail: 0, disabled: true, params: { page: "", key: "" } as Record<string, string>, n: 0, keys: new Set<string>(), instance: "11111111-2222-4333-8444-555555555555" };
  const signed = (id: string, secret = "made-up-secret") => ((p) => `${createHmac("sha256", secret).update(p).digest("base64url")}.${p}`)(Buffer.from(JSON.stringify({ instanceId: id })).toString("base64url"));
  const shown = () => page(w.disabled ? "" : code.replace(/\{\{(\w+)\}\}/g, (_, k: string) => w.params[k] ?? ""));
  const server = createServer(async (req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    if (u.pathname === "/public") return void res.writeHead(200, { "content-type": "text/html" }).end(shown());
    if (u.pathname === "/app-installer") {
      const to = new URL(u.searchParams.get("postInstallationUrl")!);
      for (const [k, v] of [["appId", u.searchParams.get("appId")!], ["instanceId", w.instance], ["signedInstance", signed(w.instance)]]) to.searchParams.set(k, v);
      return void res.writeHead(302, { location: to.href }).end();
    }
    let t = "";
    for await (const x of req) t += x;
    const b = JSON.parse(t || "{}") as Record<string, unknown>;
    const at = `${req.method} ${u.pathname}`;
    w.asked.push(at);
    const say = (status: number, x: unknown) => void res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(x));
    if (w.fail) return ((f) => ((w.fail = 0), say(f, { message: "no" })))(w.fail);
    if (at === "POST /oauth2/token") {
      if (b.grant_type !== "client_credentials" || b.client_secret !== "made-up-secret" || b.instance_id !== w.instance) return say(400, { error: "invalid" });
      const key = `wix-key-${++w.n}`;
      w.keys.add(key);
      return say(200, { access_token: key, token_type: "Bearer", expires_in: 14_400 });
    }
    if (!w.keys.has(req.headers.authorization ?? "")) return say(401, {});
    if (at === "GET /apps/v1/instance") return say(200, { instance: { isFree: false }, site: { siteId: "site-1", siteDisplayName: "Quillfern Advisory", url: site } });
    if (at === "POST /apps/v1/scripts") {
      const p = b.properties as { parameters: Record<string, string>; disabled: boolean };
      if (Object.keys(p.parameters).sort().join() !== "key,page") return say(400, { message: "parameters" });
      w.params = p.parameters;
      w.disabled = p.disabled;
      return say(200, { properties: p });
    }
    say(404, {});
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  w.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return Object.assign(w, { signed, shown, stop: () => server.close() });
}
