/** GET /api/integrations/google/drive/script: the script of the picker's page (lib/gdrive/pickScript.ts). */
import { NextResponse } from "next/server";
import { PICK_SCRIPT } from "@/lib/gdrive/pickScript";
import { driveOn } from "@/lib/gdrive/types";

export const dynamic = "force-dynamic";

export function GET() {
  if (!driveOn()) return NextResponse.json({ error: "Not found." }, { status: 404, headers: { "cache-control": "no-store" } });
  return new NextResponse(PICK_SCRIPT, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" } });
}
