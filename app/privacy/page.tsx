import type { Metadata } from "next";
import "../legal/styles";
import { PRIVACY_BEFORE, supportAddress } from "../legal/LegalShell";
import { PrivacyView } from "./Privacy";
import { moneySowOn } from "@/lib/moneySow/flag";
import { firstReplyOn } from "@/lib/firstReplyWords";
import { sendOn } from "@/lib/send";
import { rnLinkOn } from "@/lib/rnlink/client";
import { secondOn } from "@/lib/proposals/p3/secondReads";

/** Read per request, so the support address set at run time (RN_SUPPORT_EMAIL) is on the page. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/privacy" },
  title: "Privacy Policy · Merlin",
  description: "What Merlin collects, where it comes from, how it is used, who receives it, how long it is kept, and how Merlin uses Google user data.",
};

/**
 * The public Privacy Policy, linked from the landing page's footer, Your credits, the Google connect screens and the signing
 * page: the version people join with now. ?v=1.7 is the one that covers members who joined before it (lib/policy/core.ts).
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string | string[] }> }) {
  const { v } = await searchParams;
  return <PrivacyView support={supportAddress()} send={sendOn()} rn={rnLinkOn()} sow={moneySowOn()} won={secondOn()} firstReply={firstReplyOn()} next={v !== PRIVACY_BEFORE} />;
}
