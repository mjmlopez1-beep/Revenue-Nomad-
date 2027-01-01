/**
 * A made-up world for scripts/test-buttons.mts (the button audit's own world, Dec 2026): twelve invented companies, a
 * lapsed-trial Free member (m_free), a trial (m_tri) and Pro with Google and Clay connected (m_pro), each with an
 * invented LinkedIn connections file; fake Stripe, Google and Clay on 127.0.0.1; `next start` on `port` with the
 * production flags. Nothing real, nothing leaves the machine. `stop()` ends the server, the fakes and the data folder.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export async function startButtonsWorld(PORT: number): Promise<{ BASE: string; TOK: Record<string, string>; stop: () => void }> {
  const BASE = `http://localhost:${PORT}`;
  const DAY = 86_400_000, NOW = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const dir = mkdtempSync(path.join(tmpdir(), "rn-buttons-"));
  const m = (id: string, name: string, title: string) => ({ id, name, email: `${id.slice(2)}.audit@example.com`, title, token: `tok-audit-${id.slice(2)}-0001` });
  const MEMBERS = [
    { id: "m_admin", name: "Ari Admin", email: "admin-audit@example.com", title: "Founder", token: "tok-audit-admin-0001" },
    m("m_free", "Fen Freeman", "Fractional VP Sales"),
    m("m_tri", "Tia Trialson", "Fractional VP Sales"),
    m("m_pro", "Pat Prosper", "Fractional VP Sales"),
    m("m_peer", "Pia Peerless", "Fractional CRO"),
    m("m_peer2", "Quinn Quorum", "Fractional CMO"),
  ];
  const TOK = Object.fromEntries(MEMBERS.map((x) => [x.id, x.token]));
  const NAMES = ["Acmewidget Robotics", "Orbitline Analytics", "Fixwell Freight", "Nimbleworth Labs", "Quillmark Health", "Brightforge Cloud", "Copperleaf Data", "Driftwood Payments", "Emberline Security", "Foxglovia Software", "Glimmerstone AI Ops", "Harborview Logistics"];
  const slug = (n: string) => n.toLowerCase().split(" ")[0];
  const companies = NAMES.map((n, k) => ({ id: `c_${slug(n)}`, fields: { name: n, website: `${slug(n)}.example`, industry: k % 4 === 2 ? "Retail" : "SaaS", employees: "51-200", revenue: "$10M–$50M", hq: k % 3 === 0 ? "Austin, TX" : k % 3 === 1 ? "Denver, CO" : "Boston, MA", linkedin: `https://www.linkedin.com/company/${slug(n)}` } }));
  const FIRST = ["Melissa", "Owen", "Dana", "Karen", "Justin", "Priya", "Marco", "Lena", "Tomas", "Hana", "Gus", "Ivy"];
  const LAST = ["Marsh", "Pryce", "Whitfield", "Lopez", "Reyes", "Natarajan", "Bellini", "Ostrova", "Kade", "Sato", "Grimm", "Ashby"];
  const contacts: any[] = [];
  companies.forEach((c, k) => {
    contacts.push({ id: `p_${slug(NAMES[k])}_ceo`, companyId: c.id, fields: { name: `${FIRST[k]} ${LAST[k]}`, title: k % 2 ? "CEO" : "Chief Revenue Officer", relationship: "Decision maker", ...(k % 3 !== 2 ? { email: `${FIRST[k].toLowerCase()}@${slug(NAMES[k])}.example` } : {}), linkedin: `https://www.linkedin.com/in/${FIRST[k].toLowerCase()}-${LAST[k].toLowerCase()}` } });
    contacts.push({ id: `p_${slug(NAMES[k])}_vp`, companyId: c.id, fields: { name: `${FIRST[(k + 5) % 12]} ${LAST[(k + 7) % 12]}`, title: "VP Sales" } });
  });
  const engagements: any[] = [];
  companies.forEach((c, k) => {
    engagements.push({ id: `e_${slug(NAMES[k])}_1`, companyId: c.id, verified: k % 2 === 0, fields: { source: "Published engagement", type: "Fractional", operator: `${LAST[(k + 3) % 12]} Holder${k}`, role: k % 2 ? "Fractional CRO" : "Fractional VP Sales", function: "Sales", start: "2024-02", status: k % 3 === 0 ? "Active" : "Ended", end: k % 3 === 0 ? "Ongoing" : "2025-06", rate: "$10k/mo", hours: "20", why: "Build the sales team" } });
    if (k % 2 === 0) engagements.push({ id: `e_${slug(NAMES[k])}_open`, companyId: c.id, verified: false, fields: { source: "Demand scan", function: "Sales", role: "Fractional VP Sales", status: "Open role", posting: `https://${slug(NAMES[k])}.example/jobs/vp-sales`, rate: "$12k/mo", hours: "20" } });
  });
  // Seats held by members (peers), so the fractionals / pods have content
  engagements.push({ id: "e_peer_seat", companyId: "c_brightforge", verified: true, fields: { source: "Member", type: "Fractional", operator: "Pia Peerless", role: "Fractional CRO", function: "Sales", start: "2025-01", status: "Active", end: "Ongoing", memberId: "m_peer" } });
  const seed = { builtAt: iso(NOW - 60 * DAY), members: MEMBERS, companies, engagements, contacts };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  const lapsed = { trialStartedAt: iso(NOW - 40 * DAY), trialEndsAt: iso(NOW - 19 * DAY) };
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify({
    ledger: [], values: {}, unlocks: {},
    seen: Object.fromEntries(MEMBERS.map((x) => [x.id, iso(NOW - 3_600_000)])),
    profiles: Object.fromEntries(MEMBERS.map((x) => [x.id, { function: "Sales", onboarded: true }])),
    billing: { members: { m_free: lapsed, m_peer: lapsed, m_peer2: lapsed, m_admin: lapsed, m_tri: { trialStartedAt: iso(NOW - 1 * DAY), trialEndsAt: iso(NOW + 20 * DAY) }, m_pro: { trialStartedAt: iso(NOW - 60 * DAY), trialEndsAt: iso(NOW - 39 * DAY), proUntil: iso(NOW + 30 * DAY), interval: "month", paidSince: iso(NOW - 39 * DAY) } }, events: [], payments: [], ended: [] },
  }));
  const body = (req: IncomingMessage) => new Promise<string>((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
  const send = (res: ServerResponse, status: number, j: unknown, h: Record<string, string> = {}) => { res.writeHead(status, { "content-type": "application/json", ...h }); res.end(JSON.stringify(j)); };
  const STRIPE_KEY = "sk_test_audit_made_up";
  const PRICES = { STRIPE_PRICE_MONTH: "price_a_pro_m", STRIPE_PRICE_YEAR: "price_a_pro_y", STRIPE_PRICE_CLOSE_MONTH: "price_a_close_m", STRIPE_PRICE_CLOSE_YEAR: "price_a_close_y", STRIPE_PRICE_TOPUP: "price_a_topup", STRIPE_PRICE_AIPACK: "price_a_aipack" };
  const googleCodes = new Map<string, string>();
  const idTok = (email: string) => `x.${Buffer.from(JSON.stringify({ email, email_verified: true })).toString("base64url")}.y`;
  let seq = 0;
  const fakes = createServer(async (req, res) => {
    const u = new URL(req.url ?? "/", "http://x"); const raw = await body(req);
    try {
      if (u.pathname.startsWith("/stripe/")) {
        const p = u.pathname.slice(7);
        if (p === "/v1/checkout/sessions" && req.method === "POST") { const id = `cs_test_a_${++seq}`; return send(res, 200, { id, object: "checkout.session", url: `https://checkout.stripe.com/c/pay/${id}` }); }
        if (p === "/v1/billing_portal/sessions") return send(res, 200, { id: `bps_${++seq}`, url: `https://billing.stripe.com/p/session/${seq}` });
        if (p === "/v1/subscriptions" && req.method === "GET") return send(res, 200, { object: "list", data: [] });
        if (p.startsWith("/v1/subscriptions/")) return send(res, 200, { id: p.split("/").pop(), object: "subscription", status: "active", items: { data: [{ id: "si_a", price: { id: PRICES.STRIPE_PRICE_MONTH, recurring: { interval: "month" } } }] } });
        if (p.startsWith("/v1/invoices")) return send(res, 200, { object: "invoice", amount_due: 2000, lines: { data: [] } });
        return send(res, 404, { error: { message: "nope" } });
      }
      if (u.pathname.startsWith("/google/")) {
        const p = u.pathname.slice(7);
        if (p === "/accounts/o/oauth2/v2/auth") { const q = u.searchParams; const code = `a-code-${++seq}`; googleCodes.set(code, q.get("scope") ?? ""); const r = new URL(q.get("redirect_uri")!); r.searchParams.set("code", code); r.searchParams.set("state", q.get("state") ?? ""); r.searchParams.set("scope", q.get("scope") ?? ""); res.writeHead(302, { location: r.toString() }); return res.end(); }
        const form = new URLSearchParams(raw);
        if (p === "/oauth2/token") {
          if (form.get("grant_type") === "authorization_code") { const scope = googleCodes.get(form.get("code") ?? "") ?? ""; return send(res, 200, { access_token: `a-access-${++seq}`, expires_in: 3600, refresh_token: `a-refresh-${seq}`, scope: ["openid", "email", ...scope.split(" ").filter(Boolean)].join(" "), id_token: idTok("pat.prosper@gmail.example") }); }
          return send(res, 200, { access_token: `a-access-${++seq}`, expires_in: 3600 });
        }
        if (p === "/oauth2/revoke") return send(res, 200, {});
        if (p.startsWith("/calendar/calendar/v3/users/me/calendarList")) return send(res, 200, { items: [{ id: "primary", primary: true, accessRole: "owner" }] });
        if (p.startsWith("/calendar/")) return send(res, 200, { items: [] });
        if (p === "/people/v1/people/me/connections") return send(res, 200, { connections: [{ names: [{ displayName: "Dana Whitfield" }], emailAddresses: [{ value: "dana@fixwell.example" }], organizations: [{ name: "Fixwell Freight", title: "Chief Revenue Officer" }] }] });
        if (p === "/people/v1/otherContacts") return send(res, 200, { otherContacts: [] });
        if (p.startsWith("/gmail/")) return send(res, 200, { messages: [] });
        return send(res, 404, { error: "nope" });
      }
      send(res, 404, { error: "nope" });
    } catch (e) { send(res, 500, { error: String(e) }); }
  });
  await new Promise<void>((r) => fakes.listen(0, "127.0.0.1", () => r()));
  const FAKES = `http://127.0.0.1:${(fakes.address() as AddressInfo).port}`;
  const clay = { codes: new Map<string, { challenge: string }>(), access: new Set<string>(), n: 0 };
  const clayTasks = new Map<string, { name: string; company: string }>();
  const clayServer = createServer(async (req, res) => {
    const u = new URL(req.url ?? "/", "http://x"); const B = CLAY; const raw = await body(req);
    if (req.method === "GET" && u.pathname === "/.well-known/oauth-protected-resource/v3/mcp") return send(res, 200, { resource: `${B}/v3/mcp`, issuer: B, authorization_servers: [B], scopes_supported: ["mcp"] });
    if (req.method === "GET" && u.pathname === "/.well-known/oauth-authorization-server") return send(res, 200, { issuer: B, authorization_endpoint: `${B}/oauth/authorize`, token_endpoint: `${B}/oauth/token`, registration_endpoint: `${B}/oauth/register`, revocation_endpoint: `${B}/oauth/revoke`, code_challenge_methods_supported: ["S256"], scopes_supported: ["mcp"], token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "none"], grant_types_supported: ["authorization_code", "refresh_token"], response_types_supported: ["code"] });
    if (req.method === "GET" && u.pathname.startsWith("/.well-known/")) return send(res, 404, {});
    if (req.method === "POST" && u.pathname === "/oauth/register") return send(res, 201, { client_id: "clay_a", client_secret: "CLAYASECRET", token_endpoint_auth_method: "client_secret_basic", redirect_uris: (JSON.parse(raw) as { redirect_uris: string[] }).redirect_uris });
    if (req.method === "GET" && u.pathname === "/oauth/authorize") { const q = u.searchParams; const code = `CLAYA${++clay.n}`; clay.codes.set(code, { challenge: q.get("code_challenge") ?? "" }); res.writeHead(302, { location: `${q.get("redirect_uri")}?code=${code}&state=${encodeURIComponent(q.get("state") ?? "")}` }); return res.end(); }
    if (req.method === "POST" && u.pathname === "/oauth/token") { const f = Object.fromEntries(new URLSearchParams(raw)); const a = `CLAYAACCESS${++clay.n}`; clay.access.add(a); if (f.grant_type === "authorization_code") { const c = clay.codes.get(f.code ?? ""); if (!c || createHash("sha256").update(f.code_verifier ?? "").digest("base64url") !== c.challenge) return send(res, 400, { error: "invalid_grant" }); } return send(res, 200, { access_token: a, refresh_token: `R${clay.n}`, token_type: "Bearer", expires_in: 3600, scope: "mcp" }); }
    if (req.method === "POST" && u.pathname === "/oauth/revoke") return send(res, 200, {});
    if (req.method === "POST" && u.pathname === "/v3/mcp") {
      const auth = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ""))?.[1] ?? "";
      if (!clay.access.has(auth)) return send(res, 401, { error: "invalid_token" }, { "www-authenticate": `Bearer resource_metadata="${B}/.well-known/oauth-protected-resource/v3/mcp"` });
      const msg = JSON.parse(raw) as any;
      const reply = (r: unknown) => send(res, 200, { jsonrpc: "2.0", id: msg.id, result: r });
      const text = (o: unknown) => ({ content: [{ type: "text", text: JSON.stringify(o) }] });
      const task = (taskId: string, company: string, cs: unknown[]) => ({ taskId, companies: { [company]: { entityType: "company", name: company, domain: company, entityId: company, enrichments: [] } }, contacts: cs, page: 0, hasMore: false, timestampMs: 1796154477228 });
      const contact = (name: string, company: string, enr: unknown[]) => ({ name, profile_id: "ent_x", latest_experience_company: company, latest_experience_title: "CEO", url: "https://www.linkedin.com/in/clay-x", location_name: "Austin, Texas", domain: company, entityId: "ent_x", companyIdentifier: company, enrichments: enr });
      if (msg.method === "initialize") return send(res, 200, { jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "clay-fake", version: "0" } } }, { "mcp-session-id": "sess-a" });
      if (msg.method === "notifications/initialized") { res.writeHead(202); return res.end(); }
      if (msg.method === "tools/list") return reply({ tools: ["search-contacts-by-name", "add-contact-data-points", "get-task-context", "get-current-workspace"].map((name) => ({ name, description: name, inputSchema: { type: "object", properties: {} } })) });
      if (msg.method === "tools/call") {
        const a = msg.params?.arguments ?? {};
        if (msg.params?.name === "get-current-workspace") return reply(text({ workspaceName: "Audit Workspace", workspaceId: "ws_a" }));
        if (msg.params?.name === "search-contacts-by-name") { const who = (a.contactIdentifiers ?? [])[0] ?? { contactName: "x", companyIdentifier: "x" }; const taskId = `mcp-task_A${++clay.n}x`; clayTasks.set(taskId, { name: who.contactName, company: who.companyIdentifier }); return reply(text(task(taskId, who.companyIdentifier, [contact(who.contactName, who.companyIdentifier, [])]))); }
        const tk = clayTasks.get(String(a.taskId));
        if (!tk) return reply({ ...text("No such task"), isError: true });
        if (msg.params?.name === "add-contact-data-points") return reply(text(task(String(a.taskId), tk.company, [contact(tk.name, tk.company, [])])));
        if (msg.params?.name === "get-task-context") return reply(text(task(String(a.taskId), tk.company, [contact(tk.name, tk.company, [{ id: "enr_1", name: "Email", state: "completed", value: `${tk.name.split(" ")[0].toLowerCase()}.found@${tk.company}`, runnerStatus: "SUCCESS" }])])));
      }
      return send(res, 200, { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "Method not found" } });
    }
    send(res, 404, {});
  });
  await new Promise<void>((r) => clayServer.listen(0, "127.0.0.1", () => r()));
  const CLAY = `http://127.0.0.1:${(clayServer.address() as AddressInfo).port}`;
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_)/.test(k)) env[k] = v;
  const ON = "RN_UI2 RN_SKIN RN_FOUNDING RN_PODS RN_GOOGLE RN_GRANOLA RN_HEADCOUNT RN_INVESTORS RN_INVESTOR_GRAPH RN_INVESTOR_HISTORY RN_PEOPLE_MOVES RN_STARTER RN_LEADERS RN_SIGNALS RN_SCAN RN_SOON RN_ABOUT RN_BILLING RN_WORKFLOWS RN_WORKFLOWS_V2 RN_CONTRACTS2 RN_PROPOSALS2 RN_PROPOSALS3 RN_FUNDING RN_CLOSE_HIDDEN RN_WEBSITES RN_CLAY".split(" ");
  for (const k of ON) env[k] = "1";
  Object.assign(env, {
    RN_UI3: "on", RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_ADMIN_EMAILS: "admin-audit@example.com", RN_SCAN_TEST: "1", RN_CRON_SECRET: "a-cron", RN_LOGO_LOOKUP: "off", RN_PUBLIC_URL: BASE, RN_ID_SECRET: "audit-id-secret-made-up", RN_SCHEDULER: "0", RN_DIGEST: "0",
    STRIPE_SECRET_KEY: STRIPE_KEY, STRIPE_WEBHOOK_SECRET: "whsec_a", STRIPE_API_URL: `${FAKES}/stripe`, ...PRICES,
    GOOGLE_CLIENT_ID: "a-client.apps.example", GOOGLE_CLIENT_SECRET: "a-secret", RN_GOOGLE_API_TEST: `${FAKES}/google`, RN_CLAY_MCP_URL: `${CLAY}/v3/mcp`, RN_GRANOLA_API_TEST: `${FAKES}/granola`, NODE_ENV: "production",
  });
  let log = "";
  const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout?.on("data", (d) => (log += d)); server.stderr?.on("data", (d) => (log += d));
  const stop = () => { try { server.kill(); } catch {} fakes.close(); clayServer.close(); };
  process.on("exit", stop);
  let up = false;
  for (let i = 0; i < 120 && !up; i++) { up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false); if (!up) await sleep(500); }
  if (!up) { stop(); throw new Error("server didn't start\n" + log.slice(-3000)); }
  const setCookies = (h: Headers) => (h.getSetCookie?.() ?? []).map((c) => c.split(";")[0]);
  const req = async (method: string, p: string, as: string, b?: unknown, cookies: string[] = []) => {
    const h: Record<string, string> = { cookie: [`rn_table=${TOK[as]}`, ...cookies].join("; "), "x-forwarded-for": `10.9.0.${Object.keys(TOK).indexOf(as) + 1}` };
    if (b !== undefined) Object.assign(h, { "content-type": "application/json", origin: BASE });
    const r = await fetch(BASE + p, { method, headers: h, body: b === undefined ? undefined : JSON.stringify(b), redirect: "manual" });
    const t = await r.text(); let j: any = null; try { j = JSON.parse(t); } catch {}
    return { status: r.status, json: j, headers: r.headers };
  };
  // LinkedIn connections for free/trial/pro: decision makers at several companies
  const csvRows = (ks: number[]) => ["Notes:", "\"When exporting your connection data, you may notice that some of the email addresses are missing.\"", "", "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
    ...ks.map((k) => `${FIRST[k]},${LAST[k]},https://www.linkedin.com/in/${FIRST[k].toLowerCase()}-${LAST[k].toLowerCase()},${k % 4 === 0 ? `${FIRST[k].toLowerCase()}@${slug(NAMES[k])}.example` : ""},${NAMES[k]},${k % 2 ? "CEO" : "Chief Revenue Officer"},12 Mar 2023`),
    ...ks.map((k) => `${FIRST[(k + 5) % 12]},${LAST[(k + 7) % 12]},https://www.linkedin.com/in/x${k},,${NAMES[k]},VP Sales,01 Jan 2022`),
    "Sam,Peersly,https://www.linkedin.com/in/sam-peersly,,Self-employed,Fractional CFO,02 Feb 2024",
    "Rae,Fracton,https://www.linkedin.com/in/rae-fracton,rae@fracton.example,Fracton Advisory,Fractional CMO,02 Feb 2024",
  ].join("\n");
  for (const who of ["m_free", "m_tri", "m_pro"]) {
    const r = await req("POST", "/api/paths", who, { op: "import", csv: csvRows([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) });
    if (r.status >= 400) throw new Error(`import ${who}: ${r.status}`);
  }
  // Pro: connect Google and Clay
  {
    const s = await req("GET", "/api/integrations/google/start", "m_pro");
    const consent = await fetch(s.headers.get("location") ?? "", { redirect: "manual" });
    const back = new URL(consent.headers.get("location") ?? "");
    const cb = await req("GET", back.pathname + back.search, "m_pro", undefined, setCookies(s.headers));
    if (cb.status >= 400) throw new Error(`google: ${cb.status}`);
  }
  {
    const s = await req("GET", `/api/integrations/clay/start?back=${encodeURIComponent("/?p=settings")}`, "m_pro");
    const consent = await fetch(s.headers.get("location") ?? "", { redirect: "manual" });
    const back = new URL(consent.headers.get("location") ?? "");
    const cb = await req("GET", back.pathname + back.search, "m_pro", undefined, setCookies(s.headers));
    if (cb.status >= 400) throw new Error(`clay: ${cb.status}`);
  }

  return { BASE, TOK, stop: () => (stop(), rmSync(dir, { recursive: true, force: true })) };
}
