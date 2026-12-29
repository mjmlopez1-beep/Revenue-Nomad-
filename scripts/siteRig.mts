/** A made-up Webflow on this machine: its yes page, its Data API as far as Merlin uses it, and the website it publishes. */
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
    if (at === "POST /oauth/revoke_authorization") return say(200, { did_revoke: w.keys.delete(String(body.access_token)) });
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
