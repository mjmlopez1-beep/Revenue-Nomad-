import type { NextRequest } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { siteLogoResponse } from "@/lib/logo";
import { memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";

/**
 * GET /api/logo/site/<website>: the logo of a website a signed-in member typed, or was offered as they typed (the company
 * field, "Their website", a client of their own), read from that website itself like every other logo (lib/logo.ts), or 204
 * with no body. For a company that has no id of its own on the page. It says nothing about who or what is on Merlin.
 */
export const GET = guarded(async (req: NextRequest, ctx: { params: Promise<{ host: string }> }) => siteLogoResponse(req, (await ctx.params).host, !!(await memberForToken(req.cookies.get("rn_table")?.value ?? null))));
