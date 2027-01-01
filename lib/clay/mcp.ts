/**
 * A small MCP client for Clay's MCP server over Streamable HTTP (JSON-RPC 2.0 by POST; the answer
 * comes back as JSON or as a short event stream): initialize, notifications/initialized, tools/list
 * (paged by cursor) and tools/call. The same shape as Granola's (lib/granola/mcp.ts), with Clay's own
 * error codes.
 *
 * The member's access token goes as a Bearer token. A 401 asks for one renewal (the refresh token)
 * and tries again; a second 401 is the end of the connection (bad_key: "Reconnect Clay"). A 429 or
 * 5xx is retried once after a short wait. Nothing here logs a token, a name or an answer.
 */
import { ClayError } from "./oauth";
import { parseOwn } from "../ownKeys";

const PROTOCOL = "2025-06-18";
const TIMEOUT_MS = 25_000;
/** A tool call may take longer: Clay looks a person up live before it answers a search. */
const TOOL_TIMEOUT_MS = 60_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Tests: the wait before a retry. */
export const _mcpPace = { backoffMs: 600 };

export interface ToolAnswer {
  text: string;
  data: unknown;
  isError: boolean;
}
export interface ToolInfo {
  name: string;
  description: string;
  props: string[];
}

type Rpc = { jsonrpc: "2.0"; id?: number; method: string; params?: unknown };

function fromStream(raw: string, id: number): Record<string, unknown> | null {
  for (const ev of raw.split(/\r?\n\r?\n/)) {
    const data = ev
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).replace(/^ /, ""))
      .join("\n");
    if (!data) continue;
    try {
      const j = parseOwn(data) as Record<string, unknown> | Record<string, unknown>[];
      for (const m of Array.isArray(j) ? j : [j]) if (m && m.id === id && ("result" in m || "error" in m)) return m;
    } catch {}
  }
  return null;
}

/** A tool's error text, as a code: out of credits, signed out, or anything else. */
export function codeOfToolError(text: string): ClayError["code"] {
  if (/credit|insufficient|balance|billing|payment|quota|upgrade|plan limit|out of (?:actions|lookups)/i.test(text)) return "no_credits";
  if (/unauthori[sz]ed|not authenticated|invalid token|token (?:has )?expired|sign in again|reconnect/i.test(text)) return "bad_key";
  if (/rate.?limit|too many requests/i.test(text)) return "busy";
  if (/permission|forbidden|not allowed|access denied/i.test(text)) return "forbidden";
  return "bad_answer";
}

export class ClayMcp {
  private session: string | null = null;
  private protocol = PROTOCOL;
  private ready = false;
  private n = 0;
  private starting: Promise<void> | null = null;

  constructor(
    private url: string,
    private access: () => string,
    private renew: () => Promise<string>,
  ) {}

  private async send(msg: Rpc): Promise<Record<string, unknown> | null> {
    const wantsReply = msg.id !== undefined;
    let reinit = false;
    let renewed = false;
    for (let attempt = 0; ; attempt++) {
      let r: Response;
      const token = this.access();
      try {
        r = await fetch(this.url, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            ...(this.ready || msg.method === "notifications/initialized" ? { "mcp-protocol-version": this.protocol } : {}),
            ...(this.session ? { "mcp-session-id": this.session } : {}),
          },
          body: JSON.stringify(msg),
          redirect: "manual",
          cache: "no-store",
          signal: AbortSignal.timeout(msg.method === "tools/call" ? TOOL_TIMEOUT_MS : TIMEOUT_MS),
        });
      } catch (e) {
        const timeout = (e as { name?: string })?.name === "TimeoutError";
        if (attempt < 1 && !timeout) continue;
        throw new ClayError(timeout ? "timeout" : "unreachable");
      }
      if (r.status === 401) {
        await r.body?.cancel().catch(() => {});
        if (!renewed) {
          renewed = true;
          if (this.access() === token) await this.renew();
          continue;
        }
        throw new ClayError("bad_key", 401);
      }
      if (r.status === 404 && this.session && msg.method !== "initialize" && !reinit) {
        await r.body?.cancel().catch(() => {});
        reinit = true;
        this.session = null;
        this.ready = false;
        await this.init();
        continue;
      }
      if (r.status === 402) {
        await r.body?.cancel().catch(() => {});
        throw new ClayError("no_credits", 402);
      }
      if (r.status === 429 || r.status >= 500) {
        await r.body?.cancel().catch(() => {});
        if (attempt < 1) {
          await sleep(_mcpPace.backoffMs);
          continue;
        }
        throw new ClayError(r.status === 429 ? "busy" : "server", r.status);
      }
      if (r.status === 403) throw new ClayError("forbidden", 403);
      if (msg.method === "initialize") this.session = r.headers.get("mcp-session-id") || null;
      if (!wantsReply) {
        await r.body?.cancel().catch(() => {});
        if (!r.ok) throw new ClayError("bad_answer", r.status);
        return null;
      }
      if (!r.ok) throw new ClayError(r.status === 400 ? "invalid" : "bad_answer", r.status);
      const raw = await r.text().catch(() => "");
      let j: Record<string, unknown> | null = null;
      if (/text\/event-stream/i.test(r.headers.get("content-type") ?? "")) j = fromStream(raw, msg.id!);
      else
        try {
          const x = parseOwn(raw) as Record<string, unknown> | Record<string, unknown>[];
          j = (Array.isArray(x) ? x.find((m) => m?.id === msg.id) : x) ?? null;
        } catch {}
      if (!j) throw new ClayError("bad_answer", r.status);
      if (j.error) {
        const e = j.error as { code?: unknown; message?: unknown };
        if (e.code === -32602) throw new ClayError("invalid", r.status);
        throw new ClayError(codeOfToolError(String(e.message ?? "")) === "no_credits" ? "no_credits" : "bad_answer", r.status);
      }
      return (j.result as Record<string, unknown>) ?? {};
    }
  }

  private async init(): Promise<void> {
    const res = await this.send({ jsonrpc: "2.0", id: ++this.n, method: "initialize", params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "Merlin", version: "1.0" } } });
    if (typeof res?.protocolVersion === "string" && res.protocolVersion.length < 40) this.protocol = res.protocolVersion;
    this.ready = true;
    await this.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  }
  private async ensure() {
    if (!this.ready) await (this.starting ??= this.init().finally(() => (this.starting = null)));
  }

  /** tools/list, every page (at most 5). */
  async tools(): Promise<ToolInfo[]> {
    await this.ensure();
    const out: ToolInfo[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 5; i++) {
      const res = await this.send({ jsonrpc: "2.0", id: ++this.n, method: "tools/list", params: cursor ? { cursor } : {} });
      for (const t of Array.isArray(res?.tools) ? (res!.tools as Record<string, unknown>[]) : []) {
        if (typeof t?.name !== "string" || t.name.length > 120) continue;
        const props = Object.keys(((t.inputSchema as { properties?: Record<string, unknown> })?.properties ?? {}) as Record<string, unknown>);
        out.push({ name: t.name, description: String(t.description ?? "").slice(0, 400), props });
      }
      cursor = typeof res?.nextCursor === "string" && res.nextCursor ? res.nextCursor : undefined;
      if (!cursor) break;
    }
    return out;
  }

  /** tools/call: the answer's text and data. A tool that says it failed comes back with isError. */
  async tool(name: string, args: Record<string, unknown>): Promise<ToolAnswer> {
    await this.ensure();
    const res = await this.send({ jsonrpc: "2.0", id: ++this.n, method: "tools/call", params: { name, arguments: args } });
    const parts = Array.isArray(res?.content) ? (res!.content as { type?: string; text?: unknown }[]) : [];
    const text = parts
      .filter((p) => p?.type === "text" && typeof p.text === "string")
      .map((p) => p.text as string)
      .join("\n");
    let data: unknown = res?.structuredContent && typeof res.structuredContent === "object" ? res.structuredContent : null;
    if (data === null && /^\s*[[{]/.test(text))
      try {
        data = parseOwn(text);
      } catch {}
    return { text, data, isError: res?.isError === true };
  }
}
