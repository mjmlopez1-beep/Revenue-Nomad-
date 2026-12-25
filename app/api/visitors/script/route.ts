import type { NextRequest } from "next/server";
import { publicOrigin } from "@/lib/mcp/http";
import { visitorsOn } from "@/lib/visitors/env";
import { visitorsScript } from "@/lib/visitors/script";

export const dynamic = "force-dynamic";

/** The script a website loads (lib/visitors/script.ts). The same for every site. 404 with RN_VISITORS off. */
export async function GET(req: NextRequest): Promise<Response> {
  if (!visitorsOn()) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  return new Response(visitorsScript(publicOrigin(req)), {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=3600", "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin" },
  });
}
