import type { Metadata } from "next";
import "../claim/claim.css";
import "./data.css";
import "../legal/brand";
import { DataFlows } from "./DataFlows";
import { sendOn } from "@/lib/send";
import { podReachOn, podsOn } from "@/lib/pods/core";

/** Read per request, so Approve and send's switch (RN_SEND) set at run time is on the page. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/data" },
  title: "Where your data goes · Merlin",
  description: "What leaves Merlin, where it goes and why, whether any of it trains an AI model, and who can switch each part off.",
};

/** The public "Where your data goes" page, linked from the landing page's footer and Your credits. Same content as docs/data-flows.md. */
export default function Page() {
  return <DataFlows send={sendOn()} pods={podsOn() ? (podReachOn() ? "names" : "counts") : null} warm2={process.env.RN_WARM2 === "1"} />;
}
