/**
 * Contract tests of every outside connection, with fakes: the app's own routes and lib code run in
 * this process, and each outside service is a local HTTP server on 127.0.0.1 that answers as the
 * service does. The code reaches them through the test-only base URLs it already has (each honoured
 * only on a test run, RN_SCAN_TEST=1, or a test-only variable a production server never sets):
 *
 *   Google (OAuth, People, Calendar, Gmail)  RN_GOOGLE_API_TEST
 *   Slack (OAuth v2)                         RN_SLACK_API_TEST; the incoming webhook it hands back is on
 *                                            hooks.slack.com, so this process's fetch sends that one host to the fake
 *   The mailer (Resend)                      RN_EMAIL_API_URL
 *   Stripe                                   STRIPE_API_URL
 *   The member's Claude or ChatGPT           a client metadata document on the fake (RN_MCP_TEST=1 lets http on
 *                                            127.0.0.1 be a client id) and its redirect address
 *
 *   npx tsx scripts/test-connections.mts      exits 1 on any failure
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end.
 * Every person and company is made up. A request to any other host is refused and fails the suite.
 *
 *  1. Google connect: Start, Google's consent, the callback; a forged state, another browser's state
 *     and another member's state are refused and keep nothing; the contacts import reads the member's
 *     contacts and finds their company; the refresh token is never kept in the clear.
 *  2. Gmail send: nothing goes without the member's tap (an agent's draft waits, a bearer token or a
 *     request without the tap header is refused); the tap asks Google for gmail.send only, then the
 *     note goes after its 30 seconds, once; Gmail is never asked for a message's text.
 *  3. Slack connect: Start, Slack's authorize, the callback; a bad state never reaches Slack; Cancel is
 *     "denied"; the webhook is kept, the test message goes to it, the bot token is dropped; a webhook
 *     that isn't on hooks.slack.com is refused.
 *  4. Document signing: upload, signers, send (the mailer gets the signer's link), the signer's code,
 *     a wrong hash refused, signed, the final PDF emailed to everyone, a tampered link refused.
 *  5. Agent connect (Claude or ChatGPT): the client's metadata fetched from the fake, the consent,
 *     the code back to the fake's redirect with the state, PKCE (a wrong verifier refused), a code
 *     used twice ends the grant, a return address the client didn't register stops on the page,
 *     Deny goes back as access_denied, and the token works on /api/mcp.
 *  6. Stripe webhook: Checkout through the fake, the signature checked (bad, old, missing, tampered:
 *     400 and nothing changes), Pro once, the same event and the same invoice again change nothing.
 */
import { growJoined } from "./policyOn.mts";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 700)}`);
};

const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-connections-"));

/* =====================================================================================
 * The made-up seed: Jordan (trial) and Bo (Free)
 * ===================================================================================== */
const JORDAN_EMAIL = "jordan@averyadvisory.example";
const seed = {
  builtAt: iso(NOW - 30 * DAY),
  members: [
    { id: "mem_jordan", name: "Jordan Avery", email: JORDAN_EMAIL, title: "Fractional CRO", token: "tok-conn-jordan-0001" },
    { id: "mem_bo", name: "Bo Other", email: "bo.other@example.org", title: "Fractional CMO", token: "tok-conn-bo-0001" },
  ],
  companies: [{ id: "c_cedar", fields: { name: "Cedar and Pine Software", website: "https://www.cedarpine.example", industry: "SaaS", employees: "51–200" } }],
  engagements: [],
  contacts: [{ id: "p_dana", companyId: "c_cedar", engagementId: null, fields: { name: "Dana Whitfield", title: "CEO", relationship: "Decision maker", email: "dana@cedarpine.example", location: "Austin, TX" } }],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const trial = { trialStartedAt: iso(NOW - 3 * DAY), trialEndsAt: iso(NOW + 11 * DAY) };
const lapsed = { trialStartedAt: iso(NOW - 40 * DAY), trialEndsAt: iso(NOW - 19 * DAY) };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({ grow: growJoined(seed.members.map((m) => m.id)),
    ledger: [],
    values: {},
    unlocks: { "c_cedar.identity": ["mem_jordan"], "p_dana.name": ["mem_jordan"], "p_dana.title": ["mem_jordan"], "p_dana.email": ["mem_jordan"] },
    seen: { mem_jordan: iso(NOW - DAY), mem_bo: iso(NOW - DAY) },
    profiles: { mem_jordan: { onboarded: true, function: "Sales", title: "Fractional CRO" }, mem_bo: { onboarded: true, function: "Marketing" } },
    billing: { members: { mem_jordan: trial, mem_bo: lapsed }, events: [], payments: [], ended: [] },
  }),
);

/* =====================================================================================
 * The fakes, one server, by path
 * ===================================================================================== */
type Call = { method: string; path: string; query: string; auth: string; body: string };
const calls: Call[] = [];
const callsTo = (prefix: string) => calls.filter((c) => c.path.startsWith(prefix));
const reply = (res: ServerResponse, status: number, body: unknown, h: Record<string, string> = {}) => {
  res.writeHead(status, { "content-type": "application/json", ...h });
  res.end(JSON.stringify(body));
};
const redirect = (res: ServerResponse, to: string) => {
  res.writeHead(302, { location: to });
  res.end();
};

/* Google */
const SCOPE_SEND = "https://www.googleapis.com/auth/gmail.send";
const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email, email_verified: true })).toString("base64url")}.y`;
const googleCodes = new Map<string, string>();
const googleRefresh = new Set<string>();
const gmailSent: { id: string; threadId: string; text: string }[] = [];
let seq = 0;
/** What the fake Google answers when its consent page is opened: a code, or the member's Cancel. */
let googleConsent: "allow" | "cancel" = "allow";

/* Slack */
const SLACK_HOOK = "https://hooks.slack.com/services/" + "T0CONNTEST/B0CONNTEST/connconnconnconnconnCONN";
const SLACK_BOT = "xoxb-conn-made-up-bot-token";
const slackCodes = new Set<string>();
let slackHookUrl = SLACK_HOOK;
const hookPosts: { path: string; body: string }[] = [];

/* The mailer */
type Mail = { to: string[]; subject: string; text: string; html: string; attachments?: { filename: string; content: string }[] };
const mails: Mail[] = [];

/* Stripe */
const STRIPE_KEY = "sk_test_connections_made_up";
const WHSEC = "whsec_connections_made_up";
const sessions = new Map<string, URLSearchParams>();

/* The member's Claude: its client metadata document and the address it gets the code back on */
const clientBack: URL[] = [];

const fakes = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const u = new URL(req.url ?? "/", "http://x");
  let raw = "";
  for await (const ch of req) raw += ch;
  calls.push({ method: req.method ?? "GET", path: u.pathname, query: u.search, auth: String(req.headers.authorization ?? ""), body: raw });
  const p = u.pathname;
  try {
    /* ---------- Google ---------- */
    if (p === "/google/accounts/o/oauth2/v2/auth") {
      const q = u.searchParams;
      const back = new URL(q.get("redirect_uri")!);
      back.searchParams.set("state", q.get("state") ?? "");
      if (googleConsent === "cancel") back.searchParams.set("error", "access_denied");
      else {
        const code = `g-code-${++seq}`;
        googleCodes.set(code, q.get("scope") ?? "");
        back.searchParams.set("code", code);
        back.searchParams.set("scope", q.get("scope") ?? "");
      }
      return redirect(res, back.toString());
    }
    if (p === "/google/oauth2/token") {
      const f = new URLSearchParams(raw);
      if (f.get("client_secret") !== "conn-google-secret-made-up") return reply(res, 401, { error: "invalid_client" });
      if (f.get("grant_type") === "authorization_code") {
        const scope = googleCodes.get(f.get("code") ?? "");
        if (scope === undefined) return reply(res, 400, { error: "invalid_grant" });
        googleCodes.delete(f.get("code")!);
        const refresh = `G-REFRESH-${++seq}-never-in-the-clear`;
        googleRefresh.add(refresh);
        return reply(res, 200, { access_token: `G-ACCESS-${seq}`, expires_in: 3600, refresh_token: refresh, scope: ["openid", "email", ...scope.split(" ").filter((x) => x.startsWith("https://"))].join(" "), id_token: idToken(JORDAN_EMAIL) });
      }
      if (f.get("grant_type") === "refresh_token" && googleRefresh.has(f.get("refresh_token") ?? "")) return reply(res, 200, { access_token: `G-ACCESS-${++seq}`, expires_in: 3600 });
      return reply(res, 400, { error: "invalid_grant" });
    }
    if (p === "/google/oauth2/revoke") return reply(res, 200, {});
    if (p.startsWith("/google/")) {
      if (!/^Bearer G-ACCESS-\d+$/.test(String(req.headers.authorization ?? ""))) return reply(res, 401, { error: { status: "UNAUTHENTICATED" } });
      if (p === "/google/calendar/calendar/v3/users/me/calendarList") return reply(res, 200, { items: [{ id: "primary", primary: true, accessRole: "owner" }] });
      if (p.startsWith("/google/calendar/calendar/v3/calendars/")) return reply(res, 200, { items: [] });
      if (p === "/google/people/v1/people/me/connections")
        return reply(res, 200, { connections: [{ names: [{ displayName: "Dana Whitfield" }], emailAddresses: [{ value: "dana@cedarpine.example" }], organizations: [{ name: "Cedar and Pine Software", title: "CEO" }] }] });
      if (p === "/google/people/v1/otherContacts") return reply(res, 200, { otherContacts: [] });
      if (p === "/google/gmail/gmail/v1/users/me/messages/send" && req.method === "POST") {
        const b = JSON.parse(raw) as { raw: string; threadId?: string };
        const id = `msg${gmailSent.length + 1}`;
        gmailSent.push({ id, threadId: b.threadId ?? `thr${gmailSent.length + 1}`, text: Buffer.from(b.raw, "base64url").toString("utf8") });
        return reply(res, 200, { id, threadId: gmailSent.at(-1)!.threadId, labelIds: ["SENT"] });
      }
      const mm = /^\/google\/gmail\/gmail\/v1\/users\/me\/messages\/([\w-]+)$/.exec(p);
      if (mm) {
        // Headers only, as asked: a request for anything more gets nothing more.
        const m = gmailSent.find((x) => x.id === mm[1]);
        const mid = m ? /\r\nMessage-ID: (<[^>]+>)/.exec(m.text)?.[1] : null;
        return m ? reply(res, 200, { payload: { headers: [{ name: "Message-ID", value: mid }] } }) : reply(res, 404, { error: { status: "NOT_FOUND" } });
      }
      if (/^\/google\/gmail\/gmail\/v1\/users\/me\/threads\//.test(p)) return reply(res, 200, { messages: [] });
      if (p === "/google/gmail/gmail/v1/users/me/profile") return reply(res, 200, { emailAddress: JORDAN_EMAIL });
      return reply(res, 404, { error: "not a fake Google endpoint" });
    }
    /* ---------- Slack ---------- */
    if (p === "/slack/oauth/v2/authorize") {
      const q = u.searchParams;
      const back = new URL(q.get("redirect_uri")!);
      back.searchParams.set("state", q.get("state") ?? "");
      const code = `s-code-${++seq}`;
      slackCodes.add(code);
      back.searchParams.set("code", code);
      return redirect(res, back.toString());
    }
    if (p === "/slack/api/oauth.v2.access") {
      const f = new URLSearchParams(raw);
      if (f.get("client_id") !== "conn-slack-client" || f.get("client_secret") !== "conn-slack-secret-made-up") return reply(res, 200, { ok: false, error: "invalid_client_id" });
      if (!slackCodes.delete(f.get("code") ?? "")) return reply(res, 200, { ok: false, error: "invalid_code" });
      return reply(res, 200, { ok: true, access_token: SLACK_BOT, token_type: "bot", scope: "incoming-webhook", team: { id: "T0CONNTEST", name: "Avery Advisory" }, incoming_webhook: { channel: "#merlin-alerts", channel_id: "C0CONN", url: slackHookUrl } });
    }
    if (p.startsWith("/hooks/")) {
      hookPosts.push({ path: p, body: raw });
      res.writeHead(200, { "content-type": "text/plain" });
      return res.end("ok");
    }
    /* ---------- the mailer ---------- */
    if (p === "/emails" && req.method === "POST") {
      if (req.headers.authorization !== "Bearer re_test_connections_made_up") return reply(res, 401, { message: "bad key" });
      mails.push(JSON.parse(raw) as Mail);
      return reply(res, 200, { id: `mail_${mails.length}` });
    }
    /* ---------- Stripe ---------- */
    if (p.startsWith("/stripe/")) {
      const sp = p.slice("/stripe".length);
      if (req.headers.authorization !== `Bearer ${STRIPE_KEY}`) return reply(res, 401, { error: { message: "Invalid API Key provided" } });
      const form = new URLSearchParams(req.method === "POST" ? raw : u.search);
      if (sp === "/v1/checkout/sessions" && req.method === "POST") {
        const id = `cs_test_conn_${++seq}`;
        sessions.set(id, form);
        return reply(res, 200, { id, object: "checkout.session", url: `https://checkout.stripe.com/c/pay/${id}` });
      }
      if (sp === "/v1/subscriptions" && req.method === "GET") return reply(res, 200, { object: "list", data: [] });
      if (sp.startsWith("/v1/subscriptions/")) return reply(res, 200, { id: sp.split("/").pop(), object: "subscription", status: "active", items: { data: [{ id: "si_conn" }] } });
      if (sp.startsWith("/v1/coupons/")) return reply(res, 404, { error: { message: "No such coupon" } });
      return reply(res, 404, { error: { message: `Unrecognized request URL (${req.method}: ${sp})` } });
    }
    /* ---------- the member's Claude ---------- */
    if (p === "/claude/client.json") return reply(res, 200, { client_id: CLIENT_ID, client_name: "Claude", redirect_uris: [CLIENT_BACK], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] });
    if (p === "/claude/callback") {
      clientBack.push(new URL(`http://x${req.url}`));
      return reply(res, 200, { ok: true });
    }
    reply(res, 404, { error: "not a fake" });
  } catch (e) {
    reply(res, 500, { error: String((e as Error)?.message ?? e) });
  }
});
await new Promise<void>((r) => fakes.listen(0, "127.0.0.1", () => r()));
const FAKES = `http://127.0.0.1:${(fakes.address() as AddressInfo).port}`;
/*
 * The app's client id and return address name the fake as "localhost": a NextRequest built in this
 * process rewrites 127.0.0.1 to localhost anywhere in its URL (query included), so the app's own
 * name for itself must already be the one Merlin will see. This process's fetch sends it to 127.0.0.1.
 */
const FAKES_LH = FAKES.replace("127.0.0.1", "localhost");
const CLIENT_ID = `${FAKES_LH}/claude/client.json`;
const CLIENT_BACK = `${FAKES_LH}/claude/callback`;

const ORIGIN = "https://post.example.com";
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 3).toString("base64"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: ORIGIN,
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_ID_SECRET: "connections-id-secret-made-up",
  RN_DIGEST: "0",
  // Google, Gmail send
  RN_GOOGLE: "1",
  RN_SEND: "1",
  GOOGLE_CLIENT_ID: "conn-client.apps.example",
  GOOGLE_CLIENT_SECRET: "conn-google-secret-made-up",
  RN_GOOGLE_API_TEST: `${FAKES}/google`,
  // Slack
  SLACK_CLIENT_ID: "conn-slack-client",
  SLACK_CLIENT_SECRET: "conn-slack-secret-made-up",
  RN_SLACK_API_TEST: `${FAKES}/slack`,
  // The mailer
  RESEND_API_KEY: "re_test_connections_made_up",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_EMAIL_API_URL: `${FAKES}/emails`,
  // Stripe
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: STRIPE_KEY,
  STRIPE_WEBHOOK_SECRET: WHSEC,
  STRIPE_API_URL: `${FAKES}/stripe`,
  STRIPE_PRICE_MONTH: "price_conn_pro_m",
  STRIPE_PRICE_YEAR: "price_conn_pro_y",
  STRIPE_PRICE_CLOSE_MONTH: "price_conn_close_m",
  STRIPE_PRICE_CLOSE_YEAR: "price_conn_close_y",
  // The connector
  RN_MCP_TEST: "1",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_EMAIL_REPLY_TO", "RN_GOOGLE_GMAIL", "GOOGLE_GMAIL_CLIENT_ID", "GOOGLE_GMAIL_CLIENT_SECRET", "SLACK_REDIRECT_URL", "RN_AI_DRAFTS", "RN_WORKFLOWS"]) delete process.env[k];

/* Nothing leaves the machine: the fakes answer, Slack's webhook host goes to the fake, anything else is refused. */
const realFetch = globalThis.fetch;
const strays: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith(FAKES)) return realFetch(input, init);
  if (url.startsWith(FAKES_LH)) return realFetch(FAKES + url.slice(FAKES_LH.length), init);
  if (url.startsWith("https://hooks.slack.com/")) return realFetch(`${FAKES}/hooks/${url.slice("https://hooks.slack.com/".length)}`, init);
  strays.push(url.split("?")[0]);
  return new Response("refused by the connections suite", { status: 599 });
}) as typeof fetch;

const stateFile = () => readFileSync(path.join(dir, "intel.json"), "utf8");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const t = await import("../lib/table.ts");
  const { NextRequest } = await import("next/server");
  const G = await import("../lib/google/index.ts");
  const GC = await import("../lib/google/config.ts");
  const S = await import("../lib/send/index.ts");
  const SA = await import("../lib/notify/slackApp.ts");
  const BS = await import("../lib/billing/stripe.ts");
  const GStart = await import("../app/api/integrations/google/start/route.ts");
  const GBack = await import("../app/api/integrations/google/callback/route.ts");
  const SendR = await import("../app/api/send/route.ts");
  const SendC = await import("../app/api/send/connect/route.ts");
  const SlStart = await import("../app/api/integrations/slack/start/route.ts");
  const SlBack = await import("../app/api/integrations/slack/callback/route.ts");
  const DocR = await import("../app/api/documents/route.ts");
  const SignR = await import("../app/api/sign/route.ts");
  const AuthR = await import("../app/api/oauth/authorize/route.ts");
  const TokR = await import("../app/api/oauth/token/route.ts");
  const McpR = await import("../app/api/mcp/route.ts");
  const BillR = await import("../app/api/billing/route.ts");
  const HookR = await import("../app/api/billing/webhook/route.ts");
  const JORDAN = "tok-conn-jordan-0001";
  const BO = "tok-conn-bo-0001";

  type H = (r: unknown, c?: unknown) => Promise<Response>;
  const call = async (h: H, url: string, o: { method?: string; cookies?: string[]; headers?: Record<string, string>; body?: BodyInit } = {}) => {
    const headers: Record<string, string> = { "x-forwarded-for": "198.51.100.30", ...(o.cookies?.length ? { cookie: o.cookies.join("; ") } : {}), ...(o.headers ?? {}) };
    const res = await h(new NextRequest(url.startsWith("http") ? url : ORIGIN + url, { method: o.method ?? "GET", headers, ...(o.body !== undefined ? { body: o.body } : {}) }), undefined);
    const text = await res.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, location: res.headers.get("location") ?? "", setCookies: (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]), json, headers: res.headers };
  };
  const cookieOf = (list: string[], name: string) => list.find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";
  /** Open the fake service's consent page, as the browser does, and read where it sends the member back. */
  const consent = async (url: string) => new URL((await realFetch(url, { redirect: "manual" })).headers.get("location") ?? "");
  const st = async () => t.loadState();

  /* =====================================================================================
   * 1. Google connect
   * ===================================================================================== */
  console.log("\n1. Google connect (OAuth callback and the contacts import)");
  const g1 = await call(GStart.GET as H, "/api/integrations/google/start", { cookies: [`rn_table=${JORDAN}`] });
  const g1state = cookieOf(g1.setCookies, GC.STATE_COOKIE);
  const g1url = new URL(g1.location || "http://none");
  check("Start: to Google's consent page with a one-time state in an httpOnly cookie", g1.status === 302 && g1url.origin + g1url.pathname === `${FAKES}/google/accounts/o/oauth2/v2/auth` && !!g1state && g1url.searchParams.get("state") === g1state, { status: g1.status, to: g1.location });
  const scopes = (g1url.searchParams.get("scope") ?? "").split(" ");
  check("it asks for Calendar and Contacts read-only, offline, and never Gmail's message text", scopes.includes(GC.SCOPE_CONTACTS) && scopes.some((x) => /calendar/.test(x)) && g1url.searchParams.get("access_type") === "offline" && !scopes.some((x) => /gmail\.(readonly|modify|compose)|mail\.google\.com/.test(x)), scopes);
  check("the redirect address is Merlin's callback", g1url.searchParams.get("redirect_uri") === `${ORIGIN}/api/integrations/google/callback`);
  const tokenCalls0 = callsTo("/google/oauth2/token").length;

  // A forged state: refused before Google is asked for anything.
  const forged = await call(GBack.GET as H, `/api/integrations/google/callback?state=forged-${randomBytes(8).toString("hex")}&code=g-code-forged`, { cookies: [`rn_table=${JORDAN}`, `${GC.STATE_COOKIE}=forged`] });
  check("a forged state: back with google=failed", forged.status === 303 && /google=failed/.test(forged.location), forged.location);
  // The real state, but with another browser's cookie: refused, and the state is used up.
  const back1 = await consent(g1.location);
  const wrongCookie = await call(GBack.GET as H, back1.pathname + back1.search, { cookies: [`rn_table=${JORDAN}`, `${GC.STATE_COOKIE}=someone-elses-state`] });
  check("the right state with another browser's cookie: failed", /google=failed/.test(wrongCookie.location), wrongCookie.location);
  const replayed = await call(GBack.GET as H, back1.pathname + back1.search, { cookies: [`rn_table=${JORDAN}`, `${GC.STATE_COOKIE}=${g1state}`] });
  check("and that state can't be used again, even with its own cookie", /google=failed/.test(replayed.location), replayed.location);
  // Started by Jordan, finished by Bo: refused.
  const g2 = await call(GStart.GET as H, "/api/integrations/google/start", { cookies: [`rn_table=${JORDAN}`] });
  const back2 = await consent(g2.location);
  const otherMember = await call(GBack.GET as H, back2.pathname + back2.search, { cookies: [`rn_table=${BO}`, `${GC.STATE_COOKIE}=${cookieOf(g2.setCookies, GC.STATE_COOKIE)}`] });
  check("a state another member started: failed", /google=failed/.test(otherMember.location), otherMember.location);
  check("none of these reached Google's token endpoint, and nothing was kept", callsTo("/google/oauth2/token").length === tokenCalls0 && !(await st()).network?.mem_jordan?.google && !(await st()).network?.mem_bo?.google);
  // Cancel on Google's page.
  googleConsent = "cancel";
  const g3 = await call(GStart.GET as H, "/api/integrations/google/start", { cookies: [`rn_table=${JORDAN}`] });
  const back3 = await consent(g3.location);
  const cancelled = await call(GBack.GET as H, back3.pathname + back3.search, { cookies: [`rn_table=${JORDAN}`, `${GC.STATE_COOKIE}=${cookieOf(g3.setCookies, GC.STATE_COOKIE)}`] });
  check("Cancel on Google's page: not connected, nothing kept", /google=(denied|blocked)/.test(cancelled.location) && !(await st()).network?.mem_jordan?.google, cancelled.location);
  googleConsent = "allow";
  // The real thing.
  const g4 = await call(GStart.GET as H, "/api/integrations/google/start", { cookies: [`rn_table=${JORDAN}`] });
  const back4 = await consent(g4.location);
  const ok = await call(GBack.GET as H, back4.pathname + back4.search, { cookies: [`rn_table=${JORDAN}`, `${GC.STATE_COOKIE}=${cookieOf(g4.setCookies, GC.STATE_COOKIE)}`] });
  check("the callback: connected, the state cookie cleared, no referrer", ok.status === 303 && /\?p=network&google=connected$/.test(ok.location) && ok.headers.get("referrer-policy") === "no-referrer" && ok.setCookies.some((c) => c === `${GC.STATE_COOKIE}=`), { to: ok.location, set: ok.setCookies });
  const exch = callsTo("/google/oauth2/token").at(-1);
  check("the code was swapped with Merlin's client and the same redirect address", !!exch && new URLSearchParams(exch.body).get("redirect_uri") === `${ORIGIN}/api/integrations/google/callback` && new URLSearchParams(exch.body).get("client_id") === "conn-client.apps.example");
  const link = (await st()).network?.mem_jordan?.google;
  check("the link is kept sealed: never the refresh token in the clear", !!link && link.status === "ok" && !stateFile().includes("never-in-the-clear"), link && { status: link.status, scopes: link.scopes });
  let names: string[] = [];
  for (let i = 0; i < 40; i++) {
    if (!G.isSyncing("mem_jordan")) {
      const v = (await G.networkView(JORDAN)) as { companies?: { name?: string }[] } | null;
      names = (v?.companies ?? []).map((c) => String(c.name ?? ""));
      if (names.length) break;
    }
    await sleep(100);
  }
  check("the contacts import: the member's contact brings Cedar and Pine Software into their network", names.includes("Cedar and Pine Software"), names);
  const peopleCalls = callsTo("/google/people/");
  check("the import read the member's own contacts with the access token Google gave", peopleCalls.length > 0 && peopleCalls.every((c) => /^Bearer G-ACCESS-\d+$/.test(c.auth)));
  const boNet = (await G.networkView(BO)) as { companies?: { name?: string }[] } | null;
  check("Bo sees none of it", !(boNet?.companies ?? []).some((c) => c.name === "Cedar and Pine Software") && !JSON.stringify(boNet).includes("Dana"), boNet);

  /* =====================================================================================
   * 2. Gmail send
   * ===================================================================================== */
  console.log("\n2. Gmail send: only after the member's tap, never reading a message");
  const draft = (key: string) => ({
    key,
    to: "dana@cedarpine.example",
    toName: "Dana Whitfield",
    subject: "Cedar and Pine: a quick idea",
    body: "Hi Dana,\n\nWould 20 minutes next week help?\n\nJordan",
    kind: "record",
    company: t.tableInternals.pubId("c_cedar"),
    effect: { type: "pipeline.sent", companyId: t.tableInternals.pubId("c_cedar"), from: "record", channel: "email", to: { name: "Dana Whitfield", role: "CEO" } },
  });
  const tap = { "content-type": "application/json", origin: ORIGIN, "x-rn-tap": "1" };
  // An agent (the connector's queue_note) can only leave a draft.
  const agentItem = await S.queueFromAgent((await t.memberById("mem_jordan"))!, { to: "dana@cedarpine.example", to_name: "Dana Whitfield", subject: "From the agent", body: "Drafted by the member's agent." });
  check("an agent's draft waits for the member", agentItem.status === "draft", agentItem.status);
  const bearer = await call(SendR.POST as H, "/api/send", { method: "POST", cookies: [`rn_table=${JORDAN}`], headers: { ...tap, authorization: "Bearer tpat_anything" }, body: JSON.stringify({ op: "approve", draft: draft("send:bearer") }) });
  check("a bearer token can't approve: 403", bearer.status === 403, bearer.json);
  const noTap = await call(SendR.POST as H, "/api/send", { method: "POST", cookies: [`rn_table=${JORDAN}`], headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ op: "approve", draft: draft("send:notap") }) });
  check("a request without the page's tap header: 403", noTap.status === 403, noTap.json);
  const elsewhere = await call(SendR.POST as H, "/api/send", { method: "POST", cookies: [`rn_table=${JORDAN}`], headers: { ...tap, origin: "https://evil.example" }, body: JSON.stringify({ op: "approve", draft: draft("send:origin") }) });
  check("a request from another site: 403", elsewhere.status === 403, elsewhere.json);
  await S.sendDue(Date.now() + 10 * DAY);
  check("none of that sent anything, even a day later", gmailSent.length === 0 && callsTo("/google/gmail/").length === 0);
  // The member's tap.
  const a1 = await call(SendR.POST as H, "/api/send", { method: "POST", cookies: [`rn_table=${JORDAN}`], headers: tap, body: JSON.stringify({ op: "approve", draft: draft("send:tap1") }) });
  const item = (a1.json?.item ?? {}) as { id?: string; status?: string };
  check("the tap: the note waits on Google's permission to send", a1.status === 200 && item.status === "grant" && typeof a1.json?.grant === "string", a1.json);
  const sc = await call(SendC.GET as H, `/api/send/connect?d=${encodeURIComponent(item.id ?? "")}&back=${encodeURIComponent("/?p=today")}`, { cookies: [`rn_table=${JORDAN}`] });
  const scUrl = new URL(sc.location || "http://none");
  const sendScopes = (scUrl.searchParams.get("scope") ?? "").split(" ");
  check("Google is asked for gmail.send only (with sign-in), never a read scope", sc.status === 302 && sendScopes.includes(SCOPE_SEND) && sendScopes.filter((x) => x.startsWith("https://")).length === 1 && !sendScopes.some((x) => /readonly|modify|metadata|mail\.google\.com/.test(x)), sendScopes);
  const sendBack = await consent(sc.location);
  const granted = await call(GBack.GET as H, sendBack.pathname + sendBack.search, { cookies: [`rn_table=${JORDAN}`, `${S.SEND_STATE_COOKIE}=${cookieOf(sc.setCookies, S.SEND_STATE_COOKIE)}`] });
  check("back from Google: to the page it was approved on", granted.status === 303 && granted.location === `${ORIGIN}/?p=today#rn-send=send.${item.id}`, granted.location);
  check("inside the 30 seconds to undo: nothing sent", (await S.sendDue(Date.now() + 5_000, "mem_jordan")) === 0 && gmailSent.length === 0);
  const n1 = await S.sendDue(Date.now() + 31_000, "mem_jordan");
  check("after them: sent once, from the member's Gmail, to Dana, the note as approved", n1 === 1 && gmailSent.length === 1 && /\r\nTo: "Dana Whitfield" <dana@cedarpine\.example>\r\n/.test(gmailSent[0].text) && /^From: "Jordan Avery" <jordan@averyadvisory\.example>/m.test(gmailSent[0].text), { n1, sent: gmailSent.length });
  check("sending again sends nothing", (await S.sendDue(Date.now() + 120_000, "mem_jordan")) === 0 && gmailSent.length === 1);
  const again = await call(SendR.POST as H, "/api/send", { method: "POST", cookies: [`rn_table=${JORDAN}`], headers: tap, body: JSON.stringify({ op: "approve", draft: draft("send:tap1") }) });
  check("a second tap on the same draft sends nothing more", again.json?.again === true && (await S.sendDue(Date.now() + 120_000, "mem_jordan")) === 0 && gmailSent.length === 1, again.json);
  check("the agent's draft is still waiting, never sent", !gmailSent.some((m) => /From the agent/.test(m.text)) && (await S.sendView(JORDAN)).items.some((x) => x.id === agentItem.id && x.status === "draft"));
  const gmailCalls = callsTo("/google/gmail/");
  check(
    "Gmail is only asked to send, and for the sent note's Message-ID header: never a message's text, a list or a search",
    gmailCalls.length > 0 &&
      gmailCalls.every((c) => (c.method === "POST" && c.path.endsWith("/messages/send")) || (c.method === "GET" && /\/messages\/msg\d+$/.test(c.path) && /format=metadata/.test(c.query) && /metadataHeaders=Message-ID/.test(c.query))) &&
      !gmailCalls.some((c) => /format=(full|raw)|[?&]q=/.test(c.query) || /\/messages$/.test(c.path)),
    gmailCalls.map((c) => `${c.method} ${c.path}${c.query}`),
  );
  check("the sent note's text isn't kept in Merlin", !stateFile().includes("Would 20 minutes next week help?"));

  /* =====================================================================================
   * 3. Slack connect
   * ===================================================================================== */
  console.log("\n3. Slack connect");
  const accessCalls = () => callsTo("/slack/api/oauth.v2.access").length;
  const s1 = await call(SlStart.GET as H, "/api/integrations/slack/start", { cookies: [`rn_table=${JORDAN}`] });
  const s1url = new URL(s1.location || "http://none");
  const s1state = cookieOf(s1.setCookies, SA.STATE_COOKIE);
  check("Start: to Slack's authorize page, incoming-webhook only, a one-time state in a cookie", s1.status === 302 && s1url.origin + s1url.pathname === `${FAKES}/slack/oauth/v2/authorize` && s1url.searchParams.get("scope") === "incoming-webhook" && s1url.searchParams.get("state") === s1state && !!s1state, s1.location);
  const forgedSlack = await call(SlBack.GET as H, "/api/integrations/slack/callback?state=forged&code=s-code-forged", { cookies: [`rn_table=${JORDAN}`, `${SA.STATE_COOKIE}=forged`] });
  check("a forged state: slack=failed, and Slack is never asked to swap a code", /slack=failed/.test(forgedSlack.location) && accessCalls() === 0, forgedSlack.location);
  const deny = await call(SlBack.GET as H, `/api/integrations/slack/callback?state=${encodeURIComponent(s1state)}&error=access_denied`, { cookies: [`rn_table=${JORDAN}`, `${SA.STATE_COOKIE}=${s1state}`] });
  check("Cancel on Slack's page: slack=denied, nothing kept", /slack=denied/.test(deny.location) && !(await st()).integrations?.members?.mem_jordan?.slack && accessCalls() === 0, deny.location);
  const s2 = await call(SlStart.GET as H, "/api/integrations/slack/start", { cookies: [`rn_table=${JORDAN}`] });
  const s2back = await consent(s2.location);
  const s2ok = await call(SlBack.GET as H, s2back.pathname + s2back.search, { cookies: [`rn_table=${JORDAN}`, `${SA.STATE_COOKIE}=${cookieOf(s2.setCookies, SA.STATE_COOKIE)}`] });
  // REL-1 (owner QA audit 2026-12-10): a shared channel comes back as slack=confirm and waits for the member's yes on Merlin.
  check("the callback for a shared channel: slack=confirm", s2ok.status === 303 && /slack=confirm$/.test(s2ok.location), s2ok.location);
  const swap = callsTo("/slack/api/oauth.v2.access").at(-1);
  check("the code was swapped once, with the app's secret and the same redirect address", accessCalls() === 1 && new URLSearchParams(swap?.body ?? "").get("redirect_uri") === `${ORIGIN}/api/integrations/slack/callback`);
  const waitView = (await (await import("../lib/notify")).integrationsView(JORDAN))!;
  check("before the yes: the channel is shown by name, nothing is posted, nothing is connected", hookPosts.length === 0 && waitView.slackWaiting?.channel === "#merlin-alerts" && waitView.slack === null && !JSON.stringify(waitView).includes("connconn"), { posts: hookPosts.length, waiting: waitView.slackWaiting });
  const IntegRoute = await import("../app/api/integrations/route");
  const yesSlack = await call(IntegRoute.POST as H, "/api/integrations", { method: "POST", cookies: [`rn_table=${JORDAN}`], headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "confirmSlack" }) });
  const yesView = yesSlack.json?.view as { slack?: { channel?: string } | null; slackWaiting?: unknown } | undefined;
  check("the member's yes: 200, connected to the channel", yesSlack.status === 200 && yesView?.slack?.channel === "#merlin-alerts" && yesView?.slackWaiting === null, yesSlack.status);
  check("the test message went to the channel's webhook: Merlin is connected to #merlin-alerts", hookPosts.length === 1 && hookPosts[0].path === "/hooks/services/T0CONNTEST/B0CONNTEST/connconnconnconnconnCONN" && hookPosts[0].body.includes("Merlin is connected to #merlin-alerts"), hookPosts.map((h) => h.body.slice(0, 200)));
  const kept = (await st()).integrations?.members?.mem_jordan?.slack as { url?: string; channel?: string } | undefined;
  check("the webhook is kept for the member, and the bot token Slack also sent is dropped", kept?.url === SLACK_HOOK && kept?.channel === "#merlin-alerts" && !stateFile().includes(SLACK_BOT), kept && { channel: kept.channel });
  slackHookUrl = "https://hooks.evil.example/services/T/B/x";
  const s3 = await call(SlStart.GET as H, "/api/integrations/slack/start", { cookies: [`rn_table=${BO}`] });
  const s3back = await consent(s3.location);
  const s3bad = await call(SlBack.GET as H, s3back.pathname + s3back.search, { cookies: [`rn_table=${BO}`, `${SA.STATE_COOKIE}=${cookieOf(s3.setCookies, SA.STATE_COOKIE)}`] });
  check("a webhook that isn't on hooks.slack.com: failed, nothing kept, nothing posted", /slack=failed/.test(s3bad.location) && !(await st()).integrations?.members?.mem_bo?.slack && hookPosts.length === 1, s3bad.location);
  slackHookUrl = SLACK_HOOK;

  /* =====================================================================================
   * 4. Document signing
   * ===================================================================================== */
  console.log("\n4. Document signing");
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const src = await PDFDocument.create();
  const font = await src.embedFont(StandardFonts.Helvetica);
  src.addPage([612, 792]).drawText("Consulting Agreement between Jordan Avery and Cedar and Pine Software (made up)", { x: 54, y: 730, size: 12, font });
  const pdf = await src.save();
  const docJson = { "content-type": "application/json", origin: ORIGIN };
  const up = await call(DocR.POST as H, `/api/documents?op=upload&name=${encodeURIComponent("Cedar agreement.pdf")}`, { method: "POST", cookies: [`rn_table=${JORDAN}`], headers: { "content-type": "application/pdf", origin: ORIGIN }, body: Buffer.from(pdf) });
  const docId = String(up.json?.id ?? "");
  check("upload: a draft", up.status === 200 && up.json?.status === "draft" && !!docId, up.json);
  const upd = await call(DocR.POST as H, "/api/documents", {
    method: "POST",
    cookies: [`rn_table=${JORDAN}`],
    headers: docJson,
    body: JSON.stringify({ op: "update", id: docId, title: "Cedar agreement", signers: [{ id: "new_dana", name: "Dana Whitfield", email: "dana@cedarpine.example" }], fields: [{ id: "sig1", page: 0, x: 0.1, y: 0.8, w: 0.3, h: 0.05, kind: "signature", signer: "new_dana" }] }),
  });
  check("the signer and her Signature field are placed", upd.status === 200 && (upd.json?.signers as unknown[])?.length === 1, upd.json);
  const mailsBefore = mails.length;
  const boSend = await call(DocR.POST as H, "/api/documents", { method: "POST", cookies: [`rn_table=${BO}`], headers: docJson, body: JSON.stringify({ op: "send", id: docId }) });
  check("another member can't send it", boSend.status >= 400 && mails.length === mailsBefore, boSend.status);
  const sent = await call(DocR.POST as H, "/api/documents", { method: "POST", cookies: [`rn_table=${JORDAN}`], headers: docJson, body: JSON.stringify({ op: "send", id: docId, message: "Here it is." }) });
  const toDana = mails.slice(mailsBefore);
  check("send: the mailer gets one email, to Dana, with her own signing link", sent.status === 200 && toDana.length === 1 && toDana[0].to[0] === "dana@cedarpine.example" && /\/sign\/ds_/.test(toDana[0].text), { status: sent.status, mails: toDana.map((m) => [m.to, m.subject]) });
  const signTok = /\/sign\/(ds_[^\s"<]+)/.exec(toDana[0]?.text ?? "")?.[1] ?? "";
  const sign = (body: Record<string, unknown>, ip = "203.0.113.40") => call(SignR.POST as H, "/api/sign", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip, "user-agent": "Mozilla/5.0 (made-up signer)" }, body: JSON.stringify(body) });
  const view = await sign({ token: signTok, op: "view" });
  const hash = String(view.json?.sha256 ?? "");
  check("the signer opens her link: the document and its fingerprint", view.status === 200 && /^[0-9a-f]{64}$/.test(hash), view.json && { status: view.json.status });
  const tampered = await sign({ token: signTok.slice(0, -2) + (signTok.endsWith("AA") ? "BB" : "AA"), op: "view" });
  check("a tampered link opens nothing", tampered.status >= 400 || !!tampered.json?.error, tampered.status);
  const early = await sign({ token: signTok, op: "sign", name: "Dana Whitfield", method: "typed", consent: true, hash, values: {} });
  check("signing before the emailed code: refused", !!early.json?.error, early.json);
  const mc = mails.length;
  await sign({ token: signTok, op: "code" });
  const code = /Your code: (\d{6})/.exec(mails.slice(mc).find((m) => m.to[0] === "dana@cedarpine.example")?.text ?? "")?.[1] ?? "";
  check("her code goes out through the mailer, to her", /^\d{6}$/.test(code));
  const verified = await sign({ token: signTok, op: "verify", code });
  check("the code confirms her", verified.status === 200 && !verified.json?.error, verified.json);
  const wrongHash = await sign({ token: signTok, op: "sign", name: "Dana Whitfield", method: "typed", consent: true, hash: "0".repeat(64), values: {} });
  check("a fingerprint that isn't the document she read: refused", /out of date/.test(String(wrongHash.json?.error ?? "")), wrongHash.json);
  const mf = mails.length;
  const signed = await sign({ token: signTok, op: "sign", name: "Dana Whitfield", method: "typed", consent: true, hash, values: {} });
  check("signed", signed.status === 200 && !signed.json?.error, signed.json);
  for (let i = 0; i < 30 && mails.length - mf < 2; i++) await sleep(50);
  const finals = mails.slice(mf).filter((m) => (m.attachments ?? []).some((a) => /\.pdf$/i.test(a.filename)));
  const finalTo = finals.map((m) => m.to[0]).sort();
  check("the final PDF goes to everyone through the mailer: Dana and Jordan", finalTo.includes("dana@cedarpine.example") && finalTo.includes(JORDAN_EMAIL), mails.slice(mf).map((m) => [m.to, m.subject, (m.attachments ?? []).map((a) => a.filename)]));
  const pdfBack = Buffer.from(finals[0]?.attachments?.find((a) => /\.pdf$/i.test(a.filename))?.content ?? "", "base64");
  check("the attachment is a PDF", pdfBack.subarray(0, 5).toString() === "%PDF-");
  const twice = await sign({ token: signTok, op: "sign", name: "Dana Whitfield", method: "typed", consent: true, hash, values: {} });
  check("she can't sign twice", /signed it already/.test(String(twice.json?.error ?? "")), twice.json);

  /* =====================================================================================
   * 5. Agent connect (Claude or ChatGPT)
   * ===================================================================================== */
  console.log("\n5. Agent connect (the member's Claude or ChatGPT)");
  const verifier = randomBytes(40).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authUrl = (o: Record<string, string> = {}) =>
    `/api/oauth/authorize?${new URLSearchParams({ response_type: "code", client_id: CLIENT_ID, redirect_uri: CLIENT_BACK, code_challenge: challenge, code_challenge_method: "S256", state: "claude-state-123", resource: `${ORIGIN}/api/mcp`, ...o })}`;
  const az = await call(AuthR.GET as H, authUrl());
  const reqId = new URL(az.location || "http://x").searchParams.get("r") ?? "";
  check("the app's request: Merlin reads the client's metadata from it and opens the consent page", az.status === 302 && az.location.startsWith(`${ORIGIN}/oauth/consent?r=`) && !!reqId && callsTo("/claude/client.json").length >= 1, { to: az.location, fetched: callsTo("/claude/").map((c) => c.path), strays });
  const info = await call(AuthR.GET as H, `/api/oauth/authorize?r=${encodeURIComponent(reqId)}&info=1`, { cookies: [`rn_table=${JORDAN}`] });
  check("the consent page names the app and where it goes back to", info.json?.app === "Claude" && info.json?.returnsTo === new URL(CLIENT_BACK).host && info.json?.signedIn === true, info.json);
  const badBack = await call(AuthR.GET as H, authUrl({ redirect_uri: "https://evil.example/callback" }));
  check("a return address the app didn't register: stops on Merlin's page, nothing goes to it", badBack.status === 302 && /\/oauth\/consent\?e=redirect/.test(badBack.location), badBack.location);
  const noPkce = await call(AuthR.GET as H, authUrl({ code_challenge_method: "plain" }));
  check("no PKCE S256: back to the app with invalid_request", noPkce.location.startsWith(CLIENT_BACK) && new URL(noPkce.location).searchParams.get("error") === "invalid_request", noPkce.location);
  const crossSite = await call(AuthR.POST as H, "/api/oauth/authorize", { method: "POST", cookies: [`rn_table=${JORDAN}`], headers: { "content-type": "application/json", origin: "https://evil.example" }, body: JSON.stringify({ r: reqId, allow: true }) });
  check("an answer from another site: 403", crossSite.status === 403);
  const allow = await call(AuthR.POST as H, "/api/oauth/authorize", { method: "POST", cookies: [`rn_table=${JORDAN}`], headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ r: reqId, allow: true }) });
  const backTo = new URL(String(allow.json?.redirect ?? "http://none"));
  await fetch(backTo.toString());
  const got = clientBack.at(-1);
  check("Allow: the app gets a code back on its own address, with its state and Merlin as the issuer", allow.status === 200 && backTo.origin + backTo.pathname === CLIENT_BACK && !!got?.searchParams.get("code") && got?.searchParams.get("state") === "claude-state-123" && got?.searchParams.get("iss") === ORIGIN, allow.json);
  const code1 = got?.searchParams.get("code") ?? "";
  const tokenReq = (f: Record<string, string>) => call(TokR.POST as H, "/api/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(f).toString() });
  const wrongVer = await tokenReq({ grant_type: "authorization_code", code: code1, client_id: CLIENT_ID, redirect_uri: CLIENT_BACK, code_verifier: randomBytes(40).toString("base64url") });
  check("a wrong PKCE verifier: invalid_grant", wrongVer.status === 400 && wrongVer.json?.error === "invalid_grant", wrongVer.json);
  const tok = await tokenReq({ grant_type: "authorization_code", code: code1, client_id: CLIENT_ID, redirect_uri: CLIENT_BACK, code_verifier: verifier, resource: `${ORIGIN}/api/mcp` });
  const access = String(tok.json?.access_token ?? "");
  check("the right verifier: an access token and a refresh token", tok.status === 200 && !!access && !!tok.json?.refresh_token && tok.json?.token_type === "Bearer", tok.json && { status: tok.status, error: tok.json.error });
  const mcp = (bearer: string | null, body: unknown) =>
    call(McpR.POST as H, "/api/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) }, body: JSON.stringify(body) });
  const noAuth = await mcp(null, { jsonrpc: "2.0", id: 1, method: "tools/list" });
  check("/api/mcp without a token: 401 naming the resource metadata", noAuth.status === 401 && /resource_metadata=/.test(noAuth.headers.get("www-authenticate") ?? ""));
  const list = await mcp(access, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  const tools = ((list.json?.result as { tools?: { name: string }[] } | undefined)?.tools ?? []).map((x) => x.name);
  check("/api/mcp with the token: the member's tools", list.status === 200 && tools.includes("my_account"), { status: list.status, n: tools.length });
  const reuse = await tokenReq({ grant_type: "authorization_code", code: code1, client_id: CLIENT_ID, redirect_uri: CLIENT_BACK, code_verifier: verifier });
  check("the same code used twice: refused", reuse.status === 400 && reuse.json?.error === "invalid_grant", reuse.json);
  const afterReuse = await mcp(access, { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} });
  check("and the grant it made is ended: the token stops working", afterReuse.status === 401, afterReuse.status);
  const az2 = await call(AuthR.GET as H, authUrl({ state: "claude-state-deny" }));
  const deny2 = await call(AuthR.POST as H, "/api/oauth/authorize", { method: "POST", cookies: [`rn_table=${JORDAN}`], headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ r: new URL(az2.location).searchParams.get("r"), allow: false }) });
  const denied = new URL(String(deny2.json?.redirect ?? "http://none"));
  check("Deny: back to the app with access_denied and its state, no code", denied.origin + denied.pathname === CLIENT_BACK && denied.searchParams.get("error") === "access_denied" && denied.searchParams.get("state") === "claude-state-deny" && !denied.searchParams.get("code"));

  /* =====================================================================================
   * 6. Stripe webhook
   * ===================================================================================== */
  console.log("\n6. Stripe: Checkout and the signed webhook");
  const ref = t.tableInternals.billingRef("mem_bo");
  const meBo = async () => (await t.buildView(BO)).me!;
  check("before: Bo is on Free", (await meBo()).plan?.name === "free");
  const ck = await call(BillR.POST as H, "/api/billing", { method: "POST", cookies: [`rn_table=${BO}`], headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ op: "checkout", interval: "month", tier: "pro" }) });
  const sid = String(ck.json?.url ?? "").split("/").pop() ?? "";
  const form = sessions.get(sid);
  check("Checkout is asked of Stripe with the member's opaque ref, never their id", ck.status === 200 && !!form && form.get("client_reference_id") === ref && form.get("line_items[0][price]") === "price_conn_pro_m" && ![...(form?.values() ?? [])].some((v) => v.includes("mem_bo")), ck.json);
  check("nothing changes until Stripe says it was paid", (await meBo()).plan?.name === "free");
  const nowS = () => Math.floor(Date.now() / 1000);
  const meta: Record<string, string> = {};
  for (const [k, v] of form ?? []) {
    const m = /^metadata\[(\w+)\]$/.exec(k);
    if (m) meta[m[1]] = v;
  }
  const evt = (type: string, object: Record<string, unknown>, id: string) => ({ id, object: "event", type, created: nowS(), livemode: false, data: { object } });
  const completed = evt("checkout.session.completed", { id: sid, object: "checkout.session", mode: "subscription", client_reference_id: ref, metadata: meta, customer: "cus_conn", subscription: "sub_conn", payment_status: "paid", status: "complete", amount_total: 5900 }, "evt_conn_1");
  const hook = (ev: object, o: { secret?: string; ts?: number; header?: string | null; raw?: string } = {}) => {
    const raw = o.raw ?? JSON.stringify(ev);
    const header = o.header === undefined ? BS.signFor(JSON.stringify(ev), o.secret ?? WHSEC, o.ts ?? nowS()) : o.header;
    return call(HookR.POST as H, "/api/billing/webhook", { method: "POST", headers: header === null ? {} : { "stripe-signature": header }, body: raw });
  };
  const billing0 = JSON.stringify((await st()).billing);
  const bad = await hook(completed, { secret: "whsec_someone_else" });
  const old = await hook(completed, { ts: nowS() - 3600 });
  const none = await hook(completed, { header: null });
  const changed = await hook(completed, { raw: JSON.stringify(completed).replace('"amount_total":5900', '"amount_total":1') });
  check("a wrong secret, an hour-old signature, no signature, a changed body: each 400", [bad.status, old.status, none.status, changed.status].every((x) => x === 400), [bad.status, old.status, none.status, changed.status]);
  check("and nothing changed: still Free", JSON.stringify((await st()).billing) === billing0 && (await meBo()).plan?.name === "free");
  const okHook = await hook(completed);
  const bo1 = await meBo();
  check("the signed event: 200, and Bo is on Pro at once", okHook.status === 200 && bo1.plan?.name === "pro" && bo1.plan.subscribed === true, { status: okHook.status, plan: bo1.plan?.name });
  const start = nowS();
  const end = start + 30 * 86400;
  const paid = evt(
    "invoice.paid",
    {
      id: "in_conn_1",
      object: "invoice",
      customer: "cus_conn",
      billing_reason: "subscription_create",
      amount_paid: 5900,
      amount_due: 5900,
      status: "paid",
      parent: { type: "subscription_details", subscription_details: { subscription: "sub_conn", metadata: { ref, tier: "pro" } } },
      lines: { data: [{ id: "il_conn_1", amount: 5900, period: { start, end }, pricing: { type: "price_details", price_details: { price: "price_conn_pro_m", product: "prod_conn" } }, parent: { type: "subscription_item_details", subscription_item_details: { subscription: "sub_conn", proration: false } } }] },
    },
    "evt_conn_2",
  );
  const c0 = bo1.credits;
  check("invoice.paid: 200", (await hook(paid)).status === 200);
  const c1 = (await meBo()).credits;
  const grants = () => st().then((s) => s.ledger.filter((l) => l.memberId === "mem_bo" && l.reason === "plan").length);
  check("Pro's credits land once", c1 > c0 && (await grants()) === 1, { c0, c1 });
  const dupe = await hook(paid);
  const sameInvoice = await hook({ ...paid, id: "evt_conn_2_again" });
  const dupeCompleted = await hook(completed);
  check("replay: the same event, the same invoice under a new event id, the checkout again: 200, nothing more", dupe.status === 200 && sameInvoice.status === 200 && dupeCompleted.status === 200 && (await meBo()).credits === c1 && (await grants()) === 1 && (await meBo()).plan?.name === "pro", { dupe: dupe.json, credits: (await meBo()).credits });

  check("no request left the machine", strays.length === 0, strays);
}

try {
  await main();
} catch (e) {
  failed++;
  console.log(`FAIL the suite stopped: ${(e as Error).stack ?? e}`);
} finally {
  fakes.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
