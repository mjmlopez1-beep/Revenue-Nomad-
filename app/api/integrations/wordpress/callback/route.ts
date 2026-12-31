import { NextRequest } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { backFrom } from "@/lib/site/back";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Where WordPress sends the member after its yes page (lib/site/wordpress.ts, RN_SITE_CONNECT; off, 404). */
export const GET = guarded(async (req: NextRequest) => backFrom("wordpress", req));
