/**
 * The critical paths, end to end through the real API, then in Chromium (QA upgrade D, owner-approved Dec 2026).
 * First in scripts/test-all.sh, so a broken core path fails the run in a minute.
 *
 *   npm run build && CRIT_PORT=4870 npx tsx scripts/test-critical.mts      exits 1 on any failure
 *
 * A server of its own (next start on CRIT_PORT, the new look: RN_UI3=on), on a made-up seed in a
 * temporary folder, with billing live against a fake Stripe, Google against a fake Google, and Clay against a fake
 * Clay, all on 127.0.0.1 (the shapes scripts/test-stripe-e2e.mts, test-journey.mjs and test-clay.mts use). Nothing
 * leaves the machine. Each path must pass with no 5xx from any request and, in the browser, no console error.
 *
 *  1. Sign up: a new member joins (POST { join }, email off: in at once), gets the starter credits, and onboards.
 *  2. Connect Google: start, Google's consent, the callback, then the first read (contacts) in the member's network.
 *  3. Open a company: Free (3 credits), the trial (0 credits, 39 of 40 left), Pro (open already, nothing to unlock).
 *  4. Find an email: with Clay (connect, then one person found, private to the member); one Google already knows.
 *  5. Draft a note and mark it sent: the draft kept, the deal at Sent in the pipeline.
 *  6. Pay and change plan: Checkout for Pro, Stripe's signed events, Pro at once; then Pro to Close.
 *  7. Fix a fact: shown to the fixer, then to everyone once another member agrees.
 *  8. In Chromium, at 1440 x 900 and as an iPhone 13: Home and the company page load with the company named, with
 *     no console error, no page error and no 5xx.
 *  9. A locked company on Free, in Chromium at 1440 and 390: one button, "Unlock · 3 credits", and no "Everything on
 *     file"; one tap unlocks it over HTTP for 3 credits with no question first, the page names it in place, and the
 *     toast's Undo gives the credits back; at zero credits the same button opens the out-of-credits wall, spends nothing.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { createRequire } from "node:module";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const ROOT = path.join(import.meta.dirname, "..");
const PORT = Number(process.env.CRIT_PORT ?? process.env.PORT ?? 4870);
const BASE = `http://localhost:${PORT}`;
if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}

let passed = 0;
let failed = 0;
let step = "setup";
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${step}: ${name}${ok || detail === undefined ? "" : `\n      got ${(typeof detail === "string" ? detail : JSON.stringify(detail) ?? "undefined").slice(0, 600)}`}`);
  return ok;
};
const DAY = 86_400_000;
const SHOTS = process.env.CRIT_SHOTS ?? tmpdir();
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* =====================================================================================
 * The made-up seed and state
 * ===================================================================================== */
const dir = mkdtempSync(path.join(tmpdir(), "rn-critical-"));
const m = (id: string, name: string, title: string) => ({ id, name, email: `${id.slice(2)}.crit@example.com`, title, token: `tok-crit-${id.slice(2)}-0001` });
const MEMBERS = [
  { id: "m_admin", name: "Ari Admin", email: "admin-crit@example.com", title: "Founder", token: "tok-crit-admin-0001" },
  m("m_free", "Fen Freeman", "Fractional CFO"),
  m("m_tri", "Tia Trialson", "Fractional CMO"),
  m("m_pro", "Pat Prosper", "Fractional VP Sales"),
  m("m_peer", "Pia Peerless", "Fractional COO"),
  m("m_lock", "Lu Lockwood", "Fractional CMO"),
  m("m_broke", "Bo Brokeley", "Fractional CRO"),
];
const TOK = Object.fromEntries(MEMBERS.map((x) => [x.id, x.token]));
const co = (id: string, name: string, site: string, more: Record<string, string> = {}) => ({ id, fields: { name, website: site, industry: "SaaS", employees: "51-200", hq: "Austin, TX", ...more } });
const seed = {
  builtAt: iso(NOW - 60 * DAY),
  members: MEMBERS,
  companies: [
    co("c_acme", "Acmewidget Robotics", "acmewidget.example", { linkedin: "https://www.linkedin.com/company/acmewidget-robotics" }),
    co("c_o1", "Orbitline Analytics", "orbitline.example"),
    co("c_fix", "Fixwell Freight", "fixwell.example", { industry: "Retail" }),
    // Locked for Free until unlocked on the company page (step 9): one at 1440, one at 390.
    co("c_nim", "Nimbleworth Labs", "nimbleworth.example"),
    co("c_qui", "Quillmark Health", "quillmark.example", { industry: "Health Care" }),
  ],
  engagements: [
    { id: "e_acme", companyId: "c_acme", verified: false, fields: { source: "Published engagement", type: "Fractional", operator: "Hollis Holder", role: "Fractional VP Sales", function: "Sales", start: "2024-02", status: "Ended", end: "2025-01" } },
  ],
  contacts: [
    { id: "p_owen", companyId: "c_acme", fields: { name: "Owen Pryce", title: "Chief Revenue Officer", relationship: "Decision maker" } },
    { id: "p_john", companyId: "c_acme", fields: { name: "John Doe", title: "VP Sales", relationship: "Decision maker" } },
  ],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const lapsed = { trialStartedAt: iso(NOW - 40 * DAY), trialEndsAt: iso(NOW - 19 * DAY) };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    // Bo starts at zero credits (25 starter, less 25): the wall on the Unlock button (step 9).
    ledger: [{ memberId: "m_broke", delta: -25, reason: "adjust", ref: "crit.zero", at: iso(NOW - DAY) }],
    values: {},
    unlocks: {},
    seen: Object.fromEntries(MEMBERS.map((x) => [x.id, iso(NOW - 3_600_000)])),
    profiles: Object.fromEntries(MEMBERS.map((x) => [x.id, { function: "Sales", onboarded: true }])),
    billing: {
      members: {
        m_free: lapsed,
        m_peer: lapsed,
        m_lock: lapsed,
        m_broke: lapsed,
        m_admin: lapsed,
        m_tri: { trialStartedAt: iso(NOW - 2 * DAY), trialEndsAt: iso(NOW + 19 * DAY) },
        m_pro: { trialStartedAt: iso(NOW - 60 * DAY), trialEndsAt: iso(NOW - 39 * DAY), proUntil: iso(NOW + 30 * DAY), interval: "month", paidSince: iso(NOW - 39 * DAY) },
      },
      events: [],
      payments: [],
      ended: [],
    },
  }),
);

/* =====================================================================================
 * The fakes: Stripe and Google on one server (by path), Clay on its own (its metadata sits at the host's root)
 * ===================================================================================== */
const body = (req: IncomingMessage) =>
  new Promise<string>((r) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => r(b));
  });
const send = (res: ServerResponse, status: number, j: unknown, h: Record<string, string> = {}) => {
  res.writeHead(status, { "content-type": "application/json", ...h });
  res.end(JSON.stringify(j));
};

const STRIPE_KEY = "sk_test_critical_made_up";
const WHSEC = "whsec_critical_made_up";
const PRICES = {
  STRIPE_PRICE_MONTH: "price_crit_pro_m",
  STRIPE_PRICE_YEAR: "price_crit_pro_y",
  STRIPE_PRICE_CLOSE_MONTH: "price_crit_close_m",
  STRIPE_PRICE_CLOSE_YEAR: "price_crit_close_y",
  STRIPE_PRICE_TOPUP: "price_crit_topup",
  STRIPE_PRICE_AIPACK: "price_crit_aipack",
};
const sessions = new Map<string, URLSearchParams>();
const stripeCalls: { method: string; path: string; form: URLSearchParams }[] = [];
const JOHN_EMAIL = "john.doe@acmewidget.example";
const OWEN_EMAIL = "owen.pryce@acmewidget.example";
const googleCodes = new Map<string, string>();
const idTok = (email: string) => `x.${Buffer.from(JSON.stringify({ email, email_verified: true })).toString("base64url")}.y`;
let seq = 0;

const fakes = createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", "http://x");
  const raw = await body(req);
  try {
    if (u.pathname.startsWith("/stripe/")) {
      const p = u.pathname.slice("/stripe".length);
      const form = new URLSearchParams(req.method === "POST" ? raw : u.search);
      stripeCalls.push({ method: req.method ?? "", path: p, form });
      if (String(req.headers.authorization ?? "") !== `Bearer ${STRIPE_KEY}`) return send(res, 401, { error: { message: "Invalid API Key provided" } });
      if (p === "/v1/checkout/sessions" && req.method === "POST") {
        const id = `cs_test_crit_${++seq}`;
        sessions.set(id, form);
        return send(res, 200, { id, object: "checkout.session", url: `https://checkout.stripe.com/c/pay/${id}` });
      }
      if (p === "/v1/billing_portal/sessions") return send(res, 200, { id: `bps_${++seq}`, url: `https://billing.stripe.com/p/session/${seq}` });
      if (p === "/v1/subscriptions" && req.method === "GET") return send(res, 200, { object: "list", data: [] });
      if (p.startsWith("/v1/subscriptions/")) return send(res, 200, { id: p.split("/").pop(), object: "subscription", status: "active", items: { data: [{ id: "si_crit", price: { id: PRICES.STRIPE_PRICE_MONTH, recurring: { interval: "month" } } }] } });
      if (p.startsWith("/v1/invoices/upcoming") || p.startsWith("/v1/invoices/create_preview")) return send(res, 200, { object: "invoice", amount_due: 2000, lines: { data: [] } });
      if (p.startsWith("/v1/coupons/")) return send(res, 404, { error: { message: "No such coupon" } });
      return send(res, 404, { error: { message: `Unrecognized request URL (${req.method}: ${p})` } });
    }
    if (u.pathname.startsWith("/google/")) {
      const p = u.pathname.slice("/google".length);
      if (p === "/accounts/o/oauth2/v2/auth") {
        const q = u.searchParams;
        const code = `crit-code-${++seq}`;
        googleCodes.set(code, q.get("scope") ?? "");
        const r = new URL(q.get("redirect_uri")!);
        r.searchParams.set("code", code);
        r.searchParams.set("state", q.get("state") ?? "");
        r.searchParams.set("scope", q.get("scope") ?? "");
        res.writeHead(302, { location: r.toString() });
        return res.end();
      }
      const form = new URLSearchParams(raw);
      if (p === "/oauth2/token") {
        if (form.get("grant_type") === "authorization_code") {
          const scope = googleCodes.get(form.get("code") ?? "");
          if (scope === undefined) return send(res, 400, { error: "invalid_grant" });
          googleCodes.delete(form.get("code")!);
          return send(res, 200, { access_token: `crit-access-${++seq}`, expires_in: 3600, refresh_token: `crit-refresh-${seq}`, scope: ["openid", "email", ...scope.split(" ").filter(Boolean)].join(" "), id_token: idTok("pat.prosper@gmail.example") });
        }
        if (form.get("grant_type") === "refresh_token") return send(res, 200, { access_token: `crit-access-${++seq}`, expires_in: 3600 });
        return send(res, 400, { error: "unsupported_grant_type" });
      }
      if (p === "/oauth2/revoke") return send(res, 200, {});
      if (!String(req.headers.authorization ?? "").startsWith("Bearer crit-access-")) return send(res, 401, { error: { status: "UNAUTHENTICATED" } });
      if (p.startsWith("/calendar/calendar/v3/users/me/calendarList")) return send(res, 200, { items: [{ id: "primary", primary: true, accessRole: "owner" }] });
      if (p.startsWith("/calendar/calendar/v3/calendars/")) return send(res, 200, { items: [] });
      if (p === "/people/v1/people/me/connections")
        return send(res, 200, { connections: [{ names: [{ displayName: "John Doe" }], emailAddresses: [{ value: JOHN_EMAIL }], organizations: [{ name: "Acmewidget Robotics", title: "VP Sales" }] }] });
      if (p === "/people/v1/otherContacts") return send(res, 200, { otherContacts: [] });
      return send(res, 404, { error: "not a fake Google endpoint" });
    }
    send(res, 404, { error: "not a fake" });
  } catch (e) {
    send(res, 500, { error: String((e as Error)?.message ?? e) });
  }
});
await new Promise<void>((r) => fakes.listen(0, "127.0.0.1", () => r()));
const FAKES = `http://127.0.0.1:${(fakes.address() as AddressInfo).port}`;

/* Clay: OAuth (discovery, DCR, PKCE) and MCP over JSON-RPC, for one person (Owen), as test-clay.mts plays it. */
const clay = { codes: new Map<string, { challenge: string; redirect: string }>(), access: new Set<string>(), calls: [] as string[], n: 0 };
const clayTasks = new Map<string, { entity: string; name: string; company: string }>();
const clayServer = createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", "http://x");
  const B = CLAY;
  const raw = await body(req);
  if (req.method === "GET" && u.pathname === "/.well-known/oauth-protected-resource/v3/mcp") return send(res, 200, { resource: `${B}/v3/mcp`, issuer: B, authorization_servers: [B], scopes_supported: ["mcp"] });
  if (req.method === "GET" && u.pathname === "/.well-known/oauth-authorization-server")
    return send(res, 200, {
      issuer: B,
      authorization_endpoint: `${B}/oauth/authorize`,
      token_endpoint: `${B}/oauth/token`,
      registration_endpoint: `${B}/oauth/register`,
      revocation_endpoint: `${B}/oauth/revoke`,
      code_challenge_methods_supported: ["S256"],
      scopes_supported: ["mcp"],
      token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "none"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      response_types_supported: ["code"],
    });
  if (req.method === "GET" && u.pathname.startsWith("/.well-known/")) return send(res, 404, {});
  if (req.method === "POST" && u.pathname === "/oauth/register") return send(res, 201, { client_id: "clay_crit", client_secret: "CLAYCRITSECRET", token_endpoint_auth_method: "client_secret_basic", redirect_uris: (JSON.parse(raw) as { redirect_uris: string[] }).redirect_uris });
  if (req.method === "GET" && u.pathname === "/oauth/authorize") {
    const q = u.searchParams;
    const code = `CLAYCRIT${++clay.n}`;
    clay.codes.set(code, { challenge: q.get("code_challenge") ?? "", redirect: q.get("redirect_uri") ?? "" });
    res.writeHead(302, { location: `${q.get("redirect_uri")}?code=${code}&state=${encodeURIComponent(q.get("state") ?? "")}` });
    return res.end();
  }
  if (req.method === "POST" && u.pathname === "/oauth/token") {
    const f = Object.fromEntries(new URLSearchParams(raw));
    const issue = () => {
      const a = `CLAYCRITACCESS${++clay.n}`;
      clay.access.add(a);
      return send(res, 200, { access_token: a, refresh_token: `CLAYCRITREFRESH${clay.n}`, token_type: "Bearer", expires_in: 3600, scope: "mcp" });
    };
    if (f.grant_type === "authorization_code") {
      const c = clay.codes.get(f.code ?? "");
      clay.codes.delete(f.code ?? "");
      return c && createHash("sha256").update(f.code_verifier ?? "").digest("base64url") === c.challenge ? issue() : send(res, 400, { error: "invalid_grant" });
    }
    if (f.grant_type === "refresh_token") return issue();
    return send(res, 400, { error: "unsupported_grant_type" });
  }
  if (req.method === "POST" && u.pathname === "/oauth/revoke") return send(res, 200, {});
  if (req.method === "POST" && u.pathname === "/v3/mcp") {
    const auth = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ""))?.[1] ?? "";
    if (!clay.access.has(auth)) return send(res, 401, { error: "invalid_token" }, { "www-authenticate": `Bearer resource_metadata="${B}/.well-known/oauth-protected-resource/v3/mcp"` });
    const msg = JSON.parse(raw) as { id?: number; method: string; params?: { name?: string; arguments?: Record<string, unknown> } };
    clay.calls.push(msg.params?.name ?? msg.method);
    const reply = (r: unknown) => send(res, 200, { jsonrpc: "2.0", id: msg.id, result: r });
    const text = (o: unknown) => ({ content: [{ type: "text", text: JSON.stringify(o) }] });
    const task = (taskId: string, company: string, contacts: unknown[]) => ({ taskId, companies: { [company]: { entityType: "company", name: "Acmewidget Robotics", domain: company, entityId: company, enrichments: [] } }, contacts, page: 0, hasMore: false, timestampMs: 1796154477228 });
    const contact = (id: string, name: string, company: string, enrichments: unknown[]) => ({ name, profile_id: id, latest_experience_company: "Acmewidget Robotics", latest_experience_title: "Chief Revenue Officer", url: `https://www.linkedin.com/in/clay-${id}`, location_name: "Austin, Texas", domain: company, entityId: id, companyIdentifier: company, enrichments });
    if (msg.method === "initialize") return send(res, 200, { jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "clay-fake", version: "0" } } }, { "mcp-session-id": "sess-crit" });
    if (msg.method === "notifications/initialized") {
      res.writeHead(202);
      return res.end();
    }
    if (msg.method === "tools/list")
      return reply({ tools: ["search-contacts-by-name", "add-contact-data-points", "get-task-context", "get-current-workspace"].map((name) => ({ name, description: name, inputSchema: { type: "object", properties: name === "search-contacts-by-name" ? { contactIdentifiers: {} } : { taskId: {} } } })) });
    if (msg.method === "tools/call") {
      const a = msg.params?.arguments ?? {};
      if (msg.params?.name === "get-current-workspace") return reply(text({ workspaceName: "Crit Workspace", workspaceId: "ws_c" }));
      if (msg.params?.name === "search-contacts-by-name") {
        const who = (a.contactIdentifiers as { contactName: string; companyIdentifier: string }[])[0];
        const taskId = `mcp-task_C${++clay.n}x`;
        const found = who.contactName === "Owen Pryce";
        clayTasks.set(taskId, { entity: found ? "ent_owen" : "", name: who.contactName, company: who.companyIdentifier });
        return reply(text({ ...task(taskId, who.companyIdentifier, found ? [contact("ent_owen", "Owen Pryce", who.companyIdentifier, [])] : []), ...(found ? {} : { notFoundContacts: [who] }) }));
      }
      if (msg.params?.name === "add-contact-data-points") {
        const tk = clayTasks.get(String(a.taskId));
        return tk ? reply(text(task(String(a.taskId), tk.company, [contact(tk.entity, tk.name, tk.company, [])]))) : reply({ ...text("No such task"), isError: true });
      }
      if (msg.params?.name === "get-task-context") {
        const tk = clayTasks.get(String(a.taskId));
        if (!tk) return reply({ ...text("No such task"), isError: true });
        return reply(text(task(String(a.taskId), tk.company, [contact(tk.entity, tk.name, tk.company, [{ id: "enr_1", name: "Email", state: "completed", value: OWEN_EMAIL, runnerStatus: "SUCCESS" }])])));
      }
    }
    return send(res, 200, { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "Method not found" } });
  }
  send(res, 404, {});
});
await new Promise<void>((r) => clayServer.listen(0, "127.0.0.1", () => r()));
const CLAY = `http://127.0.0.1:${(clayServer.address() as AddressInfo).port}`;

/* =====================================================================================
 * The server
 * ===================================================================================== */
const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_)/.test(k)) env[k] = v;
Object.assign(env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-crit@example.com",
  RN_SCAN_TEST: "1",
  RN_CRON_SECRET: "crit-cron",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_PUBLIC_URL: BASE,
  RN_ID_SECRET: "crit-id-secret-made-up",
  RN_SCHEDULER: "0",
  RN_DIGEST: "0",
  RN_UI3: "on",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: STRIPE_KEY,
  STRIPE_WEBHOOK_SECRET: WHSEC,
  STRIPE_API_URL: `${FAKES}/stripe`,
  ...PRICES,
  RN_GOOGLE: "1",
  GOOGLE_CLIENT_ID: "crit-client.apps.example",
  GOOGLE_CLIENT_SECRET: "crit-secret-made-up",
  RN_GOOGLE_API_TEST: `${FAKES}/google`,
  RN_CLAY: "1",
  RN_CLAY_MCP_URL: `${CLAY}/v3/mcp`,
  NODE_ENV: "production",
});
let serverLog = "";
const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
server.stdout?.on("data", (d) => (serverLog += d));
server.stderr?.on("data", (d) => (serverLog += d));
const stopAll = () => {
  try {
    server.kill();
  } catch {}
  fakes.close();
  clayServer.close();
};
process.on("exit", stopAll);
let up = false;
for (let i = 0; i < 120 && !up; i++) {
  up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
  if (!up) await sleep(500);
}
if (!up) {
  console.log(`FAIL the server didn't start on ${PORT}\n${serverLog.slice(-2000)}`);
  process.exit(1);
}

/* ---------- talking to it: every answer's status is kept, and any 5xx fails the path it came in ---------- */
const fivexx: { step: string; method: string; path: string; status: number }[] = [];
let ipN = 0;
const IPS: Record<string, string> = {};
const ipOf = (who: string) => (IPS[who] ??= `10.88.0.${++ipN}`);
type Ans = { status: number; json: Record<string, any> | null; headers: Headers }; // eslint-disable-line @typescript-eslint/no-explicit-any
async function req(method: string, p: string, o: { as?: string; token?: string; body?: unknown; headers?: Record<string, string>; cookies?: string[] } = {}): Promise<Ans> {
  const tokn = o.token ?? (o.as ? TOK[o.as] : undefined);
  const cookies = [...(tokn ? [`rn_table=${tokn}`] : []), ...(o.cookies ?? [])];
  const h: Record<string, string> = { "x-forwarded-for": ipOf(o.as ?? o.token ?? "anon"), ...(cookies.length ? { cookie: cookies.join("; ") } : {}), ...(o.headers ?? {}) };
  if (o.body !== undefined) Object.assign(h, { "content-type": "application/json", origin: BASE });
  const r = await fetch(BASE + p, { method, headers: h, body: o.body === undefined ? undefined : typeof o.body === "string" ? o.body : JSON.stringify(o.body), redirect: "manual" });
  if (r.status >= 500) fivexx.push({ step, method, path: p.split("?")[0], status: r.status });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: r.status, json, headers: r.headers };
}
const act = (as: string, action: Record<string, unknown>) => req("POST", "/api/table", { as, body: { action } });
const view = async (as: string) => (await req("GET", "/api/table", { as })).json!;
const credits = async (as: string) => (await view(as)).me.credits as number;
const setCookies = (h: Headers) => (h.getSetCookie?.() ?? []).map((c) => c.split(";")[0]);
const noServerErrors = () => {
  const mine = fivexx.filter((x) => x.step === step);
  check("no 5xx on this path", mine.length === 0, mine);
};

/* ---------- the ids ---------- */
const adminView = await view("m_admin");
const pub = (name: string) => adminView.companies.find((c: { name: string }) => c.name === name)?.id as string;
const ACME = pub("Acmewidget Robotics");
const ORBIT = pub("Orbitline Analytics");
const FIXCO = pub("Fixwell Freight");
const NIM = pub("Nimbleworth Labs");
const QUI = pub("Quillmark Health");
check("the made-up companies are on the server", !!ACME && !!ORBIT && !!FIXCO, { ACME, ORBIT, FIXCO });

/* ---------- 1. sign up ---------- */
step = "sign up";
console.log("\n1. Sign up");
let NEW = "";
{
  const j = await req("POST", "/api/table", { body: { join: { name: "Nina Newcomer", email: "nina.newcomer@example.com" } } });
  const c = setCookies(j.headers).find((x) => x.startsWith("rn_table="));
  NEW = c?.slice("rn_table=".length) ?? "";
  check("the join answers 200 and signs in at once (email off)", j.status === 200 && !!NEW, { status: j.status, json: j.json });
  const v = (await req("GET", "/api/table", { token: NEW })).json;
  check("the new member is in, with the starter credits", v?.me?.name === "Nina Newcomer" && v.me.credits === 25, v?.me && { name: v.me.name, credits: v.me.credits });
  const on = await req("POST", "/api/table", { token: NEW, body: { action: { type: "profile", function: "Marketing" } } });
  check("onboarding saves the member's function", on.status === 200 && !on.json?.error, on.json);
  noServerErrors();
}

/* ---------- 2. connect Google ---------- */
step = "connect Google";
console.log("\n2. Connect Google");
{
  const s = await req("GET", "/api/integrations/google/start", { as: "m_pro" });
  const to = s.headers.get("location") ?? "";
  const stateCookie = setCookies(s.headers);
  check("Connect Google goes to Google's consent page", s.status === 302 && to.startsWith(`${FAKES}/google/accounts/o/oauth2/v2/auth`), { status: s.status, to });
  const consent = await fetch(to, { redirect: "manual" });
  const back = new URL(consent.headers.get("location") ?? "");
  check("Google sends the member back to Merlin's callback", back.origin + back.pathname === `${BASE}/api/integrations/google/callback`, back.toString());
  const cb = await req("GET", back.pathname + back.search, { as: "m_pro", cookies: stateCookie });
  check("the callback says connected", cb.status === 303 && /google=connected/.test(cb.headers.get("location") ?? ""), cb.headers.get("location"));
  let known: { name: string; email?: string }[] = [];
  for (let i = 0; i < 40 && !known.some((p) => p.name === "John Doe"); i++) {
    await sleep(500);
    const k = await req("GET", "/api/paths?known=1", { as: "m_pro" });
    known = (k.json?.known?.people ?? []) as typeof known;
  }
  check("the first read brings the member's contacts in: John Doe at Acmewidget", known.some((p) => p.name === "John Doe"), known.slice(0, 5));
  const nv = await req("GET", "/api/integrations/google", { as: "m_pro" });
  check("Your network says Google is connected", nv.status === 200 && JSON.stringify(nv.json).includes('"status":"ok"'), JSON.stringify(nv.json).slice(0, 300));
  noServerErrors();
}

/* ---------- 3. open a company ---------- */
step = "open a company";
console.log("\n3. Open a company: Free, the trial, Pro");
{
  const f0 = await credits("m_free");
  const fo = await act("m_free", { type: "unlock", entity: "company", id: ORBIT, field: "identity" });
  const fv = await view("m_free");
  const fc = fv.companies.find((c: { id: string }) => c.id === ORBIT);
  check("Free: opening a company costs 3 credits and names it", fo.status === 200 && f0 - fv.me.credits === 3 && fc?.name === "Orbitline Analytics", { status: fo.status, msg: fo.json?.message, spent: f0 - fv.me.credits, name: fc?.name });
  const t0 = await credits("m_tri");
  const to = await act("m_tri", { type: "unlock", entity: "company", id: ORBIT, field: "identity" });
  const tv = await view("m_tri");
  check("the trial: it opens for 0 credits, with 39 of today's 40 left", to.status === 200 && tv.me.credits === t0 && /39 of today's 40/.test(to.json?.message ?? "") && tv.companies.find((c: { id: string }) => c.id === ORBIT)?.name === "Orbitline Analytics", { msg: to.json?.message, credits: [t0, tv.me.credits] });
  const pv = await view("m_pro");
  const pc = pv.companies.find((c: { id: string }) => c.id === ORBIT);
  check("Pro: open already, with nothing to unlock and nothing spent", pv.me.openAll === true && pc?.name === "Orbitline Analytics" && !pc.hidden, { openAll: pv.me.openAll, name: pc?.name });
  noServerErrors();
}

/* ---------- 4. find an email ---------- */
step = "find an email";
console.log("\n4. Find an email: with Clay, and one Google already knows");
{
  const pv = await view("m_pro");
  const acme = pv.companies.find((c: { id: string }) => c.id === ACME);
  const person = (n: string) => acme?.people.find((p: { cells: { name?: { v?: string } } }) => p.cells.name?.v === n);
  const owen = person("Owen Pryce");
  const st = await req("GET", "/api/integrations/clay/status", { as: "m_pro" });
  check("Clay is on and not connected yet", st.status === 200 && st.json?.status?.on === true && st.json.status.connected === false, st.json?.status);
  const s = await req("GET", `/api/integrations/clay/start?back=${encodeURIComponent("/?p=settings")}`, { as: "m_pro" });
  const to = s.headers.get("location") ?? "";
  check("Connect Clay goes to Clay's consent page", s.status === 302 && to.startsWith(`${CLAY}/oauth/authorize`), { status: s.status, to });
  const consent = await fetch(to, { redirect: "manual" });
  const back = new URL(consent.headers.get("location") ?? "");
  const cb = await req("GET", back.pathname + back.search, { as: "m_pro", cookies: setCookies(s.headers) });
  check("the callback says connected", cb.status === 303 && /clay=connected/.test(cb.headers.get("location") ?? ""), cb.headers.get("location"));
  const r = await req("POST", "/api/integrations/clay/find", { as: "m_pro", body: { kind: "p", id: owen?.id, field: "email" } });
  check("Find email with Clay: Owen's email is found", r.status === 200 && (r.json?.state === "found" || r.json?.state === "finding"), r.json);
  let mine = "";
  for (let i = 0; i < 20 && !mine.includes(OWEN_EMAIL); i++) {
    mine = JSON.stringify((await req("GET", "/api/integrations/clay/status", { as: "m_pro" })).json?.mine ?? {});
    if (!mine.includes(OWEN_EMAIL)) await sleep(500);
  }
  check("  and it is the member's own (in their Clay results)", mine.includes(OWEN_EMAIL), mine.slice(0, 300));
  check("  never in another member's view", !JSON.stringify(await view("m_tri")).includes(OWEN_EMAIL) && !JSON.stringify((await req("GET", "/api/integrations/clay/status", { as: "m_tri" })).json ?? {}).includes(OWEN_EMAIL));
  const k = await req("GET", "/api/paths?known=1", { as: "m_pro" });
  const john = (k.json?.known?.people ?? []).find((p: { name: string }) => p.name === "John Doe");
  check("Google already knows John Doe's email, shown to this member", john?.email === JOHN_EMAIL, john);
  check("  and to nobody else", !JSON.stringify((await req("GET", "/api/paths?known=1", { as: "m_tri" })).json ?? {}).includes(JOHN_EMAIL) && !JSON.stringify(await view("m_tri")).includes(JOHN_EMAIL));
  noServerErrors();
}

/* ---------- 5. draft and mark as sent ---------- */
step = "draft and mark sent";
console.log("\n5. Draft a note and mark it sent");
{
  const key = `${ACME}|john doe`;
  const d = await act("m_pro", { type: "personDraft", op: "save", key, subject: "Your sales seat", body: "Hi John,\n\nA short note about your sales team.\n\nPat" });
  check("the draft is kept", d.status === 200 && d.json?.personDraft?.subject === "Your sales seat", d.json);
  const sent = await act("m_pro", { type: "pipeline.sent", companyId: ACME, channel: "email", to: { name: "John Doe", role: "VP Sales", google: true }, from: "network", intro: false, mark: true });
  check("Mark as sent answers Moved to Sent.", sent.status === 200 && sent.json?.message === "Moved to Sent.", sent.json?.message ?? sent.json);
  const pl = (await req("GET", "/api/table?pipeline=1", { as: "m_pro" })).json;
  const deal = (pl?.entries ?? []).find((e: { company: string }) => e.company === ACME);
  check("the deal is at Sent in the pipeline", deal?.stage === "sent", deal ?? pl);
  noServerErrors();
}

/* ---------- 6. pay and change plan ---------- */
step = "pay and change plan";
console.log("\n6. Pay for Pro, then move to Close");
{
  const sign = (payload: string, ts = Math.floor(Date.now() / 1000)) => `t=${ts},v1=${createHmac("sha256", WHSEC).update(`${ts}.${payload}`, "utf8").digest("hex")}`;
  let evN = 0;
  const hook = (type: string, object: Record<string, unknown>) => {
    const raw = JSON.stringify({ id: `evt_crit_${++evN}`, object: "event", type, created: Math.floor(Date.now() / 1000), livemode: false, data: { object } });
    return req("POST", "/api/billing/webhook", { body: raw, headers: { "stripe-signature": sign(raw), "content-type": "application/json" } });
  };
  const before = (await view("m_free")).me.plan;
  check("before: Free", before?.name === "free", before);
  const ck = await req("POST", "/api/billing", { as: "m_free", body: { op: "checkout", interval: "month", tier: "pro" } });
  check("Checkout answers with Stripe's address", ck.status === 200 && /^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_crit_\d+$/.test(ck.json?.url ?? ""), ck.json);
  const sid = String(ck.json?.url ?? "").split("/").pop()!;
  const f = sessions.get(sid);
  check("  for Pro monthly", f?.get("mode") === "subscription" && f.get("line_items[0][price]") === PRICES.STRIPE_PRICE_MONTH, f && Object.fromEntries(f));
  const metadata: Record<string, string> = {};
  for (const [k, v] of f ?? []) {
    const mm = /^metadata\[(\w+)\]$/.exec(k);
    if (mm) metadata[mm[1]] = v;
  }
  const ref = f?.get("client_reference_id") ?? "";
  const done = await hook("checkout.session.completed", { id: sid, object: "checkout.session", mode: "subscription", client_reference_id: ref, metadata, customer: "cus_crit", subscription: "sub_crit", payment_status: "paid", status: "complete", amount_total: 5900 });
  check("Stripe's signed checkout.session.completed: 200", done.status === 200, done.json);
  const s0 = Math.floor(Date.now() / 1000);
  const paid = await hook("invoice.paid", {
    id: "in_crit1",
    object: "invoice",
    customer: "cus_crit",
    billing_reason: "subscription_create",
    amount_paid: 5900,
    amount_due: 5900,
    status: "paid",
    parent: { type: "subscription_details", subscription_details: { subscription: "sub_crit", metadata: { ref, tier: "pro" } } },
    lines: { data: [{ id: "il_crit1", amount: 5900, period: { start: s0, end: s0 + 30 * 86400 }, pricing: { type: "price_details", price_details: { price: PRICES.STRIPE_PRICE_MONTH, product: "prod_crit" } }, parent: { type: "subscription_item_details", subscription_item_details: { subscription: "sub_crit", proration: false } } }] },
  });
  check("invoice.paid: 200", paid.status === 200, paid.json);
  const after = (await view("m_free")).me.plan;
  check("Pro at once, monthly, subscribed", after?.name === "pro" && after.tier === "pro" && after.subscribed === true, after);
  const unsigned = await req("POST", "/api/billing/webhook", { body: JSON.stringify({ id: "evt_x", type: "invoice.paid", data: { object: {} } }), headers: { "stripe-signature": "t=1,v1=00" } });
  check("an event with a bad signature is refused (400), never a 5xx", unsigned.status === 400, unsigned.status);
  const tier = await req("POST", "/api/billing", { as: "m_free", body: { op: "tier", tier: "close" } });
  const call = stripeCalls.find((c) => c.method === "POST" && c.path === "/v1/subscriptions/sub_crit");
  // Ultra (the old Close) is coming soon by default (lib/soon.ts, owner decision 2026-12-12): the move is refused and Stripe is never asked.
  check("Pro to Ultra: refused while Ultra is coming soon, Stripe not asked", tier.status === 400 && /Ultra is coming soon/.test(tier.json?.error ?? "") && !call, { status: tier.status, json: tier.json, price: call?.form.get("items[0][price]") });
  await hook("customer.subscription.updated", { id: "sub_crit", object: "subscription", customer: "cus_crit", status: "active", cancel_at_period_end: false, cancel_at: null, metadata: { ref, tier: "close" }, items: { data: [{ id: "si_crit", current_period_end: s0 + 30 * 86400, price: { id: PRICES.STRIPE_PRICE_CLOSE_MONTH, recurring: { interval: "month" } } }] } });
  const close = (await view("m_free")).me.plan;
  check("a paid Close from Stripe is kept, under its own tier", close?.tier === "close" && close.canClose === true, close);
  noServerErrors();
}

/* ---------- 7. fix a fact ---------- */
step = "fix a fact";
console.log("\n7. Fix a fact");
{
  const fx = await act("m_pro", { type: "fix", entity: "company", id: FIXCO, field: "industry", value: "SaaS" });
  check("the fix says what happens next", fx.status === 200 && /^Fixed the industry\. You see SaaS now\./.test(fx.json?.message ?? ""), fx.json);
  const ind = async (as: string) => (await view(as)).companies.find((c: { id: string }) => c.id === FIXCO)?.cells?.industry;
  // The fixer's own change at once; another member's view may be up to 3 seconds behind it (lib/fresh.ts): read again until then.
  const mine = await ind("m_pro");
  let theirs = await ind("m_tri");
  for (const end = Date.now() + 3500; !(theirs?.fix?.v === "SaaS") && Date.now() < end; theirs = await ind("m_tri")) await sleep(250);
  check("the fixer sees the fix, another member sees the fact as it is with the fix to pick", mine?.v === "SaaS" && /Retail/.test(theirs?.v ?? "") && theirs?.fix?.v === "SaaS", [mine, theirs]);
  const pick = await act("m_tri", { type: "pickFix", entity: "company", id: FIXCO, field: "industry", pick: "fix" });
  check("another member agrees", pick.status === 200 && !pick.json?.error, pick.json);
  check("now everyone sees SaaS", (await ind("m_peer"))?.v === "SaaS", await ind("m_peer"));
  noServerErrors();
}

/* ---------- 8. in Chromium: desktop and iPhone 13 ---------- */
step = "in the browser";
console.log("\n8. In Chromium, at 1440 x 900 and as an iPhone 13");
{
  const findPlaywright = () => {
    const tries = ["playwright"];
    try {
      const g = spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim();
      if (g) tries.push(path.join(g, "playwright"));
    } catch {}
    for (const p of tries) {
      try {
        return require(p);
      } catch {}
    }
    throw new Error("Playwright isn't installed here.");
  };
  const pw = findPlaywright();
  const browser = await pw.chromium.launch();
  const devices: [string, Record<string, unknown>][] = [
    ["desktop 1440", { viewport: { width: 1440, height: 900 } }],
    ["iPhone 13", { ...pw.devices["iPhone 13"] }],
  ];
  try {
    for (const [label, opts] of devices) {
      const ctx = await browser.newContext({ ...opts, extraHTTPHeaders: { "x-forwarded-for": `10.88.9.${label.length}` } });
      await ctx.addCookies([{ name: "rn_table", value: TOK.m_pro, url: BASE }]);
      const page = await ctx.newPage();
      const errors: string[] = [];
      const bad: string[] = [];
      page.on("console", (msg: { type(): string; text(): string }) => {
        if (msg.type() === "error") errors.push(msg.text());
      });
      page.on("pageerror", (e: Error) => errors.push(`pageerror: ${e.message}`));
      page.on("response", (r: { status(): number; url(): string }) => {
        if (r.status() >= 500) bad.push(`${r.status()} ${r.url()}`);
      });
      await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
      const homeOk = await page.waitForFunction(() => document.body.innerText.length > 200, null, { timeout: 20_000 }).then(() => true, () => false);
      check(`${label}: Home loads`, homeOk);
      await page.goto(`${BASE}/?c=${ACME}`, { waitUntil: "domcontentloaded" });
      const named = await page.waitForFunction(() => document.body.innerText.includes("Acmewidget Robotics"), null, { timeout: 20_000 }).then(() => true, () => false);
      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
      check(`${label}: the company page opens with the company named`, named);
      await page.screenshot({ path: path.join(SHOTS, `critical-${label.replace(/\W+/g, "-").toLowerCase()}.png`) }).catch(() => {});
      check(`${label}: no console or page errors`, errors.length === 0, errors.slice(0, 5));
      check(`${label}: no 5xx`, bad.length === 0, bad.slice(0, 5));
      await ctx.close();
    }

    /* ---------- 9. a locked company on Free: the one Unlock button ---------- */
    step = "unlock on the company page";
    console.log("\n9. A locked company on Free: one Unlock button, at 1440 and 390");
    const shot = (name: string) => path.join(SHOTS, `unlock-${name}.png`);
    for (const [label, opts, coId, coName] of [
      ["1440", { viewport: { width: 1440, height: 900 } }, NIM, "Nimbleworth Labs"],
      ["390", { ...pw.devices["iPhone 13"] }, QUI, "Quillmark Health"],
    ] as [string, Record<string, unknown>, string, string][]) {
      const ctx = await browser.newContext({ ...opts, extraHTTPHeaders: { "x-forwarded-for": `10.88.7.${label.length}` } });
      await ctx.addCookies([{ name: "rn_table", value: TOK.m_lock, url: BASE }]);
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e: Error) => errors.push(`pageerror: ${e.message}`));
      await page.goto(`${BASE}/?c=${coId}`, { waitUntil: "domcontentloaded" });
      const unlock = page.getByRole("button", { name: /^Open · 3 credits$/ });
      const shown = await unlock.first().waitFor({ state: "visible", timeout: 20_000 }).then(() => true, () => false);
      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(800);
      const text = await page.locator("body").innerText();
      check(`${label}: the locked page has one Open button, "Open · 3 credits" (the ui3 glossary, button audit #14)`, shown && (await unlock.filter({ visible: true }).count()) === 1, { shown, n: await unlock.count() });
      check(`${label}: no "Everything on file", no "See what opens it", no line of what opens with it`, !/Everything on file|See what opens|open with it\.|Details open with the company|Free, showing now|Still locked after that/.test(text) && !text.includes(coName), text.slice(0, 400));
      check(`${label}: it still says Locked company, with its free facts`, /Locked company/.test(text));
      await page.screenshot({ path: shot(`${label}-before`) }).catch(() => {});
      const c0 = await credits("m_lock");
      await unlock.first().click();
      // One tap unlocks it (the owner: "When they click, unlock it"): no question first, the toast carries Undo.
      const asked = (await page.getByRole("dialog").filter({ hasText: /3 credits\?/ }).count()) > 0;
      const named = await page.waitForFunction((n: string) => document.body.innerText.includes(n), coName, { timeout: 15_000 }).then(() => true, () => false);
      await page.waitForTimeout(1200);
      const c1 = await credits("m_lock");
      check(`${label}: one tap unlocks it over HTTP for 3 credits, with no question first`, !asked && c0 - c1 === 3, { asked, c0, c1 });
      check(`${label}: the page shows the company open in place: its name and website, no Unlock button`, named && (await page.getByText(/\.example/).count()) > 0 && (await unlock.count()) === 0, { named });
      const undo = page.getByRole("button", { name: /^Undo$/ });
      const hasUndo = await undo.first().isVisible().catch(() => false);
      check(`${label}: the toast says what it spent and offers Undo`, hasUndo && /Unlocked [^.]+ for 3 credits/.test(await page.locator("body").innerText()));
      await page.screenshot({ path: shot(`${label}-after`) }).catch(() => {});
      if (hasUndo) await undo.first().click();
      await page.waitForTimeout(2000);
      const c2 = await credits("m_lock");
      check(`${label}: Undo gives the 3 credits back and locks it again`, c2 === c0 && (await page.getByRole("button", { name: /^Open · 3 credits$/ }).first().waitFor({ state: "visible", timeout: 10_000 }).then(() => true, () => false)), { c0, c2 });
      check(`${label}: no page errors`, errors.length === 0, errors.slice(0, 5));
      await ctx.close();

      // Zero credits: the same button, and its tap opens the wall. Nothing is spent.
      const bctx = await browser.newContext({ ...opts, extraHTTPHeaders: { "x-forwarded-for": `10.88.6.${label.length}` } });
      await bctx.addCookies([{ name: "rn_table", value: TOK.m_broke, url: BASE }]);
      const bp = await bctx.newPage();
      await bp.goto(`${BASE}/?c=${coId}`, { waitUntil: "domcontentloaded" });
      const bu = bp.getByRole("button", { name: /^Open · 3 credits$/ });
      const bShown = await bu.first().waitFor({ state: "visible", timeout: 20_000 }).then(() => true, () => false);
      await bp.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
      check(`${label}: at zero credits the button keeps its label`, bShown && (await credits("m_broke")) === 0);
      await bu.first().click();
      const wall = await bp.getByText("This company needs 3 credits").first().waitFor({ state: "visible", timeout: 5000 }).then(() => true, () => false);
      check(`${label}: at zero credits a tap opens the out-of-credits wall, and nothing is spent`, wall && (await credits("m_broke")) === 0);
      await bp.waitForTimeout(900);
      const box = await bp.locator(".tp-zero").first().boundingBox().catch(() => null);
      const vw = (bp.viewportSize()?.width ?? 0) + 1;
      check(`${label}: the wall sits on screen`, !!box && box.x >= 0 && box.x + box.width <= vw, { box, vw });
      await bp.screenshot({ path: shot(`${label}-wall`) }).catch(() => {});
      await bctx.close();
    }
  } finally {
    await browser.close();
  }
}

step = "the server";
check("no request answered 5xx anywhere", fivexx.length === 0, fivexx);
stopAll();
rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed (critical paths)`);
process.exit(failed ? 1 : 0);
