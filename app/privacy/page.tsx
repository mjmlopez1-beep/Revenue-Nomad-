import type { Metadata } from "next";
import "../legal/styles";
import { PRIVACY_VERSION, supportAddress } from "../legal/LegalShell";
import { PrivacyView } from "./Privacy";
import { sendOn } from "@/lib/send";
import { policyNow } from "@/lib/policy/notice";
import { dayWords } from "@/lib/policy/core";

/** Read per request, so the support address set at run time (RN_SUPPORT_EMAIL) is on the page. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/privacy" },
  title: "Privacy Policy · Merlin",
  description: "What Merlin collects, where it comes from, how it is used, who receives it, how long it is kept, and how Merlin uses Google user data.",
};

/** The public Privacy Policy, linked from the landing page's footer, Your credits, the Google connect screens and the signing page. Until members have been told of a new version for 7 days (lib/policy) it is the version before; ?v=1.8 is the coming one. */
export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string | string[] }> }) {
  const [{ v }, { live, day }] = await Promise.all([searchParams, policyNow()]);
  const asked = v === PRIVACY_VERSION;
  return <PrivacyView support={supportAddress()} send={sendOn()} next={live || asked} live={live} starts={day} startsWords={day ? dayWords(day, true) : null} changes={asked} />;
}
