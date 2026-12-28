import type { Metadata } from "next";
import { SelfLine } from "../SelfLine";
import "../claim/claim.css";
import "./data.css";
import "../legal/brand";
import { DataFlows } from "./DataFlows";
import { moneySowOn } from "@/lib/moneySow/flag";
import { sells2Any } from "@/lib/sells2/config";
import { sendOn } from "@/lib/send";
import { podsOn } from "@/lib/pods/core";
import { rnLinkOn } from "@/lib/rnlink/client";

/** Read per request, so Approve and send's switch (RN_SEND) set at run time is on the page. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/data" },
  title: "Where your data goes · Merlin",
  description: "What leaves Merlin, where it goes and why, whether any of it trains an AI model, and who can switch each part off.",
};

/** The public "Where your data goes" page, linked from the landing page's footer and Your credits. Same content as docs/data-flows.md. */
export default function Page() {
  return (
    <>
      <DataFlows send={sendOn()} pods={podsOn()} rn={rnLinkOn()} warm2={process.env.RN_WARM2 === "1"} sow={moneySowOn()} sites={sells2Any()} />
      <SelfLine page="data" />
    </>
  );
}
