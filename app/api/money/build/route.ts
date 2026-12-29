import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { buildPage } from "@/lib/moneyBuild";
import { ownerPage } from "@/lib/ownerFirst";
import { moneyBuildOn } from "@/lib/pipeline";
import { limited } from "@/lib/rateLimit";
import { memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status: number) => NextResponse.json({ error: message }, { status, headers: NO_STORE });
const SIGNED_OUT = "You're signed out. Sign in again.";

/** "Build it with Claude or ChatGPT" (RN_MONEY_BUILD, lib/moneyBuild.ts): which one is connected and how many drafts wait. The member's own, from their own session only; 404 while a switch is off. */
export const GET = guarded((req: NextRequest) =>
  ownerPage(req, async () => {
    if (!moneyBuildOn()) return err("This page isn't here.", 404);
    const token = req.cookies.get("rn_table")?.value ?? null;
    const me = await memberForToken(token);
    if (!me) return err(SIGNED_OUT, 401);
    if (limited(`money-page:${me.id}`, 240, 60_000)) return err("That's a lot in one minute. Give it a moment, then try again.", 429);
    const page = await buildPage(token);
    return page ? NextResponse.json(page, { headers: NO_STORE }) : err(SIGNED_OUT, 401);
  }),
);
