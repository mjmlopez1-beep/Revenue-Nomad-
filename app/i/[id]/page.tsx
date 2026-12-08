import type { Metadata } from "next";
import { redirect } from "next/navigation";
import "../../claim/claim.css";
import "../../data/data.css";
import "../../rates/rates.css";
import "../../legal/brand";
import { openInvite } from "@/lib/grow";
import { closedWords, firstOf } from "@/lib/growCore";
import { RatesShell } from "../../rates/RatesShell";

export const dynamic = "force-dynamic";
/** An invite link: never in a search index. */
export const metadata: Metadata = { title: "Your invite · Merlin", robots: { index: false, follow: false } };

/**
 * The link in an invite email, /i/<id> (lib/grow.ts openInvite). While the invite is open (7 days)
 * it marks the invite opened and goes on to the join page with the inviter's code, so both earn
 * their credits. On day 8 it has closed, and says so: ask the inviter for a new one.
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const at = await openInvite(String(id ?? "").slice(0, 64));
  if (at && "to" in at) redirect(at.to);
  const who = at && "closed" in at ? at.closed : "the person who invited you";
  const w = closedWords(who);
  return (
    <RatesShell>
      <h1 className="cl-h">{w.head}</h1>
      <p className="cl-p">{w.lead}</p>
      <a className="btn btn-pine btn-lg cl-wide" href="/#join">
        Find your way in
      </a>
      <p className="cl-p">You can still join on your own. {firstOf(who)} only gets the credits from a new invite.</p>
    </RatesShell>
  );
}
