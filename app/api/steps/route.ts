import { NextRequest, NextResponse } from "next/server";
import { memberForToken } from "@/lib/table";
import { limited } from "@/lib/rateLimit";
import { publicOrigin } from "@/lib/mcp/http";
import { parseOwn } from "@/lib/ownKeys";
import { stepsOn } from "@/lib/steps/env";
import { noteStep } from "@/lib/steps/store";
import { STEP_BATCH_MAX, VISIT_RE } from "@/lib/steps/spec";

export const dynamic = "force-dynamic";
const MAX_BODY = 8 * 1024;
/** The app's own pages. A step from anywhere else (a signing page, a public page) is not taken. */
const APP_PAGES = new Set(["/", "/onboard"]);
const answer = (status: number) => new NextResponse(null, { status, headers: { "cache-control": "no-store" } });

/**
 * Steps from the app's own pages (app/post/recorder.ts, navigator.sendBeacon), for the signed-in member alone:
 * POST { visit, app, steps: [{ name, place, data, ago }] }, `ago` in milliseconds. 204 whatever becomes of them: what may be
 * stored is decided when it is written (lib/steps/store.ts), and nothing here waits for that. 404 with RN_EVENTS off.
 */
export async function POST(req: NextRequest): Promise<Response> {
  if (!stepsOn()) return answer(404);
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin) return answer(403);
  const from = req.headers.get("referer");
  if (from) {
    try {
      if (!APP_PAGES.has(new URL(from).pathname)) return answer(403);
    } catch {
      return answer(403);
    }
  }
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return answer(413);
  const text = await req.text();
  if (text.length > MAX_BODY) return answer(413);
  let b: { visit?: unknown; app?: unknown; steps?: unknown } | null;
  try {
    b = parseOwn(text) as { visit?: unknown; app?: unknown; steps?: unknown } | null;
  } catch {
    return answer(400);
  }
  if (!b || typeof b.visit !== "string" || !VISIT_RE.test(b.visit) || (b.app !== "phone" && b.app !== "computer") || !Array.isArray(b.steps)) return answer(400);
  const me = await memberForToken(req.cookies.get("rn_table")?.value ?? null).catch(() => null);
  if (!me) return answer(401);
  if (limited(`steps:${me.id}`, 30, 60_000)) return answer(429);
  const { visit, app } = b;
  const now = Date.now();
  for (const x of b.steps.slice(0, STEP_BATCH_MAX) as unknown[]) {
    if (!x || typeof x !== "object" || Array.isArray(x)) continue;
    const { ago, ...step } = x as Record<string, unknown>;
    const back = typeof ago === "number" && ago >= 0 && ago < 10 * 60_000 ? Math.round(ago) : 0;
    noteStep(me.id, step, { from: "page", visit, app, at: now - back });
  }
  return answer(204);
}
