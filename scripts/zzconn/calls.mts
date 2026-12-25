/** Calls through the connector's real route (sign-in, limits, log, server, answer), in this process. */
import path from "node:path";
import { ROOT, bearerOf } from "./world.mts";
const L = (x: string) => import(path.join(ROOT, x));

export async function connector(base = "http://127.0.0.1:4760") {
  const { NextRequest } = await import(path.join(ROOT, "node_modules/next/server.js"));
  const route = await L("app/api/mcp/route.ts");
  const { limited } = await L("lib/rateLimit.ts");
  const usage = await L("lib/usageGuard.ts");
  let ip = 0;
  /** The member's minute and day start again: this bench asks more than a person's assistant may. */
  const fresh = (id: string) => {
    const real = Date.now;
    const far = 3 * 86_400_000;
    Date.now = () => real() + far;
    try { for (const k of [`mcp-min:${id}`, `mcp-day:${id}`]) limited(k, 1, -far - 1000); } finally { Date.now = real; }
    usage.usageReset();
  };
  const rpc = async (member: { id: string }, method: string, params: unknown): Promise<any> => {
    fresh(member.id);
    const req = new NextRequest(`${base}/api/mcp`, {
      method: "POST",
      headers: { authorization: `Bearer ${bearerOf(member.id)}`, "content-type": "application/json", accept: "application/json, text/event-stream", "x-forwarded-for": `10.9.${(++ip >> 8) & 255}.${ip & 255}`, "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const res: Response = await route.POST(req);
    const text = await res.text();
    if (res.status !== 200) throw new Error(`${method} ${res.status} ${text.slice(0, 200)}`);
    return JSON.parse(text);
  };
  /** One tool call: the text of its answer, whole. */
  const call = async (member: { id: string }, name: string, args: unknown = {}): Promise<{ text: string; error: boolean; raw: any }> => {
    const j = await rpc(member, "tools/call", { name, arguments: args });
    if (!j.result) throw new Error(`${name}: ${JSON.stringify(j).slice(0, 300)}`);
    return { text: (j.result.content ?? []).map((c: any) => c.text).join("\n"), error: !!j.result.isError, raw: j.result };
  };
  return { rpc, call };
}
