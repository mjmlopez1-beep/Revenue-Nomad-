import type { Metadata } from "next";
import { headers } from "next/headers";
import "../../claim/claim.css";
import "../../data/data.css";
import "../../rates/rates.css";
import "../../legal/brand";
import { clientIp, limited } from "@/lib/rateLimit";
import { sharePage, type SharePage } from "@/lib/table";
import { RatesShell } from "../../rates/RatesShell";
import { shareFacts, shareHead } from "../shareWords";

export const dynamic = "force-dynamic";
/** A shared link: never in a search index. */
export const metadata: Metadata = { title: "A company for you · Merlin", robots: { index: false, follow: false } };

/** Every button that starts joining says this (app/landing/skin/SkinLanding.tsx JOIN_CTA). */
const JOIN = "Find your way in";

/**
 * A company card a member shared, /s/<token> (lib/table.ts shareCompany). It works signed out and
 * shows the company described by its free facts, never named, never a person or a rate
 * (sharePage). Joining from it carries the sharer's invite code (?ref=), so it counts as their
 * invite. 60 opens a minute from one address; a link that ended reads so.
 */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ip = clientIp(new Request("http://share.local/", { headers: await headers() }));
  let info: SharePage | null = null;
  let slow = false;
  if (limited(`share-open:${ip}`, 60, 60_000) || limited(`share-tok:${String(token).slice(0, 40)}`, 600, 3_600_000)) slow = true;
  else
    try {
      info = await sharePage(token);
    } catch (e) {
      console.error("share page could not be read", e);
    }
  if (slow || !info)
    return (
      <RatesShell>
        <h1 className="cl-h">This link couldn&apos;t open just now</h1>
        <p className="cl-p">Try again in a few minutes.</p>
      </RatesShell>
    );
  if (info.status !== "ok" || !info.company)
    return (
      <RatesShell>
        <h1 className="cl-h">This link has ended</h1>
        <p className="cl-p">A shared company stays open for 30 days. Ask whoever sent it for a new link, or see who hires in your function on Merlin.</p>
        <a className="btn btn-pine btn-lg cl-wide" href="/#join">
          {JOIN}
        </a>
      </RatesShell>
    );
  const c = info.company;
  return (
    <RatesShell>
      <h1 className="cl-h">{info.inviter ? `${info.inviter} thinks this company fits you` : "A fractional on Merlin thinks this company fits you"}</h1>
      <section className="df-sec" data-share-card>
        <p className="rt-big">{shareHead(c)}</p>
        <ul className="df-list">
          {shareFacts(c).map((f) => (
            <li key={f} className="num">
              {f}
            </li>
          ))}
        </ul>
        <p className="cl-p">Merlin names the company once you join, free.</p>
      </section>
      <a className="btn btn-pine btn-lg cl-wide" href={info.ref ? `/?ref=${encodeURIComponent(info.ref)}#join` : "/#join"}>
        {JOIN}
      </a>
    </RatesShell>
  );
}
