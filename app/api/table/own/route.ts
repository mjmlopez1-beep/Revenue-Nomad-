import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { ownNamesFor } from "@/lib/ownNames";
import { ownerPage } from "@/lib/ownerFirst";
import { limited } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

/** GET: the companies this member typed themselves, for their own top search (lib/ownNames.ts). Theirs alone. */
export const GET = guarded((req: NextRequest) => ownerPage(req, () => get(req)));
async function get(req: NextRequest): Promise<NextResponse> {
  const token = req.cookies.get("rn_table")?.value ?? null;
  if (token && limited(`own:${token}`, 60, 60_000)) return NextResponse.json({ error: "Give it a moment, then try again." }, { status: 429 });
  const names = await ownNamesFor(token);
  if (!names) return NextResponse.json({ error: "You're signed out." }, { status: 401 });
  return NextResponse.json({ names }, { headers: { "Cache-Control": "private, no-store" } });
}
