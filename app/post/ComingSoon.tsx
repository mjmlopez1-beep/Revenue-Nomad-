"use client";

/**
 * A product's Coming soon page (lib/soon.ts): what Proposals, Contracts or Evidence Bank opens to while
 * it is coming soon. Owner, Dec 15, 2026: "a beautifully designed landing page for that product that
 * says coming soon, and a button to request beta access; they click that and it lets them know as
 * soon as beta is available they're on the wait list."
 *
 * In the brand of the Pro welcome (Billing.tsx ProWelcome): a dark evergreen card with the garden, the
 * gold "Coming soon" pill, the product's name as the headline, one line on what it will do, up to 3
 * short tiles, and one lime button, Request beta access. Tapped, the button's place says the member is
 * on the list (the betaRequest action keeps it once, with its time; tapping again changes nothing), and
 * the page remembers it from Me.soon.beta. What the member already made there is kept and said so.
 */
import { useState } from "react";
import type { Me } from "@/lib/tableTypes";
import { SOON_ASK, SOON_ON_LIST, SOON_PAGE, SOON_TAG, type SoonKey } from "@/lib/soon";
import { post } from "../ui/shared";
import { useUi3Head } from "./ui3/head";
import "./comingSoon.css";

const TILE_ICON: Record<SoonKey, string[]> = {
  // A call, a pen, a tick in a seal.
  proposals: ["M5 4h3l1.5 4-2 1.2a10 10 0 0 0 5.3 5.3l1.2-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z", "M4 20h16M14.5 4.5l5 5L10 19H5v-5z", "M12 3l2.4 1.8 3-.2.9 2.9 2.4 1.8-1 2.8 1 2.8-2.4 1.8-.9 2.9-3-.2L12 21l-2.4-1.8-3 .2-.9-2.9-2.4-1.8 1-2.8-1-2.8 2.4-1.8.9-2.9 3 .2zM8.5 12l2.5 2.5 4.5-5"],
  // A page coming up, fields on a page, an eye.
  contracts: ["M7 3h7l5 5v13H7zM14 3v5h5M13 17v-6M10 14l3-3 3 3", "M6 3h12v18H6zM9 8h6M9 12h3M9 16h6", "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
  // A star, a target, a lock.
  evidence: ["M12 3l2.6 5.6 6 .6-4.5 4 1.3 6L12 16.3 6.6 19.2l1.3-6-4.5-4 6-.6z", "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 11.5v1", "M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"],
};

export function ComingSoon({ k, me }: { k: SoonKey; me: Me }) {
  const page = SOON_PAGE[k];
  const kept = page.kept(me.soon?.kept[k] ?? 0);
  const [onList, setOnList] = useState<boolean>(!!me.soon?.beta?.includes(k));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // The breadcrumb every page has in the new top bar: Coming soon, then the product (nothing when the new design is off).
  useUi3Head([{ label: SOON_TAG }], page.name);
  const ask = async () => {
    if (busy || onList) return;
    setBusy(true);
    setErr(null);
    const r = await post<{ message?: string }>({ action: { type: "betaRequest", product: k } });
    setBusy(false);
    if (r.error) return setErr(r.error);
    setOnList(true);
  };
  return (
    <div className="soon-page" data-soon={k}>
      <section className="soon-hero" aria-labelledby="soon-h">
        <img className="soon-art" src="/brand/skin/garden/garden-dark.svg" alt="" aria-hidden="true" />
        <div className="soon-t">
          <span className="soon-pill" data-soon-tag="">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M8 1.5l1.9 4.1 4.6.5-3.4 3.1.9 4.5L8 11.4l-4 2.3.9-4.5L1.5 6.1l4.6-.5z" fill="currentColor" />
            </svg>
            {SOON_TAG}
          </span>
          <h1 className="soon-h" id="soon-h">
            <em>{page.name}</em>
          </h1>
          <p className="soon-does">{page.does}</p>
          <ul className="soon-tiles">
            {page.tiles.slice(0, 3).map((x, i) => (
              <li key={x.t} className="soon-tile">
                <span className="soon-ico" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d={TILE_ICON[k][i] ?? TILE_ICON[k][0]} />
                  </svg>
                </span>
                <b>{x.t}</b>
                <span>{x.d}</span>
              </li>
            ))}
          </ul>
          <div className="soon-acts" aria-live="polite">
            {onList ? (
              <p className="soon-done" role="status" data-soon-on-list="">
                <span className="soon-done-ico" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </span>
                {SOON_ON_LIST}
              </p>
            ) : (
              <button type="button" className="btn btn-volt soon-go" onClick={() => void ask()} disabled={busy} aria-busy={busy || undefined} data-soon-ask="">
                {busy ? "Adding you" : SOON_ASK}
              </button>
            )}
            {err ? (
              <p className="soon-err" role="alert">
                {err}
              </p>
            ) : null}
          </div>
          {k === "proposals" && !me.soon?.keys.includes("contracts") ? (
            <a className="soon-alt" href="/?p=contracts">
              Open Contracts
            </a>
          ) : null}
          {kept ? (
            <p className="soon-kept" data-soon-kept="">
              {kept}
            </p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
