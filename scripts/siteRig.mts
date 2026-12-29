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
