import type { Metadata } from "next";
import "../../claim/claim.css";
import "../../data/data.css";
import "../../rates/rates.css";
import "../../legal/brand";
import { RatesShell } from "../../rates/RatesShell";

export const metadata: Metadata = { title: "This link has ended · Merlin", robots: { index: false, follow: false } };

/** A shared link that ended, or was never made (/s/<token>): said plainly, with a 404. */
export default function ShareGone() {
  return (
    <RatesShell>
      <h1 className="cl-h">This link has ended</h1>
      <p className="cl-p">A shared company stays open for 30 days. Ask whoever sent it for a new link, or see who hires in your function on Merlin.</p>
      <a className="btn btn-pine btn-lg cl-wide" href="/#join">
        Find your way in
      </a>
    </RatesShell>
  );
}
