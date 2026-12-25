import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "../../claim/claim.css";
import "../../data/data.css";
import "../../rates/rates.css";
import "../../legal/brand";
import "./lead.css";
import { leadLinkPage } from "@/lib/peers";
import { unbroken } from "@/lib/emailArt";
import { leadLandingOn } from "@/lib/landing";
import { RatesShell } from "../../rates/RatesShell";

export const dynamic = "force-dynamic";
/** A referred lead's private link: never in a search index. */
export const metadata: Metadata = { title: "A lead for you · Merlin", robots: { index: false, follow: false } };

/**
 * A lead a member referred to someone not on Merlin (PMF F4, lib/peers.ts peer.refer): /l/<key>. What the sender could
 * see, never contact details, rates or other members. One button. Accept starts the join with the sender's code (a
 * POST, so a mail scanner opening the link changes nothing); the lead waits in their pipeline when they finish.
 * Open for 14 days, and the sender can turn it off.
 */
export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const p = await leadLinkPage(String(key ?? ""));
  if (!p) notFound();
  if (p.state !== "open")
    return (
      <RatesShell>
        <h1 className="cl-h">{p.state === "joined" ? "This lead is in your pipeline" : p.state === "gone" ? "This lead is no longer available" : "This link has ended"}</h1>
        {p.state !== "gone" && <p className="cl-p">{p.state === "joined" ? "Sign in to see it." : `Ask ${p.from} for a new one.`}</p>}
        <a className="btn btn-pine btn-lg cl-wide" href="/">
          {p.state === "joined" || p.state === "gone" ? "Open Merlin" : "Find your way in"}
        </a>
      </RatesShell>
    );
  const tidy = leadLandingOn();
  return (
    <RatesShell tidy={tidy}>
      <p className={tidy ? "ld-tag ld-tag-sm" : "ld-tag"}>Private to you</p>
      <h1 className="cl-h">{tidy ? unbroken(p.head) : p.head}</h1>
      {p.seat && <p className="ld-seat">{p.seat}</p>}
      {p.facts.length > 0 && (
        <ul className="ld-facts" aria-label="About the company">
          {p.facts.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
      {p.why && (
        <blockquote className="ld-why">
          <p>&ldquo;{p.why}&rdquo;</p>
          <footer>{p.from}</footer>
        </blockquote>
      )}
      {p.way && <p className="ld-way">{p.way}</p>}
      <form method="post" action={`/l/${encodeURIComponent(String(key))}/accept`}>
        <button type="submit" className="btn btn-pine btn-lg cl-wide" data-accept>
          {p.accept}
        </button>
      </form>
      <p className="ld-small">{p.connected}</p>
    </RatesShell>
  );
}
