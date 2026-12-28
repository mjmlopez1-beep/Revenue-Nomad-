import type { Metadata } from "next";
import { SelfLine } from "../SelfLine";
import { cookies } from "next/headers";
import Root from "../Root";
import { closeHiddenOn, soonList } from "@/lib/soon";
import ServerLanding from "../landing/skin/ServerLanding";
import { rootLook, rootStart, type SearchParams } from "@/lib/rootStart";

/** The canonical address (lib/site.ts gives the host). */
export const metadata: Metadata = { alternates: { canonical: "/beta" } };

/**
 * The beta link (merlin.revenuenomad.com/beta, with an optional ?src= tag): the same page as the root,
 * the landing page with a line saying they are joining the beta (the normal trial, no discount). Root keeps
 * the mark in this browser, so joining makes the new member a beta member (lib/billing/rules.ts), and moves
 * the address to the root.
 */
export default async function Beta({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const jar = await cookies();
  const start = rootStart(await searchParams, (n) => jar.get(n)?.value);
  return (
    <>
      <Root start={start} beta look={start === "member" ? rootLook() : null} landing={start === "landing" ? <ServerLanding plans={{ closeHidden: closeHiddenOn(), soon: soonList() }} /> : undefined} />
      {start === "landing" ? <SelfLine page="beta" /> : null}
    </>
  );
}
