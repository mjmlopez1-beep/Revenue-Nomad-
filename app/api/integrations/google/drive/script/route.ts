/** GET /api/integrations/google/drive/script: the script of the picker's page (lib/gdrive/pickScript.ts). */
import { NextResponse, type NextRequest } from "next/server";
import { PICK_SCRIPT } from "@/lib/gdrive/pickScript";
import { driveOn } from "@/lib/gdrive/types";
import { ownerPage } from "@/lib/ownerFirst";

export const dynamic = "force-dynamic";

export const GET = (req: NextRequest) => ownerPage(req, async () => {
  if (!driveOn()) return NextResponse.json({ error: "Not found." }, { status: 404, headers: { "cache-control": "no-store" } });
  return new NextResponse(PICK_SCRIPT, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" } });
});
