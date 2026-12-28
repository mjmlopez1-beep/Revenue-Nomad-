import type { Metadata } from "next";
import { SelfLine } from "../SelfLine";
import "../legal/styles";
import { supportAddress } from "../legal/LegalShell";
import { ConnectorView } from "./Connector";
import { MCP_PATH } from "@/lib/mcp/http";
import { siteUrl } from "@/lib/site";

/** Read per request, so the public address (RN_PUBLIC_URL) and the support address (RN_SUPPORT_EMAIL) set at run time are on the page. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/connector" },
  title: "Use Merlin in Claude or ChatGPT · Merlin",
  description: "How to connect Merlin to Claude or ChatGPT, what to ask, what each tool does, how to switch it off, and where to get help.",
};

/** The connector's documentation and support page, linked from the directory listings and the discovery documents. */
export default function Page() {
  return (
    <>
      <ConnectorView mcpAddress={`${siteUrl()}${MCP_PATH}`} support={supportAddress() ?? "hello@revenuenomad.com"} />
      <SelfLine page="connector" />
    </>
  );
}
