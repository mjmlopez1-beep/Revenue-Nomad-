"use client";

/**
 * The Coming soon page (lib/soon.ts, RN_SOON): what Proposals or Evidence Bank opens to for a member
 * while it is coming soon. Its name with the tag, one short paragraph on what it will do, that it is
 * on its way, and what the member already made there, kept ("Your 3 proposals are kept"). Proposals'
 * page points to Contracts, which stays open on its own. The existing empty state: no new design.
 */
import type { Me } from "@/lib/tableTypes";
import { SOON_CONTRACTS, SOON_ON_WAY, SOON_PAGE, SOON_TAG, type SoonKey } from "@/lib/soon";
import { EmptyState, PageHead } from "../ui/system";
import { useUi3Head } from "./ui3/head";

/**
 * Every empty state ends in one button (docs/QUALITY-BAR.md 3): Proposals' page opens Contracts; Evidence Bank's goes back
 * to Home, where the member's next step is.
 */
export function ComingSoon({ k, me, contractsHref, onContracts, onHome }: { k: SoonKey; me: Me; contractsHref?: string; onContracts?: () => void; onHome?: () => void }) {
  const page = SOON_PAGE[k];
  const kept = page.kept(me.soon?.kept[k] ?? 0);
  // The breadcrumb every page has in the new top bar: the sidebar's group, then the page (nothing when the new design is off).
  useUi3Head([{ label: "Coming soon" }], page.name);
  return (
    <div className="soon-page" data-soon={k}>
      <PageHead title={page.name} lead={SOON_TAG} />
      <EmptyState
        spot={k === "proposals" ? "inviteSent" : "factAdded"}
        title="What it will do"
        role="status"
        action={
          k === "proposals" && (contractsHref || onContracts)
            ? { label: "Open Contracts", href: contractsHref, onClick: onContracts ? (e?: unknown) => ((e as { preventDefault?: () => void })?.preventDefault?.(), onContracts()) : undefined }
            : { label: "Back to Home", href: onHome ? undefined : "/", onClick: onHome ? (e?: unknown) => ((e as { preventDefault?: () => void })?.preventDefault?.(), onHome()) : undefined }
        }
      >
        {page.does} {SOON_ON_WAY}
        {kept ? (
          <>
            <br />
            <strong data-soon-kept>{kept}</strong>
          </>
        ) : null}
        {k === "proposals" ? (
          <>
            <br />
            {SOON_CONTRACTS}
          </>
        ) : null}
      </EmptyState>
    </div>
  );
}
