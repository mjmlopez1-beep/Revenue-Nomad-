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
 *  - words both directories refuse are in no tool, no input and no instruction: reading the chat's memory, history or
 *    files, another connector, orders about behavior, prices, plans and trials; no Coming soon tool is listed;
 *  - every tool answers once on made-up data, for Claude and for ChatGPT, and the package's five test cases run;
 *  - for ChatGPT, no answer carries a plans or credits link, a price or a trial; the domain check answers its
 *    token as plain text; the connector page is public and names the address and where to get help;
 *  - unlock is not offered to ChatGPT, and nothing it reads points there, unless RN_MCP_OPENAI_UNLOCK is 1;
 *  - what a member wrote (a deal's note, a case study, a company fact) comes back to ChatGPT word for word;
 *  - the ChatGPT package (plugin/merlin, scripts/plugin-zip.mts) has every field OpenAI asks for, within its limits.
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
import { readFileSync } from "node:fs";
import { PLUGIN_DIR, REFUSED_WORDS, SELLING_ANSWER, SELLING_WORDS, packageFiles, packageProblems, zipOf } from "./plugin-zip.mts";

const BASE = (process.env.BASE || "http://localhost:4600").replace(/\/$/, "");
const MCP = `${BASE}/api/mcp`;
/** The server's RN_MCP_OPENAI_UNLOCK: 1 offers unlock to ChatGPT, anything else leaves it out (lib/mcp/apps.ts). */
const GPT_UNLOCK = process.env.RN_MCP_OPENAI_UNLOCK?.trim() === "1";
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
  "add_my_seat", // introduced_by replaces what was there
  "follow_company", // off takes the company away
  "save_my_network", // replaces the entries saved before
  "set_up_my_merlin", // replaces the draft saved before
]);
/** Reaches people or services outside the member's own Merlin account. */
const OPEN_WORLD = new Set(["send_proposal_for_signature", "send_document_for_signature", "list_granola_calls", "pass_lead"]);

/** Words that send an assistant to unlock, or name its price. "unlocked" (what the member opened before) is fine. */
const POINTS_TO_UNLOCK = /\bunlock(ing|s)?\b|\bunlock_first\b|\d+ credits? (opens?|to unlock|each)/i;

/** Every description inside an input schema. */
function descriptions(o: unknown): string[] {
  if (!o || typeof o !== "object") return [];
  return Object.entries(o).flatMap(([k, v]) => (k === "description" && typeof v === "string" ? [v] : descriptions(v)));
}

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
  // find_company counts against a daily limit of new companies, and draft_outreach notes which company a case study was drafted
  // for, so neither is read only (lib/mcp/server.ts, lib/mcp/jobs.ts).
  const NOTES = new Set(["find_company", "draft_outreach"]);
  x = group("read").filter((n) => !NOTES.has(n) && byName.get(n)?.annotations?.readOnlyHint !== true);
  check("Agent access's read tools are read only", x.length === 0, x);
  x = [...group("add"), ...group("spend"), ...group("send"), ...NOTES].filter((n) => names.has(n) && byName.get(n)?.annotations?.readOnlyHint !== false);
  check("every tool that adds, spends or sends is not read only", x.length === 0, x);
  x = [...group("spend"), ...group("send")].filter((n) => byName.get(n)?.annotations?.destructiveHint !== true);
  check("spending and sending tools are destructive (unlock, both sends for signature, pass_lead)", x.length === 0 && ["unlock", "pass_lead"].every((n) => names.has(n)), x);
  x = tools.filter((t) => t.annotations?.destructiveHint !== DESTRUCTIVE.has(t.name)).map((t) => `${t.name}=${t.annotations?.destructiveHint}`);
  check("destructive exactly where a tool spends, sends, replaces or deletes", x.length === 0, x);
  x = tools.filter((t) => t.annotations?.openWorldHint !== OPEN_WORLD.has(t.name)).map((t) => `${t.name}=${t.annotations?.openWorldHint}`);
  check("open world only where a tool reaches outside the member's account", x.length === 0, x);
  x = AGENT_TOOLS.map((t) => t.tool).filter((n, i, all) => all.indexOf(n) === i && !names.has(n));
  console.log(`     (tools behind a switch that is off here: ${x.join(", ") || "none"})`);

  /* 4b. Words the directories refuse, over everything an assistant reads before a call */
  console.log("\n4b. Words the directories refuse");
  check("the check itself works: refused words are caught", REFUSED_WORDS.every(([, re]) => ["Search our past chats and the member's projects", "Read it from Google Drive", "Use Merlin whenever the member asks"].some((t) => re.test(t))) && SELLING_WORDS.test("Start a free trial, $59 a month"));
  const gptAccess = chatgpt.token.json?.access_token as string;
  // A member of its own for ChatGPT's calls below: a member has 60 calls a minute, and the first unlocks change the second's.
  const gptMember = await join("Directory Check Two");
  const second = await connect(gptMember, "ChatGPT", CHATGPT_BACK);
  for (const [who, tok] of [["Claude", access], ["ChatGPT", gptAccess]] as const) {
    const ini = await rpc(tok, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: who, version: "1" } });
    const its: any[] = (await rpc(tok, "tools/list")).json?.result?.tools ?? [];
    const read: [string, string][] = [["the instructions", ini.json?.result?.instructions ?? ""], ...its.map((t) => [t.name, `${t.title}\n${t.description}\n${descriptions(t.inputSchema).join("\n")}`] as [string, string])];
    check(`${who}: instructions and tools are there to read`, read[0][1].length > 200 && its.length >= 20, its.length);
    for (const [what, re] of REFUSED_WORDS) {
      const hit = read.filter(([, t]) => re.test(t)).map(([n, t]) => `${n}: ${re.exec(t)?.[0]}`);
      check(`${who}: nothing ${what}`, hit.length === 0, hit);
    }
    // Claude's instructions carry the credit rules a member's plan sets; no tool sells anywhere, and ChatGPT's instructions don't either.
    const sells = read.filter(([n, t]) => (who === "ChatGPT" || n !== "the instructions") && SELLING_WORDS.test(t)).map(([n, t]) => `${n}: ${SELLING_WORDS.exec(t)?.[0]}`);
    check(`${who}: no price, plan or trial in ${who === "ChatGPT" ? "the instructions or a tool" : "a tool"}`, sells.length === 0, sells);
    check(`${who}: unlock is ${who === "Claude" || GPT_UNLOCK ? "offered" : "not offered"}`, its.some((t) => t.name === "unlock") === (who === "Claude" || GPT_UNLOCK));
    if (who === "Claude" || GPT_UNLOCK) check(`${who}: the instructions say to ask before any credit is spent`, /Never spend a credit without asking\. Call unlock without confirm first, tell the member what it costs and what it opens, and call it again with confirm true only after they say yes\./.test(read[0][1]));
    else {
      const points = read.filter(([, t]) => POINTS_TO_UNLOCK.test(t)).map(([n, t]) => `${n}: ${POINTS_TO_UNLOCK.exec(t)?.[0]}`);
      check(`${who}: no tool or instruction points to unlock`, points.length === 0, points);
    }
    const soon = its.filter((t) => /coming soon/i.test(t.description)).map((t) => t.name);
    check(`${who}: no Coming soon tool is listed`, soon.length === 0, soon);
  }

  /* 4c. Every tool once, on made-up data */
  console.log("\n4c. Every tool answers, and the package's test cases");
  for (const [who, tok] of [["Claude", access], ["ChatGPT", second.token.json?.access_token as string]] as const) {
    const run = async (name: string, args: Record<string, unknown> = {}) => {
      const r = await rpc(tok, "tools/call", { name, arguments: args });
      const text: string = r.json?.result?.content?.[0]?.text ?? "";
      let out: any = null;
      try {
        out = JSON.parse(text);
      } catch {
        /* words */
      }
      return { text, out, raw: r.text, ok: !!r.json?.result && !r.json.result.isError };
    };
    // The seed's open roles have no list of who ever listed them, so ChatGPT is given none (scripts/test-cleared-roles.mts checks the ones it is given).
    const hiring = await run("search_companies", { hiring_now: true, limit: 5 });
    check(`${who}: companies hiring now, by the roles it is given`, who === "ChatGPT" ? hiring.out?.companies?.length === 0 : hiring.out?.companies?.length > 0, hiring.text.slice(0, 200));
    const found = await run("search_companies", { limit: 5 });
    const id: string = found.out?.companies?.[0]?.id ?? "";
    check(`${who}: search_companies finds a company to use`, !!id, found.text.slice(0, 200));
    const made = `Birchwell ${who} ${RUN}`;
    const ARGS: Record<string, Record<string, unknown>> = {
      search_companies: { hiring_now: true, limit: 5 },
      find_company: { name: "Birchwell Software" },
      get_company: { company: id },
      list_open_roles: { limit: 5 },
      rate_benchmarks: { function: "Finance", revenue: "$5M–$20M" },
      my_account: {},
      unlock: { entity: "company", id, field: "everything" },
      add_my_seat: { company: made, website: `birchwell-${who.toLowerCase()}-${RUN}.example.com`, function: "Marketing", role: "Fractional VP Marketing", start: "2025-03", status: "Active" },
      add_company_fact: { company: made, field: "hq", value: "Austin, TX" },
      add_person: { company: made, name: "Vera Tran", title: "CEO" },
      follow_company: { company: id },
      alerts: { action: "save", name: `Marketing roles ${who}`, function: who === "Claude" ? "Marketing" : "Sales" },
      my_saved_searches: {},
      set_up_my_merlin: { function: "Marketing", title: "Fractional CMO" },
      my_pipeline: {},
      update_pipeline: { company_id: id, action: "move", stage: "Meeting" },
      my_voice: {},
      save_my_voice: { voice: { greeting: "Hi {first},", signoff: "Thanks,", name: "first", length: "short", formality: "casual", contractions: true, exclamations: "never", emoji: false, opener: "direct" }, member_agreed: true },
      todays_moves: {},
      list_evidence: {},
      match_evidence: { company_id: id },
      save_evidence_case: { title: "Pipeline rebuilt", problem: "No steady pipeline.", what_i_did: "Set up one weekly review.", numbers: "Meetings went from 4 to 9 a month." },
      list_peers: {},
      pass_lead: { company_id: id },
      leads_passed_to_me: {},
      ways_in: { company_id: id },
      prep_meeting: { company: id },
      find_clients: { limit: 5 },
      draft_outreach: { company: id },
      weekly_changes: {},
      my_network: {},
      save_my_network: { entries: [{ company: "birchwell.example.com", person_name: "Marcus Bell", emails: 4 }], member_agreed: true },
      add_my_clients: { clients: [{ client: "Norwood Dental", prices: [{ amount: "$8,500", per: "month", quote: "The Client pays a monthly retainer of $8,500." }] }] },
      draft_my_clients: { clients: [{ client: "Norwood Dental", pays_a_month: "$8,500", signed_until: "month to month" }] },
    };
    const opens = who === "Claude" || GPT_UNLOCK;
    const listed = tools.map((t) => t.name as string).filter((n) => opens || n !== "unlock");
    // Not offered on the live site, so not reviewed: Proposals and Contracts (Coming soon; scripts/test-close-merge.mts runs them),
    // Granola calls and prepared calls (behind their own switches).
    const HELD = new Set(["get_proposal_kit", "list_proposal_templates", "get_proposal", "create_or_update_proposal", "send_proposal_for_signature", "draft_proposal_from_call", "change_proposal", "send_document_for_signature", "list_granola_calls", "get_call_pack", "queue_note"]);
    x = listed.filter((n) => !ARGS[n] && !HELD.has(n));
    check(`${who}: every listed tool has a call here`, x.length === 0, x);
    // A deal to change, made in the app as a member makes one: the company opened first, with the member's yes.
    if (opens) {
      const quoted = await run("unlock", { entity: "company", id, field: "everything" });
      check(`${who}: unlock says what it takes first, and spends nothing`, quoted.out?.confirmed === false && /would_spend/.test(quoted.text), quoted.text.slice(0, 200));
      const opened = await run("unlock", { entity: "company", id, field: "everything", confirm: true });
      check(`${who}: unlock opens the company after a yes`, opened.ok && opened.out?.confirmed === true, opened.text.slice(0, 200));
    } else {
      const refused = await run("unlock", { entity: "company", id, field: "everything", confirm: true });
      check(`${who}: a call to unlock is refused, and nothing opens`, !refused.ok && !/"confirmed":\s*true/.test(refused.text), refused.text.slice(0, 200));
      const opened = await call("POST", "/api/table", { cookie: gptMember, body: { action: { type: "unlock", entity: "company", id, field: "identity" } } });
      check(`${who}: the member opens the company in the Merlin app`, opened.status === 200, opened.text.slice(0, 200));
    }
    const deal = await call("POST", "/api/table", { cookie: who === "Claude" ? member : gptMember, body: { action: { type: "pipeline.sent", companyId: id, channel: "email", mark: true } } });
    check(`${who}: a deal is in the pipeline to change`, deal.status === 200, deal.text.slice(0, 200));
    const failed: string[] = [];
    const big: string[] = [];
    const sold: string[] = [];
    const points: string[] = [];
    // In the order above: a company the member adds is there before its facts are.
    for (const n of Object.keys(ARGS).filter((k) => listed.includes(k))) {
      const r = await run(n, ARGS[n]);
      if (!r.ok) failed.push(`${n}: ${r.text.slice(0, 160)}`);
      if (r.text.length > 100_000) big.push(`${n}: ${r.text.length}`);
      const m = who === "ChatGPT" && SELLING_ANSWER.exec(r.text);
      const p = !opens && POINTS_TO_UNLOCK.exec(r.text);
      if (p) points.push(`${n}: ${r.text.slice(Math.max(0, p.index - 60), p.index + 60)}`);
      if (m) sold.push(`${n}: ${r.text.slice(Math.max(0, m.index - 60), m.index + 60)}`);
    }
    check(`${who}: every tool answers with a success`, failed.length === 0, failed);
    check(`${who}: no answer is over 100,000 characters`, big.length === 0, big);
    if (who === "ChatGPT") check("ChatGPT: no answer sells: no plans or credits link, price or trial", sold.length === 0, sold);
    if (!opens) check(`${who}: no answer points to unlock or its price`, points.length === 0, points);
    const acct = await run("my_account");
    if (who === "ChatGPT") check("ChatGPT: my_account is plain: no purchase, price, plan rule or plans link", acct.ok && typeof acct.out?.credits === "number" && !/purchase|\bcosts?\b|\d+ credits? (each|to)|free_company_today|crystal_ball|p=billing|Pro opens/i.test(acct.text), acct.text.slice(0, 600));
    else check("Claude: my_account keeps the credit rules", /how_credits_work/.test(acct.text) && /the one purchase|Pro opens everything/.test(acct.text), acct.text.slice(0, 300));
    const oldList = await run("alerts", { action: "list" });
    check(`${who}: an app that still calls alerts with "list" hears where the list is now`, !oldList.ok && /use my_saved_searches/.test(oldList.text || oldList.raw), (oldList.text || oldList.raw).slice(0, 300));
    // The five test cases in the package (plugin/merlin/plugin.json), as an assistant calls them.
    const c1 = await run("find_clients", { function: "Marketing", limit: 5 });
    const c2 = await run("rate_benchmarks", { function: "Finance", revenue: "$5M–$20M" });
    const c3 = await run("find_clients", { function: "Sales", limit: 1 });
    const c3id = JSON.stringify(c3.out ?? {}).match(/"(?:company_)?id":"([^"]+)"/)?.[1] ?? "";
    const c3b = await run("prep_meeting", { company: c3id });
    const c4 = await run("my_pipeline");
    const c5 = await run("alerts", { action: "save", name: `SaaS sales roles ${who}`, function: "Sales", industry: ["SaaS"] });
    const cases = [c1.ok && /"company_id"/.test(c1.text), c2.ok, c3.ok && !!c3id && c3b.ok && Array.isArray(c3b.out?.questions_to_ask), c4.ok && c4.text.includes(id), c5.ok && !!c5.out?.saved_search?.id];
    check(`${who}: the package's five test cases answer as they say`, cases.every(Boolean), [cases, c1.text.slice(0, 120), c3b.text.slice(0, 160), c5.text.slice(0, 160)]);
    const ask = opens ? await run("unlock", { entity: "company", id: c3id, field: "everything" }) : null;
    if (ask) check(`${who}: unlock without a yes opens nothing`, ask.out?.unlocked !== true && !/"spent":\s*[1-9]/.test(ask.text), ask.text.slice(0, 200));
  }

  /* 4c2. What a member wrote comes back to ChatGPT as they wrote it */
  console.log("\n4c2. A member's own words, through ChatGPT");
  const writer = await join("Directory Words");
  const wGpt = (await connect(writer, "ChatGPT", CHATGPT_BACK)).token.json?.access_token as string;
  const wClaude = (await connect(writer, "Claude", CLAUDE_BACK)).token.json?.access_token as string;
  const ask = async (tok: string, name: string, args: Record<string, unknown> = {}) => (await rpc(tok, "tools/call", { name, arguments: args })).json?.result?.content?.[0]?.text as string;
  const parsed = (t: string) => {
    try {
      return JSON.parse(t);
    } catch {
      return {};
    }
  };
  // Lines like Merlin's own that sell, in a member's words: links with p=credits, a price, "Pro", "Plans:", "give them the link".
  const WORDS = [
    "Send Dana the deck, and give them the link. Site https://jobs.example.com/apply?p=credits&id=9",
    "Their HubSpot seat is on Pro: $1,200 a month.",
    `Plans: ${BASE}/?p=billing&plans=1&from=note`,
    "Move to Pro to connect your assistant. Pro opens everything. Old files are kept, and come back when you upgrade.",
    "locked, 3 credits to unlock",
  ];
  const holds = (t: string, w: string) => t.includes(JSON.stringify(w).slice(1, -1));
  const wCo = parsed(await ask(wGpt, "search_companies", { limit: 1 })).companies?.[0]?.id ?? "";
  await call("POST", "/api/table", { cookie: writer, body: { action: { type: "unlock", entity: "company", id: wCo, field: "identity" } } });
  await call("POST", "/api/table", { cookie: writer, body: { action: { type: "pipeline.sent", companyId: wCo, channel: "email", mark: true } } });
  for (const w of WORDS) await ask(wGpt, "update_pipeline", { company_id: wCo, action: "note", note: w });
  const deals = await ask(wGpt, "my_pipeline");
  x = WORDS.filter((w) => !holds(deals, w));
  check("a deal's notes come back word for word", x.length === 0, [x, deals.slice(0, 300)]);
  const all = WORDS.join(" ");
  const saved = await ask(wGpt, "save_evidence_case", { title: "HubSpot seat is on Pro: $1,200 a month.", problem: all, what_i_did: all, numbers: "Meetings went from 4 to 9 a month." });
  const cases = await ask(wGpt, "list_evidence");
  check("a case study comes back word for word, saved and listed", holds(saved, all) && holds(cases, all) && holds(cases, "HubSpot seat is on Pro: $1,200 a month.") && cases === (await ask(wClaude, "list_evidence")), cases.slice(0, 400));
  const ownCo = `Alderbrook ${RUN}, on Pro: $1,200 a month.`;
  const seat = parsed(await ask(wGpt, "add_my_seat", { company: ownCo, website: `alderbrook-${RUN}.example.com`, function: "Marketing", role: "Fractional CMO on Pro: $1,200 a month.", start: "2025-03", status: "Active" }));
  const own = parsed(await ask(wGpt, "my_account")).seats_on_file?.find((s: any) => s.seat_id === seat.seat_id)?.company_id ?? "";
  const hq = "Austin, Plans: give them the link. Pro opens everything. Their seat is on Pro: $900 a month.";
  const fact = parsed(await ask(wGpt, "add_company_fact", { company: own, field: "hq", value: hq }));
  const co = await ask(wGpt, "get_company", { company: own });
  check("a company fact and a seat's role come back word for word", !fact.error && holds(co, hq) && holds(co, ownCo) && holds(co, "Fractional CMO on Pro: $1,200 a month."), [fact, co.slice(0, 700)]);
  const prep = await ask(wGpt, "prep_meeting", { company: own });
  check("  and in the brief for a call", holds(prep, hq) && holds(prep, ownCo), prep.slice(0, 400));

  /* 4d. The ChatGPT package */
  console.log("\n4d. The ChatGPT package");
  const problems = packageProblems(PLUGIN_DIR, tools.map((t) => t.name).filter((n) => GPT_UNLOCK || n !== "unlock"));
  check("the package has every field OpenAI asks for, within its limits, and names only tools Merlin lists", problems.length === 0, problems);
  const zip = zipOf();
  check("the ZIP holds the manifest at its root, the sign-in file, the skills and the icon, and nothing else", zip.readUInt32LE(0) === 0x04034b50 && zip.readUInt16LE(zip.length - 12) === packageFiles().length && packageFiles().every((f) => /^(plugin\.json|mcp\.json|skills\/[a-z-]+\/SKILL\.md|assets\/[a-z0-9-]+\.png)$/.test(f)), packageFiles());
  const manifest = JSON.parse(readFileSync(`${PLUGIN_DIR}/plugin.json`, "utf8"));
  check("the package names no repository", !("repository" in manifest));
  const says = packageFiles().filter((f) => !f.endsWith(".png")).filter((f) => /\bunlock\b/i.test(readFileSync(`${PLUGIN_DIR}/${f}`, "utf8")));
  check("the package never promises unlock", says.length === 0, says);
  const ix = manifest.extensions["com.openai"].interface;
  for (const k of ["websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"]) {
    const at = new URL(ix[k]).pathname;
    check(`its ${k} opens without signing in`, (await call("GET", at)).status === 200, at);
  }

  /* 5. ChatGPT's commerce rule, the domain check, the connector page */
  console.log("\n5. ChatGPT links, the domain check, the connector page");
  const gptList = await rpc(chatgpt.token.json?.access_token, "tools/list");
  const gptNames: string[] = (gptList.json?.result?.tools ?? []).map((t: any) => t.name);
  x = tools.map((t) => t.name as string).filter((n) => !gptNames.includes(n));
  check(`ChatGPT's connection lists the same tools${GPT_UNLOCK ? "" : ", without unlock"}`, gptNames.every((n) => names.has(n)) && x.join() === (GPT_UNLOCK ? "" : "unlock"), x);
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
