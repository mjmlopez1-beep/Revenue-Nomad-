import { NextResponse } from "next/server";
import { acceptLeadLink } from "@/lib/peers";

export const dynamic = "force-dynamic";

/**
 * Accept on a referred lead's page (PMF F4): a POST only, so a mail scanner or link preview changes nothing. Marks the
 * link accepted-to-join and goes on to the join page with the sender's code and the address filled in. A link that
 * ended goes back to its page, which says so.
 */
export async function POST(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const to = await acceptLeadLink(String(key ?? ""));
  return NextResponse.redirect(new URL(to ?? `/l/${encodeURIComponent(String(key ?? ""))}`, req.url), 303);
}
