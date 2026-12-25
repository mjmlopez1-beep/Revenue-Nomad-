/**
 * What Claude's connector directory and ChatGPT's app directory check on the connector, before a
 * person ever reviews it (docs/directory, the packet the owner submits from):
 *
 *  - the sign-in handshake: an unauthenticated call is a 401 whose WWW-Authenticate names the
 *    protected resource metadata (RFC 9728); both discovery documents at the root and with the
 *    MCP path after them; the authorization server metadata (RFC 8414) with S256 PKCE, dynamic
 *    registration, Client ID Metadata Documents, "none" at the token endpoint and RFC 9207 iss;
 *  - registration for Claude's and ChatGPT's callback addresses, the code flow with PKCE S256 and a
 *    form-urlencoded token request, iss on the redirect, refresh rotation, and PKCE refused without
 *    S256 or with the wrong verifier;
 *  - a Client ID Metadata Document shaped like ChatGPT's (a list of methods with "none" in it, a
 *    singular preference for another) is accepted, and one that can't use "none" is not;
 *  - tools/list: every tool has a title and explicit readOnlyHint, destructiveHint and openWorldHint
 *    booleans that agree with what it does (Agent access's groups: read, add, spend, send), a short
 *    name and a description;
 *  - for ChatGPT, a plans link in an answer becomes the public plans; the domain check answers its
 *    token as plain text; the connector page is public and names the address and where to get help.
 *
 *   BASE=http://localhost:4600 npx tsx scripts/test-mcp-directory.mts
 *
 * Run against a server started with RN_MCP_TEST=1 (metadata documents over http on localhost) and,
 * for the domain check, RN_OPENAI_APPS_CHALLENGE set to the same value as CHALLENGE here.
 * scripts/test-all.sh does both. Tokens never go to the log.
 */
import { createHash, randomBytes } from "node:crypto";
import http from "node:http";
import { AGENT_TOOLS } from "../lib/mcp/agentTools";
import { plansInfoOnly } from "../lib/mcp/http";

const BASE = (process.env.BASE || "http://localhost:4600").replace(/\/$/, "");
const MCP = `${BASE}/api/mcp`;
const CHALLENGE = process.env.RN_OPENAI_APPS_CHALLENGE ?? "";
const RUN = Date.now().toString(36);
const CLAUDE_BACK = "https://claude.ai/api/mcp/auth_callback";
const CHATGPT_BACK = "https://chatgpt.com/connector_platform_oauth_redirect";
const IP_BASE = `10.${(Date.now() >> 9) & 255}.${(Date.now() >> 3) & 255}`;
let ipN = 0;
const nextIp = () => `${IP_BASE}.${(++ipN % 250) + 1}`;

let passes = 0;
let failures = 0;
const secrets = new Set<string>();
const redact = (t: string) => {
  let out = t;
  for (const s of secrets) if (s) out = out.split(s).join("[redacted]");
  return out.replace(/(tp(at|rt|a|s)_)[A-Za-z0-9_-]+/g, "$1[redacted]");
};
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passes++;
    console.log(`PASS ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}${detail === undefined ? "" : `: ${redact(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 600)}`}`);
  }
}

type Res = { status: number; json: any; text: string; headers: Headers };
async function call(method: string, path: string, o: { cookie?: string; body?: unknown; form?: Record<string, string>; headers?: Record<string, string> } = {}): Promise<Res> {
  const h: Record<string, string> = { "x-forwarded-for": nextIp(), ...(o.headers ?? {}) };
  if (o.cookie) h.cookie = `rn_table=${o.cookie}`;
  let payload: string | undefined;
  if (o.form) {
    h["content-type"] = "application/x-www-form-urlencoded";
    payload = new URLSearchParams(o.form).toString();
  } else if (o.body !== undefined) {
    h["content-type"] = "application/json";
    payload = JSON.stringify(o.body);
  }
  const go = () => fetch(path.startsWith("http") ? path : BASE + path, { method, headers: h, body: payload, redirect: "manual" });
  const r = await go().catch(() => go());
  const text = await r.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: r.status, json, text, headers: r.headers };
}

const b64url = (b: Buffer) => b.toString("base64url");
const pkce = () => {
  const verifier = b64url(randomBytes(32));
  return { verifier, challenge: b64url(createHash("sha256").update(verifier).digest()) };
};
function authorizeUrl(clientId: string, challenge: string, redirect: string, method = "S256") {
  const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirect, state: `st-${RUN}`, code_challenge: challenge, code_challenge_method: method, resource: MCP, scope: "table" });
  return `/api/oauth/authorize?${q}`;
}

async function join(name: string) {
  const r = await call("POST", "/api/table", { body: { join: { name, email: `qa+dir-${RUN}-${Math.random().toString(36).slice(2, 8)}@example.com` } } });
  const token = (r.headers.getSetCookie?.() ?? []).map((c) => c.match(/^rn_table=([^;]+)/)?.[1]).find(Boolean) ?? null;
  if (!token) throw new Error(`join failed: ${r.status} ${r.text.slice(0, 200)}`);
  secrets.add(token);
  await call("POST", "/api/table", { cookie: token, body: { action: { type: "profile", function: "Marketing", goal: "friendly" } } });
  return token;
}

/** Start an authorization and say yes as the member. The redirect the app gets back, or where the browser was sent. */
async function consent(cookie: string, url: string) {
  const r = await call("GET", url);
  const loc = r.headers.get("location") ?? "";
  const reqId = new URL(loc, BASE).searchParams.get("r");
  if (!reqId) return { loc, back: null as URL | null };
  const d = await call("POST", "/api/oauth/authorize", { cookie, headers: { origin: BASE }, body: { r: reqId, allow: true } });
  return { loc, back: d.json?.redirect ? new URL(d.json.redirect) : null };
}

async function connect(cookie: string, name: string, redirect: string) {
  const reg = await call("POST", "/api/oauth/register", { body: { client_name: name, redirect_uris: [redirect], token_endpoint_auth_method: "none" } });
  const clientId = reg.json?.client_id as string;
  const p = pkce();
  const c = await consent(cookie, authorizeUrl(clientId, p.challenge, redirect));
  const code = c.back?.searchParams.get("code") ?? "";
  const t = await call("POST", "/api/oauth/token", { form: { grant_type: "authorization_code", code, client_id: clientId, redirect_uri: redirect, code_verifier: p.verifier, resource: MCP } });
  secrets.add(t.json?.access_token);
  secrets.add(t.json?.refresh_token);
  return { reg, clientId, back: c.back, token: t, verifier: p.verifier };
}

let rpcId = 0;
const rpc = (access: string, method: string, params?: unknown) =>
  call("POST", "/api/mcp", {
    headers: { authorization: `Bearer ${access}`, accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
    body: { jsonrpc: "2.0", id: ++rpcId, method, ...(params ? { params } : {}) },
  });

/** A tool may also replace, delete, spend or send: the client asks the member first. */
const DESTRUCTIVE = new Set([
  "unlock",
  "send_proposal_for_signature",
  "send_document_for_signature",
  "pass_lead",
  "alerts",
  "update_pipeline",
  "save_my_voice",
  "create_or_update_proposal",
  "change_proposal",
  "save_evidence_case",
]);
/** Reaches people or services outside the member's own Merlin account. */
const OPEN_WORLD = new Set(["send_proposal_for_signature", "send_document_for_signature", "list_granola_calls"]);

async function main() {
  /* 1. The sign-in handshake */
  console.log("\n1. Discovery and the 401");
  const PRM_URL = `${BASE}/.well-known/oauth-protected-resource/api/mcp`;
  const bare = await call("POST", "/api/mcp", { headers: { accept: "application/json, text/event-stream" }, body: { jsonrpc: "2.0", id: 1, method: "initialize", params: {} } });
  const wa = bare.headers.get("www-authenticate") ?? "";
  check("an unauthenticated call is a 401", bare.status === 401, bare.status);
  check("its WWW-Authenticate is a Bearer challenge naming the protected resource metadata", /^Bearer /.test(wa) && wa.includes(`resource_metadata="${PRM_URL}"`), wa);
  check("the 401 is readable by a browser client (WWW-Authenticate exposed)", /www-authenticate/i.test(bare.headers.get("access-control-expose-headers") ?? ""));
  const badTok = await call("POST", "/api/mcp", { headers: { authorization: "Bearer tpat_not-a-token", accept: "application/json" }, body: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
  check("a bad token is a 401 with error=\"invalid_token\" and the same pointer", badTok.status === 401 && /error="invalid_token"/.test(badTok.headers.get("www-authenticate") ?? "") && (badTok.headers.get("www-authenticate") ?? "").includes(PRM_URL));

  const prm = await call("GET", "/.well-known/oauth-protected-resource/api/mcp");
  const prmRoot = await call("GET", "/.well-known/oauth-protected-resource");
  check("protected resource metadata at both paths", prm.status === 200 && prmRoot.status === 200 && JSON.stringify(prm.json) === JSON.stringify(prmRoot.json), [prm.status, prmRoot.status]);
  check("its resource is the MCP address exactly", prm.json?.resource === MCP, prm.json?.resource);
  check("it names one authorization server, this site", Array.isArray(prm.json?.authorization_servers) && prm.json.authorization_servers[0] === BASE, prm.json?.authorization_servers);
  check("it lists its scope, the header bearer method, and the connector, privacy and terms pages", prm.json?.scopes_supported?.includes("table") && prm.json?.bearer_methods_supported?.includes("header") && prm.json?.resource_documentation === `${BASE}/connector` && prm.json?.resource_policy_uri === `${BASE}/privacy` && prm.json?.resource_tos_uri === `${BASE}/terms`, prm.json);

  const as = await call("GET", "/.well-known/oauth-authorization-server");
  const asPath = await call("GET", "/.well-known/oauth-authorization-server/api/mcp");
  const a = as.json ?? {};
  check("authorization server metadata at the root and with the path after it", as.status === 200 && asPath.status === 200 && JSON.stringify(a) === JSON.stringify(asPath.json));
  check("its issuer is the first authorization server named", a.issuer === prm.json?.authorization_servers?.[0], a.issuer);
  check("endpoints on this site: authorize, token, register, revoke", a.authorization_endpoint === `${BASE}/api/oauth/authorize` && a.token_endpoint === `${BASE}/api/oauth/token` && a.registration_endpoint === `${BASE}/api/oauth/register` && a.revocation_endpoint === `${BASE}/api/oauth/revoke`, a);
  check("PKCE: S256 and only S256", JSON.stringify(a.code_challenge_methods_supported) === JSON.stringify(["S256"]), a.code_challenge_methods_supported);
  check("code flow and refresh, response type code", a.response_types_supported?.includes("code") && a.grant_types_supported?.includes("authorization_code") && a.grant_types_supported?.includes("refresh_token"));
  check("public clients at the token endpoint (none), for DCR and CIMD", a.token_endpoint_auth_methods_supported?.includes("none"));
  check("Client ID Metadata Documents are supported", a.client_id_metadata_document_supported === true);
  check("RFC 9207: iss on every authorization response", a.authorization_response_iss_parameter_supported === true);
  check("it names the connector, privacy and terms pages", a.service_documentation === `${BASE}/connector` && a.op_policy_uri === `${BASE}/privacy` && a.op_tos_uri === `${BASE}/terms`);
  const pre = await call("OPTIONS", "/api/mcp", { headers: { origin: "https://claude.ai", "access-control-request-method": "POST" } });
  check("a browser preflight to /api/mcp is answered", pre.status === 204 && (pre.headers.get("access-control-allow-headers") ?? "").includes("authorization"));

  /* 2. Registration and the code flow */
  console.log("\n2. Registration, PKCE and the token endpoint");
  const member = await join("Directory Check");
  const claude = await connect(member, "Claude", CLAUDE_BACK);
  check("Claude's callback registers (201, a public client)", claude.reg.status === 201 && claude.reg.json?.token_endpoint_auth_method === "none" && !claude.reg.json?.client_secret, claude.reg.status);
  check("the redirect back carries the code, the state and iss equal to the issuer", !!claude.back?.searchParams.get("code") && claude.back?.searchParams.get("state") === `st-${RUN}` && claude.back?.searchParams.get("iss") === a.issuer, claude.back?.search);
  check("a form-urlencoded token request answers a Bearer token, its life and a refresh token", claude.token.status === 200 && claude.token.json?.token_type === "Bearer" && claude.token.json?.expires_in > 0 && !!claude.token.json?.refresh_token, claude.token.status);
  check("the token answer is not cached", /no-store/.test(claude.token.headers.get("cache-control") ?? ""));
  const refreshed = await call("POST", "/api/oauth/token", { form: { grant_type: "refresh_token", refresh_token: claude.token.json?.refresh_token, client_id: claude.clientId, resource: MCP } });
  secrets.add(refreshed.json?.access_token);
  secrets.add(refreshed.json?.refresh_token);
  check("refresh (form) rotates the refresh token", refreshed.status === 200 && !!refreshed.json?.refresh_token && refreshed.json.refresh_token !== claude.token.json?.refresh_token, refreshed.status);
  const stale = await call("POST", "/api/oauth/token", { form: { grant_type: "refresh_token", refresh_token: "tprt_never-issued", client_id: claude.clientId } });
  check("a refresh token that isn't valid is invalid_grant", stale.status === 400 && stale.json?.error === "invalid_grant", stale.json);

  const chatgpt = await connect(member, "ChatGPT", CHATGPT_BACK);
  check("ChatGPT's callback registers and connects", chatgpt.reg.status === 201 && chatgpt.token.status === 200 && !!chatgpt.token.json?.access_token, [chatgpt.reg.status, chatgpt.token.status]);

  const plain = await call("GET", authorizeUrl(claude.clientId, "x".repeat(43), CLAUDE_BACK, "plain"));
  const plainBack = new URL(plain.headers.get("location") ?? "about:blank");
  check("PKCE without S256 goes back to the app as invalid_request", plain.status === 302 && plainBack.searchParams.get("error") === "invalid_request" && plainBack.searchParams.get("iss") === a.issuer, plain.headers.get("location"));
  const p2 = pkce();
  const c2 = await consent(member, authorizeUrl(claude.clientId, p2.challenge, CLAUDE_BACK));
  const wrong = await call("POST", "/api/oauth/token", { form: { grant_type: "authorization_code", code: c2.back?.searchParams.get("code") ?? "", client_id: claude.clientId, redirect_uri: CLAUDE_BACK, code_verifier: pkce().verifier } });
  check("the wrong code_verifier is invalid_grant", wrong.status === 400 && wrong.json?.error === "invalid_grant", wrong.json);

  /* 3. A metadata document shaped like ChatGPT's */
  console.log("\n3. Client ID Metadata Documents");
  const docs: Record<string, unknown> = {};
  const docServer = http.createServer((req, res) => {
    const body = docs[req.url ?? ""];
    res.statusCode = body ? 200 : 404;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(body ?? {}));
  });
  await new Promise<void>((r) => docServer.listen(0, "127.0.0.1", () => r()));
  const port = (docServer.address() as { port: number }).port;
  const gptId = `http://127.0.0.1:${port}/oauth/client.json`;
  docs["/oauth/client.json"] = {
    client_id: gptId,
    client_name: "ChatGPT",
    redirect_uris: [CHATGPT_BACK],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
    token_endpoint_auth_method: "private_key_jwt",
  };
  const keyOnlyId = `http://127.0.0.1:${port}/oauth/key-only.json`;
  docs["/oauth/key-only.json"] = { client_id: keyOnlyId, client_name: "Key only", redirect_uris: [CHATGPT_BACK], token_endpoint_auth_methods_supported: ["private_key_jwt"], token_endpoint_auth_method: "private_key_jwt" };
  const gp = pkce();
  const gc = await consent(member, authorizeUrl(gptId, gp.challenge, CHATGPT_BACK));
  const gt = await call("POST", "/api/oauth/token", { form: { grant_type: "authorization_code", code: gc.back?.searchParams.get("code") ?? "", client_id: gptId, redirect_uri: CHATGPT_BACK, code_verifier: gp.verifier, resource: MCP } });
  secrets.add(gt.json?.access_token);
  secrets.add(gt.json?.refresh_token);
  check("a document listing [none, private_key_jwt] with a private_key_jwt preference connects as a public client", gt.status === 200 && !!gt.json?.access_token, [gc.loc.slice(0, 120), gt.status, gt.json?.error]);
  const kp = pkce();
  const kc = await call("GET", authorizeUrl(keyOnlyId, kp.challenge, CHATGPT_BACK));
  check("a document that can't use none is not accepted", (kc.headers.get("location") ?? "").includes("/oauth/consent?e=client"), kc.headers.get("location"));
  docServer.close();

  /* 4. tools/list */
  console.log("\n4. Tools: titles, annotations, names, descriptions");
  const access = refreshed.json?.access_token as string;
  const init = await rpc(access, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "directory-check", version: "1" } });
  check("initialize answers with the server's name and title", init.status === 200 && init.json?.result?.serverInfo?.name === "merlin" && init.json?.result?.serverInfo?.title === "Merlin", init.json?.result?.serverInfo);
  const list = await rpc(access, "tools/list");
  const tools: any[] = list.json?.result?.tools ?? [];
  check("tools/list answers tools", list.status === 200 && tools.length >= 20, tools.length);
  const bad = (f: (t: any) => boolean) => tools.filter((t) => !f(t)).map((t) => t.name);
  const bool = (v: unknown) => v === true || v === false;
  let x = bad((t) => typeof t.title === "string" && t.title.trim().length > 0 && typeof t.annotations?.title === "string" && t.annotations.title.trim().length > 0);
  check("every tool has a title, and a title in its annotations", x.length === 0, x);
  x = bad((t) => bool(t.annotations?.readOnlyHint) && bool(t.annotations?.destructiveHint) && bool(t.annotations?.openWorldHint));
  check("every tool sets readOnlyHint, destructiveHint and openWorldHint to true or false", x.length === 0, x);
  x = bad((t) => !(t.annotations?.readOnlyHint === true && t.annotations?.destructiveHint === true));
  check("a read-only tool is never marked destructive", x.length === 0, x);
  x = bad((t) => t.name.length <= 64 && /^[a-z][a-z0-9_]*$/.test(t.name));
  check("every name is 64 characters or fewer, lower case with underscores", x.length === 0, x);
  x = bad((t) => typeof t.description === "string" && t.description.trim().length >= 20);
  check("every tool has a description", x.length === 0, x);
  x = bad((t) => t.inputSchema?.type === "object");
  check("every tool has an object input schema", x.length === 0, x);
  const names = new Set(tools.map((t) => t.name));
  const byName = new Map(tools.map((t) => [t.name, t]));
  const group = (g: string) => [...new Set(AGENT_TOOLS.filter((t) => t.group === g).map((t) => t.tool))].filter((n) => names.has(n));
  // find_company counts against a daily limit of new companies, so it is not read only (lib/mcp/server.ts).
  x = group("read").filter((n) => n !== "find_company" && byName.get(n)?.annotations?.readOnlyHint !== true);
  check("Agent access's read tools are read only", x.length === 0, x);
  x = [...group("add"), ...group("spend"), ...group("send"), "find_company"].filter((n) => names.has(n) && byName.get(n)?.annotations?.readOnlyHint !== false);
  check("every tool that adds, spends or sends is not read only", x.length === 0, x);
  x = [...group("spend"), ...group("send")].filter((n) => byName.get(n)?.annotations?.destructiveHint !== true);
  check("spending and sending tools are destructive (unlock, both sends for signature, pass_lead)", x.length === 0 && ["unlock", "pass_lead"].every((n) => names.has(n)), x);
  x = tools.filter((t) => t.annotations?.destructiveHint !== DESTRUCTIVE.has(t.name)).map((t) => `${t.name}=${t.annotations?.destructiveHint}`);
  check("destructive exactly where a tool spends, sends, replaces or deletes", x.length === 0, x);
  x = tools.filter((t) => t.annotations?.openWorldHint !== OPEN_WORLD.has(t.name)).map((t) => `${t.name}=${t.annotations?.openWorldHint}`);
  check("open world only where a tool reaches outside the member's account", x.length === 0, x);
  x = AGENT_TOOLS.map((t) => t.tool).filter((n, i, all) => all.indexOf(n) === i && !names.has(n));
  console.log(`     (tools behind a switch that is off here: ${x.join(", ") || "none"})`);

  /* 5. ChatGPT's commerce rule, the domain check, the connector page */
  console.log("\n5. ChatGPT links, the domain check, the connector page");
  const link = "Plans: https://merlin.example.com/?p=billing&plans=1&from=claude_account. And https://merlin.example.com/?p=credits&tab=earn stays.";
  const rewritten = plansInfoOnly(link);
  check("for ChatGPT, a plans link becomes the public plans; other links stay", rewritten === "Plans: https://merlin.example.com/#pricing. And https://merlin.example.com/?p=credits&tab=earn stays.", rewritten);
  check("inside a JSON answer too", plansInfoOnly(JSON.stringify({ error: `Agent access is on Pro. ${BASE}/?p=billing&plans=1&from=agent` })).includes(`${BASE}/#pricing`));
  const gptList = await rpc(chatgpt.token.json?.access_token, "tools/list");
  check("ChatGPT's connection lists the same tools", gptList.status === 200 && gptList.json?.result?.tools?.length === tools.length, gptList.status);
  const ch = await call("GET", "/.well-known/openai-apps-challenge");
  if (CHALLENGE) check("the domain check answers the token as plain text, nothing else", ch.status === 200 && ch.text === CHALLENGE && /^text\/plain/.test(ch.headers.get("content-type") ?? ""), [ch.status, ch.headers.get("content-type")]);
  else check("with no token set, the domain check is a 404", ch.status === 404, ch.status);
  const page = await call("GET", "/connector");
  check("the connector page is public and names the MCP address", page.status === 200 && page.text.includes("Use Merlin in Claude or ChatGPT") && page.text.includes("/api/mcp"), page.status);
  check("it says where to get help, links Privacy and Terms, and has no em dash", /mailto:[^"]+@/.test(page.text) && page.text.includes('href="/privacy') && page.text.includes('href="/terms"') && !page.text.includes("—"));

  console.log(`\n${failures ? "FAILED" : "OK"}: ${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.log(`FAIL crashed: ${redact(String(e?.stack ?? e)).slice(0, 800)}`);
  process.exit(1);
});
