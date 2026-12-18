import type { Metadata } from "next";
import { cookies } from "next/headers";
import Home from "../page";
import type { SearchParams } from "@/lib/rootStart";
import { foundingOn } from "@/lib/billing/founding";
import { planOf } from "@/lib/plan";
import { emailEnabled } from "@/lib/email";
import { STARTER_CREDITS, loadState, memberForToken } from "@/lib/table";
import FoundingPage, { type FoundingState } from "./FoundingPage";

export const dynamic = "force-dynamic";
/** The canonical address (lib/site.ts gives the host). */
export const metadata: Metadata = { alternates: { canonical: "/founding" } };

/**
 * The founding member link (merlin.revenuenomad.com/founding, the button on the owner's card on the Revenue Nomad site;
 * lib/billing/founding.ts). With the offer on (RN_FOUNDING=1): a short landing that says the offer and joins as a founding
 * member; a signed-in member on Free or in the trial gets the same offer with a button straight to checkout; a member
 * already on Pro or Ultra is told so, with a link home. With it off: the normal landing page, never a broken page.
 */
export default async function Founding({ searchParams }: { searchParams: Promise<SearchParams> }) {
  if (!foundingOn()) return <Home searchParams={searchParams} />;
  const jar = await cookies();
  const me = await memberForToken(jar.get("rn_table")?.value ?? null).catch(() => null);
  let state: FoundingState = "visitor";
  if (me) {
    const rec = (await loadState()).billing?.members[me.id];
    state = planOf(rec, Date.now()) === "pro" ? "pro" : "member";
  }
  return <FoundingPage state={state} emailOn={emailEnabled()} starter={STARTER_CREDITS} />;
}
