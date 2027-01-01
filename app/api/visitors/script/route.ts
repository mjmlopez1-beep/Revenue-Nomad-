import type { NextRequest } from "next/server";
import { publicOrigin } from "@/lib/mcp/http";
import { lookSiteEnv, visitorsOn } from "@/lib/visitors/env";
import { visitorsScript } from "@/lib/visitors/script";

export const dynamic = "force-dynamic";

/** The script a website loads (lib/visitors/script.ts). The same for every site. With RN_VISITORS off, an empty one: a line left on a website is never an error there. */
export async function GET(req: NextRequest): Promise<Response> {
  const on = visitorsOn();
  return new Response(on ? visitorsScript(publicOrigin(req), !!lookSiteEnv()) : "", {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": on ? "public, max-age=3600" : "no-store", "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin" },
  });
}
