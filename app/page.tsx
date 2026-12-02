import type { Metadata } from "next";
import Root from "./Root";

/** The canonical address (lib/site.ts gives the host). */
export const metadata: Metadata = { alternates: { canonical: "/" } };

/** Merlin is the product at the root: landing page, onboarding and the app. */
export default function Home() {
  return <Root />;
}
