import type { Metadata } from "next";
import Root from "../Root";

/** The canonical address (lib/site.ts gives the host). */
export const metadata: Metadata = { alternates: { canonical: "/beta" } };

/**
 * The beta link (merlin.revenuenomad.com/beta, with an optional ?src= tag): the same page as the root,
 * the landing page saying what beta members get. Root keeps the mark in this browser, so joining makes
 * the new member a beta member (lib/billing/rules.ts BETA_OFF), and moves the address to the root.
 */
export default function Beta() {
  return <Root />;
}
