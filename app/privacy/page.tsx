import type { Metadata } from "next";
import { SelfLine } from "../SelfLine";
import "../legal/styles";
import { PRIVACY_BEFORE, supportAddress } from "../legal/LegalShell";
import { PrivacyView } from "./Privacy";
import { POLICY_110, POLICY_111, POLICY_112, POLICY_113, POLICY_114, POLICY_115, POLICY_116, POLICY_117, POLICY_19 } from "@/lib/policy/core";
import { moneySowOn } from "@/lib/moneySow/flag";
import { firstReplyOn } from "@/lib/firstReplyWords";
import { sendOn } from "@/lib/send";
import { rnLinkOn } from "@/lib/rnlink/client";

/** Read per request, so the support address set at run time (RN_SUPPORT_EMAIL) is on the page. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/privacy" },
  title: "Privacy Policy · Merlin",
  description: "What Merlin collects, where it comes from, how it is used, who receives it, how long it is kept, and how Merlin uses Google user data.",
};

/**
 * The public Privacy Policy, linked from the landing page's footer, Your credits, the Google connect screens and the signing
 * page: the version people join with now. ?v=1.17, ?v=1.16, ?v=1.15, ?v=1.14, ?v=1.13, ?v=1.12, ?v=1.11, ?v=1.10 and ?v=1.9 are the ones before it, for those who joined with them, and ?v=1.7 covers members who joined before 1.9 (lib/policy/core.ts).
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string | string[] }> }) {
  const { v } = await searchParams;
  return (
    <>
      <PrivacyView support={supportAddress()} send={sendOn()} rn={rnLinkOn()} sow={moneySowOn()} firstReply={firstReplyOn()} next={v !== PRIVACY_BEFORE} v19={v === POLICY_19.version} v110={v === POLICY_110.version} v111={v === POLICY_111.version} v112={v === POLICY_112.version} v113={v === POLICY_113.version} v114={v === POLICY_114.version} v115={v === POLICY_115.version} v116={v === POLICY_116.version} v117={v === POLICY_117.version} />
      <SelfLine page="privacy" />
    </>
  );
}
