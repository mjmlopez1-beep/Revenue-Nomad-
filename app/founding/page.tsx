import type { Metadata } from "next";
import { SelfLine } from "../SelfLine";
import { cookies } from "next/headers";
import Root from "../Root";
import ServerLanding from "../landing/skin/ServerLanding";
import { rootLook, rootStart, type SearchParams } from "@/lib/rootStart";
import { closeHiddenOn, soonList } from "@/lib/soon";
import { FOUNDING_TITLE, foundingOn } from "@/lib/billing/founding";

export const dynamic = "force-dynamic";

/** The canonical address (lib/site.ts gives the host), and the offer's title while it is on. */
export async function generateMetadata(): Promise<Metadata> {
  return { alternates: { canonical: "/founding" }, ...(foundingOn() ? { title: FOUNDING_TITLE } : {}) };
}

/**
 * The founding member link (merlin.revenuenomad.com/founding, the button on the owner's card on the Revenue Nomad site;
 * lib/billing/founding.ts). Owner, 2026-12-19: "Just make it a clone of the homepage today and if they scroll down to
 * pricing it shows $59/mo to $29/mo for Founding members". So it is the root's own page (the same Root and ServerLanding as
 * app/page.tsx), in founding mode while the offer is on (RN_FOUNDING=1): the Pro card strikes through $59 beside $29, the
 * trial it names is 21 days, and every join on the page is a founding join. With the offer off: the plain homepage, never a
 * broken page. A member who is signed in gets the app, as on the root.
 */
export default async function Founding({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const jar = await cookies();
  const sp = await searchParams;
  const start = rootStart(sp, (n) => jar.get(n)?.value);
  const founding = foundingOn();
  const where = start === "member" ? `?${new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString()}` : "";
  return (
    <>
      <Root
        start={start}
        founding={founding}
        look={start === "member" ? rootLook() : null}
        where={where}
        landing={start === "landing" ? <ServerLanding plans={{ closeHidden: closeHiddenOn(), soon: soonList() }} /> : undefined}
      />
      {start === "landing" ? <SelfLine page="founding" /> : null}
    </>
  );
}
