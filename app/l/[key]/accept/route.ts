import { NextResponse, type NextRequest } from "next/server";
import { acceptLeadLink, acceptOwnLead } from "@/lib/peers";
import { memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";

/**
 * Accept on a referred lead's page (PMF F4): a POST only, so a mail scanner or link preview changes nothing. Marks the
 * link accepted-to-join and goes on to the join page with the sender's code and the address filled in. Someone
 * signed in whose lead it is has it in their pipeline at once, and goes to it (acceptOwnLead). A link that
 * ended goes back to its page, which says so.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const me = await memberForToken(req.cookies.get("rn_table")?.value);
  const to = (me && (await acceptOwnLead(String(key ?? ""), me.id))) || (await acceptLeadLink(String(key ?? "")));
  return NextResponse.redirect(new URL(to ?? `/l/${encodeURIComponent(String(key ?? ""))}`, req.url), 303);
}
